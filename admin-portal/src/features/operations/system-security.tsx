import { PageHeading } from "@/components/ui";

export function SystemSecurity() {
  return (
    <>
      <PageHeading title="System & security" description="How the live portal protects the verification registers." />
      <div className="team-grid">
        <section className="panel" aria-labelledby="system-heading">
          <div className="panel-heading"><h2 id="system-heading">Deployment</h2></div>
          <dl className="modal-body admin-private-details">
            <div><dt>Admin portal</dt><dd>{process.env.RAILWAY_ENVIRONMENT_ID ? "Railway · Next.js" : "Next.js"} with same-origin requests.</dd></div>
            <div><dt>Verification backend</dt><dd>Node.js API on a private link for hosted administration.</dd></div>
            <div><dt>Register</dt><dd>PostgreSQL serves both public verification and live administration.</dd></div>
          </dl>
        </section>
        <section className="panel" aria-labelledby="access-heading">
          <div className="panel-heading"><h2 id="access-heading">Access controls</h2></div>
          <dl className="modal-body admin-private-details">
            <div><dt>Sign-in</dt><dd>Email and password, salted password hashes, sign-in rate limits, and eight-hour sessions.</dd></div>
            <div><dt>Permissions</dt><dd>The backend enforces administrator and read-only staff permissions on each request.</dd></div>
            <div><dt>Audit trail</dt><dd>Record changes and account actions are captured in the append-only audit log with a hash integrity check.</dd></div>
          </dl>
        </section>
      </div>
    </>
  );
}
