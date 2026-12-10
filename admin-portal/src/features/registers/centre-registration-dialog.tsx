"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { notifyError } from "@/components/admin-feedback";
import { Building2, Check } from "lucide-react";
import { Modal } from "@/components/ui";
import { SearchableSelect, type SelectOption } from "@/components/ui/searchable-select";
import { adminMutation } from "@/data/admin-requests";
import type { EditorRecord, ProgrammeOption } from "@/domain/live";

type CentreRegistration = {
  name: string;
  reference: string;
  country: string;
  location: string;
  registrar: string;
  contact: string;
  email: string;
  scope: string[];
  date?: string;
  validThrough?: string;
};

const countryNames = new Intl.DisplayNames("en", { type: "region", fallback: "none" });

export function CentreRegistrationDialog({ programmes, close, registerCentre, current }: {
  current?: EditorRecord;
  programmes: SelectOption[] | null;
  close: () => void;
  registerCentre: (input: CentreRegistration) => Promise<void>;
}) {
  const id = useId();
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const parts = (current?.location ?? "").split(",").map((part) => part.trim());
  const city = parts[0];
  const state = parts.length > 2 ? parts.slice(1, -1).join(", ") : "";
  const country = parts.length > 1 ? parts.at(-1) : "";
  const [countryCode, setCountryCode] = useState(current ? current.country ?? "" : "US");
  const [countryName, setCountryName] = useState<string | undefined>(current ? country : undefined);
  const [scope, setScope] = useState<string[]>(current?.scope ?? []);
  const programmeOptions = [...(programmes ?? []), ...(current?.scope ?? [])
    .filter((code) => !programmes?.some(({ value }) => value === code)).map((code) => ({ value: code, label: code }))];
  const suggestedCountry = /^[A-Z]{2}$/.test(countryCode) ? countryNames.of(countryCode) : undefined;

  function dismiss() {
    if (!submitting.current) close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !programmes) return;
    const values = new FormData(event.currentTarget);
    const read = (key: string) => String(values.get(key) ?? "").trim();
    const country = read("countryCode");
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await registerCentre({
        name: read("name"), reference: read("reference").toUpperCase(), country,
        location: current && read("city") === city && read("state") === state && read("countryName") === (parts.length > 1 ? parts.at(-1) : "")
          ? current.location ?? "" : [read("city"), read("state"), read("countryName") || (current ? "" : country)].filter(Boolean).join(", "),
        registrar: read("registrar").toUpperCase(), contact: read("contact"), email: read("email"),
        scope: values.getAll("scope").map(String),
        ...(current ? { date: read("date") || current.date, validThrough: read("validThrough") || current.validThrough } : {}),
      });
    } catch (cause) {
      submitting.current = false;
      setPending(false);
      notifyError(setError, cause instanceof Error ? cause.message : "The learning centre could not be registered.");
    }
  }

  return (
    <Modal title={current ? "Edit learning centre" : "Add a learning centre"} subtitle={current?.reference ?? "Register an approved centre directly."} close={dismiss}
      className="centre-registration-dialog" icon={<span className="centre-heading-icon"><Building2 size={17} aria-hidden="true" /></span>}>
      <form method="post" onSubmit={submit} aria-busy={pending}>
        <div className="modal-body centre-registration-body">
          {programmes ? <fieldset className="admin-form-content centre-registration-fields" disabled={pending}>
            <div className="form-grid">
              <label><span>Centre name <span className="required-mark" aria-hidden="true">*</span></span>
                <input name="name" defaultValue={current?.name} placeholder="e.g. Atlantic Professional College" maxLength={200} required /></label>
              <div className="centre-registration-field">
                <label htmlFor={`${id}-reference`}><span>Centre ID <span className="muted">(optional)</span></span></label>
                <input id={`${id}-reference`} name="reference" placeholder={`AIPQ/CTR/${countryCode || "US"}/00043`}
                  defaultValue={current?.reference} readOnly={Boolean(current)} aria-describedby={current ? undefined : `${id}-reference-hint`} maxLength={17} />
                {!current && <small id={`${id}-reference-hint`}>Enter your own, or leave blank to auto-generate.</small>}
              </div>
            </div>
            <div className="form-grid centre-location-fields">
              <label>City<input name="city" defaultValue={city} placeholder="Boston" maxLength={60} /></label>
              <label>State<input name="state" defaultValue={state} placeholder="MA" maxLength={60} /></label>
              <label>Country<input name="countryName" value={countryName ?? suggestedCountry ?? ""}
                maxLength={70} onChange={(event) => setCountryName(event.target.value)} /></label>
            </div>
            <div className="form-grid">
              <div className="centre-registration-field">
                <label htmlFor={`${id}-country`}><span>Country code <span className="required-mark" aria-hidden="true">*</span></span></label>
                <input id={`${id}-country`} name="countryCode" maxLength={2} pattern="[A-Z]{2}" required={!current} readOnly={Boolean(current)} value={countryCode}
                  aria-describedby={`${id}-country-hint`} onChange={(event) => setCountryCode(event.target.value.toUpperCase())} />
                <small id={`${id}-country-hint`}>ISO 3166-1 alpha-2 code for the Centre ID.</small>
              </div>
              <div className="centre-registration-field">
                <label htmlFor={`${id}-registrar`}><span>Registrar code <span className="muted">(optional)</span></span></label>
                <input id={`${id}-registrar`} name="registrar" defaultValue={current?.registrar ?? ""} placeholder="E.G. KINGS" maxLength={32} aria-describedby={`${id}-registrar-hint`} />
                <small id={`${id}-registrar-hint`}>Used in learner registration numbers.</small>
              </div>
              <label>Primary contact<input name="contact" defaultValue={current?.contact ?? ""} placeholder="Full name" maxLength={200} /></label>
              <label>Email<input name="email" defaultValue={current?.email ?? ""} type="email" placeholder="name@centre.edu" maxLength={254} /></label>
              {current && <><label>Approved since<input type="date" name="date" defaultValue={current.date} />{current.date && !/^\d{4}-\d{2}-\d{2}$/.test(current.date) && <small>{current.date}</small>}</label>
                <label>Approval valid through<input type="date" name="validThrough" defaultValue={current.validThrough} />{current.validThrough && !/^\d{4}-\d{2}-\d{2}$/.test(current.validThrough) && <small>{current.validThrough}</small>}</label></>}
            </div>
            <SearchableSelect multiple label="Approved programmes" name="scope" placeholder="Search programmes"
              options={programmeOptions} value={scope} onChange={setScope} />
          </fieldset> : <p role="alert">The registration form is temporarily unavailable. Close it and try again.</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="modal-footer">
          <button className="button secondary" type="button" onClick={dismiss} disabled={pending}>Cancel</button>
          <button className="button primary" type="submit" disabled={!programmes || pending}>
            <Check size={16} aria-hidden="true" /> {current ? (pending ? "Saving…" : "Save changes") : (pending ? "Adding…" : "Add centre")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function LiveCentreRegistrationDialog({ programmes, close, resultBase, current }: {
  current?: EditorRecord;
  programmes: ProgrammeOption[] | null;
  close: string;
  resultBase: string;
}) {
  const router = useRouter();
  return <CentreRegistrationDialog current={current} programmes={programmes?.map(({ reference, name }) => ({ value: reference, label: name })) ?? null}
    close={() => router.replace(close, { scroll: false })} registerCentre={async (input) => {
      const { reference } = await adminMutation<{ reference: string }>("manage", { ...input, action: current ? "edit" : "create", reference: current?.reference ?? input.reference, version: current?.version, register: "centres" });
      const separator = resultBase.includes("?") ? "&" : "?";
      router.replace(`${resultBase}${separator}record=${encodeURIComponent(reference)}`);
      router.refresh();
    }} />;
}
