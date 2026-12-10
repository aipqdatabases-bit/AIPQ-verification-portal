"use client";

import { useEffect, useRef } from "react";
import { notifyResult } from "./admin-feedback";

export function OperationNotice({ message, successful }: { message: string; successful: boolean }) {
  const previous = useRef("");
  useEffect(() => {
    const key = `${successful}:${message}`;
    if (previous.current === key) return;
    previous.current = key;
    notifyResult(message, successful);
  }, [message, successful]);
  return null;
}
