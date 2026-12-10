"use client";

import { useState, type FormEvent } from "react";
import { notifyError } from "@/components/admin-feedback";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { adminRepository } from "@/data/browser-repository";
import type { AdminRecord, RecordInput, Register, Subject } from "@/domain/admin";
import { registers } from "@/domain/registers";
import { Modal } from "@/components/ui";
import { RecordDetails } from "./record-details";

export function RecordDialog({ register, record, editable, close, saved, onEdit, initialEditing, onCancelEdit }: {
  register: Register; record?: AdminRecord; editable: boolean; close: () => void; saved: () => void;
  onEdit?: () => void;
  initialEditing?: boolean;
  onCancelEdit?: () => void;
}) {
  const definition = registers[register];
  const [editing, setEditing] = useState(!record || Boolean(initialEditing));
  const [status, setStatus] = useState(record?.status ?? definition.statuses[0]);
  const [subjects, setSubjects] = useState(record?.subjects ?? []);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const isReport = register === "reports";
  const visibleFields = definition.fields.filter((field) => !field.status || field.status === status);

  function editSubject(key: string, field: keyof Omit<Subject, "key">, value: string) {
    setSubjects((previous) => previous.map((subject) => subject.key === key ? { ...subject, [field]: value } : subject));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const read = (key: string) => String(values.get(key) ?? "").trim();
    const details = Object.fromEntries(visibleFields.map(({ key }) => [key, read(`detail-${key}`)]));
    const input: RecordInput = {
      reference: record?.reference ?? read("reference").toUpperCase(),
      name: isReport && record ? record.name : read("name"),
      summary: isReport && record ? record.summary : read("summary"),
      date: isReport && record ? record.date : read("date"),
      status, details, subjects,
    };

    setError("");
    setPending(true);
    try {
      await adminRepository.execute({ type: "save", register, input, id: record?.id });
      saved();
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "Unable to save this record.");
    } finally {
      setPending(false);
    }
  }

  function cancelEdit() {
    if (onCancelEdit) {
      onCancelEdit();
      return;
    }
    if (!record) {
      close();
      return;
    }
    setEditing(false);
    setError("");
    setStatus(record.status);
    setSubjects(record.subjects);
  }

  const title = editing ? record ? `Edit ${definition.singular.toLowerCase()}` : definition.create! : definition.singular;
  return (
    <Modal title={title} subtitle={record?.reference} close={close} wide>
      {editing ? (
        <form onSubmit={submit}>
          <div className="modal-body form-grid">
            <label>{definition.reference}<input name="reference" defaultValue={record?.reference} placeholder={definition.example} readOnly={Boolean(record)} maxLength={120} required /></label>
            <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}>{definition.statuses.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>{definition.name}<input name="name" defaultValue={record?.name} readOnly={isReport} maxLength={200} required /></label>
            <label>{definition.summary}<input name="summary" defaultValue={record?.summary} readOnly={isReport} maxLength={200} required /></label>
            <label>{definition.date}<input name="date" type="date" defaultValue={record?.date} readOnly={isReport} required /></label>
            {visibleFields.map((field) => {
              const name = `detail-${field.key}`;
              const readOnly = Boolean(isReport && field.key !== "notes" || field.key === "learnerReference" && record?.details[field.key]);
              const props = { name, required: field.required, readOnly, defaultValue: record?.details[field.key] };
              return (
                <label key={field.key} className={field.type === "textarea" ? "full-span" : undefined}>
                  {field.label}
                  {field.type === "textarea"
                    ? <textarea rows={3} maxLength={3000} {...props} />
                    : <input type={field.type ?? "text"} min={field.type === "number" ? 0 : undefined} maxLength={200} {...props} />}
                </label>
              );
            })}
            {register === "certificates" && (
              <div className="full-span subject-editor">
                <div className="form-section-heading"><h3>Transcript subjects</h3><button type="button" className="button secondary" onClick={() => setSubjects([...subjects, { key: crypto.randomUUID(), code: "", name: "", grade: "", credits: "" }])}><Plus size={16} /> Add subject</button></div>
                {subjects.length === 0 && <p className="muted">No transcript subjects added.</p>}
                {subjects.map((subject, index) => (
                  <fieldset className="subject-fields" key={subject.key}>
                    <legend>Subject {index + 1}</legend>
                    <label>Name<input maxLength={200} value={subject.name} onChange={(event) => editSubject(subject.key, "name", event.target.value)} required /></label>
                    <label>Code<input maxLength={40} value={subject.code} onChange={(event) => editSubject(subject.key, "code", event.target.value)} /></label>
                    <label>Grade<input maxLength={40} value={subject.grade} onChange={(event) => editSubject(subject.key, "grade", event.target.value)} required /></label>
                    <label>Credits<input type="number" min={0} value={subject.credits} onChange={(event) => editSubject(subject.key, "credits", event.target.value)} /></label>
                    <button type="button" aria-label={`Remove subject ${index + 1}`} className="icon-button" onClick={() => setSubjects(subjects.filter((item) => item.key !== subject.key))}><Trash2 size={17} /></button>
                  </fieldset>
                ))}
              </div>
            )}
            {error && <p className="form-error full-span" role="alert">{error}</p>}
          </div>
          <div className="modal-footer"><button type="button" className="button secondary" onClick={cancelEdit}>Cancel</button><button className="button primary" disabled={pending}>{pending ? "Saving…" : record ? "Save changes" : definition.create}</button></div>
        </form>
      ) : record && (
        <>
          <RecordDetails register={register} record={record} showIdentity={editable} />
          <div className="modal-footer"><button type="button" onClick={close} className="button secondary">Close</button>{editable && <button type="button" className="button primary" onClick={onEdit ?? (() => setEditing(true))}><Pencil size={16} /> Edit record</button>}</div>
        </>
      )}
    </Modal>
  );
}
