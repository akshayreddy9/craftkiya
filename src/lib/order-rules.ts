/**
 * Which status changes the Studio allows (audit CK-30). Each stage can move one step forward or back,
 * plus cancel before dispatch. Confirming or moving further needs a paid order (use "Mark paid" for offline payments).
 */
export const allowedNext: Record<string, string[]> = {
  pending_payment: ["confirmed", "cancelled"],
  confirmed: ["draft_prepared", "pending_payment", "cancelled"],
  draft_prepared: ["preview_approved", "confirmed", "cancelled"],
  preview_approved: ["in_production", "draft_prepared", "cancelled"],
  in_production: ["dispatched", "preview_approved", "cancelled"],
  dispatched: ["delivered", "in_production"],
  delivered: ["dispatched"],
  cancelled: [],
};

const needsPayment = new Set(["confirmed", "draft_prepared", "preview_approved", "in_production", "dispatched", "delivered"]);

/** Returns an error code for the Studio message list, or null when the change is fine. */
export function statusChangeError(from: string, to: string, paymentStatus: string) {
  if (from === to) return null;
  if (!(allowedNext[from] || []).includes(to)) return "status-jump";
  if (needsPayment.has(to) && paymentStatus !== "paid") return "status-unpaid";
  return null;
}
