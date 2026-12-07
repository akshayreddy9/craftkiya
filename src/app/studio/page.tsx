import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { markOrderPaidManually, requestReview, sendArtworkApprovalEmail, updateOrder, uploadArtworkPreview } from "@/app/studio/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { allowedNext } from "@/lib/order-rules";
import { notificationNames, type NotificationKind } from "@/lib/notify";
import { requireAdmin } from "@/lib/auth";
import { isEmailConfigured } from "@/lib/email";
import { orderStatuses, paymentNames, statusNames } from "@/lib/order-status";
import { money } from "@/lib/site";

export const metadata: Metadata = { title: "Orders" };

const messages: Record<string, [string, boolean?]> = {
  saved: ["Order updated."],
  "saved-emailed": ["Order updated and the customer was emailed their tracking details."],
  paid: ["Payment recorded. The order is confirmed."],
  "paid-invalid": ["Enter a payment reference (e.g. UPI transaction ID) to mark an order paid.", true],
  "proof-saved": ["Preview uploaded privately. The order moved to “Preview ready”."],
  "proof-emailed": ["Preview uploaded and the customer was emailed to approve it."],
  "proof-saved-no-email": ["Preview uploaded. Email isn’t configured, so let the customer know another way.", true],
  "proof-email-failed": ["Preview uploaded, but the email could not be sent.", true],
  "email-sent": ["Approval email sent."],
  "email-not-configured": ["Email isn’t configured. Add the SMTP settings (or Resend) to the server environment.", true],
  "proof-invalid": ["Proofs must be JPG, PNG or WEBP under 10 MB.", true],
  "status-jump": ["That status change skips a stage. Move the order one step at a time.", true],
  "status-unpaid": ["This order isn’t paid yet. Record the payment with “Mark paid” before moving it on.", true],
  "cancel-reason": ["Add a short reason to cancel an order.", true],
  "dispatch-awb": ["Add the courier tracking number (AWB) before marking an order dispatched.", true],
  "review-requested": ["Review request sent."],
  "review-not-delivered": ["Only delivered orders can be asked for a review.", true],
};

type Stats = { week: number; revenue: number; unpaid: number; waiting: number };
const dayMs = 86400000;
/** Dashboard figures (audit CK-31). Kept outside the component so the clock read isn't part of rendering. */
function dashboard(rows: { status: string; payment_status: string; total_amount: number; created_at: string; paid_at?: string | null }[], pendingProofs: { created_at: string }[]): Stats {
  const now = Date.now();
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  return {
    week: rows.filter((row) => now - new Date(row.created_at).getTime() < 7 * dayMs && row.status !== "cancelled").length,
    revenue: rows.filter((row) => row.payment_status === "paid" && new Date(row.paid_at || row.created_at) >= monthStart).reduce((sum, row) => sum + row.total_amount, 0),
    unpaid: rows.filter((row) => row.status === "pending_payment" && now - new Date(row.created_at).getTime() > 2 * dayMs).length,
    waiting: pendingProofs.filter((proof) => now - new Date(proof.created_at).getTime() > 3 * dayMs).length,
  };
}

type Approval = { id: string; approval_status: string; client_feedback: string | null; created_at: string; draft_image_path: string | null };
type Item = { id: string; product_title: string; variant_snapshot: Record<string, string> | null; unit_price: number; quantity: number; custom_reference_image_path: string | null; custom_notes: string | null; custom_artwork_approvals: Approval[] | null };
type Order = {
  id: string; order_number: string; status: string; payment_status: string; payment_provider: string | null; payment_id: string | null; total_amount: number; created_at: string;
  contact_name: string | null; contact_email: string | null; contact_phone: string | null; gift_note: string | null; shipping_address: Record<string, string> | null;
  coupon_code?: string | null; discount_amount?: number | null; gift_options?: { hidePrices?: boolean } | null;
  cancel_reason?: string | null; paid_at?: string | null;
  courier_awb: string | null; courier_name: string | null; tracking_url: string | null; shipment_status: string | null; order_items: Item[] | null;
};

const filters = [["active", "Needs attention"], ["pending_payment", "Awaiting payment"], ["confirmed", "To draft"], ["draft_prepared", "Awaiting approval"], ["preview_approved", "Ready to make"], ["in_production", "In production"], ["dispatched", "Dispatched"], ["delivered", "Delivered"], ["all", "All"]] as const;

