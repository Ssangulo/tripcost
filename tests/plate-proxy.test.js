// Plate lookup proxy (D-091): trimming and the Worker's answers. Offline: fetch is mocked.
// The reply below is MADE UP in the shape of Vegvesen's API (v3/api-docs); it is not data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalisePlate, trimVehicle } from '../proxy/trim.js';
import worker from '../proxy/worker.js';

const kv = (kodeVerdi, kodeNavn) => ({ kodeVerdi, kodeNavn });
const reply = {
  kjoretoydataListe: [{
    kjoretoyId: { kjennemerke: 'ZZ99999', understellsnummer: 'TESTVIN0000000000' },
    forstegangsregistrering: { registrertForstegangNorgeDato: '2010-03-15' },
    godkjenning: {
      forstegangsGodkjenning: { forstegangRegistrertDato: '2006-05-02', bruktimport: { importland: kv('DE', 'Tyskland') } },
      tekniskGodkjenning: {
        tekniskeData: {
          generelt: { merke: [{ merke: 'TESTMERKE' }], handelsbetegnelse: ['TESTMODELL'] },
          motorOgDrivverk: {
            girkassetype: kv('M', 'Manuell'),
            motor: [{ motorKode: 'XYZ', motorNummer: 'SECRET123', slagvolum: 1896, drivstoff: [{ drivstoffKode: kv('2', 'Diesel'), maksNettoEffekt: 77 }] }],
          },
          miljodata: {
            euroKlasse: kv('4', 'Euro 4'),
            miljoOgdrivstoffGruppe: [{ drivstoffKodeMiljodata: kv('2', 'Diesel'), forbrukOgUtslipp: [{ forbrukBlandetKjoring: 5.9, co2BlandetKjoring: 157, malemetode: kv('NEDC', 'NEDC') }] }],
          },
          karosseriOgLasteplan: { karosseritype: kv('AC', 'Stasjonsvogn') },
          vekter: { egenvekt: 1540 },
          dimensjoner: { lengde: 4774 },
          dekkOgFelg: { akselDekkOgFelgKombinasjon: [{ akselDekkOgFelg: [{ dekkdimensjon: '215/55R16 ' }] }] },
        },
      },
    },
  }],
};

test('plates are normalised; anything else is refused', () => {
  assert.equal(normalisePlate(' ab 12-345 '), 'AB12345');
  assert.equal(normalisePlate('ÆØÅ1'), 'ÆØÅ1');
  for (const bad of ['', 'A', 'AB1234567', 'AB/123', null]) assert.equal(normalisePlate(bad), null);
});

test('trimVehicle keeps the needed fields and drops anything identifying', () => {
  const c = trimVehicle(reply);
  assert.equal(c.make, 'TESTMERKE');
  assert.equal(c.model, 'TESTMODELL');
  assert.equal(c.firstRegisteredYear, 2006);
  assert.equal(c.firstRegisteredNorwayYear, 2010);
  assert.equal(c.usedImport, true);
  assert.deepEqual(c.engine, { cc: 1896, code: 'XYZ', fuels: [{ fuel: { code: '2', name: 'Diesel' }, kW: 77 }] });
  const none = { whPerKm: null, rangeKm: null, weightedLPer100km: null, wltpWhPerKm: null, wltpRangeKm: null, wltpWeightedLPer100km: null, nedcWhPerKm: null, nedcRangeKm: null, nedcWeightedLPer100km: null };
  assert.deepEqual(c.consumption, [{ fuel: { code: '2', name: 'Diesel' }, lPer100km: 5.9, co2GPerKm: 157, method: { code: 'NEDC', name: 'NEDC' }, wltpLPer100km: null, nedcLPer100km: null, ...none }]);
  assert.deepEqual(c.hybrid, { electric: null, category: null });
  assert.equal(c.electricOnly, null);
  assert.equal(c.kerbMassKg, 1540);
  assert.equal(c.lengthMm, 4774);
  assert.equal(c.tyre, '215/55R16');
  const out = JSON.stringify(c);
  for (const secret of ['ZZ99999', 'TESTVIN', 'SECRET123', '03-15', '05-02']) assert.ok(!out.includes(secret), secret);
  assert.equal(trimVehicle({ kjoretoydataListe: [] }), null);
  assert.equal(trimVehicle(null), null);
});

test('trimVehicle reads the WLTP blocks and the hybrid fields (made-up reply)', () => {
  const td = reply.kjoretoydataListe[0].godkjenning.tekniskGodkjenning.tekniskeData;
  const wltpReply = structuredClone(reply);
  const t2 = wltpReply.kjoretoydataListe[0].godkjenning.tekniskGodkjenning.tekniskeData;
  t2.motorOgDrivverk = { ...td.motorOgDrivverk, hybridElektriskKjoretoy: true, hybridKategori: kv('X', 'Test') };
  t2.miljodata.miljoOgdrivstoffGruppe = [{
    drivstoffKodeMiljodata: kv('1', 'Bensin'),
    forbrukOgUtslipp: [{ malemetode: kv('WLTP', 'WLTP'),
      wltpTypegodkjenningMedium: { forbrukKombinert: 6.4, nedcForbrukBlandetKjoring: 5.1 },
      wltpKjoretoyspesifikk: { forbrukKombinert: 6.2 } }],
  }];
  const c = trimVehicle(wltpReply);
  assert.equal(c.consumption[0].lPer100km, null);
  assert.equal(c.consumption[0].wltpLPer100km, 6.2); // vehicle-specific before type-approval medium
  assert.equal(c.consumption[0].nedcLPer100km, 5.1);
  assert.deepEqual(c.hybrid, { electric: true, category: { code: 'X', name: 'Test' } });
});

