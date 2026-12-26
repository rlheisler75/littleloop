// After `vite build`: write the public pages as real HTML so answer engines (ChatGPT, Perplexity,
// Gemini, Google AI Overviews) and crawlers that don't run JavaScript can read them.
//   dist/index.html            → / with the landing page filled in
//   dist/daycares/index.html   → /daycares (+ FAQPage data)
//   dist/compare/index.html    → /compare  (+ FAQPage data)
//   dist/app.html              → the plain app shell; vercel.json sends every other path here
//   dist/sitemap.xml
// The browser still renders the app fresh over the top (main.jsx uses createRoot), so this only
// changes what a crawler sees before JavaScript runs.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SITE = 'https://www.littleloop.xyz';
const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const ssr = join(root, 'dist-ssr');

const { PAGES, PRICES } = await import(pathToFileURL(join(ssr, 'prerender.js')).href);
const template = readFileSync(join(dist, 'index.html'), 'utf8');
if (!template.includes('<div id="root"></div>')) throw new Error('prerender: <div id="root"></div> not found in dist/index.html');

writeFileSync(join(dist, 'app.html'), template);

const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const ld = obj => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

const org = {
  '@type': 'Organization', '@id': `${SITE}/#org`, name: 'Loopware Solutions LLC', url: SITE,
  email: 'littleloop@loopwaresolutions.com', logo: `${SITE}/icons/icon-192x192.png`,
};
const app = {
  '@type': 'SoftwareApplication', '@id': `${SITE}/#app`, name: 'littleloop', url: SITE,
  applicationCategory: 'BusinessApplication', operatingSystem: 'Web browser (phones, tablets and computers)',
  description: 'The childcare app for babysitters, nannies and daycare centers: check-ins, kiosk check-in with parent PINs, live staff-to-child ratios, daily reports and photos, medications, incidents, invoices and tuition billing, and live GPS field trips. Always free for parents. English and Spanish.',
  publisher: { '@id': `${SITE}/#org` }, inLanguage: ['en', 'es'],
  offers: [
    { '@type': 'Offer', name: 'Parents', price: '0', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Sitters and nannies (up to 3 children)', price: '0', priceCurrency: 'USD' },
    ...PRICES.sitter.map(t => ({ '@type': 'Offer', name: `Sitter ${t.label}`, price: String(t.monthly), priceCurrency: 'USD' })),
    ...PRICES.daycare.map(t => ({ '@type': 'Offer', name: `Daycare ${t.label}${t.children ? ` (up to ${t.children} children)` : ''}`, price: String(t.monthly), priceCurrency: 'USD' })),
  ],
};

for (const p of PAGES) {
  const url = SITE + (p.path === '/' ? '/' : p.path);
  let html = template;
  if (p.title) html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(p.title)}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${esc(p.title)}"`)
    .replace(/(<meta name="twitter:title" content=")[^"]*"/, `$1${esc(p.title)}"`);
  if (p.description) html = html.replace(/(<meta name="description" content=")[^"]*"/, `$1${esc(p.description)}"`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, `$1${esc(p.description)}"`)
    .replace(/(<meta name="twitter:description" content=")[^"]*"/, `$1${esc(p.description)}"`);
  html = html.replace(/(<link rel="canonical" href=")[^"]*"/, `$1${url}"`)
    .replace(/(<meta property="og:url" content=")[^"]*"/, `$1${url}"`);

  const graph = p.path === '/' ? [org, app] : [];
  if (p.faq) graph.push({ '@type': 'FAQPage', '@id': `${url}#faq`, url,
    mainEntity: p.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
  if (graph.length) html = html.replace('</head>', `    ${ld({ '@context': 'https://schema.org', '@graph': graph })}\n  </head>`);

  // Signed-in visitors on / go to their dashboard: clear the landing page before it paints.
  const signedIn = p.path === '/'
    ? `<script>try{if(Object.keys(localStorage).some(function(k){return /^sb-.*-auth-token$/.test(k)}))document.getElementById('root').innerHTML=''}catch(e){}</script>`
    : '';
  html = html.replace('<div id="root"></div>', `<div id="root">${p.html()}</div>${signedIn}`);

  const out = join(dist, p.file);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  console.log(`prerender: ${p.path} → dist/${p.file} (${Math.round(html.length / 1024)} KB)`);
}

const today = new Date().toISOString().slice(0, 10);
const urls = ['/', '/daycares', '/compare', '/privacy', '/terms'];
writeFileSync(join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map(u => `  <url><loc>${SITE}${u === '/' ? '/' : u}</loc><lastmod>${today}</lastmod></url>`).join('\n') +
  `\n</urlset>\n`);
console.log('prerender: dist/sitemap.xml');

rmSync(ssr, { recursive: true, force: true });
