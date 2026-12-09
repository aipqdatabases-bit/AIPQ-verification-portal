import { formatRegisterDate } from "@/components/dates";
import type { CertificateRegisterFields } from "@/domain/live";

export function CertificateHeaders({ showIdentity }: { showIdentity: boolean }) {
  return <>
    <th scope="col">Learner full name</th>
    <th scope="col">Learner reference</th>
    {showIdentity && <><th scope="col">Date of birth</th><th scope="col">Passport no.</th></>}
    <th scope="col">Programme</th>
    <th scope="col">Delivering centre</th>
    <th scope="col">Registered by</th>
    <th scope="col">Date issued</th>
  </>;
}

export function CertificateCells({ row, showIdentity }: {
  row: CertificateRegisterFields & { name: string; summary: string | null; date: string };
  showIdentity: boolean;
}) {
  return <>
    <td className="cell-strong">{row.name}</td>
    <td className="nowrap">{row.learnerReference || "—"}</td>
    {showIdentity && <>
      <td className="nowrap">{formatRegisterDate(row.dateOfBirth ?? null)}</td>
      <td className="nowrap">{row.passport || "—"}</td>
    </>}
    <td>{row.summary || "—"}</td>
    <td>{row.centreName || "—"}</td>
    <td>{row.registrar || "—"}</td>
    <td className="nowrap">{formatRegisterDate(row.date)}</td>
  </>;
}
