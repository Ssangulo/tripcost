// Tursum T10 (D-140, audit A19): the three guide pages. Their figures are the model's (the same trips as
// tests/receipt.test.js), they are dated, they link to and from the calculator with public places only,
// every link inside the site resolves, and each guide has its Norwegian and English pair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

import { guideFigures, GUIDE_DEP, PLACES } from '../scripts/guides/figures.mjs';
import { GUIDES, GUIDE_LANGS, guidePath, useLang, METHODS_URL } from '../scripts/guides/content.mjs';
import { guideFile, guideUrl, guideOf, pageFile, SHOW_GUIDES, SITE, LANGS } from '../scripts/pages.mjs';
import { money } from '../src/ui/format.js';
import { shareText } from '../src/ui/receiptview.js';
import { readRouteQuery } from '../src/ui/routeview.js';
import { findEntry } from '../src/model/car.js';
import { FROZEN_COUNTRY } from './helpers/frozen-prices.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const F = await guideFigures(); // what the pages on disk show: today's prices
const FROZEN_F = await guideFigures(FROZEN_COUNTRY); // the pinned figures: October 2026 prices
const html = (g, l) => read(guideFile(g, l));
const byId = Object.fromEntries(GUIDES.map((g) => [g.id, g]));
const text = (h) => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/[ \t\n]+/g, ' ');

test('the figures are the model test\'s: Stavanger–Bergen 913 kr (858 with a tag), 785 / 196 / 228 for four', () => {
  assert.equal(GUIDE_DEP, '2026-12-08T11:00', 'the same departure as tests/receipt.test.js');
  const S = FROZEN_F.stavangerBergen;
  assert.equal(S.drivenKm, 178.7);
  assert.equal(S.sailedKm, 30.6);
  assert.equal(Math.round(S.noTag.rc.total), 913);
  assert.ok(S.noTag.rc.complete && S.tag.rc.complete, 'every price on the trip is known');
  assert.equal(S.noTag.rc.extras.ferries, 354);
  assert.equal(S.noTag.rc.extras.tolls, 134);
  assert.equal(Math.round(S.tag.rc.total), 858);
  assert.equal(Math.round(S.asDriven), 986, 'the audit\'s 985.79: sea km counted as driving (A1)');
  assert.deepEqual(S.noTag.ferries.map((f) => f.name), ['Mortavika–Arsvågen', 'Sandvikvåg–Halhjem'], 'both ferries');
  assert.equal(S.ferryPeriods.length, 2);
  for (const p of S.ferryPeriods) assert.ok(p.validFrom <= GUIDE_DEP.slice(0, 10) && GUIDE_DEP.slice(0, 10) < p.validTo, `${p.name}: priced inside its period`);
  const G = FROZEN_F.group;
  assert.equal(Math.round(G.expenses.total), 785);
  assert.equal(Math.round(G.expenses.perPerson.expenses), 196);
  assert.equal(Math.round(G.withWear.total), 913);
  assert.equal(Math.round(G.withWear.perPerson.withWear), 228);
  assert.equal(Math.round(G.withoutDriver.perPerson.expenses), 262, 'three to share: T8\'s 3-person case');
});

test('the electric car trip: winter costs more only through fast charging; the sensitivities bracket it', () => {
  const E = F.ev;
  const { summer: s, winter: w } = E.seasons;
  assert.equal(E.km, 492.5);
  assert.ok(w.kwh100 > s.kwh100);
  assert.ok(Math.abs(s.homeCost - w.homeCost) < 1e-9, 'the same full battery at the home price');
  assert.ok(w.fastKm > s.fastKm && s.fastKm > 0);
  assert.ok(Math.abs(s.homeKm + s.fastKm - E.km) < 1e-6 && Math.abs(w.homeKm + w.fastKm - E.km) < 1e-6);
  assert.ok(w.allHome < w.cost && w.cost < w.allFast);
  assert.ok(w.cost - w.fastCost + w.fastLow < w.cost && w.cost < w.cost - w.fastCost + w.fastHigh);
  assert.ok(w.start80 > w.cost, 'leaving with less charge means more fast charging');
  assert.ok(FROZEN_F.ev.diesel > FROZEN_F.ev.seasons.winter.cost);
  assert.ok(findEntry(JSON.parse(read('data/catalogue/index.json')), 'tesla-model-y'), 'the car link opens a catalogue model');
});

test('each guide shows the model\'s figures as the calculator writes them', () => {
  const { noTag, tag, asDriven } = F.stavangerBergen;
  const G = F.group;
  for (const l of GUIDE_LANGS) {
    useLang(l);
    const sb = text(html(byId['stavanger-bergen'], l));
    for (const n of [noTag.rc.total, noTag.rc.parts.fuel, 354, 134, tag.rc.total, asDriven]) assert.ok(sb.includes(money(n)), `${l} Stavanger–Bergen: ${money(n)}`);
    for (const n of ['178', '30']) assert.ok(sb.includes(n), `${l}: km`);
    assert.ok(sb.includes(money(107.2, 2)), `${l}: the tag's toll total`);
    const sp = text(html(byId.split, l));
    for (const n of [G.expenses.total, G.expenses.perPerson.expenses, G.withWear.perPerson.withWear, G.withWear.total, G.withoutDriver.perPerson.expenses]) assert.ok(sp.includes(money(n)), `${l} split: ${money(n)}`);
    const ev = text(html(byId['ev-winter'], l));
    const { summer, winter } = F.ev.seasons;
    for (const n of [summer.cost, winter.cost, winter.allFast, F.ev.diesel]) assert.ok(ev.includes(money(n)), `${l} EV: ${money(n)}`);
  }
});

