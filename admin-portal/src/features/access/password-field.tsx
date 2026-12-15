"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordField({ id, label, value, onChange, disabled }: {
  id: string; label: string; value: string; onChange: (value: string) => void; disabled: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="reset-field">
        <input id={id} name={id} type={visible ? "text" : "password"} autoComplete={id === "current-password" ? "current-password" : "new-password"}
          value={value} onChange={event => onChange(event.target.value)} maxLength={256} required disabled={disabled} />
        <button type="button" disabled={disabled} aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          onClick={() => setVisible(!visible)}><Icon size={18} aria-hidden="true" /></button>
      </div>
    </>
  );
}
