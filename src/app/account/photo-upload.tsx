"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { attachReferencePhoto } from "@/app/account/actions";
import { uploadCustomerPhoto } from "@/lib/photo-upload-client";
import { normalizePhoto, validatePhoto } from "@/lib/photo-store";

const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };

/** Upload the reference photo for a "customize later" order line, straight to the private bucket. */
export function PhotoUpload({ orderItemId, replace = false }: { orderItemId: string; userId?: string; replace?: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const upload = async (picked?: File) => {
    if (!picked) return;
    const problem = validatePhoto(picked);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError("");
    try {
      const file = await normalizePhoto(picked);
      const type = file.type || "image/heic";
      const path = await uploadCustomerPhoto(file, { kind: "later", orderItemId, type: extensions[type] ? type : "image/jpeg" });
      const result = await attachReferencePhoto(orderItemId, path);
      if (!result.ok) throw new Error(result.error);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return <div className={replace ? "photo-replace" : "photo-needed"}>
    {replace
      ? <p className="fine-print align-left">Found a better photo? You can change it until your preview is ready.</p>
      : <p><strong>We need your photo to begin.</strong> Upload a clear, well-lit photo and our artist will start your digital preview.</p>}
    <button className={replace ? "text-link" : "button button-clay"} type="button" onClick={() => inputRef.current?.click()} disabled={busy}><Camera size={16} /> {busy ? "Uploading…" : replace ? "Change photo" : "Upload your photo"}</button>
    <input ref={inputRef} type="file" hidden accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" onChange={(event) => upload(event.target.files?.[0])} />
    {error && <p className="form-status error" role="alert">{error}</p>}
  </div>;
}
