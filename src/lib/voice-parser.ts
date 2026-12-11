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

export interface VoiceSizeEntry {
  size_label: string;
  stock_qty: number;
}

export interface VoiceFormUpdates {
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
  is_published?: boolean;
  sizes?: VoiceSizeEntry[];
}

export interface VoiceCommandAction {
  transcript: string;
  intent:
    | "fill_form"
    | "switch_tab"
    | "search_inventory"
    | "open_add_with_draft"
    | "update_settings"
    | "adjust_stock"
    | "check_grammar"
    | "generate_promo"
    | "unknown";
  assistantReply: string;
  formUpdates?: VoiceFormUpdates;
  tab?: "in-stock" | "sold-out" | "featured-3d" | "settings";
  searchQuery?: string;
  settingsUpdates?: {
    announcement_text?: string;
    hero_heading?: string;
    hero_subtext?: string;
  };
  stockAdjustment?: {
    targetQuery: string;
    sizeLabel?: string;
    delta: number;
  };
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

function extractSizes(text: string): VoiceSizeEntry[] {
  const found = new Map<string, number>();

  if (/\bfree\s*size\b/i.test(text)) {
    const qtyMatch = text.match(/(\d{1,2})\s*(?:pcs?|pieces?)?\s*(?:in\s*)?free\s*size|free\s*size\s*(?:is|has|me|mein|:|=)?\s*(\d{1,2})/i);
    found.set("Free Size", Math.max(1, parseInt(qtyMatch?.[1] || qtyMatch?.[2] || "2", 10)));
  }

  for (const size of ALL_STANDARD_SIZES) {
    if (size === "Free Size") continue;
    const esc = size.replace(/\+/g, "\\+");
    // Patterns like "3 M", "M 3", "M me 3 pieces", "size L 4", "XL"
    const afterRe = new RegExp(`\\b(?:size\\s+)?${esc}\\b\\s*(?:is|has|me|mein|:|=|-)?\\s*(\\d{1,2})\\b(?:\\s*(?:pcs?|pieces?))?`, "i");
    const beforeRe = new RegExp(`\\b(\\d{1,2})\\s*(?:pcs?|pieces?|in)?\\s*(?:size\\s+)?${esc}\\b`, "i");
    const bareRe = new RegExp(`(?:\\bsize\\s+${esc}\\b|\\b${esc}\\b\\s*(?:size|available|pieces?|pcs?)|(?:,\\s*|\\band\\s+|^)${esc}(?=\\s|,|$))`, "i");

    const mAfter = text.match(afterRe);
    const mBefore = text.match(beforeRe);
    if (mAfter) {
      found.set(size, Math.max(1, parseInt(mAfter[1], 10)));
    } else if (mBefore) {
      found.set(size, Math.max(1, parseInt(mBefore[1], 10)));
    } else if (bareRe.test(text)) {
      found.set(size, 1);
    }
  }

  for (const waist of ALL_WAIST_SIZES) {
    const waistRe = new RegExp(
      `(?:waist\\s*${waist}\\b|\\bsize\\s*${waist}\\b|\\b${waist}\\s*(?:size|waist))`,
      "i"
    );
    if (waistRe.test(text)) {
      const qtyRe = new RegExp(`(?:waist|size)?\\s*${waist}\\s*(?:me|mein|has|:)?\\s*(\\d{1,2})\\s*(?:pcs?|pieces?)`, "i");
      const m = text.match(qtyRe);
      found.set(waist, m ? Math.max(1, parseInt(m[1], 10)) : 1);
    }
  }

  return Array.from(found.entries()).map(([size_label, stock_qty]) => ({
    size_label,
    stock_qty,
  }));
}

function extractPrices(text: string): {
  selling_price?: number;
  mrp?: number;
  cost_price?: number;
} {
  let mrp: number | undefined;
  let cost_price: number | undefined;
  let selling_price: number | undefined;

  const mrpMatch = text.match(/\bmrp\s*(?:is|at|of|:|rs\.?|₹)?\s*(\d{2,5})\b/i);
  if (mrpMatch) mrp = parseInt(mrpMatch[1], 10);

  const costMatch = text.match(/\b(?:cost|godown(?:\s*cost)?|buy(?:\s*price)?)\s*(?:is|at|of|:|rs\.?|₹)?\s*(\d{2,5})\b/i);
  if (costMatch) cost_price = parseInt(costMatch[1], 10);

  const sellMatch = text.match(
    /(?:\b(?:selling|price|rate|sell|for|at|rupees|rs\.?|₹)\s*(?:is|of|:)?\s*(\d{2,5})\b|\b(\d{3,5})\s*(?:rs\.?|rupees|rupaye|mein|me|ka|only)\b)/i
  );
  if (sellMatch) {
    const candidate = parseInt(sellMatch[1] || sellMatch[2], 10);
    if (candidate !== mrp && candidate !== cost_price && candidate >= 50) {
      selling_price = candidate;
    }
  }

  if (!selling_price) {
    // Look for standalone 3-4 digit retail rates (>=100, <=15000) not equal to waist sizes
    const numbers = Array.from(text.matchAll(/\b(\d{3,5})\b/g)).map((m) =>
      parseInt(m[1], 10)
    );
    const candidate = numbers.find(
      (n) => n >= 99 && n <= 15000 && n !== mrp && n !== cost_price
    );
    if (candidate) selling_price = candidate;
  }

  return { selling_price, mrp, cost_price };
}

export function parseFormSpeechOffline(rawTranscript: string): VoiceFormUpdates {
  const clean = analyzeAndFixText(rawTranscript, "description").corrected;

  let gender: GenderCategory | undefined;
  if (/\b(women|women's|ladies|girls?|kurti|suit\s*set)\b/i.test(clean)) {
    gender = "women";
  } else if (/\b(men|men's|boys?|gents)\b/i.test(clean)) {
    gender = "men";
  } else if (/\b(unisex)\b/i.test(clean)) {
    gender = "unisex";
  }

  const category = matchKnownCategory(clean);
  const fabric = matchKnownFabric(clean);
  const color = extractColor(clean);
  const { selling_price, mrp, cost_price } = extractPrices(clean);
  const sizes = extractSizes(clean);
  const is_featured_3d = /\b(3d|carousel|featured|highlight)\b/i.test(clean)
    ? true
    : undefined;

  let badge_label: string | undefined;
  if (/\bfresh\s*lot\b/i.test(clean)) badge_label = "Fresh lot";
  else if (/\bfestive\b/i.test(clean)) badge_label = "Festive pick";
  else if (/\bbudget|deal|value\b/i.test(clean)) badge_label = "Value pick";
  else if (/\blimited|last\b/i.test(clean)) badge_label = "Limited sizes";

  // Build crisp title from detected parts if user described an item
  const titleParts = [color, fabric === "Pure Cotton" ? "Cotton" : fabric?.split(" ")[0], category?.replace(/s$/, "")]
    .filter(Boolean);
  const name =
    titleParts.length >= 2
      ? analyzeAndFixText(titleParts.join(" "), "name").corrected
      : undefined;

  const sizeNote =
    sizes.length > 0
      ? `Available in sizes ${sizes.map((s) => s.size_label).join(", ")}.`
      : "";
  const description =
    name || fabric || color
      ? analyzeAndFixText(
          `${name || "Fresh wholesale lot"} in ${
            (fabric || "comfortable").toLowerCase()
          } finish.${sizeNote ? ` ${sizeNote}` : ""} Visit JM Fashion, Main Mahavir Chowk, Gurugram to try and pick up.`,
          "description"
        ).corrected
      : undefined;

  return {
    ...(name ? { name } : {}),
    ...(gender ? { gender } : {}),
    ...(category ? { category } : {}),
    ...(fabric ? { fabric } : {}),
    ...(color ? { color } : {}),
    ...(selling_price ? { selling_price } : {}),
    ...(mrp ? { mrp } : {}),
    ...(cost_price ? { cost_price } : {}),
    ...(badge_label ? { badge_label } : {}),
    ...(description ? { description } : {}),
    ...(is_featured_3d !== undefined ? { is_featured_3d } : {}),
    ...(sizes.length > 0 ? { sizes } : {}),
  };
}

export function parseVoiceCommandOffline(
  rawTranscript: string,
  targetScreen: "form" | "dashboard" | "edit"
): VoiceCommandAction {
  const transcript = rawTranscript.trim();
  const lower = transcript.toLowerCase();

  if (!transcript) {
    return {
      transcript: "",
      intent: "unknown",
      assistantReply: "No speech detected. Hold or tap the mic and speak clearly.",
    };
  }

  // Dashboard-specific navigation & quick counter actions
  if (targetScreen === "dashboard") {
    const bannerMatch = transcript.match(
      /^(?:update|set|change)\s+(?:the\s+)?(?:announcement|banner)(?:\s+text)?\s+(?:to|as)\s+(.+)$/i
    );
    if (bannerMatch?.[1]) {
      const fixed = analyzeAndFixText(bannerMatch[1].trim(), "headline").corrected;
      return {
        transcript,
        intent: "update_settings",
        assistantReply: `Updated storefront announcement text to "${fixed}". Tap Save store settings to publish.`,
        settingsUpdates: { announcement_text: fixed },
      };
    }

    if (/\b(sold\s*out|out\s*of\s*stock|hidden)\b/i.test(lower)) {
      return {
        transcript,
        intent: "switch_tab",
        tab: "sold-out",
        assistantReply: "Switched to Sold out / hidden items.",
      };
    }

    if (/\b(featured|3d\s*picks?|carousel)\b/i.test(lower) && !/\badd\b/i.test(lower)) {
      return {
        transcript,
        intent: "switch_tab",
        tab: "featured-3d",
        assistantReply: "Switched to 3D picks tab.",
      };
    }

    if (/\b(settings|banner|contact)\b/i.test(lower)) {
      return {
        transcript,
        intent: "switch_tab",
        tab: "settings",
        assistantReply: "Opened Banner & Contact settings.",
      };
    }

    if (/\b(in[\s-]*stock|active\s*stock|inventory)\b/i.test(lower) && !/\bsearch|find\b/i.test(lower)) {
      return {
        transcript,
        intent: "switch_tab",
        tab: "in-stock",
        assistantReply: "Showing active In-stock items.",
      };
    }

    const searchMatch = transcript.match(/^(?:search|find|show\s*me|filter)\s+(?:for\s+)?(.+)$/i);
    if (searchMatch?.[1]) {
      const q = searchMatch[1].trim().replace(/^(all|the)\s+/i, "");
      return {
        transcript,
        intent: "search_inventory",
        searchQuery: q,
        assistantReply: `Filtered counter inventory for "${q}".`,
      };
    }

    const stockMatch = transcript.match(
      /^(reduce|minus|subtract|sell|sold|add|increase|plus)\s+(\d{1,2})?\s*(?:pieces?\s*(?:of\s*)?)?(?:size\s*)?(S|M|L|XL|XXL|3XL|Free\s*Size|28|30|32|34|36|38)?\s*(?:from|to|in|on|of)?\s*(.+)$/i
    );
    if (stockMatch) {
      const verb = stockMatch[1].toLowerCase();
      const count = Math.max(1, parseInt(stockMatch[2] || "1", 10));
      const delta =
        verb === "reduce" || verb === "minus" || verb === "subtract" || verb === "sell" || verb === "sold"
          ? -count
          : count;
      const sizeLabel = stockMatch[3]?.trim().toUpperCase().replace("FREE SIZE", "Free Size");
      const targetQuery = stockMatch[4].trim();
      return {
        transcript,
        intent: "adjust_stock",
        assistantReply: `${delta < 0 ? "Reduced" : "Added"} ${Math.abs(delta)} piece(s)${sizeLabel ? ` (${sizeLabel})` : ""} for "${targetQuery}".`,
        stockAdjustment: {
          targetQuery,
          sizeLabel: sizeLabel || undefined,
          delta,
        },
      };
    }

    if (/\b(add|new\s+garment|new\s+item|quick\s*add)\b/i.test(lower)) {
      const formUpdates = parseFormSpeechOffline(transcript);
      return {
        transcript,
        intent: "open_add_with_draft",
        assistantReply: formUpdates.name || formUpdates.selling_price
          ? `Opening Quick Add and pre-filling ${formUpdates.name || "your spoken garment details"}.`
          : "Opening Quick Add form.",
        formUpdates,
      };
    }
  }

  // Default: Form dictation or promo generation
  if (/\b(whatsapp\s*post|broadcast|caption|promo)\b/i.test(lower)) {
    return {
      transcript,
      intent: "generate_promo",
      assistantReply: "Generating WhatsApp broadcast captions for this garment.",
    };
  }

  const formUpdates = parseFormSpeechOffline(transcript);
  if (Object.keys(formUpdates).length === 0) {
    return {
      transcript,
      intent: "unknown",
      assistantReply: `Heard: "${transcript}". Add item details like color, fabric, rate (₹), or sizes (e.g. "Navy cotton shirt 499 M 3 L 2").`,
    };
  }

  const summaryBits = [
    formUpdates.name,
    formUpdates.selling_price ? formatINR(formUpdates.selling_price) : null,
    formUpdates.sizes?.length
      ? formUpdates.sizes.map((s) => `${s.size_label}:${s.stock_qty}`).join(", ")
      : null,
  ].filter(Boolean);

  return {
    transcript,
    intent: "fill_form",
    assistantReply: `Filled form (${summaryBits.join(" · ") || "spoken details"}).`,
    formUpdates,
  };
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
    analyzeAndFixText(params.name || `${params.color || ""} ${params.category || "Garment"}`, "name")
      .corrected || "Fresh Counter Arrival";
  const price = params.sellingPrice && params.sellingPrice > 0 ? formatINR(params.sellingPrice) : "Counter rate";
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
  const priceMatch = lower.match(/\b(?:under|below|max|upto|less\s*than|in|for)?\s*(?:₹|rs\.?)?\s*(\d{3,4})\b/);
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
