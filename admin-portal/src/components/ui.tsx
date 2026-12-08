"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { statusTone } from "@/domain/registers";

export const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export function formatDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={`status-badge tone-${statusTone(status)}`}>{status}</span>;
}

export function PageHeading({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <div className="page-heading">
      <div><h1>{title}</h1><p>{description}</p></div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Modal({ title, subtitle, close, children, wide = false }: {
  title: string; subtitle?: string; close: () => void; children: ReactNode; wide?: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      className={`modal${wide ? " modal-wide" : ""}`}
      ref={dialog}
      aria-labelledby={id}
      onCancel={(event) => { event.preventDefault(); close(); }}
    >
      <div className="modal-heading">
        <div><h2 id={id}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <button className="icon-button" type="button" onClick={close} aria-label="Close dialog"><X /></button>
      </div>
      {children}
    </dialog>
  );
}
