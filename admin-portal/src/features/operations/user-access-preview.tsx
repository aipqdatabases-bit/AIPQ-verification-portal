import { Check, ShieldCheck } from "lucide-react";
import type { AccessRole } from "@/domain/access";

export function AccountStatus({ active }: { active: boolean }) {
  return <span className={`status-badge ${active ? "tone-green" : "tone-slate"}`}>{active ? "Active" : "Inactive"}</span>;
}

export function lastSignInLabel(value: string | null) {
  return value ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(value)) : "Never signed in";
}

export function AccessPreview({ role }: { role?: AccessRole }) {
  if (!role) return <p className="muted">Choose a role to preview access.</p>;
  const can = (permission: AccessRole["permissions"][number]) => role.permissions.includes(permission);
  const rows = [
    ["Dashboard", can("dashboard.read") ? "Overview & reports" : "Overview"],
    ["Certificates", can("certificates.manage") ? "View & manage" : "View"],
    ["Learning centres", can("centres.manage") ? "View & manage" : "View"],
    ["Memberships", can("memberships.manage") ? "View & manage" : "View"],
    ["Programmes", can("programmes.manage") ? "View & manage" : "View"],
    ["Bulk import", can("import.run") ? "Managed registers" : "No access"],
    ["Audit log", can("audit.read") ? "View & export" : "No access"],
    ["Users & roles", can("users.manage") ? "Manage" : "No access"],
  ];
  return <section className="user-access-preview" aria-label={`System access for ${role.name}`}>
    <div className="user-access-heading"><strong><ShieldCheck size={14} /> System access preview</strong><p>{role.description || `Permissions assigned to ${role.name}.`}</p></div>
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className={value === "No access" ? "no-access" : ""}>{value !== "No access" && <Check size={12} aria-hidden="true" />}{value}</dd></div>)}</dl>
  </section>;
}
