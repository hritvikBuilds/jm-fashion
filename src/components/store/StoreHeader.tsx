"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@astryxdesign/core/Button";
import { MapPin, Menu, MessageCircle, ShieldCheck, X } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { buildGeneralWhatsAppUrl, SHOP_INFO } from "@/lib/store-config";
import { sanitizeExternalHttpUrl } from "@/lib/url-safety";
import type { StoreSettings } from "@/lib/types";

interface StoreHeaderProps {
  settings: StoreSettings;
  isDemoMode: boolean;
}

export function StoreHeader({ settings, isDemoMode }: StoreHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const whatsappUrl = buildGeneralWhatsAppUrl(settings.whatsapp_number);
  const mapsUrl = sanitizeExternalHttpUrl(
    settings.google_maps_url,
    SHOP_INFO.defaultGoogleMapsUrl
  );

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-ivory/94 border-b border-espresso/12">
      {settings.is_announcement_active && settings.announcement_text && (
        <div className="bg-espresso text-ivory px-3 sm:px-4 py-1.5 sm:py-2 text-center text-[11px] sm:text-[13px] font-normal leading-snug">
          <span className="max-w-4xl mx-auto block sm:truncate">
            {settings.announcement_text}
          </span>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 min-h-14 sm:min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-3">
        <BrandLogo />

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-cocoa"
        >
          <a
            href="#showcase-3d"
            className="hover:text-espresso transition-colors py-1"
          >
            3D highlights
          </a>
          <a
            href="#live-catalog"
            className="hover:text-espresso transition-colors py-1"
          >
            Live stock
          </a>
          <a
            href="#visit-store"
            className="inline-flex items-center gap-1.5 hover:text-espresso transition-colors py-1"
          >
            <MapPin className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span>Mahavir Chowk store</span>
          </a>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {isDemoMode && (
            <span className="hidden lg:inline-block text-xs text-muted">
              Preview catalog
            </span>
          )}

          <Link
            href="/admin"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-cocoa hover:text-espresso hover:bg-sand transition-colors"
            title="Shop owner inventory portal"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span>Admin</span>
          </Link>

          <Button
            label={`WhatsApp ${SHOP_INFO.primaryPhone}`}
            variant="primary"
            size="sm"
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            icon={<MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
          >
            <span className="hidden sm:inline">WhatsApp us</span>
            <span className="sm:hidden">WhatsApp</span>
          </Button>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((o) => !o)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            className="md:hidden w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-lg border border-espresso/20 bg-card text-espresso flex items-center justify-center hover:bg-sand transition-colors"
          >
            {mobileMenuOpen ? (
              <X className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            ) : (
              <Menu className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-espresso/12 bg-ivory px-4 py-3 space-y-1">
          <a
            href="#showcase-3d"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2.5 text-sm font-medium text-espresso border-b border-espresso/10"
          >
            3D highlights
          </a>
          <a
            href="#live-catalog"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2.5 text-sm font-medium text-espresso border-b border-espresso/10"
          >
            Browse live stock by size
          </a>
          <a
            href="#visit-store"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2.5 text-sm font-medium text-espresso border-b border-espresso/10"
          >
            Visit Mahavir Chowk store
          </a>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2 py-2.5 text-sm font-medium text-cocoa border-b border-espresso/10"
          >
            <MapPin className="w-4 h-4 text-terracotta" strokeWidth={1.5} />
            <span>Open in Google Maps</span>
          </a>
          <Link
            href="/admin"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2 py-2.5 text-sm font-medium text-cocoa"
          >
            <ShieldCheck className="w-4 h-4 text-espresso" strokeWidth={1.5} />
            <span>Owner inventory admin</span>
          </Link>
        </div>
      )}
    </header>
  );
}
