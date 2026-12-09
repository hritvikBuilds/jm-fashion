"use client";

import { useMemo, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Switch } from "@astryxdesign/core/Switch";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { TextInput } from "@astryxdesign/core/TextInput";
import {
  ExternalLink,
  Eye,
  EyeOff,
  LogOut,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  adjustVariantStockAction,
  deleteProductAction,
  signOutAdminAction,
  toggleProductFlagAction,
  updateStoreSettingsAction,
} from "@/app/admin/actions";
import { BrandLogo } from "@/components/BrandLogo";
import { GarmentImage } from "@/components/GarmentImage";
import { getTotalStock } from "@/lib/stock-utils";
import { formatINR } from "@/lib/store-config";
import type { Product, StoreSettings } from "@/lib/types";

interface AdminDashboardClientProps {
  initialProducts: Product[];
  initialSettings: StoreSettings;
  isDemoMode: boolean;
  userEmail: string | null;
}

type AdminTab = "in-stock" | "sold-out" | "featured-3d" | "settings";

export function AdminDashboardClient({
  initialProducts,
  initialSettings,
  isDemoMode,
  userEmail,
}: AdminDashboardClientProps) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [settings, setSettings] = useState<StoreSettings>(initialSettings);
  const [tab, setTab] = useState<AdminTab>("in-stock");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const stats = useMemo(() => {
    let totalPieces = 0;
    let activeStyles = 0;
    let singlePieceAlerts = 0;
    let totalRetailValue = 0;
    let totalCostValue = 0;
    let totalWhatsAppClicks = 0;

    for (const p of products) {
      const qty = getTotalStock(p);
      totalPieces += qty;
      totalWhatsAppClicks += p.whatsapp_clicks || 0;

      if (p.is_published && qty > 0) activeStyles += 1;
      if (qty === 1) singlePieceAlerts += 1;

      totalRetailValue += qty * p.selling_price;
      totalCostValue += qty * (p.cost_price ?? 0);
    }

    return {
      totalPieces,
      activeStyles,
      singlePieceAlerts,
      totalRetailValue,
      totalCostValue,
      totalWhatsAppClicks,
    };
  }, [products]);

  const displayedProducts = useMemo(() => {
    const q = search.trim().toLowerCase();

    return products.filter((p) => {
      const qty = getTotalStock(p);

      if (tab === "in-stock" && (qty === 0 || !p.is_published)) return false;
      if (tab === "sold-out" && qty > 0 && p.is_published) return false;
      if (tab === "featured-3d" && !p.is_featured_3d) return false;

      if (q) {
        const hay = `${p.name} ${p.sku} ${p.category} ${p.fabric}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [products, tab, search]);

  const handleStockDelta = async (
    productId: string,
    variantId: string,
    delta: number
  ) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              variants: p.variants.map((v) =>
                v.id === variantId
                  ? { ...v, stock_qty: Math.max(0, v.stock_qty + delta) }
                  : v
              ),
            }
          : p
      )
    );

    const res = await adjustVariantStockAction(variantId, delta);
    if (!res.ok) {
      showToast(res.error || "Could not update stock");
    } else if (res.isDemo) {
      showToast("Preview updated locally (connect Supabase to persist)");
    }
  };

  const handleToggleFlag = async (
    productId: string,
    field: "is_published" | "is_featured_3d",
    nextValue: boolean
  ) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, [field]: nextValue } : p))
    );

    const res = await toggleProductFlagAction(productId, field, nextValue);
    if (!res.ok) {
      showToast(res.error || "Failed to update item");
    }
  };

  const handleDelete = async (productId: string, name: string) => {
    if (!confirm(`Delete "${name}" from inventory?`)) return;
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    const res = await deleteProductAction(productId);
    if (!res.ok) {
      showToast(res.error || "Failed to delete");
    } else {
      showToast(`Removed "${name}"`);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    const res = await updateStoreSettingsAction({
      announcement_text: settings.announcement_text,
      is_announcement_active: settings.is_announcement_active,
      hero_heading: settings.hero_heading,
      hero_subtext: settings.hero_subtext,
      whatsapp_number: settings.whatsapp_number,
      google_maps_url: settings.google_maps_url,
    });
    setSavingSettings(false);

    if (!res.ok) {
      showToast(res.error || "Failed to save settings");
    } else if (res.isDemo) {
      showToast("Preview settings updated locally");
    } else {
      showToast("Storefront banner and links updated");
    }
  };

  return (
    <div className="min-h-screen bg-ivory">
      {/* Admin Header */}
      <header className="sticky top-0 z-30 bg-ivory/95 backdrop-blur-md border-b border-espresso/12">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 min-h-14 sm:min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <BrandLogo compact href="/admin" />
            <span className="hidden sm:inline-flex">
              <Badge variant="neutral" label="Counter admin" />
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <Button
              label="Store"
              variant="secondary"
              size="sm"
              href="/"
              target="_blank"
              icon={<ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />}
            />

            <Button
              label="Add stock"
              variant="primary"
              size="sm"
              href="/admin/add"
              icon={<Plus className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
            />

            {!isDemoMode && (
              <form action={signOutAdminAction}>
                <button
                  type="submit"
                  title={`Sign out (${userEmail ?? "admin"})`}
                  className="p-2 rounded-lg border border-espresso/20 text-cocoa hover:text-terracotta hover:bg-card transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                </button>
              </form>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {isDemoMode && (
          <Banner
            status="info"
            title="Preview mode (sample wholesale stock)"
            description="Connect your free Supabase project in .env.local and run supabase/migrations/001_initial_schema.sql to save real shop inventory and owner login."
          />
        )}

        {toast && (
          <div
            role="status"
            className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-espresso text-ivory text-xs sm:text-sm font-medium shadow-lg"
          >
            {toast}
          </div>
        )}

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-card border border-espresso/12 p-4 sm:p-5">
            <span className="text-xs text-muted">Total pieces in shop</span>
            <p className="mt-1 font-serif text-3xl font-semibold text-espresso tabular-nums">
              {stats.totalPieces}
            </p>
            <span className="text-xs text-cocoa">
              Across {stats.activeStyles} active styles
            </span>
          </div>

          <div className="rounded-2xl bg-card border border-espresso/12 p-4 sm:p-5">
            <span className="text-xs text-muted">Last-piece alerts</span>
            <p className="mt-1 font-serif text-3xl font-semibold text-terracotta tabular-nums">
              {stats.singlePieceAlerts}
            </p>
            <span className="text-xs text-cocoa">
              Lots down to 1 piece left
            </span>
          </div>

          <div className="rounded-2xl bg-card border border-espresso/12 p-4 sm:p-5">
            <span className="text-xs text-muted">
              Stock value (retail / cost)
            </span>
            <p className="mt-1 font-serif text-2xl sm:text-3xl font-semibold text-espresso tabular-nums">
              {formatINR(stats.totalRetailValue)}
            </p>
            <span className="text-xs text-cocoa tabular-nums">
              Godown cost: {formatINR(stats.totalCostValue)}
            </span>
          </div>

          <div className="rounded-2xl bg-card border border-espresso/12 p-4 sm:p-5">
            <span className="text-xs text-muted">WhatsApp inquiries</span>
            <p className="mt-1 font-serif text-3xl font-semibold text-sage tabular-nums">
              {stats.totalWhatsAppClicks}
            </p>
            <span className="text-xs text-cocoa">
              Customer reserve taps
            </span>
          </div>
        </div>

        {/* Navigation Tabs + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-espresso/12 pb-3">
          <div className="w-full md:w-auto overflow-x-auto no-scrollbar">
            <TabList
              role="tablist"
              value={tab}
              onChange={(val) => setTab(val as AdminTab)}
              size="sm"
            >
              <Tab
                value="in-stock"
                label="In stock"
                panelId="admin-panel-in-stock"
              />
              <Tab
                value="sold-out"
                label="Sold out"
                panelId="admin-panel-sold-out"
              />
              <Tab
                value="featured-3d"
                label="3D picks"
                panelId="admin-panel-featured-3d"
              />
              <Tab
                value="settings"
                label="Settings"
                panelId="admin-panel-settings"
              />
            </TabList>
          </div>

          {tab !== "settings" && (
            <div className="w-full md:w-72">
              <TextInput
                label="Quick find SKU or item"
                isLabelHidden
                value={search}
                onChange={setSearch}
                placeholder="Find SKU (JM-101) or item"
                startIcon={<Search className="w-4 h-4 text-muted" strokeWidth={1.5} />}
                hasClear
                width="100%"
              />
            </div>
          )}
        </div>

        {/* Tab Content */}
        <div id={`admin-panel-${tab}`} role="tabpanel">
        {tab === "settings" ? (
          <form
            onSubmit={handleSaveSettings}
            className="rounded-2xl bg-card border border-espresso/12 p-6 sm:p-8 max-w-2xl space-y-5"
          >
            <h2 className="font-serif text-2xl font-semibold text-espresso">
              Storefront banner and contact settings
            </h2>

            <Switch
              label="Show top announcement strip"
              value={settings.is_announcement_active}
              onChange={(checked) =>
                setSettings((s) => ({
                  ...s,
                  is_announcement_active: checked,
                }))
              }
            />

            <TextInput
              label="Announcement strip text"
              value={settings.announcement_text}
              onChange={(val) =>
                setSettings((s) => ({ ...s, announcement_text: val }))
              }
              width="100%"
            />

            <TextInput
              label="Hero headline"
              value={settings.hero_heading}
              onChange={(val) =>
                setSettings((s) => ({ ...s, hero_heading: val }))
              }
              width="100%"
            />

            <div>
              <label className="block text-xs font-medium text-espresso mb-1.5">
                Hero description
              </label>
              <textarea
                rows={2}
                value={settings.hero_subtext}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, hero_subtext: e.target.value }))
                }
                className="w-full px-3.5 py-2.5 rounded-lg bg-ivory border border-espresso/20 text-sm text-espresso"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextInput
                label="WhatsApp number (10 digits)"
                value={settings.whatsapp_number}
                onChange={(val) =>
                  setSettings((s) => ({ ...s, whatsapp_number: val }))
                }
                inputMode="tel"
                width="100%"
              />

              <TextInput
                type="url"
                label="Google Maps pin link"
                value={settings.google_maps_url}
                onChange={(val) =>
                  setSettings((s) => ({ ...s, google_maps_url: val }))
                }
                width="100%"
              />
            </div>

            <Button
              type="submit"
              label={savingSettings ? "Saving" : "Update live store settings"}
              variant="primary"
              size="lg"
              isLoading={savingSettings}
            />
          </form>
        ) : displayedProducts.length === 0 ? (
          <div className="rounded-2xl bg-card border border-espresso/12 p-10 text-center space-y-4">
            <Package className="w-8 h-8 text-muted mx-auto" strokeWidth={1.5} />
            <p className="font-serif text-2xl font-medium text-espresso">
              No garments in this view
            </p>
            <Button
              label="Add new lot item"
              variant="primary"
              href="/admin/add"
              icon={<Plus className="w-4 h-4" strokeWidth={1.5} />}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {displayedProducts.map((product) => {
              const qty = getTotalStock(product);
              return (
                <div
                  key={product.id}
                  className="rounded-2xl bg-card border border-espresso/12 p-4 flex flex-col gap-3.5"
                >
                  <div className="flex gap-3.5">
                    <div className="relative w-20 h-24 rounded-xl overflow-hidden bg-sand border border-espresso/10 shrink-0">
                      <GarmentImage
                        src={
                          product.images[0] ||
                          "/images/products/mens-indigo-shirt.svg"
                        }
                        alt={product.name}
                        sizes="80px"
                        className="object-cover"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs text-muted">
                        <span>
                          {product.sku} / {product.category}
                        </span>
                        <span className="inline-flex items-center gap-1 text-sage tabular-nums">
                          <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
                          {product.whatsapp_clicks}
                        </span>
                      </div>

                      <h3 className="mt-0.5 font-serif text-lg font-semibold text-espresso truncate">
                        {product.name}
                      </h3>

                      <div className="mt-1 flex items-baseline gap-2.5 text-sm">
                        <span className="font-semibold text-espresso tabular-nums">
                          {formatINR(product.selling_price)}
                        </span>
                        {product.cost_price !== undefined &&
                          product.cost_price !== null && (
                            <span className="text-xs text-muted tabular-nums">
                              Cost {formatINR(product.cost_price)}
                            </span>
                          )}
                        <span
                          className={`ml-auto text-xs font-medium tabular-nums ${
                            qty <= 1 ? "text-terracotta" : "text-sage"
                          }`}
                        >
                          {qty === 0 ? "Sold out" : `${qty} pcs total`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Counter Stock Controls */}
                  <div className="pt-2.5 border-t border-espresso/10">
                    <span className="block text-xs text-muted mb-2">
                      Counter stock (-1 when sold)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {product.variants.map((variant) => (
                        <div
                          key={variant.id}
                          className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                            variant.stock_qty > 0
                              ? "bg-ivory border-espresso/20 text-espresso"
                              : "bg-sand/60 border-espresso/10 text-muted"
                          }`}
                        >
                          <span>{variant.size_label}:</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleStockDelta(product.id, variant.id, -1)
                            }
                            disabled={variant.stock_qty <= 0}
                            aria-label={`Sell 1 of ${variant.size_label}`}
                            className="w-8 h-8 rounded-md bg-sand flex items-center justify-center hover:bg-terracotta hover:text-white disabled:opacity-40 transition-colors"
                          >
                            <Minus className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                          <span className="w-5 text-center font-semibold tabular-nums">
                            {variant.stock_qty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleStockDelta(product.id, variant.id, 1)
                            }
                            aria-label={`Add 1 of ${variant.size_label}`}
                            className="w-8 h-8 rounded-md bg-sand flex items-center justify-center hover:bg-espresso hover:text-white transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Quick Flags */}
                  <div className="pt-2.5 border-t border-espresso/10 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleFlag(
                            product.id,
                            "is_featured_3d",
                            !product.is_featured_3d
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
                          product.is_featured_3d
                            ? "bg-espresso text-ivory"
                            : "bg-sand text-cocoa hover:text-espresso"
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>
                          {product.is_featured_3d
                            ? "In 3D stage"
                            : "Feature 3D"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleToggleFlag(
                            product.id,
                            "is_published",
                            !product.is_published
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium bg-ivory border border-espresso/20 text-espresso"
                      >
                        {product.is_published ? (
                          <>
                            <Eye className="w-3.5 h-3.5 text-sage" strokeWidth={1.5} />
                            <span>Live</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5 text-muted" strokeWidth={1.5} />
                            <span>Hidden</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(product.id, product.name)}
                      aria-label={`Delete ${product.name}`}
                      className="p-1.5 rounded-lg text-muted hover:text-terracotta hover:bg-terracotta/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </main>
    </div>
  );
}
