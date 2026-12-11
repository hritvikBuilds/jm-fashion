import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, gateway, Output, type ModelMessage } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOfflinePromoCaptions,
  matchKnownCategory,
  matchKnownFabric,
} from "@/lib/ai-helpers";
import { runFullDictionaryCheck } from "@/lib/server-spellcheck";
import { isAuthorizedAdminUser } from "@/lib/supabase/admin-auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { COMMON_FABRICS, PRODUCT_CATEGORIES } from "@/lib/types";
import { isAllowedStoredImageUrl } from "@/lib/url-safety";
import {
  analyzeAndFixText,
  buildFallbackDescriptionSuggestions,
  type CheckedFieldKind,
  type WritingAnalysis,
} from "@/lib/writing-guard";

const MAX_INLINE_DATA_URL_CHARS = 980_000;

const ALLOWED_INLINE_DATA_RE =
  /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/i;

const NO_DELIVERY_POLICY =
  "Important store policy for JM Fashion Clothing (Main Mahavir Chowk, Bus Stand Road, Gopal Nagar Gate No.3, Gurugram): In-store walk-in trial and counter pickup ONLY. Do NOT offer, mention, or promise home delivery, local delivery, same-day delivery, shipping, courier, or cash on delivery.";

const proofreadRequestSchema = z.object({
  mode: z.literal("proofread"),
  fields: z
    .object({
      name: z.string().max(200).optional(),
      fabric: z.string().max(120).optional(),
      color: z.string().max(100).optional(),
      badge_label: z.string().max(80).optional(),
      prompt: z.string().max(1000).optional(),
      description: z.string().max(1500).optional(),
      announcement_text: z.string().max(300).optional(),
      hero_heading: z.string().max(200).optional(),
      hero_subtext: z.string().max(600).optional(),
    })
    .refine((obj) => Object.values(obj).some((v) => typeof v === "string" && v.trim()), {
      message: "Enter at least one field to check.",
    }),
});

const suggestRequestSchema = z.object({
  mode: z.literal("suggest"),
  prompt: z.string().max(1000).optional().default(""),
  images: z.array(z.string().max(MAX_INLINE_DATA_URL_CHARS)).max(2).optional().default([]),
  context: z
    .object({
      name: z.string().max(200).optional(),
      gender: z.string().max(30).optional(),
      category: z.string().max(60).optional(),
      fabric: z.string().max(100).optional(),
      color: z.string().max(80).optional(),
      selling_price: z.number().optional(),
      sizes: z.array(z.string().max(24)).max(20).optional(),
    })
    .optional()
    .default({}),
});

const autoFillPhotoRequestSchema = z.object({
  mode: z.literal("autofill_from_photo"),
  images: z.array(z.string().max(MAX_INLINE_DATA_URL_CHARS)).min(1).max(2),
  context: z
    .object({
      gender: z.string().max(30).optional(),
      category: z.string().max(60).optional(),
      selling_price: z.number().optional(),
      sizes: z.array(z.string().max(24)).max(20).optional(),
    })
    .optional()
    .default({}),
});

const promoCaptionRequestSchema = z.object({
  mode: z.literal("promo_caption"),
  context: z.object({
    name: z.string().max(200).optional(),
    gender: z.string().max(30).optional(),
    category: z.string().max(60).optional(),
    fabric: z.string().max(100).optional(),
    color: z.string().max(80).optional(),
    selling_price: z.number().optional(),
    mrp: z.number().nullable().optional(),
    sizes: z.array(z.string().max(24)).max(20).optional(),
  }),
});

const requestSchema = z.discriminatedUnion("mode", [
  proofreadRequestSchema,
  suggestRequestSchema,
  autoFillPhotoRequestSchema,
  promoCaptionRequestSchema,
]);

