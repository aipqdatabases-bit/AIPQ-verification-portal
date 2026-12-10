"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { notifyError, notifyResult } from "@/components/admin-feedback";
import toast from "react-hot-toast";
import { UserRoundPlus } from "lucide-react";
import { PageHeading } from "@/components/ui";
import type { AdminUser, StaffAccount } from "@/domain/live";
import { adminMutation } from "@/data/admin-requests";

export function LiveTeam({ users }: { users?: StaffAccount[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState<StaffAccount>();
  const [statusError, setStatusError] = useState("");
  const [statusPending, setStatusPending] = useState(false);

  async function changeStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changing || statusPending) return;
    setStatusPending(true);
    setStatusError("");
    try {
      await adminMutation("users", { email: changing.email, active: !changing.active }, "PATCH");
      notifyResult(changing.active ? "Staff account deactivated." : "Staff account reactivated.");
      setChanging(undefined);
      router.refresh();
    } catch (cause) {
      notifyError(setStatusError, cause instanceof Error ? cause.message : "The account status could not be changed.");
    } finally {
      setStatusPending(false);
    }
  }

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !users) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      if (response.status === 401) {
        window.location.replace("/login");
        return;
      }
      const { user, error } = await response.json() as { user?: AdminUser; error?: string };
      if (!response.ok || !user) {
        notifyError(setError, error ?? "Could not add the user. Try again.");
        return;
      }
      element.reset();
      toast.success(`Account created for ${user.email}.`);
      router.refresh();
    } catch {
      notifyError(setError, "Could not add the user. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PageHeading title="Users & roles" description="Manage access to the administration console." />
      {users ? (
        <div className="team-grid">
          <section className="panel" aria-labelledby="team-accounts">
            <div className="panel-heading"><h2 id="team-accounts">Accounts</h2></div>
            <div className="table-scroll">
              <table>
                <thead><tr><th scope="col">Email address</th><th scope="col">Role</th><th scope="col">Last sign-in (UTC)</th>
                  <th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
                <tbody>{users.map((user) => (
                  <tr key={user.email}><td>{user.email}</td><td>{user.role === "admin" ? "Administrator" : "Staff"}</td>
                    <td className="nowrap">{user.lastSignIn?.slice(0, 16).replace("T", " ") ?? "—"}</td>
                    <td>{user.active ? "Active" : "Inactive"}</td>
                    <td>{user.role === "staff" && <button className="button secondary" type="button" disabled={statusPending}
                      onClick={() => { setChanging(user); setStatusError(""); }}>{user.active ? "Deactivate" : "Reactivate"}</button>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {changing && <form className="modal-body admin-editor-form" method="post" onSubmit={changeStatus}>
              <p>{changing.active ? "Deactivate" : "Reactivate"} <strong>{changing.email}</strong>?
                {changing.active && " Any active sessions will end."}
              </p>
              {statusError && <p className="form-error" role="alert">{statusError}</p>}
              <div className="page-actions">
                <button className="button primary" type="submit" disabled={statusPending}>{changing.active ? "Confirm deactivation" : "Confirm reactivation"}</button>
                <button className="button secondary" type="button" disabled={statusPending} onClick={() => setChanging(undefined)}>Cancel</button>
              </div>
            </form>}
          </section>
          <section className="panel" aria-labelledby="team-add-user">
            <div className="panel-heading"><div>
              <h2 id="team-add-user">Add user</h2>
              <p>Staff can browse the live registers and view record details.</p>
            </div></div>
            <form className="account-form team-form" method="post" onSubmit={addUser}>
              <label htmlFor="staff-email">Email address</label>
              <input id="staff-email" name="email" type="email" autoComplete="off" maxLength={254} disabled={pending} required />
              <label htmlFor="staff-password">Initial password</label>
              <input id="staff-password" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={256}
                aria-describedby="staff-password-hint" disabled={pending} required />
              <p id="staff-password-hint" className="muted">Use 15 to 128 characters and share the password privately.</p>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="button primary" type="submit" disabled={pending}>
                <UserRoundPlus size={17} aria-hidden="true" /> {pending ? "Adding…" : "Add user"}
              </button>
            </form>
          </section>
        </div>
      ) : <div className="panel empty-state" role="alert"><p>Accounts are temporarily unavailable. Refresh to try again.</p></div>}
      <section className="panel recent-panel">
        <div className="panel-heading"><h2>Workspace permissions</h2></div>
        <dl className="modal-body admin-private-details">
          <div><dt>Administrator</dt><dd>Manage certificates, programmes, centres, memberships, CSV operations, the audit log, and staff accounts.</dd></div>
          <div><dt>Staff</dt><dd>Browse the live registers and view record details.</dd></div>
        </dl>
      </section>
    </>
  );
}
