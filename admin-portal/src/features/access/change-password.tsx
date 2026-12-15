"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Modal } from "@/components/ui";
import { notifyResult } from "@/components/admin-feedback";
import { PasswordField } from "./password-field";

function submitPassword(body: object) {
  return fetch("/api/admin/password", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

export function PasswordPrompt({ finish }: { finish: (change: boolean) => void }) {
  function choose(change: boolean) {
    finish(change);
    // A failed dismissal can only repeat the suggestion on refresh.
    void submitPassword({ action: "dismiss" }).catch(() => {});
  }

  return (
    <Modal className="user-dialog" title="Change your password?" close={() => choose(false)}
      icon={<span className="user-dialog-icon"><ShieldCheck size={19} aria-hidden="true" /></span>}>
      <div className="user-dialog-body">
        <p>Your administrator set your first password. Choose a new one so only you know it.</p>
        <p>You can also change it later from your account menu.</p>
      </div>
      <div className="modal-footer">
        <button type="button" className="button secondary" onClick={() => choose(false)}>Not now</button>
        <button type="button" className="button primary" onClick={() => choose(true)}>Change password</button>
      </div>
    </Modal>
  );
}

export function ChangePassword({ email, close }: { email: string; close: () => void }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const length = Array.from(password).length;
  const validLength = length >= 15 && length <= 128;
  const same = password !== "" && password === current;
  const matches = confirmation !== "" && confirmation === password;
  const ready = current && validLength && !same && matches && !pending;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    setPending(true);
    setError("");
    try {
      const response = await submitPassword({ action: "change", currentPassword: current, password, confirmation });
      if (response.status === 204) {
        close();
        notifyResult("Password changed. Other devices have been signed out.");
        return;
      }
      const result = await response.json();
      setError(result.error || "Could not change your password. Try again.");
    } catch {
      setError("Could not confirm the change. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal className="user-dialog" title="Change password" subtitle={email} close={() => { if (!pending) close(); }}
      icon={<span className="user-dialog-icon"><KeyRound size={19} aria-hidden="true" /></span>}>
      <form className="user-dialog-form" method="post" onSubmit={save} onChange={() => setError("")}>
        <div className="user-dialog-body">
          <input type="hidden" autoComplete="username" name="username" value={email} />
          <div className="account-form">
            <PasswordField id="current-password" label="Current password" value={current} onChange={setCurrent} disabled={pending} />
            <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} disabled={pending} />
            <p className={`password-hint${validLength && !same ? " met" : ""}`} aria-live="polite">
              {same ? "Choose a different password." : validLength ? "✓ Password length accepted" : "Use 15–128 characters."}
            </p>
            <PasswordField id="confirm-password" label="Confirm new password" value={confirmation} onChange={setConfirmation} disabled={pending} />
            {confirmation && <p className={`password-hint${matches ? " met" : ""}`} role="status">{matches ? "✓ Passwords match" : "Passwords do not match yet."}</p>}
          </div>
          <p className="user-dialog-notice"><ShieldCheck size={16} aria-hidden="true" />You’ll stay signed in here. Other devices will be signed out.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={close} disabled={pending}>Cancel</button>
          <button type="submit" className="button primary" disabled={!ready}>{pending ? "Saving…" : "Save password"}</button>
        </div>
      </form>
    </Modal>
  );
}
