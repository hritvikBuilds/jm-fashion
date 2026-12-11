# JM Fashion Clothing — Storefront, 3D Showcase & Live Inventory Portal

Website and mobile-first counter inventory manager for **JM Fashion Clothing** (*Main Mahavir Chowk, Bus Stand Road, Gopal Nagar Gate No.3, Gurugram, Haryana – 122001*).

## Key Features
- **Brand-Matched Editorial Storefront:** Built around the warm ivory (`#FAF5F0`) and deep espresso (`#3D2516`) palette from JM Fashion's visiting card.
- **Interactive 3D Coverflow Carousel:** Smooth hardware-accelerated 3D product stage highlighting featured lots with live `₹` rates and available sizes.
- **Size-First Wholesale-Lot Filtering:** Customers tap their exact size (`S`–`XXL`, `30`–`36`, `Free Size`) and budget (`Under ₹399`, `₹400 – ₹699`) to see only pieces physically sitting on the rack today.
- **1-Tap WhatsApp Reserve (`9810193082`):** Pre-fills item name, SKU, selected size, and `₹` price for fast Gurugram walk-in holds and in-store pickup.
- **Mobile-First Admin Portal (`/admin` & `/admin/add`):**
  - Snap camera photos or pick gallery images (auto-compressed to WebP in-browser to save Supabase storage).
  - Tap only the sizes present in a wholesale bundle (`Save & add next` keeps Category & Price for rapid lot uploads) and edit any existing product via `Edit`.
  - 1-tap `-1` / `+1` counter stock buttons per size, plus native-friendly Delete confirmation dialogs.
  - **JM Smart Listing Bot (`/api/admin/assistant`):** Real-time spelling and grammar monitor with an explicit **Auto-correct with permission** toggle + 1-tap Undo, deep AI proofreading, and garment description suggestions from uploaded photos or an admin prompt.
  - Private godown cost field stored in `product_costs` (protected by Supabase RLS so public visitors never see wholesale cost).
  - Live announcement banner, hero text, WhatsApp number, and Google Maps link editor.
- **Dedicated Android Admin APK (`android/` -> `jm-fashion-admin.apk`):** Native `WebView` wrapper (`in.jmfashion.admin`) with persistent login session, native camera capture + multi-photo gallery picker, external WhatsApp/Maps links, offline retry view, and configurable server URL.

---

## Running Locally Right Now (Preview Mode)
Even before connecting Supabase, the app runs out-of-the-box with a sample wholesale-lot catalog:

```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) for the storefront, and [http://localhost:3000/admin](http://localhost:3000/admin) for the Admin Portal preview.

---

## Connecting Your Free Supabase Project (₹0/month)

1. **Create a Free Supabase Project:** Go to [supabase.com](https://supabase.com) and create a new project (select Mumbai / South Asia region for fastest speed in Gurugram).
2. **Create the Shop Owner Login First:**
   - Go to **Authentication → Users → Add User → Create new user** and create the owner's email and password.
   - Disable public signups in **Authentication → Providers → Email** so anonymous visitors cannot register themselves.
3. **Run Database Migration & Security Hardening:**
   - Open **SQL Editor** in your Supabase Dashboard.
   - Paste and run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) (this automatically promotes your existing non-anonymous owner user into `public.admin_users` and configures strict RLS + 5 MB raster-only Storage limits).
   - If you already ran `001_initial_schema.sql` earlier, run [`supabase/migrations/002_security_hardening.sql`](supabase/migrations/002_security_hardening.sql) once in SQL Editor.
   - *(Optional)* Paste and run [`supabase/seed.sql`](supabase/seed.sql) if you want starter sample garments in your database.
4. **Add Environment Variables:**
   - Copy `.env.example` to `.env.local`:
     ```bash
     cp .env.example .env.local
     ```
   - Click **Connect** (top bar of your Supabase project) → **App Frameworks** → **Next.js** and copy the `.env.local` values shown there (both `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` are supported).
   - *(Optional extra lock)* Set `ADMIN_ALLOWED_EMAILS=owner@jmfashion.in` on your server/Vercel environment variables so only explicitly verified email addresses can enter `/admin`.
   - Restart `npm run dev`.

---

## Updating the Google Maps Link (Card QR)
Either:
- Log in to `/admin` → **Banner & Contact** tab → paste your exact Google Maps link and click **Update Live Store Settings**, **or**
- Update `defaultGoogleMapsUrl` in `src/lib/store-config.ts`.

---

## Preventing Supabase Free-Tier 7-Day Pause (₹0)
Supabase automatically pauses free projects if they receive zero database requests for 7 consecutive days. This repo includes a lightweight health endpoint at `/api/health`.
- After deploying to Vercel, add a free monitor (e.g., UptimeRobot or a scheduled GitHub Action) hitting `https://your-domain.vercel.app/api/health` once every 3 days.

---

## Optional AI Vision Key for Photo Description Bot
JM Smart Listing Bot runs offline spelling/grammar checks and prompt-based description drafts automatically at zero cost. To also inspect uploaded garment photos directly via AI Vision:
1. Create a free API key in Google AI Studio (`GOOGLE_GENERATIVE_AI_API_KEY`) or connect Vercel AI Gateway (`AI_GATEWAY_API_KEY`).
2. Add it to `.env.local` and your Vercel project environment variables.

---

## Building the Android Admin APK (`android/`)
Requires Java 17 and Android SDK (`platforms/android-33`, `build-tools/32.0.0`):
```bash
cd android
gradle assembleDebug
```
The signed APK is output to `android/app/build/outputs/apk/debug/app-debug.apk`.
