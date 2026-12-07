"use server";

import { requireUser } from "@/lib/auth";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };

export type PhotoUploadRequest =
  | { kind: "checkout"; idempotencyKey: string; itemId: string; type: string }
  | { kind: "later"; orderItemId: string; type: string };
export type PhotoUploadTicket = { ok: true; path: string; token: string; alreadyUploaded?: boolean } | { ok: false; error: string };

/**
 * Hands the browser a one-time signed URL for uploading a customer photo into that customer's own folder of the
 * private bucket. The server picks the path, and the signed URL is created with the customer's session, so
 * storage RLS still applies. This lets the session cookie stay HttpOnly (the browser never needs it).
 */
export async function requestPhotoUpload(request: PhotoUploadRequest): Promise<PhotoUploadTicket> {
  const extension = extensions[request?.type];
  if (!extension) return { ok: false, error: "Choose a JPG, PNG, WEBP or HEIC photo." };
  const { supabase, user } = await requireUser(request?.kind === "later" ? "/account" : "/checkout");

  let path: string;
  if (request.kind === "checkout" && uuid.test(request.idempotencyKey) && uuid.test(request.itemId)) {
    path = `${user.id}/${request.idempotencyKey}/${request.itemId}.${extension}`;
  } else if (request.kind === "later" && uuid.test(request.orderItemId)) {
    path = `${user.id}/later/${request.orderItemId}-${crypto.randomUUID()}.${extension}`;
  } else {
    return { ok: false, error: "Please choose your photo again." };
  }

  const { data, error } = await supabase.storage.from("customer-reference-images").createSignedUploadUrl(path);
  if (error || !data) {
    // A retried checkout reuses the same path: the photo is already there, so carry on with it.
    if (request.kind === "checkout" && error && /exists|duplicate/i.test(error.message)) return { ok: true, path, token: "", alreadyUploaded: true };
    return { ok: false, error: "The upload couldn’t start. Please check your connection and try again." };
  }
  return { ok: true, path, token: data.token };
}
