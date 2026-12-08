import { Dashboard } from "@/features/dashboard/dashboard";
import { LiveDashboard } from "@/features/dashboard/live-dashboard";
import { getWorkspaceMode } from "@/data/live-server";

export default async function Home() {
  const mode = await getWorkspaceMode();
  if (mode === "live") return <LiveDashboard />;
  if (mode === "locked") return <div className="panel empty-state"><h1>Live workspace access is restricted</h1><p>Open the portal through your approved access gateway.</p></div>;
  return <Dashboard />;
}
