# Publishing SchoolRadius

The site is plain static files (`dist/`), so any static host works. These steps use Cloudflare (free): unlimited bandwidth, global CDN, free HTTPS. The site has about 10,100 files; the free plan allows 20,000 per deploy.

## Deploy automatically from GitHub (recommended)

Cloudflare rebuilds and publishes the site every time you push.

1. Make sure `data/sources/Tbl20240101.xlsx` and `Tbl20240102.xlsx` are committed. The build imports them, because `data/schools.db` is not in git.
2. In Cloudflare: **Workers & Pages → Create → Import a repository**, and pick the GitHub repository.
3. Build settings:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy` (it reads `wrangler.jsonc`, which uploads `dist/`)
   - The Worker's name must match `"name"` in `wrangler.jsonc` (`schoolradius`). If yours is different, change one of them.
4. Under **Settings → Build → Variables and secrets**, add the settings from the table below (at least `SITE_URL`). Values from `.env` don't reach Cloudflare: `.env` is not in git.
5. **Custom domain.** Workers & Pages → schoolradius → Settings → Domains & Routes → add your domain.

## Or upload from your computer

1. Set `SITE_URL` (and the other settings) in `.env`.
2. `npm run build`, then `npx wrangler login` (first time) and `npx wrangler deploy`.

## After the first deploy

1. **Domain.** Buy one, e.g. at Cloudflare Registrar (sold at cost) or LK Domain Registry for a `.lk` name.
2. **Google Search Console.** Add the domain, then submit `https://<your domain>/sitemap.xml`.
3. **AdSense:**
   - Sign up at adsense.google.com and add your site.
   - The site's publisher ID (`ca-pub-9903814950499875`) is built in (`src/shared/brand.ts`), so every page has the AdSense code, the verification tag and `ads.txt`. Request review once the site is live.
   - After approval, create two display ad units and set `VITE_ADSENSE_SLOT_LIST` and `VITE_ADSENSE_SLOT_PAGE`.
   - In AdSense → Privacy & messaging, create the European consent message (Google's own, free). The site needs no extra code for it.
   - Keep **Auto ads off**, or exclude the home page: automatic placements could cover the map's controls.
4. **Address search.** Before traffic grows, get a free LocationIQ token and set `VITE_GEOCODER_URL` and `VITE_GEOCODER_KEY`.

## Settings

On your computer, settings live in `.env` (copy `.env.example`). On Cloudflare, add them as build variables. Rebuild after changing them.

| Variable | Purpose |
|---|---|
| `SITE_URL` | Your address, e.g. `https://schoolradius.lk` (canonical links, sitemap, share previews) |
| `CONTACT_EMAIL` | Shown on the Contact and Privacy pages (default: the email in `src/shared/brand.ts`) |
| `VITE_ADSENSE_CLIENT` | Overrides the built-in AdSense publisher ID; `off` removes all ad code |
| `VITE_ADSENSE_SLOT_LIST` / `VITE_ADSENSE_SLOT_PAGE` | Ad unit IDs: one in the results list, one on school and district pages |
| `VITE_GEOCODER_URL` / `VITE_GEOCODER_KEY` | Address search provider (default: public Nominatim; for a busy site: LocationIQ) |
| `VITE_MAP_STYLE` / `VITE_MAP_STYLE_DARK` | Map style URLs for light and dark mode (default: OpenFreeMap positron / dark) or `osm-raster` |
| `DB_PATH` | SQLite file for the import tools (default `data/schools.db`) |

The name, tagline and description are in `src/shared/brand.ts`; the icons are in `public/icons/` and `public/og-image.png`.
