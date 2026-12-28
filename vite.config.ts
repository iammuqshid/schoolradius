import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { BRAND, adsenseClient } from './src/shared/brand.ts';

/** Adds the AdSense loader and account meta tag to index.html (publisher ID from brand.ts or VITE_ADSENSE_CLIENT). */
function adsense(client: string): Plugin {
  return {
    name: 'adsense',
    transformIndexHtml() {
      if (!client) return [];
      return [
        { tag: 'meta', attrs: { name: 'google-adsense-account', content: client }, injectTo: 'head' },
        {
          tag: 'script',
          attrs: { async: true, crossorigin: 'anonymous', src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}` },
          injectTo: 'head',
        },
      ];
    },
  };
}

/** Fills %BRAND_NAME%, %BRAND_TAGLINE%, %BRAND_DESCRIPTION% and %SITE_URL% in index.html. */
function brand(siteUrl: string): Plugin {
  const values: Record<string, string> = {
    BRAND_NAME: BRAND.name,
    BRAND_TAGLINE: BRAND.tagline,
    BRAND_DESCRIPTION: BRAND.description,
    SITE_URL: siteUrl.replace(/\/$/, ''),
    BRAND_OWNER: BRAND.owner,
  };
  return {
    name: 'brand',
    transformIndexHtml: (html) => html.replace(/%(BRAND_NAME|BRAND_TAGLINE|BRAND_DESCRIPTION|BRAND_OWNER|SITE_URL)%/g, (_, k: string) => values[k]),
  };
}

/**
 * In development (npm run dev), serve the school, district and info pages from the last
 * `npm run build`, so links like "School details" work while developing.
 */
function pagesInDev(): Plugin {
  const PAGE = /^\/(school|district|districts|about|privacy|terms|contact)(\/|$)/;
  return {
    name: 'pages-in-dev',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? '').split('?')[0]);
        if (url !== '/pages.css' && !PAGE.test(url)) return next();
        const rel = url === '/pages.css' ? url : url.endsWith('/') ? `${url}index.html` : `${url}/index.html`;
        const file = resolve(process.cwd(), 'dist', `.${rel}`);
        if (file.startsWith(resolve(process.cwd(), 'dist')) && existsSync(file)) {
          res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8');
          res.end(readFileSync(file));
          return;
        }
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(
          '<!doctype html><meta charset="utf-8"><title>Page not built yet</title><body style="font:16px/1.5 system-ui;max-width:560px;margin:60px auto;padding:0 20px">' +
            '<h1>School pages are made by the build</h1><p>Run <code>npm run build</code> once (and again after each import), then reload this page.</p><p><a href="/">Back to the map</a></p>',
        );
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    root: 'src/client',
    publicDir: '../../public',
    envDir: '../..',
    plugins: [react(), pagesInDev(), brand(env.SITE_URL || env.VITE_SITE_URL || 'http://localhost:5173'), adsense(adsenseClient(env.VITE_ADSENSE_CLIENT))],
    server: { port: 5173 },
    preview: { port: 4173 },
    build: {
      outDir: '../../dist',
      emptyOutDir: true,
      chunkSizeWarningLimit: 1200,
    },
  };
});
