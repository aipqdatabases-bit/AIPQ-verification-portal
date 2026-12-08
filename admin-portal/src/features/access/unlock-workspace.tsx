"use client";

import { useEffect, useRef, useState } from "react";

export function UnlockWorkspace({ origin }: { origin: string }) {
  const [message, setMessage] = useState("Checking your access link…");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    async function unlock() {
      const key = new URLSearchParams(window.location.hash.slice(1)).get("key");
      if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);

      if (window.location.origin !== origin || !window.isSecureContext) return "Open your access link on the Admin portal’s HTTPS domain.";
      if (!key || !/^[a-f0-9]{64}$/.test(key)) return "Open the full access link provided for the live workspace.";

      try {
        const response = await fetch("/api/admin/session", {
          method: "POST",
          body: key,
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
        });
        if (response.status === 204) {
          window.location.replace("/");
          return "Opening the live workspace…";
        }
        return "This access link could not unlock the workspace. Check that you have the current link.";
      } catch {
        return "The workspace is temporarily unavailable. Try your access link again.";
      }
    }

    void unlock().then(setMessage);
  }, [origin]);

  return <div className="panel empty-state"><h1>Open the live workspace</h1><p role="status">{message}</p></div>;
}
