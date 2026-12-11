"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { isAuthorizedAdminUser } from "@/lib/supabase/admin-auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  PRODUCT_CATEGORIES,
  type GenderCategory,
  type ProductCategory,
} from "@/lib/types";
import {
  isAllowedStoredImageUrl,
  sanitizeExternalHttpUrl,
} from "@/lib/url-safety";
import {
  cleanBoundedText,
  isUuid,
  normalizeWhatsappDigits,
} from "@/lib/validation";

interface ActionResult<T = unknown> {
  ok: boolean;
  error?: string;
  isDemo?: boolean;
  data?: T;
}

const VALID_GENDERS = new Set<GenderCategory>(["men", "women", "unisex"]);
const VALID_CATEGORIES = new Set<ProductCategory>(PRODUCT_CATEGORIES);
const DEFAULT_GARMENT_IMAGE = "/images/products/mens-indigo-shirt.svg";

async function requireAuthenticatedAdmin() {
  if (!isSupabaseConfigured()) {
    return { supabase: null, user: null, isDemo: true as const };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { supabase: null, user: null, isDemo: false as const };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!isAuthorizedAdminUser(user)) {
    return { supabase, user: null, isDemo: false as const };
  }

  return { supabase, user, isDemo: false as const };
}

function invalidateInventoryCache() {
  updateTag("inventory");
  revalidatePath("/");
  revalidatePath("/admin");
}

function makeSlug(name: string, sku: string) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const suffix = sku.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `${base}-${suffix}`.slice(0, 80);
}

function parseBoundedInt(
  value: unknown,
  min: number,
  max: number
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const intVal = Math.trunc(value);
  if (intVal < min || intVal > max) return null;
  return intVal;
}

export async function signOutAdminAction() {
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
  }
  redirect("/admin/login");
}

export async function adjustVariantStockAction(
  variantId: string,
  delta: number
): Promise<ActionResult<{ newQty: number }>> {
  const { supabase, user, isDemo } = await requireAuthenticatedAdmin();
  if (isDemo) {
    return { ok: true, isDemo: true };
  }
  if (!supabase || !user) {
    return { ok: false, error: "Please log in as admin first." };
  }

  if (!isUuid(variantId)) {
    return { ok: false, error: "Invalid variant identifier." };
  }

  if (
    typeof delta !== "number" ||
    !Number.isInteger(delta) ||
    delta === 0 ||
    delta < -100 ||
    delta > 100
  ) {
    return { ok: false, error: "Stock adjustment must be between -100 and 100." };
  }

  const { data, error } = await supabase.rpc("adjust_variant_stock", {
    p_variant_id: variantId.trim(),
    p_delta: delta,
  });

  if (error) {
    console.error("adjustVariantStockAction error:", error.message);
    return { ok: false, error: "Could not update stock." };
  }

  invalidateInventoryCache();
  return { ok: true, data: { newQty: (data as number) ?? 0 } };
}

export async function toggleProductFlagAction(
  productId: string,
  field: "is_published" | "is_featured_3d",
  value: boolean
): Promise<ActionResult> {
  const { supabase, user, isDemo } = await requireAuthenticatedAdmin();
  if (isDemo) {
    return { ok: true, isDemo: true };
  }
  if (!supabase || !user) {
    return { ok: false, error: "Unauthorized" };
  }

  if (!isUuid(productId)) {
    return { ok: false, error: "Invalid product identifier." };
  }

  if (field !== "is_published" && field !== "is_featured_3d") {
    return { ok: false, error: "Invalid field update." };
  }

  if (typeof value !== "boolean") {
    return { ok: false, error: "Invalid flag value." };
  }

  const { error } = await supabase
    .from("products")
    .update({ [field]: value })
    .eq("id", productId.trim());

  if (error) {
    console.error("toggleProductFlagAction error:", error.message);
    return { ok: false, error: "Failed to update product setting." };
  }

  invalidateInventoryCache();
  return { ok: true };
}

