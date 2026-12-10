"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";

const searchHints = {
  programmes: "Search by programme name or code...",
  memberships: "Search by member name or membership number...",
  centres: "Search by centre name, approval ID or location...",
  certificates: "Search by reference, name or learner ID...",
};

const labels = { programme: "All programmes", level: "All levels", centre: "All centres" };
export type CertificateChoices = Partial<Record<keyof typeof labels, string[]>>;

export function RegisterFilterToolbar({ initial, choices = {}, register, total, statuses, membershipFilters = [] }: {
  initial: Record<string,string>; choices?: CertificateChoices; register: "certificates" | "centres" | "memberships" | "programmes"; total?: number;
  statuses: string[];
  membershipFilters?: { name: string; label: string; options?: Record<string, string> }[];
}) {
  const centres = register === "centres";
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function change(key: string, value: string, delay = 0) {
    const next = { ...values, [key]: value };
    if (key === "month") delete next.period;
    if (key === "period") delete next.month;
    setValues(next);
    clearTimeout(timer.current);
    const navigate = () => {
      const query = new URLSearchParams(Object.entries(next).filter(([,v]) => v));
      router.replace("/" + register + (query.size ? "?" + query : ""), { scroll: false });
    };
    if (delay) timer.current = setTimeout(navigate, delay);
    else navigate();
  }
  return <div className="certificate-toolbar">
    <div className="certificate-filter-row"><label className="search-box"><Search size={16}/><input aria-label={`Search ${register}`} placeholder={searchHints[register]} value={values.q || ""} maxLength={120} onChange={e => change("q", e.target.value, 200)}/></label>
      {register === "programmes" ? <>
        {values.q && <button type="button" className="user-clear" onClick={() => change("q", "")}>Clear search</button>}
        {total !== undefined && <span className="toolbar-count" role="status">{total} {total === 1 ? "record" : "records"}</span>}
      </> : <div className="certificate-status" role="group" aria-label={`Filter ${register} by status`}>{["All", ...statuses].map(label => {
        const status = label === "All" ? "" : label.toLowerCase();
        return <button key={label} aria-pressed={(values.status || "") === status} onClick={() => change("status", status)}>{label}</button>;
      })}</div>}</div>
    {register === "memberships" ? <div className="certificate-filter-row">
      {membershipFilters.map(field => {
        const all = field.name === "level" ? "All levels" : field.name === "admission" ? "All admission routes" : "All payment statuses";
        const options = field.options
          ? Object.entries(field.options).map(([value, label]) => ({ value, label }))
          : (choices.level ?? []).map(value => ({ value, label: value }));
        return <SearchableSelect key={field.name} name={field.name} label={field.label} placeholder={all}
          value={values[field.name] || ""} options={[{value: "", label: all}, ...options]}
          onChange={value => change(field.name, value)} />;
      })}
      {total !== undefined && <span className="toolbar-count" role="status">{total} {total === 1 ? "record" : "records"}</span>}
    </div> : centres ? <div className="certificate-filter-row">
      <SearchableSelect name="renewals" label="Renewal period" placeholder="All renewals"
        value={values.renewals || ""} options={[
          { value: "", label: "All renewals" }, { value: "soon", label: "Due within 90 days" }, { value: "overdue", label: "Overdue" },
        ]} onChange={value => change("renewals", value)} />
      {total !== undefined && <span className="toolbar-count" role="status">{total} {total === 1 ? "record" : "records"}</span>}
    </div> : register === "certificates" && <div className="certificate-filter-row"><strong>Filter</strong>{(Object.keys(labels) as (keyof typeof labels)[]).map(key => {
      const options = (choices[key] || []).map(value => ({ value, label: value }));
      return <SearchableSelect key={key} name={key} label={labels[key]} placeholder={labels[key]} value={values[key] || ""} options={[{value:"",label:labels[key]}, ...options]} onChange={value => change(key,value)}/>;
    })}
      <MonthCalendar month={values.month || ""} week={values.period === "week"} select={change}/>
    </div>}
  </div>;
}

const monthNames = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, i, 1)));

function MonthCalendar({ month, week, select }: {
  month: string; week: boolean; select: (key: string, value: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(2000);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function choose(key: string, value: string) {
    select(key, value);
    setOpen(false);
    trigger.current?.focus();
  }

  const caption = month ? monthNames[Number(month.slice(5)) - 1] + " " + month.slice(0, 4)
    : week ? "This week" : "All months";
  return <div className="certificate-calendar" ref={container}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } }}>
    <button ref={trigger} type="button" className="button secondary" aria-haspopup="dialog" aria-expanded={open}
      onClick={() => { setYear(month ? Number(month.slice(0, 4)) : new Date().getFullYear()); setOpen(!open); }}>
      <CalendarDays size={15}/>{caption}
    </button>
    {open && <div className="certificate-calendar-panel panel" role="dialog" aria-label="Select issue month">
      <header><button className="icon-button" aria-label="Previous year" disabled={year <= 1} onClick={() => setYear(year - 1)}><ChevronLeft/></button>
        <strong aria-live="polite">{year}</strong>
        <button className="icon-button" aria-label="Next year" disabled={year >= 9999} onClick={() => setYear(year + 1)}><ChevronRight/></button></header>
      <div className="certificate-months">{monthNames.map((name, index) => {
        const value = String(year).padStart(4, "0") + "-" + String(index + 1).padStart(2, "0");
        return <button key={name} aria-label={name + " " + year} aria-pressed={value === month}
          onClick={() => choose("month", value)}>{name.slice(0, 3)}</button>;
      })}</div>
      <footer><button onClick={() => choose("month", "")}>All months</button>
        <button onClick={() => choose("period", "week")}>This week</button></footer>
    </div>}
  </div>;
}
