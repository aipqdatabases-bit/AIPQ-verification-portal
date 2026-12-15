"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeft, Check, ChevronDown, Copy, Eye, EyeOff, Info, LockKeyhole, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, UserRound, UserRoundPlus } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Modal } from "@/components/ui";
import { notifyError, notifyResult } from "@/components/admin-feedback";
import { adminMutation } from "@/data/admin-requests";
import { permissionOptions, type AccessRole, type Permission } from "@/domain/access";
import type { AdminUser, StaffAccount } from "@/domain/live";
import { AccessPreview, AccountStatus, lastSignInLabel } from "./user-access-preview";

export type UserDialogState = { mode: "add"; user?: never } | { mode: "view" | "edit" | "role" | "status"; user: StaffAccount };

function generatePassword() {
  // 64 symbols divide the 256 possible byte values evenly.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*?";
  let password: string;
  do {
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    password = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
  } while (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password) || !/[^a-zA-Z0-9]/.test(password));
  return password;
}

function InitialPassword({ pending, createdPassword }: { pending: boolean; createdPassword?: string }) {
  const [password, setPassword] = useState(createdPassword ?? "");
  const [visible, setVisible] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [sendLogin, setSendLogin] = useState(false);
  const VisibilityIcon = visible ? EyeOff : Eye;

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(password);
      notifyResult("Password copied.");
    } catch {
      notifyResult("Could not copy. Show the password and copy it manually.", false);
    }
  }

  return (
    <>
      <div className="initial-password">
        <div className="initial-password-heading">
          <label htmlFor="user-password"><span>Initial password{!createdPassword && <em aria-hidden="true"> *</em>}</span></label>
          {!createdPassword && <button type="button" disabled={pending} onClick={() => {
            setPassword(generatePassword());
            setGenerated(true);
            setVisible(false);
            notifyResult("Password generated.");
          }}>
            <RefreshCw size={13} aria-hidden="true" /> Generate password
          </button>}
        </div>
        <div className="initial-password-input">
          <input id="user-password" name="password" type={visible ? "text" : "password"} autoComplete="new-password"
            minLength={15} maxLength={256} required={!createdPassword} readOnly={!!createdPassword} disabled={pending} aria-describedby="user-password-hint"
            placeholder="Create an initial password" value={password} onChange={event => {
              setPassword(event.target.value);
              setGenerated(false);
              setSendLogin(false);
            }} />
          <div>
            <button className="icon-button" type="button" disabled={pending || !password} onClick={() => setVisible(!visible)}
              aria-label={visible ? "Hide password" : "Show password"} title={visible ? "Hide password" : "Show password"}>
              <VisibilityIcon aria-hidden="true" />
            </button>
            <button className="icon-button" type="button" disabled={pending || !password} onClick={copyPassword}
              aria-label="Copy password" title="Copy password"><Copy aria-hidden="true" /></button>
          </div>
        </div>
      </div>
      <p id="user-password-hint" className="user-field-hint">{createdPassword ? "This password won’t be shown again after you close this dialog." : "Use 15 to 128 characters."}</p>
      {!createdPassword && <label className="email-login-option">
        <input type="checkbox" name="sendLogin" checked={sendLogin} disabled={!generated || pending}
          onChange={event => setSendLogin(event.target.checked)} />
        <span>Email sign-in details and generated password
          <small>{generated ? "Check the email address carefully. The password will be visible in the email."
            : "Select Generate password to enable this option."}</small>
        </span>
      </label>}
    </>
  );
}

