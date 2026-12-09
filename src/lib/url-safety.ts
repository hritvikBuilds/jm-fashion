const DEFAULT_IMAGE_FALLBACK = "/images/products/mens-indigo-shirt.svg";
const PRODUCT_IMAGE_BUCKET_PREFIX = "/storage/v1/object/public/product-images/";

/**
 * Resolves the configured Supabase origin if present so stored product photos
 * can be verified against our own project bucket instead of arbitrary hosts.
 */
function getConfiguredSupabaseOrigin(): string | null {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!rawUrl || rawUrl.includes("your-project-id")) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.origin
      : null;
  } catch {
    return null;
  }
}

/**
 * Restricts post-login redirect targets to internal /admin routes to prevent
 * open redirects (for example, ?next=https://evil.test or ?next=//evil.test).
 */
export function sanitizeAdminNextPath(rawPath: string | null | undefined): string {
  if (!rawPath) return "/admin";
  const trimmed = rawPath.trim();

  if (
    !trimmed.startsWith("/admin") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return "/admin";
  }

  try {
    const parsed = new URL(trimmed, "https://jm-fashion.local");
    if (
      parsed.origin !== "https://jm-fashion.local" ||
      !parsed.pathname.startsWith("/admin")
    ) {
      return "/admin";
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return "/admin";
  }
}

/**
 * Permits only http(s) URLs for external links stored in database settings,
 * blocking javascript:, data:, vbscript:, and malformed schemes.
 */
export function sanitizeExternalHttpUrl(
  rawUrl: string | null | undefined,
  fallback: string
): string {
  if (!rawUrl) return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return fallback;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }

  return fallback;
}

/**
 * Checks whether an uploaded/stored product image URL comes from local product SVGs
 * or the Supabase public product-images bucket.
 */
export function isAllowedStoredImageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;

  if (trimmed.startsWith("/images/")) {
    return (
      !trimmed.startsWith("//") &&
      !trimmed.includes("..") &&
      !trimmed.includes("\\")
    );
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;

    const configuredOrigin = getConfiguredSupabaseOrigin();
    const hostMatches = configuredOrigin
      ? parsed.origin === configuredOrigin
      : parsed.hostname.endsWith(".supabase.co");

    return (
      hostMatches && parsed.pathname.startsWith(PRODUCT_IMAGE_BUCKET_PREFIX)
    );
  } catch {
    return false;
  }
}

/**
 * Sanitizes garment image URLs before passing to <Image>. Allows client blob:
 * previews only when explicitly enabled for the unsaved upload preview state.
 */
export function sanitizeImageSrc(
  rawSrc: string | null | undefined,
  options?: { allowBlob?: boolean; fallback?: string }
): string {
  const fallback = options?.fallback ?? DEFAULT_IMAGE_FALLBACK;
  if (!rawSrc) return fallback;
  const trimmed = rawSrc.trim();

  if (options?.allowBlob && trimmed.startsWith("blob:")) {
    return trimmed;
  }

  return isAllowedStoredImageUrl(trimmed) ? trimmed : fallback;
}
