import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createPublicSupabaseClient } from "@/lib/supabase/server";

/**
 * Lightweight health + Supabase keepalive endpoint.
 * Ping this endpoint every 3-4 days (via free UptimeRobot or cron)
 * to prevent Supabase Free Tier's 7-day inactivity pause.
 */
export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      mode: "demo",
      checkedAt: new Date().toISOString(),
    });
  }

  const supabase = createPublicSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, status: "unavailable" },
      { status: 500 }
    );
  }

  const [settingsRes, productsRes] = await Promise.all([
    supabase.from("store_settings").select("id", { count: "exact" }).limit(1),
    supabase.from("products").select("id", { count: "exact" }).limit(1),
  ]);

  if (settingsRes.error || productsRes.error) {
    console.error("Health check DB error:", {
      store_settings: settingsRes.error?.message ?? null,
      products: productsRes.error?.message ?? null,
    });
    return NextResponse.json(
      {
        ok: false,
        mode: "supabase",
        schemaReady: false,
      },
      { status: 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    mode: "supabase",
    schemaReady: true,
    settingsRows: settingsRes.count ?? 0,
    publishedProducts: productsRes.count ?? 0,
    checkedAt: new Date().toISOString(),
  });
}
