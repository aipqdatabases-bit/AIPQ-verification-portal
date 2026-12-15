"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { notifyError } from "@/components/admin-feedback";
import { Modal } from "@/components/ui";
import { adminMutation } from "@/data/admin-requests";
import type { CatalogueSubject, EditorData, LiveRegister } from "@/domain/live";
import { registers } from "@/domain/registers";

type ChoiceValue = { value: string; label: string };
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function TextField({ name, label, value, type = "text", required = false, max = 200, readOnly = false }: {
  name: string; label: string; value?: string | null; type?: string; required?: boolean; max?: number; readOnly?: boolean;
}) {
  const legacyDate = type === "date" && value && !isoDatePattern.test(value) ? value : null;
  return <label className="field">{label}<input name={name} type={type} defaultValue={legacyDate ? "" : value ?? ""} required={required && !legacyDate}
    maxLength={max} readOnly={readOnly} />{legacyDate && <small className="muted">Recorded date · {legacyDate}</small>}</label>;
}

function SelectField({ name, label, values, initial, required = false, onChange }: {
  name: string; label: string; values: ChoiceValue[]; initial?: string | null; required?: boolean; onChange?: (value: string) => void;
}) {
  return <label className="field">{label}<select name={name} defaultValue={initial ?? ""} required={required}
    onChange={onChange && ((event) => onChange(event.target.value))}>
    <option value="">Choose {label.toLowerCase()}</option>
    {values.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
  </select></label>;
}

function TranscriptFields({ subjects, grades, editing }: { subjects: CatalogueSubject[]; grades: string[]; editing: boolean }) {
  if (subjects.length === 0) return null;
  return (
    <fieldset className="admin-fieldset"><legend>Transcript grades</legend>
      <div className="form-grid">{subjects.map((subject, index) => (
        <SelectField key={index} name="grade" label={`${subject.name}${subject.credits == null ? "" : ` (${subject.credits} credits)`}`}
          initial={subject.grade} required={!editing || Boolean(subject.grade)}
          values={[...new Set([...(subject.allowedGrades ?? grades), ...(subject.grade ? [subject.grade] : [])])].map((grade) => ({ value: grade, label: grade }))} />
      ))}</div>
    </fieldset>
  );
}

export function LiveRecordEditor({ register, data, levelAction, close, resultBase }: {
  register: LiveRegister; data: EditorData; levelAction: "create" | "edit" | null; close: string; resultBase: string;
}) {
  const router = useRouter();
  const current = data.record;
  const [originalLevel, setOriginalLevel] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const selected = data.programmes.find(({ reference }) => reference === current?.programme);
  const level = data.levels.find(({ name }) => name === originalLevel);
  const centres = data.centres.filter((item) => item.reference === current?.centre ||
    (item.status === "approved" && selected && (item.scope.includes(selected.reference) || item.scope.includes(selected.name))))
    .map((item) => ({ value: item.reference, label: item.name }));
  if (current?.centre && !centres.some(({ value }) => value === current.centre)) {
    centres.unshift({ value: current.centre, label: current.centreName || current.centre });
  }
  const today = new Date().toISOString().slice(0, 10);
  const fields = registers[register];
  const heading = levelAction === "edit" ? "Edit membership level" : levelAction === "create" ? "Add membership level"
    : current ? `Edit ${fields.singular.toLowerCase()}` : fields.create;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = {
      ...Object.fromEntries(form), register, action: levelAction === "edit" ? "level-edit" : levelAction ? "level" : current ? "edit" : "create",
      reference: current?.reference, version: current?.version,
    };
    if (register === "certificates") payload.grades = form.getAll("grade");
    if (register === "centres") payload.scope = form.getAll("scope");
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const response = await adminMutation<{ reference?: string }>("manage", payload);
      router.replace(response.reference ? `${resultBase}${resultBase.includes("?") ? "&" : "?"}record=${encodeURIComponent(response.reference)}` : close);
      router.refresh();
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The record could not be saved.");
      submitting.current = false;
      setPending(false);
    }
  }

  const content = <>
        <fieldset className="admin-form-content" disabled={pending}>
          {levelAction ? (
            <div className="form-grid">
              {levelAction === "edit" && <SelectField name="originalLevel" label="Existing membership level" required onChange={setOriginalLevel}
                values={data.levels.filter((item) => item.designation).map((item) => ({ value: item.name, label: item.name }))} />}
              <TextField key={`name:${originalLevel}`} name="name" label="Level name" value={level?.name} required />
              <TextField key={`designation:${originalLevel}`} name="designation" label="Default designation (starts with F or A)" value={level?.designation} max={32} required />
            </div>
          ) : (
            <>
              <div className="form-grid">
                <TextField name="name" label={fields.name} value={current?.name} required />
                {register === "certificates" && <>
                  <TextField name="learnerReference" label="Learner reference" value={current?.learnerReference} readOnly />
                  <TextField name="dateOfBirth" label="Date of birth" type="date" value={current?.dateOfBirth} />
                  <TextField name="passport" label="Passport no." value={current?.passport} max={64} />
                  <TextField name="programme" label="Programme" value={current?.programme} readOnly />
                  <SelectField name="centre" label="Delivering centre" values={centres} initial={current?.centre} />
                  <TextField name="registrar" label="Registered by" value={current?.registrar} readOnly />
                  <TextField name="date" label="Date issued" type="date" value={current?.date ?? today} required />
                  {!current?.passport && <TextField name="maskedIdentity" label="Masked identity document number" value={current?.maskedIdentity} max={64} />}
                  <TextField name="overallResult" label="Overall result" value={current?.overallResult} max={100} />
                </>}
                {register === "centres" && <>
                  <TextField name="location" label="Location" value={current?.location} required />
                  {!current && <TextField name="country" label="Two-letter country code" max={2} required />}
                  <TextField name="registrar" label="Registrar code" value={current?.registrar} max={32} />
                  <TextField name="contact" label="Contact name" value={current?.contact} />
                  <TextField name="email" label="Contact email" type="email" value={current?.email} max={254} />
                  <TextField name="date" label="Approved since" type="date" value={current?.date ?? today} required />
                  <TextField name="validThrough" label="Approval valid through" type="date" value={current?.validThrough} />
                </>}
              </div>
              {register === "certificates" && <TranscriptFields editing
                subjects={current?.subjects ?? []} grades={current?.gradeScale ?? selected?.grades ?? []} />}
              {register === "centres" && (
                <fieldset className="admin-fieldset"><legend>Approved programmes</legend>
                  <div className="admin-checks">
                    {[...data.programmes.map((item) => ({ code: item.reference, name: `${item.reference} · ${item.name}` })),
                      ...(current?.scope ?? []).filter((code) => !data.programmes.some((item) => item.reference === code)).map((code) => ({ code, name: code })),
                    ].map(({ code, name }) => <label key={code}><input type="checkbox" name="scope" value={code} defaultChecked={current?.scope?.includes(code)} /> {name}</label>)}
                  </div>
                </fieldset>
              )}
            </>
          )}
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
  </>;
  const save = <button type="submit" className="button primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button>;
  if (levelAction) {
    return <section className="panel admin-editor" aria-label={heading}>
      <div className="panel-heading"><div><h2>{heading}</h2>{current && <p>{current.reference}</p>}</div></div>
      <form className="modal-body admin-editor-form" method="post" onSubmit={submit}>
        {content}
        <div className="page-actions">{save}<Link href={close} className="button secondary" prefetch={false}>Cancel</Link></div>
      </form>
    </section>;
  }

  function dismiss() {
    if (!submitting.current) router.replace(close, { scroll: false });
  }

  return <Modal title={heading ?? "Edit record"} subtitle={current?.reference} close={dismiss} wide className="register-create-dialog">
    <form method="post" onSubmit={submit} aria-busy={pending}>
      <div className="modal-body register-create-body admin-editor-form">{content}</div>
      <div className="modal-footer">
        <button type="button" className="button secondary" onClick={dismiss} disabled={pending}>Cancel</button>
        {save}
      </div>
    </form>
  </Modal>;
}
