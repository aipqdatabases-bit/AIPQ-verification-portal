import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { Icon, type IconName } from "./portal-icon";
import {
  formatRecordDate,
  type Certificate,
  type VerificationResult,
} from "./verification";

const statusText = {
  valid: [
    "Valid certificate",
    "This certificate is in good standing.",
    "ok",
    "check",
  ],
  superseded: [
    "Superseded certificate",
    "A newer record replaced this certificate.",
    "warn",
    "warning",
  ],
  revoked: [
    "Revoked certificate",
    "AIPQ withdrew this certificate.",
    "bad",
    "cross",
  ],
  approved: [
    "Approved learning centre",
    "AIPQ lists this centre as an approved delivery partner.",
    "ok",
    "check",
  ],
  suspended: [
    "Approval suspended",
    "AIPQ has suspended this centre’s approval.",
    "warn",
    "warning",
  ],
  active: [
    "Active membership",
    "AIPQ lists this member as active.",
    "ok",
    "check",
  ],
  inactive: [
    "Membership inactive",
    "AIPQ lists this membership as inactive.",
    "warn",
    "warning",
  ],
  missingCert: [
    "No matching record found",
    "No certificate matches the reference you entered.",
    "bad",
    "search",
  ],
  missingCentre: [
    "No matching centre found",
    "No centre matches the details you entered.",
    "bad",
    "search",
  ],
  missingMember: [
    "No matching membership found",
    "No membership matches the details you entered.",
    "bad",
    "search",
  ],
} as const;

const recordCards = {
  cert: {
    title: "Award record",
    icon: "shield",
    missing: "missingCert",
    issuer: "Issued by",
  },
  centre: {
    title: "Centre record",
    icon: "building",
    missing: "missingCentre",
    issuer: "Approved by",
  },
  member: {
    title: "Membership record",
    icon: "member",
    missing: "missingMember",
    issuer: "Issued by",
  },
} as const;

type RecordField = [label: string, value: ReactNode, fullWidth?: boolean];

