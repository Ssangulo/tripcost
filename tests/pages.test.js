// Tursum T9 (D-138, audit A17, A18): the three language pages, their search tags, the sitemap, the
// app's root-relative loading, old ?lang= links, and the counter that is prepared but off (D-141).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { renderAll, LANGS, SITE, pageUrl, pageFile, OG_IMAGE, guideUrl } from '../scripts/pages.mjs';
import { logoSvg } from '../src/ui/logo.js';
import { GUIDES, GUIDE_LANGS } from '../scripts/guides/content.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const strings = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(read(`src/i18n/${l}.json`))]));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

test('the pages, sitemap.xml and robots.txt are up to date (run: node scripts/pages.mjs)', () => {
  for (const [path, text] of Object.entries(renderAll())) assert.equal(read(path), text, path);
});

test('each page: its language, title, description, heading, intro and no-script text in the HTML (A17)', () => {
  for (const l of LANGS) {
    const html = read(pageFile(l));
    const s = strings[l];
    assert.match(html, new RegExp(`<html lang="${l}">`));
    assert.ok(html.includes(`<title>${esc(s['page.title'])}</title>`), `${l}: title`);
    assert.ok(html.includes(`<meta name="description" content="${esc(s['page.description'])}">`), `${l}: description`);
    assert.ok(html.includes(`<h1 data-i18n="app.title">${esc(s['app.title'])}</h1>`), `${l}: h1 in its language`);
    assert.ok(html.includes(`<p data-i18n="app.lede">${esc(s['app.lede'])}</p>`), `${l}: the intro is not empty`);
    assert.ok(html.includes(esc(s['page.noscript'])), `${l}: no-script text`);
    assert.match(s['page.title'], /Tursum/);
    assert.ok(s['page.title'].length <= 65, `${l}: the title fits a search result (${s['page.title'].length})`);
    assert.ok(s['page.description'].length <= 180, `${l}: description length`);
  }
  // The words people search for (A17): Norway, tolls and ferries in every title.
  assert.match(strings.nb['page.title'], /Norge/);
  assert.match(strings.nb['page.title'], /bom/);
  assert.match(strings.nb['page.title'], /ferje/);
  assert.match(strings.en['page.title'], /Norway.*tolls.*ferries/);
  assert.match(strings.es['page.title'], /Noruega.*peajes.*ferris/);
});

test('each page: a self-canonical, reciprocal hreflang with x-default, and its own Open Graph tags (A18)', () => {
  for (const l of LANGS) {
    const html = read(pageFile(l));
    const canon = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
    assert.deepEqual(canon, [pageUrl(l)], `${l}: one canonical, its own clean address`);
    const alt = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]));
    assert.deepEqual(alt, { nb: SITE, en: `${SITE}en/`, es: `${SITE}es/`, 'x-default': `${SITE}en/` }, `${l}: hreflang set`);
    assert.ok(html.includes(`<meta property="og:url" content="${pageUrl(l)}">`), `${l}: og:url`);
    assert.ok(html.includes(`<meta property="og:image" content="${SITE}${OG_IMAGE[l]}">`), `${l}: og:image`);
    assert.ok(html.includes(`<meta property="og:title" content="${esc(strings[l]['page.title'])}">`), `${l}: og:title`);
    assert.doesNotMatch(html, /ssangulo\.github\.io|Tripcost/, `${l}: no old name or address`);
  }
  assert.equal(SITE, 'https://tursum.no/');
});

test('each page loads the app from the project root; only the root page sends old ?lang= links on', () => {
  for (const l of LANGS) {
    const html = read(pageFile(l));
    const pre = l === 'nb' ? '' : '../';
    for (const ref of ['src/ui/tokens.css', 'src/ui/app.css', 'src/ui/app.js', 'vendor/barlow/barlow-latin-500-normal.woff2']) {
      assert.ok(html.includes(`"${pre}${ref}"`), `${l}: ${pre}${ref}`);
    }
    // T8's contract (group.test.js reads index.html): the same in every page.
    assert.match(html, /<button type="button" class="mini" id="mini" inert><\/button>/);
    assert.match(html, /<section class="result" id="result" aria-live="polite" tabindex="-1">/);
    assert.doesNotMatch(html, /lang-hint/, `${l}: no language link outside the settings box (D-170)`);
    assert.equal(/location\.replace/.test(html), l === 'nb', `${l}: the ?lang= redirect only at the root`);
  }
});