const aiProofreadOutputSchema = z.object({
  correctedFields: z.object({
    name: z.string().optional(),
    fabric: z.string().optional(),
    color: z.string().optional(),
    badge_label: z.string().optional(),
    prompt: z.string().optional(),
    description: z.string().optional(),
    announcement_text: z.string().optional(),
    hero_heading: z.string().optional(),
    hero_subtext: z.string().optional(),
  }),
  summaryNotes: z.array(z.string()).max(6),
});

const aiSuggestOutputSchema = z.object({
  headlineSuggestion: z.string(),
  fabricSuggestion: z.string(),
  colorSuggestion: z.string(),
  badgeSuggestion: z.string(),
  descriptions: z
    .array(
      z.object({
        label: z.string(),
        text: z.string(),
      })
    )
    .min(1)
    .max(3),
});

const aiPhotoAutoFillOutputSchema = z.object({
  name: z.string(),
  gender: z.enum(["men", "women", "unisex"]),
  category: z.enum([
    "Shirts",
    "T-Shirts",
    "Jeans",
    "Trousers & Lowers",
    "Kurtis",
    "Tops",
    "Suit Sets",
    "Jackets & Winter",
  ]),
  fabric: z.string(),
  color: z.string(),
  badge_label: z.string(),
  description: z.string(),
});

const aiPromoOutputSchema = z.object({
  captions: z
    .array(
      z.object({
        label: z.string(),
        text: z.string(),
      })
    )
    .min(1)
    .max(3),
});

interface ResolvedAiCandidate {
  model: ReturnType<ReturnType<typeof createGoogleGenerativeAI>> | ReturnType<typeof gateway>;
  providerName: "google-gemini" | "vercel-ai-gateway";
  modelId: string;
}

/**
 * Resolves configured AI providers in strict priority:
 * 1. Explicit AI_GATEWAY_API_KEY (Vercel AI Gateway)
 * 2. Free/direct GOOGLE_GENERATIVE_AI_API_KEY or GEMINI_API_KEY (@ai-sdk/google)
 * 3. Vercel runtime VERCEL_OIDC_TOKEN fallback (if available on deployment)
 */
function resolveModelCandidates(): ResolvedAiCandidate[] {
  const candidates: ResolvedAiCandidate[] = [];

  const googleKey =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim();

  if (process.env.AI_GATEWAY_API_KEY?.trim()) {
    const gatewayModelId = process.env.AI_BOT_MODEL?.trim() || "google/gemini-2.5-flash";
    candidates.push({
      model: gateway(gatewayModelId),
      providerName: "vercel-ai-gateway",
      modelId: gatewayModelId,
    });
  }

  if (googleKey) {
    const google = createGoogleGenerativeAI({ apiKey: googleKey });
    const rawModelId = process.env.AI_BOT_MODEL?.trim() || "gemini-2.5-flash";
    const googleModelId = rawModelId.startsWith("google/")
      ? rawModelId.slice("google/".length)
      : rawModelId;
    candidates.push({
      model: google(googleModelId),
      providerName: "google-gemini",
      modelId: googleModelId,
    });
  }

  if (!process.env.AI_GATEWAY_API_KEY?.trim() && process.env.VERCEL_OIDC_TOKEN?.trim()) {
    const gatewayModelId = process.env.AI_BOT_MODEL?.trim() || "google/gemini-2.5-flash";
    candidates.push({
      model: gateway(gatewayModelId),
      providerName: "vercel-ai-gateway",
      modelId: gatewayModelId,
    });
  }

  return candidates;
}

function hasExplicitUserAiKey(): boolean {
  return Boolean(
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.AI_GATEWAY_API_KEY?.trim()
  );
}

async function generateWithFallback<T>(
  run: (candidate: ResolvedAiCandidate) => Promise<T>
): Promise<{ result: T; candidate: ResolvedAiCandidate } | null> {
  const candidates = resolveModelCandidates();
  for (const candidate of candidates) {
    try {
      const result = await run(candidate);
      return { result, candidate };
    } catch (err) {
      console.error(
        `AI provider (${candidate.providerName}/${candidate.modelId}) failed:`,
        err instanceof Error ? err.message : err
      );
    }
  }
  return null;
}

