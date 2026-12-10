"use client";

import { useRef, useState } from "react";
import { BookOpen, Plus, X } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { CatalogueSubject } from "@/domain/live";
import { CreateField, RegisterCreateDialog, RequiredMark } from "./register-create-dialog";

const defaultLevels = ["Level 3 — Certificate", "Level 4 — Diploma", "Level 5 — Diploma", "Level 6 — Advanced Diploma", "Level 7 — Postgraduate Diploma"];
const defaultGrades = "Distinction, Merit, A, A-, B+, B, B-, C+, C, Pass, Refer";

type ProgrammeFields = { code: string; name: string; level: string; grades: string[] };
export type ProgrammeInput = ProgrammeFields & { subjects: { code: string; name: string; credits: number }[] };
type ProgrammeRecord = ProgrammeFields & { subjects: CatalogueSubject[] };

export function ProgrammeDialog({ levels, current, close, saveProgramme }: {
  levels: string[];
  current?: ProgrammeRecord;
  close: () => void;
  saveProgramme: (input: ProgrammeInput) => Promise<void>;
}) {
  const [level, setLevel] = useState(current?.level ?? defaultLevels[0]);
  const [subjects, setSubjects] = useState(() => {
    const initial = current ? (current.subjects.length ? current.subjects : [{ code: null, name: "", credits: null }])
      : Array.from({ length: 2 }, () => ({ code: null, name: "", credits: 20 }));
    return initial.map(({ code, name, credits }, id) => ({ id, code, name, credits: credits == null ? "" : String(credits) }));
  });
  const nextSubject = useRef(subjects.length);
  const levelOptions = [...new Set([...defaultLevels, ...levels])].map((value) => ({ label: value, value }));
  const total = subjects.reduce((sum, { credits }) => sum + (Number(credits) || 0), 0);

  return <RegisterCreateDialog title={current ? "Edit programme" : "Add a programme"} subtitle="Define the subjects, credits and grade scale."
    icon={BookOpen} action={current ? "Save changes" : "Add programme"} pendingAction={current ? "Saving…" : undefined} close={close} save={async (form) => {
      const read = (key: string) => String(form.get(key) ?? "").trim();
      const grades = read("gradeScale").split(",").map((grade) => grade.trim()).filter(Boolean);
      if (!grades.length || grades.length > 40 || grades.some((grade) => grade.length > 40 || grade.includes("|"))) {
        throw new Error("Enter 1 to 40 valid grades, separated by commas.");
      }
      if (new Set(grades).size !== grades.length) throw new Error("Grades must be unique.");
      if (!level) throw new Error("Choose a qualification level.");
      if (level.length > 120) throw new Error("Enter a level of 120 characters or fewer.");
      const reserved = new Set(current?.subjects.map(({ code }) => code));
      let nextCode = 1;
      const syllabus = form.getAll("subjectName").map((name, index) => {
        let code = subjects[index].code;
        if (!code) {
          do { code = `SUB${nextCode++}`; } while (reserved.has(code));
        }
        return { code, name: String(name).trim(), credits: Number(subjects[index].credits) };
      });
      if (syllabus.some(({ name }) => !name)) throw new Error("Enter a name for every subject.");
      await saveProgramme({ code: current?.code ?? read("code").toUpperCase(), name: read("name"), level, grades, subjects: syllabus });
    }}>
    <div className="form-grid">
      <CreateField label="Programme code" name="code" placeholder="DBA" pattern="[A-Za-z0-9]+" maxLength={32} required
        defaultValue={current?.code} readOnly={Boolean(current)} />
      <SearchableSelect label="Level" name="level" options={levelOptions} value={level} onChange={setLevel} required allowCustom />
      <CreateField className="full-span" label="Programme name" name="name" placeholder="e.g. Diploma in Business Administration" maxLength={200} required
        defaultValue={current?.name} />
      <CreateField className="full-span" label="Grade scale" name="gradeScale" defaultValue={current ? current.grades.join(", ") : defaultGrades} maxLength={1680} required
        hint="Comma-separated, best grade first. These become the dropdown options when issuing." />
      <fieldset className="create-subjects full-span">
        <legend>Subjects<RequiredMark /></legend>
        {subjects.map(({ id, name, credits }, index) => <div key={id} className="create-subject">
          <input name="subjectName" placeholder="Subject name" aria-label={`Subject ${index + 1} name`} maxLength={200} required defaultValue={name} />
          <input type="number" min={0} max={10000} step={1} aria-label={`Subject ${index + 1} credits`} value={credits} required
            onChange={(event) => setSubjects(subjects.map((subject) => subject.id === id ? { ...subject, credits: event.target.value } : subject))} />
          <button type="button" className="icon-button" aria-label={`Remove subject ${index + 1}`} disabled={subjects.length <= 1}
            onClick={() => setSubjects(subjects.filter((subject) => subject.id !== id))}><X size={15} /></button>
        </div>)}
        <button type="button" className="button secondary create-inline-button" disabled={subjects.length >= 100} onClick={() => {
          setSubjects([...subjects, { id: nextSubject.current++, code: null, name: "", credits: "20" }]);
        }}><Plus size={15} /> Add subject</button>
        <p className="create-subject-total" aria-live="polite">Total credits: {total}</p>
      </fieldset>
    </div>
  </RegisterCreateDialog>;
}
