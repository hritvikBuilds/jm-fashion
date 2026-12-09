"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@astryxdesign/core/Button";
import { ArrowDown, MessageCircle, Ruler, Shuffle } from "lucide-react";
import { GarmentRailFigure } from "@/components/HairlineFigures";
import { InteractiveBackdrop } from "@/components/InteractiveBackdrop";
import { Carousel3D } from "@/components/store/Carousel3D";
import { CatalogBrowser } from "@/components/store/CatalogBrowser";
import { ProductModal } from "@/components/store/ProductModal";
import { StoreHeader } from "@/components/store/StoreHeader";
import { VisitStoreSection } from "@/components/store/VisitStoreSection";
import { getTotalStock } from "@/lib/stock-utils";
import { buildGeneralWhatsAppUrl, SHOP_INFO } from "@/lib/store-config";
import type { Product, StoreSettings } from "@/lib/types";

interface StorefrontClientProps {
  products: Product[];
  settings: StoreSettings;
  isDemoMode: boolean;
}

export function StorefrontClient({
  products,
  settings,
  isDemoMode,
}: StorefrontClientProps) {
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const featuredOnly = products.filter(
    (p) => p.is_featured_3d && getTotalStock(p) > 0
  );
  const featured3DProducts =
    featuredOnly.length > 0
      ? featuredOnly.slice(0, 8)
      : products.filter((p) => getTotalStock(p) > 0).slice(0, 6);

  const totalLivePieces = products.reduce(
    (sum, p) => sum + getTotalStock(p),
    0
  );

  const whatsappUrl = buildGeneralWhatsAppUrl(settings.whatsapp_number);

  return (
    <div className="relative min-h-screen flex flex-col">
      {/* Cursor-Interactive Woven Thread Canvas Backdrop */}
      <InteractiveBackdrop />

      <div className="relative z-10 min-h-screen flex flex-col">
        <StoreHeader settings={settings} isDemoMode={isDemoMode} />

        <main className="flex-1">
          {/* Mobile: Headline & CTAs -> 3D Carousel -> Rail | Desktop: Asymmetric 2-col split */}
          <section
            id="showcase-3d"
            className="relative pt-5 sm:pt-10 pb-10 sm:pb-16"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-x-8 lg:gap-y-5 items-center">
                {/* Editorial Headline & Primary Actions */}
                <div className="order-1 lg:col-span-5 lg:row-start-1 min-w-0 space-y-4 sm:space-y-5">
                  <p className="text-xs sm:text-sm text-cocoa tabular-nums leading-relaxed">
                    {SHOP_INFO.shortAddress}, {totalLivePieces} pieces live on racks
                  </p>

                  <h1 className="font-serif text-[32px] sm:text-[46px] font-medium text-espresso leading-[1.08] break-words min-w-0">
                    {settings.hero_heading}
                  </h1>

                  <p className="text-sm sm:text-base text-cocoa leading-relaxed max-w-prose">
                    {settings.hero_subtext}
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
                    <Button
                      label="Browse sizes"
                      variant="primary"
                      size="lg"
                      href="#live-catalog"
                      endContent={<ArrowDown className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
                    />
                    <Button
                      label="WhatsApp us"
                      variant="secondary"
                      size="lg"
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      icon={<MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
                    />
                  </div>
                </div>

                {/* Enlarged Automated 3D Coverflow Stage */}
                <div className="order-2 lg:col-span-7 lg:row-start-1 lg:row-span-2 min-w-0">
                  <Carousel3D
                    products={featured3DProducts}
                    onSelectProduct={setSelectedProduct}
                    isModalOpen={Boolean(selectedProduct)}
                  />
                </div>

                {/* Interactive Isometric Garment Rail (under CTAs on desktop, below 3D stage on mobile) */}
                <div className="order-3 lg:col-span-5 lg:row-start-2 min-w-0 pt-4 border-t border-espresso/12">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-4">
                    <GarmentRailFigure
                      plateToken="var(--bg-ivory)"
                      className="w-56 sm:w-68 mx-auto sm:mx-0 shrink-0"
                    />
                    <div className="text-xs sm:text-sm text-cocoa space-y-1 text-center sm:text-left">
                      <p className="font-semibold text-espresso">
                        Starting ₹299 across racks
                      </p>
                      <p>
                        Tap or brush the hangers and tap anywhere on the cloth weave backdrop while exploring today&apos;s wholesale lots.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Size-First Live Inventory Browser with 3D Tilt Cards & Surprise Pick */}
          <CatalogBrowser
            products={products}
            whatsappNumber={settings.whatsapp_number}
            onSelectProduct={setSelectedProduct}
          />

          {/* Gurugram Store Guide + Enlarged Hairline Basket & Loupe */}
          <VisitStoreSection settings={settings} />
        </main>

        <footer className="bg-espresso text-blush pt-8 pb-24 md:pb-8 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <div className="text-center sm:text-left">
              <p className="font-serif text-base font-semibold text-ivory">
                JM Fashion Clothing
              </p>
              <p className="mt-0.5 text-taupe">
                {SHOP_INFO.addressLine1} {SHOP_INFO.addressLine2}
              </p>
            </div>

            <div className="flex items-center gap-5">
              <a
                href={`tel:${SHOP_INFO.primaryPhone}`}
                className="hover:text-white transition-colors tabular-nums"
              >
                {SHOP_INFO.primaryPhone}
              </a>
              <Link
                href="/admin"
                className="text-blush underline underline-offset-4 hover:text-white"
              >
                Owner inventory login
              </Link>
            </div>
          </div>
        </footer>
      </div>

      {/* Mobile One-Thumb Action Dock */}
      <nav
        aria-label="Mobile quick actions"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-ivory/96 backdrop-blur-md border-t border-espresso/15 px-3 py-2 flex items-center justify-between gap-2"
      >
        <a
          href="#live-catalog"
          className="flex-1 min-h-11 rounded-xl bg-sand text-espresso text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Ruler className="w-4 h-4" strokeWidth={1.5} />
          <span>Sizes</span>
        </a>

        <button
          type="button"
          onClick={() => {
            const live = products.filter((p) => getTotalStock(p) > 0);
            if (live.length > 0) {
              const pick = live[Math.floor(Math.random() * live.length)];
              setSelectedProduct(pick);
            }
          }}
          className="flex-1 min-h-11 rounded-xl bg-card border border-espresso/20 text-espresso text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Shuffle className="w-4 h-4" strokeWidth={1.5} />
          <span>Surprise</span>
        </button>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 min-h-11 rounded-xl bg-espresso text-ivory text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
          <span>WhatsApp</span>
        </a>
      </nav>

      <ProductModal
        key={selectedProduct?.id ?? "closed"}
        product={selectedProduct}
        whatsappNumber={settings.whatsapp_number}
        onClose={() => setSelectedProduct(null)}
      />
    </div>
  );
}