async function resolveSafeImageParts(
  rawImages: string[]
): Promise<Array<{ type: "file"; mediaType: string; data: Uint8Array }>> {
  const parts: Array<{ type: "file"; mediaType: string; data: Uint8Array }> = [];

  for (const item of rawImages.slice(0, 2)) {
    const trimmed = item.trim();
    const inlineMatch = trimmed.match(ALLOWED_INLINE_DATA_RE);
    if (inlineMatch) {
      const mediaType = inlineMatch[1].toLowerCase();
      const bytes = Buffer.from(inlineMatch[2], "base64");
      if (bytes.length > 0 && bytes.length <= 1_200_000) {
        parts.push({ type: "file", mediaType, data: new Uint8Array(bytes) });
      }
      continue;
    }

    if (trimmed.startsWith("https://") && isAllowedStoredImageUrl(trimmed)) {
      try {
        const res = await fetch(trimmed, {
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) continue;
        const ct = (res.headers.get("content-type") || "").split(";")[0].toLowerCase();
        if (ct !== "image/webp" && ct !== "image/jpeg" && ct !== "image/png") {
          continue;
        }
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 0 && buf.byteLength <= 1_500_000) {
          parts.push({
            type: "file",
            mediaType: ct,
            data: new Uint8Array(buf),
          });
        }
      } catch {
        // Skip unreachable image
      }
    }
  }

  return parts;
}

function sanitizeNoDeliveryText(text: string): string {
  return text
    .replace(
      /\s*(?:or request\s+(?:local|same-day)\s+Gurugram\s+delivery|for\s+.*local\s+Gurugram\s+delivery)\.?/gi,
      " for walk-in trial and pickup at Main Mahavir Chowk."
    )
    .trim();
}

const FIELD_KIND_MAP: Record<string, CheckedFieldKind> = {
  name: "name",
  fabric: "fabric",
  color: "color",
  badge_label: "badge",
  prompt: "prompt",
  description: "description",
  announcement_text: "headline",
  hero_heading: "headline",
  hero_subtext: "description",
};

async function requireAuthenticatedAdmin(): Promise<NextResponse | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Server auth unavailable" },
      { status: 500 }
    );
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!isAuthorizedAdminUser(user)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export async function GET() {
  const authError = await requireAuthenticatedAdmin();
  if (authError) return authError;

  const candidates = resolveModelCandidates();
  const primary = candidates[0] ?? null;
  const keyConfigured = hasExplicitUserAiKey();

  return NextResponse.json({
    ok: true,
    aiConfigured: Boolean(primary),
    hasExplicitApiKey: keyConfigured,
    provider: primary?.providerName ?? "hunspell-retail-guard",
    modelId: primary?.modelId ?? null,
    capabilities: {
      vision: Boolean(primary),
      promptGeneration: true,
      spellcheck: true,
    },
  });
}

