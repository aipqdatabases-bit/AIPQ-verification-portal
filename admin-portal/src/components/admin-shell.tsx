"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, ChevronDown, ChevronRight, CircleHelp, Menu, Search, X } from "lucide-react";
import type { Register, Section } from "@/domain/admin";
import { canView, registers, staff } from "@/domain/registers";
import { adminRepository } from "@/data/browser-repository";
import { useAdmin } from "@/data/use-admin";
import { navigation, navigationGroups } from "./navigation";
import { Modal, StatusBadge } from "./ui";

const publicPortal = process.env.NEXT_PUBLIC_VERIFICATION_PORTAL_URL || "http://localhost:3000";

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const workspace = useAdmin();
  const active = pathname === "/" ? "overview" : pathname.slice(1) as Section;
  const current = staff.find((account) => account.role === workspace.role)!;
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<"search" | "account" | null>(null);
  const [query, setQuery] = useState("");

  function openSearch() {
    setQuery("");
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

  function navLink(section: keyof typeof navigation) {
    const { title, icon: Icon } = navigation[section];
    return (
      <Link
        key={section}
        href={section === "overview" ? "/" : `/${section}`}
        className="nav-link"
        aria-current={active === section ? "page" : undefined}
        onClick={() => setMenu(false)}
      >
        <Icon size={18} /><span>{title}</span>
        {section === "reports" && reportCount > 0 && <span className="nav-count">{reportCount}</span>}
      </Link>
    );
  }

  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      {menu && <button type="button" className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />}
      <aside className={`sidebar${menu ? " sidebar-open" : ""}`} id="primary-navigation">
        <button type="button" className="icon-button mobile-close" aria-label="Dismiss navigation" onClick={() => setMenu(false)}><X /></button>
        <Link href="/" className="brand" onClick={() => setMenu(false)}>
          <Image src="/brand/aipq-footer.svg" width={188} height={52} alt="American Institute of Professional Qualifications" priority />
        </Link>
        <nav className="navigation" aria-label="Administration">
          {navLink("overview")}
          {navigationGroups.map(({ label, sections }) => {
            const visible = sections.filter((section) => canView(workspace.role, section));
            return visible.length > 0 && (
              <div className="nav-group" key={label}>
                <p>{label}</p>
                {visible.map(navLink)}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          <a href={publicPortal} target="_blank" rel="noreferrer" className="nav-link public-link">
            <ArrowUpRight size={17} /><span>Public verification portal</span>
          </a>
          <div className="workspace-label"><span /> Demo workspace</div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <button type="button" className="icon-button mobile-menu" aria-label="Open navigation" aria-controls="primary-navigation" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu /></button>
            <span className="breadcrumb-root">Administration</span><ChevronRight className="breadcrumb-root" size={13} />
            <strong>{navigation[active]?.title ?? "Page"}</strong>
          </div>
          <div className="topbar-actions">
            <button type="button" className="search-trigger" onClick={openSearch} aria-label="Search registers">
              <Search size={17} /><span>Search registers</span><kbd>Ctrl K</kbd>
            </button>
            <button type="button" className="profile-button" onClick={() => setDialog("account")} aria-label="Switch demo account">
              <span className="avatar">{current.initials}</span>
              <span className="profile-name"><strong>{current.name}</strong><small>{current.role}</small></span>
              <ChevronDown size={14} />
            </button>
          </div>
        </header>
        <main className="content" id="main">
          {active === "overview" || !Object.hasOwn(navigation, active) || canView(workspace.role, active)
            ? children
            : <div className="panel empty-state"><h1>Access restricted</h1><p>This section is unavailable for your demo role.</p><Link href="/" className="button secondary">Back to overview</Link></div>}
        </main>
        <footer className="workspace-footer">
          <CircleHelp size={15} /> Changes are saved in this browser using demo data.
        </footer>
      </div>
      {dialog === "search" && (
        <Modal title="Search registers" close={() => setDialog(null)}>
          <div className="modal-body">
            <label className="search-box"><Search size={17} /><input autoFocus aria-label="Name, qualification or reference" placeholder="Name, qualification or reference" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
            <div className="search-results">
              {!results.length && <p className="muted">{search ? "No matching records." : "Enter a name, qualification or reference to begin."}</p>}
              {results.map(({ register, record }) => (
                <Link key={`${register}-${record.id}`} className="search-result" href={`/${register}?record=${encodeURIComponent(record.id)}`} onClick={() => setDialog(null)}>
                  <span><strong>{record.name}</strong><small>{registers[register].singular} · {record.reference}</small></span>
                  <StatusBadge status={record.status} />
                </Link>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {dialog === "account" && (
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
