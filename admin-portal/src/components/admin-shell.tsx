"use client";

import toast from "react-hot-toast";
import { notifyError, notifyResult, redirectWithNotice } from "@/components/admin-feedback";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Bell, Calendar, Check, ChevronDown, ChevronRight, CircleHelp, CreditCard, FileWarning, KeyRound, LogOut, Search } from "lucide-react";
import { ChangePassword, PasswordPrompt } from "@/features/access/change-password";
import type { Register, Section } from "@/domain/admin";
import { isLiveRegister, statusLabel, type AdminUser, type SearchResult } from "@/domain/live";
import { canView, registers, staff } from "@/domain/registers";
import { canAccessOperation } from "@/domain/access";
import { adminRepository } from "@/data/browser-repository";
import { useAdmin } from "@/data/use-admin";
import { navigation, navigationGroups } from "./navigation";
import { Modal, StatusBadge } from "./ui";
import { useNotificationCounts } from "./notification-counts";
import { Sidebar, SidebarBody, SidebarLink, useSidebar } from "./ui/sidebar";

export type ShellAlerts = {
  overdueApprovals: number;
  renewalsDue: number;
  outstandingPayments: number;
} | null;

function SidebarBrand({ close }: { close: () => void }) {
  const { open } = useSidebar();
  return (
    <Link href="/" aria-label="AIPQ overview" onClick={close}
      className={`flex shrink-0 items-center rounded-md ${open ? "w-48 max-w-full px-2 py-1" : "-ml-1 h-10 w-9 overflow-hidden px-1"}`}>
      <Image className={`h-auto shrink-0 ${open ? "max-w-full" : "max-w-none"}`} src="/brand/aipq-footer.svg"
        width={open ? 176 : 106} height={open ? 49 : 29} alt="" loading="eager" />
    </Link>
  );
}

function SidebarGroup({ label, children }: { label: string; children: ReactNode }) {
  const { open } = useSidebar();
  return (
    <div className="mt-5">
      <p aria-hidden={!open} className={`admin-sidebar-group mb-2 ml-1 whitespace-pre text-[11px] font-bold tracking-widest ${open ? "" : "invisible"}`}>{label}</p>
      {children}
    </div>
  );
}

