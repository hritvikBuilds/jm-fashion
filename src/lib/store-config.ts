export const SHOP_INFO = {
  name: "JM Fashion",
  subtitle: "CLOTHING",
  tagline: "Men's & Women's Wear",
  primaryPhone: "9810193082",
  secondaryPhone: "9212444046",
  whatsappDigits: "919810193082",
  addressLine1: "Main Mahavir Chowk, Bus Stand Road,",
  addressLine2: "Gopal Nagar Gate\u00A0No.\u00A03, Gurugram, Haryana\u00A0–\u00A0122001",
  shortAddress: "Mahavir Chowk, Gopal Nagar Gate\u00A0No.\u00A03, Gurugram",
  hours: "Open Daily · 10:30 AM – 9:30 PM",
  defaultGoogleMapsUrl:
    "https://maps.app.goo.gl/2BpTY6DcAgKTS9eL9?g_st=aw",
} as const;

function resolveSafeWhatsappDigits(whatsappNumber?: string): string {
  const rawDigits = (whatsappNumber || SHOP_INFO.primaryPhone).replace(
    /\D/g,
    ""
  );
  if (rawDigits.length === 10) return `91${rawDigits}`;
  if (rawDigits.length >= 11 && rawDigits.length <= 15) return rawDigits;
  return SHOP_INFO.whatsappDigits;
}

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function buildWhatsAppReserveUrl(params: {
  whatsappNumber?: string;
  productName: string;
  sku: string;
  price: number;
  selectedSize?: string | null;
}): string {
  const phone = resolveSafeWhatsappDigits(params.whatsappNumber);
  const sizePart = params.selectedSize
    ? `, Size: ${params.selectedSize}`
    : "";
  const message = `Namaste JM Fashion! Is "${params.productName}" (SKU: ${params.sku}${sizePart}, ${formatINR(params.price)}) available at your Mahavir Chowk, Gurugram store? Please hold it / share details.`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function buildGeneralWhatsAppUrl(whatsappNumber?: string): string {
  const phone = resolveSafeWhatsappDigits(whatsappNumber);
  const message =
    "Namaste JM Fashion! I'm browsing your online catalog and want to check today's available stock at your Gurugram store.";
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
