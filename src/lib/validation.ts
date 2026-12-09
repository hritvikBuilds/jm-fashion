const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_UPLOAD_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const MAX_RAW_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_COMPRESSED_IMAGE_BYTES = 2 * 1024 * 1024;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

/**
 * Validates that a candidate image upload is a raster image (JPEG, PNG, or WebP)
 * within size limits, blocking active-content formats like SVG or HTML.
 */
export function validateRasterImageFile(
  file: File,
  maxBytes = MAX_RAW_IMAGE_BYTES
): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_UPLOAD_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      error: "Only JPG, PNG, and WebP photos are allowed.",
    };
  }

  if (file.size <= 0 || file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `Image must be between 1 byte and ${limitMb} MB.`,
    };
  }

  return { ok: true };
}

export function cleanBoundedText(
  value: unknown,
  maxLength: number
): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

export function normalizeWhatsappDigits(rawValue: unknown): string | null {
  if (typeof rawValue !== "string") return null;
  const digits = rawValue.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return digits;
}