test('the group message on the page is the calculator\'s own share text, with a copy button', () => {
  for (const l of GUIDE_LANGS) {
    useLang(l);
    const msg = shareText(F.group.expenses, { pt: '' });
    const h = html(byId.split, l);
    const quoted = /<blockquote id="group-message"><p>([^<]+)<\/p><\/blockquote>/.exec(h)[1].replace(/&amp;/g, '&');
    assert.equal(quoted, msg, l);
    assert.match(h, /<button type="button" class="g-copy" data-copy="group-message"/);
    assert.doesNotMatch(msg, /gate|vei \d|street/i, 'no address');
  }
  useLang('nb');
  assert.equal(shareText(FROZEN_F.group.expenses, { pt: '' }), `Turen på 179 km: Drivstoff ${money(297.153082)}, Bompenger ${money(134)}, Ferje ${money(354)}. `
    + `Kun utlegg: ${money(785)}, ${money(196)} hver på 4 personer, sjåføren medregnet. Med dekk og slitasje: ${money(228)} hver. Pluss 31 km med ferje.`);
});

test('each guide: dated, a self-canonical, the nb/en pair with x-default, its own Open Graph tags, a methods link', () => {
  for (const g of GUIDES) {
    for (const l of GUIDE_LANGS) {
      const h = html(g, l);
      const t = guideOf(g, l);
      assert.match(h, new RegExp(`<html lang="${l}">`));
      assert.ok(t.title.length <= 70, `${g.id} ${l}: title length ${t.title.length}`);
      assert.ok(t.description.length <= 180, `${g.id} ${l}: description length ${t.description.length}`);
      assert.match(t.title, /\| Tursum$/);
      const canon = [...h.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
      assert.deepEqual(canon, [guideUrl(g, l)]);
      assert.ok(guideUrl(g, l).startsWith(SITE));
      const alt = Object.fromEntries([...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]));
      assert.deepEqual(alt, { nb: guideUrl(g, 'nb'), en: guideUrl(g, 'en'), 'x-default': guideUrl(g, 'en') });
      assert.ok(h.includes(`<meta property="og:url" content="${guideUrl(g, l)}">`));
      assert.ok(h.includes(`<meta property="og:type" content="article">`));
      assert.match(h, /<meta property="og:image:alt" content="Tursum: [^"]+">/);
      assert.ok(h.includes(`<h1>${t.h1}</h1>`) || h.includes(`<h1>${t.h1.replace(/&/g, '&amp;')}</h1>`), `${g.id} ${l}: h1`);
      assert.match(h, /<p class="g-dated">[^<]*2026[^<]*<\/p>/, 'dated');
      assert.ok(h.includes(`href="${METHODS_URL}"`), 'links to docs/METHODS.md');
      const ld = JSON.parse(/<script type="application\/ld\+json">([^<]+)<\/script>/.exec(h)[1]);
      assert.equal(ld['@type'], 'Article');
      assert.equal(ld.inLanguage, l);
      assert.doesNotMatch(h, /ssangulo\.github\.io|Tripcost/);
    }
  }
});

/** Every relative href/src on a page, resolved against the page's own address. */
const localRefs = (file) => [...read(file).matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1])
  .filter((u) => !/^(https?:|data:|mailto:)/.test(u))
  .map((u) => new URL(u.replace(/&amp;/g, '&'), new URL(file, 'https://site.test/')));

test('every link inside the site resolves to a file, from the guides and from the calculator pages', () => {
  const files = [...LANGS.map(pageFile), ...GUIDES.flatMap((g) => GUIDE_LANGS.map((l) => guideFile(g, l)))];
  for (const f of files) {
    for (const u of localRefs(f)) {
      const path = decodeURIComponent(u.pathname.slice(1));
      const target = path === '' || path.endsWith('/') ? `${path}index.html` : path;
      assert.ok(existsSync(new URL(target, root)), `${f}: ${u.pathname}`);
    }
  }
});

test('guides open the calculator in their language with public places only; the calculator links back only while SHOW_GUIDES is on (D-169)', () => {
  for (const g of GUIDES) {
    for (const l of GUIDE_LANGS) {
      const calc = localRefs(guideFile(g, l)).filter((u) => u.search);
      assert.ok(calc.length >= 1, `${g.id} ${l}: a calculator link`);
      for (const u of calc) {
        assert.equal(u.pathname, l === 'nb' ? '/' : '/en/', `${g.id} ${l}: the calculator in the guide's language`);
        const q = u.searchParams;
        assert.equal(q.get('lang'), l);
        const r = readRouteQuery(q);
        assert.ok(r, 'a route');
        const names = Object.values(PLACES).map((p) => p.label);
        for (const p of [r.from, r.to]) {
          assert.ok(names.includes(p.label), `${p.label}: a city, never an address`);
          assert.ok(String(p.lat).split('.')[1].length <= 3, 'coordinates rounded as a shared link');
        }
        assert.ok(!q.has('dep') && !q.has('pc'), 'today\'s departure; no plate');
      }
    }
  }
  for (const l of LANGS) {
    const page = read(pageFile(l));
    if (!SHOW_GUIDES) {
      assert.doesNotMatch(page, /site-foot|href="[^"]*guide\//, `${l}: no guide shown on the calculator`);
      continue;
    }
    const gl = l === 'es' ? 'en' : l;
    for (const g of GUIDES) {
      const href = `${l === 'nb' ? '' : '../'}${guidePath(g, gl)}`;
      assert.ok(page.includes(`<a href="${href}"${l === 'es' ? ' hreflang="en" lang="en"' : ''}>`), `${l}: links ${href}`);
    }
  }
});
