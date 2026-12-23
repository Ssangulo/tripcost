// Writes the three language pages and the files search engines read (Tursum T9, D-138): index.html
// (Bokmål, at the root), en/index.html, es/index.html, sitemap.xml and robots.txt, from one template
// (scripts/page.template.html) and the strings in src/i18n. Each page carries its own title,
// description, heading, intro and no-script text in the HTML, a self-canonical to the clean
// https://tursum.no/ address, reciprocal hreflang links with x-default, and Open Graph tags.
// T10 (D-140) adds the guide pages: three Norwegian guides with English versions, at guide/<slug>/ and
// en/guide/<slug>/, from scripts/guide.template.html and scripts/guides/ (their figures are computed from
// the recorded routes and the model each run), in the sitemap with their own hreflang pairs, and linked
// from a footer on the calculator pages while SHOW_GUIDES is on (off since D-169).
// tests/pages.test.js and tests/guides.test.js check that the files on disk are what this writes.
// Run: node scripts/pages.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { guideFigures } from './guides/figures.mjs';
import { logoSvg } from '../src/ui/logo.js';
import { GUIDES, GUIDE_LANGS, UPDATED, guidePath, longDate, useLang } from './guides/content.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

/** The public home (D-138). Canonical, hreflang, Open Graph and the sitemap name it. */
export const SITE = 'https://tursum.no/';
/** Bokmål first, at the root; English and Spanish in their folders. Same order as src/ui/paths.js. */
export const LANGS = ['nb', 'en', 'es'];
export const X_DEFAULT = 'en';
const DIR = { nb: '', en: 'en/', es: 'es/' };
const OG_LOCALE = { nb: 'nb_NO', en: 'en_GB', es: 'es_ES' };
/** The link-preview image per language, rendered from scripts/og.html (see its header). */
export const OG_IMAGE = { nb: 'og.png', en: 'og-en.png', es: 'og-es.png' };
/** What that image says, in its language. */
const ogImageAlt = (s) => `${s['app.name']}: ${s['app.title']} ${s['app.lede']}`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const pageUrl = (lang) => `${SITE}${DIR[lang]}`;
/** The file each page is written to. */
export const pageFile = (lang) => `${DIR[lang]}index.html`;

// An old link with ?lang=en or ?lang=es (from before T9, when every language lived at the root)
// opens that language's page with its query kept: the trip stays the same. Only the root page has it.
const REDIRECT = `  <script>
    // An old link with ?lang=en or ?lang=es (before Tursum T9) opens that language's page, its query kept.
    (function () { var l = new URLSearchParams(location.search).get('lang'); if (l === 'en' || l === 'es') location.replace(new URL(l + '/' + location.search + location.hash, location.href)); })();
  </script>
`;

// The site's name for search results: Google reads WebSite structured data on the domain's home page only
// (https://developers.google.com/search/docs/appearance/site-names), so only the root page has it.
const SITE_JSONLD = `  <script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'WebSite', name: 'Tursum', alternateName: 'tursum.no', url: SITE,
})}</script>
`;

// The guides' figures, computed once when this module loads (planTrip is async; rendering stays sync).
const FIGURES = await guideFigures();
/** The language a calculator page's guide links are in: its own, else English (Spanish has no guides). */
const guideLangFor = (lang) => (GUIDE_LANGS.includes(lang) ? lang : 'en');
/** Every guide's words in a language, rendered once. */
const guideText = new Map();
export function guideOf(g, lang) {
  const key = `${g.id}:${lang}`;
  if (!guideText.has(key)) {
    useLang(lang);
    guideText.set(key, g.render(lang, FIGURES));
  }
  return guideText.get(key);
}
export const guideUrl = (g, lang) => `${SITE}${guidePath(g, lang)}`;
/** A guide's file, e.g. 'guide/stavanger-bergen/index.html'. */
export const guideFile = (g, lang) => `${guidePath(g, lang)}index.html`;

/** Whether the calculator pages link to the guides. Off while Daniel rewrites them (D-169); the pages stay at their addresses. */
export const SHOW_GUIDES = false;

