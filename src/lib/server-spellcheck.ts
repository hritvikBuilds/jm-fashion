import dictionaryEn from "dictionary-en";
import nspell, { type NSpell } from "nspell";
import {
  analyzeAndFixText,
  type CheckedFieldKind,
  type WritingAnalysis,
  type WritingIssue,
} from "@/lib/writing-guard";

// Curated retail, garment, fabric, shade, and home-linen lexicon for ranking close typos
const RETAIL_DOMAIN_WORDS = [
  "pillow",
  "pillows",
  "cover",
  "covers",
  "bedsheet",
  "bedsheets",
  "blanket",
  "curtain",
  "curtains",
  "cushion",
  "cushions",
  "towel",
  "towels",
  "cotton",
  "linen",
  "denim",
  "chambray",
  "viscose",
  "rayon",
  "polyester",
  "velvet",
  "silk",
  "chiffon",
  "georgette",
  "woolen",
  "fleece",
  "hosiery",
  "lycra",
  "stretch",
  "knitted",
  "shirt",
  "shirts",
  "t-shirt",
  "t-shirts",
  "polo",
  "trouser",
  "trousers",
  "jeans",
  "chinos",
  "lower",
  "lowers",
  "joggers",
  "shorts",
  "kurti",
  "kurtis",
  "kurta",
  "kurtas",
  "palazzo",
  "palazzos",
  "dupatta",
  "dupattas",
  "lehenga",
  "lehengas",
  "suit",
  "suits",
  "saree",
  "sarees",
  "blouse",
  "blouses",
  "top",
  "tops",
  "peplum",
  "tunic",
  "frock",
  "dress",
  "gown",
  "jacket",
  "jackets",
  "hoodie",
  "sweatshirt",
  "sweater",
  "cardigan",
  "blazer",
  "shrug",
  "stole",
  "shawl",
  "scarf",
  "ethnic",
  "festive",
  "casual",
  "formal",
  "partywear",
  "summer",
  "winter",
  "daily",
  "regular",
  "slim",
  "relaxed",
  "oversized",
  "collar",
  "mandarin",
  "sleeve",
  "sleeves",
  "sleeveless",
  "pocket",
  "pockets",
  "button",
  "zipper",
  "embroidered",
  "embroidery",
  "printed",
  "floral",
  "striped",
  "checked",
  "checks",
  "solid",
  "plain",
  "washed",
  "comfortable",
  "breathable",
  "lightweight",
  "washable",
  "durable",
  "soft",
  "smooth",
  "fresh",
  "limited",
  "wholesale",
  "godown",
  "godowns",
  "counter",
  "offer",
  "offers",
  "gurugram",
  "piece",
  "pieces",
  "bundle",
  "size",
  "sizes",
  "available",
  "affordable",
  "discount",
  "light",
  "dark",
  "navy",
  "indigo",
  "maroon",
  "mustard",
  "olive",
  "sage",
  "black",
  "white",
  "cream",
  "ivory",
  "beige",
  "brown",
  "espresso",
  "grey",
  "gray",
  "blue",
  "green",
  "yellow",
  "pink",
  "purple",
  "peach",
  "lavender",
  "coral",
  "teal",
  "turquoise",
  "golden",
  "silver",
  "multicolor",
  "assorted",
  "stylish",
  "quality",
  "stitching",
  "fabric",
  "fashion",
  "design",
  "pattern",
  "material",
  "wear",
  "unisex",
  "women",
  "men",
  "girls",
  "boys",
  "kids",
] as const;

const RETAIL_WORD_SET = new Set<string>(RETAIL_DOMAIN_WORDS);

const EXTRA_SHOP_TERMS = [
  ...RETAIL_DOMAIN_WORDS,
  "anarkali",
  "anarkalis",
  "churidar",
  "churidars",
  "chikankari",
  "phulkari",
  "kalamkari",
  "bandhani",
  "jacquard",
  "salwar",
  "kameez",
  "nighty",
  "nighties",
  "jeggings",
  "trackpant",
  "trackpants",
  "walk-in",
  "bundles",
  "WhatsApp",
  "whatsapp",
  "Gurugram",
  "Mahavir",
  "Chowk",
  "Gopal",
  "Nagar",
  "Haryana",
  "slub",
];

let cachedSpell: NSpell | null = null;

function getSpellchecker(): NSpell {
  if (!cachedSpell) {
    const spell = nspell(dictionaryEn);
    for (const term of EXTRA_SHOP_TERMS) {
      spell.add(term);
    }
    cachedSpell = spell;
  }
  return cachedSpell;
}

/**
 * Computes a simplified phonetic consonant skeleton (collapsing repeated letters)
 * so human vowel omissions/swaps like "pilo" -> "pillow" or "covr" -> "cover" match strongly.
 */
