import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, gateway, Output, type ModelMessage } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isAuthorizedAdminUser } from "@/lib/supabase/admin-auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isAllowedStoredImageUrl } from "@/lib/url-safety";
import {
  buildFallbackDescriptionSuggestions,
  type CheckedFieldKind,
  type WritingAnalysis,
} from "@/lib/writing-guard";
import { runFullDictionaryCheck } from "@/lib/server-spellcheck";

const MAX_INLINE_DATA_URL_CHARS = 980_000;
const ALLOWED_INLINE_DATA_RE =
  /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/i;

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

const requestSchema = z.discriminatedUnion("mode", [
  proofreadRequestSchema,
  suggestRequestSchema,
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

function resolveLanguageModel() {
  if (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN) {
    const gatewayModelId =
      process.env.AI_BOT_MODEL || "google/gemini-4-neon-fast";
    return { model: gateway(gatewayModelId), providerName: "vercel-ai-gateway" as const };
  }

  const googleKey =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (googleKey) {
    const google = createGoogleGenerativeAI({ apiKey: googleKey });
    const googleModelId = process.env.AI_BOT_MODEL || "gemini-2.5-flash";
    return { model: google(googleModelId), providerName: "google-gemini" as const };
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

export async function POST(request: Request) {
  // Enforce authenticated admin session when Supabase is active
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ ok: false, error: "Server auth unavailable" }, { status: 500 });
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!isAuthorizedAdminUser(user)) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
  }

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

  const aiConfig = resolveLanguageModel();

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

    if (!aiConfig) {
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

    try {
      const { output } = await generateText({
        model: aiConfig.model,
        output: Output.object({ schema: aiProofreadOutputSchema }),
        instructions:
          "You are a concise copyeditor for JM Fashion Clothing (an affordable Gurugram men's and women's ready-made garment shop). Fix only clear spelling, grammar, punctuation, and capitalization mistakes across the provided fields while preserving product meaning, Indian garment words (kurti, dupatta, chambray, gurugram), SKUs, and rupee prices.",
        prompt: `Review and correct these fields:\n${JSON.stringify(
          Object.fromEntries(
            Object.entries(localResults).map(([k, v]) => [k, v.corrected])
          ),
          null,
          2
        )}`,
      });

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
              reason: "AI grammar & clarity polish",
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
        provider: aiConfig.providerName,
        results: mergedResults,
        summaryNotes: output.summaryNotes,
      });
    } catch (err) {
      console.error("Assistant proofread AI fallback:", err instanceof Error ? err.message : err);
      return NextResponse.json({
        ok: true,
        usedAi: false,
        provider: "hunspell-retail-guard",
        results: localResults,
        summaryNotes: [
          "AI proofreader unreachable; applied full dictionary & garment grammar checks.",
        ],
      });
    }
  }

  // mode === "suggest"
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

  if (!aiConfig) {
    return NextResponse.json({
      ok: true,
      usedAi: false,
      visionAnalyzed: false,
      provider: "offline-template-assistant",
      notice:
        imageParts.length > 0
          ? "Smart offline suggestions generated from your garment details. Add a free GOOGLE_GENERATIVE_AI_API_KEY (or GEMINI_API_KEY / AI_GATEWAY_API_KEY) to unlock live photo analysis."
          : "Smart offline description drafts generated cleanly from your prompt and garment details.",
      ...fallback,
    });
  }

  try {
    const contextText = [
      `Shop: JM Fashion Clothing, Main Mahavir Chowk, Gurugram (affordable direct-from-godown ready-made garments).`,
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
        ? "Examine the garment picture carefully: identify visible pattern, collar/neckline, sleeve style, color/wash, and weave texture. Write accurate, honest, grammatical storefront copy (no exaggerated claims). Give 3 distinct 1-2 sentence description options suitable for Indian mobile shoppers."
        : "Write 3 concise, grammatical, honest 1-2 sentence storefront description options tailored to the prompt and garment details.",
    ]
      .filter(Boolean)
      .join("\n");

    const messages: ModelMessage[] = [
      {
        role: "user",
        content: [{ type: "text", text: contextText }, ...imageParts],
      },
    ];

    const { output } = await generateText({
      model: aiConfig.model,
      output: Output.object({ schema: aiSuggestOutputSchema }),
      instructions:
        "You help a Gurugram ready-made clothing shop owner write crisp, error-free product titles and customer descriptions. Keep wording natural, warm, practical, and accurate to what is visible in any image or stated in the prompt.",
      messages,
    });

    return NextResponse.json({
      ok: true,
      usedAi: true,
      visionAnalyzed: imageParts.length > 0,
      provider: aiConfig.providerName,
      ...output,
    });
  } catch (err) {
    console.error("Assistant suggest AI fallback:", err instanceof Error ? err.message : err);
    return NextResponse.json({
      ok: true,
      usedAi: false,
      visionAnalyzed: false,
      provider: "offline-template-assistant",
      notice:
        "AI vision service could not respond right now — generated grammatical offline description drafts instead.",
      ...fallback,
    });
  }
}
