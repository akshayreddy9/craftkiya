import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Quotes a CSV cell and stops spreadsheet apps running it as a formula (=, +, -, @ at the start). */
function cell(value: unknown) {
  let text = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
const csv = (rows: unknown[][]) => rows.map((row) => row.map(cell).join(",")).join("\r\n");

/** Studio CSV downloads (audit CK-31): orders, or festival-reminder sign-ups. Admin with 2FA only. */
export async function GET(request: Request) {
  const type = new URL(request.url).searchParams.get("type") === "signups" ? "signups" : "orders";
  const { supabase } = await requireAdmin("/studio");
  let rows: unknown[][];
  if (type === "signups") {
    const { data, error } = await supabase.from("marketing_signups").select("email,phone,channels,source,consented_at,unsubscribed_at").order("created_at", { ascending: false }).limit(10000);
    if (error) return new Response("Sign-ups aren't available yet. Apply the Batch 5 database migration first.", { status: 503 });
    rows = [["Email", "Phone", "Channels", "Source", "Consented at", "Unsubscribed at"], ...(data || []).map((row) => [row.email, row.phone, (row.channels || []).join(" "), row.source, row.consented_at, row.unsubscribed_at])];
  } else {
    const { data, error } = await supabase.from("orders").select("*,order_items(product_title,quantity,unit_price)").order("created_at", { ascending: false }).limit(10000);
    if (error) return new Response("Orders could not be loaded.", { status: 500 });
    rows = [["Order", "Placed", "Status", "Payment", "Provider", "Subtotal", "Discount", "Coupon", "Total", "Paid at", "Name", "Email", "Phone", "City", "State", "Pincode", "Items", "Courier", "AWB", "Cancel reason"],
      ...(data || []).map((order) => [order.order_number, order.created_at, order.status, order.payment_status, order.payment_provider, order.subtotal_amount, order.discount_amount ?? 0, order.coupon_code ?? "", order.total_amount, order.paid_at,
        order.contact_name, order.contact_email, order.contact_phone, order.shipping_address?.city, order.shipping_address?.state, order.shipping_address?.pincode,
        (order.order_items || []).map((item: { product_title: string; quantity: number; unit_price: number }) => `${item.product_title} x${item.quantity} @ ${item.unit_price}`).join("; "),
        order.courier_name, order.courier_awb, order.cancel_reason ?? ""])];
  }
  return new Response(`\uFEFF${csv(rows)}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="craftkiya-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
