"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog } from "@astryxdesign/core/Dialog";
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
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  SpellCheck,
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
import { FieldMonitorHint } from "@/components/admin/FieldMonitorHint";
import { ProductEditModal } from "@/components/admin/ProductEditModal";
import { VoiceCommandBar } from "@/components/admin/VoiceCommandBar";
import { useWritingMonitor } from "@/hooks/useWritingMonitor";
import { getTotalStock } from "@/lib/stock-utils";
import { formatINR } from "@/lib/store-config";
import type { Product, StoreSettings } from "@/lib/types";
import type { VoiceCommandAction } from "@/lib/voice-parser";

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
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [settings, setSettings] = useState<StoreSettings>(initialSettings);
  const [tab, setTab] = useState<AdminTab>("in-stock");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const stats = useMemo(() => {
    let totalPieces = 0;
    let activeStyles = 0;
    let soldOutOrHidden = 0;
    let featured3dCount = 0;
    let singlePieceAlerts = 0;
    let totalRetailValue = 0;
    let totalCostValue = 0;
    let totalWhatsAppClicks = 0;

    for (const p of products) {
      const qty = getTotalStock(p);
      totalPieces += qty;
      totalWhatsAppClicks += p.whatsapp_clicks || 0;

      if (p.is_published && qty > 0) {
        activeStyles += 1;
      } else {
        soldOutOrHidden += 1;
      }
      if (p.is_featured_3d) featured3dCount += 1;
      if (qty === 1) singlePieceAlerts += 1;

      totalRetailValue += qty * p.selling_price;
      totalCostValue += qty * (p.cost_price ?? 0);
    }

    return {
      totalPieces,
      activeStyles,
      soldOutOrHidden,
      featured3dCount,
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
        const hay = `${p.name} ${p.sku} ${p.category} ${p.fabric} ${p.color}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [products, tab, search]);

  const handleStockDelta = useCallback(
    async (productId: string, variantId: string, delta: number) => {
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
    },
    [showToast]
  );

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

  const handleConfirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    const target = pendingDelete;
    setDeleting(true);
    const res = await deleteProductAction(target.id);
    setDeleting(false);
    setPendingDelete(null);

    if (!res.ok) {
      showToast(res.error || "Failed to delete garment");
      return;
    }

    setProducts((prev) => prev.filter((p) => p.id !== target.id));
    showToast(`Removed "${target.name}"`);
  };

  const applySettingsTextUpdates = useCallback(
    (updates: Record<string, string>) => {
      setSettings((s) => ({
        ...s,
        ...(updates.announcement_text !== undefined
          ? { announcement_text: updates.announcement_text }
          : {}),
        ...(updates.hero_heading !== undefined
          ? { hero_heading: updates.hero_heading }
          : {}),
        ...(updates.hero_subtext !== undefined
          ? { hero_subtext: updates.hero_subtext }
          : {}),
      }));
    },
    []
  );

  const settingsMonitor = useWritingMonitor({
    fields:
      tab === "settings"
        ? {
            announcement_text: {
              value: settings.announcement_text,
              kind: "headline",
              label: "Announcement banner",
            },
            hero_heading: {
              value: settings.hero_heading,
              kind: "headline",
              label: "Hero headline",
            },
            hero_subtext: {
              value: settings.hero_subtext,
              kind: "description",
              label: "Hero description",
            },
          }
        : {},
    onApplyUpdates: applySettingsTextUpdates,
  });

  const inventorySummary = useMemo(
    () =>
      products.slice(0, 60).map((p) => ({
        sku: p.sku,
        name: p.name,
        sizes: p.variants.map((v) => v.size_label),
      })),
    [products]
  );

  const handleDashboardVoiceAction = useCallback(
    (action: VoiceCommandAction) => {
      if (action.intent === "switch_tab" && action.tab) {
        setTab(action.tab);
        showToast(action.assistantReply);
        return;
      }

      if (action.intent === "search_inventory") {
        if (tab === "settings") setTab("in-stock");
        setSearch(action.searchQuery || "");
        showToast(action.assistantReply);
        return;
      }

      if (action.intent === "open_add_with_draft") {
        try {
          if (action.formUpdates && Object.keys(action.formUpdates).length > 0) {
            window.sessionStorage.setItem(
              "jm_admin_voice_draft",
              JSON.stringify(action.formUpdates)
            );
          }
        } catch {
          // Ignore storage unavailability
        }
        router.push("/admin/add");
        return;
      }

      if (action.intent === "update_settings" && action.settingsUpdates) {
        setTab("settings");
        setSettings((prev) => ({
          ...prev,
          ...(action.settingsUpdates?.announcement_text !== undefined
            ? { announcement_text: action.settingsUpdates.announcement_text }
            : {}),
          ...(action.settingsUpdates?.hero_heading !== undefined
            ? { hero_heading: action.settingsUpdates.hero_heading }
            : {}),
          ...(action.settingsUpdates?.hero_subtext !== undefined
            ? { hero_subtext: action.settingsUpdates.hero_subtext }
            : {}),
        }));
        showToast(action.assistantReply);
        return;
      }

      if (action.intent === "adjust_stock" && action.stockAdjustment) {
        const { targetQuery, sizeLabel, delta } = action.stockAdjustment;
        const needle = targetQuery.trim().toLowerCase();
        const matchProduct =
          products.find((p) => p.sku.toLowerCase() === needle) ||
          products.find(
            (p) =>
              p.name.toLowerCase().includes(needle) ||
              p.sku.toLowerCase().includes(needle)
          );

        if (!matchProduct) {
          showToast(`No garment matched "${targetQuery}" for stock change.`);
          return;
        }

        const variant =
          (sizeLabel
            ? matchProduct.variants.find(
                (v) => v.size_label.toLowerCase() === sizeLabel.toLowerCase()
              )
            : undefined) || matchProduct.variants[0];

        if (!variant) {
          showToast(`No matching size rack found for ${matchProduct.sku}.`);
          return;
        }

        void handleStockDelta(matchProduct.id, variant.id, delta);
        showToast(
          `${delta > 0 ? "+" : ""}${delta} ${variant.size_label} for ${matchProduct.sku}`
        );
      }
    },
    [handleStockDelta, products, router, showToast, tab]
  );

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
      {/* Compact Mobile-Safe Admin Header */}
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
              label="Add"
              variant="primary"
              size="sm"
              href="/admin/add"
              icon={<Plus className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
            >
              <span className="hidden sm:inline">Add stock</span>
              <span className="sm:hidden">Add</span>
            </Button>

            {!isDemoMode && (
              <form action={signOutAdminAction}>
                <button
                  type="submit"
                  aria-label="Sign out"
                  title={`Sign out (${userEmail ?? "admin"})`}
                  className="w-9 h-9 rounded-lg border border-espresso/20 text-cocoa hover:text-terracotta hover:bg-card flex items-center justify-center transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                </button>
              </form>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 pb-24 md:pb-10 space-y-6">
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
            className="fixed bottom-20 md:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 px-4 py-3 rounded-xl bg-espresso text-ivory text-xs sm:text-sm font-medium shadow-lg text-center sm:text-left"
          >
            {toast}
          </div>
        )}

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-card border border-espresso/12 p-4 sm:p-5">
            <span className="text-xs text-muted">Total pieces in shop</span>
            <p className="mt-1 font-serif text-2xl sm:text-3xl font-semibold text-espresso tabular-nums">
              {stats.totalPieces}
            </p>
            <span className="text-xs text-cocoa">
              Across {stats.activeStyles} active styles
            </span>
          </div>

          <div className="rounded-2xl bg-card border border-espresso/12 p-4 sm:p-5">
            <span className="text-xs text-muted">Last-piece alerts</span>
            <p className="mt-1 font-serif text-2xl sm:text-3xl font-semibold text-terracotta tabular-nums">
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
            <p className="mt-1 font-serif text-xl sm:text-3xl font-semibold text-espresso tabular-nums">
              {formatINR(stats.totalRetailValue)}
            </p>
            <span className="text-xs text-cocoa tabular-nums">
              Cost: {formatINR(stats.totalCostValue)}
            </span>
          </div>

          <div className="rounded-2xl bg-card border border-espresso/12 p-4 sm:p-5">
            <span className="text-xs text-muted">WhatsApp inquiries</span>
            <p className="mt-1 font-serif text-2xl sm:text-3xl font-semibold text-sage tabular-nums">
              {stats.totalWhatsAppClicks}
            </p>
            <span className="text-xs text-cocoa">
              Customer reserve taps
            </span>
          </div>
        </div>

        <VoiceCommandBar
          targetScreen="dashboard"
          compact
          title="Counter Voice Control (Speak to Gemini AI)"
          examples={[
            "Add cotton shirt 499 M 3 L 2",
            "Show sold out",
            "Search kurti",
          ]}
          inventorySummary={inventorySummary}
          onAction={handleDashboardVoiceAction}
        />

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
                label={`In stock (${stats.activeStyles})`}
                panelId="admin-panel-in-stock"
              />
              <Tab
                value="sold-out"
                label={`Sold out (${stats.soldOutOrHidden})`}
                panelId="admin-panel-sold-out"
              />
              <Tab
                value="featured-3d"
                label={`3D picks (${stats.featured3dCount})`}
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
                startIcon={<Search className="w-4 h-4 text-muted shrink-0" strokeWidth={1.5} />}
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
              className="rounded-2xl bg-card border border-espresso/12 p-5 sm:p-8 max-w-2xl space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-serif text-2xl font-semibold text-espresso">
                  Storefront banner and contact settings
                </h2>

                <div className="shrink-0">
                  <Switch
                    label="Auto-correct with permission"
                    value={settingsMonitor.autoCorrectEnabled}
                    onChange={settingsMonitor.setAutoCorrectEnabled}
                    size="sm"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-ivory border border-espresso/12 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-espresso min-w-0">
                  <SpellCheck className="w-4 h-4 text-caramel shrink-0" strokeWidth={1.6} />
                  {settingsMonitor.isChecking || settingsMonitor.aiChecking ? (
                    <span className="text-cocoa">
                      Checking banner &amp; hero text boxes…
                    </span>
                  ) : settingsMonitor.pendingFieldCount > 0 ? (
                    <span className="text-terracotta font-semibold">
                      {Math.max(
                        settingsMonitor.allIssues.length,
                        settingsMonitor.pendingFieldCount
                      )}{" "}
                      spelling/grammar{" "}
                      {settingsMonitor.allIssues.length === 1 ? "fix" : "fixes"} suggested below
                    </span>
                  ) : (
                    <span className="text-sage">
                      {settingsMonitor.summaryNote ||
                        "All storefront text boxes checked — no spelling or grammar errors"}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {settingsMonitor.lastBatchUndo && (
                    <button
                      type="button"
                      onClick={settingsMonitor.undoLastBatch}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sand text-espresso text-xs font-medium hover:bg-blush transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                      <span>Undo</span>
                    </button>
                  )}

                  {settingsMonitor.pendingFieldCount > 0 && (
                    <Button
                      label={`Fix all (${settingsMonitor.pendingFieldCount})`}
                      variant="primary"
                      size="sm"
                      onClick={settingsMonitor.applyAllFixes}
                    />
                  )}

                  <Button
                    label={settingsMonitor.aiChecking ? "Checking" : "Deep check"}
                    variant="secondary"
                    size="sm"
                    isLoading={settingsMonitor.aiChecking}
                    onClick={() => void settingsMonitor.runDeepCheck()}
                  />
                </div>
              </div>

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

              <div>
                <TextInput
                  label="Announcement strip text"
                  value={settings.announcement_text}
                  onChange={(val) =>
                    setSettings((s) => ({ ...s, announcement_text: val }))
                  }
                  width="100%"
                />
                <FieldMonitorHint
                  status={settingsMonitor.fieldStatuses.announcement_text}
                  isChecking={settingsMonitor.isChecking}
                  autoCorrectEnabled={settingsMonitor.autoCorrectEnabled}
                  onApplyFix={() => settingsMonitor.applyFieldFix("announcement_text")}
                  onUndoFix={() => settingsMonitor.undoFieldFix("announcement_text")}
                />
              </div>

              <div>
                <TextInput
                  label="Hero headline"
                  value={settings.hero_heading}
                  onChange={(val) =>
                    setSettings((s) => ({ ...s, hero_heading: val }))
                  }
                  width="100%"
                />
                <FieldMonitorHint
                  status={settingsMonitor.fieldStatuses.hero_heading}
                  isChecking={settingsMonitor.isChecking}
                  autoCorrectEnabled={settingsMonitor.autoCorrectEnabled}
                  onApplyFix={() => settingsMonitor.applyFieldFix("hero_heading")}
                  onUndoFix={() => settingsMonitor.undoFieldFix("hero_heading")}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-espresso mb-1.5">
                  Hero description
                </label>
                <textarea
                  rows={3}
                  value={settings.hero_subtext}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, hero_subtext: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-ivory border border-espresso/20 text-sm text-espresso"
                />
                <FieldMonitorHint
                  status={settingsMonitor.fieldStatuses.hero_subtext}
                  isChecking={settingsMonitor.isChecking}
                  autoCorrectEnabled={settingsMonitor.autoCorrectEnabled}
                  onApplyFix={() => settingsMonitor.applyFieldFix("hero_subtext")}
                  onUndoFix={() => settingsMonitor.undoFieldFix("hero_subtext")}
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
                label={savingSettings ? "Saving" : "Save store settings"}
                variant="primary"
                size="lg"
                isLoading={savingSettings}
              />
            </form>
          ) : displayedProducts.length === 0 ? (
            <div className="rounded-2xl bg-card border border-espresso/12 p-8 sm:p-10 text-center space-y-4">
              <Package className="w-8 h-8 text-muted mx-auto" strokeWidth={1.5} />
              <p className="font-serif text-2xl font-medium text-espresso">
                No garments in this view
              </p>
              <Button
                label="Add new lot item"
                variant="primary"
                href="/admin/add"
                icon={<Plus className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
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
                          <span className="truncate">
                            {product.sku} / {product.category}
                          </span>
                          <span className="inline-flex items-center gap-1 text-sage tabular-nums shrink-0">
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                            {product.whatsapp_clicks}
                          </span>
                        </div>

                        <h3 className="mt-0.5 font-serif text-lg font-semibold text-espresso truncate">
                          {product.name}
                        </h3>

                        <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm">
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
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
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
                              <Minus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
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
                              <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Quick Flags & Edit / Delete Actions */}
                    <div className="pt-2.5 border-t border-espresso/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleFlag(
                              product.id,
                              "is_featured_3d",
                              !product.is_featured_3d
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${
                            product.is_featured_3d
                              ? "bg-espresso text-ivory"
                              : "bg-sand text-cocoa hover:text-espresso"
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                          <span>
                            {product.is_featured_3d ? "In 3D" : "3D"}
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
                          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg font-medium bg-ivory border border-espresso/20 text-espresso"
                        >
                          {product.is_published ? (
                            <>
                              <Eye className="w-3.5 h-3.5 text-sage shrink-0" strokeWidth={1.5} />
                              <span>Live</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5 text-muted shrink-0" strokeWidth={1.5} />
                              <span>Hidden</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setEditingProduct(product)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg font-medium bg-sand text-espresso hover:bg-blush transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                          <span>Edit</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            id: product.id,
                            name: product.name,
                          })
                        }
                        aria-label={`Delete ${product.name}`}
                        className="w-9 h-9 rounded-lg text-muted hover:text-terracotta hover:bg-terracotta/10 flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Dock for Android APK & Phone Use */}
      <nav
        aria-label="Admin quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-ivory/96 backdrop-blur-md border-t border-espresso/15 px-2.5 py-2 flex items-center justify-between gap-1.5"
      >
        <button
          type="button"
          onClick={() => setTab("in-stock")}
          className={`flex-1 min-h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            tab === "in-stock" || tab === "sold-out"
              ? "bg-sand text-espresso"
              : "bg-card text-cocoa border border-espresso/15"
          }`}
        >
          <Package className="w-4 h-4 shrink-0" strokeWidth={1.5} />
          <span>Stock</span>
        </button>

        <Link
          href="/admin/add"
          className="flex-1 min-h-11 rounded-xl bg-espresso text-ivory text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4 shrink-0" strokeWidth={1.6} />
          <span>Add</span>
        </Link>

        <button
          type="button"
          onClick={() => setTab("featured-3d")}
          className={`flex-1 min-h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            tab === "featured-3d"
              ? "bg-sand text-espresso"
              : "bg-card text-cocoa border border-espresso/15"
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" strokeWidth={1.5} />
          <span>3D</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("settings")}
          className={`flex-1 min-h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            tab === "settings"
              ? "bg-sand text-espresso"
              : "bg-card text-cocoa border border-espresso/15"
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" strokeWidth={1.5} />
          <span>Settings</span>
        </button>
      </nav>

      {/* Edit Product + JM Smart Bot Dialog */}
      <ProductEditModal
        key={editingProduct?.id ?? "closed"}
        product={editingProduct}
        onClose={() => setEditingProduct(null)}
        onSaved={(updated) => {
          setProducts((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          showToast(`Updated "${updated.name}"`);
        }}
      />

      {/* Native-Friendly Delete Confirmation Dialog */}
      <Dialog
        isOpen={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
        width={420}
        padding={0}
        purpose="form"
      >
        <div className="bg-ivory text-espresso p-5 sm:p-6 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-espresso">
            Remove garment from inventory?
          </h2>
          <p className="text-sm text-cocoa leading-relaxed">
            This will permanently remove{" "}
            <strong className="text-espresso">{pendingDelete?.name}</strong> and its rack size counts.
          </p>
          <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-2">
            <Button
              label="Cancel"
              variant="secondary"
              size="md"
              isDisabled={deleting}
              onClick={() => setPendingDelete(null)}
            />
            <Button
              label={deleting ? "Removing..." : "Yes, delete"}
              variant="primary"
              size="md"
              isLoading={deleting}
              onClick={handleConfirmDelete}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
