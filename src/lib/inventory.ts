import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { DEFAULT_STORE_SETTINGS, SAMPLE_PRODUCTS } from "@/lib/sample-data";
import { isAuthorizedAdminUser } from "@/lib/supabase/admin-auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  createPublicSupabaseClient,
  createServerSupabaseClient,
} from "@/lib/supabase/server";
import type { Product, StoreSettings } from "@/lib/types";

export interface StorefrontPayload {
  products: Product[];
  settings: StoreSettings;
  isDemoMode: boolean;
}

export async function getPublicStorefrontData(): Promise<StorefrontPayload> {
  "use cache";
  cacheTag("inventory");
  cacheLife("minutes");

  if (!isSupabaseConfigured()) {
    return {
      products: SAMPLE_PRODUCTS,
      settings: DEFAULT_STORE_SETTINGS,
      isDemoMode: true,
    };
  }

  const supabase = createPublicSupabaseClient();
  if (!supabase) {
    return {
      products: SAMPLE_PRODUCTS,
      settings: DEFAULT_STORE_SETTINGS,
      isDemoMode: true,
    };
  }

  const [productsRes, settingsRes] = await Promise.all([
    supabase
      .from("products")
      .select(
        `
        id, sku, name, slug, gender, category, fabric, color, description,
        selling_price, mrp, is_published, is_featured_3d, featured_order,
        badge_label, images, whatsapp_clicks, created_at,
        variants:product_variants(id, product_id, size_label, stock_qty, updated_at)
      `
      )
      .eq("is_published", true)
      .order("featured_order", { ascending: true })
      .order("created_at", { ascending: false }),
    supabase.from("store_settings").select("*").eq("id", 1).maybeSingle(),
  ]);

  if (productsRes.error) {
    console.error("Failed to fetch public products:", productsRes.error.message);
  }
  if (settingsRes.error) {
    console.error("Failed to fetch store settings:", settingsRes.error.message);
  }

  const products = (productsRes.data ?? []) as Product[];
  const settings = (settingsRes.data as StoreSettings | null) ?? DEFAULT_STORE_SETTINGS;

  return {
    products,
    settings,
    isDemoMode: false,
  };
}

export async function getAdminInventoryData(): Promise<{
  products: Product[];
  settings: StoreSettings;
  isDemoMode: boolean;
  userEmail: string | null;
}> {
  await connection();

  if (!isSupabaseConfigured()) {
    return {
      products: SAMPLE_PRODUCTS,
      settings: DEFAULT_STORE_SETTINGS,
      isDemoMode: true,
      userEmail: "demo-preview@jmfashion.local",
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      products: SAMPLE_PRODUCTS,
      settings: DEFAULT_STORE_SETTINGS,
      isDemoMode: true,
      userEmail: null,
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!isAuthorizedAdminUser(user)) {
    return {
      products: [],
      settings: DEFAULT_STORE_SETTINGS,
      isDemoMode: false,
      userEmail: null,
    };
  }

  const activeEmail = user?.email ?? null;

  const [productsRes, costsRes, settingsRes] = await Promise.all([
    supabase
      .from("products")
      .select(
        `
        id, sku, name, slug, gender, category, fabric, color, description,
        selling_price, mrp, is_published, is_featured_3d, featured_order,
        badge_label, images, whatsapp_clicks, created_at,
        variants:product_variants(id, product_id, size_label, stock_qty, updated_at)
      `
      )
      .order("created_at", { ascending: false }),
    supabase.from("product_costs").select("product_id, cost_price"),
    supabase.from("store_settings").select("*").eq("id", 1).maybeSingle(),
  ]);

  const costMap = new Map<string, number>();
  for (const row of costsRes.data ?? []) {
    costMap.set(row.product_id as string, row.cost_price as number);
  }

  const products = ((productsRes.data ?? []) as Product[]).map((p) => ({
    ...p,
    cost_price: costMap.get(p.id) ?? null,
  }));

  const settings = (settingsRes.data as StoreSettings | null) ?? DEFAULT_STORE_SETTINGS;

  return {
    products,
    settings,
    isDemoMode: false,
    userEmail: activeEmail,
  };
}