export function UserDialog({ state, roles, close, saved }: { state: UserDialogState; roles: AccessRole[]; close: () => void; saved: () => void }) {
  const { mode, user } = state;
  const [roleId, setRoleId] = useState(user?.role ?? "staff");
  const [pending, setPending] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState<{ email: string; password: string }>();
  const [error, setError] = useState("");
  const role = roles.find((item) => item.id === roleId);
  const adding = mode === "add";
  const editing = mode === "edit";
  const viewing = mode === "view";
  const status = mode === "status";
  const title = adding ? "Add a user" : editing ? "Edit user" : viewing ? "User details" : status ? `${user.active ? "Deactivate" : "Reactivate"} user` : "Assign role";
  const action = adding ? "Add user" : mode === "role" ? "Save role" : status ? `${user.active ? "Deactivate" : "Reactivate"} user` : "Save changes";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || unconfirmed) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      if (adding) {
        const sendLogin = form.has("sendLogin");
        const email = String(form.get("email"));
        const password = String(form.get("password"));
        const result = await adminMutation<{ delivery?: string }>("users", {
          email, password, role: roleId, sendLogin,
        });
        if (sendLogin && result.delivery !== "accepted") {
          setUnconfirmed({ email, password });
          return;
        }
        notifyResult(sendLogin ? "User created. Sign-in details sent." : "User account created.");
      } else if (user) {
        const changes = mode === "role" ? { role: roleId } : status ? { active: !user.active }
          : { newEmail: form.get("email"), ...(form.get("password") ? { password: form.get("password") } : {}) };
        await adminMutation("users", { email: user.email, expected: { role: user.role, active: user.active }, ...changes }, "PATCH");
      }
      if (!adding) notifyResult(mode === "role" ? "User role updated." : status ? `User ${user.active ? "deactivated" : "reactivated"}.` : "User details updated.");
      saved();
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The change could not be saved. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (unconfirmed) return (
    <Modal title="User account created" subtitle={unconfirmed.email} className="user-dialog" close={saved}>
      <div className="user-dialog-body" role="alert">
        <p>We couldn’t confirm that the sign-in email was sent. The account is active.</p>
        <p>Copy the password now so you can share it privately if needed.</p>
        <div className="form-grid user-form-fields">
          <InitialPassword pending={false} createdPassword={unconfirmed.password} />
        </div>
      </div>
      <div className="modal-footer"><button type="button" className="button primary" onClick={saved}>Done</button></div>
    </Modal>
  );

  return <Modal title={title} subtitle={adding ? "Create an account and assign system access." : user.email}
    icon={<span className="user-dialog-icon">{adding ? <UserRoundPlus size={20} /> : mode === "role" ? <ShieldCheck size={20} /> : status ? <LockKeyhole size={20} /> : <UserRound size={20} />}</span>}
    className="user-dialog" close={() => { if (!pending) close(); }}>
    <form className="user-dialog-form" onSubmit={submit} aria-busy={pending}>
      <div className="user-dialog-body">
        {viewing && <dl className="user-detail-grid"><div><dt>Email address</dt><dd>{user.email}</dd></div><div><dt>Assigned role</dt><dd>{role?.name ?? user.role}</dd></div><div><dt>Status</dt><dd><AccountStatus active={user.active} /></dd></div><div><dt>Last sign-in (UTC)</dt><dd>{lastSignInLabel(user.lastSignIn)}</dd></div></dl>}
        {(adding || editing) && <div className="form-grid user-form-fields">
          <label htmlFor="user-email"><span>Email address <em aria-hidden="true">*</em></span><input id="user-email" name="email" type="email" autoComplete="off" placeholder="name@organisation.com" defaultValue={user?.email} maxLength={254} required disabled={pending} aria-describedby="user-email-hint" /></label>
          <p id="user-email-hint" className="user-field-hint">Used as the account identifier when signing in.</p>
          {adding ? <InitialPassword pending={pending} /> : (
            <label htmlFor="user-password"><span>New password (optional)</span><input id="user-password" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={256} disabled={pending} aria-describedby="user-password-hint" placeholder="Leave blank to keep the current password" /></label>
          )}
          {editing && <p id="user-password-hint" className="user-field-hint">Use 15 to 128 characters. Share the password privately.</p>}
        </div>}
        {(adding || mode === "role") && <SearchableSelect
          label="Assign role" name="role" placeholder="Search roles..." required disabled={pending}
          value={roleId} onChange={setRoleId}
          options={roles.map(item => ({ value: item.id, label: item.builtin ? item.name : item.name + " · Custom" }))}
        />}
        {status ? <>
          <div className="user-status-change"><AccountStatus active={user.active} /><span aria-hidden="true">→</span><AccountStatus active={!user.active} /></div>
          <p>{user.active ? "This user will lose access to the administration console. Their active sessions will end immediately." : "This user will be able to sign in again with their existing password and assigned role."}</p>
          <p className="muted">{user.active ? "You can reactivate this account at any time." : `Assigned role: ${role?.name ?? user.role}.`}</p>
        </> : !editing && <AccessPreview role={role} />}
        {!viewing && !status && <div className="user-dialog-notice"><Info size={15} /><p>{adding ? "New accounts are active immediately. If you skip email, copy the password before adding the user and share it privately." : "Changes end this user’s active sessions. They will need to sign in again."}</p></div>}
        {(mode === "role" || adding) && role?.permissions.includes("users.manage") && <div className="user-dialog-notice"><ShieldCheck size={15} /><p>This role can manage all users and roles, including granting full access.</p></div>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <div className="modal-footer">
        <button className="button secondary" type="button" onClick={close} disabled={pending}>{viewing ? "Close" : "Cancel"}</button>
        {!viewing && <button className={`button ${status && user.active ? "user-danger" : "primary"}`} type="submit" disabled={pending || (mode === "role" && roleId === user.role)}>{!pending && (adding ? <Plus size={16} /> : <Check size={16} />)}{pending ? "Saving…" : action}</button>}
      </div>
    </form>
  </Modal>;
}

