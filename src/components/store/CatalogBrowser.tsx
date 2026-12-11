"use client";

import { useMemo, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import {
  Loader2,
  MessageCircle,
  Ruler,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { GarmentImage } from "@/components/GarmentImage";
import { LotRiffleFigure } from "@/components/HairlineFigures";
import { TiltSurface } from "@/components/TiltSurface";
import { getInStockVariants, getTotalStock } from "@/lib/stock-utils";
import { buildWhatsAppReserveUrl, formatINR } from "@/lib/store-config";
import type { GenderCategory, Product } from "@/lib/types";
import type { StorefrontAiQueryPlan } from "@/lib/voice-parser";

interface CatalogBrowserProps {
  products: Product[];
  whatsappNumber: string;
  onSelectProduct: (product: Product) => void;
}

const SIZE_FILTER_OPTIONS = [
  "All",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "30",
  "32",
  "34",
  "36",
  "Free Size",
] as const;

const PRICE_BUCKETS = [
  { id: "all", label: "All rates" },
  { id: "under-399", label: "Under ₹399" },
  { id: "400-699", label: "₹400 – ₹699" },
  { id: "700-plus", label: "₹700+" },
] as const;

export function CatalogBrowser({
  products,
  whatsappNumber,
  onSelectProduct,
}: CatalogBrowserProps) {
  const [genderFilter, setGenderFilter] = useState<"all" | GenderCategory>("all");
  const [selectedSize, setSelectedSize] = useState<string>("All");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [priceBucket, setPriceBucket] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [inStockOnly, setInStockOnly] = useState<boolean>(true);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [isShuffling, setIsShuffling] = useState(false);
  const [aiQuery, setAiQuery] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (genderFilter === "all" || p.gender === genderFilter) {
        set.add(p.category);
      }
    }
    return ["All", ...Array.from(set)];
  }, [products, genderFilter]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return products.filter((product) => {
      const inStockVariants = getInStockVariants(product);
      const totalStock = getTotalStock(product);

      if (inStockOnly && totalStock === 0) return false;
      if (genderFilter !== "all" && product.gender !== genderFilter) {
        return false;
      }
      if (selectedCategory !== "All" && product.category !== selectedCategory) {
        return false;
      }
      if (selectedSize !== "All") {
        const hasSize = inStockVariants.some(
          (v) => v.size_label.toLowerCase() === selectedSize.toLowerCase()
        );
        if (!hasSize) return false;
      }
      if (priceBucket === "under-399" && product.selling_price > 399) {
        return false;
      }
      if (
        priceBucket === "400-699" &&
        (product.selling_price < 400 || product.selling_price > 699)
      ) {
        return false;
      }
      if (priceBucket === "700-plus" && product.selling_price < 700) {
        return false;
      }

      if (q) {
        const haystack = [
          product.name,
          product.sku,
          product.category,
          product.fabric,
          product.color,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    products,
    inStockOnly,
    genderFilter,
    selectedCategory,
    selectedSize,
    priceBucket,
    searchQuery,
  ]);

  const hasActiveFilters =
    genderFilter !== "all" ||
    selectedSize !== "All" ||
    selectedCategory !== "All" ||
    priceBucket !== "all" ||
    searchQuery.trim() !== "" ||
    !inStockOnly;

  const resetFilters = () => {
    setGenderFilter("all");
    setSelectedSize("All");
    setSelectedCategory("All");
    setPriceBucket("all");
    setSearchQuery("");
    setInStockOnly(true);
    setHighlightedId(null);
    setAiNote(null);
  };

  const handleAiFinder = async (rawText?: string) => {
    const q = (rawText ?? aiQuery).trim();
    if (q.length < 2 || aiLoading) return;
    if (rawText !== undefined) setAiQuery(rawText);

    setAiLoading(true);
    try {
      const res = await fetch("/api/store/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok || !json.plan) {
        setAiNote("Try describing size, category, or budget (e.g. \"Cotton shirt in L under ₹500\").");
        return;
      }

      const plan = json.plan as StorefrontAiQueryPlan;
      setInStockOnly(true);
      setGenderFilter(plan.gender ?? "all");
      setSelectedCategory(
        plan.category && availableCategories.includes(plan.category)
          ? plan.category
          : "All"
      );
      setSelectedSize(
        plan.size &&
          SIZE_FILTER_OPTIONS.some(
            (opt) => opt.toLowerCase() === plan.size!.toLowerCase()
          )
          ? (SIZE_FILTER_OPTIONS.find(
              (opt) => opt.toLowerCase() === plan.size!.toLowerCase()
            ) as string)
          : "All"
      );
      setPriceBucket(plan.priceBucket ?? "all");
      setSearchQuery(plan.searchQuery ?? "");
      setAiNote(plan.assistantNote);
    } catch {
      setAiNote("Could not run AI finder right now — use size and budget filters below.");
    } finally {
      setAiLoading(false);
    }
  };

  // Interactive "Surprise pick" roulette across matching in-stock garments
  const handleSurprisePick = () => {
    if (filteredProducts.length === 0 || isShuffling) return;
    if (filteredProducts.length === 1) {
      onSelectProduct(filteredProducts[0]);
      return;
    }

    setIsShuffling(true);
    let step = 0;
    const totalSteps = 6;
    const interval = window.setInterval(() => {
      const randomItem =
        filteredProducts[Math.floor(Math.random() * filteredProducts.length)];
      setHighlightedId(randomItem.id);
      step += 1;

      if (step >= totalSteps) {
        window.clearInterval(interval);
        setIsShuffling(false);
        onSelectProduct(randomItem);
      }
    }, 110);
  };

  return (
    <section
      id="live-catalog"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 border-t border-espresso/12"
    >
      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-espresso/14">
        <div className="max-w-2xl">
          <h2 className="font-serif text-3xl sm:text-[42px] font-medium text-espresso leading-tight">
            Check what is available in your size
          </h2>
          <p className="mt-2 text-base text-cocoa">
            Because we source directly from wholesale godowns, each piece carries select sizes. Pick your size below to filter live racks.
          </p>
        </div>

        <div className="w-full md:w-80">
          <TextInput
            label="Search garments"
            isLabelHidden
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search shirt, kurti, or JM-101"
            startIcon={<Search className="w-4 h-4 text-muted" strokeWidth={1.5} />}
            hasClear
            inputMode="search"
            width="100%"
          />
        </div>
      </div>

      {/* AI Outfit Finder Bar */}
      <div className="mt-5 rounded-2xl bg-card border border-espresso/14 p-3.5 sm:p-4 space-y-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAiFinder();
          }}
          className="flex flex-col sm:flex-row sm:items-center gap-2.5"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-espresso shrink-0">
            <Sparkles className="w-4 h-4 text-caramel shrink-0" strokeWidth={1.6} />
            <span>Ask AI Outfit Finder</span>
          </div>

          <input
            type="text"
            value={aiQuery}
            onChange={(e) => setAiQuery(e.target.value)}
            placeholder="Try: Men cotton shirt L under 500 or women kurti..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-ivory border border-espresso/18 text-xs sm:text-sm text-espresso"
          />

          <button
            type="submit"
            disabled={aiLoading || aiQuery.trim().length < 2}
            className="px-3.5 py-2 rounded-xl bg-espresso text-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-espresso-hover disabled:opacity-50 shrink-0"
          >
            {aiLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{aiLoading ? "Finding..." : "Match racks"}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            "Men cotton shirt under 500",
            "Women kurti size L",
            "Stretch jeans waist 32",
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => void handleAiFinder(preset)}
              className="px-2.5 py-1 rounded-full bg-sand/80 hover:bg-blush border border-espresso/12 text-[11px] text-cocoa hover:text-espresso transition-colors"
            >
              {preset}
            </button>
          ))}
        </div>

        {aiNote && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ivory border border-espresso/12 px-3 py-2 text-xs text-espresso">
            <span className="min-w-0 flex-1">{aiNote}</span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-[11px] font-semibold text-caramel underline underline-offset-2 shrink-0"
            >
              Reset
            </button>
          </div>
        )}
      </div>

      {/* Filter Shelf + Interactive Hairline Lot Riffle Explorer */}
      <div className="mt-6 rounded-2xl bg-sand/80 border border-espresso/10 p-4 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <SegmentedControl
                value={genderFilter}
                onChange={(val) => {
                  setGenderFilter(val as "all" | GenderCategory);
                  setSelectedCategory("All");
                }}
                label="Clothing section"
              >
                <SegmentedControlItem value="all" label="All wear" />
                <SegmentedControlItem value="men" label="Men" />
                <SegmentedControlItem value="women" label="Women" />
              </SegmentedControl>

              <div className="flex flex-wrap items-center gap-2.5">
                <Switch
                  label="In stock only"
                  value={inStockOnly}
                  onChange={setInStockOnly}
                  size="sm"
                />

                <Button
                  label={isShuffling ? "Picking..." : "Surprise pick"}
                  variant="secondary"
                  size="sm"
                  isDisabled={filteredProducts.length === 0 || isShuffling}
                  onClick={handleSurprisePick}
                  icon={<Shuffle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />}
                />
              </div>
            </div>

            {/* Budget Chips */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {PRICE_BUCKETS.map((bucket) => (
                <button
                  key={bucket.id}
                  type="button"
                  onClick={() => setPriceBucket(bucket.id)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium border whitespace-nowrap transition-colors ${
                    priceBucket === bucket.id
                      ? "bg-espresso text-ivory border-espresso"
                      : "bg-card text-cocoa border-espresso/15 hover:border-espresso/40"
                  }`}
                >
                  {bucket.label}
                </button>
              ))}
            </div>

            {/* Size-First Filter Rail */}
            <div className="pt-4 border-t border-espresso/10">
              <div className="flex items-center justify-between gap-2 text-xs text-espresso mb-2.5">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Ruler className="w-4 h-4 text-muted shrink-0" strokeWidth={1.5} />
                  <span>Select your size</span>
                </span>
                {selectedSize !== "All" && (
                  <span className="text-terracotta font-medium">
                    Showing size {selectedSize}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {SIZE_FILTER_OPTIONS.map((size) => {
                  const active = selectedSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSelectedSize(size)}
                      className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-medium border shrink-0 transition-colors ${
                        active
                          ? "bg-espresso text-ivory border-espresso"
                          : "bg-card text-espresso border-espresso/15 hover:border-espresso/45"
                      }`}
                    >
                      {size === "All" ? "All sizes" : size}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Chips */}
            {availableCategories.length > 2 && (
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-1">
                <SlidersHorizontal
                  className="w-4 h-4 text-muted shrink-0"
                  strokeWidth={1.5}
                />
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 sm:px-3 py-1 rounded-md text-xs font-medium shrink-0 transition-colors ${
                      selectedCategory === cat
                        ? "bg-blush text-espresso"
                        : "text-cocoa hover:bg-card/70"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Enlarged Interactive Hairline Lot Riffle */}
          <div className="lg:col-span-4 flex flex-col items-center lg:border-l lg:border-espresso/10 lg:pl-6">
            <LotRiffleFigure
              plateToken="var(--bg-sand)"
              className="w-full max-w-[320px]"
            />
          </div>
        </div>
      </div>

      {/* Results Count */}
      <div className="mt-5 flex items-center justify-between text-xs sm:text-sm text-cocoa">
        <span className="tabular-nums">
          Showing <strong className="text-espresso">{filteredProducts.length}</strong>{" "}
          {filteredProducts.length === 1 ? "garment" : "garments"}
          {selectedSize !== "All" ? ` in size ${selectedSize}` : ""}
        </span>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="font-medium text-terracotta hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Product Grid with Interactive 3D Pointer Tilt */}
      {filteredProducts.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-espresso/12 bg-card p-10 text-center space-y-4">
          <p className="font-serif text-2xl font-medium text-espresso">
            No matching pieces found in this filter
          </p>
          <p className="text-sm text-cocoa max-w-md mx-auto">
            Wholesale-lot sizes sell quickly. Clear your filter or ask us on WhatsApp about fresh arrivals at Mahavir Chowk.
          </p>
          <Button
            label="Show all available stock"
            variant="primary"
            onClick={resetFilters}
          />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {filteredProducts.map((product) => {
            const inStockVariants = getInStockVariants(product);
            const totalStock = getTotalStock(product);
            const primarySize =
              selectedSize !== "All"
                ? selectedSize
                : inStockVariants[0]?.size_label ?? null;
            const discountPct =
              product.mrp && product.mrp > product.selling_price
                ? Math.round(
                    ((product.mrp - product.selling_price) / product.mrp) * 100
                  )
                : null;
            const isHighlighted = highlightedId === product.id;

            return (
              <TiltSurface key={product.id} maxTilt={5}>
                <article
                  className={`group h-full min-w-0 rounded-2xl bg-card border overflow-hidden flex flex-col transition-colors duration-150 ${
                    isHighlighted
                      ? "border-terracotta shadow-stage"
                      : "border-espresso/12 hover:border-espresso/35"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    className="relative aspect-[4/5] w-full bg-sand overflow-hidden text-left"
                  >
                    <GarmentImage
                      src={
                        product.images[0] ||
                        "/images/products/mens-indigo-shirt.svg"
                      }
                      alt={product.name}
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                      className="object-cover"
                    />

                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-1.5">
                      {totalStock === 0 ? (
                        <Badge variant="neutral" label="Sold out" />
                      ) : totalStock === 1 ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-terracotta text-ivory">
                          Only 1 left
                        </span>
                      ) : (
                        <span />
                      )}

                      {discountPct && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-card/95 text-terracotta border border-espresso/10 tabular-nums">
                          {discountPct}% off
                        </span>
                      )}
                    </div>
                  </button>

                    <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 sm:gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-muted">
                          <span className="truncate">{product.category}</span>
                          <span className="shrink-0 tabular-nums">{product.sku}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="mt-1 text-left w-full"
                        >
                          <h3 className="font-serif text-sm sm:text-lg font-semibold text-espresso leading-snug line-clamp-2 group-hover:underline">
                            {product.name}
                          </h3>
                        </button>

                        <div className="mt-1.5 flex items-baseline gap-2">
                          <span className="text-base sm:text-lg font-semibold text-espresso tabular-nums">
                            {formatINR(product.selling_price)}
                          </span>
                          {product.mrp && product.mrp > product.selling_price && (
                            <span className="text-xs text-muted line-through tabular-nums">
                              {formatINR(product.mrp)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-espresso/10 space-y-2.5">
                        <div className="flex flex-wrap gap-1">
                          {inStockVariants.length > 0 ? (
                            inStockVariants.map((v) => (
                              <span
                                key={v.id}
                                className={`px-1.5 sm:px-2 py-0.5 rounded text-[11px] font-medium border tabular-nums ${
                                  selectedSize !== "All" &&
                                  v.size_label.toLowerCase() ===
                                    selectedSize.toLowerCase()
                                    ? "bg-espresso text-ivory border-espresso"
                                    : "bg-ivory text-espresso border-espresso/15"
                                }`}
                              >
                                {v.size_label}
                                {v.stock_qty === 1 ? " (1)" : ""}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-muted">
                              Out of stock
                            </span>
                          )}
                        </div>

                        <a
                          href={buildWhatsAppReserveUrl({
                            whatsappNumber,
                            productName: product.name,
                            sku: product.sku,
                            price: product.selling_price,
                            selectedSize: primarySize,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            fetch("/api/whatsapp-click", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ productId: product.id }),
                            }).catch(() => {});
                          }}
                          className="w-full min-h-10 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-sand hover:bg-espresso text-espresso hover:text-ivory text-xs font-medium transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" strokeWidth={1.5} />
                          <span className="truncate">
                            {primarySize
                              ? `Reserve ${primarySize}`
                              : "Ask on WhatsApp"}
                          </span>
                        </a>
                      </div>
                    </div>
                </article>
              </TiltSurface>
            );
          })}
        </div>
      )}
    </section>
  );
}
