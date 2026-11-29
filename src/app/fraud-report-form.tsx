"use client";

import Script from "next/script";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { fraudReportAction, fraudReportLimits } from "./fraud-report";
import { Icon } from "./portal-icon";

type Turnstile = {
  render: (element: HTMLElement, options: {
    sitekey: string;
    action: string;
    size: "compact";
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
    "timeout-callback": () => void;
  }) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

function getTurnstile() {
  return (window as Window & { turnstile?: Turnstile }).turnstile;
}

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const unavailable = "The report form is unavailable. You can email the verification team directly.";
const sendFailed = "We couldn’t confirm that your report was sent. Your details are still here. Try again or email the verification team.";

export function FraudReportDialog({ fallbackEmail }: { fallbackEmail: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialogId = useId();
  const titleId = useId();
  const [hasOpened, setHasOpened] = useState(false);

  return (
    <>
      <button
        ref={trigger}
        className="btn btn--gold report-trigger"
        type="button"
        aria-haspopup="dialog"
        aria-controls={dialogId}
        onClick={() => {
          dialog.current?.showModal();
          setHasOpened(true);
        }}
      >
        <Icon name="mail" /> Report fraud
      </button>
      <dialog
        ref={dialog}
        id={dialogId}
        className="report-dialog"
        aria-labelledby={titleId}
        onClose={() => trigger.current?.focus({ preventScroll: true })}
      >
        <div className="report-dialog__header">
          <h2 id={titleId}>Report fraud</h2>
          <button
            className="report-dialog__close"
            type="button"
            aria-label="Close fraud report"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" size={22} />
          </button>
        </div>
        <div className="report-dialog__body">
          {hasOpened && <FraudReportForm fallbackEmail={fallbackEmail} />}
        </div>
      </dialog>
    </>
  );
}

function FraudReportForm({ fallbackEmail }: { fallbackEmail: string }) {
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const submitting = useRef(false);
  const statusId = useId();
  const [scriptReady, setScriptReady] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [widgetError, setWidgetError] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const turnstile = getTurnstile();
    if (!siteKey || !scriptReady || !widget.current || !turnstile) return;

    const id = turnstile.render(widget.current, {
      sitekey: siteKey,
      action: fraudReportAction,
      size: "compact",
      callback: (value) => {
        setToken(value);
        setWidgetError(false);
      },
      "expired-callback": () => setToken(""),
      "error-callback": () => {
        setToken("");
        setWidgetError(true);
      },
      "timeout-callback": () => {
        setToken("");
        setWidgetError(true);
      },
    });
    widgetId.current = id;
    return () => {
      widgetId.current = null;
      turnstile.remove(id);
    };
  }, [scriptReady]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || submitting.current) return;

    const form = event.currentTarget;
    const fields = new FormData(form);
    const description = String(fields.get("description") ?? "").trim();
    if (!description) {
      setMessage("Describe what happened before sending your report.");
      form.querySelector("textarea")?.focus();
      return;
    }

    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/fraud-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description,
          reference: fields.get("reference"),
          replyEmail: fields.get("replyEmail"),
          turnstileToken: token,
        }),
      });
      if (response.status === 204) {
        form.reset();
        setMessage("Your report was sent to the AIPQ verification team.");
      } else if (response.status === 400 || response.status === 413) {
        setMessage("Check your description, reference and reply email, then try again.");
      } else if (response.status === 422) {
        setMessage("The security check expired or could not be verified. Complete it again and retry.");
      } else {
        setMessage(sendFailed);
      }
    } catch {
      setMessage(sendFailed);
    } finally {
      submitting.current = false;
      setBusy(false);
      setToken("");
      if (widgetId.current !== null) getTurnstile()?.reset(widgetId.current);
    }
  }

  return (
    <form className="report-form" method="post" onSubmit={submit} aria-describedby={statusId}>
      {siteKey && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onReady={() => setScriptReady(true)}
          onError={() => setWidgetError(true)}
        />
      )}
      <label>
        What happened?
        <textarea name="description" rows={4} required maxLength={fraudReportLimits.description} readOnly={busy} />
      </label>
      <label>
        Certificate or centre reference (optional)
        <input name="reference" maxLength={fraudReportLimits.reference} readOnly={busy} />
      </label>
      <label>
        Email for follow-up (optional)
        <input name="replyEmail" type="email" autoComplete="email" maxLength={fraudReportLimits.replyEmail} readOnly={busy} />
      </label>
      {siteKey && <div ref={widget} />}
      <button className="btn btn--gold" type="submit" disabled={!token || busy}>
        <Icon name="mail" /> {busy ? "Sending…" : "Send report"}
      </button>
      <p id={statusId} role="status">
        {message || (!siteKey ? unavailable : widgetError ? "The security check is unavailable. You can email the verification team directly." : "")}
      </p>
      <p>
        You can also email <a href={`mailto:${fallbackEmail}?subject=AIPQ%20fraud%20report`}>{fallbackEmail}</a>.
      </p>
    </form>
  );
}