export function RoleManager({ roles, users, currentUser, close, saved }: { roles: AccessRole[]; users: StaffAccount[]; currentUser: AdminUser; close: () => void; saved: (deletedRole?: string) => void }) {
  const [selected, setSelected] = useState<AccessRole | "new">();
  const [deleting, setDeleting] = useState<AccessRole>();
  const [replacementRole, setReplacementRole] = useState("");
  const [inspecting, setInspecting] = useState<string>();
  const [updates, setUpdates] = useState<AccessRole[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState<Permission[]>([]);
  const editing = selected && selected !== "new" ? selected : undefined;
  // Show saved responses immediately while the server refresh completes.
  const displayed = [...roles.filter((role) => !updates.some((updated) => updated.id === role.id)), ...updates];
  const viewed = displayed.find((role) => role.id === inspecting);
  const affectedUsers = deleting ? users.filter((user) => user.role === deleting.id) : [];
  const isAdmin = currentUser.role === "admin";
  const importAvailable = ["certificates.manage", "centres.manage", "memberships.manage"].some((id) => checked.includes(id as Permission));

  function openEditor(role: AccessRole | "new") {
    setSelected(role);
    setChecked(role === "new" ? [] : role.permissions);
    setError("");
    setInspecting(undefined);
  }

  function toggle(permission: Permission) {
    let next = checked.includes(permission) ? checked.filter((value) => value !== permission) : [...checked, permission];
    if (!["certificates.manage", "centres.manage", "memberships.manage"].some((id) => next.includes(id as Permission))) next = next.filter((value) => value !== "import.run");
    setChecked(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const { role } = await adminMutation<{ role: AccessRole }>("roles", {
        ...(editing ? { id: editing.id, expected: { name: editing.name, description: editing.description, permissions: editing.permissions } } : {}),
        name: form.get("name"), description: form.get("description"), permissions: checked,
      }, editing ? "PATCH" : "POST");
      setUpdates((previous) => [...previous.filter((item) => item.id !== role.id), role]);
      setSelected(undefined);
      setInspecting(role.id);
      notifyResult(editing ? "Role updated. Assigned users will need to sign in again." : "Custom role created.");
      saved();
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The role could not be saved.");
    } finally {
      setPending(false);
    }
  }

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deleting || pending || (affectedUsers.length > 0 && !replacementRole)) return;
    setPending(true);
    setError("");
    try {
      await adminMutation("roles", { id: deleting.id, replacementRole }, "DELETE");
      notifyResult("Role deleted.");
      saved(deleting.id);
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The role could not be deleted.");
      saved();
    } finally {
      setPending(false);
    }
  }

  return <Modal title={deleting ? "Delete role" : selected ? editing ? "Edit custom role" : "Create a role" : "Roles & permissions"}
    subtitle={deleting ? deleting.name : selected ? "Choose the additional access this role provides." : "Review roles and their permissions."}
    className="user-dialog user-role-dialog" icon={<span className="user-dialog-icon"><ShieldCheck size={20} /></span>} close={() => { if (!pending) close(); }}>
    {deleting ? <form className="user-dialog-form" onSubmit={remove} aria-busy={pending}>
      <div className="user-dialog-body">
        {affectedUsers.length > 0 ? <>
          <p>Choose a replacement role for all {affectedUsers.length} assigned {affectedUsers.length === 1 ? "user" : "users"} before deleting this role. Their active sessions will end.</p>
          <SearchableSelect label="Replacement role" name="replacementRole" value={replacementRole} onChange={setReplacementRole}
            options={displayed.filter((role) => role.id !== deleting.id).map((role) => ({ value: role.id, label: role.name }))}
            required disabled={pending} />
        </> : <p>Permanently delete this role? No users are currently assigned to it.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <div className="modal-footer">
        <button className="button secondary" type="button" disabled={pending} onClick={() => setDeleting(undefined)}>Cancel</button>
        <button className="button user-danger" type="submit" disabled={pending || (affectedUsers.length > 0 && !replacementRole)}>
          <Trash2 size={16} />{pending ? "Deleting…" : "Delete role"}
        </button>
      </div>
    </form> : selected ? <form className="user-dialog-form" onSubmit={submit}>
      <div className="user-dialog-body" aria-busy={pending}>
        <div className="form-grid user-form-fields">
          <label htmlFor="role-name"><span>Role name <em aria-hidden="true">*</em></span><input id="role-name" name="name" defaultValue={editing?.name} maxLength={60} placeholder="e.g. Certificate manager" required disabled={pending} /></label>
          <label htmlFor="role-description">Description (optional)<textarea id="role-description" name="description" defaultValue={editing?.description} maxLength={240} rows={2} placeholder="Describe what this role is responsible for" disabled={pending} /></label>
        </div>
        <div className="user-baseline"><ShieldCheck size={17} /><div><strong>Included in every role</strong><p>View the overview, certificates, learning centres, memberships and programs.</p></div></div>
        <fieldset className="user-permissions" disabled={pending}><legend>Additional permissions</legend>
          {permissionOptions.map(({ id, label, detail }) => <label key={id} className={id === "import.run" && !importAvailable ? "permission-disabled" : ""}>
            <input type="checkbox" checked={checked.includes(id)} onChange={() => toggle(id)} disabled={id === "import.run" && !importAvailable} />
            <span><strong>{label}</strong><small>{detail}{id === "import.run" && !importAvailable ? " Select a register above first." : ""}</small></span>
          </label>)}
        </fieldset>
        {checked.includes("users.manage") && <div className="user-dialog-notice"><Info size={15} /><p>User management allows granting full access to any account.</p></div>}
        {editing && <p className="user-field-hint">Saving changes applies to all {users.filter((user) => user.role === editing.id).length} assigned users and ends their active sessions.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <div className="modal-footer"><button type="button" className="button secondary" disabled={pending} onClick={() => setSelected(undefined)}><ArrowLeft size={15} /> View roles</button><button className="button primary" disabled={pending}><Check size={16} />{pending ? "Saving…" : editing ? "Save role" : "Create role"}</button></div>
    </form> : <>
      <div className="user-dialog-body">
        <div className="user-role-list">{displayed.map((role) => <div className={`user-role-card${inspecting === role.id ? " is-selected" : ""}`} key={role.id}>
          <button className="user-role-summary" type="button" aria-expanded={inspecting === role.id} onClick={() => setInspecting(inspecting === role.id ? undefined : role.id)}><span className="user-dialog-icon"><ShieldCheck size={18} /></span><span><strong>{role.name}<small>{role.builtin ? "Predefined" : "Custom"}</small></strong><span>{users.filter((user) => user.role === role.id).length} assigned users · {role.permissions.length ? `${role.permissions.length} additional permissions` : "Read-only access"}</span></span><ChevronDown size={15} aria-hidden="true" /></button>
          {!role.builtin && <button className="icon-button" type="button" aria-label={`Edit ${role.name} role`} title={currentUser.role === role.id ? "You cannot edit your own assigned role." : "Edit custom role"} disabled={currentUser.role === role.id} onClick={() => openEditor(role)}><Pencil /></button>}
          {isAdmin && !role.builtin && <button className="icon-button" type="button" aria-label={`Delete ${role.name} role`} title="Delete custom role" onClick={() => {
            setError("");
            setReplacementRole("");
            setDeleting(role);
          }}><Trash2 /></button>}
        </div>)}</div>
        {viewed && <AccessPreview role={viewed} />}
        <p className="user-field-hint"><LockKeyhole size={13} /> Administrator and Staff are protected roles.</p>
      </div>
      <div className="modal-footer"><button className="button secondary" type="button" onClick={close}>Done</button>{isAdmin && <button className="button primary" type="button" onClick={() => openEditor("new")}><Plus size={16} /> Create role</button>}</div>
    </>}
  </Modal>;
}
