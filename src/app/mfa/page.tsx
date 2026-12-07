import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { verifyTotp } from "@/app/mfa/actions";
import { EnrollForm } from "@/app/mfa/enroll-form";
import { requireAdminRole } from "@/lib/auth";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { safeNextPath } from "@/lib/site";

export const metadata: Metadata = { title: "Studio verification", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  "code-invalid": "That code didn’t work. Codes change every 30 seconds, so enter the newest one from your app.",
  "no-factor": "Please set up your authenticator first.",
  "rate-limit": "Too many attempts just now. Please wait 10 minutes and try again.",
};

/** Second step for the studio: verify an authenticator code, or set one up the first time. Admins only. */
export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string; message?: string }> }) {
  const params = await searchParams;
  const rawNext = safeNextPath(params.next, "/studio");
  const next = rawNext.startsWith("/studio") ? rawNext : "/studio";
  if (!getSupabaseConfig()) redirect("/login?message=setup");

  const { supabase } = await requireAdminRole("/mfa");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect(next);
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const enrolled = Boolean(factors?.totp.length);
  const notice = params.message ? messages[params.message] : undefined;

  return <main className="auth-page auth-simple">
    <div className="auth-card">
      <div className="auth-card-head">
        <h1>{enrolled ? "Enter your studio code" : "Protect the studio"}</h1>
        <p>{enrolled
          ? "Open your authenticator app and enter the 6-digit code for Craftkiya."
          : "The studio shows every customer’s address, phone and photos, so it needs a second step after your password. This takes about a minute and you only do it once."}</p>
      </div>
      {notice && <p className="auth-message auth-error" role="status">{notice}</p>}
      {enrolled
        ? <form action={verifyTotp} className="auth-form">
          <input type="hidden" name="next" value={next} />
          <div className="field"><label htmlFor="mfa-code">6-digit code</label><input id="mfa-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required placeholder="123456" className="code-input" autoFocus /></div>
          <button className="button button-clay" type="submit">Open the studio</button>
          <p className="auth-footnote">Lost your phone? Remove the old factor in Supabase → Authentication → Users → your account → MFA factors, then sign in again to set up a new one.</p>
        </form>
        : <EnrollForm next={next} />}
    </div>
  </main>;
}