/** Proofs unanswered for 3+ days get flagged so the studio sends a reminder (audit CK-49). */
function waitingLabel(createdAt: string) {
  const days = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400000);
  return days >= 3 ? ` for ${days} days: resend the approval email as a reminder` : "";
}

export default async function StudioOrdersPage({ searchParams }: { searchParams: Promise<{ message?: string; status?: string; q?: string }> }) {
  const { message, status = "active", q = "" } = await searchParams;
  const { supabase } = await requireAdmin();

  let query = supabase.from("orders")
    .select("*,order_items(id,product_title,variant_snapshot,unit_price,quantity,custom_reference_image_path,custom_notes,custom_artwork_approvals(id,approval_status,client_feedback,created_at,draft_image_path))")
    .order("created_at", { ascending: false })
    .limit(100);
  const search = q.trim().slice(0, 40);
  // Order number, email, phone or name (audit CK-31). Characters PostgREST treats as syntax are dropped.
  const term = search.replace(/[^a-zA-Z0-9@.+\- ]/g, "").trim().replace(/\s+/g, "*");
  const digits = search.replace(/\D/g, "").slice(-10);
  if (term) query = query.or([`order_number.ilike.*${term}*`, `contact_email.ilike.*${term}*`, `contact_name.ilike.*${term}*`, digits.length >= 4 ? `contact_phone.ilike.*${digits}*` : ""].filter(Boolean).join(","));
  else if (status === "active") query = query.in("status", ["pending_payment", "confirmed", "draft_prepared", "preview_approved", "in_production"]);
  else if (status !== "all" && (orderStatuses as readonly string[]).includes(status)) query = query.eq("status", status);

  const [{ data, error }, { data: counts }, { data: pendingProofs }] = await Promise.all([
    query,
    supabase.from("orders").select("status,payment_status,total_amount,created_at,paid_at").limit(5000),
    supabase.from("custom_artwork_approvals").select("created_at").eq("approval_status", "pending"),
  ]);
  const stats = dashboard(counts || [], pendingProofs || []);
  const orders = (data || []) as Order[];
  const countBy = (counts || []).reduce<Record<string, number>>((acc, row) => { acc[row.status] = (acc[row.status] || 0) + 1; return acc; }, {});
  const items = orders.flatMap((order) => order.order_items || []);
  const refPaths = items.map((item) => item.custom_reference_image_path).filter((path): path is string => Boolean(path));
  const proofPaths = items.flatMap((item) => (item.custom_artwork_approvals || []).map((approval) => approval.draft_image_path)).filter((path): path is string => Boolean(path));
  const [refs, proofs] = await Promise.all([
    refPaths.length ? supabase.storage.from("customer-reference-images").createSignedUrls(refPaths, 900) : { data: [] },
    proofPaths.length ? supabase.storage.from("approval-previews").createSignedUrls(proofPaths, 900) : { data: [] },
  ]);
  // Each order's "sent" log (audit CK-47). Empty until the Batch 6 migration is applied.
  const { data: notes } = orders.length ? await supabase.from("order_notifications").select("order_id,kind,ok,created_at").in("order_id", orders.map((order) => order.id)).order("created_at") : { data: [] };
  const sentLog = (notes || []).reduce<Record<string, { kind: NotificationKind; ok: boolean; created_at: string }[]>>((acc, note) => { (acc[note.order_id] ||= []).push(note); return acc; }, {});
  const signed = new Map([...(refs.data || []), ...(proofs.data || [])].filter((entry) => entry.path && entry.signedUrl).map((entry) => [entry.path as string, entry.signedUrl as string]));
  const returnTo = `/studio?status=${encodeURIComponent(status)}${search ? `&q=${encodeURIComponent(search)}` : ""}`;
  const notice = message ? messages[message] || ["That update could not be completed. Check the details and try again.", true] : null;
  const emailReady = isEmailConfigured();

  return <main className="studio-page">
    <div className="studio-heading"><div className="eyebrow">The maker’s desk</div><h1>Order pipeline</h1><p>Confirm payments, share proofs, track making and dispatch.</p></div>
    {notice && <p className={`auth-message${notice[1] ? " auth-error" : ""}`} role="status">{notice[0]}</p>}
    <div className="studio-stats">
      <div className="studio-stat"><strong>{stats.week}</strong><span>Orders in the last 7 days</span></div>
      <div className="studio-stat"><strong>{money(stats.revenue)}</strong><span>Paid this month</span></div>
      <Link className={`studio-stat${stats.unpaid ? " alert" : ""}`} href="/studio?status=pending_payment"><strong>{stats.unpaid}</strong><span>Unpaid for over 48 hours</span></Link>
      <Link className={`studio-stat${stats.waiting ? " alert" : ""}`} href="/studio?status=draft_prepared"><strong>{stats.waiting}</strong><span>Previews waiting over 3 days</span></Link>
    </div>
    <p className="studio-export"><a className="text-link" href="/studio/export?type=orders" download>Download orders (CSV)</a><a className="text-link" href="/studio/export?type=signups" download>Download reminder sign-ups (CSV)</a><Link className="text-link" href="/studio/activity">Activity log</Link></p>
    <div className="studio-toolbar"><nav className="filter-tabs" aria-label="Filter orders">{filters.map(([key, label]) => { const count = key === "all" ? undefined : key === "active" ? ["pending_payment", "confirmed", "draft_prepared", "preview_approved", "in_production"].reduce((sum, value) => sum + (countBy[value] || 0), 0) : countBy[key] || 0; return <Link key={key} href={`/studio?status=${key}`} className={status === key && !search ? "active" : ""}>{label}{count !== undefined && <span>{count}</span>}</Link>; })}</nav>
      <form className="studio-search" role="search"><input name="q" defaultValue={search} placeholder="Order no., email, phone or name" aria-label="Search orders" /><button className="button button-outline" type="submit">Search</button></form></div>

    {error ? <div className="empty-state">Orders could not be loaded. Confirm all Supabase migrations have been applied.</div> : orders.length ? <div className="studio-orders">
      {orders.map((order) => {
        const address = order.shipping_address || {};
        return <article className="studio-order" key={order.id}>
          <div className="studio-order-top">
            <div><span className="order-id">{order.order_number} · {new Date(order.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span><strong>{order.contact_name || "Customer"}</strong><span className="muted">{order.contact_email}{order.contact_phone ? ` · ${order.contact_phone}` : ""}</span></div>
            <div className="studio-order-money"><strong>{money(order.total_amount)}</strong><span className={`status-pill payment-${order.payment_status}`}>{paymentNames[order.payment_status] || order.payment_status}{order.payment_provider ? ` · ${order.payment_provider}` : ""}</span></div>
          </div>
          <div className="studio-order-details"><p><strong>Ship to:</strong> {[address.line1, address.line2, address.landmark, address.city, address.state, address.pincode].filter(Boolean).join(", ") || "—"}</p>{order.gift_note && <p><strong>Gift note:</strong> {order.gift_note}</p>}{order.gift_options?.hidePrices && <p><strong>Gift:</strong> leave prices out of the parcel.</p>}{order.coupon_code && <p><strong>Coupon:</strong> {order.coupon_code} (−{money(order.discount_amount || 0)})</p>}{order.shipment_status && <p><strong>Courier status:</strong> {order.shipment_status}</p>}{order.status === "cancelled" && order.cancel_reason && <p className="cancel-reason"><strong>Cancelled:</strong> {order.cancel_reason}</p>}{sentLog[order.id]?.length ? <p className="sent-log"><strong>Emails:</strong> {sentLog[order.id].map((note, index) => <span key={index} className={note.ok ? "" : "failed"}>{notificationNames[note.kind] || note.kind} {new Date(note.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} {note.ok ? "✓" : "✗ failed"}</span>)}</p> : null}</div>
          {order.payment_status !== "paid" && <form action={markOrderPaidManually} className="studio-inline-form"><input type="hidden" name="orderId" value={order.id} /><input type="hidden" name="returnTo" value={returnTo} /><input name="reference" placeholder="UPI / bank reference" maxLength={120} aria-label="Payment reference" required /><ConfirmButton className="button button-outline" message={`Mark ${order.order_number} as paid (${money(order.total_amount)})? Only do this once the money is in the bank.`}>Mark paid (offline)</ConfirmButton></form>}
          <form action={updateOrder} className="studio-order-form">
            <input type="hidden" name="orderId" value={order.id} /><input type="hidden" name="returnTo" value={returnTo} />
            <div className="studio-controls studio-controls-4">
              <label><span>Progress</span><select name="status" defaultValue={order.status}>{orderStatuses.filter((value) => value === order.status || (allowedNext[order.status] || []).includes(value)).map((value) => <option value={value} key={value}>{statusNames[value]}</option>)}</select></label>
              <label><span>Courier AWB</span><input name="courierAwb" defaultValue={order.courier_awb || ""} maxLength={100} placeholder="Tracking number" /></label>
              <label><span>Courier</span><input name="courierName" defaultValue={order.courier_name || ""} maxLength={80} placeholder="Delhivery" /></label>
              <label><span>Tracking link</span><input name="trackingUrl" type="url" defaultValue={order.tracking_url || ""} maxLength={300} placeholder="https://…" /></label>
            </div>
            {order.status !== "cancelled" && (allowedNext[order.status] || []).includes("cancelled") && <label className="studio-cancel"><span>Cancel reason (only needed to cancel)</span><input name="cancelReason" maxLength={300} placeholder="e.g. Customer asked to cancel before payment" /></label>}
            <div className="studio-form-foot"><label className="check-row"><input type="checkbox" name="notify" defaultChecked disabled={!emailReady} /> Email the customer when marked dispatched or delivered</label><button className="button" type="submit">Save order</button></div>
          </form>
          {order.status === "delivered" && <form action={requestReview} className="studio-inline-form"><input type="hidden" name="orderId" value={order.id} /><input type="hidden" name="returnTo" value={returnTo} /><button className="button button-outline" type="submit" disabled={!emailReady}>Ask for a review</button><span className="muted">Emails the customer a link to review their portrait.</span></form>}
          {order.order_items?.map((item) => {
            const approvals = [...(item.custom_artwork_approvals || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
            const latest = approvals[0];
            const reference = item.custom_reference_image_path ? signed.get(item.custom_reference_image_path) : undefined;
            return <div className="studio-item" key={item.id}>
              <div className="studio-item-grid">
                <div className="studio-ref">{reference ? <a href={reference} target="_blank" rel="noreferrer" title="Open full-size customer photo"><Image src={reference} alt={`Customer reference for ${item.product_title}`} fill sizes="96px" unoptimized /></a> : <span>Waiting for customer photo</span>}</div>
                <div>
                  <strong>{item.product_title}</strong>
                  <p className="muted">{[item.variant_snapshot?.dimension, item.variant_snapshot?.frame_finish, item.variant_snapshot?.string_density].filter(Boolean).join(" · ")} · {money(item.unit_price)}{item.quantity > 1 ? ` × ${item.quantity}` : ""}</p>
                  {item.custom_notes && <p className="studio-notes">{item.custom_notes}</p>}
                  {latest && <p className={`approval-state approval-${latest.approval_status}`}>Latest proof: {latest.approval_status === "pending" ? `awaiting customer${waitingLabel(latest.created_at)}` : latest.approval_status === "approved" ? "approved ✓" : "edit requested"}{latest.client_feedback ? ` — “${latest.client_feedback}”` : ""}{latest.draft_image_path && signed.get(latest.draft_image_path) ? <> · <a className="text-link" href={signed.get(latest.draft_image_path)} target="_blank" rel="noreferrer">view</a></> : null}</p>}
                  {approvals.length > 1 && <details className="earlier-drafts"><summary>Proof history ({approvals.length})</summary>{approvals.slice(1).map((approval) => <p key={approval.id} className="muted">{new Date(approval.created_at).toLocaleDateString("en-IN")} · {approval.approval_status}{approval.client_feedback ? ` — “${approval.client_feedback}”` : ""}</p>)}</details>}
                </div>
              </div>
              <div className="studio-item-actions">
                <form action={uploadArtworkPreview}><input type="hidden" name="orderItemId" value={item.id} /><input type="hidden" name="returnTo" value={returnTo} /><input type="file" name="proof" accept="image/jpeg,image/png,image/webp" required aria-label={`Preview proof for ${item.product_title}`} /><label className="check-row"><input type="checkbox" name="notify" defaultChecked={emailReady} disabled={!emailReady} /> Email customer</label><button className="button" type="submit">Upload proof</button></form>
                <form action={sendArtworkApprovalEmail}><input type="hidden" name="orderItemId" value={item.id} /><input type="hidden" name="returnTo" value={returnTo} /><button className="button button-outline" type="submit" disabled={latest?.approval_status !== "pending" || !emailReady}>Resend approval email</button></form>
              </div>
            </div>;
          })}
        </article>;
      })}
    </div> : <div className="empty-state" style={{ marginTop: 22 }}>{search ? "No orders match that search." : "Nothing here right now."}</div>}
  </main>;
}
