export type GenderCategory = "men" | "women" | "unisex";

export type ProductCategory =
  | "Shirts"
  | "T-Shirts"
  | "Jeans"
  | "Trousers & Lowers"
  | "Kurtis"
  | "Tops"
  | "Suit Sets"
  | "Jackets & Winter";

export interface ProductVariant {
  id: string;
  product_id: string;
  size_label: string;
  stock_qty: number;
  updated_at?: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  slug: string;
  gender: GenderCategory;
  category: ProductCategory;
  fabric: string;
  color: string;
  description: string;
  selling_price: number;
  mrp: number | null;
  cost_price?: number | null; // Populated only in authenticated admin context
  is_published: boolean;
  is_featured_3d: boolean;
  featured_order: number;
  badge_label: string | null;
  images: string[];
  whatsapp_clicks: number;
  created_at: string;
  variants: ProductVariant[];
}

export interface StoreSettings {
  id: number;
  announcement_text: string;
  is_announcement_active: boolean;
  hero_heading: string;
  hero_subtext: string;
  whatsapp_number: string;
  google_maps_url: string;
  updated_at?: string;
}

export const ALL_STANDARD_SIZES = [
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "3XL",
  "Free Size",
] as const;

export const ALL_WAIST_SIZES = ["28", "30", "32", "34", "36", "38"] as const;

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  "Shirts",
  "T-Shirts",
  "Jeans",
  "Trousers & Lowers",
  "Kurtis",
  "Tops",
  "Suit Sets",
  "Jackets & Winter",
];

export const COMMON_FABRICS = [
  "Pure Cotton",
  "Cotton Linen",
  "Stretch Denim",
  "Knitted Cotton",
  "Rayon Slub",
  "Cotton Blend",
  "Fleece / Winter Knit",
  "Poly-Viscose",
] as const;