export function AdminShell({ children, workspace: access, alerts = null }: {
  children: ReactNode;
  workspace: { mode: "demo" } | { mode: "live"; user: AdminUser };
  alerts?: ShellAlerts;
}) {
  const { mode } = access;
  const pathname = usePathname();
  const router = useRouter();
  const workspace = useAdmin();
  const active = pathname === "/" ? "overview" : pathname.slice(1) as Section;
  const current = staff.find((account) => account.role === workspace.role)!;
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<"search" | "account" | "prompt" | "password" | null>(
    access.mode === "live" && access.user.promptPasswordChange ? "prompt" : null
  );
  const [popover, setPopover] = useState<"notifications" | "account" | null>(null);
  const [query, setQuery] = useState("");
  const [liveSearch, setLiveSearch] = useState<{ query: string; results: SearchResult[]; error?: string }>();
  const [searching, setSearching] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const actionsRef = useRef<HTMLDivElement>(null);

  function openSearch() {
    setPopover(null);
    setQuery("");
    setLiveSearch(undefined);
    setDialog("search");
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenu(false);
        setPopover(null);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        openSearch();
      }
    }
    function onPointerDown(event: MouseEvent) {
      if (actionsRef.current && !actionsRef.current.contains(event.target as Node)) {
        setPopover(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const search = query.trim().toLowerCase();
  const results = search ? (Object.keys(workspace.records) as Register[])
    .filter((register) => canView(workspace.role, register))
    .flatMap((register) => workspace.records[register]
      .filter((record) => [record.name, record.reference, record.summary].some((value) => value.toLowerCase().includes(search)))
      .map((record) => ({ register, record })))
    .slice(0, 10) : [];
  const reportCount = workspace.records.reports.filter((report) => report.status === "Open").length;
  const live = access.mode === "live";
  const { unread, hasUnread, markRead } = useNotificationCounts(live ? `live:${access.user.email}` : `demo:${workspace.role}`,
    live ? alerts ?? {} : { reports: reportCount });

  function openAlert(category: string) {
    markRead(category);
    setPopover(null);
  }
  const accountLabel = live
    ? (access.user.roleName ?? (access.user.role === "admin" ? "Administrator" : "Staff"))
    : current.name;
  const accountInitial = live
    ? (access.user.role === "admin" ? "A" : access.user.email.charAt(0).toUpperCase())
    : current.initials;

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      const response = await fetch("/api/admin/session", { method: "DELETE" });
      if (response.ok) {
        redirectWithNotice("/login", "Signed out successfully.");
        return;
      }
    } catch {
      // Allow the user to retry after the connection recovers.
    }
    setSigningOut(false);
    notifyError(setSignOutError, "Could not sign out. Try again.");
  }

  async function searchLive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const queryKey = query.trim();
    if (!queryKey || searching) return;
    setSearching(true);
    try {
      const response = await fetch(`/api/admin/search?${new URLSearchParams({ q: queryKey })}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error("Search unavailable.");
      const { results } = await response.json() as { results: SearchResult[] };
      setLiveSearch({ query: queryKey, results });
      notifyResult(results.length ? `Found ${results.length} matching records.` : "No matching records.");
    } catch {
      setLiveSearch({ query: queryKey, results: [], error: "Register search is temporarily unavailable." });
      notifyResult("Register search is temporarily unavailable.", false);
    } finally {
      setSearching(false);
    }
  }

  function navLink(section: keyof typeof navigation) {
    const { title, icon: Icon } = navigation[section];
    return (
      <SidebarLink
        key={section}
        link={{ href: section === "overview" ? "/" : `/${section}`, label: title, icon: <Icon size={18} aria-hidden="true" /> }}
        prefetch={mode === "demo" ? undefined : false}
        className="admin-sidebar-link h-10 rounded-md"
        aria-current={active === section ? "page" : undefined}
        onClick={() => setMenu(false)}
        badge={section === "reports" && reportCount > 0 && <span className="admin-sidebar-count ml-auto rounded-full px-2 text-xs">{reportCount}</span>}
      />
    );
  }

  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <Sidebar open={menu} setOpen={setMenu}>
        <SidebarBody className="admin-sidebar sticky top-0 z-40 h-dvh self-start overflow-x-hidden overflow-y-auto"
          mobileClassName="admin-sidebar" mobileBarClassName="admin-sidebar">
          <SidebarBrand close={() => setMenu(false)} />
          <nav className="-mx-1 mt-6 flex-1" aria-label="Administration">
          {navLink("overview")}
          {navigationGroups.map(({ label, sections }) => {
            const visible = sections.filter((section) =>
              live ? isLiveRegister(section) || canAccessOperation(access.user, section)
                : canView(workspace.role, section));
            return visible.length > 0 && (
              <SidebarGroup label={label} key={label}>{visible.map(navLink)}</SidebarGroup>
            );
          })}
          </nav>
        </SidebarBody>
      </Sidebar>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <span className={`topbar-eyebrow${active === "overview" ? " is-overview" : ""}`}>Administration</span>
            {active !== "overview" && (
              <>
                <ChevronRight className="breadcrumb-root" size={13} />
                <strong>{navigation[active]?.title ?? "Page"}</strong>
              </>
            )}
          </div>
          <div className="topbar-actions" ref={actionsRef}>
            <button type="button" className="search-trigger" onClick={openSearch} aria-label="Search certificates, centres, members">
              <Search size={16} aria-hidden="true" />
              <span>Search certificates, centres, members...</span>
            </button>
            <div className="topbar-popover-wrap">
              <button
                type="button"
                className="topbar-bell"
                aria-label="Notifications"
                aria-expanded={popover === "notifications"}
                onClick={() => setPopover(popover === "notifications" ? null : "notifications")}
              >
                <Bell size={18} aria-hidden="true" />
                {hasUnread && <span className="topbar-bell-dot" aria-hidden="true" />}
              </button>
              {popover === "notifications" && (
                <div className="topbar-popover" role="dialog" aria-label="Notifications">
                  <div className="topbar-popover-head">
                    <strong>Attention needed</strong>
                    {active !== "overview" && (
                      <Link href="/#attention-needed" className="text-link" onClick={() => setPopover(null)}>Dashboard</Link>
                    )}
                  </div>
                  {live ? (
                    alerts ? (
                      <ul className="topbar-alert-list">
                        <li>
                          <Link href="/centres?renewals=overdue" prefetch={false} onClick={() => openAlert("overdueApprovals")}>
                            <FileWarning size={15} /> <span>{unread("overdueApprovals")} centre approvals overdue</span>
                          </Link>
                        </li>
                        <li>
                          <Link href="/centres?renewals=soon" prefetch={false} onClick={() => openAlert("renewalsDue")}>
                            <Calendar size={15} /> <span>{unread("renewalsDue")} centre approvals expiring</span>
                          </Link>
                        </li>
                        <li>
                          <Link href="/memberships?payment=outstanding" prefetch={false} onClick={() => openAlert("outstandingPayments")}>
                            <CreditCard size={15} /> <span>{unread("outstandingPayments")} memberships with outstanding payments</span>
                          </Link>
                        </li>
                      </ul>
                    ) : <p className="muted topbar-popover-empty">Data not available</p>
                  ) : (
                    <ul className="topbar-alert-list">
                      <li>
                        <Link href="/reports" onClick={() => openAlert("reports")}>
                          <FileWarning size={15} /> <span>{unread("reports")} open fraud {unread("reports") === 1 ? "report" : "reports"}</span>
                        </Link>
                      </li>
                    </ul>
                  )}
                </div>
              )}
            </div>
            <div className="topbar-popover-wrap">
              <button
                type="button"
                className="profile-button"
                aria-expanded={live ? popover === "account" : undefined}
                aria-label={live ? "Account menu" : "Switch demo account"}
                onClick={() => {
                  if (live) setPopover(popover === "account" ? null : "account");
                  else setDialog("account");
                }}
              >
                <span className={`avatar${live ? " avatar-navy" : ""}`}>{accountInitial}</span>
                <span className="profile-name"><strong>{accountLabel}</strong></span>
                <ChevronDown size={14} aria-hidden="true" />
              </button>
              {live && popover === "account" && (
                <div className="topbar-popover topbar-account-menu" role="dialog" aria-label="Account details">
                  <div className="topbar-account-info">
                    <strong>{accountLabel}</strong>
                    <span>{access.user.email}</span>
                    <small>{access.user.roleName ?? (access.user.role === "admin" ? "Administrator" : "Staff member")}</small>
                  </div>
                  <button type="button" className="button secondary account-menu-action" disabled={signingOut}
                    onClick={() => { setPopover(null); setDialog("password"); }}>
                    <KeyRound size={15} aria-hidden="true" /> Change password
                  </button>
                  <button
                    type="button"
                    className="button secondary account-menu-action"
                    onClick={signOut}
                    disabled={signingOut}
                    aria-label="Sign out"
                  >
                    <LogOut size={15} aria-hidden="true" />
                    <span>{signingOut ? "Signing out…" : "Sign out"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="content" id="main">
          {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
          {mode !== "demo" || active === "overview" || !Object.hasOwn(navigation, active) || canView(workspace.role, active)
            ? children
            : <div className="panel empty-state"><h1>Access restricted</h1><p>This section is unavailable for your demo role.</p><Link href="/" className="button secondary">Back to overview</Link></div>}
        </main>
        {(!live || access.user.role !== "admin") && <footer className="workspace-footer">
          <CircleHelp size={15} /> {live ? "Your assigned role controls the actions available in this workspace." : "Changes are saved in this browser using demo data."}
        </footer>}
      </div>
      {live && dialog === "prompt" && <PasswordPrompt finish={change => setDialog(change ? "password" : null)} />}
      {live && dialog === "password" && <ChangePassword email={access.user.email} close={() => setDialog(null)} />}
      {dialog === "search" && (
        <Modal title="Search registers" close={() => setDialog(null)}>
          <div className="modal-body">
            {live ? <form className="live-search-form" onSubmit={searchLive}>
              <label className="search-box"><Search size={17} /><input autoFocus aria-label="Name, qualification or reference" placeholder="Name, qualification or reference" value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} /></label>
              <button type="submit" className="button primary" disabled={searching || !query.trim()}>{searching ? "Searching…" : "Search"}</button>
            </form> : <label className="search-box"><Search size={17} /><input autoFocus aria-label="Name, qualification or reference" placeholder="Name, qualification or reference" value={query} onChange={(event) => setQuery(event.target.value)} /></label>}
            <div className="search-results">
              {live && liveSearch?.query === query.trim() && (
                <>
                  {!liveSearch.results.length && <p className="muted" role="status">{liveSearch.error || "No matching records."}</p>}
                  {liveSearch.results.map((record) => (
                    <Link key={`${record.register}-${record.reference}`} className="search-result" prefetch={false}
                      href={record.register === "programmes" ? `/programmes?q=${encodeURIComponent(record.reference)}` : `/${record.register}?record=${encodeURIComponent(record.reference)}`} onClick={() => setDialog(null)}>
                      <span><strong>{record.name}</strong><small>{registers[record.register].singular} · {record.reference}</small></span>
                      {record.status && <StatusBadge status={statusLabel(record.status)} />}
                    </Link>
                  ))}
                </>
              )}
              {!live && !results.length && <p className="muted">{search ? "No matching records." : "Enter a name, qualification or reference to begin."}</p>}
              {!live && results.map(({ register, record }) => (
                <Link key={`${register}-${record.id}`} className="search-result" href={`/${register}?record=${encodeURIComponent(record.id)}`} onClick={() => setDialog(null)}>
                  <span><strong>{record.name}</strong><small>{registers[register].singular} · {record.reference}</small></span>
                  <StatusBadge status={record.status} />
                </Link>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {dialog === "account" && mode === "demo" && (
        <Modal title="Switch demo account" subtitle="Preview the workspace from a different staff role." close={() => setDialog(null)}>
          <div className="modal-body account-list">
            {staff.map((account) => (
              <button
                key={account.role} type="button" className="account-option"
                onClick={async () => {
                  try {
                    await adminRepository.execute({ type: "switch-role", role: account.role });
                    setDialog(null);
                    toast.success(`Switched to ${account.role}.`);
                    if (active !== "overview" && !canView(account.role, active)) router.push("/");
                  } catch {
                    notifyResult("Could not switch the demo account.", false);
                  }
                }}
              >
                <span className="avatar">{account.initials}</span>
                <span><strong>{account.name}</strong><small>{account.role}</small></span>
                {account.role === workspace.role && <Check size={18} aria-label="Current account" />}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
