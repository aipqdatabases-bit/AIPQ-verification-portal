import { notifyResult } from "@/components/admin-feedback";

export function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((value) => {
    // Prevent spreadsheet applications from interpreting exported text as a formula.
    const text = /^[\t\r\n]|^\s*[=+\-@]/.test(value) ? "'" + value : value;
    return '"' + text.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  downloadImportFile(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), filename, "CSV");
}

export function downloadCsvFile(blob: Blob, filename: string) {
  downloadImportFile(blob, filename, "CSV");
}

export function downloadImportFile(blob: Blob, filename: string, format: string) {
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    link.click();
    notifyResult(`${format} download started.`);
  } catch {
    notifyResult(`Could not start the ${format} download.`, false);
  }
}

export function parseCsv(source: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  let afterQuote = false;
  const text = source.replace(/^\uFEFF/, "");

  function endField() {
    row.push(value.trim());
    value = "";
    afterQuote = false;
  }

  function endRow() {
    endField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  }

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
        afterQuote = true;
      } else {
        value += char;
      }
    } else if (char === ",") {
      endField();
    } else if (char === "\n" || char === "\r") {
      endRow();
      if (char === "\r" && text[index + 1] === "\n") index += 1;
    } else if (char === '"' && !value && !afterQuote) {
      quoted = true;
    } else if (char === '"' || afterQuote) {
      throw new Error("Check the CSV for an incorrectly quoted value.");
    } else {
      value += char;
    }
  }

  if (quoted) throw new Error("Close all quoted CSV values.");
  endRow();
  return rows;
}