export async function POST(request: Request) {
  const authError = await requireAuthenticatedAdmin();
  if (authError) return authError;

  let parsedBody: z.infer<typeof requestSchema>;
  try {
    const raw = await request.json();
    const check = requestSchema.safeParse(raw);
    if (!check.success) {
      return NextResponse.json(
        { ok: false, error: check.error.issues[0]?.message || "Invalid request payload." },
        { status: 400 }
      );
    }
    parsedBody = check.data;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  // 1. PROOFREAD MODE (Hunspell dictionary + optional Gemini context polish)
  if (parsedBody.mode === "proofread") {
    const localResults: Record<string, WritingAnalysis> = {};
    let totalFixes = 0;
    for (const [key, val] of Object.entries(parsedBody.fields)) {
      if (typeof val === "string" && val.trim()) {
        const res = runFullDictionaryCheck(val, FIELD_KIND_MAP[key] || "description", key);
        localResults[key] = res;
        if (res.changed) totalFixes += Math.max(1, res.issues.length);
      }
    }

    const aiResponse = await generateWithFallback(async (candidate) => {
      const { output } = await generateText({
        model: candidate.model,
        output: Output.object({ schema: aiProofreadOutputSchema }),
        instructions: `You are a concise copyeditor for JM Fashion Clothing (an affordable Gurugram men's and women's ready-made garment shop). Fix only clear spelling, grammar, punctuation, and capitalization mistakes across the provided fields (including the admin's custom description prompt) while preserving product meaning, Indian garment words (kurti, dupatta, chambray, gurugram, godown), SKUs, and rupee prices. ${NO_DELIVERY_POLICY}`,
        prompt: `Review and correct these fields:\n${JSON.stringify(
          Object.fromEntries(
            Object.entries(localResults).map(([k, v]) => [k, v.corrected])
          ),
          null,
          2
        )}`,
      });
      return output;
    });

    if (!aiResponse) {
      return NextResponse.json({
        ok: true,
        usedAi: false,
        provider: "hunspell-retail-guard",
        results: localResults,
        summaryNotes: [
          totalFixes > 0
            ? `Found and prepared ${totalFixes} spelling & grammar ${totalFixes === 1 ? "fix" : "fixes"}.`
            : "Checked all text fields against the full English + garment dictionary.",
        ],
      });
    }

    const { result: output, candidate } = aiResponse;
    const mergedResults: Record<string, WritingAnalysis> = { ...localResults };
    for (const [key, originalVal] of Object.entries(parsedBody.fields)) {
      if (typeof originalVal !== "string" || !originalVal.trim()) continue;
      const aiText = output.correctedFields[key as keyof typeof output.correctedFields];
      if (typeof aiText === "string" && aiText.trim()) {
        const cleanAi = aiText.trim();
        const baseIssues = [...(localResults[key]?.issues ?? [])];
        if (cleanAi !== originalVal && baseIssues.length === 0) {
          baseIssues.push({
            field: key,
            type: "grammar",
            original: originalVal,
            replacement: cleanAi,
            reason: "Gemini grammar & clarity polish",
          });
        }
        mergedResults[key] = {
          original: originalVal,
          corrected: cleanAi,
          changed: cleanAi !== originalVal,
          issues: baseIssues,
        };
      }
    }

    return NextResponse.json({
      ok: true,
      usedAi: true,
      provider: candidate.providerName,
      results: mergedResults,
      summaryNotes: output.summaryNotes,
    });
  }

  // 2. SUGGEST MODE (Descriptions from Admin's Own Custom Prompt and/or Photo)
  if (parsedBody.mode === "suggest") {
    const imageParts = await resolveSafeImageParts(parsedBody.images);
    const cleanedPrompt = parsedBody.prompt.trim()
      ? runFullDictionaryCheck(parsedBody.prompt.trim(), "prompt", "prompt").corrected
      : "";

    const fallback = buildFallbackDescriptionSuggestions({
      prompt: cleanedPrompt,
      name: parsedBody.context.name,
      gender: parsedBody.context.gender,
      category: parsedBody.context.category,
      fabric: parsedBody.context.fabric,
      color: parsedBody.context.color,
      sellingPrice: parsedBody.context.selling_price,
      sizes: parsedBody.context.sizes,
    });

    const contextText = [
      `Shop: JM Fashion Clothing, Main Mahavir Chowk, Gurugram (affordable direct-from-godown ready-made garments).`,
      NO_DELIVERY_POLICY,
      `Category: ${parsedBody.context.category || "Garment"}, Section: ${parsedBody.context.gender || "unisex"}`,
      parsedBody.context.name ? `Current title: ${parsedBody.context.name}` : "",
      parsedBody.context.fabric ? `Selected fabric: ${parsedBody.context.fabric}` : "",
      parsedBody.context.color ? `Color: ${parsedBody.context.color}` : "",
      parsedBody.context.selling_price ? `Selling price: ₹${parsedBody.context.selling_price}` : "",
      parsedBody.context.sizes?.length
        ? `Available sizes: ${parsedBody.context.sizes.join(", ")}`
        : "",
      cleanedPrompt
        ? `Admin's custom prompt (follow this direction closely, understanding Hinglish or rough shop notes and turning them into clean storefront English): "${cleanedPrompt}"`
        : "Admin requested descriptions based on the uploaded garment picture(s) and details.",
      imageParts.length > 0
        ? "Examine the garment picture carefully: identify visible pattern, collar/neckline, sleeve style, color/wash, and weave texture. Combine visual details with the admin's prompt to write accurate, grammatical 1-2 sentence descriptions."
        : "Build 3 distinct, natural, grammatical 1-2 sentence storefront description options tailored directly from the admin's prompt and garment details.",
    ]
      .filter(Boolean)
      .join("\n");

    const aiResponse = await generateWithFallback(async (candidate) => {
      const messages: ModelMessage[] = [
        {
          role: "user",
          content: [{ type: "text", text: contextText }, ...imageParts],
        },
      ];

      const { output } = await generateText({
        model: candidate.model,
        output: Output.object({ schema: aiSuggestOutputSchema }),
        instructions: `You help a Gurugram ready-made clothing shop owner write crisp, error-free product titles and customer descriptions from their own prompt and garment photos. Keep wording warm, practical, easy to read on mobile, and accurate to the admin prompt and image. ${NO_DELIVERY_POLICY}`,
        messages,
      });
      return output;
    });

    if (!aiResponse) {
      return NextResponse.json({
        ok: true,
        usedAi: false,
        visionAnalyzed: false,
        provider: "offline-template-assistant",
        notice:
          imageParts.length > 0
            ? "Smart offline descriptions built from your prompt & garment details. Add a free GOOGLE_GENERATIVE_AI_API_KEY (from aistudio.google.com/apikey) to unlock live Gemini photo analysis."
            : "Smart offline descriptions built cleanly from your prompt. Add a free GOOGLE_GENERATIVE_AI_API_KEY for richer Gemini writing.",
        ...fallback,
      });
    }

    const { result: output, candidate } = aiResponse;
    return NextResponse.json({
      ok: true,
      usedAi: true,
      visionAnalyzed: imageParts.length > 0,
      provider: candidate.providerName,
      headlineSuggestion: output.headlineSuggestion,
      fabricSuggestion: matchKnownFabric(output.fabricSuggestion) || output.fabricSuggestion,
      colorSuggestion: output.colorSuggestion,
      badgeSuggestion: output.badgeSuggestion,
      descriptions: output.descriptions.map((d) => ({
        label: d.label,
        text: sanitizeNoDeliveryText(d.text),
      })),
    });
  }

  // 3. AUTOFILL FROM PHOTO MODE (Extracts full listing fields directly from uploaded photo)
  if (parsedBody.mode === "autofill_from_photo") {
    const imageParts = await resolveSafeImageParts(parsedBody.images);
    if (imageParts.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Could not read uploaded photo for analysis." },
        { status: 400 }
      );
    }

    const aiResponse = await generateWithFallback(async (candidate) => {
      const messages: ModelMessage[] = [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: [
                "Inspect the attached garment photo(s) carefully and infer accurate product listing fields.",
                `Allowed categories: ${PRODUCT_CATEGORIES.join(", ")}`,
                `Allowed fabrics (pick closest): ${COMMON_FABRICS.join(", ")}`,
                parsedBody.context.gender ? `Current section hint: ${parsedBody.context.gender}` : "",
                parsedBody.context.category ? `Current category hint: ${parsedBody.context.category}` : "",
                parsedBody.context.selling_price
                  ? `Counter selling price: ₹${parsedBody.context.selling_price}`
                  : "",
                parsedBody.context.sizes?.length
                  ? `Selected sizes: ${parsedBody.context.sizes.join(", ")}`
                  : "",
                NO_DELIVERY_POLICY,
              ]
                .filter(Boolean)
                .join("\n"),
            },
            ...imageParts,
          ],
        },
      ];

      const { output } = await generateText({
        model: candidate.model,
        output: Output.object({ schema: aiPhotoAutoFillOutputSchema }),
        instructions: `You identify ready-made garments from retail shop photos for JM Fashion Clothing (Gurugram, India). Be strictly factual about visible color, pattern, garment type, neckline, sleeves, and texture. Never invent fake luxury materials or mention delivery.`,
        messages,
      });
      return output;
    });

    if (!aiResponse) {
      const fallback = buildFallbackDescriptionSuggestions({
        gender: parsedBody.context.gender,
        category: parsedBody.context.category,
        sellingPrice: parsedBody.context.selling_price,
        sizes: parsedBody.context.sizes,
      });
      return NextResponse.json({
        ok: true,
        usedAi: false,
        visionAnalyzed: false,
        provider: "offline-template-assistant",
        notice:
          "Photo uploaded! Add a free GOOGLE_GENERATIVE_AI_API_KEY in .env.local / Vercel so Gemini can auto-detect color, pattern, and fabric from your photo. Filled clean counter copy for now.",
        fields: {
          name: fallback.headlineSuggestion,
          gender: (parsedBody.context.gender as "men" | "women" | "unisex") || "men",
          category: matchKnownCategory(parsedBody.context.category) || "Shirts",
          fabric: fallback.fabricSuggestion,
          color: fallback.colorSuggestion === "Assorted" ? "" : fallback.colorSuggestion,
          badge_label: fallback.badgeSuggestion,
          description: fallback.descriptions[0]?.text || "",
        },
      });
    }

    const { result: output, candidate } = aiResponse;
    return NextResponse.json({
      ok: true,
      usedAi: true,
      visionAnalyzed: true,
      provider: candidate.providerName,
      notice: "Gemini analyzed your garment photo and auto-filled the listing fields.",
      fields: {
        name: analyzeAndFixText(output.name, "name").corrected,
        gender: output.gender,
        category: matchKnownCategory(output.category) || "Shirts",
        fabric: matchKnownFabric(output.fabric) || "Pure Cotton",
        color: analyzeAndFixText(output.color, "color").corrected,
        badge_label: analyzeAndFixText(output.badge_label, "badge").corrected,
        description: sanitizeNoDeliveryText(
          analyzeAndFixText(output.description, "description").corrected
        ),
      },
    });
  }

  // 4. PROMO CAPTION MODE (WhatsApp Status & Local Customer Group Broadcast)
  const offlineCaptions = buildOfflinePromoCaptions({
    name: parsedBody.context.name,
    category: parsedBody.context.category,
    fabric: parsedBody.context.fabric,
    color: parsedBody.context.color,
    sellingPrice: parsedBody.context.selling_price,
    mrp: parsedBody.context.mrp,
    sizes: parsedBody.context.sizes,
  });

  const aiResponse = await generateWithFallback(async (candidate) => {
    const { output } = await generateText({
      model: candidate.model,
      output: Output.object({ schema: aiPromoOutputSchema }),
      instructions: `Write 2 punchy, honest WhatsApp broadcast captions for JM Fashion Clothing (Main Mahavir Chowk, Bus Stand Road, Gopal Nagar Gate No.3, Gurugram, WhatsApp 9810193082):
1) "WhatsApp Status (English)" — concise, catchy, shows ₹ rate & sizes left.
2) "Local Customer Group (Hinglish)" — warm everyday Hindi-English written in Roman script for Gurugram shoppers.
${NO_DELIVERY_POLICY}`,
      prompt: JSON.stringify(parsedBody.context, null, 2),
    });
    return output;
  });

  if (!aiResponse) {
    return NextResponse.json({
      ok: true,
      usedAi: false,
      provider: "offline-template-assistant",
      captions: offlineCaptions,
    });
  }

  return NextResponse.json({
    ok: true,
    usedAi: true,
    provider: aiResponse.candidate.providerName,
    captions: aiResponse.result.captions.map((c) => ({
      label: c.label,
      text: sanitizeNoDeliveryText(c.text),
    })),
  });
}
