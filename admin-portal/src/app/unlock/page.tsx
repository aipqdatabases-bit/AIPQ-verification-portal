import { adminAccessConfig } from "@/data/admin-access";
import { UnlockWorkspace } from "@/features/access/unlock-workspace";

export const metadata = {
  title: "Open live workspace",
  referrer: "no-referrer" as const,
};

export default async function UnlockPage() {
  const config = adminAccessConfig();
  if (config) return <UnlockWorkspace origin={config.origin} />;

  return <div className="panel empty-state"><h1>Access links are unavailable</h1><p>Set up access links on the Admin portal service to open the live workspace.</p></div>;
}