/** The calculator page's footer: its guides (English ones on the Spanish page, marked as such). */
function guidesFooter(lang, s) {
  const gl = guideLangFor(lang);
  const other = gl !== lang ? ` hreflang="${gl}" lang="${gl}"` : '';
  const items = GUIDES.map((g) => `        <li><a href="${lang === 'nb' ? '' : '../'}${guidePath(g, gl)}"${other}>${esc(guideOf(g, gl).h1)}</a></li>`).join('\n');
  return `  <footer class="site-foot">
    <nav aria-labelledby="foot-guides">
      <h2 id="foot-guides">${esc(s['footer.guides'])}</h2>
      <ul>
${items}
      </ul>
    </nav>
  </footer>
`;
}

export function renderPage(lang, template = read('scripts/page.template.html')) {
  const s = JSON.parse(read(`src/i18n/${lang}.json`));
  const alternates = [...LANGS.map((l) => [l, pageUrl(l)]), ['x-default', pageUrl(X_DEFAULT)]]
    .map(([l, u]) => `  <link rel="alternate" hreflang="${l}" href="${u}">`).join('\n');
  const ogAlternates = LANGS.filter((l) => l !== lang)
    .map((l) => `  <meta property="og:locale:alternate" content="${OG_LOCALE[l]}">`).join('\n');
  const values = {
    generated: 'Generated by node scripts/pages.mjs from scripts/page.template.html and src/i18n; do not edit.',
    lang,
    redirect: lang === 'nb' ? REDIRECT : '',
    jsonld: lang === 'nb' ? SITE_JSONLD : '',
    root: lang === 'nb' ? '' : '../',
    logo: logoSvg(),
    title: esc(s['page.title']),
    description: esc(s['page.description']),
    canonical: pageUrl(lang),
    alternates,
    brand: esc(s['app.name']),
    brandTitle: esc(s['app.repo']),
    ogLocale: OG_LOCALE[lang],
    ogAlternates,
    ogImage: `${SITE}${OG_IMAGE[lang]}`,
    ogImageAlt: esc(ogImageAlt(s)),
    h1: esc(s['app.title']),
    lede: esc(s['app.lede']),
    noscript: esc(s['page.noscript']),
    settings: esc(s['settings.label']), // the menu button's name before the app fills it in
    startOver: esc(s['startOver.label']),
    footer: SHOW_GUIDES ? guidesFooter(lang, s) : '',
  };
  return template.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in values)) throw new Error(`page template: unknown placeholder ${m}`);
    return values[k];
  });
}

/** A guide's language versions with x-default (English), as [hreflang, url] pairs. */
const guideAlternates = (g) => [...GUIDE_LANGS.map((l) => [l, guideUrl(g, l)]), ['x-default', guideUrl(g, 'en')]];

const GUIDE_WORDS = {
  nb: { kicker: 'Guide', more: 'Mer fra Tursum', calc: 'Kalkulatoren: hva koster bilturen?', other: 'English', dated: (dep, up) => `Tallene gjelder en avreise ${dep}. Siden er sist oppdatert ${up}.` },
  en: { kicker: 'Guide', more: 'More from Tursum', calc: 'The calculator: what does the trip cost?', other: 'Norsk', dated: (dep, up) => `The figures are for a departure on ${dep}. Page last updated ${up}.` },
};
/** "8. desember 2026 kl. 11.00" / "8 December 2026 at 11:00". */
const depText = (lang) => (lang === 'nb'
  ? `${longDate('nb', FIGURES.dep.slice(0, 10))} kl. ${FIGURES.dep.slice(11, 16).replace(':', '.')}`
  : `${longDate('en', FIGURES.dep.slice(0, 10))} at ${FIGURES.dep.slice(11, 16)}`);

