import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminToaster } from "@/components/admin-toaster";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Overview | AIPQ Admin", template: "%s | AIPQ Admin" },
  description: "Administration workspace for the AIPQ public verification portal.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}<AdminToaster /></body>
    </html>
  );
}
