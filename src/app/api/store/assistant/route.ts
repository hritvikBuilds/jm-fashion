import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, gateway, Output } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPublicStorefrontData } from "@/lib/inventory";
import { getInStockVariants, getTotalStock } from "@/lib/stock-utils";
import {
  matchKnownCategory,
  parseStorefrontSearchOffline,
  type StorefrontAiQueryPlan,
} from "@/lib/voice-parser";

const requestSchema = z.object({
  query: z.string().trim().min(2, "Type what you are looking for.").max(160),
});

const aiStorefrontPlanSchema = z.object({
  gender: z.enum(["all", "men", "women"]).optional(),
  category: z.string().optional(),
  size: z.string().optional(),
  priceBucket: z.enum(["all", "under-399", "400-699", "700-plus"]).optional(),
  searchQuery: z.string().max(60).optional(),
  assistantNote: z.string().max(220),
});

const rateWindowMap = new Map<string, { count: number; resetAt: number }>();

function checkPublicRateLimit(request: Request): boolean {
  const fwd = request.headers.get("x-forwarded-for") || "local";
  const ip = fwd.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const entry = rateWindowMap.get(ip);

  if (!entry || now > entry.resetAt) {
    rateWindowMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 25) return false;
  entry.count += 1;
  return true;
}

function resolveStoreModel() {
  const googleKey =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim();

  if (process.env.AI_GATEWAY_API_KEY?.trim()) {
    return gateway(process.env.AI_BOT_MODEL?.trim() || "google/gemini-2.5-flash");
  }
  if (googleKey) {
    const google = createGoogleGenerativeAI({ apiKey: googleKey });
    const raw = process.env.AI_BOT_MODEL?.trim() || "gemini-2.5-flash";
    return google(raw.startsWith("google/") ? raw.slice("google/".length) : raw);
  }
  if (process.env.VERCEL_OIDC_TOKEN?.trim()) {
    return gateway(process.env.AI_BOT_MODEL?.trim() || "google/gemini-2.5-flash");
  }
  return null;
}

export async function POST(request: Request) {
  if (!checkPublicRateLimit(request)) {
    return NextResponse.json(
      { ok: false, error: "Too many searches right now. Try again in a moment." },
      { status: 429 }
    );
  }

  let query = "";
  try {
    const body = await request.json();
    const check = requestSchema.safeParse(body);
    if (!check.success) {
      return NextResponse.json(
        { ok: false, error: check.error.issues[0]?.message || "Invalid search query." },
        { status: 400 }
      );
    }
    query = check.data.query;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const offlinePlan = parseStorefrontSearchOffline(query);
  const model = resolveStoreModel();
  if (!model) {
    return NextResponse.json({
      ok: true,
      usedAi: false,
      plan: offlinePlan,
    });
  }

  try {
    const { products } = await getPublicStorefrontData();
    const publicCatalogSummary = products
      .filter((p) => p.is_published && getTotalStock(p) > 0)
      .slice(0, 35)
      .map((p) => ({
        sku: p.sku,
        name: p.name,
        gender: p.gender,
        category: p.category,
        fabric: p.fabric,
        color: p.color,
        price: p.selling_price,
        sizes: getInStockVariants(p).map((v) => v.size_label),
      }));

    const { output } = await generateText({
      model,
      output: Output.object({ schema: aiStorefrontPlanSchema }),
      instructions:
        "You help customers browsing JM Fashion Clothing (Main Mahavir Chowk, Gurugram) filter live in-stock garments. Map their request onto the exact available filters (gender: all|men|women, category, size, priceBucket: all|under-399|400-699|700-plus, short searchQuery keyword) and write a helpful 1-sentence recommendation note. Storefront policy: Walk-in trial & counter pickup ONLY — NEVER mention delivery or shipping.",
      prompt: `Customer asks: "${query}"\nLive in-stock items:\n${JSON.stringify(publicCatalogSummary)}`,
    });

    const sanitizedPlan: StorefrontAiQueryPlan = {
      gender: output.gender ?? offlinePlan.gender,
      category: matchKnownCategory(output.category) ?? offlinePlan.category,
      size: output.size ?? offlinePlan.size,
      priceBucket: output.priceBucket ?? offlinePlan.priceBucket,
      searchQuery: output.searchQuery ?? offlinePlan.searchQuery,
      assistantNote: output.assistantNote.replace(/deliver\w*/gi, "walk-in pickup"),
    };

    return NextResponse.json({
      ok: true,
      usedAi: true,
      plan: sanitizedPlan,
    });
  } catch {
    return NextResponse.json({
      ok: true,
      usedAi: false,
      plan: offlinePlan,
    });
  }
}
