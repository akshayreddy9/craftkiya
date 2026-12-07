"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";

function done(message: string): never {
  redirect(`/studio/coupons?message=${message}`);
}

const whole = (value: FormDataEntryValue | null) => {
  const text = String(value || "").trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number >= 0 ? number : NaN;
};
/** Date inputs are India dates: a coupon runs from 00:00 on its start day to 23:59 on its end day, IST. */
const istDate = (value: FormDataEntryValue | null, endOfDay: boolean) => {
  const text = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return new Date(`${text}T${endOfDay ? "23:59:59" : "00:00:00"}+05:30`).toISOString();
};

export async function createCoupon(formData: FormData) {
  const code = String(formData.get("code") || "").trim().toUpperCase();
  const kind = String(formData.get("kind") || "");
  const value = whole(formData.get("value"));
  const minSubtotal = whole(formData.get("minSubtotal")) ?? 0;
  const maxDiscount = whole(formData.get("maxDiscount"));
  const maxUses = whole(formData.get("maxUses"));
  const perCustomer = whole(formData.get("perCustomer")) ?? 1;
  const startsAt = istDate(formData.get("startsAt"), false);
  const endsAt = istDate(formData.get("endsAt"), true);
  const description = String(formData.get("description") || "").trim().slice(0, 200) || null;

  if (!/^[A-Z0-9_-]{3,30}$/.test(code) || !["percent", "flat"].includes(kind)) done("invalid");
  if (!value || Number.isNaN(value) || (kind === "percent" && value > 90)) done("invalid-value");
  if ([minSubtotal, maxDiscount, maxUses, perCustomer].some((number) => Number.isNaN(number)) || maxDiscount === 0 || maxUses === 0 || !perCustomer) done("invalid");
  if (startsAt && endsAt && endsAt < startsAt) done("invalid-dates");

  const { supabase } = await requireAdmin("/studio/coupons");
  const { error } = await supabase.from("coupons").insert({
    code, kind, value, description, min_subtotal: minSubtotal, max_discount: kind === "percent" ? maxDiscount : null,
    max_uses: maxUses, per_customer_limit: perCustomer, starts_at: startsAt, ends_at: endsAt,
  });
  if (error) done(error.code === "23505" ? "duplicate" : "error");
  revalidatePath("/studio/coupons");
  done("created");
}

export async function setCouponActive(formData: FormData) {
  const id = String(formData.get("id") || "");
  const active = formData.get("active") === "true";
  const { supabase } = await requireAdmin("/studio/coupons");
  const { error } = await supabase.from("coupons").update({ is_active: active }).eq("id", id);
  if (error) done("error");
  revalidatePath("/studio/coupons");
  done(active ? "enabled" : "disabled");
}
