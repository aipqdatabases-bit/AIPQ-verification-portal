"use client";

import { useEffect } from "react";
import toast, { Toaster } from "react-hot-toast";
import { redirectNotice } from "./admin-feedback";

export function AdminToaster() {
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(redirectNotice);
      if (saved) {
        sessionStorage.removeItem(redirectNotice);
        const { message, successful } = JSON.parse(saved) as { message: string; successful: boolean };
        if (successful) toast.success(message);
        else toast.error(message);
      }
    } catch {
      // The portal can still operate without session storage.
    }
  }, []);
  return <Toaster position="top-right" />;
}
