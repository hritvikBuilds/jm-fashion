export interface WritingIssue {
  field?: string;
  type: "spelling" | "grammar" | "punctuation" | "casing";
  original: string;
  replacement: string;
  reason: string;
}

export interface WritingAnalysis {
  original: string;
  corrected: string;
  changed: boolean;
  issues: WritingIssue[];
}

export type CheckedFieldKind =
  | "name"
  | "fabric"
  | "color"
  | "badge"
  | "description"
  | "headline"
  | "prompt";

const SPELLING_REPLACEMENTS: ReadonlyArray<[RegExp, string, string]> = [
  // Textiles, garments & home linens
  [/\b(pilo|pillw|pilow|pilloo)\b/gi, "pillow", "Spelling: pillow"],
  [/\b(covr|covre|cuver|coverr|cver)\b/gi, "cover", "Spelling: cover"],
  [/\b(covrs|coverrs|cuvers)\b/gi, "covers", "Spelling: covers"],
  [/\b(bedshett|bedshit|bedsheett|bedsheat|bedshet)\b/gi, "bedsheet", "Spelling: bedsheet"],
  [/\b(bedshetts|bedsheets?|bedshets)\b/gi, "bedsheets", "Spelling: bedsheets"],
  [/\b(curtan|curten|curtn|curtainn)\b/gi, "curtain", "Spelling: curtain"],
  [/\b(towl|toweel|towell|tovvel)\b/gi, "towel", "Spelling: towel"],
  [/\b(blnket|blankit|blankett)\b/gi, "blanket", "Spelling: blanket"],
  [/\b(cushon|cushn|cushen)\b/gi, "cushion", "Spelling: cushion"],
  [/\b(cottan|coton|cotten|cottn|cottonn)\b/gi, "cotton", "Spelling: cotton"],
  [/\b(shrit|shrt|shirr?t|shirrt)\b/gi, "shirt", "Spelling: shirt"],
  [/\b(shrits|shrts|shirrts)\b/gi, "shirts", "Spelling: shirts"],
  [/\b(tshrit|t-shrit|tshrt|t-shrt)\b/gi, "T-shirt", "Spelling: T-shirt"],
  [/\b(kurtii|kurtee|kurthi|kurty)\b/gi, "kurti", "Spelling: kurti"],
  [/\b(jens|jeens|jaens|jeanz)\b/gi, "jeans", "Spelling: jeans"],
  [/\b(trowser|trouserss|trausers)\b/gi, "trouser", "Spelling: trouser"],
  [/\b(duppata|dupata|dupattaa)\b/gi, "dupatta", "Spelling: dupatta"],
  [/\b(palazo|plazzo|pallazo|plazo)\b/gi, "palazzo", "Spelling: palazzo"],
  [/\b(lehanga|lehnga|lahenga)\b/gi, "lehenga", "Spelling: lehenga"],
  [/\b(linnen|linin|lenen)\b/gi, "linen", "Spelling: linen"],
  [/\b(denem|denin|denimm)\b/gi, "denim", "Spelling: denim"],
  [/\b(polyestor|polyster|polyestr)\b/gi, "polyester", "Spelling: polyester"],
  [/\b(chambrey|chambry)\b/gi, "chambray", "Spelling: chambray"],
  [/\b(viscouse|viscoss)\b/gi, "viscose", "Spelling: viscose"],
  [/\b(rayon\s+slubb|rayonn)\b/gi, "rayon", "Spelling: rayon"],
  [/\b(jackt|jaket|jakcet|jackett)\b/gi, "jacket", "Spelling: jacket"],
  [/\b(hodie|huddie|hoody|hoddy)\b/gi, "hoodie", "Spelling: hoodie"],
  [/\b(sweatr|sweter|swater)\b/gi, "sweater", "Spelling: sweater"],
  [/\b(fabrick|fabrc|febric|fabirk)\b/gi, "fabric", "Spelling: fabric"],
  [/\b(fasion|fashon|fashin)\b/gi, "fashion", "Spelling: fashion"],

  // Common color & shade typos
  [/\b(blak|blck|balck)\b/gi, "black", "Spelling: black"],
  [/\b(wite|whit|whtie|whiet)\b/gi, "white", "Spelling: white"],
  [/\b(blu|bluu|blew)\b/gi, "blue", "Spelling: blue"],
  [/\b(grn|grean|gren)\b/gi, "green", "Spelling: green"],
  [/\b(yelow|yello|yellw)\b/gi, "yellow", "Spelling: yellow"],
  [/\b(mroon|maron|marun)\b/gi, "maroon", "Spelling: maroon"],
  [/\b(purpl|purpel)\b/gi, "purple", "Spelling: purple"],
  [/\b(browen|brwn)\b/gi, "brown", "Spelling: brown"],
  [/\b(silvr|slver)\b/gi, "silver", "Spelling: silver"],
  [/\b(creem|creme)\b/gi, "cream", "Spelling: cream"],
  [/\b(beig|biege)\b/gi, "beige", "Spelling: beige"],
  [/\b(indgo|indgoo)\b/gi, "indigo", "Spelling: indigo"],
  [/\b(mustrd|musted)\b/gi, "mustard", "Spelling: mustard"],
  [/\b(oliv|oilve)\b/gi, "olive", "Spelling: olive"],

  // Everyday shopkeeper & English typos
  [/\b(availble|avaiable|availabe|availabel|avalable)\b/gi, "available", "Spelling: available"],
  [/\b(afforadble|afordable|affordble|affodable)\b/gi, "affordable", "Spelling: affordable"],
  [/\b(peice|peices|pice)\b/gi, "piece", "Spelling: piece"],
  [/\b(coller|colar|collarrr)\b/gi, "collar", "Spelling: collar"],
  [/\b(sleve|sleev|sleave)\b/gi, "sleeve", "Spelling: sleeve"],
  [/\b(stiching|stitchng|stich)\b/gi, "stitching", "Spelling: stitching"],
  [/\b(emboidery|embroidary|embroydery)\b/gi, "embroidery", "Spelling: embroidery"],
  [/\b(strecth|strech|stretchh|streach)\b/gi, "stretch", "Spelling: stretch"],
  [/\b(origional|orginal|orignal)\b/gi, "original", "Spelling: original"],
  [/\b(qualitty|qualty|qulaity|qualtiy)\b/gi, "quality", "Spelling: quality"],
  [/\b(comfertable|comfrtable|comfortble|comfotable|comfrt)\b/gi, "comfortable", "Spelling: comfortable"],
  [/\b(breathble|breatheable|brethable)\b/gi, "breathable", "Spelling: breathable"],
  [/\b(wholsale|wholesell|wholsell|whole-sale)\b/gi, "wholesale", "Spelling: wholesale"],
  [/\b(godwon|godaun|godwn)\b/gi, "godown", "Spelling: godown"],
  [/\b(festiv|festivel|festve|festval)\b/gi, "festive", "Spelling: festive"],
  [/\b(casul|casuall|casula)\b/gi, "casual", "Spelling: casual"],
  [/\b(forml|formall)\b/gi, "formal", "Spelling: formal"],
  [/\b(discunt|discout|disocunt)\b/gi, "discount", "Spelling: discount"],
  [/\b(diffrent|diferent|differnt)\b/gi, "different", "Spelling: different"],
  [/\b(specail|spcial|speical)\b/gi, "special", "Spelling: special"],
  [/\b(bueatiful|beautifull|beutiful|butiful)\b/gi, "beautiful", "Spelling: beautiful"],
  [/\b(colur|clour|coloor|colr)\b/gi, "color", "Spelling: color"],
  [/\b(materail|matirial|meterial)\b/gi, "material", "Spelling: material"],
  [/\b(patern|patren|patten)\b/gi, "pattern", "Spelling: pattern"],
  [/\b(desgin|desgn|deisgn)\b/gi, "design", "Spelling: design"],
  [/\b(similiar|simlar)\b/gi, "similar", "Spelling: similar"],
  [/\b(perfectt|prefect|perfct)\b/gi, "perfect", "Spelling: perfect"],
  [/\b(evryday|everday)\b/gi, "everyday", "Spelling: everyday"],
  [/\b(sumer|summr)\b/gi, "summer", "Spelling: summer"],
  [/\b(wintre|wintter)\b/gi, "winter", "Spelling: winter"],
  [/\b(stylsh|stylis|styish)\b/gi, "stylish", "Spelling: stylish"],
  [/\b(smoth|smoothe|smoot)\b/gi, "smooth", "Spelling: smooth"],
  [/\b(verry|vry)\b/gi, "very", "Spelling: very"],
  [/\b(gud)\b/gi, "good", "Spelling: good"],
  [/\b(grt|gret)\b/gi, "great", "Spelling: great"],
  [/\b(nyce|nic)\b/gi, "nice", "Spelling: nice"],
  [/\b(ofr|ofer|offr)\b/gi, "offer", "Spelling: offer"],
  [/\bfr\b/gi, "for", "Spelling: for"],
  [/\b(plz|pls)\b/gi, "please", "Spelling: please"],
  [/\bnd\b/gi, "and", "Spelling: and"],
  [/\b(gurugram|gurugrram|gurugrm|gurgon|gurgaun|gurgaon)\b/gi, "Gurugram", "Capitalization/Spelling: Gurugram"],
  [/\b(mahavir\s+chwk|mahaveer\s+chwk)\b/gi, "Mahavir Chowk", "Spelling: Mahavir Chowk"],
  [/\bteh\b/gi, "the", "Spelling: the"],
  [/\brecieve\b/gi, "receive", "Spelling: receive"],
  [/\bseperate\b/gi, "separate", "Spelling: separate"],
  [/\buntill\b/gi, "until", "Spelling: until"],
  [/\bwich\b/gi, "which", "Spelling: which"],
  [/\b(becuase|beacuse|becoz)\b/gi, "because", "Spelling: because"],
  [/\bdefinitly\b/gi, "definitely", "Spelling: definitely"],
  [/\boccassion\b/gi, "occasion", "Spelling: occasion"],
  [/\bdont\b/gi, "don't", "Contraction: don't"],
  [/\bwont\b/gi, "won't", "Contraction: won't"],
  [/\bdoesnt\b/gi, "doesn't", "Contraction: doesn't"],
  [/\bisnt\b/gi, "isn't", "Contraction: isn't"],
  [/\bthats\b/gi, "that's", "Contraction: that's"],
  [/\bcant\b/gi, "can't", "Contraction: can't"],
];

