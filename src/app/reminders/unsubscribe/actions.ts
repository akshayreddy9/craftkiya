"use server";

import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One-click stop from the link in a reminder email. The random token is the only key; no sign-in needed. */
export async function unsubscribe(formData: FormData) {
  const token = String(formData.get("token") || "");
  if (!uuid.test(token)) redirect("/reminders/unsubscribe?status=invalid");
  const admin = createSupabaseAdminClient();
  if (!admin) redirect("/reminders/unsubscribe?status=error");
  const { error } = await admin.from("marketing_signups").update({ unsubscribed_at: new Date().toISOString() }).eq("unsubscribe_token", token).is("unsubscribed_at", null);
  redirect(`/reminders/unsubscribe?status=${error ? "error" : "done"}`);
}
