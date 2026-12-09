import { notFound } from "next/navigation";
import { navigation } from "@/components/navigation";
import type { Section } from "@/domain/admin";
import { isLiveRegister } from "@/domain/live";
import { readLive, requireWorkspace } from "@/data/live-server";
import type { StaffAccount } from "@/domain/live";
import { AuditPage, TeamPage } from "@/features/operations/administration";
import { BulkImport } from "@/features/operations/bulk-import";
import { LiveTeam } from "@/features/operations/live-team";
import { LiveAudit } from "@/features/operations/live-audit";
import { LiveImport } from "@/features/operations/live-import";
import { SystemSecurity } from "@/features/operations/system-security";
import { RegisterPage } from "@/features/registers/register-page";
import { LiveRegisterPage } from "@/features/registers/live-register-page";
import { VerificationPage } from "@/features/verification/verification-page";

type Props = {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function isSection(section: string): section is Section | "verify" {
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
  if (section === "verify") return <VerificationPage />;
  if (workspace.mode === "live") {
    const isAdmin = workspace.user.role === "admin";
    if (isAdmin) {
      if (section === "team") {
        const { data } = await readLive<{ users: StaffAccount[] }>("users");
        return <LiveTeam users={data?.users} />;
      }
      if (section === "audit") return <LiveAudit filters={await searchParams} />;
      if (section === "bulk-import") return <LiveImport />;
      if (section === "system") return <SystemSecurity />;
    }
    if (!isLiveRegister(section)) notFound();
    return <LiveRegisterPage register={section} filters={await searchParams} isAdmin={isAdmin} />;
  }
  if (section === "system") notFound();
  if (section === "audit") return <AuditPage />;
  if (section === "team") return <TeamPage />;
  if (section === "bulk-import") return <BulkImport />;
  const query = await searchParams;
  return <RegisterPage key={section} register={section} recordId={typeof query.record === "string" ? query.record : undefined} create={query.new === "1"} />;
}
