import {
  ALL_STANDARD_SIZES,
  ALL_WAIST_SIZES,
  COMMON_FABRICS,
  PRODUCT_CATEGORIES,
  type GenderCategory,
  type ProductCategory,
} from "@/lib/types";
import { SHOP_INFO, formatINR } from "@/lib/store-config";
import { analyzeAndFixText } from "@/lib/writing-guard";

export interface ListingAutoFillFields {
  name?: string;
  gender?: GenderCategory;
  category?: ProductCategory;
  fabric?: string;
  color?: string;
  selling_price?: number;
  mrp?: number | null;
  cost_price?: number | null;
  badge_label?: string;
  description?: string;
  is_featured_3d?: boolean;
}

const CATEGORY_KEYWORDS: Array<{ match: RegExp; category: ProductCategory }> = [
  { match: /\b(suit\s*sets?|salwar\s*suit|ethnic\s*set|kurti\s*set)\b/i, category: "Suit Sets" },
  { match: /\b(t[\s-]?shirts?|tshirt|tee|polo)\b/i, category: "T-Shirts" },
  { match: /\b(kurtis?|kurta|anarkali)\b/i, category: "Kurtis" },
  { match: /\b(jeans|denim\s*pant)\b/i, category: "Jeans" },
  { match: /\b(trousers?|lowers?|joggers?|track\s*pants?|pants?|chinos|palazzos?)\b/i, category: "Trousers & Lowers" },
  { match: /\b(jackets?|hoodies?|sweaters?|sweatshirts?|winter|cardigans?|blazers?)\b/i, category: "Jackets & Winter" },
  { match: /\b(tops?|blouses?|tunics?|peplum)\b/i, category: "Tops" },
  { match: /\b(shirts?)\b/i, category: "Shirts" },
];

const FABRIC_KEYWORDS: Array<{ match: RegExp; fabric: string }> = [
  { match: /\b(cotton\s*linen|linen\s*cotton|linen)\b/i, fabric: "Cotton Linen" },
  { match: /\b(stretch\s*denim|denim)\b/i, fabric: "Stretch Denim" },
  { match: /\b(knitted\s*cotton|hosiery|knitted|jersey)\b/i, fabric: "Knitted Cotton" },
  { match: /\b(rayon\s*slub|rayon|slub)\b/i, fabric: "Rayon Slub" },
  { match: /\b(cotton\s*blend|blended\s*cotton|pc\s*cotton)\b/i, fabric: "Cotton Blend" },
  { match: /\b(fleece|winter\s*knit|woolen|wool)\b/i, fabric: "Fleece / Winter Knit" },
  { match: /\b(poly[\s-]?viscose|viscose|polyester)\b/i, fabric: "Poly-Viscose" },
  { match: /\b(pure\s*cotton|cotton)\b/i, fabric: "Pure Cotton" },
];

const COLOR_WORDS = [
  "light blue",
  "sky blue",
  "navy blue",
  "royal blue",
  "dark blue",
  "olive green",
  "mint green",
  "pastel pink",
  "baby pink",
  "mustard yellow",
  "off white",
  "navy",
  "blue",
  "black",
  "white",
  "maroon",
  "olive",
  "green",
  "beige",
  "cream",
  "ivory",
  "grey",
  "gray",
  "brown",
  "pink",
  "peach",
  "yellow",
  "mustard",
  "lavender",
  "purple",
  "red",
  "indigo",
  "teal",
  "coral",
] as const;

export function matchKnownCategory(raw?: string): ProductCategory | undefined {
  if (!raw) return undefined;
  const exact = PRODUCT_CATEGORIES.find(
    (c) => c.toLowerCase() === raw.trim().toLowerCase()
  );
  if (exact) return exact;
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.match.test(raw)) return entry.category;
  }
  return undefined;
}

export function matchKnownFabric(raw?: string): string | undefined {
  if (!raw) return undefined;
  const exact = COMMON_FABRICS.find(
    (f) => f.toLowerCase() === raw.trim().toLowerCase()
  );
  if (exact) return exact;
  for (const entry of FABRIC_KEYWORDS) {
    if (entry.match.test(raw)) return entry.fabric;
  }
  return undefined;
}

function extractColor(text: string): string | undefined {
  const normalized = analyzeAndFixText(text, "color").corrected.toLowerCase();
  for (const col of COLOR_WORDS) {
    const escaped = col.replace(/\s+/g, "\\s+");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(normalized)) {
      return col
        .split(" ")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    }
  }
  return undefined;
}

