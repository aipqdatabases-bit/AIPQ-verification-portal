"use client";

import { useRef, useState } from "react";
import { BookOpen, Plus, X } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { CatalogueSubject, GradeScale } from "@/domain/live";
import { CreateField, RegisterCreateDialog, RequiredMark } from "./register-create-dialog";

const defaultLevels = ["Certified", "No level", "Level 3 — Certificate", "Level 4 — Diploma", "Level 5 — Diploma", "Level 6 — Advanced Diploma", "Level 7 — Postgraduate Diploma"];
const defaultGrades = "Distinction, Merit, A, A-, B+, B, B-, C+, C, Pass, Refer";

type ProgrammeFields = { code: string; name: string; level: string; grades: string[] };
export type ProgrammeInput = ProgrammeFields & { subjects: { code: string; name: string; credits: number | null; scale: number }[]; gradeScales: GradeScale[] };
type ProgrammeRecord = ProgrammeFields & { gradeScales?: GradeScale[]; subjects: CatalogueSubject[] };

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
  const [scales, setScales] = useState(() => current?.gradeScales?.length
    ? current.gradeScales.map(({ name, grades }, id) => ({ id, name, text: grades.join(", ") }))
    : [{ id: 0, name: "Standard", text: current?.grades.length ? current.grades.join(", ") : defaultGrades }]);
  const nextScale = useRef(scales.length);
  const [subjects, setSubjects] = useState(() => {
    const initial: CatalogueSubject[] = current?.subjects.length ? current.subjects
      : Array.from({ length: current ? 1 : 2 }, () => ({ code: null, name: "", credits: null }));
    return initial.map(({ code, name, credits, scale }, id) => ({
      id, code, name, credits: credits == null ? "" : String(credits), scale: scale ?? 0,
    }));
  });
  const nextSubject = useRef(subjects.length);
  const total = subjects.reduce((sum, { credits }) => sum + (Number(credits) || 0), 0);

  return <><RegisterCreateDialog title={current ? "Edit programme" : "Add a programme"} subtitle="Define the subjects, credits and grade scale."
    icon={BookOpen} action={current ? "Save changes" : "Add programme"} pendingAction={current ? "Saving…" : undefined} close={close} save={async (form) => {
      const read = (key: string) => String(form.get(key) ?? "").trim();
      const gradeScales = scales.map(({ name, text }) => {
        const grades = text.split(",").map((grade) => grade.trim()).filter(Boolean);
        if (!name.trim()) throw new Error("Name every grade scale.");
        if (!grades.length || grades.length > 40 || grades.some((grade) => grade.length > 40 || grade.includes("|"))) {
          throw new Error("Enter 1 to 40 valid grades per scale, separated by commas.");
        }
        if (new Set(grades).size !== grades.length) throw new Error("Grades must be unique within each scale.");
        return { name: name.trim(), grades };
      });
      if (new Set(gradeScales.map(({ name }) => name.toLowerCase())).size !== scales.length) throw new Error("Scale names must be unique.");
      const grades = [...new Set(gradeScales.flatMap((scale) => scale.grades))];
      if (!level) throw new Error("Choose a qualification level.");
      if (level.length > 120) throw new Error("Enter a level of 120 characters or fewer.");
      const reserved = new Set(current?.subjects.map(({ code }) => code));
      let nextCode = 1;
      const syllabus = form.getAll("subjectName").map((name, index) => {
        let code = subjects[index].code;
        if (!code) {
          do { code = `SUB${nextCode++}`; } while (reserved.has(code));
        }
        return { code, name: String(name).trim(), scale: scales.findIndex(({ id }) => id === subjects[index].scale),
          credits: subjects[index].credits === "" ? null : Number(subjects[index].credits) };
      });
      if (syllabus.some(({ name }) => !name)) throw new Error("Enter a name for every subject.");
      await saveProgramme({ code: current?.code ?? read("code").toUpperCase(), name: read("name"), level, grades, gradeScales, subjects: syllabus });
    }}>
    <div className="form-grid">
      <CreateField label="Programme code" name="code" placeholder="DBA" pattern="[A-Za-z0-9]+" maxLength={32} required
        defaultValue={current?.code} readOnly={Boolean(current)} />
      <SearchableSelect label="Level" name="level" options={levelOptions} value={level} onChange={setLevel} required onCreate={() => setCreatingLevel(true)} />
      <CreateField className="full-span" label="Programme name" name="name" placeholder="e.g. Diploma in Business Administration" maxLength={200} required
        defaultValue={current?.name} />
      <fieldset className="create-subjects full-span">
        <legend>Grade scales<RequiredMark /></legend>
        {scales.map(({ id, name, text }, index) => <div key={id} className="programme-scale">
          <input aria-label={`Scale ${index + 1} name`} placeholder="Scale name" required maxLength={60} value={name}
            onChange={(e) => setScales(scales.map((s) => s.id === id ? { ...s, name: e.target.value } : s))} />
          <input aria-label={`Scale ${index + 1} grades`} placeholder="Pass, Fail" required maxLength={1680} value={text}
            onChange={(e) => setScales(scales.map((s) => s.id === id ? { ...s, text: e.target.value } : s))} />
          <button type="button" className="icon-button" aria-label={`Remove grade scale ${index + 1}`} disabled={scales.length === 1}
            onClick={() => {
              setScales(scales.filter((s) => s.id !== id));
              setSubjects(subjects.map((subject) => subject.scale === id ? { ...subject, scale: -1 } : subject));
            }}><X size={15} /></button>
        </div>)}
        <button type="button" className="button secondary create-inline-button" disabled={scales.length >= 40}
          onClick={() => setScales([...scales, { id: nextScale.current++, name: "", text: "" }])}><Plus size={15} /> Add grade scale</button>
        <p className="create-subject-total">Name each scale and list its grades from highest to lowest, separated by commas.</p>
      </fieldset>
      <fieldset className="create-subjects full-span">
        <legend>Subjects<RequiredMark /></legend>
        {subjects.map(({ id, name, credits, scale }, index) => <div key={id} className="create-subject">
          <input name="subjectName" placeholder="Subject name" aria-label={`Subject ${index + 1} name`} maxLength={200} required defaultValue={name} />
          <input type="number" min={0} max={10000} step={1} aria-label={`Subject ${index + 1} credits`} value={credits} placeholder="Credits"
            onChange={(event) => setSubjects(subjects.map((subject) => subject.id === id ? { ...subject, credits: event.target.value } : subject))} />
          <select aria-label={`Subject ${index + 1} grade scale`} required value={scale === -1 ? "" : scale}
            onChange={(e) => setSubjects(subjects.map((subject) => subject.id === id ? { ...subject, scale: Number(e.target.value) } : subject))}>
            <option value="" disabled>Choose scale</option>
            {scales.map((s, i) => <option key={s.id} value={s.id}>{s.name.trim() || `Scale ${i + 1}`}</option>)}
          </select>
          <button type="button" className="icon-button" aria-label={`Remove subject ${index + 1}`} disabled={subjects.length <= 1}
            onClick={() => setSubjects(subjects.filter((subject) => subject.id !== id))}><X size={15} /></button>
        </div>)}
        <button type="button" className="button secondary create-inline-button" disabled={subjects.length >= 100} onClick={() => {
          setSubjects([...subjects, { id: nextSubject.current++, code: null, name: "", credits: "", scale: scales[0].id }]);
        }}><Plus size={15} /> Add subject</button>
        <p className="create-subject-total" aria-live="polite">Credits are optional. {subjects.some((s) => s.credits !== "") && `Total credits: ${total}`}</p>
      </fieldset>
    </div>
  </RegisterCreateDialog>
  {creatingLevel && <RegisterCreateDialog compact title="Create new level or designation" icon={BookOpen} action="Create"
    subtitle="This option becomes available to other programmes when you save the programme."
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
