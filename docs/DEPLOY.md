# Publishing SchoolRadius

The site is plain static files, so any static host works. These steps use Cloudflare Pages (free).

Free hosting on **Cloudflare Pages**: unlimited bandwidth, global CDN, free HTTPS. The site has about 10,100 files; the free plan allows 20,000.

1. **Domain.** Buy one, e.g. at Cloudflare Registrar (sold at cost) or LK Domain Registry for a `.lk` name.
2. **Settings.** In `.env`, set `SITE_URL` to your domain and `CONTACT_EMAIL`.
3. **Build:** `npm run build`.
4. **Upload.** First time: create a free Cloudflare account, then run:
   ```bash
   npx wrangler login
   npx wrangler pages deploy dist --project-name schoolradius
   ```
   Every later update: `npm run build && npx wrangler pages deploy dist --project-name schoolradius`.
5. **Custom domain.** In Cloudflare: Workers & Pages → schoolradius → Custom domains → add your domain.
6. **Google Search Console.** Add the domain, then submit `https://<your domain>/sitemap.xml`.
7. **AdSense:**
   - Sign up at adsense.google.com and add your site.
   - Put your `ca-pub-…` ID in `VITE_ADSENSE_CLIENT`, rebuild and redeploy. This adds the verification tag and `ads.txt`. Then request review.
   - After approval, create two display ad units and set `VITE_ADSENSE_SLOT_LIST` and `VITE_ADSENSE_SLOT_PAGE`.
   - In AdSense → Privacy & messaging, create the European consent message (Google's own, free). The site needs no extra code for it.
   - Keep **Auto ads off**, or exclude the home page: automatic placements could cover the map's controls.
8. **Address search.** Before traffic grows, get a free LocationIQ token and set `VITE_GEOCODER_URL` and `VITE_GEOCODER_KEY`.

## Settings

All settings live in `.env` (copy `.env.example`); rebuild after changing them.

| Variable | Purpose |
|---|---|
| `SITE_URL` | Your address, e.g. `https://schoolradius.lk` (canonical links, sitemap, share previews) |
| `CONTACT_EMAIL` | Shown on the Contact and Privacy pages |
| `VITE_ADSENSE_CLIENT` | AdSense publisher ID (`ca-pub-…`). Adds the ad code, the verification tag and `ads.txt` |
| `VITE_ADSENSE_SLOT_LIST` / `VITE_ADSENSE_SLOT_PAGE` | Ad unit IDs: one in the results list, one on school and district pages |
| `VITE_GEOCODER_URL` / `VITE_GEOCODER_KEY` | Address search provider (default: public Nominatim; for a busy site: LocationIQ) |
| `VITE_MAP_STYLE` / `VITE_MAP_STYLE_DARK` | Map style URLs for light and dark mode (default: OpenFreeMap positron / dark) or `osm-raster` |
| `DB_PATH` | SQLite file for the import tools (default `data/schools.db`) |

The name, tagline and description are in `src/shared/brand.ts`; the icons are in `public/icons/` and `public/og-image.png`.
