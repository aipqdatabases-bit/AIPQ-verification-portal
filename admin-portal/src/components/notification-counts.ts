"use client";

import { useEffect, useSyncExternalStore } from "react";

type Counts = Record<string, number>;
const changeEvent = "aipq-notifications-read";
const fallback = new Map<string, string>();

function subscribe(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  return () => window.removeEventListener(changeEvent, listener);
}

export function useNotificationCounts(account: string, counts: Counts) {
  const key = `aipq-read-notifications:${account}`;
  const snapshot = useSyncExternalStore(subscribe, () => {
    const cached = fallback.get(key);
    if (cached !== undefined) return cached;
    try {
      return sessionStorage.getItem(key) ?? "{}";
    } catch {
      return "{}";
    }
  }, () => "{}");

  function save(next: Counts) {
    const value = JSON.stringify(next);
    try {
      sessionStorage.setItem(key, value);
      fallback.delete(key);
    } catch {
      fallback.set(key, value);
    }
    window.dispatchEvent(new Event(changeEvent));
  }

  const seen = JSON.parse(snapshot) as Counts;
  const unread = (category: string) => Math.max(0, (counts[category] ?? 0) - (seen[category] ?? 0));

  useEffect(() => {
    // Resolved alerts free up space in the count for future alerts in the same category.
    const next = { ...seen };
    for (const [category, count] of Object.entries(counts)) {
      if ((next[category] ?? 0) > count) next[category] = count;
    }
    if (JSON.stringify(next) !== snapshot) save(next);
  });

  return {
    unread,
    hasUnread: Object.keys(counts).some((category) => unread(category) > 0),
    markRead: (category: string) => save({ ...seen, [category]: counts[category] ?? 0 }),
  };
}