export async function deleteProductAction(
  productId: string
): Promise<ActionResult> {
  const { supabase, user, isDemo } = await requireAuthenticatedAdmin();
  if (isDemo) {
    return { ok: true, isDemo: true };
  }
  if (!supabase || !user) {
    return { ok: false, error: "Unauthorized" };
  }

  if (!isUuid(productId)) {
    return { ok: false, error: "Invalid product identifier." };
  }

  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId.trim());

  if (error) {
    console.error("deleteProductAction error:", error.message);
    return { ok: false, error: "Failed to delete product." };
  }

  invalidateInventoryCache();
  return { ok: true };
}

export interface CreateProductInput {
  sku: string;
  name: string;
  gender: GenderCategory;
  category: ProductCategory;
  fabric: string;
  color: string;
  description: string;
  selling_price: number;
  mrp: number | null;
  cost_price: number | null;
  is_published: boolean;
  is_featured_3d: boolean;
  badge_label: string | null;
  images: string[];
  variants: Array<{ size_label: string; stock_qty: number }>;
}

export async function createProductAction(
  input: CreateProductInput
): Promise<ActionResult<{ id: string }>> {
  const { supabase, user, isDemo } = await requireAuthenticatedAdmin();
  if (isDemo) {
    return { ok: true, isDemo: true, data: { id: `demo-${Date.now()}` } };
  }
  if (!supabase || !user) {
    return { ok: false, error: "Unauthorized. Please log in again." };
  }

  if (!input || typeof input !== "object") {
    return { ok: false, error: "Invalid product payload." };
  }

  const cleanSku = cleanBoundedText(input.sku, 40)
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
  const cleanName = cleanBoundedText(input.name, 160);
  if (!cleanSku || !cleanName) {
    return { ok: false, error: "SKU code and garment name are required." };
  }

  if (!VALID_GENDERS.has(input.gender) || !VALID_CATEGORIES.has(input.category)) {
    return { ok: false, error: "Invalid section or category." };
  }

  const sellingPrice = parseBoundedInt(input.selling_price, 1, 200000);
  if (sellingPrice === null) {
    return { ok: false, error: "Selling price must be between ₹1 and ₹2,00,000." };
  }

  const mrp =
    input.mrp === null || input.mrp === undefined
      ? null
      : parseBoundedInt(input.mrp, 0, 500000);
  if (input.mrp !== null && input.mrp !== undefined && mrp === null) {
    return { ok: false, error: "Compare MRP must be a valid positive number." };
  }

  const costPrice =
    input.cost_price === null || input.cost_price === undefined
      ? null
      : parseBoundedInt(input.cost_price, 0, 200000);
  if (input.cost_price !== null && input.cost_price !== undefined && costPrice === null) {
    return { ok: false, error: "Godown cost must be a valid non-negative number." };
  }

  const cleanImages = (Array.isArray(input.images) ? input.images : [])
    .filter((img): img is string => typeof img === "string" && isAllowedStoredImageUrl(img))
    .slice(0, 4);

  const validVariants = (Array.isArray(input.variants) ? input.variants : [])
    .slice(0, 20)
    .map((v) => {
      const size = cleanBoundedText(v?.size_label, 20);
      const qty = parseBoundedInt(v?.stock_qty, 0, 10000);
      return size && qty !== null ? { size_label: size, stock_qty: qty } : null;
    })
    .filter((v): v is { size_label: string; stock_qty: number } => v !== null);

  if (validVariants.length === 0) {
    return { ok: false, error: "Select at least one valid size with stock >= 0." };
  }

  const slug = makeSlug(cleanName, cleanSku);

  const { data: inserted, error: insertError } = await supabase
    .from("products")
    .insert({
      sku: cleanSku,
      name: cleanName,
      slug,
      gender: input.gender,
      category: input.category,
      fabric: cleanBoundedText(input.fabric, 80) || "Pure Cotton",
      color: cleanBoundedText(input.color, 60) || "Assorted",
      description: cleanBoundedText(input.description, 1200),
      selling_price: sellingPrice,
      mrp,
      is_published: Boolean(input.is_published),
      is_featured_3d: Boolean(input.is_featured_3d),
      badge_label: cleanBoundedText(input.badge_label, 40) || null,
      images: cleanImages.length > 0 ? cleanImages : [DEFAULT_GARMENT_IMAGE],
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    console.error("createProductAction insert error:", insertError?.message);
    return {
      ok: false,
      error: "Failed to save product. Check that the SKU is unique.",
    };
  }

  const productId = inserted.id as string;

  const { error: varErr } = await supabase.from("product_variants").insert(
    validVariants.map((v) => ({
      product_id: productId,
      size_label: v.size_label,
      stock_qty: v.stock_qty,
    }))
  );

  if (varErr) {
    // Roll back partial product insert so items without sizes are not left behind
    await supabase.from("products").delete().eq("id", productId);
    console.error("createProductAction variants error:", varErr.message);
    return { ok: false, error: "Failed to save product sizes." };
  }

  if (costPrice !== null) {
    const { error: costErr } = await supabase.from("product_costs").upsert({
      product_id: productId,
      cost_price: costPrice,
    });
    if (costErr) {
      console.error("createProductAction cost upsert error:", costErr.message);
    }
  }

  invalidateInventoryCache();
  return { ok: true, data: { id: productId } };
}

export interface UpdateProductInput extends CreateProductInput {
  id: string;
}

export async function updateProductAction(
  input: UpdateProductInput
): Promise<ActionResult> {
  const { supabase, user, isDemo } = await requireAuthenticatedAdmin();
  if (isDemo) {
    return { ok: true, isDemo: true };
  }
  if (!supabase || !user) {
    return { ok: false, error: "Unauthorized. Please log in again." };
  }

  if (!isUuid(input?.id)) {
    return { ok: false, error: "Invalid product identifier." };
  }

  const cleanSku = cleanBoundedText(input.sku, 40)
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
  const cleanName = cleanBoundedText(input.name, 160);
  if (!cleanSku || !cleanName) {
    return { ok: false, error: "SKU code and garment name are required." };
  }

  if (!VALID_GENDERS.has(input.gender) || !VALID_CATEGORIES.has(input.category)) {
    return { ok: false, error: "Invalid section or category." };
  }

  const sellingPrice = parseBoundedInt(input.selling_price, 1, 200000);
  if (sellingPrice === null) {
    return { ok: false, error: "Selling price must be between ₹1 and ₹2,00,000." };
  }

  const mrp =
    input.mrp === null || input.mrp === undefined
      ? null
      : parseBoundedInt(input.mrp, 0, 500000);
  if (input.mrp !== null && input.mrp !== undefined && mrp === null) {
    return { ok: false, error: "Compare MRP must be a valid positive number." };
  }

  const costPrice =
    input.cost_price === null || input.cost_price === undefined
      ? null
      : parseBoundedInt(input.cost_price, 0, 200000);
  if (input.cost_price !== null && input.cost_price !== undefined && costPrice === null) {
    return { ok: false, error: "Godown cost must be a valid non-negative number." };
  }

  const cleanImages = (Array.isArray(input.images) ? input.images : [])
    .filter((img): img is string => typeof img === "string" && isAllowedStoredImageUrl(img))
    .slice(0, 4);

  const validVariants = (Array.isArray(input.variants) ? input.variants : [])
    .slice(0, 20)
    .map((v) => {
      const size = cleanBoundedText(v?.size_label, 20);
      const qty = parseBoundedInt(v?.stock_qty, 0, 10000);
      return size && qty !== null ? { size_label: size, stock_qty: qty } : null;
    })
    .filter((v): v is { size_label: string; stock_qty: number } => v !== null);

  if (validVariants.length === 0) {
    return { ok: false, error: "Keep at least one size variant with stock >= 0." };
  }

  const productId = input.id.trim();

  const { error: updateErr } = await supabase
    .from("products")
    .update({
      sku: cleanSku,
      name: cleanName,
      gender: input.gender,
      category: input.category,
      fabric: cleanBoundedText(input.fabric, 80) || "Pure Cotton",
      color: cleanBoundedText(input.color, 60) || "Assorted",
      description: cleanBoundedText(input.description, 1200),
      selling_price: sellingPrice,
      mrp,
      is_published: Boolean(input.is_published),
      is_featured_3d: Boolean(input.is_featured_3d),
      badge_label: cleanBoundedText(input.badge_label, 40) || null,
      images: cleanImages.length > 0 ? cleanImages : [DEFAULT_GARMENT_IMAGE],
    })
    .eq("id", productId);

  if (updateErr) {
    console.error("updateProductAction update error:", updateErr.message);
    return { ok: false, error: "Could not save product changes." };
  }

  // Sync sizes cleanly: upsert active sizes, zero out removed sizes
  const { error: upsertVarErr } = await supabase.from("product_variants").upsert(
    validVariants.map((v) => ({
      product_id: productId,
      size_label: v.size_label,
      stock_qty: v.stock_qty,
    })),
    { onConflict: "product_id,size_label" }
  );

  if (upsertVarErr) {
    console.error("updateProductAction variants upsert error:", upsertVarErr.message);
    return { ok: false, error: "Updated item details, but failed updating sizes." };
  }

  const keepSizes = new Set(validVariants.map((v) => v.size_label));
  const { data: existingVars } = await supabase
    .from("product_variants")
    .select("id, size_label")
    .eq("product_id", productId);

  const removedIds = (existingVars ?? [])
    .filter((row) => !keepSizes.has(row.size_label as string))
    .map((row) => row.id as string);

  if (removedIds.length > 0) {
    await supabase.from("product_variants").delete().in("id", removedIds);
  }

  if (costPrice !== null) {
    const { error: costErr } = await supabase.from("product_costs").upsert({
      product_id: productId,
      cost_price: costPrice,
    });
    if (costErr) {
      console.error("updateProductAction cost upsert error:", costErr.message);
    }
  } else {
    await supabase.from("product_costs").delete().eq("product_id", productId);
  }

  invalidateInventoryCache();
  return { ok: true };
}

export async function updateStoreSettingsAction(settings: {
  announcement_text: string;
  is_announcement_active: boolean;
  hero_heading: string;
  hero_subtext: string;
  whatsapp_number: string;
  google_maps_url: string;
}): Promise<ActionResult> {
  const { supabase, user, isDemo } = await requireAuthenticatedAdmin();
  if (isDemo) {
    return { ok: true, isDemo: true };
  }
  if (!supabase || !user) {
    return { ok: false, error: "Unauthorized" };
  }

  if (!settings || typeof settings !== "object") {
    return { ok: false, error: "Invalid settings payload." };
  }

  const normalizedPhone = normalizeWhatsappDigits(settings.whatsapp_number);
  if (!normalizedPhone) {
    return { ok: false, error: "Enter a valid 10–15 digit WhatsApp number." };
  }

  const safeMapsUrl = sanitizeExternalHttpUrl(settings.google_maps_url, "");
  if (!safeMapsUrl) {
    return {
      ok: false,
      error: "Google Maps link must start with https:// or http://.",
    };
  }

  const announcementText = cleanBoundedText(settings.announcement_text, 240);
  const heroHeading = cleanBoundedText(settings.hero_heading, 140);
  const heroSubtext = cleanBoundedText(settings.hero_subtext, 500);

  if (!heroHeading) {
    return { ok: false, error: "Hero headline cannot be empty." };
  }

  const { error } = await supabase.from("store_settings").upsert({
    id: 1,
    announcement_text: announcementText,
    is_announcement_active: Boolean(settings.is_announcement_active),
    hero_heading: heroHeading,
    hero_subtext: heroSubtext,
    whatsapp_number: normalizedPhone,
    google_maps_url: safeMapsUrl,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    console.error("updateStoreSettingsAction error:", error.message);
    return { ok: false, error: "Failed to save store settings." };
  }

  invalidateInventoryCache();
  return { ok: true };
}
