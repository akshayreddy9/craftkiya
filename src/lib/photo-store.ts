"use client";

// Reference photos are too large for localStorage, so the cart keeps them in
// IndexedDB keyed by cart line id until checkout uploads them privately.
const dbName = "craftkiya-photos";
const storeName = "photos";

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(storeName, mode).objectStore(storeName));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export const savePhoto = (id: string, file: Blob) => run("readwrite", (store) => store.put(file, id));
export const getPhoto = async (id: string) => {
  try { return (await run<Blob | undefined>("readonly", (store) => store.get(id))) || null; } catch { return null; }
};
export const deletePhoto = (id: string) => run("readwrite", (store) => store.delete(id)).catch(() => undefined);
export const clearPhotos = () => run("readwrite", (store) => store.clear()).catch(() => undefined);

export const acceptedPhotoTypes = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const maxPhotoBytes = 12 * 1024 * 1024;

/** Below this on the short side, faces lose detail once threaded. */
export const minPhotoSide = 900;
export const lowResMessage = "This photo is quite small, so fine details may be lost. A larger original (straight from your phone’s gallery, not WhatsApp) works best. You can still use it.";

/** Resolves true when the photo is smaller than `minPhotoSide`. Formats the browser can’t decode (e.g. HEIC) resolve false. */
export function isLowResolution(file: Blob) {
  return new Promise<boolean>((resolve) => {
    const url = URL.createObjectURL(file);
    const probe = new window.Image();
    probe.onload = () => { resolve(Math.min(probe.naturalWidth, probe.naturalHeight) < minPhotoSide); URL.revokeObjectURL(url); };
    probe.onerror = () => { resolve(false); URL.revokeObjectURL(url); };
    probe.src = url;
  });
}

export function validatePhoto(file: File) {
  const type = file.type || (/\.(heic|heif)$/i.test(file.name) ? "image/heic" : "");
  if (!acceptedPhotoTypes.includes(type)) return "Choose a JPG, PNG, WEBP or HEIC photo.";
  if (file.size > maxPhotoBytes) return "Choose a photo smaller than 12 MB.";
  return "";
}

const isHeic = (file: File) => /^image\/hei[cf]$/i.test(file.type) || (!file.type && /\.(heic|heif)$/i.test(file.name));

/**
 * iPhone HEIC photos become JPEGs in the browser before anything else happens (audit CK-48), so the bag preview,
 * the low-resolution check and the studio all get an image they can open. The converter (~1 MB) is only loaded
 * when a HEIC photo is picked. If conversion fails, the original is kept and uploaded as before.
 */
export async function normalizePhoto(file: File): Promise<File> {
  if (!isHeic(file)) return file;
  try {
    const { default: heic2any } = await import("heic2any");
    const result = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
    const jpeg = Array.isArray(result) ? result[0] : result;
    return new File([jpeg], file.name.replace(/\.(heic|heif)$/i, "") + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}
