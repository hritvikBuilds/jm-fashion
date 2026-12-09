import { Suspense } from "react";
import { redirect } from "next/navigation";
import { QuickAddForm } from "@/components/admin/QuickAddForm";
import { getAdminInventoryData } from "@/lib/inventory";

async function AdminAddLoader() {
  const { products, isDemoMode, userEmail } = await getAdminInventoryData();

  if (!isDemoMode && !userEmail) {
    redirect("/admin/login");
  }

  // Compute next suggested SKU like JM-109
  let maxNum = 100;
  for (const p of products) {
    const match = p.sku.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  const suggestedNextSku = `JM-${maxNum + 1}`;

  return (
    <div className="min-h-screen bg-ivory">
      <QuickAddForm
        suggestedNextSku={suggestedNextSku}
        isDemoMode={isDemoMode}
      />
    </div>
  );
}

export default function AdminAddPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-ivory p-8 text-sm text-cocoa">
          Opening quick lot form...
        </div>
      }
    >
      <AdminAddLoader />
    </Suspense>
  );
}
