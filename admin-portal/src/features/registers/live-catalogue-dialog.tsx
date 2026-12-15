"use client";

import { useRouter } from "next/navigation";
import { adminMutation } from "@/data/admin-requests";
import type { EditorData } from "@/domain/live";
import { MemberDialog, type MemberInput, type MemberOptions } from "./member-dialog";
import { ProgrammeDialog, type ProgrammeInput } from "./programme-dialog";

export function LiveCatalogueDialog({ register, data, editing, close, resultBase }: {
  register: "programmes" | "memberships";
  data: EditorData | null;
  editing: boolean;
  close: string;
  resultBase: string;
}) {
  const router = useRouter();
  const current = editing ? data?.record : null;
  const memberData: MemberOptions | null = data ? { ...data, programmes: [...data.programmes], centres: [...data.centres] } : null;
  if (register === "memberships" && current && memberData) {
    if (current.programme && !memberData.programmes.some(({ reference }) => reference === current.programme)) {
      memberData.programmes.push({ reference: current.programme, name: current.programmeName || current.programme, existingOnly: true });
    }
    if (current.centre && !memberData.centres.some(({ reference }) => reference === current.centre)) {
      memberData.centres.push({ reference: current.centre, name: current.centreName || current.centre, status: "inactive", scope: [], registrar: null });
    }
  }
  const dismiss = () => router.replace(close, { scroll: false });

  async function save(input: ProgrammeInput | MemberInput) {
    const record = current ? { action: "edit", reference: current.reference, version: current.version } : { action: "create" };
    const { reference } = await adminMutation<{ reference: string }>("manage", { ...input, ...record, register });
    router.replace(`${resultBase}${resultBase.includes("?") ? "&" : "?"}record=${encodeURIComponent(reference)}`, { scroll: !current });
    router.refresh();
  }

  return register === "programmes"
    ? <ProgrammeDialog close={dismiss} saveProgramme={save} levels={data?.programmes.flatMap(({ level }) => level ? [level] : []) ?? []}
      current={current ? { code: current.reference, name: current.name, level: current.level ?? "", subjects: current.subjects ?? [], multipleScales: (current.gradeScales?.length ?? 0) > 1, grades: current.grades ?? [] } : undefined} />
    : <MemberDialog close={dismiss} saveMember={save} data={memberData} current={current ? {
      reference: current.reference, name: current.name, level: current.level ?? "", title: current.title ?? "", letters: current.letters ?? "", email: current.email ?? "",
      admission: current.admission ?? "", programme: current.programme ?? "", centre: current.centre ?? "", credential: current.credential ?? "",
      date: current.date ?? "", expires: current.expires ?? "", payment: current.payment ?? "",
    } : undefined} addLevel={async (level) => {
      await adminMutation("manage", { ...level, register: "memberships", action: "level" });
    }} />;
}
