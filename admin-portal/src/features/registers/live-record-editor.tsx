"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { adminMutation } from "@/data/admin-requests";
import type { CatalogueSubject, EditorData, EditorRecord, LiveRegister } from "@/domain/live";
import { registers } from "@/domain/registers";

type ChoiceValue = { value: string; label: string; disabled?: boolean };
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
    {values.map(({ value, label, disabled }) => <option key={value} value={value} disabled={disabled}>{label}</option>)}
  </select></label>;
}

function ProgrammeSubjects({ current }: { current: EditorRecord | null }) {
  const [ids, setIds] = useState(() => Array.from({ length: current?.subjects?.length || 1 }, (_, index) => index + 1));
  const [nextId, setNextId] = useState(ids.length + 1);
  return (
    <fieldset className="admin-fieldset">
      <legend>Subjects and credits</legend>
      {ids.map((id, index) => {
        const subject = current?.subjects?.[id - 1];
        return <div className="programme-subject" key={id}>
          <TextField name="subjectCode" label={`Subject ${index + 1} code`} value={subject?.code} max={32} required />
          <TextField name="subjectName" label="Subject name" value={subject?.name} required />
          <label className="field">Credits<input name="subjectCredits" type="number" min="0" max="10000" step="1" defaultValue={subject?.credits ?? 0} required /></label>
          <button className="icon-button" type="button" aria-label={`Remove subject ${index + 1}`} disabled={ids.length === 1}
            onClick={() => setIds(ids.filter((row) => row !== id))}><Trash2 size={16} /></button>
        </div>;
      })}
      <button className="button secondary" type="button" disabled={ids.length >= 100} onClick={() => {
        setIds([...ids, nextId]);
        setNextId(nextId + 1);
      }}><Plus size={16} /> Add subject</button>
    </fieldset>
  );
}

function TranscriptFields({ subjects, grades, editing }: { subjects: CatalogueSubject[]; grades: string[]; editing: boolean }) {
  if (subjects.length === 0) return null;
  return (
    <fieldset className="admin-fieldset"><legend>Transcript grades</legend>
      <div className="form-grid">{subjects.map((subject, index) => (
        <SelectField key={index} name="grade" label={`${subject.name}${subject.credits == null ? "" : ` (${subject.credits} credits)`}`}
          initial={subject.grade} required={!editing || Boolean(subject.grade)}
          values={[...new Set([...grades, ...(subject.grade ? [subject.grade] : [])])].map((grade) => ({ value: grade, label: grade }))} />
      ))}</div>
    </fieldset>
  );
}

