import "./globals.css";
import type { Metadata } from "next";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "JM Fashion Clothing — Men's & Women's Wear | Gurugram",
  description:
    "Affordable ready-made Men's & Women's Wear at Main Mahavir Chowk, Bus Stand Road, Gopal Nagar Gate No.3, Gurugram. Browse live in-stock sizes and reserve on WhatsApp.",
  keywords: [
    "JM Fashion Clothing",
    "cloth shop in Gurugram",
    "Mahavir Chowk clothes shop",
    "affordable ready made garments Gurugram",
    "Gopal Nagar Gurugram fashion",
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-astryx-theme="chocolate"
      className="h-full"
    >
      <body className="min-h-full flex flex-col bg-ivory text-espresso selection:bg-blush selection:text-espresso">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