function matchCase(source: string, target: string): string {
  if (!source) return target;
  if (/^[A-Z]/.test(target) && target !== "I") return target;
  if (source === source.toUpperCase() && source.length > 1) {
    return target.toUpperCase();
  }
  if (/^[A-Z]/.test(source)) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target;
}

/**
 * Monitors spelling, grammar, article usage, subject-verb agreement, repeated words,
 * spacing, and capitalization across admin text inputs.
 */
export function analyzeAndFixText(
  rawText: string,
  kind: CheckedFieldKind = "description",
  fieldName?: string
): WritingAnalysis {
  const original = rawText ?? "";
  if (!original.trim()) {
    return { original, corrected: original, changed: false, issues: [] };
  }

  let next = original;
  const issues: WritingIssue[] = [];

  // 1. Contextual "lite <color/fabric/wash/weight>" -> "light ..."
  next = next.replace(
    /\b(lite)\s+(blue|green|pink|red|yellow|orange|purple|brown|grey|gray|indigo|beige|cream|peach|lavender|olive|sage|maroon|shade|color|colour|wash|fabric|cotton|weight|linen|fit)\b/gi,
    (_full, liteWord: string, follower: string) => {
      const replacement = `${matchCase(liteWord, "light")} ${follower}`;
      issues.push({
        field: fieldName,
        type: "spelling",
        original: `${liteWord} ${follower}`,
        replacement,
        reason: 'Use "light" for shade/weight',
      });
      return replacement;
    }
  );

  // 2. Dictionary spelling corrections
  for (const [pattern, replacement, reason] of SPELLING_REPLACEMENTS) {
    next = next.replace(pattern, (matched) => {
      const cased = matchCase(matched, replacement);
      if (cased !== matched) {
        issues.push({
          field: fieldName,
          type: "spelling",
          original: matched,
          replacement: cased,
          reason,
        });
      }
      return cased;
    });
  }

  // 3. Repeated consecutive words ("very very" -> "very")
  next = next.replace(/\b([a-zA-Z]{2,})\s+\1\b/gi, (full, word: string) => {
    issues.push({
      field: fieldName,
      type: "grammar",
      original: full,
      replacement: word,
      reason: "Remove repeated word",
    });
    return word;
  });

  // 4. Contextual grammar agreement rules (table-driven)
  const grammarRules: Array<{
    pattern: RegExp;
    build: (match: string, group1: string, group2: string) => { replacement: string; reason: string };
  }> = [
    {
      pattern: /\b(it|he|she)\s+(are|were|have)\b/gi,
      build: (_full, subj, verb) => {
        const lowerVerb = verb.toLowerCase();
        const fixedVerb = lowerVerb === "were" ? "was" : lowerVerb === "have" ? "has" : "is";
        return { replacement: `${subj} ${fixedVerb}`, reason: `Use "${fixedVerb}" after "${subj.toLowerCase()}"` };
      },
    },
    {
      pattern: /\b(they|we)\s+(is|was|has)\b/gi,
      build: (_full, subj, verb) => {
        const lowerVerb = verb.toLowerCase();
        const fixedVerb = lowerVerb === "was" ? "were" : lowerVerb === "has" ? "have" : "are";
        return { replacement: `${subj} ${fixedVerb}`, reason: `Use "${fixedVerb}" after "${subj.toLowerCase()}"` };
      },
    },
    {
      pattern: /\b(this)\s+(shirts|kurtis|jeans|tops|trousers|jackets|covers|bedsheets|pillows|pieces|colors|colours)\b/gi,
      build: (_full, det, noun) => ({
        replacement: `${matchCase(det, "these")} ${noun}`,
        reason: `Use "these" before plural "${noun}"`,
      }),
    },
    {
      pattern: /\b(these)\s+(shirt|kurti|top|jacket|cover|bedsheet|pillow|piece|color|colour|fabric|design|pant|dress|saree)\b/gi,
      build: (_full, det, noun) => ({
        replacement: `${matchCase(det, "this")} ${noun}`,
        reason: `Use "this" before singular "${noun}"`,
      }),
    },
    {
      pattern: /\b(color|colour|fabric|quality|stitching|finish|fit|price|stock|shirt|kurti|cover|design|piece)\s+(are|have)\b/gi,
      build: (_full, noun, verb) => {
        const fixedVerb = verb.toLowerCase() === "have" ? "has" : "is";
        return {
          replacement: `${noun} ${fixedVerb}`,
          reason: `Use singular verb "${fixedVerb}" with "${noun.toLowerCase()}"`,
        };
      },
    },
  ];

  for (const rule of grammarRules) {
    next = next.replace(rule.pattern, (full, g1: string, g2: string) => {
      const { replacement, reason } = rule.build(full, g1, g2);
      if (replacement !== full) {
        issues.push({
          field: fieldName,
          type: "grammar",
          original: full,
          replacement,
          reason,
        });
      }
      return replacement;
    });
  }

  // 5. Indefinite article agreement ("a" / "an")
  next = next.replace(/\b(a|an)\s+([a-zA-Z]{2,})/gi, (full, article: string, nextWord: string) => {
    const lowerNext = nextWord.toLowerCase();
    const startsVowelSound =
      /^[aeiou]/i.test(lowerNext) && !/^(uni|use|one|eu)/i.test(lowerNext);
    const desired = startsVowelSound ? "an" : "a";

    if (article.toLowerCase() !== desired) {
      const casedArticle = /^[A-Z]/.test(article)
        ? desired.charAt(0).toUpperCase() + desired.slice(1)
        : desired;
      const replacement = `${casedArticle} ${nextWord}`;
      issues.push({
        field: fieldName,
        type: "grammar",
        original: full,
        replacement,
        reason: `Use "${desired}" before "${nextWord}"`,
      });
      return replacement;
    }
    return full;
  });

  // 6. Standalone lowercase pronoun "i" -> "I"
  if (kind === "description" || kind === "headline" || kind === "prompt") {
    next = next.replace(/(^|\s)i(\s|[.,!?']|$)/g, (_full, lead: string, tail: string) => {
      issues.push({
        field: fieldName,
        type: "grammar",
        original: "i",
        replacement: "I",
        reason: 'Capitalize pronoun "I"',
      });
      return `${lead}I${tail}`;
    });
  }

  // 7. Collapse extra horizontal spaces and fix space-before-punctuation
  const trimmedMultiSpace = next
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/([,;])([^\s\d])/g, "$1 $2")
    .replace(/\.([A-Za-z])/g, ". $1")
    .trim();

  if (trimmedMultiSpace !== next) {
    issues.push({
      field: fieldName,
      type: "punctuation",
      original: next.trim(),
      replacement: trimmedMultiSpace,
      reason: "Fix spacing & punctuation",
    });
    next = trimmedMultiSpace;
  }

  // 8. Capitalize first character and sentence starts
  const beforeCasing = next;
  next = next.replace(/^[a-z]/, (c) => c.toUpperCase());
  if (kind === "description" || kind === "headline" || kind === "prompt") {
    next = next.replace(/([.!?]\s+)([a-z])/g, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
    if (kind === "description" && next.length > 20 && !/[.!?]$/.test(next)) {
      next = `${next}.`;
    }
  }

  if (next !== beforeCasing) {
    issues.push({
      field: fieldName,
      type: "casing",
      original: beforeCasing,
      replacement: next,
      reason:
        kind === "description"
          ? "Sentence capitalization & ending punctuation"
          : "Capitalize first letter",
    });
  }

  return {
    original,
    corrected: next,
    changed: next !== original,
    issues,
  };
}

const CATEGORY_DISPLAY_SINGULAR: Record<string, string> = {
  Shirts: "shirt",
  "T-Shirts": "T-shirt",
  Jeans: "jeans",
  "Trousers & Lowers": "trousers",
  Kurtis: "kurti",
  Tops: "top",
  "Suit Sets": "suit set",
  "Jackets & Winter": "jacket",
};

/**
 * Generates clean, customer-ready garment descriptions from an admin prompt
 * and garment attributes even before a Vision LLM API key is configured.
 */
export function buildFallbackDescriptionSuggestions(params: {
  prompt?: string;
  name?: string;
  gender?: string;
  category?: string;
  fabric?: string;
  color?: string;
  sellingPrice?: number;
  sizes?: string[];
}): {
  headlineSuggestion: string;
  fabricSuggestion: string;
  colorSuggestion: string;
  badgeSuggestion: string;
  descriptions: Array<{ label: string; text: string }>;
} {
  const promptClean = analyzeAndFixText(params.prompt ?? "", "description").corrected;
  const fabric = analyzeAndFixText(params.fabric || "Pure Cotton", "fabric").corrected;
  const colorRaw = analyzeAndFixText(params.color || "Assorted", "color").corrected;
  const hasSpecificColor =
    colorRaw.trim() !== "" && colorRaw.trim().toLowerCase() !== "assorted";
  const category = params.category || "Garment";
  const itemNoun =
    CATEGORY_DISPLAY_SINGULAR[category] || category.toLowerCase();
  const priceText =
    params.sellingPrice && params.sellingPrice > 0
      ? ` at ₹${params.sellingPrice}`
      : "";
  const sizeCount = params.sizes?.length ?? 0;
  const sizeText =
    sizeCount === 1
      ? `Available right now in size ${params.sizes![0]}.`
      : sizeCount > 1
      ? `Available right now in sizes ${params.sizes!.join(", ")}.`
      : "Wholesale-lot limited pieces ready at our rack.";

  const genderLabel =
    params.gender === "women"
      ? "women's"
      : params.gender === "men"
      ? "men's"
      : "unisex";

  const colorPhrase = hasSpecificColor ? ` in ${colorRaw.toLowerCase()}` : "";
  const titleColor = hasSpecificColor ? `${colorRaw} ` : "";
  const baseName =
    params.name?.trim() || `${titleColor}${fabric} ${itemNoun}`;

  const promptClause = promptClean ? ` ${promptClean.replace(/\.$/, "")}.` : "";

  return {
    headlineSuggestion: analyzeAndFixText(baseName, "name").corrected,
    fabricSuggestion: fabric,
    colorSuggestion: colorRaw,
    badgeSuggestion:
      params.sizes && params.sizes.length <= 2 ? "Limited Sizes" : "Fresh Lot",
    descriptions: [
      {
        label: "Crisp & Clear",
        text: `Comfortable ${fabric.toLowerCase()} ${genderLabel} ${itemNoun}${colorPhrase}.${promptClause} ${sizeText} Message on WhatsApp to hold your size for walk-in trial and pickup at Main Mahavir Chowk.`,
      },
      {
        label: "Value Highlight",
        text: `Fresh wholesale godown arrival${priceText}.${promptClause} Crafted in breathable ${fabric.toLowerCase()} for daily comfort. ${sizeText}`,
      },
      {
        label: "Warm Storefront",
        text: `Handpicked ${hasSpecificColor ? `${colorRaw.toLowerCase()} ` : ""}${itemNoun} from our latest Gurugram lot.${promptClause} Easy everyday fit at honest counter rates—tap Reserve before your size sells out.`,
      },
    ],
  };
}
