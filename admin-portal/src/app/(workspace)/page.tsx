import { requireWorkspace } from "@/data/live-server";
import { Dashboard } from "@/features/dashboard/dashboard";
import { LiveDashboard } from "@/features/dashboard/live-dashboard";

export default async function Home() {
  const { mode } = await requireWorkspace();
  if (mode === "live") return <LiveDashboard />;
  return <Dashboard />;
}