test('trimVehicle reads the electric and plug-in fields (made-up reply, EV_PLAN V4)', () => {
  const r = structuredClone(reply);
  const t = r.kjoretoydataListe[0].godkjenning.tekniskGodkjenning.tekniskeData;
  t.motorOgDrivverk = { ...t.motorOgDrivverk, utelukkendeElektriskDrift: false, hybridElektriskKjoretoy: true, hybridKategori: kv('LADBAR', 'Ladbar hybrid') };
  t.miljodata.miljoOgdrivstoffGruppe = [
    { drivstoffKodeMiljodata: kv('1', 'Bensin'), forbrukOgUtslipp: [{ malemetode: kv('WLTP', 'WLTP'), vektetKombinertDrivstoff: 1.4,
      wltpTypegodkjenningMedium: { forbrukKombinert: 6.9, forbrukVektetKombinert: 1.5, elEnergiforbruk: 170, rekkeviddeKmBlandetkjoring: 50,
        nedcVektetKombinertDrivstoff: 1.2, nedcEnergiforbruk: 120, nedcRekkeviddeKm: 55 },
      wltpKjoretoyspesifikk: { forbrukVektetKombinert: 1.6 } }] },
    { drivstoffKodeMiljodata: kv('5', 'Elektrisk'), forbrukOgUtslipp: [{ elEnergiforbruk: 168, rekkeviddeKm: 52 }] },
  ];
  const c = trimVehicle(r);
  const [p, e] = c.consumption;
  assert.equal(p.wltpLPer100km, 6.9);
  assert.equal(p.weightedLPer100km, 1.4);
  assert.equal(p.wltpWeightedLPer100km, 1.6); // vehicle-specific before type-approval medium
  assert.deepEqual([p.wltpWhPerKm, p.wltpRangeKm], [170, 50]);
  assert.deepEqual([p.nedcWhPerKm, p.nedcRangeKm, p.nedcWeightedLPer100km], [120, 55, 1.2]);
  assert.deepEqual([e.whPerKm, e.rangeKm], [168, 52]);
  assert.equal(c.electricOnly, false);
  assert.deepEqual(c.hybrid.category, { code: 'LADBAR', name: 'Ladbar hybrid' });
});

const env = { ALLOWED_ORIGINS: 'https://ssangulo.github.io', VEGVESEN_KEY: 'test-key' };
const call = (path, { origin = 'https://ssangulo.github.io', method = 'GET', e = env } = {}) =>
  worker.fetch(new Request(`https://w.example${path}`, { method, headers: origin ? { Origin: origin } : {} }), e);

async function withFetch(fake, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await fn(); } finally { globalThis.fetch = real; }
}

test('worker: only the allowed origin, only GET /no/<plate>', async () => {
  assert.equal((await call('/no/AB12345', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/no/AB12345', { origin: null })).status, 403);
  const pre = await call('/no/AB12345', { method: 'OPTIONS' });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://ssangulo.github.io');
  assert.equal((await call('/no/A')).status, 400);
  assert.equal((await call('/se/AB12345')).status, 400);
  assert.equal((await call('/no/AB12345', { method: 'POST' })).status, 405);
  assert.equal((await call('/no/AB12345', { e: { ...env, VEGVESEN_KEY: '' } })).status, 503);
});

test('worker: sends the key, returns the trimmed car with CORS, maps errors', async () => {
  let seen;
  const ok = await withFetch(async (url, init) => { seen = { url, init }; return Response.json(reply); }, () => call('/no/ab%2012345'));
  assert.equal(ok.status, 200);
  assert.equal(seen.url, 'https://akfell-datautlevering.atlas.vegvesen.no/enkeltoppslag/kjoretoydata?kjennemerke=AB12345');
  assert.equal(seen.init.headers['SVV-Authorization'], 'Apikey test-key');
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://ssangulo.github.io');
  assert.equal(ok.headers.get('Cache-Control'), 'no-store');
  assert.equal((await ok.json()).model, 'TESTMODELL');
  const status = (s, body = {}) => withFetch(async () => Response.json(body, { status: s }), () => call('/no/AB12345')).then((r) => r.status);
  assert.equal(await status(200, { kjoretoydataListe: [] }), 404);
  assert.equal(await status(429), 503);
  assert.equal(await status(403), 502);
  assert.equal(await withFetch(async () => { throw new Error('down'); }, () => call('/no/AB12345')).then((r) => r.status), 502);
  const limited = await call('/no/AB12345', { e: { ...env, LIMITER: { limit: async () => ({ success: false }) } } });
  assert.equal(limited.status, 429);
});

test('wrangler.toml lets tursum.no, www, the old github.io site and localhost ask (Tursum T11)', async () => {
  const { readFileSync } = await import('node:fs');
  const toml = readFileSync(new URL('../proxy/wrangler.toml', import.meta.url), 'utf8');
  const origins = toml.match(/^ALLOWED_ORIGINS = "([^"]*)"/m)[1].split(',');
  assert.deepEqual(origins, ['https://tursum.no', 'https://www.tursum.no', 'https://ssangulo.github.io', 'http://localhost:8765']);
});
