"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, X } from "lucide-react";

export type SelectOption = { value: string; label: string };

type SearchableSelectProps = {
  label: string;
  name: string;
  options: SelectOption[];
  placeholder?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  onCreate?: () => void;
} & (
  | { multiple: true; value: string[]; onChange: (value: string[]) => void }
  | { multiple?: false; value: string; onChange: (value: string) => void; allowCustom?: boolean }
);

export function SearchableSelect(props: SearchableSelectProps) {
  const { label, name, options, multiple, placeholder = "Search options", hint, required, disabled } = props;
  const id = useId();
  const listId = `${id}-options`;
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const term = query.trim().toLocaleLowerCase();
  const matches = options.filter(({ label, value }) => `${label} ${value}`.toLocaleLowerCase().includes(term));
  if (!props.multiple && props.allowCustom && term && !matches.some(({ value }) => value.toLocaleLowerCase() === term)) {
    const custom = query.trim();
    matches.push({ value: custom, label: `Use “${custom}”` });
  }
  const selectedValues = props.multiple ? props.value : props.value ? [props.value] : [];
  const selected = new Set(selectedValues);
  const selectedLabel = props.multiple ? "" : options.find(({ value }) => value === props.value)?.label ?? props.value;

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActiveIndex(-1);
  }, []);

  useEffect(() => {
    if (!open) return;
    // Closing on blur would move adjacent controls before an outside click can finish.
    function handleOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && !field.current?.contains(event.target)) close();
    }
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, [close, open]);

  function choose(option: string) {
    if (props.multiple) {
      props.onChange(selected.has(option) ? props.value.filter((item) => item !== option) : [...props.value, option]);
    } else {
      props.onChange(option);
      close();
    }
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (matches.length === 0) return;
      const next = event.key === "ArrowDown"
        ? Math.min(activeIndex + 1, matches.length - 1)
        : activeIndex < 0 ? matches.length - 1 : Math.max(activeIndex - 1, 0);
      setActiveIndex(next);
      requestAnimationFrame(() => list.current?.children[next]?.scrollIntoView({ block: "nearest" }));
    } else if (open && event.key === "Enter") {
      event.preventDefault();
      const option = matches[activeIndex];
      if (option) choose(option.value);
    } else if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  return (
    <div ref={field} className="searchable-select" onKeyDown={(event) => {
      if (event.key === "Tab" && (!props.onCreate || event.shiftKey || event.target !== input.current)) close();
    }}>
      <label id={`${id}-label`} className="searchable-select-label" htmlFor={id}>
        <span>{label}{required && <span className="required-mark" aria-hidden="true"> *</span>}</span>
      </label>
      {selectedValues.map((item) => <input key={item} type="hidden" name={name} value={item} disabled={disabled} />)}
      {multiple && selectedValues.length > 0 && <ul className="searchable-select-values" aria-label={`Selected ${label.toLowerCase()}`}>
        {selectedValues.map((item) => {
          const optionLabel = options.find((option) => option.value === item)?.label ?? item;
          return <li key={item}>
            <span>{optionLabel}</span>
            <button type="button" disabled={disabled} aria-label={`Remove ${optionLabel}`} onClick={() => {
              input.current?.focus();
              choose(item);
            }}><X size={13} /></button>
          </li>;
        })}
      </ul>}
      <div className="searchable-select-control">
        <input id={id} ref={input} type="text" role="combobox" autoComplete="off" placeholder={placeholder} disabled={disabled}
          aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-required={required || undefined} aria-describedby={hint ? `${id}-hint` : undefined}
          aria-activedescendant={open && matches[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          value={open ? query : selectedLabel} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={handleKey}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(-1); setOpen(true); }} />
        <button type="button" tabIndex={-1} disabled={disabled} aria-label={open ? "Hide options" : "Show options"}
          onMouseDown={(event) => event.preventDefault()} onClick={() => {
            input.current?.focus();
            if (open) close();
            else setOpen(true);
          }}><ChevronDown size={16} aria-hidden="true" /></button>
      </div>
      <ul id={listId} ref={list} role="listbox" aria-labelledby={`${id}-label`} aria-multiselectable={multiple || undefined}
        className="searchable-select-options" hidden={!open || matches.length === 0}>
        {open && matches.map((option, index) => (
          <li key={option.value} id={`${listId}-${index}`} role="option" aria-selected={selected.has(option.value)}
            data-active={activeIndex === index || undefined} onMouseDown={(event) => event.preventDefault()}
            onClick={() => { setActiveIndex(index); choose(option.value); }}>
            <span className="searchable-select-check" aria-hidden="true">{selected.has(option.value) && <Check size={13} />}</span>
            {option.label}
          </li>
        ))}
      </ul>
      {open && matches.length === 0 && <p className="searchable-select-empty" role="status">{options.length ? "No matching options" : "No options available"}</p>}
      {open && props.onCreate && <button type="button" className="button secondary create-inline-button"
        onClick={() => { close(); props.onCreate?.(); }}><span aria-hidden="true">+</span> Create new</button>}
      {hint && <small id={`${id}-hint`} className="searchable-select-hint">{hint}</small>}
    </div>
  );
}
