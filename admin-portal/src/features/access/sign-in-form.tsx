"use client";

import { useEffect, useState, type FormEvent } from "react";
import { notifyError, redirectWithNotice } from "@/components/admin-feedback";
import { Modal } from "@/components/ui";
import { ArrowLeft, ArrowRight, CircleCheck } from "lucide-react";
import { PasswordField } from "./password-field";

type Verification = { challenge: string; maskedEmail: string; expiresAt: string };
type Step = "login" | "firstCode" | "request" | "resetCode" | "reset" | "done";

const headings = {
  login: "Sign in to continue", firstCode: "Verify your email", request: "Forgot your password?",
  resetCode: "Verify your identity", reset: "Create a new password", done: "Password reset successful",
};

export function SignInForm({ unavailable }: { unavailable: boolean }) {
  const [step, setStep] = useState<Step>("login");
  const [failedLogin, setFailedLogin] = useState(false);
  const [missingAccount, setMissingAccount] = useState(false);
  const [email, setEmail] = useState("");
  const [verification, setVerification] = useState<Verification>();
  const [seconds, setSeconds] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const verifying = step === "firstCode" || step === "resetCode";
  const recovery = step !== "login" && step !== "firstCode";
  const length = Array.from(password).length;
  const validLength = length >= 15 && length <= 128;
  const matches = password !== "" && password === confirmation;
  const disabled = pending || unavailable;

  useEffect(() => {
    if (!verification || !verifying) return;
    const timer = window.setInterval(() => {
      setSeconds(Math.max(0, Math.ceil((Date.parse(verification.expiresAt) - Date.now()) / 1000)));
      setCooldown(value => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [verification, verifying]);

  function navigate(next: Step) {
    setError("");
    setCode("");
    setPassword("");
    setConfirmation("");
    if (next !== "reset") setVerification(undefined);
    setStep(next);
  }

  async function submit(body: object) {
    if (disabled) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(recovery ? "/api/admin/recovery" : "/api/admin/session", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (response.status === 204) {
        if (step === "resetCode") navigate("reset");
        else if (step === "reset") {
          setFailedLogin(false);
          navigate("done");
        } else if (!recovery) redirectWithNotice("/", "Signed in successfully.");
        return;
      }
      if (response.status === 202) {
        const next: Verification = await response.json();
        setVerification(next);
        setStep(recovery ? "resetCode" : "firstCode");
        setSeconds(Math.max(0, Math.ceil((Date.parse(next.expiresAt) - Date.now()) / 1000)));
        setCooldown(60);
        setCode("");
        return;
      }
      if (step === "login" && response.status === 401) setFailedLogin(true);
      if (response.status === 410) navigate(recovery ? "request" : "login");
      if (response.status === 429) setCooldown(Number(response.headers.get("Retry-After") ?? 60));
      const result = await response.json();
      if (recovery && response.status === 422 && result.code === "NO_ACTIVE_ACCOUNT") {
        navigate("request");
        setMissingAccount(true);
        return;
      }
      if (result.error) return notifyError(setError, result.error);
    } catch {
      // Keep network and backend details out of the form.
    } finally {
      setPending(false);
    }
    notifyError(setError, "This service is temporarily unavailable. Try again.");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (step === "login") {
      setEmail(String(form.get("email") ?? ""));
      void submit({ email: form.get("email"), password: form.get("password") });
    } else if (step === "request") {
      setEmail(String(form.get("email") ?? ""));
      void submit({ action: "request", email: form.get("email") });
    } else if (verifying && seconds && code.length === 6) {
      void submit({ action: "verify", challenge: verification?.challenge, code });
    } else if (step === "reset" && validLength && matches) {
      void submit({ action: "reset", challenge: verification?.challenge, password, confirmation });
    }
  }

  const back = (
    <button className="button secondary" type="button" disabled={pending} onClick={() => navigate("login")}>
      <ArrowLeft size={17} aria-hidden="true" /> Back to sign in
    </button>
  );
  const actionLabel = step === "login" ? "Sign in" : step === "request" ? "Send verification code"
    : step === "reset" ? "Reset password" : "Verify and continue";

  return (
    <div className="login-step" key={step}>
      <p className="login-label">{recovery ? "Account recovery" : "Administration console"}</p>
      {step === "done" && <CircleCheck className="reset-success" size={36} aria-hidden="true" />}
      <h2 id="sign-in-heading" aria-live="polite">{headings[step]}</h2>
      <p className="login-description" role="status" key={verification?.challenge}>
        {step === "login" && "Enter your staff account email and password."}
        {step === "request" && "Enter your registered email address to receive a password reset code."}
        {step === "firstCode" && <>We sent a six-digit code to <strong>{verification?.maskedEmail}</strong>. Check your spam folder if it hasn’t arrived.</>}
        {step === "resetCode" && <>Check <strong>{verification?.maskedEmail}</strong> for your six-digit reset code. Check your spam folder too.</>}
        {step === "reset" && "Choose a password different from your current one. You have five minutes to finish."}
        {step === "done" && "Your password has been updated and you’ve been signed out on all devices. Sign in with your new password."}
      </p>
      {step === "done" ? (
        <div className="account-form login-form">
          <button type="button" className="button primary" onClick={() => navigate("login")}>
            Return to sign in <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <form className="account-form login-form" method="post" onSubmit={onSubmit}>
          {(step === "login" || step === "request") && (
            <>
              <label htmlFor="login-email">Email address</label>
              <input id="login-email" name="email" type="email" autoComplete="username" maxLength={254}
                defaultValue={email} disabled={disabled} required />
            </>
          )}
          {step === "login" && (
            <>
              <div className="login-password-label">
                <label htmlFor="login-password">Password</label>
                {failedLogin && (
                  <button type="button" disabled={disabled} onClick={event => {
                    setEmail(String(new FormData(event.currentTarget.form!).get("email") ?? ""));
                    navigate("request");
                  }}>Forgot password?</button>
                )}
              </div>
              <input id="login-password" name="password" type="password" autoComplete="current-password" maxLength={256} disabled={disabled} required />
            </>
          )}
          {verifying && (
            <>
              <label htmlFor="login-code">Verification code</label>
              <input className="verification-code" id="login-code" inputMode="numeric" autoComplete="one-time-code"
                autoFocus required pattern="[0-9]{6}" value={code} disabled={disabled || !seconds}
                onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} aria-describedby="code-time" />
              <p className="verification-time" id="code-time">
                {seconds ? `Code expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
                  : recovery ? "Code expired. Request a new one below." : "Code expired. Sign in again to request a new one."}
              </p>
            </>
          )}
          {step === "reset" && (
            <>
              <input type="hidden" name="username" autoComplete="username" value={email} />
              <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} disabled={disabled} />
              <p className={`password-hint${validLength ? " met" : ""}`} aria-live="polite">
                {validLength ? "✓ " : ""}15–128 characters{password && (length > 128 ? " · Too long" : !validLength ? " · Too short"
                  : new Set(password).size < 6 ? " · Weak, try a less predictable phrase" : length < 20 ? " · Fair, add another word" : " · Good length")}
              </p>
              <PasswordField id="confirm-password" label="Confirm new password" value={confirmation} onChange={setConfirmation} disabled={disabled} />
              {confirmation && <p className={`password-hint${matches ? " met" : ""}`} role="status">{matches ? "✓ Passwords match" : "Passwords do not match yet."}</p>}
            </>
          )}
          {(unavailable || error) && <p className="form-error" role="alert">{unavailable ? "Sign-in is temporarily unavailable." : error}</p>}
          <button className="button primary" type="submit" disabled={disabled || (verifying && (!seconds || code.length !== 6)) || (step === "reset" && (!validLength || !matches))}>
            {pending ? "Please wait…" : actionLabel} <ArrowRight size={17} aria-hidden="true" />
          </button>
          {verifying && (
            <div className="verification-actions">
              <button className="verification-resend" type="button" disabled={disabled || (!recovery && !seconds) || cooldown > 0}
                onClick={() => submit(recovery ? { action: "request", email } : { action: "resend", challenge: verification?.challenge })}>
                {cooldown ? `Resend in ${cooldown}s` : "Resend code"}
              </button>
              {back}
            </div>
          )}
          {(step === "request" || step === "reset") && back}
        </form>
      )}
      {missingAccount && (
        <Modal title="No active account found" className="user-dialog" close={() => setMissingAccount(false)}>
          <div className="modal-body">
            <p>No active account exists for this email address. Check the spelling or contact your administrator for access.</p>
          </div>
          <div className="modal-footer">
            <button className="button primary" type="button" onClick={() => {
              setMissingAccount(false);
              requestAnimationFrame(() => document.getElementById("login-email")?.focus());
            }}>Try another email</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
