import type { AdminUser } from "./live";

export const permissionOptions = [
  { id: "certificates.manage", label: "Certificates", detail: "Issue, edit, change status, delete and export certificates." },
  { id: "centres.manage", label: "Learning centres", detail: "Add, edit, change status, delete and export centres." },
  { id: "memberships.manage", label: "Memberships", detail: "Manage members, membership levels, status and exports." },
  { id: "programmes.manage", label: "Programmes", detail: "Create, edit and delete programmes and their subjects." },
  { id: "import.run", label: "Bulk import", detail: "Import into registers this role can manage." },
  { id: "dashboard.read", label: "Dashboard reports", detail: "View detailed trends, totals and recent activity." },
  { id: "audit.read", label: "Audit log", detail: "View and export audit history, and check its integrity." },
  { id: "users.manage", label: "Users & roles", detail: "Create and edit users, assign roles and manage permissions." },
] as const;

export type Permission = (typeof permissionOptions)[number]["id"];
export type AccessRole = { id: string; name: string; description: string; permissions: Permission[]; builtin: boolean };

export function hasPermission(user: AdminUser, permission: Permission) {
  return user.role === "admin" || user.permissions?.includes(permission) === true;
}

export function canAccessOperation(user: AdminUser, section: string) {
  return section === "team" ? hasPermission(user, "users.manage")
    : section === "audit" ? hasPermission(user, "audit.read")
    : section === "bulk-import" && hasPermission(user, "import.run");
}