/** One guide page. Paths are relative, so the page works at tursum.no and under the old /tripcost/ path. */
export function renderGuide(g, lang, template = read('scripts/guide.template.html')) {
  const w = GUIDE_WORDS[lang];
  const text = guideOf(g, lang);
  const toRoot = lang === 'nb' ? '../../' : '../../../'; // a guide's folder → the site root
  const other = lang === 'nb' ? 'en' : 'nb';
  const more = [
    `        <li><a href="../../">${esc(w.calc)}</a></li>`,
    ...GUIDES.map((x) => (x === g
      ? `        <li><a href="./" aria-current="page">${esc(guideOf(x, lang).h1)}</a></li>`
      : `        <li><a href="../${x.slug[lang]}/">${esc(guideOf(x, lang).h1)}</a></li>`)),
  ].join('\n');
  const jsonld = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Article',
    headline: text.h1, description: text.description, inLanguage: lang,
    dateModified: UPDATED, mainEntityOfPage: guideUrl(g, lang),
    publisher: { '@type': 'Organization', name: 'Tursum', url: SITE },
  }).replace(/</g, '\\u003c');
  const values = {
    generated: 'Generated by node scripts/pages.mjs from scripts/guide.template.html and scripts/guides/; do not edit.',
    lang,
    root: toRoot,
    logo: logoSvg(),
    title: esc(text.title),
    description: esc(text.description),
    canonical: guideUrl(g, lang),
    alternates: guideAlternates(g).map(([l, u]) => `  <link rel="alternate" hreflang="${l}" href="${u}">`).join('\n'),
    ogLocale: OG_LOCALE[lang],
    ogImage: `${SITE}${OG_IMAGE[lang]}`,
    ogImageAlt: esc(ogImageAlt(JSON.parse(read(`src/i18n/${lang}.json`)))),
    jsonld,
    home: '../../',
    otherHref: `${toRoot}${guidePath(g, other)}`,
    otherLang: other,
    otherLabel: w.other,
    kicker: w.kicker,
    h1: esc(text.h1),
    lede: esc(text.lede),
    dated: esc(w.dated(depText(lang), longDate(lang, UPDATED))),
    body: text.body.split('\n').map((l) => (l ? `      ${l}` : l)).join('\n'),
    moreLabel: w.more,
    more,
  };
  return template.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in values)) throw new Error(`guide template: unknown placeholder ${m}`);
    return values[k];
  });
}

/** The sitemap: the three pages and the guides, each with its language versions (Google's hreflang-in-sitemap form). */
export function renderSitemap() {
  const linkTags = (pairs) => pairs.map(([l, u]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${u}"/>`).join('\n');
  const links = linkTags([...LANGS.map((l) => [l, pageUrl(l)]), ['x-default', pageUrl(X_DEFAULT)]]);
  const urls = [
    ...LANGS.map((l) => `  <url>\n    <loc>${pageUrl(l)}</loc>\n${links}\n  </url>`),
    ...GUIDES.flatMap((g) => GUIDE_LANGS.map((l) => `  <url>\n    <loc>${guideUrl(g, l)}</loc>\n    <lastmod>${UPDATED}</lastmod>\n${linkTags(guideAlternates(g))}\n  </url>`)),
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
}

// The page needs src/, data/ and vendor/ to render, so they stay open to crawlers; tests, scripts and
// the proxy's source are not pages.
export const renderRobots = () => `User-agent: *
Disallow: /tests/
Disallow: /scripts/
Disallow: /proxy/

Sitemap: ${SITE}sitemap.xml
`;

/** Every generated file: path from the repo root -> content. */
export function renderAll() {
  const template = read('scripts/page.template.html');
  const guideTemplate = read('scripts/guide.template.html');
  return {
    ...Object.fromEntries(LANGS.map((l) => [pageFile(l), renderPage(l, template)])),
    ...Object.fromEntries(GUIDES.flatMap((g) => GUIDE_LANGS.map((l) => [guideFile(g, l), renderGuide(g, l, guideTemplate)]))),
    'sitemap.xml': renderSitemap(),
    'robots.txt': renderRobots(),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [path, text] of Object.entries(renderAll())) {
    const url = new URL(path, root);
    mkdirSync(new URL('./', url), { recursive: true });
    writeFileSync(url, text);
  }
  console.log(`wrote ${Object.keys(renderAll()).join(', ')}`);
}
