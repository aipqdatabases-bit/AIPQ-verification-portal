"use client";

import { adminRepository } from "@/data/browser-repository";
import { useAdmin } from "@/data/use-admin";
import { nextIdentifier } from "@/domain/registers";
import type { AdminRecord } from "@/domain/admin";
import { CentreRegistrationDialog } from "./centre-registration-dialog";

export function DemoCentreRegistrationDialog({ close, saved, current }: { close: () => void; saved: () => void; current?: AdminRecord }) {
  const { records } = useAdmin();
  const programmes = records.programmes.filter(({ status }) => status === "Active")
    .map(({ reference, name }) => ({ value: reference, label: name }));

  return <CentreRegistrationDialog programmes={programmes} close={close} current={current && {
    reference: current.reference, name: current.name, date: current.date, version: current.id,
    location: current.summary, country: /^AIPQ\/CTR\/([A-Z]{2})\//.exec(current.reference)?.[1],
    scope: current.details.scope?.split(/\r?\n/).filter(Boolean), validThrough: current.details.validThrough,
    registrar: current.details.registrar, contact: current.details.contact, email: current.details.email,
  }} registerCentre={async (input) => {
    const prefix = `AIPQ/CTR/${input.country}/`;
    if (!current && input.reference && !input.reference.startsWith(prefix)) throw new Error("The centre ID must match the country code.");
    if (input.registrar && !/^[A-Z0-9]+$/.test(input.registrar)) throw new Error("Enter a valid registrar code.");
    const existing = adminRepository.getSnapshot().records.centres.map(({ reference }) => reference);
    await adminRepository.execute({ type: "save", register: "centres", id: current?.id, input: {
      reference: current?.reference || input.reference || nextIdentifier(prefix, existing, 5),
      name: input.name, summary: input.location, date: input.date ?? new Date().toISOString().slice(0, 10), status: current?.status ?? "Approved",
      details: { ...current?.details, registrar: input.registrar, contact: input.contact, email: input.email, scope: input.scope.join("\n"), validThrough: input.validThrough ?? "" },
      subjects: [],
    } });
    saved();
  }} />;
}
