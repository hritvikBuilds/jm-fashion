"use client";

import { useCallback, useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog } from "@astryxdesign/core/Dialog";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Minus, Plus, X } from "lucide-react";
import { updateProductAction } from "@/app/admin/actions";
import {
  AdminBotAssistant,
  type BotWatchedFields,
} from "@/components/admin/AdminBotAssistant";
import { FieldMonitorHint } from "@/components/admin/FieldMonitorHint";
import { VoiceCommandBar } from "@/components/admin/VoiceCommandBar";
import { useWritingMonitor } from "@/hooks/useWritingMonitor";
import {
  ALL_STANDARD_SIZES,
  ALL_WAIST_SIZES,
  COMMON_FABRICS,
  PRODUCT_CATEGORIES,
  type GenderCategory,
  type Product,
  type ProductCategory,
} from "@/lib/types";
import type { VoiceFormUpdates } from "@/lib/voice-parser";

interface ProductEditModalProps {
  product: Product | null;
  onClose: () => void;
  onSaved: (updated: Product) => void;
}

export function ProductEditModal({
  product,
  onClose,
  onSaved,
}: ProductEditModalProps) {
  const [sku, setSku] = useState(product?.sku ?? "");
  const [name, setName] = useState(product?.name ?? "");
  const [gender, setGender] = useState<GenderCategory>(
    product?.gender ?? "men"
  );
  const [category, setCategory] = useState<ProductCategory>(
    product?.category ?? "Shirts"
  );
  const [fabric, setFabric] = useState(product?.fabric ?? "Pure Cotton");
  const [color, setColor] = useState(product?.color ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [sellingPrice, setSellingPrice] = useState(
    product ? String(product.selling_price) : "449"
  );
  const [mrp, setMrp] = useState(
    product?.mrp ? String(product.mrp) : ""
  );
  const [costPrice, setCostPrice] = useState(
    product?.cost_price !== null && product?.cost_price !== undefined
      ? String(product.cost_price)
      : ""
  );
  const [badgeLabel, setBadgeLabel] = useState(product?.badge_label ?? "");
  const [isPublished, setIsPublished] = useState(product?.is_published ?? true);
  const [isFeatured3d, setIsFeatured3d] = useState(
    product?.is_featured_3d ?? false
  );
  const [sizeQuantities, setSizeQuantities] = useState<Record<string, number>>(
    () => {
      const map: Record<string, number> = {};
      for (const v of product?.variants ?? []) {
        map[v.size_label] = v.stock_qty;
      }
      return map;
    }
  );

  const [promptText, setPromptText] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const applyRichFormUpdates = useCallback((updates: VoiceFormUpdates) => {
    if (updates.name !== undefined) setName(updates.name);
    if (updates.gender !== undefined) setGender(updates.gender);
    if (updates.category !== undefined) setCategory(updates.category);
    if (updates.fabric !== undefined) setFabric(updates.fabric);
    if (updates.color !== undefined) setColor(updates.color);
    if (updates.selling_price !== undefined) {
      setSellingPrice(String(updates.selling_price));
    }
    if (updates.mrp !== undefined) {
      setMrp(updates.mrp === null ? "" : String(updates.mrp));
    }
    if (updates.cost_price !== undefined) {
      setCostPrice(updates.cost_price === null ? "" : String(updates.cost_price));
    }
    if (updates.badge_label !== undefined) setBadgeLabel(updates.badge_label);
    if (updates.description !== undefined) setDescription(updates.description);
    if (updates.is_featured_3d !== undefined) setIsFeatured3d(updates.is_featured_3d);
    if (updates.sizes && updates.sizes.length > 0) {
      setSizeQuantities((prev) => {
        const next = { ...prev };
        for (const s of updates.sizes || []) {
          if (s.stock_qty >= 0) next[s.size_label] = s.stock_qty;
        }
        return next;
      });
    }
  }, []);

  const handleApplyBotFields = useCallback(
    (updates: Partial<BotWatchedFields & { prompt: string }>) => {
      if (updates.name !== undefined) setName(updates.name);
      if (updates.fabric !== undefined) setFabric(updates.fabric);
      if (updates.color !== undefined) setColor(updates.color);
      if (updates.badge_label !== undefined) setBadgeLabel(updates.badge_label);
      if (updates.description !== undefined) setDescription(updates.description);
      if (updates.prompt !== undefined) setPromptText(updates.prompt);
    },
    []
  );

  const monitor = useWritingMonitor({
    fields: product
      ? {
          name: { value: name, kind: "name", label: "Item name" },
          color: { value: color, kind: "color", label: "Color" },
          badge_label: {
            value: badgeLabel,
            kind: "badge",
            label: "Badge tag",
          },
          description: {
            value: description,
            kind: "description",
            label: "Description",
          },
          prompt: { value: promptText, kind: "prompt", label: "Bot prompt" },
        }
      : {},
    onApplyUpdates: handleApplyBotFields,
  });

  if (!product) return null;

  const isWaistCategory =
    category === "Jeans" || category === "Trousers & Lowers";
  const sizeChips = Array.from(
    new Set([
      ...(isWaistCategory ? ALL_WAIST_SIZES : ALL_STANDARD_SIZES),
      ...Object.keys(sizeQuantities),
    ])
  );

  const toggleSize = (size: string) => {
    setSizeQuantities((prev) => {
      const next = { ...prev };
      if (next[size] !== undefined) {
        delete next[size];
      } else {
        next[size] = 1;
      }
      return next;
    });
  };

  const adjustSizeQty = (size: string, delta: number) => {
    setSizeQuantities((prev) => {
      const nextVal = Math.max(0, (prev[size] ?? 0) + delta);
      return { ...prev, [size]: nextVal };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!name.trim()) {
      setErrorMessage("Garment name cannot be empty.");
      return;
    }

    const parsedPrice = parseInt(sellingPrice, 10);
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      setErrorMessage("Enter a valid selling price in ₹.");
      return;
    }

    const variants = Object.entries(sizeQuantities).map(
      ([size_label, stock_qty]) => ({
        size_label,
        stock_qty,
      })
    );

    if (variants.length === 0) {
      setErrorMessage("Keep at least 1 size option selected.");
      return;
    }

    const parsedMrp = mrp ? parseInt(mrp, 10) : null;
    const parsedCost = costPrice ? parseInt(costPrice, 10) : null;

    setSaving(true);
    const res = await updateProductAction({
      id: product.id,
      sku: sku.trim(),
      name: name.trim(),
      gender,
      category,
      fabric,
      color: color.trim() || "Assorted",
      description: description.trim(),
      selling_price: parsedPrice,
      mrp: parsedMrp,
      cost_price: parsedCost,
      is_published: isPublished,
      is_featured_3d: isFeatured3d,
      badge_label: badgeLabel.trim() || null,
      images: product.images,
      variants,
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMessage(res.error || "Failed to save changes.");
      return;
    }

    onSaved({
      ...product,
      sku: sku.trim().toUpperCase(),
      name: name.trim(),
      gender,
      category,
      fabric,
      color: color.trim() || "Assorted",
      description: description.trim(),
      selling_price: parsedPrice,
      mrp: parsedMrp,
      cost_price: parsedCost,
      is_published: isPublished,
      is_featured_3d: isFeatured3d,
      badge_label: badgeLabel.trim() || null,
      variants: variants.map((v, idx) => ({
        id:
          product.variants.find((ev) => ev.size_label === v.size_label)?.id ??
          `${product.id}-${v.size_label}-${idx}`,
        product_id: product.id,
        size_label: v.size_label,
        stock_qty: v.stock_qty,
      })),
    });
    onClose();
  };

  return (
    <Dialog
      isOpen={Boolean(product)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={780}
      maxHeight="92dvh"
      padding={0}
      purpose="form"
    >
      <form
        onSubmit={handleSave}
        className="relative bg-ivory text-espresso overflow-y-auto max-h-[90dvh] px-4 pt-4 pb-0 sm:px-6 sm:pt-6 sm:pb-0 space-y-5"
      >
        <div className="flex items-center justify-between gap-3 border-b border-espresso/12 pb-3 pr-10">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-espresso">
              Edit {product.sku}
            </h2>
            <p className="text-xs text-cocoa">
              Update stock, pricing, grammar, or generate descriptions with JM Smart Bot.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-card border border-espresso/15 text-espresso flex items-center justify-center hover:bg-espresso hover:text-ivory transition-colors"
          >
            <X className="w-4 h-4 shrink-0" strokeWidth={1.5} />
          </button>
        </div>

        {errorMessage && <Banner status="error" title={errorMessage} />}

        <VoiceCommandBar
          targetScreen="edit"
          compact
          title="Speak changes (Voice → Edit Item)"
          examples={[
            "Set price 549 and L size 4 pieces",
            "Change color navy blue, feature in 3D",
          ]}
          context={{ gender, category, fabric }}
          onAction={(action) => {
            if (action.formUpdates) applyRichFormUpdates(action.formUpdates);
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <TextInput
              label="Item name"
              value={name}
              onChange={setName}
              isRequired
              width="100%"
            />
            <FieldMonitorHint
              status={monitor.fieldStatuses.name}
              isChecking={monitor.isChecking}
              autoCorrectEnabled={monitor.autoCorrectEnabled}
              onApplyFix={() => monitor.applyFieldFix("name")}
              onUndoFix={() => monitor.undoFieldFix("name")}
            />
          </div>
          <TextInput
            label="SKU code"
            value={sku}
            onChange={(val) => setSku(val.toUpperCase())}
            isRequired
            width="100%"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
          <div>
            <span className="block text-xs font-medium text-espresso mb-1.5">
              Section
            </span>
            <SegmentedControl
              value={gender}
              onChange={(val) => setGender(val as GenderCategory)}
              label="Edit garment section"
              size="sm"
              layout="fill"
            >
              <SegmentedControlItem value="men" label="Men" />
              <SegmentedControlItem value="women" label="Women" />
              <SegmentedControlItem value="unisex" label="Unisex" />
            </SegmentedControl>
          </div>

          <div>
            <label className="block text-xs font-medium text-espresso mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ProductCategory)}
              className="w-full min-h-9 px-3 py-2 rounded-lg bg-card border border-espresso/20 text-sm text-espresso"
            >
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-espresso mb-1.5">
              Fabric
            </label>
            <select
              value={fabric}
              onChange={(e) => setFabric(e.target.value)}
              className="w-full min-h-9 px-3 py-2 rounded-lg bg-card border border-espresso/20 text-sm text-espresso"
            >
              {COMMON_FABRICS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <TextInput
            label="Selling price (₹)"
            value={sellingPrice}
            onChange={setSellingPrice}
            inputMode="numeric"
            isRequired
            width="100%"
          />
          <TextInput
            label="Compare MRP (₹)"
            value={mrp}
            onChange={setMrp}
            inputMode="numeric"
            isOptional
            width="100%"
          />
          <TextInput
            label="Godown cost (₹ private)"
            value={costPrice}
            onChange={setCostPrice}
            inputMode="numeric"
            isOptional
            width="100%"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <TextInput
              label="Color / shade"
              value={color}
              onChange={setColor}
              isOptional
              width="100%"
            />
            <FieldMonitorHint
              status={monitor.fieldStatuses.color}
              isChecking={monitor.isChecking}
              autoCorrectEnabled={monitor.autoCorrectEnabled}
              onApplyFix={() => monitor.applyFieldFix("color")}
              onUndoFix={() => monitor.undoFieldFix("color")}
            />
          </div>
          <div>
            <TextInput
              label="Badge tag"
              value={badgeLabel}
              onChange={setBadgeLabel}
              isOptional
              width="100%"
            />
            <FieldMonitorHint
              status={monitor.fieldStatuses.badge_label}
              isChecking={monitor.isChecking}
              autoCorrectEnabled={monitor.autoCorrectEnabled}
              onApplyFix={() => monitor.applyFieldFix("badge_label")}
              onUndoFix={() => monitor.undoFieldFix("badge_label")}
            />
          </div>
        </div>

        {/* Sizes */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-espresso">
            Sizes &amp; rack counts
          </span>
          <div className="flex flex-wrap gap-2">
            {sizeChips.map((size) => {
              const qty = sizeQuantities[size];
              const active = qty !== undefined;
              return (
                <div
                  key={size}
                  className={`inline-flex items-center rounded-xl overflow-hidden border ${
                    active
                      ? "bg-espresso text-ivory border-espresso"
                      : "bg-card text-espresso border-espresso/20"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSize(size)}
                    className="px-3 py-2 text-xs font-semibold min-h-9"
                  >
                    {size}
                  </button>
                  {active && (
                    <div className="flex items-center bg-espresso-hover px-1.5 py-1 gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => adjustSizeQty(size, -1)}
                        aria-label={`Decrease ${size}`}
                        className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center hover:bg-white/25"
                      >
                        <Minus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                      </button>
                      <span className="w-5 text-center font-semibold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustSizeQty(size, 1)}
                        aria-label={`Increase ${size}`}
                        className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center hover:bg-white/25"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <AdminBotAssistant
          fields={{
            name,
            fabric,
            color,
            badge_label: badgeLabel,
            description,
          }}
          onApplyFields={handleApplyBotFields}
          promptText={promptText}
          onPromptChange={setPromptText}
          monitor={monitor}
          images={product.images}
          context={{
            gender,
            category,
            selling_price: parseInt(sellingPrice, 10) || undefined,
            mrp: mrp ? parseInt(mrp, 10) || null : null,
            sizes: Object.keys(sizeQuantities),
          }}
        />

        <div>
          <label className="block text-xs font-medium text-espresso mb-1.5">
            Customer description
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-card border border-espresso/20 text-sm text-espresso leading-relaxed"
          />
          <FieldMonitorHint
            status={monitor.fieldStatuses.description}
            isChecking={monitor.isChecking}
            autoCorrectEnabled={monitor.autoCorrectEnabled}
            onApplyFix={() => monitor.applyFieldFix("description")}
            onUndoFix={() => monitor.undoFieldFix("description")}
          />
        </div>

        <div className="flex flex-wrap gap-5">
          <Switch
            label="Publish live on website"
            value={isPublished}
            onChange={setIsPublished}
          />
          <Switch
            label="Feature in 3D carousel"
            value={isFeatured3d}
            onChange={setIsFeatured3d}
          />
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 px-4 py-3.5 sm:-mx-6 sm:px-6 sm:py-4 bg-ivory border-t border-espresso/12 flex flex-col sm:flex-row justify-end gap-2.5">
          <Button
            label="Cancel"
            variant="secondary"
            size="lg"
            onClick={onClose}
          />
          <Button
            type="submit"
            label={saving ? "Saving..." : "Save changes"}
            variant="primary"
            size="lg"
            isLoading={saving}
          />
        </div>
      </form>
    </Dialog>
  );
}
