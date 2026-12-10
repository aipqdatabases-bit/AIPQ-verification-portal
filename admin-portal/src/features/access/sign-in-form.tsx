"use client";

import { useState, type FormEvent } from "react";
import { notifyError, redirectWithNotice } from "@/components/admin-feedback";
import { ArrowRight } from "lucide-react";

export function SignInForm({ unavailable }: { unavailable: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || unavailable) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      if (response.ok) {
        redirectWithNotice("/", "Signed in successfully.");
        return;
      }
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

  return (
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
  );
}
