// Turns Statens vegvesen's technical-data reply (enkeltoppslag/kjoretoydata) into the few fields
// the calculator needs. Pure: no fetch. Nothing that identifies the car or an owner is passed on:
// no plate, no VIN, no engine number, no exact dates (years only).
// Field paths: https://akfell-datautlevering.atlas.vegvesen.no/v3/api-docs (checked 2026-12-05;
// WLTP blocks and hybrid fields checked 2026-12-11).

const first = (a) => (Array.isArray(a) ? a[0] : undefined);
const code = (k) => (k ? { code: k.kodeVerdi ?? null, name: k.kodeNavn ?? null } : null);
const year = (d) => (typeof d === 'string' && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** "ab 12 345" → "AB12345"; null if it cannot be a Norwegian plate (2–7 letters/digits). */
export function normalisePlate(s) {
  const p = String(s ?? '').toUpperCase().replace(/[\s-]+/g, '');
  return /^[A-ZÆØÅ0-9]{2,7}$/.test(p) ? p : null;
}

/** The trimmed car, or null when the reply holds no vehicle. */
export function trimVehicle(reply) {
  const v = first(reply?.kjoretoydataListe);
  const td = v?.godkjenning?.tekniskGodkjenning?.tekniskeData;
  if (!td) return null;
  const motor = first(td.motorOgDrivverk?.motor);
  const fuels = (motor?.drivstoff ?? []).map((d) => ({ fuel: code(d.drivstoffKode), kW: num(d.maksNettoEffekt) }));
  const consumption = (td.miljodata?.miljoOgdrivstoffGruppe ?? []).map((g) => {
    const f = first(g.forbrukOgUtslipp) ?? {};
    // Newer cars may carry their figure only in the WLTP blocks (vehicle-specific first).
    const wltp = num(f.wltpKjoretoyspesifikk?.forbrukKombinert) ?? num(f.wltpTypegodkjenningMedium?.forbrukKombinert);
    const nedc = num(f.wltpKjoretoyspesifikk?.nedcForbrukBlandetKjoring) ?? num(f.wltpTypegodkjenningMedium?.nedcForbrukBlandetKjoring);
    return {
      fuel: code(g.drivstoffKodeMiljodata),
      lPer100km: num(f.forbrukBlandetKjoring),
      co2GPerKm: num(f.co2BlandetKjoring),
      method: code(f.malemetode),
      wltpLPer100km: wltp,
      nedcLPer100km: nedc,
    };
  });
  const axle = first(first(td.dekkOgFelg?.akselDekkOgFelgKombinasjon)?.akselDekkOgFelg);
  const first1 = v.godkjenning?.forstegangsGodkjenning;
  return {
    make: first(td.generelt?.merke)?.merke ?? null,
    model: first(td.generelt?.handelsbetegnelse) ?? null,
    firstRegisteredYear: year(first1?.forstegangRegistrertDato),
    firstRegisteredNorwayYear: year(v.forstegangsregistrering?.registrertForstegangNorgeDato),
    usedImport: Boolean(first1?.bruktimport),
    body: code(td.karosseriOgLasteplan?.karosseritype),
    engine: { cc: num(motor?.slagvolum), code: motor?.motorKode ?? null, fuels },
    gearbox: code(td.motorOgDrivverk?.girkassetype),
    // Plug-in or not decides support (D-070); code list not published, checked on real lookups.
    hybrid: {
      electric: typeof td.motorOgDrivverk?.hybridElektriskKjoretoy === 'boolean' ? td.motorOgDrivverk.hybridElektriskKjoretoy : null,
      category: code(td.motorOgDrivverk?.hybridKategori),
    },
    euroClass: code(td.miljodata?.euroKlasse),
    kerbMassKg: num(td.vekter?.egenvekt),
    lengthMm: num(td.dimensjoner?.lengde),
    tyre: axle?.dekkdimensjon?.trim() || null,
    consumption,
    source: { ref: 'vegvesen-kjoretoy-api' },
  };
}
