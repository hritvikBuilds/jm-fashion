import Image from "next/image";
import { sanitizeImageSrc } from "@/lib/url-safety";

interface GarmentImageProps {
  src: string;
  alt: string;
  sizes?: string;
  className?: string;
  draggable?: boolean;
  allowBlob?: boolean;
  onClick?: () => void;
}

export function GarmentImage({
  src,
  alt,
  sizes = "(max-width: 768px) 50vw, 320px",
  className = "object-cover",
  draggable,
  allowBlob = false,
  onClick,
}: GarmentImageProps) {
  const safeSrc = sanitizeImageSrc(src, { allowBlob });
  const skipOptimization =
    safeSrc.endsWith(".svg") ||
    safeSrc.startsWith("blob:");

  return (
    <Image
      src={safeSrc}
      alt={alt}
      fill
      sizes={sizes}
      unoptimized={skipOptimization}
      draggable={draggable}
      onClick={onClick}
      className={className}
    />
  );
}