test('an old ?lang= link at the root opens the same trip on its language page', () => {
  const html = read('index.html');
  const js = /<script>\s*\/\/ An old link[^\n]*\n\s*([^\n]+)\n\s*<\/script>/.exec(html)[1];
  const run = (href) => {
    let went = null;
    const loc = new URL(href);
    const location = { search: loc.search, hash: loc.hash, href: loc.href, replace: (u) => { went = String(u); } };
    new Function('location', 'URLSearchParams', 'URL', js)(location, URLSearchParams, URL);
    return went;
  };
  const q = '?lang=en&car=volkswagen-golf&yr=2015&pc=abc&from=58.97,5.733,Stavanger&to=60.39,5.32,Bergen&basis=wear';
  assert.equal(run(`https://tursum.no/${q}#x`), `https://tursum.no/en/${q}#x`, 'the query and hash kept');
  assert.equal(run('https://ssangulo.github.io/tripcost/?lang=es&distanceKm=300'), 'https://ssangulo.github.io/tripcost/es/?lang=es&distanceKm=300', 'under the old project path');
  assert.equal(run('http://localhost:8765/index.html?lang=en'), 'http://localhost:8765/en/?lang=en');
  assert.equal(run('https://tursum.no/?lang=nb&distanceKm=300'), null, 'Bokmål stays at the root');
  assert.equal(run('https://tursum.no/?distanceKm=300'), null);
});

test('search results: the site name on the root page only, and the logo and icon files Google can fetch (ICO and PNG, not inline SVG) on every page', () => {
  for (const l of LANGS) {
    const ld = [...read(pageFile(l)).matchAll(/<script type="application\/ld\+json">(.+?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.deepEqual(ld.map((x) => [x['@type'], x.name, x.url]), l === 'nb' ? [['WebSite', 'Tursum', SITE]] : [], l);
  }
  for (const [path, html] of Object.entries(renderAll()).filter(([p]) => p.endsWith('.html'))) {
    const icons = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]* href="([^"]+)">/g)].map((m) => new URL(m[1], new URL(path, SITE)).href);
    assert.deepEqual(icons, [`${SITE}favicon.ico`, `${SITE}favicon.png`, `${SITE}apple-touch-icon.png`], path);
    // The logo once, its name once as text, and nothing left of the old road mark (D-168).
    assert.equal(html.split(logoSvg()).length, 2, `${path}: the logo once`);
    assert.equal([...html.matchAll(/<a class="brand"[\s\S]*?<\/a>/g)].map((m) => m[0].replace(/<[^>]+>/g, '').trim()).join('|'), 'Tursum', `${path}: one name`);
    assert.doesNotMatch(html, /M6 17|rel="icon"[^>]*href="data:/, `${path}: the old mark`);
  }
  for (const [f, size] of [['favicon.png', 96], ['apple-touch-icon.png', 180]]) {
    const png = readFileSync(new URL(f, root));
    assert.deepEqual([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', size, size], f);
  }
  // /favicon.ico, which browsers and crawlers also ask for unprompted: an ICO header, then one entry per size.
  const ico = readFileSync(new URL('favicon.ico', root));
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)], [0, 1, 3]);
  assert.deepEqual([0, 1, 2].map((i) => [ico[6 + 16 * i], ico[7 + 16 * i]]), [[16, 16], [32, 32], [48, 48]]);
});

test('sitemap: the three pages and the guides with their language versions; robots names it and leaves the app open', () => {
  const xml = read('sitemap.xml');
  const guideUrls = GUIDES.flatMap((g) => GUIDE_LANGS.map((l) => guideUrl(g, l)));
  assert.deepEqual([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), [...LANGS.map(pageUrl), ...guideUrls]);
  assert.equal((xml.match(/hreflang="x-default"/g) || []).length, LANGS.length + guideUrls.length);
  const robots = read('robots.txt');
  assert.match(robots, /^Sitemap: https:\/\/tursum\.no\/sitemap\.xml$/m);
  for (const open of ['/src/', '/data/', '/vendor/', '/en/', '/es/']) assert.ok(!robots.includes(`Disallow: ${open}`), open);
});

