import { notFound } from "next/navigation";
import { navigation } from "@/components/navigation";
import type { Section } from "@/domain/admin";
import { AuditPage, TeamPage } from "@/features/operations/administration";
import { BulkImport } from "@/features/operations/bulk-import";
import { RegisterPage } from "@/features/registers/register-page";

type Props = {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ record?: string | string[]; new?: string | string[] }>;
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
  if (section === "audit") return <AuditPage />;
  if (section === "team") return <TeamPage />;
  if (section === "bulk-import") return <BulkImport />;
  const query = await searchParams;
  return <RegisterPage key={section} register={section} recordId={typeof query.record === "string" ? query.record : undefined} create={query.new === "1"} />;
}
