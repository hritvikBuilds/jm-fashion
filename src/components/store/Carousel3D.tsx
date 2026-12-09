"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { GarmentImage } from "@/components/GarmentImage";
import { getInStockVariants, getTotalStock } from "@/lib/stock-utils";
import { formatINR } from "@/lib/store-config";
import type { Product } from "@/lib/types";

interface Carousel3DProps {
  products: Product[];
  onSelectProduct: (product: Product) => void;
  isModalOpen?: boolean;
}

const AUTOPLAY_INTERVAL_MS = 3400;

export function Carousel3D({
  products,
  onSelectProduct,
  isModalOpen = false,
}: Carousel3DProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(false);
  const [centerTilt, setCenterTilt] = useState({ rx: 0, ry: 0 });
  const pointerSwipeStartX = useRef<number | null>(null);
  const didSwipeRef = useRef(false);
  const prefersReducedMotion = useReducedMotion();

  const count = products.length;
  const safeIndex = count > 0 ? ((activeIndex % count) + count) % count : 0;

  useEffect(() => {
    const updateViewport = () => {
      setIsCompactViewport(window.innerWidth < 640);
    };
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev + 1) % count);
  }, [count]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goPrev, goNext]);

  const autoplayActive =
    count > 1 && !isPaused && !isHovered && !isModalOpen && !prefersReducedMotion;

  useEffect(() => {
    if (!autoplayActive) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, AUTOPLAY_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [autoplayActive, count]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerSwipeStartX.current = e.clientX;
    didSwipeRef.current = false;
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerSwipeStartX.current === null) return;
    const dx = e.clientX - pointerSwipeStartX.current;
    pointerSwipeStartX.current = null;

    if (Math.abs(dx) >= 12) {
      didSwipeRef.current = true;
    }

    if (dx < -38) {
      goNext();
    } else if (dx > 38) {
      goPrev();
    }
  };

  const handleCenterPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setCenterTilt({
      rx: Number((-py * 8).toFixed(2)),
      ry: Number((px * 10).toFixed(2)),
    });
  };

  if (count === 0) {
    return (
      <div className="rounded-2xl border border-espresso/12 bg-sand/70 p-8 text-center text-sm text-cocoa">
        No featured outfits selected yet. Mark products as &ldquo;Feature in 3D&rdquo; inside Admin.
      </div>
    );
  }

  // Responsive arc spacing so side cards stay visibly angled on 360px-390px phones
  const stepX = isCompactViewport ? 142 : 228;

  return (
    <div
      className="relative w-full select-none"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setCenterTilt({ rx: 0, ry: 0 });
      }}
    >
      {/* Enlarged 3D Perspective Stage */}
      <div
        className="relative h-[425px] sm:h-[535px] flex items-center justify-center overflow-hidden touch-pan-y cursor-grab active:cursor-grabbing"
        style={{ perspective: isCompactViewport ? 1150 : 1450 }}
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={() => {
          pointerSwipeStartX.current = null;
        }}
      >
        {products.map((product, index) => {
          let offset = index - safeIndex;
          if (offset > count / 2) offset -= count;
          if (offset < -count / 2) offset += count;

          const absOffset = Math.abs(offset);
          if (absOffset > 2) return null;

          const isCenter = offset === 0;
          const inStockVariants = getInStockVariants(product);
          const totalStock = getTotalStock(product);
          const discountPct =
            product.mrp && product.mrp > product.selling_price
              ? Math.round(
                  ((product.mrp - product.selling_price) / product.mrp) * 100
                )
              : null;

          const translateX = offset * stepX;
          const translateZ = isCenter ? (isCompactViewport ? 60 : 85) : -95 * absOffset;
          const rotateY = isCenter ? centerTilt.ry : offset * -24;
          const rotateX = isCenter ? centerTilt.rx : 0;
          const scale = isCenter
            ? 1
            : absOffset === 1
            ? isCompactViewport
              ? 0.82
              : 0.87
            : 0.68;
          const opacity = isCenter ? 1 : absOffset === 1 ? 0.88 : 0.45;
          const zIndex = 30 - absOffset * 10;

          return (
            <motion.div
              key={product.id}
              initial={false}
              animate={{
                x: translateX,
                z: translateZ,
                rotateY,
                rotateX,
                scale,
                opacity,
              }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.01 }
                  : {
                      type: "spring",
                      stiffness: 220,
                      damping: 26,
                      mass: 0.9,
                    }
              }
              style={{
                zIndex,
                transformStyle: "preserve-3d",
              }}
              onPointerMove={isCenter ? handleCenterPointerMove : undefined}
              onPointerLeave={
                isCenter ? () => setCenterTilt({ rx: 0, ry: 0 }) : undefined
              }
              onClick={() => {
                if (didSwipeRef.current) {
                  didSwipeRef.current = false;
                  return;
                }
                if (isCenter) {
                  onSelectProduct(product);
                } else {
                  setActiveIndex(index);
                }
              }}
              className={`absolute w-[232px] sm:w-[310px] rounded-2xl overflow-hidden bg-card border transition-shadow duration-200 cursor-pointer ${
                isCenter
                  ? "border-espresso/25 shadow-stage"
                  : "border-espresso/12 shadow-sm"
              }`}
            >
              {/* Garment Image Area */}
              <div className="relative h-[238px] sm:h-[310px] bg-sand overflow-hidden">
                <GarmentImage
                  src={
                    product.images[0] || "/images/products/mens-indigo-shirt.svg"
                  }
                  alt={product.name}
                  sizes="(max-width: 640px) 232px, 310px"
                  className="object-cover"
                  draggable={false}
                />

                {totalStock > 0 && totalStock <= 2 && (
                  <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-terracotta text-ivory pointer-events-none tabular-nums">
                    Only {totalStock} left
                  </span>
                )}

                {discountPct && (
                  <span className="absolute bottom-3 left-3 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-card/95 text-terracotta border border-espresso/10 tabular-nums">
                    {discountPct}% off
                  </span>
                )}
              </div>

              {/* Card Details */}
              <div className="p-3.5 sm:p-5 bg-card">
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span className="truncate">{product.category}</span>
                  <span className="tabular-nums shrink-0">{product.sku}</span>
                </div>

                <h3 className="mt-1 font-serif text-base sm:text-xl font-semibold text-espresso leading-snug line-clamp-1">
                  {product.name}
                </h3>

                <div className="mt-1.5 sm:mt-2 flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg sm:text-xl font-semibold text-espresso tabular-nums">
                      {formatINR(product.selling_price)}
                    </span>
                    {product.mrp && product.mrp > product.selling_price && (
                      <span className="text-xs text-muted line-through tabular-nums">
                        {formatINR(product.mrp)}
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] sm:text-xs text-cocoa truncate">
                    {product.fabric}
                  </span>
                </div>

                <div className="mt-2.5 sm:mt-3 pt-2.5 border-t border-espresso/10 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {inStockVariants.length > 0 ? (
                      inStockVariants.slice(0, 4).map((v) => (
                        <span
                          key={v.id}
                          className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-ivory text-espresso border border-espresso/15"
                        >
                          {v.size_label}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs font-medium text-terracotta">
                        Sold out
                      </span>
                    )}
                  </div>

                  {isCenter && (
                    <span className="text-xs font-semibold text-caramel">
                      Inspect
                    </span>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Automated Carousel Controls + Play/Pause (40px+ tap targets for mobile) */}
      {count > 1 && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous featured garment"
            className="w-10 h-10 shrink-0 rounded-full border border-espresso/20 bg-card hover:bg-espresso hover:text-ivory hover:border-espresso text-espresso flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" strokeWidth={1.5} />
          </button>

          <div className="flex items-center gap-1.5">
            {products.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Show ${p.name}`}
                className={`h-2 rounded-full transition-colors duration-200 ${
                  idx === safeIndex
                    ? "w-6 bg-espresso"
                    : "w-2 bg-espresso/25 hover:bg-espresso/50"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={goNext}
            aria-label="Next featured garment"
            className="w-10 h-10 shrink-0 rounded-full border border-espresso/20 bg-card hover:bg-espresso hover:text-ivory hover:border-espresso text-espresso flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4 shrink-0" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? "Resume auto showcase" : "Pause auto showcase"}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 shrink-0 rounded-full border border-espresso/20 bg-card hover:bg-sand text-xs font-medium text-espresso transition-colors tabular-nums"
          >
            {isPaused ? (
              <>
                <Play className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                <span>Play</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                <span>{autoplayActive ? "Auto" : "Paused"}</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
