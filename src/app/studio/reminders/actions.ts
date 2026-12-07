"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { emails, isEmailConfigured, sendEmail } from "@/lib/email";
import { landingPages } from "@/lib/landing-pages";
import { absoluteUrl } from "@/lib/site";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Sent per click, so one send stays well inside the server's time limit. Click again to continue. */
const batchSize = 150;

function done(message: string, extra = ""): never {
  redirect(`/studio/reminders?message=${message}${extra}`);
}

/** Emails a gifting reminder to everyone who opted in by email and hasn't had this campaign yet (audit CK-46). */
export async function sendReminderCampaign(formData: FormData) {
  const campaign = String(formData.get("campaign") || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 80);
  const subject = String(formData.get("subject") || "").trim().slice(0, 120);
  const message = String(formData.get("message") || "").trim().slice(0, 2000);
  const pagePath = String(formData.get("page") || "/gifts");
  const linkLabel = String(formData.get("linkLabel") || "").trim().slice(0, 40) || "See gift ideas";
  const allowed = new Set(["/gifts", ...landingPages.map((page) => `/${page.section}/${page.slug}`)]);
  if (campaign.length < 2 || subject.length < 3 || message.length < 10 || !allowed.has(pagePath)) done("invalid");
  if (!isEmailConfigured()) done("no-email");
  await requireAdmin("/studio/reminders");
  // Sign-ups and the send log are server-only tables; the admin check above guards this.
  const admin = createSupabaseAdminClient();
  if (!admin) done("no-server-key");

  const [{ data: signups, error }, { data: sent }] = await Promise.all([
    admin.from("marketing_signups").select("id,email,unsubscribe_token").is("unsubscribed_at", null).not("email", "is", null).contains("channels", ["email"]).limit(5000),
    admin.from("reminder_sends").select("signup_id").eq("campaign", campaign).limit(10000),
  ]);
  if (error) done("not-ready");
  const already = new Set((sent || []).map((row) => row.signup_id as string));
  const queue = (signups || []).filter((row) => !already.has(row.id as string));
  const batch = queue.slice(0, batchSize);
  let ok = 0;
  for (const row of batch) {
    const unsubscribeUrl = absoluteUrl(`/reminders/unsubscribe?token=${row.unsubscribe_token}`);
    const delivered = await sendEmail({ to: row.email as string, ...emails.reminder({ subject, message, link: absoluteUrl(pagePath), linkLabel, unsubscribeUrl }) });
    await admin.from("reminder_sends").insert({ campaign, signup_id: row.id, ok: delivered });
    if (delivered) ok += 1;
  }
  revalidatePath("/studio/reminders");
  done("sent", `&count=${ok}&left=${Math.max(0, queue.length - batch.length)}&campaign=${encodeURIComponent(campaign)}`);
}

/** For WhatsApp sign-ups who reply STOP. */
export async function markUnsubscribed(formData: FormData) {
  const id = String(formData.get("id") || "");
  const { supabase } = await requireAdmin("/studio/reminders");
  if (id) await supabase.from("marketing_signups").update({ unsubscribed_at: new Date().toISOString() }).eq("id", id).is("unsubscribed_at", null);
  revalidatePath("/studio/reminders");
  done("unsubscribed");
}
