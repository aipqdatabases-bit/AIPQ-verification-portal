"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, CircleHelp, LogOut, Search } from "lucide-react";
import type { Register, Section } from "@/domain/admin";
import { isLiveRegister, statusLabel, type AdminUser, type SearchResult } from "@/domain/live";
import { canView, registers, staff } from "@/domain/registers";
import { adminRepository } from "@/data/browser-repository";
import { useAdmin } from "@/data/use-admin";
import { navigation, navigationGroups } from "./navigation";
import { Modal, StatusBadge } from "./ui";
import { Sidebar, SidebarBody, SidebarLink, useSidebar } from "./ui/sidebar";

function SidebarBrand({ close }: { close: () => void }) {
  const { open } = useSidebar();
  return (
    <Link href="/" aria-label="AIPQ overview" onClick={close}
      className={`flex h-10 items-center overflow-hidden rounded-md bg-[#0d203e] ${open ? "w-48 px-2" : "-ml-1 w-9 px-1"}`}>
      <Image className="h-auto max-w-none shrink-0" src="/brand/aipq-footer.svg"
        width={open ? 176 : 106} height={open ? 49 : 29} alt="" priority />
    </Link>
  );
}

function SidebarGroup({ label, children }: { label: string; children: ReactNode }) {
  const { open } = useSidebar();
  return (
    <div className="mt-5">
      <p aria-hidden={!open} className={`mb-2 whitespace-pre text-[11px] font-bold tracking-widest text-neutral-600 dark:text-neutral-300 ${open ? "" : "invisible"}`}>{label}</p>
      {children}
    </div>
  );
}

export function AdminShell({ children, workspace: access }: {
  children: ReactNode;
  workspace: { mode: "demo" } | { mode: "live"; user: AdminUser };
}) {
  const { mode } = access;
  const pathname = usePathname();
  const router = useRouter();
  const workspace = useAdmin();
  const active = pathname === "/" ? "overview" : pathname.slice(1) as Section;
  const current = staff.find((account) => account.role === workspace.role)!;
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<"search" | "account" | null>(null);
  const [query, setQuery] = useState("");
  const [liveSearch, setLiveSearch] = useState<{ query: string; results: SearchResult[]; error?: string }>();
  const [searching, setSearching] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  function openSearch() {
    setQuery("");
    setLiveSearch(undefined);
    setDialog("search");
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenu(false);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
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

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      const response = await fetch("/api/admin/session", { method: "DELETE" });
      if (response.ok) {
        window.location.replace("/login");
        return;
      }
    } catch {
      // Allow the user to retry after the connection recovers.
    }
    setSigningOut(false);
    setSignOutError("Could not sign out. Try again.");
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
    } catch {
      setLiveSearch({ query: queryKey, results: [], error: "Register search is temporarily unavailable." });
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
        className="relative z-0 h-10 rounded-md text-neutral-700 dark:text-neutral-200 before:absolute before:inset-y-0 before:-inset-x-1 before:-z-10 before:rounded-md hover:before:bg-neutral-200 dark:hover:before:bg-neutral-700 aria-[current=page]:font-bold aria-[current=page]:before:bg-blue-100 dark:aria-[current=page]:before:bg-neutral-600"
        aria-current={active === section ? "page" : undefined}
        onClick={() => setMenu(false)}
        badge={section === "reports" && reportCount > 0 && <span className="ml-auto rounded-full bg-neutral-200 px-2 text-xs dark:bg-neutral-700">{reportCount}</span>}
      />
    );
  }

  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <Sidebar open={menu} setOpen={setMenu}>
        <SidebarBody className="sticky top-0 z-40 h-dvh self-start overflow-x-hidden overflow-y-auto border-r border-neutral-200 dark:border-neutral-700">
          <SidebarBrand close={() => setMenu(false)} />
          <nav className="mt-6 flex-1" aria-label="Administration">
          {navLink("overview")}
          {navigationGroups.map(({ label, sections }) => {
            const visible = sections.filter((section) =>
              live ? isLiveRegister(section) || (access.user.role === "admin" && ["team", "audit", "bulk-import"].includes(section))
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
            <span className="breadcrumb-root">Administration</span><ChevronRight className="breadcrumb-root" size={13} />
            <strong>{navigation[active]?.title ?? "Page"}</strong>
          </div>
          <div className="topbar-actions">
            <button type="button" className="search-trigger" onClick={openSearch} aria-label="Search registers">
              <Search size={17} /><span>Search registers</span><kbd>Ctrl K</kbd>
            </button>
            {live && <div className="live-account">
              <span className="live-account-email">{access.user.email}</span>
              <button type="button" className="button secondary sign-out" onClick={signOut} disabled={signingOut} aria-label="Sign out" title="Sign out">
                <LogOut size={16} /><span>{signingOut ? "Signing out…" : "Sign out"}</span>
              </button>
            </div>}
            {mode === "demo" && <button type="button" className="profile-button" onClick={() => setDialog("account")} aria-label="Switch demo account">
              <span className="avatar">{current.initials}</span>
              <span className="profile-name"><strong>{current.name}</strong><small>{current.role}</small></span>
              <ChevronDown size={14} />
            </button>}
          </div>
        </header>
        <main className="content" id="main">
          {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
          {mode !== "demo" || active === "overview" || !Object.hasOwn(navigation, active) || canView(workspace.role, active)
            ? children
            : <div className="panel empty-state"><h1>Access restricted</h1><p>This section is unavailable for your demo role.</p><Link href="/" className="button secondary">Back to overview</Link></div>}
        </main>
        <footer className="workspace-footer">
          <CircleHelp size={15} /> {live ? (access.user.role === "admin" ? "Changes are saved to the live verification registers." : "Live registers are read-only.") : "Changes are saved in this browser using demo data."}
        </footer>
      </div>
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
                  await adminRepository.execute({ type: "switch-role", role: account.role });
                  setDialog(null);
                  if (active !== "overview" && !canView(account.role, active)) router.push("/");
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
