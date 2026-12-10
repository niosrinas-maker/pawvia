export const MAX_IMAGE_RAW_BYTES = 10 * 1024 * 1024; // 10 MB before compression
export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB bucket limit
export const MAX_MODEL_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB cap

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_IMAGE_EXT = new Set(["jpg", "jpeg", "png", "webp"]);

const ALLOWED_MODEL_MIME = new Set([
  "model/gltf-binary",
  "model/gltf+json",
  "application/octet-stream",
  "",
]);
const ALLOWED_MODEL_EXT = new Set(["glb", "gltf"]);

export function getFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  return parts.length > 1 ? (parts[parts.length - 1] ?? "") : "";
}

export function validateImageUpload(
  file: { name: string; type: string; size: number },
  phase: "raw" | "compressed" = "raw",
): { ok: true } | { ok: false; error: string } {
  const ext = getFileExtension(file.name);
  if (!ALLOWED_IMAGE_EXT.has(ext)) {
    return { ok: false, error: "Only JPG, PNG, and WebP images are supported." };
  }
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    return { ok: false, error: `Unsupported image MIME type (${file.type || "unknown"}).` };
  }
  const limit = phase === "raw" ? MAX_IMAGE_RAW_BYTES : MAX_IMAGE_UPLOAD_BYTES;
  if (file.size <= 0 || file.size > limit) {
    const mb = Math.round(limit / (1024 * 1024));
    return { ok: false, error: `Image must be smaller than ${mb} MB.` };
  }
  return { ok: true };
}

export function validateModelUpload(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; ext: "glb" | "gltf" } | { ok: false; error: string } {
  const ext = getFileExtension(file.name);
  if (!ALLOWED_MODEL_EXT.has(ext)) {
    return { ok: false, error: "Only .glb or .gltf 3D models are supported." };
  }
  if (!ALLOWED_MODEL_MIME.has(file.type)) {
    return { ok: false, error: `Unsupported 3D model MIME type (${file.type}).` };
  }
  if (file.size <= 0 || file.size > MAX_MODEL_UPLOAD_BYTES) {
    return { ok: false, error: "3D model must be 15 MB or smaller." };
  }
  return { ok: true, ext: ext as "glb" | "gltf" };
}
