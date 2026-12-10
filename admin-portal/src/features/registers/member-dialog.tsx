"use client";

import { useState } from "react";
import { Plus, UserRound } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { CentreOption, LevelOption, ProgrammeOption } from "@/domain/live";
import { CreateField, RegisterCreateDialog, RequiredMark } from "./register-create-dialog";

export type MemberOptions = {
  centres: CentreOption[];
  programmes: (Pick<ProgrammeOption, "reference" | "name"> & { existingOnly?: boolean })[];
  levels: LevelOption[];
};
export type MemberInput = {
  name: string; reference: string; level: string; title: string; letters: string; email: string;
  admission: string; centre: string; programme: string; credential: string; date: string; expires: string; payment: string;
};
type MembershipLevel = { name: string; designation: string };
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export function MemberDialog({ data, current, close, saveMember, addLevel }: {
  data: MemberOptions | null;
  current?: MemberInput;
  close: () => void;
  saveMember: (input: MemberInput) => Promise<void>;
  addLevel: (level: MembershipLevel) => Promise<void>;
}) {
  const [addedLevels, setAddedLevels] = useState<MembershipLevel[]>([]);
  const [level, setLevel] = useState(current?.level ?? "");
  const [admission, setAdmission] = useState(current?.admission ?? "programme");
  const [centre, setCentre] = useState(current?.centre ?? "");
  const [programme, setProgramme] = useState(current?.programme ?? "");
  const [addingLevel, setAddingLevel] = useState(false);
  const [today] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  });
  const levels = [...new Set([
    ...(data?.levels ?? []).filter(({ designation }) => designation).map(({ name }) => name),
    ...addedLevels.map(({ name }) => name),
    ...(current?.level ? [current.level] : []),
  ])];
  const selectedLevel = level || (levels.includes("Fellow Member") ? "Fellow Member" : levels[0] ?? "");
  const centres = data?.centres.filter(({ reference, status }) => status === "approved" || reference === current?.centre) ?? [];
  const programmes = data?.programmes ?? [];
  const selectedCentre = centres.find(({ reference }) => reference === centre);
  const programmeOptions = selectedCentre ? programmes.filter((item) => offersProgramme(selectedCentre, item)) : programmes;
  const legacyDate = current?.date && !isoDate.test(current.date) ? current.date : "";
  const legacyLetters = current?.letters && !/^[FA][A-Z0-9]+$/.test(current.letters);

  function offersProgramme(deliverer: CentreOption, item: MemberOptions["programmes"][number]) {
    return (deliverer.reference === current?.centre && item.reference === current?.programme)
      || (!item.existingOnly && deliverer.status === "approved" && (deliverer.scope.includes(item.reference) || deliverer.scope.includes(item.name)));
  }

  function changeCentre(reference: string) {
    setCentre(reference);
    const deliverer = centres.find((item) => item.reference === reference);
    const selected = programmes.find((item) => item.reference === programme);
    if (selected && (!deliverer || !offersProgramme(deliverer, selected))) setProgramme("");
  }

  return <>
    <RegisterCreateDialog title={current ? "Edit member" : "Add a member"}
      subtitle={current ? undefined : "A membership number is generated if left blank."} icon={UserRound}
      action={current ? "Save changes" : "Add member"} pendingAction={current ? "Saving…" : undefined} close={close} available={Boolean(data)} save={async (form) => {
        const read = (key: string) => String(form.get(key) ?? "").trim();
        if (!selectedLevel) throw new Error("Choose a membership level.");
        if (admission === "programme" && (!selectedCentre || !programmeOptions.some(({ reference }) => reference === programme))) {
          throw new Error("Choose an approved centre and a programme it delivers.");
        }
        const date = read("date") || legacyDate;
        const expires = read("expires");
        if (expires && isoDate.test(date) && expires < date) throw new Error("Expiry must fall on or after activation.");
        const letters = String(form.get("letters") ?? "");
        await saveMember({
          name: read("name"), reference: current?.reference ?? read("reference").toUpperCase(), level: selectedLevel, title: read("title"),
          letters: letters === current?.letters ? current.letters : letters.trim().toUpperCase(), email: read("email"), admission, date, expires, payment: read("payment"),
          centre: admission === "programme" ? centre : "", programme: admission === "programme" ? programme : "",
          credential: read("credential").toUpperCase(),
        });
      }}>
      <div className="form-grid">
        <CreateField label="Full name" name="name" placeholder="e.g. Jane A. Smith" maxLength={200} required defaultValue={current?.name} />
        <CreateField label="Membership number" name="reference" placeholder="AIPQ/FCPIRM/2021/05" maxLength={120}
          defaultValue={current?.reference} readOnly={Boolean(current)} optional={!current} hint={current ? undefined : "Leave blank to auto-generate."} />
        <div className="create-level-field full-span">
          <SearchableSelect label="Membership level / tier" name="level" required value={selectedLevel} onChange={setLevel}
            options={levels.map((name) => ({ value: name, label: name }))} placeholder="Search membership levels" />
          <button className="button secondary create-inline-button" type="button" onClick={() => setAddingLevel(true)}><Plus size={15} /> Add level</button>
          <small>Two default levels. Add another if you need one.</small>
        </div>
        <CreateField label="Membership title" name="title" placeholder="e.g. Fellow Certified Practitioner in Insurance and Risk Management"
          maxLength={200} optional defaultValue={current?.title} hint="Leave blank to use the level alone." />
        <CreateField label="Designatory letters" name="letters" placeholder="FCPIRM" maxLength={32} defaultValue={current?.letters}
          pattern={legacyLetters ? undefined : "[FfAa][A-Za-z0-9]+"}
          optional hint="e.g. FCPIRM, ACPIRM" />
        <CreateField label="Email" name="email" type="email" placeholder="name@example.com" maxLength={254} defaultValue={current?.email} />
        <label><span>Admission route{(!current || current.admission) && <RequiredMark />}</span>
          <select name="admission" value={admission} required={!current || Boolean(current.admission)} onChange={(event) => setAdmission(event.target.value)}>
            {current && !current.admission && <option value="">Select an admission route</option>}
            <option value="programme">Completed an AIPQ programme</option>
            <option value="experience">Admitted on work experience</option>
          </select>
        </label>
        {admission === "programme" && <>
          <SearchableSelect label="Approved centre" name="centre" required value={centre} onChange={changeCentre}
            hint="From the shared Centre Register." placeholder="Search centres"
            options={centres.map(({ reference, name }) => ({ value: reference, label: name }))} />
          <SearchableSelect key={centre} label="Programme" name="programme" required value={programme} onChange={setProgramme}
            placeholder="Search programmes" options={programmeOptions.map(({ reference, name }) => ({ value: reference, label: `${reference} · ${name}` }))} />
          <CreateField className="full-span" label="Credential ID" name="credential" placeholder="AIPQ/DBA/2024/0481" maxLength={120}
            defaultValue={current?.credential} optional />
        </>}
        <div className="form-grid create-dates full-span">
          <CreateField label="Activation date" name="date" type="date" defaultValue={legacyDate ? "" : current?.date ?? today}
            required={!legacyDate} hint={legacyDate ? `Recorded date · ${legacyDate}` : undefined} />
          <CreateField label="Expiry date" name="expires" type="date" defaultValue={current?.expires} required={!current || Boolean(current.expires)} />
          <label><span>Payment status{(!current || current.payment) && <RequiredMark />}</span>
            <select name="payment" defaultValue={current?.payment ?? "paid"} required={!current || Boolean(current.payment)}>
              {current && !current.payment && <option value="">Select a payment status</option>}
              <option value="paid">Paid</option><option value="due">Payment due</option>
              <option value="overdue">Overdue</option><option value="waived">Waived</option>
            </select>
          </label>
        </div>
      </div>
    </RegisterCreateDialog>
    {addingLevel && <RegisterCreateDialog title="Add a membership level" icon={UserRound} action="Add level" compact
      close={() => setAddingLevel(false)} save={async (form) => {
        const name = String(form.get("name") ?? "").trim();
        const designation = String(form.get("designation") ?? "").trim().toUpperCase();
        await addLevel({ name, designation });
        setAddedLevels((previous) => [...previous, { name, designation }]);
        setLevel(name);
        setAddingLevel(false);
      }}>
      <div className="form-grid">
        <CreateField label="Level name" name="name" maxLength={200} required />
        <CreateField label="Default designation" name="designation" maxLength={32} pattern="[FfAa][A-Za-z0-9]+"
          hint="Starts with F or A." required />
      </div>
    </RegisterCreateDialog>}
  </>;
}