function RecordFields({ fields }: { fields: RecordField[] }) {
  return (
    <dl className="dl">
      {fields.filter(([, value]) => value != null).map(([label, value, fullWidth]) => (
        <div className={fullWidth ? "row full" : "row"} key={label}>
          <dt className="k">{label}</dt>
          <dd className="v">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Card({
  icon,
  title,
  tag,
  children,
}: {
  icon: IconName;
  title: string;
  tag?: string;
  children: ReactNode;
}) {
  return (
    <section className="card">
      <div className="card__h">
        <Icon name={icon} />
        <h3>{title}</h3>
        {tag && <span className="tagright">{tag}</span>}
      </div>
      <div className="card__b">{children}</div>
    </section>
  );
}

function Transcript({ record }: { record: Certificate }) {
  const fields: RecordField[] = [
    ["Student name", record.name],
    ["Learner reference no", record.learnerRef],
    [
      "Identity document",
      record.passport && <>
        {record.passport}
        <small>Masked identity document number</small>
      </>,
    ],
  ];
  const hasCodes = record.subjects.some(({ code }) => code != null);
  const hasCredits = record.credits != null || record.subjects.some(({ credits }) => credits != null);

  return (
    <Card icon="document" title="Verified transcript">
      <div className="mb-[18px]">
        <RecordFields fields={fields} />
      </div>
      <div className="transcript-entries">
        <ul
          aria-label="Transcript subjects"
          role="list"
          className="divide-y divide-[var(--line)]"
        >
          {record.subjects.map((subject, index) => (
            <li key={index} className="grid gap-1 py-2.5">
              {subject.code && (
                <span className="text-sm tabular-nums text-[var(--muted)]">{subject.code}</span>
              )}
              <p className="font-semibold leading-snug text-[var(--ink)]">
                {subject.name}
              </p>
              <div className="flex flex-wrap items-baseline gap-x-4 text-sm">
                <span className="font-semibold text-[var(--navy-800)]">
                  {subject.grade}
                </span>
                {subject.credits != null && (
                  <span className="text-[var(--muted)]">{subject.credits} credits</span>
                )}
              </div>
            </li>
          ))}
        </ul>
        {record.credits != null && (
          <p className="flex justify-between gap-3 border-t border-[var(--line-2)] pt-3 text-sm font-bold text-[var(--ink)]">
            <span>Total credits awarded</span>
            <span>{record.credits}</span>
          </p>
        )}
      </div>
      <table className="tx" aria-label="Transcript subjects">
        <thead>
          <tr>
            {hasCodes && <th scope="col">Code</th>}
            <th scope="col">Subject studied</th>
            <th scope="col" className="num">
              Grade<span className="max-[760px]:hidden"> obtained</span>
            </th>
            {hasCredits && <th scope="col" className="num">Credits</th>}
          </tr>
        </thead>
        <tbody>
          {record.subjects.map((subject, index) => (
            <tr key={index}>
              {hasCodes && <td className="code">{subject.code}</td>}
              <td className="subj">{subject.name}</td>
              <td className="num">
                <span className="gradetext">{subject.grade}</span>
              </td>
              {hasCredits && <td className="num">{subject.credits}</td>}
            </tr>
          ))}
        </tbody>
        {record.credits != null && (
          <tfoot>
            <tr>
              <td colSpan={hasCodes ? 3 : 2} className="text-right">Total credits awarded</td>
              <td className="num">{record.credits}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </Card>
  );
}

function recordDetails(result: VerificationResult): {
  fields: RecordField[];
  extra?: ReactNode;
  note?: ReactNode;
} {
  if (!result.record) {
    return {
      fields: [["Search entry", result.id, true]],
      note: "Check the reference or name as printed and try again.",
    };
  }

  switch (result.type) {
    case "cert": {
      const { record } = result;
      let note: ReactNode;
      if (record.status === "superseded") {
        note = (
          <>
            {record.supersedeReason} The replacement reference is{" "}
            <strong>{record.supersededBy}</strong>.
          </>
        );
      }
      if (record.status === "revoked") {
        note = (
          <>
            {record.revokeReason} Revoked on{" "}
            <strong>{formatRecordDate(record.revokedOn)}</strong>.
          </>
        );
      }
      return {
        fields: [
          ["Qualification / program name", record.progName, true],
          ["Certificate reference no", result.id],
          ["Qualification / program code", record.progCode],
          ["Qualification level", record.level],
          ["Total credits", record.credits == null ? undefined : `${record.credits} credits`],
          ["Overall result", record.overallResult],
          ["Date of issue", formatRecordDate(record.issued)],
          ["Learner reference no", record.learnerRef],
          ["Awarded to", record.name, true],
          ["Delivered at", record.centre, true],
        ],
        extra: <Transcript record={record} />,
        note,
      };
    }
    case "centre": {
      const { record } = result;
      return {
        fields: [
          ["Centre name", record.name, true],
          ["Centre approval ID", result.id],
          ["Location", record.loc],
          ["Approved since", record.since],
          ["Approval valid through", record.through],
        ],
        extra: (
          <Card icon="list" title="Approved scope of delivery">
            <ul className="scope">
              {record.scope.map((entry) => (
                <li key={entry}>
                  <Icon name="check" />
                  {entry}
                </li>
              ))}
            </ul>
          </Card>
        ),
        note: record.status === "suspended" ? record.suspendNote : undefined,
      };
    }
    case "member": {
      const { record } = result;
      return {
        fields: [
          ["Full name", record.name, true],
          ["Membership number", result.id],
          ["Record status", record.status === "active" ? "Active" : "Inactive"],
          ["Membership level", record.tier],
          ["Membership title", record.title || "—", true],
          ["Designatory letters", record.post || "—"],
          ["Member since", record.since],
        ],
        note: record.status === "inactive" ? record.inactiveNote : undefined,
      };
    }
  }
}

export function PortalResult({
  result,
  onBack,
  headingRef,
}: {
  result: VerificationResult;
  onBack: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const [downloadState, setDownloadState] = useState<"idle" | "downloading" | "error">("idle");
  const letterRequest = useRef<AbortController | null>(null);
  useEffect(() => () => letterRequest.current?.abort(), []);

  const card = recordCards[result.type];
  const [title, message, tone, icon] =
    statusText[result.record?.status ?? card.missing];
  const { fields, extra, note } = recordDetails(result);
  const timestamp = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(result.checkedAt));

  async function downloadVerificationLetter() {
    if (letterRequest.current) return;

    const request = new AbortController();
    letterRequest.current = request;
    setDownloadState("downloading");

    try {
      const response = await fetch("/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/pdf" },
        body: JSON.stringify({ type: result.type, query: result.id }),
        signal: request.signal,
      });
      if (!response.ok || response.headers.get("Content-Type") !== "application/pdf") throw new Error();

      const file = await response.blob();
      if (request.signal.aborted) return;

      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1]
        ?? "AIPQ-Verification-Letter.pdf";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setDownloadState("idle");
    } catch {
      if (!request.signal.aborted) setDownloadState("error");
    } finally {
      letterRequest.current = null;
    }
  }

  const downloading = downloadState === "downloading";
  const downloadLabel = downloading ? "Preparing letter…" : "Download verification letter";

  return (
    <main>
      <section className="result-top">
        <div className="wrap">
          <div className="result-actions">
            <button className="backlink" type="button" onClick={onBack}>
              <Icon name="back" />
              New verification
            </button>
            <button
              className="result-download-mobile"
              type="button"
              disabled={downloading}
              onClick={downloadVerificationLetter}
            >
              <Icon name="download" />
              {downloadLabel}
            </button>
          </div>
          <div className="statusbanner">
            <div className={`mark mark--${tone}`}>
              <Icon name={icon} />
            </div>
            <div className="st">
              <h1 ref={headingRef} tabIndex={-1}>
                {result.isDemo ? `Demo record · ${title}` : title}
              </h1>
              <p>{result.isDemo ? "Sample data for testing." : message}</p>
            </div>
            <div className="meta">
              <div className="vref">Verification reference</div>
              <div className="vval">{result.reference}</div>
              <div className="vtime">Checked {timestamp}</div>
            </div>
          </div>
          {note && (
            <div className={`alertline alertline--${tone}`}>
              <Icon name={tone === "warn" ? "warning" : "info"} />
              <p>{note}</p>
            </div>
          )}
          {downloadState === "error" && (
            <div className="alertline alertline--bad" role="alert">
              <Icon name="warning" />
              <p>The verification letter could not be downloaded. Please try again.</p>
            </div>
          )}
        </div>
      </section>

      <div className="result-body">
        <div className="wrap result-grid">
          <div>
            <Card
              icon={card.icon}
              title={card.title}
              tag={result.record ? undefined : "No match"}
            >
              <RecordFields fields={fields} />
            </Card>
            {extra}
          </div>
          <aside className="side" aria-label="Result options">
            {result.record && !result.isDemo && (
              <div className="card">
                <div className="issuer-badge">
                  <div>
                    <div className="t">{card.issuer}</div>
                    <div className="n">
                      American Institute of Professional Qualification
                    </div>
                  </div>
                </div>
              </div>
            )}
            <div className="sideactions">
              <button
                className="btn btn--navy"
                type="button"
                disabled={downloading}
                onClick={downloadVerificationLetter}
              >
                <Icon name="download" />
                {downloadLabel}
              </button>
            </div>
            {!result.isDemo && (
              <div className="govbox">
                <span className="kicker">Scope of this result</span>
                <p>
                  This result reflects the AIPQ register at the time of the check.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