export function buildOfflinePromoCaptions(params: {
  name?: string;
  category?: string;
  fabric?: string;
  color?: string;
  sellingPrice?: number;
  mrp?: number | null;
  sizes?: string[];
}): Array<{ label: string; text: string }> {
  const title =
    analyzeAndFixText(
      params.name || `${params.color || ""} ${params.category || "Garment"}`,
      "name"
    ).corrected || "Fresh Counter Arrival";
  const price =
    params.sellingPrice && params.sellingPrice > 0
      ? formatINR(params.sellingPrice)
      : "Counter rate";
  const mrpBit =
    params.mrp && params.sellingPrice && params.mrp > params.sellingPrice
      ? ` (MRP ${formatINR(params.mrp)})`
      : "";
  const sizesBit =
    params.sizes && params.sizes.length > 0
      ? `Sizes left: ${params.sizes.join(", ")}`
      : "Limited wholesale-lot sizes";
  const fabricBit = params.fabric || "Pure Cotton";

  return [
    {
      label: "WhatsApp Status (English)",
      text: `NEW LOT IN SHOP: ${title} — ${price}${mrpBit}\nFabric: ${fabricBit} | ${sizesBit}\nWalk in, try your size & pick up at ${SHOP_INFO.name}, ${SHOP_INFO.shortAddress}.\nWhatsApp ${SHOP_INFO.primaryPhone} to hold your size today!`,
    },
    {
      label: "Local Customer Group (Hinglish)",
      text: `Namaste! JM Fashion (${SHOP_INFO.shortAddress}) par naya lot khula hai:\n${title} — sirf ${price}${mrpBit}\n${sizesBit} (stock limited hai).\nShop par aakar kapda check karein aur try karke le jaayein. Size hold karwane ke liye WhatsApp karein: ${SHOP_INFO.primaryPhone}`,
    },
  ];
}

export interface StorefrontAiQueryPlan {
  gender?: "all" | GenderCategory;
  category?: string;
  size?: string;
  priceBucket?: "all" | "under-399" | "400-699" | "700-plus";
  searchQuery?: string;
  assistantNote: string;
}

export function parseStorefrontSearchOffline(query: string): StorefrontAiQueryPlan {
  const q = query.trim();
  const lower = q.toLowerCase();

  let gender: "all" | GenderCategory | undefined;
  if (/\b(women|women's|ladies|girls?|kurti|suit\s*sets?)\b/i.test(lower)) {
    gender = "women";
  } else if (/\b(men|men's|boys?|gents)\b/i.test(lower)) {
    gender = "men";
  }

  const category = matchKnownCategory(lower);

  let size: string | undefined;
  if (/\bfree\s*size\b/i.test(lower)) {
    size = "Free Size";
  } else {
    for (const s of [...ALL_STANDARD_SIZES, ...ALL_WAIST_SIZES]) {
      if (s === "Free Size") continue;
      const esc = s.replace(/\+/g, "\\+");
      if (new RegExp(`\\b${esc}\\b`, "i").test(q)) {
        size = s;
        break;
      }
    }
  }

  let priceBucket: "all" | "under-399" | "400-699" | "700-plus" | undefined;
  const priceMatch = lower.match(
    /\b(?:under|below|max|upto|less\s*than|in|for)?\s*(?:₹|rs\.?)?\s*(\d{3,4})\b/
  );
  if (priceMatch) {
    const budget = parseInt(priceMatch[1], 10);
    if (budget <= 420) priceBucket = "under-399";
    else if (budget <= 699) priceBucket = "400-699";
    else priceBucket = "700-plus";
  } else if (/\bcheap|budget|affordable|low\s*price\b/i.test(lower)) {
    priceBucket = "under-399";
  } else if (/\bpremium|party|wedding|heavy\b/i.test(lower)) {
    priceBucket = "700-plus";
  }

  const color = extractColor(lower);
  const fabric = matchKnownFabric(lower);
  const fabricKeyword =
    fabric && /cotton/i.test(fabric)
      ? "Cotton"
      : fabric === "Stretch Denim"
      ? "Denim"
      : fabric === "Rayon Slub"
      ? "Rayon"
      : fabric === "Fleece / Winter Knit"
      ? "Fleece"
      : undefined;
  const searchTerms = [color, fabricKeyword].filter(Boolean).join(" ");

  const filterSummary = [
    gender ? (gender === "women" ? "Women" : gender === "men" ? "Men" : "Unisex") : null,
    category,
    size ? `Size ${size}` : null,
    priceBucket === "under-399"
      ? "Under ₹399"
      : priceBucket === "400-699"
      ? "₹400–₹699"
      : priceBucket === "700-plus"
      ? "₹700+"
      : null,
    searchTerms || null,
  ].filter(Boolean);

  return {
    ...(gender ? { gender } : {}),
    ...(category ? { category } : {}),
    ...(size ? { size } : {}),
    ...(priceBucket ? { priceBucket } : {}),
    ...(searchTerms ? { searchQuery: searchTerms } : {}),
    assistantNote:
      filterSummary.length > 0
        ? `Matched live rack filters: ${filterSummary.join(" · ")}. Walk in at Main Mahavir Chowk to try before buying!`
        : `Searching live in-stock items for "${q}". Tap any card to reserve your size on WhatsApp.`,
  };
}
