import { isAllowedStoredImageUrl } from "@/lib/url-safety";

/**
 * Converts a local File, blob: preview URL, or existing Supabase image URL into
 * a compact WebP/JPEG data URL suitable for server-side Vision API analysis.
 */
export async function prepareImageDataUrlForBot(
  source: File | string,
  maxDimension = 768,
  quality = 0.78
): Promise<string | null> {
  if (typeof source === "string") {
    const trimmed = source.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith("data:image/")) {
      return trimmed.length <= 950_000 ? trimmed : null;
    }

    if (trimmed.startsWith("https://") && isAllowedStoredImageUrl(trimmed)) {
      return trimmed;
    }

    // Only convert local browser blob: previews or relative /images/... SVGs?
    if (!trimmed.startsWith("blob:")) {
      return null;
    }

    try {
      const response = await fetch(trimmed);
      const blob = await response.blob();
      const file = new File([blob], "garment.webp", {
        type: blob.type || "image/webp",
      });
      return prepareImageDataUrlForBot(file, maxDimension, quality);
    } catch {
      return null;
    }
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(source);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/webp", quality);
      if (dataUrl.startsWith("data:image/")) {
        resolve(dataUrl.length <= 950_000 ? dataUrl : null);
      } else {
        resolve(canvas.toDataURL("image/jpeg", quality));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };

    img.src = objectUrl;
  });
}
