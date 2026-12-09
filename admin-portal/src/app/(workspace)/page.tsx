import { requireWorkspace } from "@/data/live-server";
import { Dashboard } from "@/features/dashboard/dashboard";
import { LiveDashboard } from "@/features/dashboard/live-dashboard";

export default async function Home() {
  const workspace = await requireWorkspace();
  if (workspace.mode === "live") return <LiveDashboard isAdmin={workspace.user.role === "admin"} />;
  return <Dashboard />;
}
