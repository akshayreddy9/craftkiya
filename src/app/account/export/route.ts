import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** "Download my data" (audit CK-34, DPDP Act 2023): everything the shop holds about the signed-in customer. */
export async function GET() {
  const { supabase, user } = await requireUser("/account?section=details");
  const [{ data: profile }, { data: orders }, { data: reviews }] = await Promise.all([
    supabase.from("profiles").select("display_name,phone,created_at").eq("id", user.id).maybeSingle(),
    supabase.from("orders")
      .select("order_number,status,payment_status,total_amount,created_at,contact_name,contact_email,contact_phone,shipping_address,gift_note,courier_name,courier_awb,order_items(product_title,variant_snapshot,unit_price,quantity,custom_notes,custom_reference_image_path,custom_artwork_approvals(approval_status,client_feedback,created_at))")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase.from("reviews").select("rating,review_text,occasion,customer_name,is_approved,created_at").eq("user_id", user.id),
  ]);
  const body = {
    exported_at: new Date().toISOString(),
    account: { email: user.email, phone: user.phone || null, created_at: user.created_at, ...profile },
    orders: orders || [],
    reviews: reviews || [],
    note: "Your uploaded photos are listed by file name. Ask us at craftkiya.support@gmail.com for copies of the images.",
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="craftkiya-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "private, no-store",
    },
  });
}
