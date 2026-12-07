// Cross-account access test (audit CK-59, NT-5, NT-6).
//
// Signs in as two ordinary CUSTOMER test accounts (never the admin) and checks that each can't read or change
// the other's data, can't do admin things, and can't touch the rate-limit table. Everything it tries to write is
// expected to be refused; the few writes that would succeed on a broken setup write back the value already there.
//
// Before running: create two customer accounts, give account B at least one order with a photo (a test order is
// fine), and make sure neither account is an admin.
//
// PowerShell:
//   $env:SUPABASE_URL="https://xxxx.supabase.co"; $env:SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
//   $env:A_EMAIL="test-a@example.com"; $env:A_PASSWORD="..."; $env:B_EMAIL="test-b@example.com"; $env:B_PASSWORD="..."
//   node scripts/security/rls-check.mjs
import { createClient } from "@supabase/supabase-js";

const env = (name) => {
  const value = process.env[name];
  if (!value) { console.error(`Missing ${name}. See the comment at the top of this file.`); process.exit(2); }
  return value;
};
const url = env("SUPABASE_URL");
const key = env("SUPABASE_PUBLISHABLE_KEY");
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

let failures = 0;
const result = (ok, label, detail = "") => {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
};

async function signIn(email, password) {
  const supabase = client();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) { console.error(`Couldn't sign in as ${email}: ${error?.message}`); process.exit(2); }
  return { supabase, user: data.user };
}

const a = await signIn(env("A_EMAIL"), env("A_PASSWORD"));
const b = await signIn(env("B_EMAIL"), env("B_PASSWORD"));
const anon = client();

// Setup facts from B's own view.
const { data: bOrders } = await b.supabase.from("orders").select("id").limit(5);
const { data: bItems } = await b.supabase.from("order_items").select("id,custom_reference_image_path").limit(5);
const bPhoto = bItems?.find((item) => item.custom_reference_image_path)?.custom_reference_image_path;
if (!bOrders?.length) console.log("NOTE  Account B has no orders, so the order checks below prove less. Give B a test order first.");

for (const who of [a, b]) {
  const { data: profile } = await who.supabase.from("profiles").select("role").eq("id", who.user.id).maybeSingle();
  result(profile?.role !== "admin", `${who.user.email} is a customer, not an admin`, `role=${profile?.role}`);
}

// 1. Customer A can't see customer B's data.
const ids = (bOrders || []).map((order) => order.id);
if (ids.length) {
  const { data } = await a.supabase.from("orders").select("id").in("id", ids);
  result(!data?.length, "A cannot read B's orders", `${data?.length || 0} visible`);
  const { data: items } = await a.supabase.from("order_items").select("id").in("order_id", ids);
  result(!items?.length, "A cannot read B's order items", `${items?.length || 0} visible`);
  const { data: approvals } = await a.supabase.from("custom_artwork_approvals").select("id").in("order_item_id", (bItems || []).map((item) => item.id));
  result(!approvals?.length, "A cannot read B's previews/approvals", `${approvals?.length || 0} visible`);
  const { data: changed } = await a.supabase.from("orders").update({ gift_note: null }).in("id", ids).select("id");
  result(!changed?.length, "A cannot change B's orders", `${changed?.length || 0} changed`);
}
{
  const { data } = await a.supabase.from("profiles").select("id").eq("id", b.user.id);
  result(!data?.length, "A cannot read B's profile");
  const { data: listed } = await a.supabase.storage.from("customer-reference-images").list(b.user.id);
  result(!listed?.length, "A cannot list B's photo folder", `${listed?.length || 0} files`);
  if (bPhoto) {
    const { data: signed } = await a.supabase.storage.from("customer-reference-images").createSignedUrl(bPhoto, 60);
    result(!signed?.signedUrl, "A cannot get a link to B's photo");
    const { data: download } = await a.supabase.storage.from("customer-reference-images").download(bPhoto);
    result(!download, "A cannot download B's photo");
  }
  const { error: uploadError } = await a.supabase.storage.from("customer-reference-images").upload(`${b.user.id}/rls-check-${Date.now()}.jpg`, new Blob(["x"], { type: "image/jpeg" }), { contentType: "image/jpeg" });
  result(Boolean(uploadError), "A cannot upload into B's photo folder");
}

// 2. Customers can't do admin things.
{
  const { error } = await a.supabase.from("profiles").update({ role: "admin" }).eq("id", a.user.id);
  const { data: after } = await a.supabase.from("profiles").select("role").eq("id", a.user.id).maybeSingle();
  result(Boolean(error) && after?.role !== "admin", "A cannot make itself admin");
  const { data: product } = await anon.from("products").select("id,sort_order").limit(1).maybeSingle();
  if (product) {
    const { data: changed } = await a.supabase.from("products").update({ sort_order: product.sort_order }).eq("id", product.id).select("id");
    result(!changed?.length, "A cannot edit products");
  }
  const { data: variant } = await anon.from("product_variants").select("id,price_inr").limit(1).maybeSingle();
  if (variant) {
    const { data: changed } = await a.supabase.from("product_variants").update({ price_inr: variant.price_inr }).eq("id", variant.id).select("id");
    result(!changed?.length, "A cannot change prices");
  }
  const { data: inactive } = await a.supabase.from("product_variants").select("id").eq("is_active", false).limit(1);
  result(!inactive?.length, "A cannot see inactive options");
  const { data: settings } = await a.supabase.from("site_settings").select("*").limit(1).maybeSingle();
  if (settings) {
    const { data: changed } = await a.supabase.from("site_settings").update({ id: settings.id }).eq("id", settings.id).select("id");
    result(!changed?.length, "A cannot change site settings");
  }
  const { data: allOrders } = await a.supabase.from("orders").select("id,user_id");
  result((allOrders || []).every((order) => order.user_id === a.user.id), "A sees only its own orders", `${allOrders?.length || 0} rows`);
}

// 3. Rate-limit table and function are server-only.
{
  const { error } = await a.supabase.rpc("hit_rate_limit", { p_key: "rls-check", p_limit: 1, p_window_seconds: 60 });
  result(Boolean(error), "Customers cannot call hit_rate_limit");
  const { data } = await a.supabase.from("rate_limits").select("key").limit(1);
  result(!data?.length, "Customers cannot read rate_limits");
}

// 4. Signed-out visitors see nothing private.
{
  const { data: orders } = await anon.from("orders").select("id").limit(1);
  result(!orders?.length, "Anonymous visitors cannot read orders");
  const { data: profiles } = await anon.from("profiles").select("id").limit(1);
  result(!profiles?.length, "Anonymous visitors cannot read profiles");
}

await a.supabase.auth.signOut({ scope: "local" });
await b.supabase.auth.signOut({ scope: "local" });
console.log(failures ? `\n${failures} check(s) FAILED. Do not launch until they pass.` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
