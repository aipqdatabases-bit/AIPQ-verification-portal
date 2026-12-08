import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { VerificationResult } from "../../verification";

const navy = rgb(0.024, 0.11, 0.24);
const muted = rgb(0.31, 0.37, 0.45);
const border = rgb(0.85, 0.88, 0.91);
const paper = rgb(1, 1, 1);
const tint = rgb(0.96, 0.97, 0.98);
const green = rgb(0.12, 0.45, 0.31);
const amber = rgb(0.57, 0.32, 0.08);
const red = rgb(0.62, 0.18, 0.18);
// Match the supplied letterhead's 14 mm inset on both sides.
const margin = (14 * 72) / 25.4;
// Vertical measurements are in PDF points. The Registrar's sign-off starts at about 706.
const standardSpacing = {
  top: 111,
  continuationTop: 137,
  bottom: 665,
  titleOffset: 34,
  statusOffset: 76,
  statusHeight: 32,
  statusGap: 14,
  paragraphGap: 4,
  detailsGap: 9,
  rowPadding: 4,
  tableTitleHeight: 17,
  columnHeaderHeight: 20,
  transcriptGap: 11,
};
const compactSpacing = {
  top: 101,
  continuationTop: 127,
  bottom: 690,
  titleOffset: 29,
  statusOffset: 67,
  statusHeight: 28,
  statusGap: 10,
  paragraphGap: 3,
  detailsGap: 6,
  rowPadding: 1.75,
  tableTitleHeight: 15,
  columnHeaderHeight: 17,
  transcriptGap: 9,
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

const statuses = {
  valid: ["Valid", "This certificate is on the AIPQ register and is currently in good standing.", green],
  superseded: ["Superseded", "A newer record replaced this certificate.", amber],
  revoked: ["Revoked", "AIPQ withdrew this certificate.", red],
  approved: ["Approved", "AIPQ lists this centre as an approved delivery partner.", green],
  suspended: ["Suspended", "AIPQ has suspended this centre’s approval.", amber],
  active: ["Active", "AIPQ lists this member as active.", green],
  inactive: ["Inactive", "AIPQ lists this membership as inactive.", amber],
  missing: ["No match", "No matching record was found on the AIPQ register.", red],
} as const;

type LetterField = [string, string | number | undefined];
type TableCell = string | number | undefined;
type Column = { fraction: number; center?: boolean };

function getLetterContent(result: VerificationResult): {
  fields: LetterField[];
  note?: string;
  transcript?: { heading: string; labels: string[]; columns: Column[]; rows: TableCell[][]; total?: TableCell[] };
  scope?: string[];
} {
  if (!result.record) return { fields: [["Search entry", result.id]] };

  switch (result.type) {
    case "cert": {
      const record = result.record;
      const hasCredits = record.credits != null || record.subjects.some((subject) => subject.credits != null);
      const fields: LetterField[] = [
        ["Certificate reference no.", result.id],
        ["Holder name", record.name],
        ["Learner registration no.", record.learnerRef],
        ["Qualification / programme", record.progName],
        ["Programme code", record.progCode],
        ["Qualification level", record.level],
        ["Overall result", record.overallResult],
        ["Total credits awarded", record.credits],
        ["Date of issue", dateFormat.format(new Date(record.issued))],
        ["Delivering centre", record.centre],
      ];

      if (record.status === "superseded") {
        fields.push(["Replacement reference", record.supersededBy]);
      } else if (record.status === "revoked") {
        fields.push(["Revoked on", dateFormat.format(new Date(record.revokedOn))]);
      }
      const note = record.status === "revoked"
        ? record.revokeReason
        : record.status === "superseded" ? record.supersedeReason : undefined;
      const transcript = record.subjects.length ? {
        heading: `TRANSCRIPT - SUBJECTS STUDIED, GRADE OBTAINED${hasCredits ? ", CREDITS" : ""}`,
        labels: ["Subject studied", "Grade obtained", ...(hasCredits ? ["Credits"] : [])],
        columns: hasCredits
          ? [{ fraction: 0.56 }, { fraction: 0.28, center: true }, { fraction: 0.16, center: true }]
          : [{ fraction: 0.72 }, { fraction: 0.28, center: true }],
        rows: record.subjects.map((subject) => [
          subject.name,
          subject.grade,
          ...(hasCredits ? [subject.credits] : []),
        ]),
        total: record.credits == null ? undefined : ["Total credits awarded", undefined, record.credits],
      } : undefined;

      return { fields, note, transcript };
    }
    case "centre": {
      const record = result.record;
      return {
        fields: [
          ["Centre approval ID", result.id],
          ["Centre name", record.name],
          ["Location", record.loc],
          ["Approved since", record.since],
          ["Approval valid through", record.through],
        ],
        note: record.status === "suspended" ? record.suspendNote : undefined,
        scope: record.scope,
      };
    }
    case "member": {
      const record = result.record;
      return {
        fields: [
          ["Membership number", result.id],
          ["Full name", record.name],
          ["Membership level", record.tier],
          ["Membership title", record.title],
          ["Designatory letters", record.post],
          ["Member since", record.since],
        ],
        note: record.status === "inactive" ? record.inactiveNote : undefined,
      };
    }
  }
}

function wrapText(value: TableCell, font: PDFFont, size: number, width: number) {
  const words = String(value ?? "").normalize().trim().split(/\s+/u);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) {
      line = next;
      continue;
    }

    if (line) lines.push(line);
    line = "";
    if (font.widthOfTextAtSize(word, size) <= width) {
      line = word;
      continue;
    }

    for (const character of word) {
      if (line && font.widthOfTextAtSize(line + character, size) > width) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }

  lines.push(line);
  return lines;
}