export function LiveRecordEditor({ register, data, levelAction, close, resultBase }: {
  register: LiveRegister; data: EditorData; levelAction: "create" | "edit" | null; close: string; resultBase: string;
}) {
  const router = useRouter();
  const current = data.record;
  const [programme, setProgramme] = useState(current?.programme ?? "");
  const [originalLevel, setOriginalLevel] = useState("");
  const [admission, setAdmission] = useState(current ? current.admission ?? "" : "programme");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const selected = data.programmes.find(({ reference }) => reference === programme);
  const level = data.levels.find(({ name }) => name === originalLevel);
  const existingProgramme = current?.programme && !data.programmes.some((item) => item.reference === current.programme)
    ? [{ value: current.programme, label: current.programme }] : [];
  const programmes = [...existingProgramme, ...data.programmes.map((item) => ({
    value: item.reference, label: `${item.reference} · ${item.name}`,
    disabled: register === "certificates" && !current && (!item.subjects.length || !item.grades.length || !item.level),
  }))];
  const centres = data.centres.filter((item) => item.reference === current?.centre ||
    (item.status === "approved" && selected && (item.scope.includes(selected.reference) || item.scope.includes(selected.name))))
    .map((item) => ({ value: item.reference, label: item.name }));
  const today = new Date().toISOString().slice(0, 10);
  const fields = registers[register];
  const heading = levelAction === "edit" ? "Edit membership level" : levelAction === "create" ? "Add membership level"
    : current ? `Edit ${fields.singular.toLowerCase()}` : fields.create;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = {
      ...Object.fromEntries(form), register, action: levelAction === "edit" ? "level-edit" : levelAction ? "level" : current ? "edit" : "create",
      reference: current?.reference, version: current?.version,
    };
    if (register === "certificates") payload.grades = form.getAll("grade");
    if (register === "centres") payload.scope = form.getAll("scope");
    if (register === "programmes") {
      payload.subjects = form.getAll("subjectCode").map((code, index) => ({
        code, name: form.getAll("subjectName")[index], credits: Number(form.getAll("subjectCredits")[index]),
      }));
      payload.grades = String(form.get("gradeScale")).split(",").map((grade) => grade.trim()).filter(Boolean);
    }
    setPending(true);
    setError("");
    try {
      const response = await adminMutation<{ reference?: string }>("manage", payload);
      router.replace(response.reference ? `${resultBase}${resultBase.includes("?") ? "&" : "?"}record=${encodeURIComponent(response.reference)}` : close);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The record could not be saved.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel admin-editor" aria-label={heading}>
      <div className="panel-heading"><div><h2>{heading}</h2>{current && <p>{current.reference}</p>}</div></div>
      <form className="modal-body admin-editor-form" method="post" onSubmit={submit}>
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
                {register === "programmes" && <>
                  <TextField name="code" label="Programme code" value={current?.reference} max={32} readOnly={Boolean(current)} required />
                  <TextField name="level" label="Qualification level" value={current?.level} required />
                  <TextField name="gradeScale" label="Allowed grades (comma separated)" value={current?.grades?.join(", ")} max={1650} required />
                </>}
                {register === "certificates" && <>
                  {current
                    ? <TextField name="programme" label="Programme code" value={current.programme} readOnly />
                    : <SelectField name="programme" label="Programme" values={programmes} initial={programme} onChange={setProgramme} required />}
                  <SelectField key={programme} name="centre" label="Delivering centre" values={centres} initial={current?.centre} required={!current} />
                  {!current && <SelectField name="registrar" label="Registrar" initial="AIPQUSA" values={[
                    { value: "AIPQUSA", label: "AIPQUSA · AIPQ registration" },
                    ...[...new Set(data.centres.map((centre) => centre.registrar).filter((code): code is string => Boolean(code) && code !== "AIPQUSA"))]
                      .map((code) => ({ value: code, label: code })),
                  ]} required />}
                  <TextField name="date" label="Issue date" type="date" value={current?.date ?? today} required />
                  <TextField name="maskedIdentity" label="Masked identity document number" value={current?.maskedIdentity} max={64} />
                  <TextField name="overallResult" label="Overall result" value={current?.overallResult} max={100} />
                </>}
                {register === "centres" && <>
                  <TextField name="location" label="Location" value={current?.location} required />
                  {!current && <TextField name="country" label="Two-letter country code" max={2} required />}
                  <TextField name="registrar" label="Registrar code" value={current?.registrar} max={32} />
                  <TextField name="contact" label="Contact name" value={current?.contact} />
                  <TextField name="email" label="Contact email" type="email" value={current?.email} max={254} />
                  <TextField name="date" label="Approved since" type="date" value={current?.date ?? today} required />
                  <TextField name="validThrough" label="Approval valid through" type="date" value={current?.validThrough} required />
                </>}
                {register === "memberships" && <>
                  <TextField name="email" label="Email" type="email" value={current?.email} max={254} />
                  <SelectField name="level" label="Membership level" initial={current?.level} required
                    values={data.levels.map((level) => ({ value: level.name, label: level.name, disabled: !level.designation && level.name !== current?.level }))} />
                  <TextField name="title" label="Membership title" value={current?.title} />
                  <TextField name="letters" label="Designatory letters" value={current?.letters} max={32} />
                  <SelectField name="admission" label="Admission route" initial={admission} onChange={setAdmission} required={current?.admission !== null}
                    values={[{ value: "programme", label: "Completed an AIPQ programme" }, { value: "experience", label: "Admitted on work experience" }]} />
                  {admission === "programme" && <>
                    <SelectField name="programme" label="Programme" values={programmes} initial={programme} onChange={setProgramme} required />
                    <SelectField key={programme} name="centre" label="Approved centre" values={centres} initial={current?.centre} required />
                    <TextField name="credential" label="Certificate reference" value={current?.credential} max={120} />
                  </>}
                  <TextField name="date" label="Activation date" type="date" value={current?.date ?? today} required />
                  <TextField name="expires" label="Expiry date" type="date" value={current?.expires} required={current?.expires !== null} />
                  <SelectField name="payment" label="Payment status" initial={current ? current.payment : "paid"} required={current?.payment !== null}
                    values={[{ value: "paid", label: "Paid" }, { value: "due", label: "Payment due" }, { value: "overdue", label: "Overdue" }, { value: "waived", label: "Waived" }]} />
                </>}
              </div>
              {register === "programmes" && <ProgrammeSubjects current={current} />}
              {register === "certificates" && !current && !data.programmes.some((item) => item.subjects.length && item.grades.length && item.level) &&
                <p className="muted">Complete a programme’s subjects and grade scale before issuing certificates.</p>}
              {register === "certificates" && <TranscriptFields key={programme} editing={Boolean(current)}
                subjects={current?.subjects ?? selected?.subjects ?? []} grades={current?.gradeScale ?? selected?.grades ?? []} />}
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
        <div className="page-actions"><button type="submit" className="button primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
          <Link href={close} className="button secondary" prefetch={false}>Cancel</Link></div>
      </form>
    </section>
  );
}
