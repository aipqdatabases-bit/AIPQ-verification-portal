import type { AdminRecord, Workspace } from "@/domain/admin";
import type { CentreOption } from "@/domain/live";

export function demoProgramme(item: AdminRecord, certificates: AdminRecord[]) {
  const example = certificates.find((certificate) => certificate.details.programmeCode === item.reference && certificate.subjects.length);
  const catalogue = item.details.subjectCatalogue?.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
  const subjects = item.subjects.length ? item.subjects : example?.subjects ?? [];
  return {
    reference: item.reference, name: item.name, level: item.summary,
    gradeScales: item.gradeScales,
    grades: [...new Set((item.details.grading ?? "").split(/[,\n]/).map((grade) => grade.trim()).filter(Boolean))],
    subjects: catalogue?.length && !item.subjects.length ? catalogue.map((name) => ({ code: null, name, credits: null, scale: undefined }))
      : subjects.map(({ code, name, credits, scale, defaultGrade }) => ({ code, name, scale, defaultGrade, credits: credits ? Number(credits) : null })),
  };
}

export function demoCatalogue(records: Workspace["records"]) {
  const programmes = records.programmes.filter((item) => item.status === "Active" && /^[A-Z0-9]+$/.test(item.reference))
    .map((item) => demoProgramme(item, records.certificates));
  const centres: CentreOption[] = records.centres.map((item) => ({
    reference: item.reference, name: item.name, status: item.status.toLowerCase(), registrar: item.details.registrar ?? null,
    scope: (item.details.scope ?? "").split(/\r?\n/).map((entry) => {
      const name = entry.trim();
      return programmes.find((programme) => programme.name.replace(/^Diploma in /, "") === name)?.reference ?? name;
    }),
  }));
  return { programmes, centres };
}
