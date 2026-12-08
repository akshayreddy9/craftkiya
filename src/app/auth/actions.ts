"use server";

import { redirect } from "next/navigation";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeNextPath, siteUrl } from "@/lib/site";
import { withinRateLimit } from "@/lib/rate-limit";
import { emailCodesEnabled } from "@/lib/auth-mode";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type Mode = "signin" | "signup" | "verify" | "forgot" | "reset" | "new-password" | "code" | "code-verify";

function loginRedirect(code: string, mode: Mode, next?: string | null, email?: string): never {
  const params = new URLSearchParams({ message: code });
  if (mode !== "signin") params.set("mode", mode);
  if (next) params.set("next", next);
  if (email) params.set("email", email);
  redirect(`/login?${params}`);
}

async function redirectForRole(userId: string, next: string | null) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  // Customers land on the collection; admins on the studio. An explicit `next` (e.g. checkout) wins,
  // except the plain account page, which is just where the header's profile icon points.
  const target = next && next !== "/account" ? next : null;
  redirect(target || (data?.role === "admin" ? "/studio" : "/#collection"));
}

const nextFrom = (formData: FormData) => {
  const raw = formData.get("next");
  return raw ? safeNextPath(raw) : null;
};
const emailFrom = (formData: FormData) => String(formData.get("email") || "").trim().toLowerCase().slice(0, 254);
const codeFrom = (formData: FormData) => String(formData.get("code") || "").replace(/\D/g, "").slice(0, 10);

