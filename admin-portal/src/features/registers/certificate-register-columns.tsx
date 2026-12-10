import { formatRegisterDate } from "@/components/dates";
import type { RegisterRow } from "@/domain/live";

export function CertificateHeaders() {
  return <>
    <th scope="col">Learner</th>
    <th scope="col">Programme</th>
    <th scope="col">Centre</th>
    <th scope="col">Issued</th>
  </>;
}

export function CertificateCells({ row }: {
  row: Pick<RegisterRow, "name" | "learnerReference" | "summary" | "qualificationLevel" | "centreName" | "date">;
}) {
  return <>
    <td><span className="cell-strong">{row.name}</span>
      {row.learnerReference && <span className="table-subtext">{row.learnerReference}</span>}
    </td>
    <td>{row.summary || "—"}
      {row.qualificationLevel && <span className="table-subtext">{row.qualificationLevel}</span>}
    </td>
    <td>{row.centreName || "—"}</td>
    <td className="nowrap">{formatRegisterDate(row.date)}</td>
  </>;
}
