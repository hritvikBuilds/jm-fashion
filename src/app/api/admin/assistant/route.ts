import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, gateway, Output, type ModelMessage } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { runFullDictionaryCheck } from "@/lib/server-spellcheck";
import { isAuthorizedAdminUser } from "@/lib/supabase/admin-auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { COMMON_FABRICS, PRODUCT_CATEGORIES } from "@/lib/types";
import { isAllowedStoredImageUrl } from "@/lib/url-safety";
import {
  buildOfflinePromoCaptions,
  matchKnownCategory,
  matchKnownFabric,
  parseVoiceCommandOffline,
  type VoiceCommandAction,
} from "@/lib/voice-parser";
import {
  analyzeAndFixText,
  buildFallbackDescriptionSuggestions,
  type CheckedFieldKind,
  type WritingAnalysis,
} from "@/lib/writing-guard";

const MAX_INLINE_DATA_URL_CHARS = 980_000;
const MAX_INLINE_AUDIO_DATA_URL_CHARS = 3_200_000;

const ALLOWED_INLINE_DATA_RE =
  /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/i;

const ALLOWED_AUDIO_DATA_RE =
  /^data:(audio\/(?:webm|mp4|mpeg|mp3|ogg|wav|x-wav|aac))(?:;[^,]+)*;base64,([A-Za-z0-9+/=\r\n]+)$/i;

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
      prompt: z.string().max(600).optional(),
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
  prompt: z.string().max(600).optional().default(""),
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

const voiceRequestSchema = z
  .object({
    mode: z.literal("voice"),
    targetScreen: z.enum(["form", "dashboard", "edit"]).optional().default("form"),
    audioDataUrl: z.string().max(MAX_INLINE_AUDIO_DATA_URL_CHARS).optional(),
    transcriptHint: z.string().max(1000).optional().default(""),
    inventorySummary: z
      .array(
        z.object({
          sku: z.string().max(40),
          name: z.string().max(140),
          sizes: z.array(z.string().max(20)).max(15),
        })
      )
      .max(60)
      .optional()
      .default([]),
    context: z
      .object({
        gender: z.string().max(30).optional(),
        category: z.string().max(60).optional(),
        fabric: z.string().max(100).optional(),
      })
      .optional()
      .default({}),
  })
  .refine(
    (obj) =>
      Boolean(obj.audioDataUrl?.trim()) || Boolean(obj.transcriptHint?.trim()),
    {
      message: "Record voice audio or speak a command first.",
    }
  );

