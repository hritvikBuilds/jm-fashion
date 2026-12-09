"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ArrowLeft, Camera, Minus, Plus, Trash2 } from "lucide-react";
import { createProductAction } from "@/app/admin/actions";
import { GarmentImage } from "@/components/GarmentImage";
import { compressImageToWebP } from "@/lib/image-compress";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  ALL_STANDARD_SIZES,
  ALL_WAIST_SIZES,
  COMMON_FABRICS,
  PRODUCT_CATEGORIES,
  type GenderCategory,
  type ProductCategory,
} from "@/lib/types";
import {
  MAX_COMPRESSED_IMAGE_BYTES,
  validateRasterImageFile,
} from "@/lib/validation";

interface QuickAddFormProps {
  suggestedNextSku: string;
  isDemoMode: boolean;
}

export function QuickAddForm({
  suggestedNextSku,
  isDemoMode,
}: QuickAddFormProps) {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [sku, setSku] = useState(suggestedNextSku);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<GenderCategory>("men");
  const [category, setCategory] = useState<ProductCategory>("Shirts");
  const [fabric, setFabric] = useState<string>("Pure Cotton");
  const [color, setColor] = useState("");
  const [description, setDescription] = useState("");
  const [sellingPrice, setSellingPrice] = useState("449");
  const [mrp, setMrp] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [badgeLabel, setBadgeLabel] = useState("Fresh lot");
  const [isPublished, setIsPublished] = useState(true);
  const [isFeatured3d, setIsFeatured3d] = useState(false);

  const [sizeQuantities, setSizeQuantities] = useState<Record<string, number>>({
    L: 1,
  });

  const [images, setImages] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isWaistCategory =
    category === "Jeans" || category === "Trousers & Lowers";
  const sizeChips = isWaistCategory ? ALL_WAIST_SIZES : ALL_STANDARD_SIZES;

  const toggleSizeChip = (size: string) => {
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

  const adjustChipQty = (size: string, delta: number) => {
    setSizeQuantities((prev) => {
      const current = prev[size] ?? 0;
      const updated = current + delta;
      if (updated <= 0) {
        const next = { ...prev };
        delete next[size];
        return next;
      }
      return { ...prev, [size]: updated };
    });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setUploadingImages(true);
    setErrorMessage(null);

    try {
      const files = Array.from(fileList).slice(0, 4);
      const uploadedUrls: string[] = [];

      for (const rawFile of files) {
        const rawCheck = validateRasterImageFile(rawFile);
        if (!rawCheck.ok) {
          throw new Error(rawCheck.error);
        }

        const compressed = await compressImageToWebP(rawFile);
        const compressedCheck = validateRasterImageFile(
          compressed,
          MAX_COMPRESSED_IMAGE_BYTES
        );
        if (!compressedCheck.ok) {
          throw new Error(compressedCheck.error);
        }

        if (supabaseReady) {
          const supabase = createBrowserSupabaseClient();
          if (!supabase) continue;

          const ext =
            compressed.type === "image/png"
              ? "png"
              : compressed.type === "image/jpeg"
              ? "jpg"
              : "webp";
          const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
          const filePath = `lots/${fileName}`;

          const { error: uploadErr } = await supabase.storage
            .from("product-images")
            .upload(filePath, compressed, {
              contentType: compressed.type,
              upsert: false,
            });

          if (uploadErr) {
            throw new Error(uploadErr.message);
          }

          const {
            data: { publicUrl },
          } = supabase.storage.from("product-images").getPublicUrl(filePath);
          uploadedUrls.push(publicUrl);
        } else {
          uploadedUrls.push(URL.createObjectURL(compressed));
        }
      }

      setImages((prev) => [...prev, ...uploadedUrls].slice(0, 4));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to upload photo"
      );
    } finally {
      setUploadingImages(false);
      e.target.value = "";
    }
  };

  const incrementSkuString = (currentSku: string): string => {
    const match = currentSku.match(/^(.*?)(\d+)$/);
    if (!match) return `JM-${Math.floor(100 + Math.random() * 900)}`;
    const prefix = match[1];
    const num = parseInt(match[2], 10) + 1;
    return `${prefix}${num}`;
  };

  const handleSave = async (keepDefaultsForNext: boolean) => {
    setErrorMessage(null);
    setStatusMessage(null);

    if (!name.trim()) {
      setErrorMessage("Enter a garment name (for example, Navy Cotton Shirt).");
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
      setErrorMessage("Tap at least 1 available size for this lot.");
      return;
    }

    setSubmitting(true);
    const result = await createProductAction({
      sku: sku.trim() || suggestedNextSku,
      name: name.trim(),
      gender,
      category,
      fabric,
      color: color.trim() || "Assorted",
      description:
        description.trim() ||
        "Fresh wholesale godown lot available at JM Fashion, Main Mahavir Chowk, Gurugram.",
      selling_price: parsedPrice,
      mrp: mrp ? parseInt(mrp, 10) : null,
      cost_price: costPrice ? parseInt(costPrice, 10) : null,
      is_published: isPublished,
      is_featured_3d: isFeatured3d,
      badge_label: badgeLabel.trim() || null,
      images,
      variants,
    });
    setSubmitting(false);

    if (!result.ok) {
      setErrorMessage(result.error || "Could not save garment.");
      return;
    }

    if (keepDefaultsForNext) {
      const nextSku = incrementSkuString(sku);
      setSku(nextSku);
      setName("");
      setColor("");
      setImages([]);
      setStatusMessage(
        result.isDemo
          ? `Preview verified (${name.trim()}). Connect Supabase in .env.local to save permanently.`
          : `Saved "${name.trim()}" (${sku}). Ready for the next item.`
      );
    } else {
      router.push("/admin");
      router.refresh();
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 sm:py-10">
      <div className="flex items-center justify-between gap-3 mb-6">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-cocoa hover:text-espresso"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
          <span>Back to inventory</span>
        </Link>

        {isDemoMode && <Badge variant="neutral" label="Preview mode" />}
      </div>

      <div className="rounded-2xl bg-card border border-espresso/14 p-5 sm:p-8 space-y-6">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-espresso">
            Quick add garment
          </h1>
          <p className="mt-1 text-sm text-cocoa">
            Snap photo, tap only the sizes present in this bundle, set ₹ price, and publish.
          </p>
        </div>

        {statusMessage && <Banner status="success" title={statusMessage} />}
        {errorMessage && <Banner status="error" title={errorMessage} />}

        {/* 1. Photo Capture */}
        <div>
          <label className="block text-xs font-medium text-espresso mb-2">
            1. Garment photos (compressed to WebP before upload)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="w-24 h-28 rounded-xl border-2 border-dashed border-espresso/25 bg-ivory hover:border-espresso/50 flex flex-col items-center justify-center gap-1.5 cursor-pointer text-xs font-medium text-cocoa transition-colors">
              <Camera className="w-5 h-5 text-espresso" strokeWidth={1.5} />
              <span>{uploadingImages ? "Saving..." : "Snap / pick"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handlePhotoUpload}
                disabled={uploadingImages}
                className="hidden"
              />
            </label>

            {images.map((url, idx) => (
              <div
                key={url + idx}
                className="relative w-24 h-28 rounded-xl overflow-hidden border border-espresso/15 bg-sand"
              >
                <GarmentImage
                  src={url}
                  alt={`Preview ${idx + 1}`}
                  sizes="96px"
                  allowBlob
                  className="object-cover"
                />
                <button
                  type="button"
                  onClick={() =>
                    setImages((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label="Remove photo"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-espresso/85 text-white flex items-center justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 2. Name & SKU */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <TextInput
              label="2. Item name"
              value={name}
              onChange={setName}
              placeholder="Navy cotton checked casual shirt"
              isRequired
              width="100%"
            />
          </div>

          <TextInput
            label="Tag / SKU code"
            value={sku}
            onChange={(v) => setSku(v.toUpperCase())}
            isRequired
            width="100%"
          />
        </div>

        {/* 3. Section, Category, Fabric */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <span className="block text-xs font-medium text-espresso mb-1.5">
              Section
            </span>
            <SegmentedControl
              value={gender}
              onChange={(val) => setGender(val as GenderCategory)}
              label="Garment section"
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
              onChange={(e) => {
                const nextCat = e.target.value as ProductCategory;
                setCategory(nextCat);
                if (nextCat === "Jeans" || nextCat === "Trousers & Lowers") {
                  setSizeQuantities({ "32": 1 });
                } else {
                  setSizeQuantities({ L: 1 });
                }
              }}
              className="w-full px-3 py-2 rounded-lg bg-ivory border border-espresso/20 text-sm text-espresso"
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
              className="w-full px-3 py-2 rounded-lg bg-ivory border border-espresso/20 text-sm text-espresso"
            >
              {COMMON_FABRICS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 4. Available Sizes */}
        <div className="pt-4 border-t border-espresso/12 space-y-3">
          <div>
            <span className="block text-xs font-semibold text-espresso">
              3. Tap available sizes in this bundle
            </span>
            <p className="text-xs text-cocoa">
              Only tap the sizes you physically have in stock. Adjust piece counts with + or -.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {sizeChips.map((size) => {
              const qty = sizeQuantities[size];
              const active = qty !== undefined;
              return (
                <div
                  key={size}
                  className={`inline-flex items-center rounded-lg overflow-hidden transition-colors ${
                    active
                      ? "bg-espresso text-ivory"
                      : "bg-sand text-espresso"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSizeChip(size)}
                    className="px-3 py-2 text-xs font-semibold"
                  >
                    {size}
                  </button>

                  {active && (
                    <div className="flex items-center bg-espresso-hover px-1.5 py-1 gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => adjustChipQty(size, -1)}
                        aria-label={`Decrease ${size}`}
                        className="w-5 h-5 rounded bg-white/15 flex items-center justify-center hover:bg-white/25"
                      >
                        <Minus className="w-3 h-3" strokeWidth={1.5} />
                      </button>
                      <span className="w-4 text-center font-semibold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustChipQty(size, 1)}
                        aria-label={`Increase ${size}`}
                        className="w-5 h-5 rounded bg-white/15 flex items-center justify-center hover:bg-white/25"
                      >
                        <Plus className="w-3 h-3" strokeWidth={1.5} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 5. Pricing */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
            placeholder="899"
            inputMode="numeric"
            isOptional
            width="100%"
          />
          <TextInput
            label="Godown cost (₹ private)"
            value={costPrice}
            onChange={setCostPrice}
            placeholder="Hidden from customers"
            inputMode="numeric"
            isOptional
            width="100%"
          />
        </div>

        {/* 6. Color, Tag, Note */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextInput
            label="Color / shade"
            value={color}
            onChange={setColor}
            placeholder="Navy blue"
            isOptional
            width="100%"
          />
          <TextInput
            label="Tag label"
            value={badgeLabel}
            onChange={setBadgeLabel}
            placeholder="Fresh lot / Value pick"
            isOptional
            width="100%"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-espresso mb-1.5">
            Short note
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Soft summer cotton, regular fit, fresh factory lot"
            className="w-full px-3.5 py-2.5 rounded-lg bg-ivory border border-espresso/20 text-sm text-espresso"
          />
        </div>

        {/* Toggles */}
        <div className="flex flex-wrap gap-6 pt-1">
          <Switch
            label="Publish live on website"
            value={isPublished}
            onChange={setIsPublished}
          />
          <Switch
            label="Feature in homepage 3D carousel"
            value={isFeatured3d}
            onChange={setIsFeatured3d}
          />
        </div>

        {/* Submit Actions */}
        <div className="pt-4 border-t border-espresso/12 flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Button
              label={submitting ? "Saving" : "Save & add next"}
              variant="secondary"
              size="lg"
              width="100%"
              isLoading={submitting}
              isDisabled={uploadingImages}
              onClick={() => handleSave(true)}
            />
          </div>

          <Button
            label={submitting ? "Saving" : "Save & open dashboard"}
            variant="primary"
            size="lg"
            isLoading={submitting}
            isDisabled={uploadingImages}
            onClick={() => handleSave(false)}
          />
        </div>
        <p className="text-xs text-muted">
          &ldquo;Save &amp; add next&rdquo; keeps the same category and rate ready for the next bundle item.
        </p>
      </div>
    </div>
  );
}
