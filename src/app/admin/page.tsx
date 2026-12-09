import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";
import { getAdminInventoryData } from "@/lib/inventory";

async function AdminLoader() {
  const { products, settings, isDemoMode, userEmail } =
    await getAdminInventoryData();

  if (!isDemoMode && !userEmail) {
    redirect("/admin/login");
  }

  return (
    <AdminDashboardClient
      initialProducts={products}
      initialSettings={settings}
      isDemoMode={isDemoMode}
      userEmail={userEmail}
    />
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-ivory p-8 text-sm text-cocoa">
          Loading counter inventory...
        </div>
      }
    >
      <AdminLoader />
    </Suspense>
  );
}
