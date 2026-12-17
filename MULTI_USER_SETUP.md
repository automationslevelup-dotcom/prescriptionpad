# Multi-astrologer setup (subdomain per astrologer)

Each astrologer gets `name.yoursite.com`. Their prescriptions, clients, remedies,
branding and settings live in their own database (`<MONGODB_DB>__<name>`).

## 1. Environment variables (Vercel → Settings → Environment Variables)
| Name | Example | Meaning |
|---|---|---|
| `DEMO_MODE` | `false` | MUST be false (otherwise demo/demo123 login + memory data) |
| `MONGODB_URI`, `MONGODB_DB` | | your Atlas connection, base DB name |
| `ROOT_DOMAIN` | `yoursite.com` | the domain you sell on (no https://). Local dev: `localhost:3000` |
| `ADMIN_SECRET` | long random string | signs login cookies |
| `OWNER_USERNAME`, `OWNER_PASSWORD` | | your login for `/owner` |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | optional | only for the old single-astrologer login on the root domain |

## 2. Domain (one time)
1. Vercel → Project → Domains → add `yoursite.com` **and** `*.yoursite.com`.
2. Wildcard domains need Vercel nameservers for the domain (Vercel shows them). Point your registrar to them.
3. Atlas: Network Access must allow Vercel (0.0.0.0/0 is the usual setting).
4. MongoDB: each astrologer is a separate database. Atlas free (M0) allows about 100 databases, so use a paid cluster once you pass ~80 astrologers.

## 3. Daily flow
1. Open `yoursite.com/owner` → add astrologer (name, phone, plan, amount).
2. They pay by UPI → press **Payment / manage → Payment add karein** (poori amount).
3. **WhatsApp: join link bhejo** button appears → send it.
4. Astrologer opens the link, picks `name`, username, password → lands on their own
   `name.yoursite.com` → Branding page (letterhead, photo, details).
5. Dashboard shows collected / pending ₹, onboarded count, expiring in 7 days.
   Renewal: **Payment / manage → Renew karein** (+30 days or +1 year).
   **Suspend** blocks login instantly (data is kept).

## 3b. Feature lock / unlock (per astrologer)
Owner dashboard → astrologer → **Payment / manage** → *Features lock / unlock*. Tick/untick and press **Features save karein**
(or use presets Basic / Standard / Pro). The change is instant, no redeploy.
Locked items show a 🔒 in the sidebar and open a "locked" page; the server also blocks the pages and APIs.
Lockable: Kundali Milan, Child Birth Kundali, Astro Tools, Advanced Astro, Clients, Calendar, Booking Page, Earnings.
Always on: prescription pad, saved kundalis, client records, remedies/settings, branding.
New astrologers start with the preset chosen in the *Add* form (default Pro = everything).

## 3c. Delete an astrologer
Owner dashboard → astrologer → **Payment / manage** → red **Account + data delete karein**.
You must type the astrologer's full name. This permanently drops their database / data folder
(prescriptions, clients, letterhead) and frees the link name. Use **Suspend** if you only want to switch them off.

## 3d. Letterhead
After the astrologer saves a letterhead (made on the page or uploaded) they are sent straight to the prescription pad.
PDF headings / banners follow the accent colour (chosen with a generated letterhead, or set under Branding → Naam & About page).

## 4. Local testing
`ROOT_DOMAIN=localhost:3000 DEMO_MODE=false ADMIN_SECRET=x OWNER_USERNAME=owner OWNER_PASSWORD=ownerpass123 npm run dev`
Owner: http://localhost:3000/owner · astrologer sites: http://name.localhost:3000 (Chrome/Edge resolve `*.localhost`).
Without MONGODB_URI data is kept in `data/<name>/` JSON files.

## Known limits
- Online booking payments (Razorpay/Cashfree keys) are global env vars, not per astrologer yet.
- Login throttling is per server instance (best effort).
- Expiry date is shown but not auto-enforced; use Suspend.

## Letterhead frame & single-page PDF
Upload karte hi letterhead ka khaali area auto-detect hota hai (hara box, sliders se adjust). Custom letterhead wale astrologer ka Save PDF ek page ka compact prescription hota hai (Kundali | details | dasha, neeche upay) jo us frame me fit hota hai.
