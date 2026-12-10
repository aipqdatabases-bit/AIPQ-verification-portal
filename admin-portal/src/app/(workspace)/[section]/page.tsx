import { notFound } from "next/navigation";
import { navigation } from "@/components/navigation";
import type { Section } from "@/domain/admin";
import { isLiveRegister } from "@/domain/live";
import { readLive, requireWorkspace } from "@/data/live-server";
import type { StaffAccount } from "@/domain/live";
import { hasPermission, type AccessRole } from "@/domain/access";
import { AuditPage, TeamPage } from "@/features/operations/administration";
import { BulkImport } from "@/features/operations/bulk-import";
import { LiveTeam } from "@/features/operations/live-team";
import { LiveAudit } from "@/features/operations/live-audit";
import { LiveImport } from "@/features/operations/live-import";
import { RegisterPage } from "@/features/registers/register-page";
import { LiveRegisterPage } from "@/features/registers/live-register-page";

type Props = {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function isSection(section: string): section is Section {
  return section !== "overview" && Object.hasOwn(navigation, section);
}

export async function generateMetadata({ params }: Props) {
  const { section } = await params;
  if (!isSection(section)) notFound();
  return { title: navigation[section].title };
}

export default async function SectionPage({ params, searchParams }: Props) {
  const { section } = await params;
  if (!isSection(section)) notFound();
  const workspace = await requireWorkspace();
  if (workspace.mode === "live") {
    const user = workspace.user;
    if (section === "team" && hasPermission(user, "users.manage")) {
      const { data } = await readLive<{ users: StaffAccount[]; roles: AccessRole[] }>("users");
      return <LiveTeam users={data?.users} roles={data?.roles} currentUser={user} />;
    }
    if (section === "audit" && hasPermission(user, "audit.read")) return <LiveAudit filters={await searchParams} />;
    if (section === "bulk-import" && hasPermission(user, "import.run")) return <LiveImport user={user} />;
    if (!isLiveRegister(section)) notFound();
    return <LiveRegisterPage register={section} filters={await searchParams} isAdmin={hasPermission(user, `${section}.manage`)} canViewAudit={hasPermission(user, "audit.read")} />;
  }
  if (section === "audit") return <AuditPage />;
  if (section === "team") return <TeamPage />;
  if (section === "bulk-import") return <BulkImport />;
  const query = await searchParams;
  return <RegisterPage key={section} register={section} recordId={typeof query.record === "string" ? query.record : undefined}
    create={query.new === "1"} edit={query.edit === "1"} remove={query.delete === "1"} />;
}
