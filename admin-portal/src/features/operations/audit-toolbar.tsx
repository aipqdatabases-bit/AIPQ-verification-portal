"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { SearchableSelect, type SelectOption } from "@/components/ui/searchable-select";

type Filters = { q: string; target: string; register: string };

export function AuditToolbar({ initial, registers }: { initial: Filters; registers: SelectOption[] }) {
  const router = useRouter();
  const [filters, setFilters] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function update(next: Filters, immediate = false) {
    setFilters(next);
    clearTimeout(timer.current);
    function navigate() {
      const params = new URLSearchParams(Object.entries(next).filter(([, value]) => value.trim()));
      router.replace(params.size ? "/audit?" + params : "/audit", { scroll: false });
    }
    if (immediate) navigate();
    else timer.current = setTimeout(navigate, 200);
  }

  return <div className="certificate-toolbar">
    <div className="certificate-filter-row">
      <label className="search-box"><Search size={16} aria-hidden="true" />
        <input aria-label="Search audit activity" placeholder="Search audit activity..." maxLength={120}
          value={filters.q} onChange={event => update({ ...filters, q: event.target.value })} />
      </label>
    </div>
    <div className="certificate-filter-row">
      <SearchableSelect name="register" label="Register" placeholder="All registers"
        options={[{ value: "", label: "All registers" }, ...registers]} value={filters.register}
        onChange={register => update({ ...filters, register }, true)} />
      <label className="search-box"><Search size={16} aria-hidden="true" />
        <input aria-label="Exact target" placeholder="Exact target" maxLength={254}
          value={filters.target} onChange={event => update({ ...filters, target: event.target.value })} />
      </label>
      {Object.values(filters).some(Boolean) && <button type="button" className="user-clear"
        onClick={() => update({ q: "", target: "", register: "" }, true)}>Clear filters</button>}
    </div>
  </div>;
}
