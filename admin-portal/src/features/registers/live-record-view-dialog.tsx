"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Modal } from "@/components/ui";

export function LiveRecordViewDialog({ title, reference, close, children }: {
  title: string;
  reference: string;
  close: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const dismiss = () => router.replace(close, { scroll: false });
  return <Modal title={title} subtitle={reference} close={dismiss} wide className="register-view-dialog">
    <div className="register-view-body">{children}</div>
    <div className="modal-footer">
      <button type="button" className="button secondary" onClick={dismiss}>Close</button>
    </div>
  </Modal>;
}
