import Link from "next/link";
import { Eye, Pencil, Trash2 } from "lucide-react";

export function RecordActions({ reference, view, edit, remove }: { reference: string; view: string; edit?: string; remove?: string }) {
  return <div className="record-actions">
    <Link href={view} scroll={false} prefetch={false} className="icon-button row-link" aria-label={`View ${reference}`} title="View record"><Eye /></Link>
    {edit && <Link href={edit} scroll={false} prefetch={false} className="icon-button row-link" aria-label={`Edit ${reference}`} title="Edit record"><Pencil /></Link>}
    {remove && <Link href={remove} scroll={false} prefetch={false} className="icon-button row-link record-delete-action" aria-label={`Delete ${reference}`} title="Delete record"><Trash2 /></Link>}
  </div>;
}