const assetDirectory = join(process.cwd(), "src/app/api/verification/assets");

export async function createVerificationLetter(result: VerificationResult) {
  const [template, regularBytes, semiboldBytes] = await Promise.all([
    readFile(join(assetDirectory, "letterhead.pdf")),
    readFile(join(assetDirectory, "SourceSans3-Regular.ttf")),
    readFile(join(assetDirectory, "SourceSans3-Semibold.ttf")),
  ]);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [[letterhead], regular, semibold] = await Promise.all([
    pdf.embedPdf(template),
    pdf.embedFont(regularBytes, { subset: true }),
    pdf.embedFont(semiboldBytes, { subset: true }),
  ]);
  pdf.setTitle("AIPQ Credential Verification Letter");
  pdf.setAuthor("American Institute of Professional Qualifications");
  const width = letterhead.width - 2 * margin;
  const checkedAt = new Date(result.checkedAt);
  const date = dateFormat.format(checkedAt);
  const title = {
    cert: "CREDENTIAL VERIFICATION LETTER",
    centre: "LEARNING CENTRE VERIFICATION LETTER",
    member: "MEMBERSHIP VERIFICATION LETTER",
  }[result.type];
  const { fields, note, transcript, scope } = getLetterContent(result);
  const spacing = transcript && transcript.rows.length <= 15 ? compactSpacing : standardSpacing;
  const { bottom, continuationTop } = spacing;
  let page: PDFPage;
  let top = 0;

  function text(
    value: string, x: number, y: number, font: PDFFont, size: number,
    color = navy, align: "left" | "center" | "right" = "left",
  ) {
    if (!value) return;
    const offset = align === "left" ? 0 : font.widthOfTextAtSize(value, size) / (align === "center" ? 2 : 1);
    page.drawText(value, { x: x - offset, y: page.getHeight() - y - size, font, size, color });
  }

  function rectangle(x: number, y: number, w: number, h: number, color: ReturnType<typeof rgb>, opacity = 1) {
    page.drawRectangle({ x, y: page.getHeight() - y - h, width: w, height: h, color, opacity });
  }

  function newPage(continued = false) {
    page = pdf.addPage([letterhead.width, letterhead.height]);
    page.drawPage(letterhead);
    // Soften the watermark where the dynamic fields are printed.
    rectangle(margin, 105, width, bottom - 105, paper, 0.52);
    top = spacing.top;
    if (continued) {
      text(title, margin, top, semibold, 11);
      text(result.reference, margin + width, top, semibold, 11, navy, "right");
      top = continuationTop;
    }
  }

  function paragraph(value: string, size = 10, x = margin, maxWidth = width, font = regular, color = navy) {
    const lineHeight = size + spacing.paragraphGap;
    for (const line of wrapText(value, font, size, maxWidth)) {
      if (top + lineHeight > bottom) newPage(true);
      text(line, x, top, font, size, color);
      top += lineHeight;
    }
  }

  function table(
    rows: TableCell[][],
    columns: Column[],
    heading?: string,
    labels?: string[],
    total?: TableCell[],
  ) {
    const lineHeight = 11;
    const padding = spacing.rowPadding;
    const size = 9.5;
    const { tableTitleHeight, columnHeaderHeight } = spacing;
    const headingHeight = (heading ? tableTitleHeight : 0) + (labels ? columnHeaderHeight : 0);
    const continuationStart = continuationTop + headingHeight;
    const entries = (total ? [...rows, total] : rows).map((row) => {
      const isTotal = row === total;
      const font = isTotal ? semibold : regular;
      const wrapped = columns.map(({ fraction }, column) => wrapText(row[column], font, size, width * fraction - 18));
      const lineCount = Math.max(...wrapped.map((lines) => lines.length));
      return { isTotal, font, wrapped, lineCount };
    });
    if (!entries.length) return;

    function cells(lines: string[][], font: PDFFont, color: ReturnType<typeof rgb>, y: number) {
      let x = margin;
      columns.forEach(({ fraction, center }, index) => {
        const cellWidth = width * fraction;
        lines[index]?.forEach((line, row) => {
          text(line, x + (center ? cellWidth / 2 : 9), y + row * lineHeight, font, size, color, center ? "center" : "left");
        });
        x += cellWidth;
      });
    }

    function tableHeader() {
      if (heading) {
        text(heading, margin, top, semibold, 10);
        top += tableTitleHeight;
      }
      if (labels) {
        rectangle(margin, top, width, columnHeaderHeight, navy);
        const labelInset = Math.floor((columnHeaderHeight - lineHeight) / 2);
        cells(labels.map((label) => [label.toUpperCase()]), semibold, paper, top + labelInset);
        top += columnHeaderHeight;
      }
    }

    function continueTable() {
      newPage(true);
      tableHeader();
    }

    const firstRowHeight = entries[0].lineCount * lineHeight + 2 * padding;
    if (top + headingHeight + Math.min(firstRowHeight, bottom - continuationStart) > bottom) newPage(true);
    tableHeader();
    entries.forEach(({ isTotal, font, wrapped, lineCount }, index) => {
      if (top + 2 * padding + lineCount * lineHeight > bottom && top > continuationStart) {
        continueTable();
      }

      for (let offset = 0; offset < lineCount;) {
        const count = Math.min(lineCount - offset, Math.floor((bottom - top - 2 * padding) / lineHeight));
        const rowHeight = count * lineHeight + 2 * padding;
        if (isTotal || (!labels && index % 2 === 0)) {
          rectangle(margin, top, width, rowHeight, tint, 0.65);
        }
        cells(wrapped.map((lines) => lines.slice(offset, offset + count)), font, navy, top + padding);
        top += rowHeight;
        rectangle(margin, top - 0.5, width, 0.5, border);
        offset += count;
        if (offset < lineCount) continueTable();
      }
    });
  }

  const [status, description, tone] = statuses[result.record?.status ?? "missing"];
  newPage();
  text("DATE", margin, top, semibold, 8.5, muted);
  text("VERIFICATION REFERENCE", margin + width, top, semibold, 8.5, muted, "right");
  text(date, margin, top + 11, regular, 11);
  text(result.reference, margin + width, top + 11, semibold, 11, navy, "right");
  text(title, margin + width / 2, top + spacing.titleOffset, semibold, 18, navy, "center");
  text(`Verified ${date}, ${timeFormat.format(checkedAt)} GMT · Official AIPQ register`, margin + width / 2, top + spacing.titleOffset + 21, regular, 9.5, muted, "center");
  top += spacing.statusOffset;

  rectangle(margin, top, width, spacing.statusHeight, tone, 0.1);
  const badge = (result.isDemo ? "DEMO · " + status : status).toUpperCase();
  const badgeWidth = semibold.widthOfTextAtSize(badge, 9) + 18;
  const badgeTop = top + (spacing.statusHeight - 16) / 2;
  rectangle(margin + 9, badgeTop, badgeWidth, 16, tone);
  text(badge, margin + 18, badgeTop + 2, semibold, 9, paper);
  text(result.isDemo ? "Sample data for testing." : description, margin + badgeWidth + 18, badgeTop + 1, regular, 10);
  top += spacing.statusHeight + spacing.statusGap;

  paragraph("To whom it may concern,");
  top += 5;
  if (result.record) {
    const details = result.type === "cert" ? "The credential below is recorded as follows." : "The record is listed below.";
    paragraph(`This letter confirms the result of a verification carried out against the official AIPQ register at the date and time shown above. ${details}`);
  } else {
    paragraph("This letter confirms that the search below returned no matching record on the official AIPQ register at the date and time shown above.");
  }
  top += spacing.detailsGap;
  table(fields.filter(([, value]) => value != null && value !== ""), [{ fraction: 0.35 }, { fraction: 0.65 }]);

  if (note) {
    top += 8;
    paragraph(note);
  }
  if (transcript) {
    top += spacing.transcriptGap;
    table(transcript.rows, transcript.columns, transcript.heading, transcript.labels, transcript.total);
  }
  if (scope?.length) {
    top += 11;
    table(scope.map((entry) => [entry]), [{ fraction: 1 }], "APPROVED SCOPE OF DELIVERY");
  }

  const pages = pdf.getPages();
  if (pages.length > 1) {
    pages.forEach((current, index) => {
      page = current;
      text(`Page ${index + 1} of ${pages.length}`, margin + width, 743, regular, 9, muted, "right");
    });
  }

  return pdf.save();
}
