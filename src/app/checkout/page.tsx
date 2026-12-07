import type { Metadata } from "next";
import { CheckoutForm } from "@/app/checkout/checkout-form";
import { requireUser } from "@/lib/auth";
import { getProducts } from "@/lib/catalog";
import { paymentsEnabled } from "@/lib/orders";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { getSettings, phoneDigits, whatsappLink } from "@/lib/settings";

/** Adds working days (Mon–Sat; the studio and couriers work Saturdays) to today, in India time. */
function addWorkingDays(days: number) {
  const date = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  for (let added = 0; added < days;) { date.setDate(date.getDate() + 1); if (date.getDay() !== 0) added++; }
  return date;
}
const shortDate = (date: Date) => date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  if (!getSupabaseConfig()) return <main className="checkout-page"><div className="setup-card">Checkout needs Supabase. Connect the project and run the migrations described in <code>README.md</code>.</div></main>;
  const { supabase, user } = await requireUser("/checkout");
  const [{ data: profile }, products, settings] = await Promise.all([
    supabase.from("profiles").select("display_name,phone").eq("id", user.id).maybeSingle(),
    getProducts(),
    getSettings(),
  ]);
  // Preview 2–3 days + making 5–7 days after approval + 2–6 days in transit (same figures as the shipping policy).
  const deliveryEstimate = `${shortDate(addWorkingDays(9))} – ${shortDate(addWorkingDays(16))}`;
  const helpHref = phoneDigits(settings.whatsapp).length >= 10 ? whatsappLink(settings) : "";
  // Current server-side prices; the database recalculates them again when the order is placed.
  const prices = Object.fromEntries(products.flatMap((product) => product.variants.filter((variant) => variant.id).map((variant) => [variant.id as string, variant.priceInr])));
  return <main className="checkout-page">
    <div className="checkout-heading"><div className="eyebrow">Almost there</div><h1>Checkout</h1></div>
    <CheckoutForm userId={user.id} email={user.email || ""} defaultName={profile?.display_name || ""} defaultPhone={profile?.phone || user.phone || ""} prices={prices} paymentsEnabled={paymentsEnabled()} deliveryEstimate={deliveryEstimate} helpHref={helpHref} />
  </main>;
}
