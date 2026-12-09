"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ArrowLeft, Lock } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { sanitizeAdminNextPath } from "@/lib/url-safety";

function AdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeAdminNextPath(searchParams.get("next"));
  const unauthorizedError = searchParams.get("error") === "unauthorized";
  const supabaseReady = isSupabaseConfigured();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    unauthorizedError
      ? "This account is not authorized for counter admin access."
      : null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!supabaseReady) {
      router.push("/admin");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg("Supabase client is not configured.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    router.push(nextPath);
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-ivory flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto">
        <div className="mb-6 flex items-center justify-between">
          <BrandLogo />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cocoa hover:text-espresso"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
            <span>Back to store</span>
          </Link>
        </div>

        <div className="rounded-2xl bg-card border border-espresso/15 p-6 sm:p-8 shadow-xs space-y-5">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-espresso">
              Owner login
            </h1>
            <p className="mt-1 text-sm text-cocoa">
              Manage JM Fashion Gurugram stock, prices, and 3D showcase picks.
            </p>
          </div>

          {!supabaseReady ? (
            <div className="space-y-4">
              <Banner
                status="info"
                title="Preview mode active"
                description="Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local when ready to enable persistent login and database writes."
              />
              <Button
                label="Open admin dashboard preview"
                variant="primary"
                size="lg"
                width="100%"
                href="/admin"
              />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && <Banner status="error" title={errorMsg} />}

              <TextInput
                type="email"
                label="Admin email"
                value={email}
                onChange={setEmail}
                placeholder="owner@jmfashion.in"
                isRequired
                width="100%"
              />

              <TextInput
                type="password"
                label="Password"
                value={password}
                onChange={setPassword}
                placeholder="Enter password"
                isRequired
                width="100%"
              />

              <Button
                type="submit"
                label={loading ? "Signing in" : "Sign in to counter"}
                variant="primary"
                size="lg"
                width="100%"
                isLoading={loading}
                icon={<Lock className="w-4 h-4" strokeWidth={1.5} />}
              />
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-ivory flex items-center justify-center text-sm text-cocoa">
          Loading login...
        </div>
      }
    >
      <AdminLoginForm />
    </Suspense>
  );
}
