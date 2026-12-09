"use client";

import { adminRepository } from "@/data/browser-repository";
import { useAdmin } from "@/data/use-admin";
import { IssueCertificateDialog } from "./issue-certificate-dialog";

function nextIdentifier(prefix: string, existing: string[]) {
  let highest = BigInt(0);
  for (const identifier of existing) {
    if (!identifier.startsWith(prefix)) continue;
    const suffix = identifier.slice(prefix.length);
    if (/^\d+$/.test(suffix) && BigInt(suffix) > highest) highest = BigInt(suffix);
  }
  return prefix + (highest + BigInt(1)).toString().padStart(4, "0");
}

export function DemoIssueCertificateDialog({ close, saved }: { close: () => void; saved: () => void }) {
  const { records } = useAdmin();
  const programmes = records.programmes.filter((item) => item.status === "Active" && /^[A-Z0-9]+$/.test(item.reference)).map((item) => {
    const issuingExample = records.certificates.find((certificate) => certificate.details.programmeCode === item.reference && certificate.subjects.length);
    const catalogue = item.details.subjectCatalogue?.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
    return {
      reference: item.reference, name: item.name, level: item.summary,
      grades: [...new Set((item.details.grading ?? "").split(/[,\n]/).map((grade) => grade.trim()).filter(Boolean))],
      subjects: catalogue?.length ? catalogue.map((name) => ({ code: null, name, credits: null }))
        : (issuingExample?.subjects ?? []).map(({ code, name, credits }) => ({ code, name, credits: credits ? Number(credits) : null })),
    };
  });
  const centres = records.centres.map((item) => ({
    reference: item.reference, name: item.name, status: item.status.toLowerCase(), registrar: item.details.registrar ?? null,
    scope: (item.details.scope ?? "").split(/\r?\n/).map((entry) => {
      const name = entry.trim();
      return programmes.find((programme) => programme.name.replace(/^Diploma in /, "") === name)?.reference ?? name;
    }),
  }));

  return <IssueCertificateDialog options={{ programmes, centres }} close={close} local issue={async (input) => {
    const programme = programmes.find(({ reference }) => reference === input.programme);
    const centre = centres.find(({ reference }) => reference === input.centre);
    if (!programme || !centre) throw new Error("Choose a programme and delivering centre.");
    if (input.dateOfBirth && input.dateOfBirth > input.date) throw new Error("Date of birth must be on or before the issue date.");
    if (input.passport && !/^[A-Za-z0-9]+(?:[ -][A-Za-z0-9]+)*$/.test(input.passport)) throw new Error("Enter a valid passport number.");
    const passportCharacters = input.passport.replace(/[ -]/g, "");
    const certificates = adminRepository.getSnapshot().records.certificates;
    const year = input.date.slice(0, 4);
    const reference = nextIdentifier(`AIPQ/${programme.reference}/${year}/`, certificates.map((item) => item.reference));
    const learnerReference = nextIdentifier(`AIPQ/${input.registrar}/${programme.reference}/${year}/`,
      certificates.map((item) => item.details.learnerReference ?? ""));
    await adminRepository.execute({ type: "save", register: "certificates", input: {
      reference, name: input.name, summary: programme.name, date: input.date, status: "Valid",
      details: {
        learnerReference, programmeCode: programme.reference, level: programme.level, centre: centre.name,
        registrar: input.registrar, dateOfBirth: input.dateOfBirth, passport: input.passport,
        maskedIdentity: input.passport ? `••••${passportCharacters.length > 4 ? passportCharacters.slice(-4) : ""}` : "",
      },
      subjects: programme.subjects.map((subject, index) => ({
        key: String(index), code: subject.code ?? "", name: subject.name, credits: String(subject.credits ?? ""), grade: input.grades[index],
      })),
    } });
    saved();
  }} />;
}
