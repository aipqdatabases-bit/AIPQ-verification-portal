"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { notifyResult } from "@/components/admin-feedback";
import { Calendar, Check, ChevronDown } from "lucide-react";
import type { DashboardPeriod } from "@/domain/live";

const periodOptions: { value: DashboardPeriod; label: string }[] = [
  { value: "6m", label: "Last 6 months" },
  { value: "12m", label: "Last 12 months" },
  { value: "3m", label: "Last 3 months" },
  { value: "all", label: "All time" },
];

export function PeriodSelector({
  value,
  onChange,
}: {
  value: DashboardPeriod;
  onChange?: (next: DashboardPeriod) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const current = periodOptions.find((option) => option.value === value) ?? periodOptions[0];

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  function selectPeriod(next: DashboardPeriod) {
    setOpen(false);
    if (next === value) return;
    if (onChange) {
      onChange(next);
      notifyResult("Reporting period updated.");
      return;
    }
    router.push(`/?period=${encodeURIComponent(next)}&periodChanged=1`, { scroll: false });
  }

  return (
    <div className="period-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className="period-pill"
        aria-label="Reporting period"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Calendar size={15} aria-hidden="true" />
        <span>{current.label}</span>
        <ChevronDown size={14} className="period-pill-chevron" aria-hidden="true" />
      </button>
      {open && (
        <ul className="period-menu" role="listbox" aria-label="Reporting period">
          {periodOptions.map((option) => (
            <li key={option.value} role="option" aria-selected={option.value === value}>
              <button
                type="button"
                className={`period-menu-option${option.value === value ? " is-selected" : ""}`}
                onClick={() => selectPeriod(option.value)}
              >
                <span>{option.label}</span>
                {option.value === value && <Check size={14} aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
