"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/auth";
import { withinRateLimit } from "@/lib/rate-limit";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { adminEmail, emails, sendEmail } from "@/lib/email";
import { sendOrderEmail } from "@/lib/notify";

const imageExtensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function respondToArtworkApproval(formData: FormData) {
  const approvalId = String(formData.get("approvalId") || "");
  const decision = String(formData.get("decision") || "");
  const feedback = String(formData.get("feedback") || "").trim().slice(0, 1000);
  if (!approvalId || !["approved", "rejected"].includes(decision)) redirect("/account?message=approval-error");
  if (decision === "rejected" && !feedback) redirect("/account?message=feedback-needed");

  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("custom_artwork_approvals")
    .update({ approval_status: decision, client_feedback: feedback || null, approved_at: new Date().toISOString() })
    .eq("id", approvalId)
    .eq("approval_status", "pending")
    .select("id");

  if (error || !data?.length) redirect("/account?message=approval-error");

  // Tell the customer what happens next, and the studio that a reply came in (audit CK-47). Best effort.
  const { data: approval } = await supabase.from("custom_artwork_approvals")
    .select("order_items(product_title,order_id,orders(order_number,contact_name,contact_email))").eq("id", approvalId).maybeSingle();
  const item = (approval?.order_items || null) as unknown as { product_title: string; order_id: string; orders: { order_number: string; contact_name: string | null; contact_email: string | null } | null } | null;
  if (item?.orders) {
    const approved = decision === "approved";
    const customer = item.orders.contact_name || "Customer";
    await Promise.all([
      approved && item.orders.contact_email ? sendOrderEmail(item.order_id, "preview_approved", item.orders.contact_email, emails.previewApproved({ name: customer, orderNumber: item.orders.order_number, productTitle: item.product_title })) : Promise.resolve(false),
      sendEmail({ to: adminEmail(), ...emails.adminApprovalResponse({ orderNumber: item.orders.order_number, productTitle: item.product_title, customer, approved, feedback: feedback || null }) }),
    ]);
  }
  revalidatePath("/account");
  revalidatePath("/studio");
  redirect(`/account?message=${decision === "approved" ? "approval-saved" : "edit-requested"}`);
}

export async function submitReview(formData: FormData) {
  const orderItemId = String(formData.get("orderItemId") || "");
  const rating = Number(formData.get("rating"));
  const text = String(formData.get("reviewText") || "").trim().slice(0, 1200);
  const occasion = String(formData.get("occasion") || "").trim().slice(0, 60);
  const consent = formData.get("photoConsent") === "on";
  const includeOriginal = formData.get("includeOriginal") === "on";
  const photo = formData.get("afterPhoto");
  if (!orderItemId || !Number.isInteger(rating) || rating < 1 || rating > 5 || text.length < 10) redirect("/account?message=review-invalid");

  const { supabase, user } = await requireUser();
  // RLS limits this to the customer's own delivered order items.
  const { data: item } = await supabase.from("order_items")
    .select("id,custom_reference_image_path,product_variant_id,variant_snapshot,orders!inner(status,contact_name)")
    .eq("id", orderItemId).maybeSingle();
  const order = (item?.orders as unknown as { status: string; contact_name: string | null } | null) || null;
  if (!item || order?.status !== "delivered") redirect("/account?message=review-error");

  const slug = (item.variant_snapshot as { product_slug?: string } | null)?.product_slug;
  const { data: product } = slug ? await supabase.from("products").select("id").eq("slug", slug).maybeSingle() : { data: null };
  if (!product) redirect("/account?message=review-error");

  let afterPath: string | null = null;
  let beforePath: string | null = null;
  const uploaded: string[] = [];
  if (consent && photo instanceof File && photo.size) {
    const extension = imageExtensions[photo.type];
    if (!extension || photo.size > 6 * 1024 * 1024) redirect("/account?message=review-photo");
    afterPath = `${user.id}/${item.id}/after-${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from("review-photos").upload(afterPath, photo, { contentType: photo.type });
    if (error) redirect("/account?message=review-error");
    uploaded.push(afterPath);
  }
  if (consent && includeOriginal && item.custom_reference_image_path) {
    const { data: original } = await supabase.storage.from("customer-reference-images").download(item.custom_reference_image_path);
    const extension = original ? imageExtensions[original.type] : undefined;
    if (original && extension && original.size <= 6 * 1024 * 1024) {
      beforePath = `${user.id}/${item.id}/before-${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from("review-photos").upload(beforePath, original, { contentType: original.type });
      if (error) beforePath = null; else uploaded.push(beforePath);
    }
  }

  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  const fullName = (profile?.display_name || order?.contact_name || "").trim();
  const [first, ...rest] = fullName.split(/\s+/);
  const customerName = first ? `${first}${rest.length ? ` ${rest[rest.length - 1][0]}.` : ""}` : "Craftkiya customer";

  const { error } = await supabase.from("reviews").insert({
    user_id: user.id, product_id: product.id, order_item_id: item.id, rating, review_text: text, occasion: occasion || null,
    customer_name: customerName, photo_consent: consent, after_image_path: afterPath, before_image_path: beforePath,
  });
  if (error) {
    if (uploaded.length) await supabase.storage.from("review-photos").remove(uploaded);
    redirect("/account?message=review-error");
  }
  revalidatePath("/account");
  revalidatePath("/studio/reviews");
  redirect("/account?message=review-saved");
}

