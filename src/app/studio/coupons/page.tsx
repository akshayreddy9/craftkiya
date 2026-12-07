import type { Metadata } from "next";
import { createCoupon, setCouponActive } from "@/app/studio/coupons/actions";
import { requireAdmin } from "@/lib/auth";
import { money } from "@/lib/site";

export const metadata: Metadata = { title: "Coupons" };

const messages: Record<string, [string, boolean?]> = {
  created: ["Coupon created. Customers can use it at checkout straight away."],
  enabled: ["Coupon switched on."],
  disabled: ["Coupon switched off. Orders that already used it keep their discount."],
  duplicate: ["A coupon with that code already exists.", true],
  invalid: ["Codes are 3–30 letters, numbers, - or _. Check the numbers you entered.", true],
  "invalid-value": ["Enter a discount above zero. Percentage coupons can be at most 90%.", true],
  "invalid-dates": ["The end date must be on or after the start date.", true],
  error: ["That change could not be saved. If this is the first coupon, make sure the coupons migration has been run.", true],
};

type Coupon = {
  id: string; code: string; description: string | null; kind: "percent" | "flat"; value: number; min_subtotal: number; max_discount: number | null;
  starts_at: string | null; ends_at: string | null; max_uses: number | null; per_customer_limit: number; uses: number; is_active: boolean;
};

const day = (value: string | null) => value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "";

function state(coupon: Coupon) {
  const now = Date.now();
  return !coupon.is_active ? "Off"
    : coupon.ends_at && new Date(coupon.ends_at).getTime() < now ? "Expired"
    : coupon.starts_at && new Date(coupon.starts_at).getTime() > now ? "Scheduled"
    : coupon.max_uses !== null && coupon.uses >= coupon.max_uses ? "Used up" : "Live";
}

export default async function StudioCouponsPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const { message } = await searchParams;
  const { supabase } = await requireAdmin("/studio/coupons");
  const { data, error } = await supabase.from("coupons")
    .select("id,code,description,kind,value,min_subtotal,max_discount,starts_at,ends_at,max_uses,per_customer_limit,uses,is_active")
    .order("created_at", { ascending: false })
    .limit(200);
  const coupons = (data || []) as Coupon[];
  const notice = message ? messages[message] : undefined;

  return <main className="studio-page">
    <div className="studio-heading"><div className="eyebrow">Offers</div><h1>Coupons</h1><p>Customers type a code at checkout. The discount is worked out on the server from these rules, and always leaves at least ₹1 to pay online.</p></div>
    {notice && <p className={`auth-message${notice[1] ? " auth-error" : ""}`} role="status">{notice[0]}</p>}

    <details className="studio-card coupon-create" open={!coupons.length}>
      <summary>New coupon</summary>
      <form action={createCoupon} className="coupon-form">
        <div className="field"><label htmlFor="cp-code">Code</label><input id="cp-code" name="code" required pattern="[A-Za-z0-9_\-]{3,30}" maxLength={30} placeholder="DIWALI10" autoCapitalize="characters" /></div>
        <div className="field"><label htmlFor="cp-kind">Type</label><select id="cp-kind" name="kind" defaultValue="percent"><option value="percent">Percentage off</option><option value="flat">Flat ₹ off</option></select></div>
        <div className="field"><label htmlFor="cp-value">Amount <span>(% or ₹)</span></label><input id="cp-value" name="value" type="number" min={1} max={100000} required /></div>
        <div className="field"><label htmlFor="cp-max">Max discount ₹ <span>(percentage only, optional)</span></label><input id="cp-max" name="maxDiscount" type="number" min={1} /></div>
        <div className="field"><label htmlFor="cp-min">Minimum order ₹</label><input id="cp-min" name="minSubtotal" type="number" min={0} defaultValue={0} /></div>
        <div className="field"><label htmlFor="cp-uses">Total uses <span>(blank = unlimited)</span></label><input id="cp-uses" name="maxUses" type="number" min={1} /></div>
        <div className="field"><label htmlFor="cp-per">Uses per customer</label><input id="cp-per" name="perCustomer" type="number" min={1} defaultValue={1} required /></div>
        <div className="field"><label htmlFor="cp-start">Starts <span>(optional)</span></label><input id="cp-start" name="startsAt" type="date" /></div>
        <div className="field"><label htmlFor="cp-end">Ends <span>(optional, inclusive)</span></label><input id="cp-end" name="endsAt" type="date" /></div>
        <div className="field coupon-form-wide"><label htmlFor="cp-desc">Note for the team <span>(optional, not shown to customers)</span></label><input id="cp-desc" name="description" maxLength={200} placeholder="Instagram Diwali post" /></div>
        <button className="button button-clay" type="submit">Create coupon</button>
      </form>
    </details>

    {error ? <div className="empty-state">Coupons aren’t set up in the database yet. Run <code>supabase/migrations/202612090001_coupons.sql</code>.</div>
      : !coupons.length ? <div className="empty-state">No coupons yet.</div>
      : <div className="table-scroll"><table className="studio-table">
        <thead><tr><th>Code</th><th>Discount</th><th>Rules</th><th>Dates</th><th>Used</th><th>Status</th><th /></tr></thead>
        <tbody>{coupons.map((coupon) => <tr key={coupon.id}>
          <td><strong>{coupon.code}</strong>{coupon.description && <small className="coupon-note">{coupon.description}</small>}</td>
          <td>{coupon.kind === "percent" ? `${coupon.value}%${coupon.max_discount ? ` (max ${money(coupon.max_discount)})` : ""}` : money(coupon.value)}</td>
          <td>{coupon.min_subtotal ? `Min ${money(coupon.min_subtotal)}` : "Any order"} · {coupon.per_customer_limit}× per customer</td>
          <td>{coupon.starts_at || coupon.ends_at ? `${day(coupon.starts_at) || "Now"} – ${day(coupon.ends_at) || "no end"}` : "Always"}</td>
          <td>{coupon.uses}{coupon.max_uses !== null ? ` / ${coupon.max_uses}` : ""}</td>
          <td><span className="status-pill">{state(coupon)}</span></td>
          <td><form action={setCouponActive}><input type="hidden" name="id" value={coupon.id} /><input type="hidden" name="active" value={String(!coupon.is_active)} /><button className="button button-outline" type="submit">{coupon.is_active ? "Switch off" : "Switch on"}</button></form></td>
        </tr>)}</tbody>
      </table></div>}
  </main>;
}
