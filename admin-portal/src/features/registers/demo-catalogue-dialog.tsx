"use client";

import { adminRepository } from "@/data/browser-repository";
import { demoCatalogue, demoProgramme } from "@/data/demo-catalogue";
import { defaultMembershipLevels } from "@/data/fixtures";
import { useAdmin } from "@/data/use-admin";
import { notifyResult } from "@/components/admin-feedback";
import type { AdminRecord } from "@/domain/admin";
import { nextIdentifier } from "@/domain/registers";
import { MemberDialog } from "./member-dialog";
import { ProgrammeDialog } from "./programme-dialog";

export function DemoCatalogueDialog({ register, current, close, saved }: {
  register: "programmes" | "memberships";
  current?: AdminRecord;
  close: () => void;
  saved: () => void;
}) {
  const workspace = useAdmin();
  if (register === "programmes") {
    return <ProgrammeDialog close={close} levels={workspace.records.programmes.map(({ summary }) => summary)}
      current={current ? { ...demoProgramme(current, workspace.records.certificates), code: current.reference, multipleScales: (current.gradeScales?.length ?? 0) > 1 } : undefined}
      saveProgramme={async (input) => {
      await adminRepository.execute({ type: "save", register, id: current?.id, input: {
        reference: input.code, name: input.name, summary: input.level,
        date: current?.date ?? new Date().toISOString().slice(0, 10), status: current?.status ?? "Active",
        details: {
          grading: input.grades.join(", "), credits: input.subjects.some((s) => s.credits !== null) ? String(input.subjects.reduce((sum, subject) => sum + (subject.credits ?? 0), 0)) : "",
          subjectCatalogue: input.subjects.map(({ name }) => name).join("\n"),
        },
        subjects: input.subjects.map(({ code, name, credits, defaultGrade }) => ({ key: code, code, name, defaultGrade, credits: String(credits ?? ""), grade: "" })),
      } });
      saved();
    }} />;
  }

  const levels = [...defaultMembershipLevels, ...(workspace.membershipLevels ?? [])];
  const catalogue = demoCatalogue(workspace.records);
  const programmes = catalogue.programmes.map(({ reference, name }) => ({ reference, name }));
  const centres = catalogue.centres;
  const details = current?.details;
  const savedProgramme = details?.programmeCode || workspace.records.programmes.find(({ name, reference }) => (
    name === details?.programme || reference === details?.programme
  ))?.reference || details?.programme || "";
  const savedCentre = details?.centreReference || centres.find(({ name, reference }) => name === details?.centre || reference === details?.centre)?.reference
    || details?.centre || "";
  if (savedProgramme && !programmes.some(({ reference }) => reference === savedProgramme)) {
    programmes.push({ reference: savedProgramme, name: details?.programme || savedProgramme });
  }
  if (savedCentre && !centres.some(({ reference }) => reference === savedCentre)) {
    centres.push({ reference: savedCentre, name: details?.centre || savedCentre, scope: [], status: "inactive", registrar: null });
  }
  return <MemberDialog close={close} data={{ programmes, centres, levels }} current={current && {
    name: current.name, reference: current.reference, date: current.date, level: current.summary,
    title: current.details.title ?? "", letters: current.details.letters ?? "", email: current.details.email ?? "",
    admission: current.details.admission ?? "", centre: savedCentre, programme: savedProgramme, credential: current.details.credential ?? "",
    expires: current.details.expires ?? "", payment: current.details.payment ?? "",
  }} addLevel={async (level) => {
    await adminRepository.execute({ type: "add-membership-level", level });
    notifyResult("Membership level added.", true, true);
  }} saveMember={async (input) => {
    const snapshot = adminRepository.getSnapshot();
    const existing = snapshot.records.memberships.map(({ reference }) => reference);
    const designation = input.letters || levels.find(({ name }) => name === input.level)?.designation;
    if (!current && (!designation || !/^[FA][A-Z0-9]+$/.test(designation))) throw new Error("Choose a valid membership designation.");
    const reference = current?.reference || input.reference || nextIdentifier(`AIPQ/${designation}/${input.date.slice(0, 4)}/`, existing, 2);
    const numericReference = (value: string) => value.replace(/\/0+(?=\d+$)/, "/");
    if (!current && existing.some((value) => numericReference(value) === numericReference(reference))) throw new Error("That membership number already exists.");
    const centre = centres.find((item) => item.reference === input.centre);
    const programme = programmes.find((item) => item.reference === input.programme);
    if (input.credential) {
      const match = snapshot.records.certificates.find((item) => item.reference === input.credential);
      if (!match || match.details.programmeCode !== input.programme || (match.details.centre && match.details.centre !== centre?.name)) {
        throw new Error("The credential must match the selected program and centre.");
      }
    }
    await adminRepository.execute({ type: "save", register, id: current?.id, input: {
      reference, name: input.name, summary: input.level, date: input.date, status: current?.status ?? "Active", subjects: [],
      details: {
        ...current?.details,
        title: input.title, letters: input.letters, email: input.email, admission: input.admission,
        programme: programme?.name ?? "", centre: centre?.name ?? "", programmeCode: input.programme, centreReference: input.centre,
        credential: input.credential, expires: input.expires, payment: input.payment,
      },
    } });
    saved();
  }} />;
}
