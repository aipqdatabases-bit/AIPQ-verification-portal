"use client";

import { useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { notifyError } from "@/components/admin-feedback";
import { Check, type LucideIcon } from "lucide-react";
import { Modal } from "@/components/ui";

export function RequiredMark() {
  return <span className="required-mark" aria-hidden="true"> *</span>;
}

export function CreateField({ label, hint, optional, className, ...input }: ComponentProps<"input"> & {
  label: string;
  hint?: string;
  optional?: boolean;
}) {
  const id = useId();
  return <div className={["register-create-field", className].filter(Boolean).join(" ")}>
    <label htmlFor={id}><span>{label}{input.required && <RequiredMark />}{optional && <span className="muted"> (optional)</span>}</span></label>
    <input {...input} id={id} aria-describedby={hint ? `${id}-hint` : undefined} />
    {hint && <small id={`${id}-hint`}>{hint}</small>}
  </div>;
}

export function RegisterCreateDialog({ title, subtitle, icon: Icon, action, close, save, children, compact, available = true, pendingAction = "Adding…" }: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  action: string;
  close: () => void;
  save: (form: FormData) => Promise<void>;
  children: ReactNode;
  compact?: boolean;
  available?: boolean;
  pendingAction?: string;
}) {
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function dismiss() {
    if (!submitting.current) close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !available) return;
    const form = new FormData(event.currentTarget);
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await save(form);
    } catch (cause) {
      submitting.current = false;
      setPending(false);
      notifyError(setError, cause instanceof Error ? cause.message : "The record could not be saved.");
    }
  }

  return <Modal title={title} subtitle={subtitle} icon={<span className="centre-heading-icon"><Icon size={17} aria-hidden="true" /></span>}
    close={dismiss} wide={!compact} className="register-create-dialog">
    <form method="post" onSubmit={submit} aria-busy={pending}>
      <div className="modal-body register-create-body">
        {available ? <fieldset className="admin-form-content register-create-fields" disabled={pending}>{children}</fieldset>
          : <p role="alert">The form is temporarily unavailable. Close it and try again.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <div className="modal-footer">
        <button className="button secondary" type="button" onClick={dismiss} disabled={pending}>Cancel</button>
        <button className="button primary" type="submit" disabled={!available || pending}>
          <Check size={16} aria-hidden="true" /> {pending ? pendingAction : action}
        </button>
      </div>
    </form>
  </Modal>;
}