const requestSchema = z.discriminatedUnion("mode", [
  proofreadRequestSchema,
  suggestRequestSchema,
  autoFillPhotoRequestSchema,
  promoCaptionRequestSchema,
  voiceRequestSchema,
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

const aiVoiceOutputSchema = z.object({
  transcript: z.string(),
  intent: z.enum([
    "fill_form",
    "switch_tab",
    "search_inventory",
    "open_add_with_draft",
    "update_settings",
    "adjust_stock",
    "check_grammar",
    "generate_promo",
    "unknown",
  ]),
  assistantReply: z.string(),
  formUpdates: z
    .object({
      name: z.string().optional(),
      gender: z.enum(["men", "women", "unisex"]).optional(),
      category: z.string().optional(),
      fabric: z.string().optional(),
      color: z.string().optional(),
      selling_price: z.number().optional(),
      mrp: z.number().optional(),
      cost_price: z.number().optional(),
      badge_label: z.string().optional(),
      description: z.string().optional(),
      is_featured_3d: z.boolean().optional(),
      sizes: z
        .array(
          z.object({
            size_label: z.string(),
            stock_qty: z.number().int().min(0).max(999),
          })
        )
        .optional(),
    })
    .optional(),
  tab: z.enum(["in-stock", "sold-out", "featured-3d", "settings"]).optional(),
  searchQuery: z.string().optional(),
  settingsUpdates: z
    .object({
      announcement_text: z.string().optional(),
      hero_heading: z.string().optional(),
      hero_subtext: z.string().optional(),
    })
    .optional(),
  stockAdjustment: z
    .object({
      targetQuery: z.string(),
      sizeLabel: z.string().optional(),
      delta: z.number().int().min(-50).max(50),
    })
    .optional(),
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

function resolveSafeAudioPart(
  rawAudio?: string
): { type: "file"; mediaType: string; data: Uint8Array } | null {
  if (!rawAudio) return null;
  const trimmed = rawAudio.trim();
  const match = trimmed.match(ALLOWED_AUDIO_DATA_RE);
  if (!match) return null;

  let mediaType = match[1].toLowerCase();
  if (mediaType === "audio/mp3") mediaType = "audio/mpeg";
  if (mediaType === "audio/x-wav") mediaType = "audio/wav";

  const bytes = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (bytes.length === 0 || bytes.length > 2_500_000) {
    return null;
  }

  return {
    type: "file",
    mediaType,
    data: new Uint8Array(bytes),
  };
}

function sanitizeNoDeliveryText(text: string): string {
  return text
    .replace(/\s*(?:or request\s+(?:local|same-day)\s+Gurugram\s+delivery|for\s+.*local\s+Gurugram\s+delivery)\.?/gi, " for walk-in trial and pickup at Main Mahavir Chowk.")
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
      voiceAudio: Boolean(primary),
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
        instructions:
          `You are a concise copyeditor for JM Fashion Clothing (an affordable Gurugram men's and women's ready-made garment shop). Fix only clear spelling, grammar, punctuation, and capitalization mistakes across the provided fields while preserving product meaning, Indian garment words (kurti, dupatta, chambray, gurugram, godown), SKUs, and rupee prices. ${NO_DELIVERY_POLICY}`,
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

  // 2. SUGGEST MODE (Descriptions from Photo or Prompt)
  if (parsedBody.mode === "suggest") {
    const imageParts = await resolveSafeImageParts(parsedBody.images);
    const fallback = buildFallbackDescriptionSuggestions({
      prompt: parsedBody.prompt,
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
      parsedBody.prompt.trim()
        ? `Admin instructions/prompt: "${parsedBody.prompt.trim()}"`
        : "Admin requested descriptions based on the uploaded garment picture(s) and details.",
      imageParts.length > 0
        ? "Examine the garment picture carefully: identify visible pattern, collar/neckline, sleeve style, color/wash, and weave texture. Write accurate, honest, grammatical storefront copy (walk-in trial & pickup only). Give 3 distinct 1-2 sentence description options suitable for Indian mobile shoppers."
        : "Write 3 concise, grammatical, honest 1-2 sentence storefront description options tailored to the prompt and garment details.",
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
        instructions: `You help a Gurugram ready-made clothing shop owner write crisp, error-free product titles and customer descriptions. Keep wording natural, warm, practical, and accurate to what is visible in any image or stated in the prompt. ${NO_DELIVERY_POLICY}`,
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
            ? "Smart offline suggestions generated from your garment details. Add a free GOOGLE_GENERATIVE_AI_API_KEY (from aistudio.google.com/apikey) to unlock live Gemini photo analysis."
            : "Smart offline description drafts generated cleanly from your prompt and garment details.",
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
  if (parsedBody.mode === "promo_caption") {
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

  // 5. VOICE COMMAND & SPEECH-TO-ACTION MODE (Gemini audio + transcript fallback)
  const audioPart = resolveSafeAudioPart(parsedBody.audioDataUrl);
  const transcriptHint = parsedBody.transcriptHint.trim();

  const inventoryListText =
    parsedBody.inventorySummary.length > 0
      ? parsedBody.inventorySummary
          .map((item) => `${item.sku}: ${item.name} [sizes: ${item.sizes.join(",")}]`)
          .join("\n")
      : "";

  const voicePromptText = [
    `Current screen: ${parsedBody.targetScreen}`,
    `Store: JM Fashion Clothing, Main Mahavir Chowk, Gurugram. ${NO_DELIVERY_POLICY}`,
    `Allowed form categories: ${PRODUCT_CATEGORIES.join(", ")}`,
    `Allowed form fabrics: ${COMMON_FABRICS.join(", ")}`,
    transcriptHint ? `Browser speech-to-text hint (may have minor Hindi/English errors): "${transcriptHint}"` : "",
    inventoryListText ? `Current stock items for search/adjust matching:\n${inventoryListText}` : "",
    parsedBody.targetScreen === "dashboard"
      ? `If the owner speaks a dashboard instruction:
- "show sold out" -> intent="switch_tab", tab="sold-out"
- "show 3d" / "featured" -> intent="switch_tab", tab="featured-3d"
- "open settings" -> intent="switch_tab", tab="settings"
- "show in stock" -> intent="switch_tab", tab="in-stock"
- "search <term>" / "find <term>" -> intent="search_inventory", searchQuery="<term>"
- "add <garment details>" / "open quick add" -> intent="open_add_with_draft" and extract any spoken formUpdates (name, gender, category, fabric, color, selling_price, mrp, cost_price, badge_label, description, is_featured_3d, sizes)
- "update announcement/banner to <text>" -> intent="update_settings", settingsUpdates.announcement_text="<cleaned text>"
- "sell/reduce/add N <size> of <sku or name>" -> intent="adjust_stock", stockAdjustment={targetQuery, sizeLabel, delta}`
      : `If the owner is dictating garment details on the form or edit screen:
Transcribe clearly (converting Hinglish/Hindi shop speech cleanly into polished English shop listing fields!) and use intent="fill_form" with formUpdates (only include fields mentioned or clearly implied; write a clean, grammatical walk-in pickup description if enough details were spoken). If they say "generate WhatsApp post", use intent="generate_promo".`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const aiVoice = await generateWithFallback(async (candidate) => {
    const contentParts: Array<
      | { type: "text"; text: string }
      | { type: "file"; mediaType: string; data: Uint8Array }
    > = [{ type: "text", text: voicePromptText }];

    if (audioPart) {
      contentParts.push(audioPart);
    }

    const messages: ModelMessage[] = [
      {
        role: "user",
        content: contentParts,
      },
    ];

    const { output } = await generateText({
      model: candidate.model,
      output: Output.object({ schema: aiVoiceOutputSchema }),
      instructions: `You are JM Fashion's bilingual (English & Hinglish/Hindi) counter voice assistant in Gurugram. Understand garment dictation, rupee prices ("chaar sau ninyanve" -> 499), Indian garment terms ("kurti", "lower", "palazzo", "chinos"), and size counts accurately. ${NO_DELIVERY_POLICY}`,
      messages,
    });
    return output;
  });

  if (!aiVoice) {
    if (!transcriptHint) {
      return NextResponse.json(
        {
          ok: true,
          usedAi: false,
          provider: "offline-voice-parser",
          action: {
            transcript: "",
            intent: "unknown",
            assistantReply:
              "Voice audio was recorded, but a free GOOGLE_GENERATIVE_AI_API_KEY is needed to transcribe raw audio directly (or use Chrome / Android APK mic dictation for instant offline parsing).",
          } satisfies VoiceCommandAction,
        },
        { status: 200 }
      );
    }

    const offlineAction = parseVoiceCommandOffline(transcriptHint, parsedBody.targetScreen);
    return NextResponse.json({
      ok: true,
      usedAi: false,
      provider: "offline-voice-parser",
      action: offlineAction,
    });
  }

  const rawOut = aiVoice.result;
  const sanitizedAction: VoiceCommandAction = {
    transcript: rawOut.transcript || transcriptHint,
    intent: rawOut.intent,
    assistantReply: sanitizeNoDeliveryText(rawOut.assistantReply),
    ...(rawOut.tab ? { tab: rawOut.tab } : {}),
    ...(rawOut.searchQuery ? { searchQuery: rawOut.searchQuery.trim() } : {}),
    ...(rawOut.stockAdjustment ? { stockAdjustment: rawOut.stockAdjustment } : {}),
    ...(rawOut.settingsUpdates
      ? {
          settingsUpdates: {
            ...(rawOut.settingsUpdates.announcement_text
              ? {
                  announcement_text: analyzeAndFixText(
                    rawOut.settingsUpdates.announcement_text,
                    "headline"
                  ).corrected,
                }
              : {}),
            ...(rawOut.settingsUpdates.hero_heading
              ? {
                  hero_heading: analyzeAndFixText(
                    rawOut.settingsUpdates.hero_heading,
                    "headline"
                  ).corrected,
                }
              : {}),
            ...(rawOut.settingsUpdates.hero_subtext
              ? {
                  hero_subtext: sanitizeNoDeliveryText(
                    analyzeAndFixText(rawOut.settingsUpdates.hero_subtext, "description")
                      .corrected
                  ),
                }
              : {}),
          },
        }
      : {}),
    ...(rawOut.formUpdates
      ? {
          formUpdates: {
            ...(rawOut.formUpdates.name
              ? { name: analyzeAndFixText(rawOut.formUpdates.name, "name").corrected }
              : {}),
            ...(rawOut.formUpdates.gender ? { gender: rawOut.formUpdates.gender } : {}),
            ...(matchKnownCategory(rawOut.formUpdates.category)
              ? { category: matchKnownCategory(rawOut.formUpdates.category) }
              : {}),
            ...(matchKnownFabric(rawOut.formUpdates.fabric)
              ? { fabric: matchKnownFabric(rawOut.formUpdates.fabric) }
              : {}),
            ...(rawOut.formUpdates.color
              ? { color: analyzeAndFixText(rawOut.formUpdates.color, "color").corrected }
              : {}),
            ...(typeof rawOut.formUpdates.selling_price === "number" &&
            rawOut.formUpdates.selling_price > 0
              ? { selling_price: Math.round(rawOut.formUpdates.selling_price) }
              : {}),
            ...(typeof rawOut.formUpdates.mrp === "number" && rawOut.formUpdates.mrp > 0
              ? { mrp: Math.round(rawOut.formUpdates.mrp) }
              : {}),
            ...(typeof rawOut.formUpdates.cost_price === "number" &&
            rawOut.formUpdates.cost_price >= 0
              ? { cost_price: Math.round(rawOut.formUpdates.cost_price) }
              : {}),
            ...(rawOut.formUpdates.badge_label
              ? {
                  badge_label: analyzeAndFixText(rawOut.formUpdates.badge_label, "badge")
                    .corrected,
                }
              : {}),
            ...(rawOut.formUpdates.description
              ? {
                  description: sanitizeNoDeliveryText(
                    analyzeAndFixText(rawOut.formUpdates.description, "description").corrected
                  ),
                }
              : {}),
            ...(typeof rawOut.formUpdates.is_featured_3d === "boolean"
              ? { is_featured_3d: rawOut.formUpdates.is_featured_3d }
              : {}),
            ...(rawOut.formUpdates.sizes && rawOut.formUpdates.sizes.length > 0
              ? { sizes: rawOut.formUpdates.sizes }
              : {}),
          },
        }
      : {}),
  };

  return NextResponse.json({
    ok: true,
    usedAi: true,
    provider: aiVoice.candidate.providerName,
    action: sanitizedAction,
  });
}
