"use client";

import { useEffect, useState, type FormEvent } from "react";
import { notifyError, redirectWithNotice } from "@/components/admin-feedback";
import { ArrowRight } from "lucide-react";

type Verification = { challenge: string; maskedEmail: string; expiresAt: string };

export function SignInForm({ unavailable }: { unavailable: boolean }) {
  const [verification, setVerification] = useState<Verification>();
  const [seconds, setSeconds] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState("");
  useEffect(() => {
    if (!verification) return;
    const timer = window.setInterval(() => {
      setSeconds(Math.max(0, Math.ceil((Date.parse(verification.expiresAt) - Date.now()) / 1000)));
      setCooldown(value => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [verification]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(body: object) {
    if (pending || unavailable) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status === 204) {
        redirectWithNotice("/", "Signed in successfully.");
        return;
      }
      if (response.status === 202) {
        const next: Verification = await response.json();
        setVerification(next);
        setSeconds(Math.max(0, Math.ceil((Date.parse(next.expiresAt) - Date.now()) / 1000)));
        setCooldown(60);
        setCode("");
        setPending(false);
        return;
      }
      if (response.status === 410) setVerification(undefined);
      if (response.status === 429) setCooldown(Number(response.headers.get("Retry-After") ?? 60));
      const { error } = await response.json() as { error?: string };
      if (error) {
        notifyError(setError, error);
        setPending(false);
        return;
      }
    } catch {
      // Show the same service message for network and unexpected response errors.
    }
    notifyError(setError, "Sign-in is temporarily unavailable. Try again.");
    setPending(false);
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit({ email: form.get("email"), password: form.get("password") });
  }

  if (verification) return (
    <>
      <h2 id="sign-in-heading">Verify your email</h2>
      <p className="login-description" role="status" key={verification.challenge}>
        We sent a six-digit code to <strong>{verification.maskedEmail}</strong>. Check your spam folder if it hasn’t arrived.
      </p>
      <form className="account-form login-form" method="post" onSubmit={event => {
        event.preventDefault();
        if (seconds && code.length === 6) void submit({ action: "verify", challenge: verification.challenge, code });
      }}>
        <label htmlFor="login-code">Verification code</label>
        <input className="verification-code" id="login-code" inputMode="numeric" autoComplete="one-time-code"
          autoFocus required pattern="[0-9]{6}" value={code} disabled={pending || !seconds}
          onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} aria-describedby="code-time" />
        <p className="verification-time" id="code-time">
          {seconds ? `Code expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Code expired. Sign in again to request a new one."}
        </p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary" type="submit" disabled={pending || !seconds || code.length !== 6}>
          {pending ? "Please wait…" : "Verify and continue"} <ArrowRight size={17} aria-hidden="true" />
        </button>
        <div className="verification-actions">
          <button type="button" disabled={pending || !seconds || cooldown > 0}
            onClick={() => submit({ action: "resend", challenge: verification.challenge })}>
            {cooldown ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
          <button type="button" disabled={pending} onClick={() => { setVerification(undefined); setError(""); }}>Back to sign in</button>
        </div>
      </form>
    </>
  );

  return (
    <>
    <h2 id="sign-in-heading">Sign in to continue</h2>
    <p className="login-description">Enter your staff account email and password.</p>
    <form className="account-form login-form" method="post" onSubmit={signIn}>
      <label htmlFor="login-email">Email address</label>
      <input id="login-email" name="email" type="email" autoComplete="username" maxLength={254} disabled={pending || unavailable} required />
      <label htmlFor="login-password">Password</label>
      <input id="login-password" name="password" type="password" autoComplete="current-password" maxLength={256} disabled={pending || unavailable} required />
      {(unavailable || error) && (
        <p className="form-error" role="alert">{unavailable ? "Sign-in is temporarily unavailable." : error}</p>
      )}
      <button className="button primary" type="submit" disabled={pending || unavailable}>
        {pending ? "Signing in…" : "Sign in"} <ArrowRight size={17} aria-hidden="true" />
      </button>
    </form>
    </>
  );
}
