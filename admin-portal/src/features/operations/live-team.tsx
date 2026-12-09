"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { UserRoundPlus } from "lucide-react";
import { PageHeading } from "@/components/ui";
import type { AdminUser } from "@/domain/live";

export function LiveTeam({ users }: { users?: AdminUser[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [createdEmail, setCreatedEmail] = useState("");

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !users) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    setCreatedEmail("");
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
        setError(error ?? "Could not add the user. Try again.");
        return;
      }
      element.reset();
      setCreatedEmail(user.email);
      router.refresh();
    } catch {
      setError("Could not add the user. Try again.");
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
                <thead><tr><th scope="col">Email address</th><th scope="col">Role</th></tr></thead>
                <tbody>{users.map((user) => (
                  <tr key={user.email}><td>{user.email}</td><td>{user.role === "admin" ? "Administrator" : "Staff"}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
          <section className="panel" aria-labelledby="team-add-user">
            <div className="panel-heading"><div>
              <h2 id="team-add-user">Add user</h2>
              <p>Staff can use the live registers and verify records.</p>
            </div></div>
            <form className="account-form team-form" method="post" onSubmit={addUser}>
              <label htmlFor="staff-email">Email address</label>
              <input id="staff-email" name="email" type="email" autoComplete="off" maxLength={254} disabled={pending} required />
              <label htmlFor="staff-password">Initial password</label>
              <input id="staff-password" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={256}
                aria-describedby="staff-password-hint" disabled={pending} required />
              <p id="staff-password-hint" className="muted">Use 15 to 128 characters and share the password privately.</p>
              {error && <p className="form-error" role="alert">{error}</p>}
              {createdEmail && <p className="feedback-success" role="status">Account created for {createdEmail}.</p>}
              <button className="button primary" type="submit" disabled={pending}>
                <UserRoundPlus size={17} aria-hidden="true" /> {pending ? "Adding…" : "Add user"}
              </button>
            </form>
          </section>
        </div>
      ) : <div className="panel empty-state" role="alert"><p>Accounts are temporarily unavailable. Refresh to try again.</p></div>}
    </>
  );
}
