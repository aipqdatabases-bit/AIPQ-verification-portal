import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { requireWorkspace } from "@/data/live-server";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const workspace = await requireWorkspace();
  return <AdminShell workspace={workspace}>{children}</AdminShell>;
}
