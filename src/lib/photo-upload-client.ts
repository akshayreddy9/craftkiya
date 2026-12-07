"use client";

import { requestPhotoUpload, type PhotoUploadRequest } from "@/app/uploads/actions";
import { createSupabasePublicClient } from "@/lib/supabase/public";

/** Uploads a customer photo through a server-issued signed URL. Returns the storage path, or throws a readable error. */
export async function uploadCustomerPhoto(file: Blob, request: PhotoUploadRequest): Promise<string> {
  const ticket = await requestPhotoUpload(request);
  if (!ticket.ok) throw new Error(ticket.error);
  if (ticket.alreadyUploaded) return ticket.path;
  const client = createSupabasePublicClient();
  if (!client) throw new Error("Uploads aren’t available right now. Please try again shortly.");
  const { error } = await client.storage.from("customer-reference-images").uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: request.type });
  if (error && !/exists|duplicate/i.test(error.message)) throw new Error("A photo upload failed. Please check your connection and try again.");
  return ticket.path;
}