test('the app finds its data and strings from the project root, never from the page address', () => {
  for (const f of readdirSync(new URL('src/ui/', root)).filter((x) => x.endsWith('.js'))) {
    const code = read(`src/ui/${f}`);
    assert.doesNotMatch(code, /fetch\(\s*['`](data|src)\//, `src/ui/${f}: a fetch relative to the page`);
    assert.doesNotMatch(code, /(?:URL|URLS?)\s*=\s*['`]data\//, `src/ui/${f}: a data path not through asset()`);
  }
  assert.match(read('src/ui/format.js'), /fetch\(new URL\(`\.\.\/i18n\/\$\{lang\}\.json`, import\.meta\.url\)\)/);
  assert.match(read('src/route/data.js'), /fetchImpl\(new URL\(p, ROOT\)\.href\)/);
  const app = read('src/ui/app.js');
  assert.doesNotMatch(app, /location\.pathname/, 'links and the address use the language page, not the current path');
  assert.match(app, /document\.title = t\('page\.title'\)/, 'the tab title follows the language');
});

test('paths.js: the project root and the language pages', async () => {
  const { ROOT, asset, pagePath, PAGE_LANGS, siteName } = await import('../src/ui/paths.js');
  assert.equal(ROOT.href, root.href);
  assert.equal(asset('data/countries/no.json'), new URL('data/countries/no.json', root).href);
  assert.deepEqual(PAGE_LANGS, LANGS);
  assert.equal(pagePath('nb'), root.pathname);
  assert.equal(pagePath('en'), `${root.pathname}en/`);
  assert.equal(pagePath('es'), `${root.pathname}es/`);
  assert.equal(siteName(), root.pathname.replace(/\/$/, '')); // file: URLs have no host
});

test('the name is Tursum in every language; download names say tursum', () => {
  for (const l of LANGS) assert.equal(strings[l]['app.name'], 'Tursum');
  const app = read('src/ui/app.js');
  assert.match(app, /filename: `tursum-\$\{Math\.round\(rc\.km\)\}km\.png`/);
  assert.doesNotMatch(app, /filename: `tripcost/);
});

test('the counter (D-141) is on for tursum and sends only a path or a named event, never from a local host', async () => {
  const { COUNTER, countUrl, EVENTS, isLocal } = await import('../src/ui/count.js');
  assert.equal(COUNTER, 'https://tursum.goatcounter.com/count', 'the tursum GoatCounter site (T11)');
  for (const e of EVENTS) assert.doesNotMatch(e, /^\//, 'GoatCounter: an event name must not start with /');
  for (const h of ['localhost', '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.10', '0.0.0.0', '[::1]']) assert.ok(isLocal(h), h);
  for (const h of ['tursum.no', 'www.tursum.no', 'ssangulo.github.io', '172.32.0.1']) assert.ok(!isLocal(h), h);
  const ep = 'https://example.goatcounter.com/count';
  assert.equal(countUrl(null, { path: '/en/' }), null);
  const page = new URL(countUrl(ep, { path: '/en/?from=58.97,5.733,Stavanger&pc=abc#x', referrer: 'https://www.google.com/search?q=bom', origin: 'https://tursum.no' }));
  assert.equal(page.searchParams.get('p'), '/en/', 'the path without its query');
  assert.equal(page.searchParams.get('r'), 'https://www.google.com', 'the referring site only');
  assert.doesNotMatch(page.href, /58\.97|Stavanger|pc=|abc|q%3D|search/);
  const self = new URL(countUrl(ep, { path: '/', referrer: 'https://tursum.no/?from=1,2,Home', origin: 'https://tursum.no' }));
  assert.equal(self.searchParams.get('r'), null, 'our own pages are not a referrer');
  for (const e of EVENTS) assert.equal(new URL(countUrl(ep, { event: e })).searchParams.get('p'), e);
  assert.equal(countUrl(ep, { event: 'Stavanger' }), null, 'only the named events');
  assert.deepEqual(new URL(countUrl(ep, { event: 'share' })).searchParams.get('e'), 'true');
});

test('each page\'s link-preview image exists at 1200 × 630 (rendered from scripts/og.html)', () => {
  for (const l of LANGS) {
    const png = readFileSync(new URL(OG_IMAGE[l], root));
    assert.equal(png.toString('latin1', 1, 4), 'PNG', OG_IMAGE[l]);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], OG_IMAGE[l]);
  }
  assert.doesNotMatch(read('scripts/og.html'), /Tripcost|ssangulo/);
});

test('the CNAME file, once GitHub Pages writes it (Tursum T11), names the apex tursum.no', () => {
  let cname;
  try { cname = readFileSync(new URL('CNAME', root), 'utf8'); } catch { return; } // not set yet: Pages' setting commits it
  assert.equal(cname.trim(), 'tursum.no');
  assert.equal(new URL(SITE).host, 'tursum.no');
});
