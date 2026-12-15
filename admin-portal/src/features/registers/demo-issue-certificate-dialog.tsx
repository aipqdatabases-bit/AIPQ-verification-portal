"use client";

import { adminRepository } from "@/data/browser-repository";
import { demoCatalogue } from "@/data/demo-catalogue";
import { useAdmin } from "@/data/use-admin";
import { nextIdentifier } from "@/domain/registers";
import type { AdminRecord } from "@/domain/admin";
import { IssueCertificateDialog } from "./issue-certificate-dialog";

export function DemoIssueCertificateDialog({ close, saved, current }: { close: () => void; saved: () => void; current?: AdminRecord }) {
  const { records } = useAdmin();
  const { programmes, centres } = demoCatalogue(records);

  return <IssueCertificateDialog options={{ programmes, centres }} close={close} local current={current && {
    ...current, version: current.id, programme: current.details.programmeCode, centreName: current.details.centre,
    centre: centres.find(({ name }) => name === current.details.centre)?.reference ?? current.details.centre,
    learnerReference: current.details.learnerReference, passport: current.details.passport, dateOfBirth: current.details.dateOfBirth,
    registrar: current.details.registrar, maskedIdentity: current.details.maskedIdentity, overallResult: current.details.result,
    subjects: current.subjects.map((subject) => ({ ...subject, credits: subject.credits ? Number(subject.credits) : null })),
  }} issue={async (input) => {
    const programme = programmes.find(({ reference }) => reference === input.programme);
    const centre = centres.find(({ reference }) => reference === input.centre);
    if (input.dateOfBirth && input.dateOfBirth > input.date) throw new Error("Date of birth must be on or before the issue date.");
    if (input.passport && !/^[A-Za-z0-9]+(?:[ -][A-Za-z0-9]+)*$/.test(input.passport)) throw new Error("Enter a valid passport number.");
    const passportCharacters = input.passport.replace(/[ -]/g, "");
    if (current) {
      const changed = input.programme !== current.details.programmeCode;
      if (changed && (!programme || !centre)) throw new Error("Choose a programme and delivering centre.");
      if (changed && records.memberships.some(({ details }) => details.credential === current.reference &&
        (details.programmeCode !== input.programme || details.centreReference !== input.centre))) {
        throw new Error("A membership uses this certificate as its credential. Update that membership before changing the programme.");
      }
      const subjects = changed && programme ? programme.subjects.map((subject, index) => ({
        allowedGrades: programme.gradeScales?.[subject.scale ?? 0]?.grades ?? programme.grades,
        key: String(index), code: subject.code ?? "", name: subject.name, credits: String(subject.credits ?? ""), grade: input.grades[index],
      })) : current.subjects.map((subject, index) => ({ ...subject, grade: input.grades[index] }));
      await adminRepository.execute({ type: "save", register: "certificates", id: current.id, input: {
        ...current, name: input.name, date: input.date, summary: changed ? programme!.name : current.summary,
        details: { ...current.details, centre: centre?.name ?? current.details.centre, dateOfBirth: input.dateOfBirth, passport: input.passport,
          ...(changed && programme ? { programmeCode: programme.reference, level: programme.level, credits: String(programme.subjects.reduce((total, subject) => total + (subject.credits ?? 0), 0)) } : {}),
          maskedIdentity: input.passport ? `••••${passportCharacters.length > 4 ? passportCharacters.slice(-4) : ""}` : input.maskedIdentity ?? "",
          result: input.overallResult ?? "" },
        subjects,
      } });
      saved();
      return;
    }
    if (!programme || !centre) throw new Error("Choose a programme and delivering centre.");
    const certificates = adminRepository.getSnapshot().records.certificates;
    const year = input.date.slice(0, 4);
    const reference = nextIdentifier(`AIPQ/${programme.reference}/${year}/`, certificates.map((item) => item.reference), 4);
    const learnerReference = nextIdentifier(`AIPQ/${input.registrar}/${programme.reference}/${year}/`,
      certificates.map((item) => item.details.learnerReference ?? ""), 4);
    await adminRepository.execute({ type: "save", register: "certificates", input: {
      reference, name: input.name, summary: programme.name, date: input.date, status: "Valid",
      details: {
        learnerReference, programmeCode: programme.reference, level: programme.level, centre: centre.name,
        registrar: input.registrar, dateOfBirth: input.dateOfBirth, passport: input.passport,
        maskedIdentity: input.passport ? `••••${passportCharacters.length > 4 ? passportCharacters.slice(-4) : ""}` : "",
      },
      subjects: programme.subjects.map((subject, index) => ({
        allowedGrades: programme.gradeScales?.[subject.scale ?? 0]?.grades ?? programme.grades,
        key: String(index), code: subject.code ?? "", name: subject.name, credits: String(subject.credits ?? ""), grade: input.grades[index],
      })),
    } });
    saved();
  }} />;
}
