"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { notifyError } from "@/components/admin-feedback";
import { Trash2 } from "lucide-react";
import { Modal } from "@/components/ui";
import { adminMutation } from "@/data/admin-requests";
import type { EditorRecord, LiveRegister } from "@/domain/live";

export function DeleteRecordDialog({ name, reference, title, close, remove }: {
  name: string;
  reference: string;
  title: string;
  close: () => void;
  remove: (confirmation: string) => Promise<void>;
}) {
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const confirmed = confirmation.trim() === "confirm";

  function dismiss() {
    if (!submitting.current) close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await remove(confirmation);
    } catch (cause) {
      submitting.current = false;
      setPending(false);
      notifyError(setError, cause instanceof Error ? cause.message : "The record could not be deleted.");
    }
  }

  return <Modal title={title} subtitle={reference} close={dismiss} icon={<span className="delete-heading-icon"><Trash2 size={17} /></span>}
    className="register-create-dialog">
    <form method="post" onSubmit={submit} aria-busy={pending}>
      <div className="modal-body register-create-body delete-record-body">
        <p>Delete <strong>{name}</strong> from the register?</p>
        <label className="form-grid"><span>Type <strong>confirm</strong> to delete this record.</span>
          <input name="confirmation" autoComplete="off" maxLength={40} value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)} disabled={pending} required />
        </label>
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
      <div className="modal-footer">
        <button className="button secondary" type="button" onClick={dismiss} disabled={pending}>Cancel</button>
        <button className="button danger" type="submit" disabled={!confirmed || pending}>
          <Trash2 size={16} /> {pending ? "Deleting…" : "Delete record"}
        </button>
      </div>
    </form>
  </Modal>;
}

export function LiveDeleteRecordDialog({ register, record, title, close, result }: {
  register: LiveRegister;
  record: Pick<EditorRecord, "name" | "reference" | "version">;
  title: string;
  close: string;
  result: string;
}) {
  const router = useRouter();
  return <DeleteRecordDialog title={title} name={record.name} reference={record.reference} close={() => router.replace(close, { scroll: false })}
    remove={async (confirmation) => {
      await adminMutation("manage", { action: "delete", register, reference: record.reference, version: record.version, confirmation });
      router.replace(result, { scroll: false });
      router.refresh();
    }} />;
}