/** Accepts "98765 43210", "+91 98765-43210" etc. Returns +91XXXXXXXXXX for Indian numbers, or null if invalid. */
function normalizePhone(value: string) {
  const digits = value.replace(/[\s()-]/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^0[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(1)}`;
  if (/^\+[1-9]\d{9,12}$/.test(digits)) return digits;
  return null;
}

/** Why an email could not be sent: Supabase's own rate limit, or the mail server refusing it (e.g. a revoked SMTP password). */
function sendFailure(error: { message?: string; status?: number }) {
  return error.status === 429 || error.message?.toLowerCase().includes("rate") ? "rate-limit" : "code-send-failed";
}

export async function signInAction(formData: FormData) {
  const next = nextFrom(formData);
  if (!getSupabaseConfig()) loginRedirect("setup", "signin", next);
  const email = emailFrom(formData);
  const password = String(formData.get("password") || "");
  if (!email || !password) loginRedirect("invalid", "signin", next);
  if (!(await withinRateLimit("signin", email))) loginRedirect("rate-limit", "signin", next);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.message?.toLowerCase().includes("confirm") && !emailCodesEnabled()) {
    // Email codes are paused. Supabase only reports "not confirmed" after the password matched, so mark the
    // email verified and sign in. generateLink only looks the user up here: it sends nothing.
    const admin = createSupabaseAdminClient();
    const { data: link } = admin ? await admin.auth.admin.generateLink({ type: "magiclink", email }) : { data: null };
    if (admin && link?.user) {
      await admin.auth.admin.updateUserById(link.user.id, { email_confirm: true });
      const retry = await supabase.auth.signInWithPassword({ email, password });
      if (!retry.error && retry.data.user) await redirectForRole(retry.data.user.id, next);
    }
    loginRedirect("signin", "signin", next);
  }
  if (error?.message?.toLowerCase().includes("confirm")) {
    // Account exists but was never verified: send a fresh code and show the code screen.
    const { error: resendError } = await supabase.auth.resend({ type: "signup", email });
    loginRedirect(resendError ? sendFailure(resendError) : "unconfirmed", "verify", next, email);
  }
  if (error || !data.user) loginRedirect("signin", "signin", next);
  await redirectForRole(data.user.id, next);
}

export async function signUpAction(formData: FormData) {
  const next = nextFrom(formData);
  if (!getSupabaseConfig()) loginRedirect("setup", "signup", next);
  const name = String(formData.get("name") || "").trim().slice(0, 100);
  const phone = normalizePhone(String(formData.get("phone") || ""));
  const email = emailFrom(formData);
  const password = String(formData.get("password") || "");
  if (!name || !email || password.length < 8) loginRedirect("invalid", "signup", next);
  if (!phone) loginRedirect("phone", "signup", next);
  if (!(await withinRateLimit("signup"))) loginRedirect("rate-limit", "signup", next);
  const supabase = await createSupabaseServerClient();
  if (!emailCodesEnabled()) {
    // Email codes are paused: create the account already verified, then sign straight in.
    const admin = createSupabaseAdminClient();
    if (!admin) loginRedirect("setup", "signup", next);
    const { error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name, phone } });
    if (createError) loginRedirect(createError.status === 422 || /already|exists|registered/i.test(createError.message) ? "signup" : "signup-failed", "signup", next);
    const { data: signedIn, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError || !signedIn.user) loginRedirect("signup-failed", "signup", next);
    await redirectForRole(signedIn.user.id, next);
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: name, phone }, emailRedirectTo: `${siteUrl}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}` },
  });
  if (error) loginRedirect(error.message.toLowerCase().includes("rate") || error.status === 429 ? "rate-limit" : error.status && error.status >= 500 ? "code-send-failed" : "signup", "signup", next);
  if (data.session && data.user) await redirectForRole(data.user.id, next);
  loginRedirect("code-sent", "verify", next, email);
}

/**
 * Password-free sign-in: emails a 6-digit code. New customers get an account on the spot, so a first order
 * needs only an email address (the checkout form collects name, phone and address).
 */
export async function sendEmailCodeAction(formData: FormData) {
  const next = nextFrom(formData);
  if (!emailCodesEnabled()) loginRedirect("codes-paused", "signin", next);
  if (!getSupabaseConfig()) loginRedirect("setup", "code", next);
  const email = emailFrom(formData);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) loginRedirect("email-invalid", "code", next, email);
  // Over the limit, still show the code screen: an earlier code may already be in the inbox.
  if (!(await withinRateLimit("email", email))) loginRedirect("rate-limit", "code-verify", next, email);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: `${siteUrl}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}` },
  });
  if (error) loginRedirect(sendFailure(error), "code", next, email);
  loginRedirect("email-code-sent", "code-verify", next, email);
}

/** Signs in (or finishes creating the account) with the 6-digit code from the email. */
export async function verifyEmailCodeAction(formData: FormData) {
  const next = nextFrom(formData);
  const email = emailFrom(formData);
  const code = codeFrom(formData);
  if (!email || code.length < 6) loginRedirect("code-invalid", "code-verify", next, email);
  if (!(await withinRateLimit("code", email))) loginRedirect("rate-limit", "code-verify", next, email);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.user) loginRedirect("code-invalid", "code-verify", next, email);
  await redirectForRole(data.user.id, next);
}

/** Confirms a new account with the 6-digit code from the sign-up email. */
export async function verifySignupAction(formData: FormData) {
  const next = nextFrom(formData);
  const email = emailFrom(formData);
  const code = codeFrom(formData);
  if (!email || code.length < 6) loginRedirect("code-invalid", "verify", next, email);
  if (!(await withinRateLimit("code", email))) loginRedirect("rate-limit", "verify", next, email);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.user) loginRedirect("code-invalid", "verify", next, email);
  await redirectForRole(data.user.id, next);
}

export async function resendSignupCodeAction(formData: FormData) {
  const next = nextFrom(formData);
  if (!emailCodesEnabled()) loginRedirect("codes-paused", "signin", next);
  const email = emailFrom(formData);
  if (!email) loginRedirect("invalid", "verify", next);
  if (!(await withinRateLimit("email", email))) loginRedirect("rate-limit", "verify", next, email);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: `${siteUrl}/auth/callback` } });
  loginRedirect(error ? sendFailure(error) : "code-resent", "verify", next, email);
}

/** Sends a password-reset email containing a 6-digit code (and a link, for email apps that show it). */
export async function forgotPasswordAction(formData: FormData) {
  const next = nextFrom(formData);
  if (!emailCodesEnabled()) loginRedirect("codes-paused", "forgot", next);
  const email = emailFrom(formData);
  if (!email) loginRedirect("invalid", "forgot", next);
  // Over the limit, show the same "reset sent" reply as usual so the form can't be used to probe accounts.
  if (!(await withinRateLimit("email", email))) loginRedirect("reset-sent", "reset", next, email);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl}/auth/callback?next=${encodeURIComponent("/login?mode=new-password")}` });
  // Same reply whether or not the account exists, so the form can't be used to check emails.
  // A missing account still shows "sent" (no account probing); only rate limits and mail-server failures are reported.
  loginRedirect(error && (error.status === 429 || (error.status ?? 0) >= 500 || error.message?.toLowerCase().includes("rate")) ? sendFailure(error) : "reset-sent", "reset", next, email);
}

/** Code + new password in one step. */
export async function resetPasswordAction(formData: FormData) {
  const next = nextFrom(formData);
  const email = emailFrom(formData);
  const code = codeFrom(formData);
  const password = String(formData.get("password") || "");
  if (password.length < 8) loginRedirect("password-short", "reset", next, email);
  if (!email || code.length < 6) loginRedirect("code-invalid", "reset", next, email);
  if (!(await withinRateLimit("code", email))) loginRedirect("rate-limit", "reset", next, email);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "recovery" });
  if (error || !data.user) loginRedirect("code-invalid", "reset", next, email);
  const { error: updateError } = await supabase.auth.updateUser({ password });
  if (updateError) loginRedirect("password-error", "reset", next, email);
  await redirectForRole(data.user.id, next);
}

/** After clicking the reset link in the email (already signed in by /auth/callback). */
export async function setNewPasswordAction(formData: FormData) {
  const password = String(formData.get("password") || "");
  if (password.length < 8) loginRedirect("password-short", "new-password");
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) loginRedirect("link-expired", "forgot");
  const { error } = await supabase.auth.updateUser({ password });
  if (error) loginRedirect("password-error", "new-password");
  await redirectForRole(user.id, null);
}

export async function signOutAction() {
  if (getSupabaseConfig()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
