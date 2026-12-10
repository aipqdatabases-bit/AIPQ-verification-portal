import { PaginatedTable } from "@/components/paginated-table";
import { StatusBadge } from "@/components/ui";
import { formatRegisterDate } from "@/components/dates";
import type { AdminRecord, Register } from "@/domain/admin";
import { registers } from "@/domain/registers";

export function RecordDetails({ register, record, showIdentity = true }: { register: Register; record: AdminRecord; showIdentity?: boolean }) {
  const definition = registers[register];
  const catalogue = register === "programmes" && record.subjects.length > 0;
  const fields = definition.fields.filter((field) => (!field.status || field.status === record.status) && record.details[field.key]
    && (!catalogue || field.key !== "subjectCatalogue")
    && (showIdentity || (field.key !== "dateOfBirth" && field.key !== "passport")));

  return (
    <div className="modal-body">
      <div className="record-title"><h3>{record.name}</h3><StatusBadge status={record.status} /></div>
      <dl className="detail-grid">
        <div><dt>{definition.summary}</dt><dd>{record.summary || "—"}</dd></div>
        <div><dt>{definition.date}</dt><dd>{formatRegisterDate(record.date)}</dd></div>
        {fields.map(({ key, label, type }) => (
          <div key={key} className={type === "textarea" ? "full-span" : undefined}>
            <dt>{label}</dt><dd>{type === "date" ? formatRegisterDate(record.details[key]) : record.details[key]}</dd>
          </div>
        ))}
      </dl>
      {record.subjects.length > 0 && (
        <div className="subject-editor"><h3>{catalogue ? "Subjects" : "Transcript subjects"}</h3><PaginatedTable header={<thead><tr><th>Subject</th><th>Code</th>{!catalogue && <th>Grade</th>}<th>Credits</th></tr></thead>}
          rows={record.subjects.map((subject) => <tr key={subject.key}><td>{subject.name}</td><td>{subject.code || "—"}</td>{!catalogue && <td>{subject.grade}</td>}<td>{subject.credits || "—"}</td></tr>)} /></div>
      )}
    </div>
  );
}
