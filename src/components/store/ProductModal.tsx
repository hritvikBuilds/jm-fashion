"use client";

import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Dialog } from "@astryxdesign/core/Dialog";
import { MapPin, MessageCircle, Share2, Check, X, ZoomIn, ZoomOut } from "lucide-react";
import { GarmentImage } from "@/components/GarmentImage";
import { getInStockVariants } from "@/lib/stock-utils";
import {
  buildWhatsAppReserveUrl,
  formatINR,
  SHOP_INFO,
} from "@/lib/store-config";
import type { Product } from "@/lib/types";

interface ProductModalProps {
  product: Product | null;
  whatsappNumber: string;
  onClose: () => void;
}

export function ProductModal({
  product,
  whatsappNumber,
  onClose,
}: ProductModalProps) {
  const inStockVariants = product ? getInStockVariants(product) : [];
  const [selectedSize, setSelectedSize] = useState<string | null>(
    inStockVariants[0]?.size_label ?? null
  );
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  if (!product) return null;

  const images =
    product.images.length > 0
      ? product.images
      : ["/images/products/mens-indigo-shirt.svg"];
  const currentImg = images[activeImageIdx] ?? images[0];
  const activeSize =
    selectedSize && inStockVariants.some((v) => v.size_label === selectedSize)
      ? selectedSize
      : inStockVariants[0]?.size_label ?? null;

  const selectedVariant = inStockVariants.find(
    (v) => v.size_label === activeSize
  );

  const reserveUrl = buildWhatsAppReserveUrl({
    whatsappNumber,
    productName: product.name,
    sku: product.sku,
    price: product.selling_price,
    selectedSize: activeSize,
  });

  const handleWhatsAppClick = () => {
    fetch("/api/whatsapp-click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id }),
    }).catch(() => {});
  };

  const handleShare = async () => {
    const shareText = `Check out "${product.name}" (${formatINR(product.selling_price)}) at JM Fashion Clothing, Mahavir Chowk, Gurugram. SKU: ${product.sku}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${product.name} — JM Fashion`,
          text: shareText,
          url: window.location.href,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    await navigator.clipboard?.writeText(`${shareText}\n${window.location.href}`);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  };

  return (
    <Dialog
      isOpen={Boolean(product)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={840}
      maxHeight="90dvh"
      padding={0}
      purpose="info"
    >
      <div className="relative bg-ivory text-espresso overflow-y-auto max-h-[88dvh]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product view"
          className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-card border border-espresso/15 text-espresso flex items-center justify-center hover:bg-espresso hover:text-ivory transition-colors"
        >
          <X className="w-4 h-4 shrink-0" strokeWidth={1.5} />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-2">
          {/* Image Gallery with Tap Zoom */}
          <div className="bg-sand p-4 sm:p-6 flex flex-col gap-2.5 sm:gap-3">
            <div className="relative aspect-[5/4] sm:aspect-[4/5] max-h-[240px] sm:max-h-none rounded-xl overflow-hidden bg-card border border-espresso/10">
              <GarmentImage
                src={currentImg}
                alt={product.name}
                sizes="(max-width: 768px) 100vw, 420px"
                onClick={() => setZoomed((z) => !z)}
                className={`object-cover cursor-zoom-in transition-transform duration-200 ${
                  zoomed ? "scale-150 cursor-zoom-out" : "scale-100"
                }`}
              />
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-espresso/88 text-ivory text-xs font-medium"
              >
                {zoomed ? (
                  <>
                    <ZoomOut className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} /> Reset
                  </>
                ) : (
                  <>
                    <ZoomIn className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} /> Zoom fabric
                  </>
                )}
              </button>
            </div>

            {images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar">
                {images.map((img, i) => (
                  <button
                    key={img + i}
                    type="button"
                    onClick={() => {
                      setActiveImageIdx(i);
                      setZoomed(false);
                    }}
                    className={`relative w-16 h-16 rounded-lg overflow-hidden border-2 shrink-0 ${
                      i === activeImageIdx
                        ? "border-espresso"
                        : "border-transparent opacity-70"
                    }`}
                  >
                    <GarmentImage
                      src={img}
                      alt={`${product.name} angle ${i + 1}`}
                      sizes="64px"
                      className="object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Info & WhatsApp Reserve */}
          <div className="p-4 sm:p-8 flex flex-col justify-between gap-4 sm:gap-6">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-muted pr-8 sm:pr-8">
                <span>
                  {product.gender === "men"
                    ? "Men's wear"
                    : product.gender === "women"
                    ? "Women's wear"
                    : "Unisex"}{" "}
                  / {product.category}
                </span>
                <span className="font-medium text-espresso tabular-nums">
                  {product.sku}
                </span>
              </div>

              <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold text-espresso leading-tight">
                {product.name}
              </h2>

              <div className="mt-3 flex flex-wrap items-baseline gap-3">
                <span className="text-2xl sm:text-3xl font-semibold text-espresso tabular-nums">
                  {formatINR(product.selling_price)}
                </span>
                {product.mrp && product.mrp > product.selling_price && (
                  <>
                    <span className="text-sm text-muted line-through tabular-nums">
                      MRP {formatINR(product.mrp)}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blush text-espresso tabular-nums">
                      Save {formatINR(product.mrp - product.selling_price)}
                    </span>
                  </>
                )}
              </div>

              <p className="mt-4 text-sm text-cocoa leading-relaxed">
                {product.description ||
                  "Wholesale-direct ready-made garment available at JM Fashion Clothing, Main Mahavir Chowk, Gurugram."}
              </p>

              {/* Hairline Specification Table */}
              <div className="mt-5 border-t border-espresso/12 divide-y divide-espresso/10 text-sm">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-muted">Fabric</span>
                  <span className="font-medium text-espresso">{product.fabric}</span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-muted">Shade</span>
                  <span className="font-medium text-espresso">{product.color}</span>
                </div>
              </div>

              {/* Live Broken-Size Selector */}
              <div className="mt-5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-espresso">
                    Available sizes right now
                  </span>
                  {selectedVariant && (
                    <span className="font-medium text-terracotta tabular-nums">
                      {selectedVariant.stock_qty === 1
                        ? "Only 1 piece in this size"
                        : `${selectedVariant.stock_qty} pieces available`}
                    </span>
                  )}
                </div>

                {inStockVariants.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {inStockVariants.map((variant) => {
                      const isSelected = variant.size_label === activeSize;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => setSelectedSize(variant.size_label)}
                          className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors ${
                            isSelected
                              ? "bg-espresso text-ivory border-espresso"
                              : "bg-card text-espresso border-espresso/20 hover:border-espresso/50"
                          }`}
                        >
                          <span>{variant.size_label}</span>
                          <span
                            className={`ml-1.5 text-xs tabular-nums ${
                              isSelected ? "text-blush" : "text-muted"
                            }`}
                          >
                            ({variant.stock_qty})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-terracotta">
                    Sold out at the counter. Message us on WhatsApp to ask about similar lots.
                  </p>
                )}

                <p className="mt-2 text-xs text-muted">
                  Wholesale-lot stock: only listed sizes are physically on the rack today.
                </p>
              </div>
            </div>

            <div className="sticky bottom-0 bg-ivory/96 backdrop-blur-xs pt-3 pb-3 -mx-4 px-4 border-t border-espresso/12 sm:static sm:bg-transparent sm:p-0 sm:m-0 sm:pt-4 flex flex-col gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex-1 min-w-0">
                  <Button
                    label={
                      activeSize
                        ? activeSize.length > 4
                          ? `Reserve ${activeSize}`
                          : `Reserve ${activeSize} on WhatsApp`
                        : "Ask on WhatsApp"
                    }
                    variant="primary"
                    size="lg"
                    width="100%"
                    href={reserveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleWhatsAppClick}
                    icon={<MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
                  />
                </div>

                <Button
                  label={copiedShare ? "Copied" : "Share garment"}
                  variant="secondary"
                  size="lg"
                  isIconOnly
                  onClick={handleShare}
                  icon={
                    copiedShare ? (
                      <Check className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                    ) : (
                      <Share2 className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                    )
                  }
                />
              </div>

              <div className="flex items-center gap-2 text-xs text-cocoa">
                <MapPin className="w-4 h-4 shrink-0 text-muted" strokeWidth={1.5} />
                <span>
                  Try and pick up at {SHOP_INFO.shortAddress}, or request local Gurugram delivery.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
