import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function requireUser(next = "/account") {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { supabase, user };
}

/** Signed-in admin whose session has not (yet) passed the second factor. Only the /mfa screen uses this. */
export async function requireAdminRole(next = "/studio") {
  const { supabase, user } = await requireUser(next);
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") redirect("/account");
  return { supabase, user };
}

/**
 * Every studio page and Server Action calls this. Besides the admin role it requires an `aal2` session
 * (password + authenticator code), so a stolen password or a password-only session can't reach the studio.
 */
export async function requireAdmin(next = "/studio") {
  const { supabase, user } = await requireAdminRole(next);
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") redirect(`/mfa?next=${encodeURIComponent(next)}`);
  return { supabase, user };
}
