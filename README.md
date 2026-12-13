# Jyotish Studio — Prescription Pad (Demo / White-label)

A showcase version of the Vedic astrology prescription-pad system. Neutral branding, sample clients and a pre-filled login, so you can show it to prospective clients without any setup.

## Run the demo
1. Node.js 20+, then `npm install`
2. `npm run dev` and open http://localhost:3000/rx-login
3. Login is pre-filled: **demo / demo123**

No database or `.env` file is needed. Demo mode is ON by default: data lives in memory with 5 sample clients (real computed kundalis). Anything you save works during the session and resets when the server restarts.

## Deploy the demo on Vercel
Import the folder and deploy. That is all. Optionally set `ADMIN_USERNAME` / `ADMIN_PASSWORD` to change the demo login.

## Turn it into a real client's version
1. Set `DEMO_MODE=false`, plus `MONGODB_URI`, `MONGODB_DB`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SECRET` (see `.env.example`, `MONGODB_SETUP.md`). Use a separate database per client.
2. Brand it:
   - Name: search/replace `Jyotish Studio` across `app/` and `lib/`
   - Letterhead (A4, 1055x1491 px): replace `public/prescription/letterhead.jpg`
   - Astrologer photo: replace `public/prescription/astrologer.jpg`
   - "About the Astrologer" page text: `ABOUT_PAGE` in `lib/prescriptionPad/config.ts`
   - Letterhead/footer labels (phone, address, timings): Admin → Pad labels
   - Default city for new kundalis: search `"Delhi"` in `app/components/prescription`

## Pages
- `/rx-login` — login
- `/prescription-pad/dashboard` — dashboard
- `/prescription-pad` — prescription workspace (Basic Kundali, Kundali Milan, Birth Child Kundali, PDF / WhatsApp share)
- `/prescription-pad/clients` — clients and profiles
- `/prescription-pad/kundalis` — saved kundalis
- `/prescription-pad/admin` — remedies, gemstones, labels, pad settings

## Calculation engine
Lahiri ayanamsa, 16 vargas, Parashari aspects, Vimshottari dasha, KP, Lal Kitab. `npm test` (44 tests), `npm run typecheck`.
