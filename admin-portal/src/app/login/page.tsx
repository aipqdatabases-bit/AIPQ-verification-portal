import Image from "next/image";
import { redirect } from "next/navigation";
import { Award, Building2, Users } from "lucide-react";
import { getWorkspace } from "@/data/live-server";
import { SignInForm } from "@/features/access/sign-in-form";

export const metadata = { title: "Sign in", referrer: "no-referrer" as const };

export default async function LoginPage() {
  const workspace = await getWorkspace();
  if (workspace.mode !== "locked") redirect("/");

  return (
    <main className="login">
      <div className="login-brand">
        <span className="login-rings" aria-hidden="true" />
        <div className="login-intro">
          <Image src="/brand/aipq-footer.svg" width={248} height={68} alt="American Institute of Professional Qualifications" priority />
          <h1>One console for every AIPQ credential.</h1>
          <p>Browse the registers behind AIPQ’s public verification portal and verify issued credentials.</p>
          <ul>
            <li><Award size={18} aria-hidden="true" /> Certificates &amp; transcripts</li>
            <li><Building2 size={18} aria-hidden="true" /> Learning centres</li>
            <li><Users size={18} aria-hidden="true" /> Memberships</li>
          </ul>
        </div>
      </div>
      <section className="login-panel" aria-labelledby="sign-in-heading">
        <div className="login-form-wrap">
          <p className="login-label">Administration console</p>
          <h2 id="sign-in-heading">Sign in to continue</h2>
          <p className="login-description">Enter your staff account email and password.</p>
          <SignInForm unavailable={workspace.unavailable} />
        </div>
      </section>
    </main>
  );
}