function consonantSkeleton(word: string): string {
  const lower = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!lower) return "";
  const normalized = lower
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/qu/g, "k")
    .replace(/[cq]/g, "k")
    .replace(/([a-z])\1+/g, "$1");
  const stripped = normalized.slice(0, 1) + normalized.slice(1).replace(/[aeiouyw]/g, "");
  return stripped.replace(/([a-z])\1+/g, "$1");
}

function damerauLevenshtein(aRaw: string, bRaw: string): number {
  const a = aRaw.toLowerCase();
  const b = bRaw.toLowerCase();
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function matchWordCase(original: string, candidate: string): string {
  if (!original) return candidate;
  if (/^[A-Z]/.test(candidate) && candidate.length > 1) return candidate;
  if (original === original.toUpperCase() && original.length > 1) {
    return candidate.toUpperCase();
  }
  if (/^[A-Z]/.test(original)) {
    return candidate.charAt(0).toUpperCase() + candidate.slice(1);
  }
  return candidate;
}

function pickBestCorrection(word: string, spell: NSpell): string | null {
  const lower = word.toLowerCase();
  const skel = consonantSkeleton(lower);

  const candidates = new Set<string>(spell.suggest(word).slice(0, 12));

  // Add retail/textile domain words with matching skeleton or close edit distance
  for (const domainWord of RETAIL_DOMAIN_WORDS) {
    const lenDiff = Math.abs(domainWord.length - lower.length);
    if (lenDiff > 3) continue;
    if (
      consonantSkeleton(domainWord) === skel ||
      damerauLevenshtein(lower, domainWord) <= 2
    ) {
      candidates.add(domainWord);
    }
  }

  let bestCandidate: string | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const cand of candidates) {
    const candLower = cand.toLowerCase();
    if (!candLower || candLower === lower) continue;

    const dist = damerauLevenshtein(lower, candLower);
    const maxAllowedDist = lower.length <= 4 ? 2 : 3;
    const sameSkel = skel.length >= 2 && consonantSkeleton(candLower) === skel;
    if (dist > maxAllowedDist && !sameSkel) continue;

    let score = -dist * 10;
    if (sameSkel) score += 16;
    if (candLower[0] === lower[0]) score += 6;
    if (candLower.slice(0, 2) === lower.slice(0, 2)) score += 4;
    if (RETAIL_WORD_SET.has(candLower)) score += 11;
    // Slightly penalize proper nouns when lowercase typed
    if (/^[A-Z]/.test(cand) && /^[a-z]/.test(word)) score -= 6;
    // Slightly disfavor obscure length jumps unless skeleton matches
    score -= Math.abs(candLower.length - lower.length) * 1.5;

    if (score > bestScore) {
      bestScore = score;
      bestCandidate = cand;
    }
  }

  // Only return high-confidence replacement
  if (!bestCandidate || bestScore < -10) return null;
  return matchWordCase(word, bestCandidate);
}

/**
 * Full-vocabulary Hunspell + Retail Domain spellchecker paired with deterministic grammar rules.
 */
export function runFullDictionaryCheck(
  rawText: string,
  kind: CheckedFieldKind = "description",
  fieldName?: string
): WritingAnalysis {
  const base = analyzeAndFixText(rawText, kind, fieldName);
  if (!base.corrected.trim()) {
    return base;
  }

  const spell = getSpellchecker();
  const issues: WritingIssue[] = [...base.issues];

  const replaced = base.corrected.replace(
    /\b[A-Za-z][A-Za-z']*\b/g,
    (token, offset: number, fullStr: string) => {
      // Skip SKU prefixes like JM-107 or ALL-CAPS short codes (XL, XXL, MRP, UPI)
      const prevChar = offset > 0 ? fullStr[offset - 1] : "";
      const nextChar = fullStr[offset + token.length] ?? "";
      if (prevChar === "-" || nextChar === "-") return token;
      if (token.length <= 2) return token;
      if (token === token.toUpperCase() && token.length <= 4) return token;

      if (spell.correct(token) || spell.correct(token.toLowerCase())) {
        return token;
      }

      const fixed = pickBestCorrection(token, spell);
      if (fixed && fixed !== token) {
        issues.push({
          field: fieldName,
          type: "spelling",
          original: token,
          replacement: fixed,
          reason: `Spelling: ${fixed}`,
        });
        return fixed;
      }

      return token;
    }
  );

  // Re-run light grammar pass in case a newly fixed word triggers a/an agreement ("a cotton" -> ok)
  const finalPass =
    replaced !== base.corrected
      ? analyzeAndFixText(replaced, kind, fieldName).corrected
      : replaced;

  return {
    original: rawText,
    corrected: finalPass,
    changed: finalPass !== rawText,
    issues,
  };
}
