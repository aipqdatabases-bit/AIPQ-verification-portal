"use client";

import { useRef, useState } from "react";
import { BookOpen, Plus, X } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { CatalogueSubject } from "@/domain/live";
import { CreateField, RegisterCreateDialog, RequiredMark } from "./register-create-dialog";

const defaultLevels = ["Certified", "No level", "Level 3 — Certificate", "Level 4 — Diploma", "Level 5 — Diploma", "Level 6 — Advanced Diploma", "Level 7 — Postgraduate Diploma"];
type ProgrammeFields = { code: string; name: string; level: string; grades: string[] };
export type ProgrammeInput = ProgrammeFields & { subjects: { code: string; name: string; credits: number | null; defaultGrade?: string }[] };
type ProgrammeRecord = ProgrammeFields & { subjects: CatalogueSubject[]; multipleScales?: boolean };

export function ProgrammeDialog({ levels, current, close, saveProgramme }: {
  levels: string[];
  current?: ProgrammeRecord;
  close: () => void;
  saveProgramme: (input: ProgrammeInput) => Promise<void>;
}) {
  const [level, setLevel] = useState(current?.level || "Level 3 — Certificate");
  const [creatingLevel, setCreatingLevel] = useState(false);
  const [newLevels, setNewLevels] = useState<string[]>([]);
  const levelOptions = [...new Set([...defaultLevels, ...levels, ...newLevels, level])].map((value) => ({ label: value, value }));
  const [entries, setEntries] = useState(() => (current?.grades.length ? current.grades : [""]).map((text, id) => ({ id, text })));
  const gradeFields = useRef<HTMLDivElement>(null);
  const nextGrade = useRef(entries.length);
  const grades = entries.map(({ text }) => text.trim()).filter(Boolean);
  const options = entries.filter(({ text }) => text.trim());
  const [subjects, setSubjects] = useState(() => {
    const initial: CatalogueSubject[] = current?.subjects.length ? current.subjects
      : Array.from({ length: current ? 1 : 2 }, () => ({ code: null, name: "", credits: null }));
    return initial.map(({ code, name, credits, defaultGrade }, id) => ({
      id, code, name, credits: credits == null ? "" : String(credits), gradeId: entries.findIndex(({ text }) => text === defaultGrade),
    }));
  });
  const nextSubject = useRef(subjects.length);
  const total = subjects.reduce((sum, { credits }) => sum + (Number(credits) || 0), 0);

  return <><RegisterCreateDialog title={current ? "Edit program" : "Add a program"} subtitle="Define the subjects, credits and grade scale."
    icon={BookOpen} action={current ? "Save changes" : "Add program"} pendingAction={current ? "Saving…" : undefined} close={close} save={async (form) => {
      const read = (key: string) => String(form.get(key) ?? "").trim();
      if (!grades.length || grades.length > 40 || grades.some((grade) => grade.length > 40 || grade.includes("|"))) {
        throw new Error("Enter 1 to 40 grades of up to 40 characters each without vertical bars.");
      }
      if (new Set(grades.map((grade) => grade.toLowerCase())).size !== grades.length) throw new Error("Grades must be unique.");
      if (!level) throw new Error("Choose a qualification level.");
      if (level.length > 120) throw new Error("Enter a level of 120 characters or fewer.");
      const reserved = new Set(current?.subjects.map(({ code }) => code));
      let nextCode = 1;
      const syllabus = form.getAll("subjectName").map((name, index) => {
        let code = subjects[index].code;
        if (!code) {
          do { code = `SUB${nextCode++}`; } while (reserved.has(code));
        }
        return { code, name: String(name).trim(), defaultGrade: options.find(({ id }) => id === subjects[index].gradeId)?.text.trim(),
          credits: subjects[index].credits === "" ? null : Number(subjects[index].credits) };
      });
      if (syllabus.some(({ name }) => !name)) throw new Error("Enter a name for every subject.");
      await saveProgramme({ code: current?.code ?? read("code").toUpperCase(), name: read("name"), level, grades, subjects: syllabus });
    }}>
    <div className="form-grid">
      <CreateField label="Program code" name="code" placeholder="DBA" pattern="[A-Za-z0-9]+" maxLength={32} required
        defaultValue={current?.code} readOnly={Boolean(current)} />
      <SearchableSelect label="Level" name="level" options={levelOptions} value={level} onChange={setLevel} required onCreate={() => setCreatingLevel(true)} />
      <CreateField className="full-span" label="Program name" name="name" placeholder="e.g. Diploma in Business Administration" maxLength={200} required
        defaultValue={current?.name} />
      <fieldset className="create-subjects full-span">
        <legend>Grade scale<RequiredMark /></legend>
        <div className="program-grades" ref={gradeFields}>
          {entries.map(({ id, text }, index) => <div key={id} className="program-grade">
            <input aria-label={`Grade ${index + 1}`} placeholder="e.g. Pass" required value={text}
              onChange={(event) => {
                const [first, ...rest] = event.target.value.split(",");
                if (rest.length) {
                  requestAnimationFrame(() => gradeFields.current?.querySelectorAll("input")[index + rest.length]?.focus());
                }
                const added = rest.map((value) => ({ id: nextGrade.current++, text: value.trim() }));
                setEntries([...entries.slice(0, index), { id, text: first }, ...added, ...entries.slice(index + 1)]);
              }} />
            <button type="button" className="icon-button" aria-label={`Remove grade ${text || index + 1}`}
              onClick={() => setEntries(entries.filter((entry) => entry.id !== id))}><X size={15} /></button>
          </div>)}
          <button type="button" className="button secondary create-inline-button" disabled={entries.length >= 40}
            onClick={() => setEntries([...entries, { id: nextGrade.current++, text: "" }])}><Plus size={15} /> Add grade</button>
        </div>
        <p className="create-subject-total">Enter one grade per field or paste a comma-separated list. You can change the selected grades when issuing certificates.</p>
        {current?.multipleScales && <p className="create-subject-total">Saving will make this grade list available to all subjects in this program.</p>}
      </fieldset>
      <fieldset className="create-subjects full-span">
        <legend>Subjects<RequiredMark /></legend>
        {subjects.map(({ id, name, credits, gradeId }, index) => <div key={id} className="create-subject">
          <input name="subjectName" placeholder="Subject name" aria-label={`Subject ${index + 1} name`} maxLength={200} required defaultValue={name} />
          <input type="number" min={0} max={10000} step={1} aria-label={`Subject ${index + 1} credits`} value={credits} placeholder="Credits"
            onChange={(event) => setSubjects(subjects.map((subject) => subject.id === id ? { ...subject, credits: event.target.value } : subject))} />
          <select aria-label={`Subject ${index + 1} grade`} disabled={!options.length}
            value={options.some(({ id }) => id === gradeId) ? gradeId : ""}
            onChange={(e) => setSubjects(subjects.map((subject) => subject.id === id
              ? { ...subject, gradeId: e.target.value === "" ? -1 : Number(e.target.value) } : subject))}>
            <option value="" hidden disabled>{options.length ? "Select grade" : "Add grades first"}</option>
            {options.map((entry) => <option key={entry.id} value={entry.id}>{entry.text.trim()}</option>)}
          </select>
          <button type="button" className="icon-button" aria-label={`Remove subject ${index + 1}`} disabled={subjects.length <= 1}
            onClick={() => setSubjects(subjects.filter((subject) => subject.id !== id))}><X size={15} /></button>
        </div>)}
        <button type="button" className="button secondary create-inline-button" disabled={subjects.length >= 100} onClick={() => {
          setSubjects([...subjects, { id: nextSubject.current++, code: null, name: "", credits: "", gradeId: -1 }]);
        }}><Plus size={15} /> Add subject</button>
        <p className="create-subject-total" aria-live="polite">Credits are optional. {subjects.some((s) => s.credits !== "") && `Total credits: ${total}`}</p>
      </fieldset>
    </div>
  </RegisterCreateDialog>
  {creatingLevel && <RegisterCreateDialog compact title="Create new level or designation" icon={BookOpen} action="Create"
    subtitle="This option becomes available to other programs when you save the program."
    close={() => setCreatingLevel(false)} save={async (form) => {
      const number = String(form.get("number") ?? "").trim();
      const name = String(form.get("title") ?? "").trim();
      if (!number && !name) throw new Error("Enter a level number or a designation.");
      const value = [number && `Level ${number}`, name].filter(Boolean).join(" — ");
      if (value.length > 120) throw new Error("Use 120 characters or fewer for the combined level.");
      const existing = levelOptions.find((option) => option.value.toLowerCase() === value.toLowerCase());
      if (!existing) setNewLevels([...newLevels, value]);
      setLevel(existing?.value ?? value);
      setCreatingLevel(false);
    }}>
    <div className="form-grid">
      <CreateField label="Level number" name="number" optional pattern="[0-9]+" maxLength={4} placeholder="8" />
      <CreateField label="Qualification or designation" name="title" maxLength={120} placeholder="Certified" />
      <small className="full-span">Leave the number blank for a designation such as Certified.</small>
    </div>
  </RegisterCreateDialog>}
  </>;
}
