import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { Clock, ExternalLink, MapPin, MessageCircle, Phone } from "lucide-react";
import { LotBasketFigure, QualityLoupeFigure } from "@/components/HairlineFigures";
import { buildGeneralWhatsAppUrl, SHOP_INFO } from "@/lib/store-config";
import { sanitizeExternalHttpUrl } from "@/lib/url-safety";
import type { StoreSettings } from "@/lib/types";

interface VisitStoreSectionProps {
  settings: StoreSettings;
}

export function VisitStoreSection({ settings }: VisitStoreSectionProps) {
  const mapsUrl = sanitizeExternalHttpUrl(
    settings.google_maps_url,
    SHOP_INFO.defaultGoogleMapsUrl
  );
  const whatsappUrl = buildGeneralWhatsAppUrl(settings.whatsapp_number);

  const steps = [
    {
      num: "01",
      title: "Pick your size online",
      body: "Filter our live Gurugram racks by your exact size and budget. Only pieces physically in stock today appear in the available list.",
    },
    {
      num: "02",
      title: "Reserve on WhatsApp",
      body: "Send a pre-filled WhatsApp message with the SKU and size. We confirm at the counter and keep your piece aside.",
    },
    {
      num: "03",
      title: "Try at Main Mahavir Chowk or get local delivery",
      body: "Walk in to check fabric and fit before paying, or request same-day Gurugram delivery via UPI.",
    },
  ];

  return (
    <section
      id="visit-store"
      className="bg-sand/85 border-t border-espresso/12 py-16 sm:py-20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        {/* Ruled Pattern-Book Workflow + Enlarged Interactive Hairline Basket */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-7">
            <h2 className="font-serif text-3xl sm:text-[42px] font-medium text-espresso leading-tight">
              How shopping works at JM Fashion
            </h2>

            <div className="mt-6 border-t-2 border-espresso divide-y divide-espresso/14">
              {steps.map((item) => (
                <div
                  key={item.num}
                  className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline"
                >
                  <div className="sm:col-span-4 flex items-baseline gap-3">
                    <span className="font-mono text-xs text-terracotta tabular-nums">
                      {item.num}
                    </span>
                    <h3 className="font-serif text-lg font-semibold text-espresso">
                      {item.title}
                    </h3>
                  </div>
                  <p className="sm:col-span-8 text-sm text-cocoa leading-relaxed">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col items-center">
            <LotBasketFigure
              plateToken="var(--bg-sand)"
              className="w-full max-w-[390px]"
            />
          </div>
        </div>

        <Divider />

        {/* Single Focal Gurugram Store Card with Enlarged Hairline Loupe */}
        <div className="rounded-3xl bg-card border border-espresso/16 p-6 sm:p-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div>
                <h2 className="font-serif text-3xl sm:text-[40px] font-medium text-espresso leading-tight">
                  Visit our Gurugram store
                </h2>
                <p className="mt-2 text-base text-cocoa">
                  Fresh wholesale-lot shirts, kurtis, denim, and daily wear at affordable everyday rates.
                </p>
              </div>

              <div className="space-y-3 text-sm text-espresso">
                <div className="flex items-start gap-3">
                  <MapPin
                    className="w-4 h-4 text-terracotta shrink-0 mt-1"
                    strokeWidth={1.5}
                  />
                  <div>
                    <p className="font-medium">{SHOP_INFO.addressLine1}</p>
                    <p className="text-cocoa">{SHOP_INFO.addressLine2}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Phone
                    className="w-4 h-4 text-terracotta shrink-0"
                    strokeWidth={1.5}
                  />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium tabular-nums">
                    <a
                      href={`tel:${SHOP_INFO.primaryPhone}`}
                      className="hover:underline"
                    >
                      {SHOP_INFO.primaryPhone}
                    </a>
                    <span className="text-taupe">/</span>
                    <a
                      href={`tel:${SHOP_INFO.secondaryPhone}`}
                      className="hover:underline"
                    >
                      {SHOP_INFO.secondaryPhone}
                    </a>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Clock
                    className="w-4 h-4 text-terracotta shrink-0"
                    strokeWidth={1.5}
                  />
                  <span className="text-cocoa">{SHOP_INFO.hours}</span>
                </div>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3">
                <Button
                  label="Open in Google Maps"
                  variant="primary"
                  size="lg"
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  icon={<MapPin className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
                  endContent={
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                  }
                />

                <Button
                  label="Ask stock on WhatsApp"
                  variant="secondary"
                  size="lg"
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  icon={<MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />}
                />
              </div>
            </div>

            <div className="lg:col-span-5 lg:border-l lg:border-espresso/12 lg:pl-8 flex flex-col items-center text-center space-y-3">
              <QualityLoupeFigure
                plateToken="var(--bg-card)"
                className="w-full max-w-[310px]"
              />
              <div className="space-y-1">
                <p className="font-serif text-2xl font-semibold text-espresso">
                  JM Fashion Clothing
                </p>
                <p className="text-xs text-cocoa">
                  Men&apos;s and Women&apos;s Wear, Gopal Nagar Gate{"\u00A0"}No.{"\u00A0"}3
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
