"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { cloneElement, useId, useRef, useState, type FormEvent, type ReactElement } from "react";
import { notifyError } from "@/components/admin-feedback";
import { Check, Info, Plus } from "lucide-react";
import { Modal } from "@/components/ui";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { adminMutation } from "@/data/admin-requests";
import type { EditorData, EditorRecord } from "@/domain/live";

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
  maskedIdentity?: string;
  overallResult?: string;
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

export function IssueCertificateDialog({ options, close, issue, current, local = false }: {
  current?: EditorRecord;
  options: CertificateIssueOptions | null;
  close: () => void;
  issue: (input: CertificateIssueInput) => Promise<void>;
  local?: boolean;
}) {
  const [programme, setProgramme] = useState(current?.programme ?? "");
  const recordedCentre = current?.centre || current?.centreName || "";
  const [centre, setCentre] = useState(recordedCentre);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const selected = options?.programmes.find((item) => item.reference === programme);
  const keepingProgramme = Boolean(current && programme === current.programme);
  const programmeOptions = options?.programmes.map(({ reference, name }) => ({ value: reference, label: `${reference} · ${name}` })) ?? [];
  if (current?.programme && !programmeOptions.some(({ value }) => value === current.programme)) {
    programmeOptions.unshift({ value: current.programme, label: current.programme });
  }
  const configured = Boolean(selected?.level && selected.subjects.length && selected.grades.length);
  const eligibleCentres = options?.centres.filter((centre) => selected && centre.status === "approved"
    && (centre.scope.includes(selected.reference) || centre.scope.includes(selected.name))) ?? [];
  const centreOptions = eligibleCentres.map(({ reference, name }) => ({ value: reference, label: name }));
  if (keepingProgramme && recordedCentre && !centreOptions.some(({ value }) => value === recordedCentre)) {
    centreOptions.unshift({ value: recordedCentre, label: current?.centreName || recordedCentre });
  }
  const canIssue = keepingProgramme || (configured && eligibleCentres.some(({ reference }) => reference === centre));
  const subjects = keepingProgramme ? current?.subjects ?? [] : configured ? selected?.subjects ?? [] : [];
  const scales = keepingProgramme ? undefined : selected?.gradeScales;
  const grades = (keepingProgramme ? current?.gradeScale : null) ?? selected?.grades ?? [];
  const programmeUrl = local || !selected ? "/programmes" : `/programmes?${new URLSearchParams({ record: selected.reference, edit: "1" })}`;
  const registrarCodes = new Set(options?.centres.flatMap(({ registrar }) => registrar && registrar !== "AIPQUSA" ? [registrar] : []));
  const [today] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  });

  function dismiss() {
    if (!submitting.current) close();
  }

  function changeProgramme(reference: string) {
    if (reference === programme) return;
    setProgramme(reference);
    setCentre(reference === current?.programme ? recordedCentre : "");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !canIssue) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await issue({
        name: read("name"), dateOfBirth: read("dateOfBirth"), passport: read("passport"), programme,
        centre: current && !current.centre && centre === recordedCentre ? "" : centre,
        registrar: read("registrar"), date: read("date"), grades: form.getAll("grade").map(String),
        ...(current ? { maskedIdentity: read("maskedIdentity"), overallResult: read("overallResult") } : {}),
      });
    } catch (cause) {
      submitting.current = false;
      setPending(false);
      notifyError(setError, cause instanceof Error ? cause.message : "The certificate could not be issued.");
    }
  }

  return (
    <Modal title={current ? "Edit certificate" : "Issue a certificate"} subtitle={current ? current.reference : local ? "Certificate and learner references are generated automatically."
      : "A reference for QR verification is generated automatically."}
      close={dismiss} wide className="issue-certificate-dialog"
      icon={<span className="issue-heading-icon"><Plus size={18} aria-hidden="true" /></span>}>
      <form method="post" onSubmit={submit} aria-busy={pending}>
        <div className="modal-body issue-certificate-body">
          {options ? <fieldset className="admin-form-content" disabled={pending}>
            <div className="form-grid">
              <IssueField label="Learner full name" required><input name="name" defaultValue={current?.name} placeholder="e.g. Jane A. Smith" maxLength={200} required /></IssueField>
              <IssueField label="Learner reference"><input value={current ? current.learnerReference ?? "" : "auto-generated"} readOnly /></IssueField>
              <IssueField label="Date of birth"><input name="dateOfBirth" type="date" max={today} defaultValue={current?.dateOfBirth ?? ""} /></IssueField>
              <IssueField label="Passport no."><input name="passport" placeholder="X0000000" maxLength={64} defaultValue={current?.passport ?? ""} /></IssueField>
              <SearchableSelect label="Program" name="programme" placeholder="Search programs" required
                options={programmeOptions} value={programme} onChange={changeProgramme} />
              <SearchableSelect key={programme} label="Delivering centre" name="centre" required
                placeholder={selected ? "Search centres" : "Select a program first"} hint="Add centres in the shared Centre Register."
                disabled={centreOptions.length === 0}
                options={centreOptions}
                value={centre} onChange={setCentre} />
              <IssueField label="Registered by" required hint="Registrar segment of the learner reference.">
                {current ? <input value={current.registrar ?? ""} readOnly /> : <select name="registrar" defaultValue="AIPQUSA" required>
                  <option value="AIPQUSA">AIPQUSA — direct AIPQ registration</option>
                  {[...registrarCodes].map((code) => <option key={code}>{code}</option>)}
                </select>}
              </IssueField>
              <IssueField label="Date issued" required><input name="date" type="date" defaultValue={current?.date ?? today} required /></IssueField>
              {current && !current.passport && <IssueField label="Masked identity document number"><input name="maskedIdentity" defaultValue={current.maskedIdentity ?? ""} maxLength={64} /></IssueField>}
              {current && <IssueField label="Overall result"><input key={programme} name="overallResult" defaultValue={keepingProgramme ? current.overallResult ?? "" : ""} maxLength={100} /></IssueField>}
            </div>
            {!keepingProgramme && <><p className="issue-guide"><Info size={16} aria-hidden="true" />
              <span>{current ? "Changing the program replaces the transcript. Choose a delivering centre and enter the new grades before saving." : "Subjects and credits come from the selected program. Set each grade to issue the certificate. Issuing adds an audit entry."}</span>
            </p>
            {options.programmes.length === 0 && <p className="muted">Add a program in the <Link className="text-link" href={programmeUrl}>Program Register</Link> to issue a certificate.</p>}
            {selected && !configured && <p className="muted">This program needs a qualification level, subjects and allowed grades before you can issue a certificate. <Link className="text-link" href={programmeUrl}>Open Program Register</Link></p>}
            {selected && eligibleCentres.length === 0 && <p className="muted">No approved centre delivers this program.</p>}
            </>}
            {subjects.length > 0 && <fieldset key={programme} className="admin-fieldset">
              <legend>Transcript grades</legend>
              <div className="form-grid">{subjects.map((subject, index) => (
                <IssueField key={index} label={subject.credits == null ? subject.name : `${subject.name} (${subject.credits} credits)`} required={!keepingProgramme || Boolean(subject.grade)}>
                  <select name="grade" defaultValue={subject.grade ?? (keepingProgramme ? "" : subject.defaultGrade) ?? ""} required={!keepingProgramme || Boolean(subject.grade)}>
                    <option value="">Select a grade…</option>
                    {[...new Set([...(subject.allowedGrades ?? scales?.[subject.scale ?? 0]?.grades ?? grades), ...(subject.grade ? [subject.grade] : [])])].map((grade) => <option key={grade}>{grade}</option>)}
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
            <Check size={16} aria-hidden="true" /> {current ? (pending ? "Saving…" : "Save changes") : (pending ? "Issuing…" : "Issue certificate")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function LiveIssueCertificateDialog({ options, close, resultBase, current }: {
  current?: EditorRecord;
  options: CertificateIssueOptions | null; close: string; resultBase: string;
}) {
  const router = useRouter();
  return <IssueCertificateDialog options={options} current={current} close={() => router.replace(close, { scroll: false })}
    issue={async (input) => {
      const { reference } = await adminMutation<{ reference: string }>("manage", { ...input, action: current ? "edit" : "create", reference: current?.reference, version: current?.version, register: "certificates" });
      const separator = resultBase.includes("?") ? "&" : "?";
      router.replace(`${resultBase}${separator}record=${encodeURIComponent(reference)}`);
      router.refresh();
    }} />;
}
