import { adminAccessConfig } from "@/data/admin-access";
import { getWorkspaceMode } from "@/data/live-server";
import { Dashboard } from "@/features/dashboard/dashboard";
import { LiveDashboard } from "@/features/dashboard/live-dashboard";

export default async function Home() {
  const mode = await getWorkspaceMode();
  if (mode === "live") return <LiveDashboard />;
  if (mode === "locked") {
    const access = adminAccessConfig();
    return (
      <div className="panel empty-state">
        <h1>Live workspace access is restricted</h1>
        <p>{access
          ? <>Open your private access link on the <a className="text-link" href={access.origin}>Admin portal HTTPS domain</a>.</>
          : "Configure a private access link in the Admin portal service or open your approved gateway."}</p>
      </div>
    );
  }
  return <Dashboard />;
}
