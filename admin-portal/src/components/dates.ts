export const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export function formatDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function formatRegisterDate(value: string | null) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    ? formatDate(value)
    : value || "—";
}
