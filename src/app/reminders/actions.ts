"use server";

import { withinRateLimit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { reminderConsentText } from "@/lib/reminders";

export type ReminderState = { status: "idle" | "done" | "error"; message: string };

const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Festival-reminder sign-up from the footer (audit CK-46). Nothing is stored without the consent tick. */
export async function joinReminders(_previous: ReminderState, formData: FormData): Promise<ReminderState> {
  // Bots fill every field; people never see this one.
  if (String(formData.get("company") || "")) return { status: "done", message: "Thank you. You’re on the list." };
  const email = String(formData.get("email") || "").trim().toLowerCase().slice(0, 254);
  const digits = String(formData.get("phone") || "").replace(/[\s()-]/g, "");
  const phone = digits ? (digits.startsWith("+") ? digits : `+91${digits.replace(/^0/, "")}`) : "";
  if (formData.get("consent") !== "on") return { status: "error", message: "Please tick the box to agree to reminders." };
  if (!email && !phone) return { status: "error", message: "Enter an email address or a WhatsApp number." };
  if (email && !emailPattern.test(email)) return { status: "error", message: "That email address doesn’t look right." };
  if (phone && !/^\+[0-9]{10,13}$/.test(phone)) return { status: "error", message: "Enter a 10-digit mobile number." };
  if (!(await withinRateLimit("reminders"))) return { status: "error", message: "Too many attempts. Please try again later." };

  const admin = createSupabaseAdminClient();
  if (!admin) return { status: "error", message: "Sign-ups are not open yet. Please message us on WhatsApp." };
  const row = { email: email || null, phone: phone || null, channels: [email && "email", phone && "whatsapp"].filter(Boolean), source: "footer", consent_text: reminderConsentText, consented_at: new Date().toISOString(), unsubscribed_at: null };
  const { error } = await admin.from("marketing_signups").insert(row);
  if (error?.code === "23505") {
    // Already signed up: renew the consent instead of failing on the unique email or phone.
    await (email ? admin.from("marketing_signups").update(row).eq("email", email) : admin.from("marketing_signups").update(row).eq("phone", phone));
  } else if (error) return { status: "error", message: "We couldn’t save that just now. Please try again." };
  return { status: "done", message: "Thank you. We’ll remind you before the next big gifting date." };
}
