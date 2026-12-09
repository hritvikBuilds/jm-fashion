import { Suspense } from "react";
import { StorefrontClient } from "@/components/store/StorefrontClient";
import { getPublicStorefrontData } from "@/lib/inventory";

async function StorefrontLoader() {
  const { products, settings, isDemoMode } = await getPublicStorefrontData();

  return (
    <StorefrontClient
      products={products}
      settings={settings}
      isDemoMode={isDemoMode}
    />
  );
}

function StorefrontSkeleton() {
  return (
    <div className="min-h-screen bg-ivory p-6 sm:p-10">
      <div className="max-w-7xl mx-auto space-y-8 animate-pulse">
        <div className="h-14 rounded-2xl bg-blush/70" />
        <div className="h-28 max-w-2xl mx-auto rounded-2xl bg-blush/60" />
        <div className="h-[400px] rounded-3xl bg-sand" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<StorefrontSkeleton />}>
      <StorefrontLoader />
    </Suspense>
  );
}
