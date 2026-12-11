"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, ChevronDown, Download, Eye, LockKeyhole, Pencil, Plus, Search, ShieldCheck, UserRoundCheck, Users } from "lucide-react";
import { PageHeading } from "@/components/ui";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { PaginatedTable } from "@/components/paginated-table";
import type { AccessRole } from "@/domain/access";
import type { AdminUser, StaffAccount } from "@/domain/live";
import { downloadCsv } from "./csv";
import { RoleManager, UserDialog, type UserDialogState } from "./user-management-dialogs";
import { AccountStatus, lastSignInLabel } from "./user-access-preview";

const emptyFilters = { query: "", role: "", status: "" };

export function LiveTeam({ users, roles, currentUser }: { users?: StaffAccount[]; roles?: AccessRole[]; currentUser: AdminUser }) {
  const router = useRouter();
  const [filters, setFilters] = useState(emptyFilters);
  const [dialog, setDialog] = useState<UserDialogState>();
  const [managingRoles, setManagingRoles] = useState(false);
  const available = Boolean(users && roles);
  const accounts = users ?? [];
  const definitions = roles ?? [];
  const roleName = (id: string) => definitions.find((role) => role.id === id)?.name ?? id;
  const filtered = accounts.filter((user) => user.email.toLowerCase().includes(filters.query.trim().toLowerCase())
    && (!filters.role || filters.role === user.role)
    && (!filters.status || (filters.status === "active") === user.active));
  const hasFilters = Object.values(filters).some(Boolean);
  const stats = [
    { label: "Total users", value: accounts.length, caption: "Registered accounts", icon: Users },
    { label: "Active users", value: accounts.filter((user) => user.active).length, caption: "Access enabled", icon: Check },
    { label: "Inactive users", value: accounts.filter((user) => !user.active).length, caption: "Access disabled", icon: LockKeyhole },
    { label: "Available roles", value: definitions.length, caption: "Predefined & custom", icon: ShieldCheck },
  ];

  function exportUsers() {
    downloadCsv("aipq-users.csv", [
      ["Email address", "Assigned role", "Status", "Last sign-in (UTC)"],
      ...filtered.map((user) => [user.email, roleName(user.role), user.active ? "Active" : "Inactive", user.lastSignIn ?? ""]),
    ]);
  }

  return <>
    <PageHeading title="User management" description="Manage system users, assigned roles and access permissions." actions={<>
      <button className="button primary" disabled={!available} onClick={() => setDialog({ mode: "add" })}><Plus size={17} /> Add user</button>
      <button className="button secondary" disabled={!available} onClick={() => setManagingRoles(true)}><ShieldCheck size={17} /> Manage roles</button>
      <button className="button secondary" disabled={!available || !filtered.length} onClick={exportUsers}><Download size={16} /> Export CSV</button>
    </>} />
    <div className="user-stats" aria-label="User overview">
      {stats.map(({ label, value, caption, icon: Icon }) => <section className="panel user-stat" key={label} aria-label={label}>
        <div><p>{label}</p><strong>{available ? String(value).padStart(2, "0") : "—"}</strong><small>{caption}</small></div>
        <span className="user-stat-icon"><Icon size={19} strokeWidth={1.5} aria-hidden="true" /></span>
      </section>)}
    </div>
    <section className="panel user-register" aria-labelledby="all-users-title">
      <div className="panel-heading">
        <div><h2 id="all-users-title">All users <span className="user-count">{accounts.length}</span></h2><p>Manage registered accounts and system access.</p></div>
      </div>
      <div className="certificate-toolbar">
        <div className="certificate-filter-row">
          <label className="search-box"><Search size={16} aria-hidden="true" />
            <input aria-label="Search users by email" placeholder="Search by email address" value={filters.query}
              maxLength={254} onChange={event => setFilters({ ...filters, query: event.target.value })} />
          </label>
          <div className="certificate-status" role="group" aria-label="Filter users by status">
            {[["", "All"], ["active", "Active"], ["inactive", "Inactive"]].map(([value, label]) =>
              <button key={value} type="button" aria-pressed={filters.status === value}
                onClick={() => setFilters({ ...filters, status: value })}>{label}</button>)}
          </div>
        </div>
        <div className="certificate-filter-row">
          <SearchableSelect label="Filter by role" name="role" placeholder="All roles" value={filters.role}
            options={[{ value: "", label: "All roles" }, ...definitions.map(role => ({ value: role.id, label: role.name }))]}
            onChange={role => setFilters({ ...filters, role })} />
          {hasFilters && <button className="user-clear" type="button" onClick={() => setFilters(emptyFilters)}>Clear filters</button>}
        </div>
      </div>
      {!available ? <div className="empty-state" role="alert"><h2>Accounts are temporarily unavailable</h2><p>Refresh to load users and roles again.</p><button className="button secondary" onClick={() => router.refresh()}>Try again</button></div>
        : filtered.length ? <PaginatedTable key={JSON.stringify(filters)} header={<thead><tr>
          <th scope="col">User</th><th scope="col">Assigned role</th><th scope="col">Status</th><th scope="col">Last sign-in (UTC)</th><th scope="col">Actions</th>
        </tr></thead>} rows={filtered.map((user, index) => {
          const own = user.email === currentUser.email;
          const protectedAccount = own || user.protected;
          const lockReason = own ? "Your account is protected from changes here." : "The primary administrator is protected.";
          const initials = user.email.split("@")[0].split(/[._-]/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
          return <tr key={user.email}>
            <td><div className="user-identity"><span className={`avatar user-avatar user-avatar-${index % 4}`} aria-hidden="true">{initials}</span>
              <div><strong>{user.email}</strong><small>{own ? "Your account" : user.protected ? "Primary administrator" : "System account"}</small></div>
            </div></td>
            <td><button className="user-role-trigger" onClick={() => setDialog({ mode: "role", user })} aria-label={`Assign role for ${user.email}`} aria-haspopup="dialog" disabled={protectedAccount} title={protectedAccount ? lockReason : "Assign a role and review access"}>
              <ShieldCheck size={14} aria-hidden="true" /><span>{roleName(user.role)}</span>{protectedAccount ? <LockKeyhole size={12} /> : <ChevronDown size={13} />}
            </button></td>
            <td><AccountStatus active={user.active} /></td>
            <td className="user-last-sign-in">{lastSignInLabel(user.lastSignIn)}</td>
            <td><div className="user-row-actions">
              <button className="icon-button" aria-label={`View ${user.email}`} title="View user" onClick={() => setDialog({ mode: "view", user })}><Eye /></button>
              <button className="icon-button" aria-label={`Edit ${user.email}`} title={protectedAccount ? lockReason : "Edit user"} disabled={protectedAccount} onClick={() => setDialog({ mode: "edit", user })}><Pencil /></button>
              <button className="icon-button" aria-label={`${user.active ? "Deactivate" : "Reactivate"} ${user.email}`} title={protectedAccount ? lockReason : user.active ? "Deactivate user" : "Reactivate user"} disabled={protectedAccount} onClick={() => setDialog({ mode: "status", user })}>{user.active ? <LockKeyhole /> : <UserRoundCheck />}</button>
            </div></td>
          </tr>;
        })} /> : <div className="empty-state"><Search size={26} aria-hidden="true" /><h2>No users found</h2><p>Try a different email address or clear your filters.</p></div>}
      {available && <div className="user-register-footer"><span role="status">{filtered.length} {filtered.length === 1 ? "user" : "users"}{hasFilters ? ` matching filters · ${accounts.length} total` : " in this workspace"}</span><span><ShieldCheck size={14} /> Access is controlled by assigned roles</span></div>}
    </section>
    <p className="user-page-note"><LockKeyhole size={14} /> Your own account and the primary administrator are protected from changes here.</p>
    {dialog && <UserDialog state={dialog} roles={definitions} close={() => setDialog(undefined)} saved={() => { setDialog(undefined); router.refresh(); }} />}
    {managingRoles && <RoleManager roles={definitions} users={accounts} currentUser={currentUser} close={() => setManagingRoles(false)} saved={(deletedRole) => {
      if (deletedRole) {
        setManagingRoles(false);
        setFilters((previous) => previous.role === deletedRole ? { ...previous, role: "" } : previous);
      }
      router.refresh();
    }} />}
  </>;
}
