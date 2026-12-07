import "server-only";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type NotificationKind = "order_placed" | "order_paid" | "preview_ready" | "preview_approved" | "dispatched" | "delivered" | "review_request";

export const notificationNames: Record<NotificationKind, string> = {
  order_placed: "Order placed", order_paid: "Payment received", preview_ready: "Preview ready", preview_approved: "Preview approved",
  dispatched: "Dispatched", delivered: "Delivered", review_request: "Review request",
};

/**
 * Sends a customer email about an order and records it in the order's "sent" log (audit CK-47).
 * Logging is best effort: before the Batch 6 migration, or without the server key, the email still goes out.
 */
export async function sendOrderEmail(orderId: string, kind: NotificationKind, to: string, message: { subject: string; html: string }) {
  const ok = await sendEmail({ to, ...message });
  if (isEmailConfigured()) {
    await createSupabaseAdminClient()?.from("order_notifications").insert({ order_id: orderId, kind, recipient: to.slice(0, 254), ok });
  }
  return ok;
}
