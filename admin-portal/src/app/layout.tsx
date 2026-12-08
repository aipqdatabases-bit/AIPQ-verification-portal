import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { getWorkspaceMode } from "@/data/live-server";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Overview | AIPQ Admin", template: "%s | AIPQ Admin" },
  description: "Administration workspace for the AIPQ public verification portal.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const mode = await getWorkspaceMode();
  return (
    <html lang="en">
      <body>
        <AdminShell mode={mode}>{children}</AdminShell>
      </body>
    </html>
  );
}
