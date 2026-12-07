"use server";

import { redirect } from "next/navigation";
import { requireAdminRole } from "@/lib/auth";
import { withinRateLimit } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/site";

export type EnrollResult = { ok: true; factorId: string; qrCode: string; secret: string } | { ok: false; error: string };

const studioPath = (value: unknown) => {
  const path = safeNextPath(value, "/studio");
  return path.startsWith("/studio") ? path : "/studio";
};
const cleanCode = (value: FormDataEntryValue | null) => String(value || "").replace(/\D/g, "").slice(0, 6);

/** Starts authenticator set-up. Any half-finished earlier set-up is removed first so it can't pile up. */
export async function startTotpEnrollment(): Promise<EnrollResult> {
  const { supabase } = await requireAdminRole("/mfa");
  const { data: factors } = await supabase.auth.mfa.listFactors();
  if (factors?.totp.length) return { ok: false, error: "An authenticator is already set up for this account. Enter its code instead." };
  for (const factor of factors?.all || []) {
    if (factor.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Craftkiya studio ${new Date().toISOString().slice(0, 10)}`, issuer: "Craftkiya" });
  if (error || !data) return { ok: false, error: "We couldn’t start the set-up. Check that TOTP MFA is enabled in Supabase → Authentication, then try again." };
  return { ok: true, factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Verifies a 6-digit code (first-time set-up or a normal sign-in) and upgrades the session to aal2. */
export async function verifyTotp(formData: FormData) {
  const next = studioPath(formData.get("next"));
  const code = cleanCode(formData.get("code"));
  const back = (message: string) => redirect(`/mfa?message=${message}&next=${encodeURIComponent(next)}`);
  if (code.length !== 6) back("code-invalid");

  const { supabase, user } = await requireAdminRole("/mfa");
  if (!(await withinRateLimit("mfa", user.id))) back("rate-limit");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const requested = String(formData.get("factorId") || "");
  // A verified factor wins. A new, unverified one is only accepted when it is the one being set up on this screen.
  const factor = factors?.totp[0] || factors?.all.find((item) => item.id === requested && item.factor_type === "totp");
  if (!factor) back("no-factor");

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor!.id, code });
  if (error) back("code-invalid");
  redirect(next);
}