/** "Customize later": link a photo the customer just uploaded to their own order line. */
export async function attachReferencePhoto(orderItemId: string, path: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof orderItemId !== "string" || typeof path !== "string" || !orderItemId || !path || path.length > 300) return { ok: false, error: "Please choose your photo again." };
  const { supabase, user } = await requireUser();
  if (!path.startsWith(`${user.id}/`)) return { ok: false, error: "Please choose your photo again." };
  const { data: before } = await supabase.from("order_items").select("custom_reference_image_path").eq("id", orderItemId).maybeSingle();
  const { error } = await supabase.rpc("attach_reference_photo", { p_order_item_id: orderItemId, p_path: path });
  if (error) return { ok: false, error: error.message.includes("not_allowed") ? "This order’s artwork has already started, so the photo can’t be changed here. Please contact us." : "We couldn’t save your photo. Please try again." };
  // Replaced photo (audit CK-48): remove the old file so only the photo in use is kept.
  const previous = before?.custom_reference_image_path as string | null | undefined;
  if (previous && previous !== path && previous.startsWith(`${user.id}/`)) await createSupabaseAdminClient()?.storage.from("customer-reference-images").remove([previous]);
  revalidatePath("/account");
  revalidatePath("/studio");
  return { ok: true };
}

export async function updateProfile(formData: FormData) {
  const name = String(formData.get("name") || "").trim().slice(0, 100);
  const phone = String(formData.get("phone") || "").replace(/[\s-]/g, "").slice(0, 16);
  if (!name || (phone && !/^\+?[0-9]{10,13}$/.test(phone))) redirect("/account?section=details&message=profile-invalid");
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("profiles").update({ display_name: name, phone: phone || null }).eq("id", user.id);
  if (error) redirect("/account?section=details&message=profile-invalid");
  revalidatePath("/account");
  redirect("/account?section=details&message=profile-saved");
}

/**
 * Changing the password needs the current one (audit CK-26), so a hijacked or left-open session can't lock the
 * owner out. The current password is checked by signing in on a throw-away client, and the new password is saved
 * through that fresh session. Afterwards every other session (other devices and the throw-away one) is signed out.
 */
export async function changePassword(formData: FormData) {
  const current = String(formData.get("current") || "");
  const password = String(formData.get("password") || "");
  const confirm = String(formData.get("confirm") || "");
  if (password.length < 8 || password.length > 72) redirect("/account?section=details&message=password-short");
  if (password !== confirm) redirect("/account?section=details&message=password-mismatch");
  const { supabase, user } = await requireUser();
  const hasPassword = (user.app_metadata?.providers as string[] | undefined)?.includes("email") ?? true;
  if (!hasPassword || !user.email) redirect("/account?section=details&message=password-error");
  if (!current) redirect("/account?section=details&message=password-current");
  if (!(await withinRateLimit("password", user.id))) redirect("/account?section=details&message=password-rate-limit");

  const config = getSupabaseConfig();
  if (!config) redirect("/account?section=details&message=password-error");
  const checker = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: check, error: checkError } = await checker.auth.signInWithPassword({ email: user.email, password: current });
  if (checkError || check.user?.id !== user.id) redirect("/account?section=details&message=password-current");

  // Save through the just-verified session: Supabase's "require reauthentication" setting refuses password
  // changes from sessions older than 24 hours, and this one is seconds old.
  const { error } = await checker.auth.updateUser({ password });
  if (error) {
    await checker.auth.signOut({ scope: "local" });
    redirect(`/account?section=details&message=${error.code === "same_password" ? "password-same" : "password-error"}`);
  }
  // Signs out every other session, including the temporary one used above; this device stays signed in.
  await supabase.auth.signOut({ scope: "others" });
  redirect("/account?section=details&message=password-saved");
}

/**
 * Self-service account deletion (audit CK-34, DPDP Act 2023). Accounts with orders are kept, because order and
 * invoice records must be retained under tax law; those customers are asked to email us so we can remove their
 * photos and personal details by hand. Accounts without orders are deleted at once, with their uploaded photos.
 */
export async function deleteAccount(formData: FormData) {
  if (String(formData.get("confirm") || "").trim().toUpperCase() !== "DELETE") redirect("/account?section=details&message=delete-confirm");
  const { supabase, user } = await requireUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role === "admin") redirect("/account?section=details&message=delete-admin");
  const { count } = await supabase.from("orders").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  if (count === null || count > 0) redirect("/account?section=details&message=delete-has-orders");
  const admin = createSupabaseAdminClient();
  if (!admin) redirect("/account?section=details&message=delete-error");

  // Photos uploaded before ordering live under "<user id>/..." in the private bucket.
  const bucket = admin.storage.from("customer-reference-images");
  const { data: folders } = await bucket.list(user.id, { limit: 1000 });
  const paths: string[] = [];
  for (const entry of folders || []) {
    if (entry.id) { paths.push(`${user.id}/${entry.name}`); continue; }
    const { data: files } = await bucket.list(`${user.id}/${entry.name}`, { limit: 1000 });
    paths.push(...(files || []).map((file) => `${user.id}/${entry.name}/${file.name}`));
  }
  if (paths.length) await bucket.remove(paths);
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) redirect("/account?section=details&message=delete-error");
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?message=account-deleted");
}
