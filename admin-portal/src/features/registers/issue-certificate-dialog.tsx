"use client";

import { useRouter } from "next/navigation";
import { cloneElement, useId, useRef, useState, type FormEvent, type ReactElement } from "react";
import { Check, Info, Plus } from "lucide-react";
import { Modal } from "@/components/ui";
import { adminMutation } from "@/data/admin-requests";
import type { EditorData } from "@/domain/live";

export type CertificateIssueOptions = Pick<EditorData, "programmes" | "centres">;
export type CertificateIssueInput = {
  name: string;
  dateOfBirth: string;
  passport: string;
  programme: string;
  centre: string;
  registrar: string;
  date: string;
  grades: string[];
};

function RequiredMark() {
  return <span className="issue-required" aria-hidden="true"> *</span>;
}

function IssueField({ label, required, children, hint }: {
  label: string; required?: boolean;
  children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
  hint?: string;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return <div className="issue-field">
    <label htmlFor={id}><span>{label}{required && <RequiredMark />}</span></label>
    {cloneElement(children, { id, "aria-describedby": hintId })}
    {hint && <small id={hintId} className="issue-field-hint">{hint}</small>}
  </div>;
}

export function IssueCertificateDialog({ options, close, issue, local = false }: {
  options: CertificateIssueOptions | null;
  close: () => void;
  issue: (input: CertificateIssueInput) => Promise<void>;
  local?: boolean;
}) {
  const [programme, setProgramme] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const canIssue = options?.programmes.some((item) => item.level && item.subjects.length && item.grades.length);
  const selected = options?.programmes.find((item) => item.reference === programme);
  const eligibleCentres = selected ? options?.centres.filter((centre) => centre.status === "approved"
    && (centre.scope.includes(selected.reference) || centre.scope.includes(selected.name))) : [];
  const registrarCodes = new Set(options?.centres.flatMap(({ registrar }) => registrar && registrar !== "AIPQUSA" ? [registrar] : []));
  const [today] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  });

  function dismiss() {
    if (!submitting.current) close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !options) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await issue({
        name: read("name"), dateOfBirth: read("dateOfBirth"), passport: read("passport"), programme: read("programme"),
        centre: read("centre"), registrar: read("registrar"), date: read("date"), grades: form.getAll("grade").map(String),
      });
    } catch (cause) {
      submitting.current = false;
      setPending(false);
      setError(cause instanceof Error ? cause.message : "The certificate could not be issued.");
    }
  }

  return (
    <Modal title="Issue a certificate" subtitle={local ? "Certificate and learner references are generated automatically."
      : "A reference for QR verification is generated automatically."}
      close={dismiss} wide className="issue-certificate-dialog"
      icon={<span className="issue-heading-icon"><Plus size={18} aria-hidden="true" /></span>}>
      <form method="post" onSubmit={submit} aria-busy={pending}>
        <div className="modal-body issue-certificate-body">
          {options ? <fieldset className="admin-form-content" disabled={pending}>
            <div className="form-grid">
              <IssueField label="Learner full name" required><input name="name" placeholder="e.g. Jane A. Smith" maxLength={200} required /></IssueField>
              <IssueField label="Learner reference"><input value="auto-generated" readOnly /></IssueField>
              <IssueField label="Date of birth"><input name="dateOfBirth" type="date" max={today} /></IssueField>
              <IssueField label="Passport no."><input name="passport" placeholder="X0000000" maxLength={64} /></IssueField>
              <IssueField label="Programme" required>
                <select name="programme" value={programme} onChange={(event) => setProgramme(event.target.value)} required>
                  <option value="">Select a programme…</option>
                  {options.programmes.map((item) => <option key={item.reference} value={item.reference}
                    disabled={!item.level || !item.subjects.length || !item.grades.length}>{item.reference} · {item.name}</option>)}
                </select>
              </IssueField>
              <IssueField label="Delivering centre" required hint="Add centres in the shared Centre Register.">
                <select key={programme} name="centre" defaultValue="" required>
                  <option value="">Select a centre…</option>
                  {eligibleCentres?.map((centre) => <option key={centre.reference} value={centre.reference}>{centre.name}</option>)}
                </select>
              </IssueField>
              <IssueField label="Registered by" required hint="Registrar segment of the learner reference.">
                <select name="registrar" defaultValue="AIPQUSA" required>
                  <option value="AIPQUSA">AIPQUSA — direct AIPQ registration</option>
                  {[...registrarCodes].map((code) => <option key={code}>{code}</option>)}
                </select>
              </IssueField>
              <IssueField label="Date issued" required><input name="date" type="date" defaultValue={today} required /></IssueField>
            </div>
            <p className="issue-guide"><Info size={16} aria-hidden="true" />
              <span>Subjects and credits come from the selected programme. Set each grade to issue the certificate. Issuing adds an audit entry.</span>
            </p>
            {!canIssue && <p className="muted">Configure subjects and allowed grades in the Programme Register to issue a certificate.</p>}
            {selected && eligibleCentres?.length === 0 && <p className="muted">No approved centre delivers this programme.</p>}
            {selected && <fieldset key={selected.reference} className="admin-fieldset">
              <legend>Transcript grades</legend>
              <div className="form-grid">{selected.subjects.map((subject, index) => (
                <IssueField key={subject.code ?? index} label={subject.credits == null ? subject.name : `${subject.name} (${subject.credits} credits)`} required>
                  <select name="grade" defaultValue="" required>
                    <option value="">Select a grade…</option>
                    {selected.grades.map((grade) => <option key={grade}>{grade}</option>)}
                  </select>
                </IssueField>
              ))}</div>
            </fieldset>}
          </fieldset> : <p role="alert">The issuance form is temporarily unavailable. Close it and try again.</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={dismiss} disabled={pending}>Cancel</button>
          <button type="submit" className="button primary" disabled={!canIssue || pending}>
            <Check size={16} aria-hidden="true" /> {pending ? "Issuing…" : "Issue certificate"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function LiveIssueCertificateDialog({ options, close, resultBase }: {
  options: CertificateIssueOptions | null; close: string; resultBase: string;
}) {
  const router = useRouter();
  return <IssueCertificateDialog options={options} close={() => router.replace(close, { scroll: false })}
    issue={async (input) => {
      const { reference } = await adminMutation<{ reference: string }>("manage", { ...input, action: "create", register: "certificates" });
      const separator = resultBase.includes("?") ? "&" : "?";
      router.replace(`${resultBase}${separator}record=${encodeURIComponent(reference)}`);
      router.refresh();
    }} />;
}
