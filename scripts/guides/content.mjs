// The words of the three guide pages (Tursum T10, D-140): Bokmål first, English beside it. Every figure
// comes from scripts/guides/figures.mjs (the recorded routes and the model) and is formatted with the
// calculator's own functions (src/ui/format.js), so a guide reads the way the app does. Plain words, a date,
// links to docs/METHODS.md; the reference car is never named (D-068). Rendered by scripts/pages.mjs.
import { readFileSync } from 'node:fs';

import { useStrings, setLocale, money, num, t } from '../../src/ui/format.js';
import { shareText } from '../../src/ui/receiptview.js';

const root = new URL('../../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const COUNTRY = readJson('data/countries/no.json');

/** The guides' languages: Norwegian pages with English versions (T10). Spanish links to the English ones. */
export const GUIDE_LANGS = ['nb', 'en'];
/** The day the guides' words were last changed by hand. */
export const WORDS_UPDATED = '2026-12-21';
/** The day the guide pages last changed: their words, or the fuel price behind their figures (D-160). */
export const guidesUpdated = (country = COUNTRY) => [WORDS_UPDATED, country.fuelPrice.diesel.source.changed ?? ''].sort().at(-1);
export const UPDATED = guidesUpdated();
const REPO = 'https://github.com/Ssangulo/tripcost/blob/main/';
export const METHODS_URL = `${REPO}docs/METHODS.md`;
export const ASSUMPTIONS_URL = `${REPO}docs/ASSUMPTIONS.md`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Sets the calculator's strings and number format for a language. */
export function useLang(lang) {
  useStrings(readJson(`src/i18n/${lang}.json`));
  setLocale(COUNTRY.locales[lang], 'NOK', 1);
}

// ---------------------------------------------------------------- formatting

/** Whole kroner, or øre when the price has them (a discounted toll: kr 107,20). */
const kr = (n) => money(n, Math.abs(n - Math.round(n)) > 0.004 ? 2 : 0);
const krRound = (n) => money(n);
const km = (n, d = 0) => `${num(n, d)} km`;
/** A share as a percentage, written as each language does ("20 %" / "20%"). */
const pct = (x, lang) => (lang === 'nb' ? `${num(x * 100)} %` : `${num(x * 100)}%`);

const MONTHS = {
  nb: ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
/** '2026-12-08' -> "8. desember 2026" / "8 December 2026". */
export function longDate(lang, ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return lang === 'nb' ? `${d}. ${MONTHS.nb[m - 1]} ${y}` : `${d} ${MONTHS.en[m - 1]} ${y}`;
}
/** A source's date: a day, a month ('2026-10') or a quarter ('2026-Q3'). */
function sourceDate(lang, s) {
  if (/^\d{4}-Q\d$/.test(s)) return lang === 'nb' ? `${s.slice(6)}. kvartal ${s.slice(0, 4)}` : `Q${s.slice(6)} ${s.slice(0, 4)}`;
  if (/^\d{4}-\d{2}$/.test(s)) return `${MONTHS[lang][+s.slice(5) - 1]} ${s.slice(0, 4)}`;
  return longDate(lang, s);
}
/** The day before an exclusive end date: '2027-01-01' -> '2026-12-31'. */
const dayBefore = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
const WEEKDAY = { nb: ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };
const weekday = (lang, ymd) => WEEKDAY[lang][new Date(`${ymd}T12:00:00Z`).getUTCDay()];
/** "HH:MM" as each language writes a clock time. */
const clock = (lang, hm) => (lang === 'nb' ? hm.replace(':', '.') : hm);

/** The departure line every guide carries: the day, the time, and that the prices are that day's. */
function departure(lang, dep) {
  const day = dep.slice(0, 10);
  return lang === 'nb'
    ? `${weekday(lang, day)} ${longDate(lang, day)} kl. ${clock(lang, dep.slice(11, 16))}`
    : `${weekday(lang, day)} ${longDate(lang, day)} at ${dep.slice(11, 16)}`;
}

// ---------------------------------------------------------------- building blocks

/** The dark result panel, small: a label, the amount, and one line under it. */
const panel = ({ label, amount, line, sub = '' }) => `<div class="g-panel">
  <p class="g-panel-label">${label}</p>
  <p class="g-panel-amount num">${amount}</p>
  <p class="g-panel-line">${line}</p>${sub ? `\n  <p class="g-panel-sub">${sub}</p>` : ''}
</div>`;

/** A receipt: rows of [name, detail, amount, colour slot] and a total row. */
function receiptTable({ caption, rows, total, cols }) {
  const body = rows.map(([name, detail, amount, slot]) => `    <tr>
      <th scope="row">${slot ? `<span class="g-sw g-sw-${slot}" aria-hidden="true"></span>` : ''}${name}${detail ? `<span class="g-detail">${detail}</span>` : ''}</th>
      <td class="num">${amount}</td>
    </tr>`).join('\n');
  const foot = total ? `\n  <tfoot>\n    <tr><th scope="row">${total[0]}</th><td class="num">${total[1]}</td></tr>\n  </tfoot>` : '';
  return `<table class="g-receipt">
  <caption>${caption}</caption>
  <thead class="sr-only"><tr><th scope="col">${cols[0]}</th><th scope="col">${cols[1]}</th></tr></thead>
  <tbody>
${body}
  </tbody>${foot}
</table>`;
}

/** A plain comparison table: a header row and rows of cells (the first cell names the row); `sum`: the last row is a total. */
function compareTable({ caption, head, rows, sum = false }) {
  return `<div class="g-scroll"><table class="g-compare">
  <caption>${caption}</caption>
  <thead><tr>${head.map((h, i) => `<th scope="col"${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead>
  <tbody>
${rows.map((r, i) => `    <tr${sum && i === rows.length - 1 ? ' class="g-sum"' : ''}><th scope="row">${r[0]}</th>${r.slice(1).map((c) => `<td class="num">${c}</td>`).join('')}</tr>`).join('\n')}
  </tbody>
</table></div>`;
}

const cta = (href, label) => `<p class="g-cta-row"><a class="g-cta" href="${esc(href)}">${label}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a></p>`;

/** The calculator link from a guide page: its language's page, two folders up, with the query. */
const calcHref = (q) => `../../?${q.toString()}`;

const methodNote = (lang, extra) => (lang === 'nb'
  ? `<section class="g-method" aria-labelledby="method">
  <h2 id="method">Slik er tallene regnet</h2>
  ${extra}
  <p>Formlene står i <a href="${METHODS_URL}">metodebeskrivelsen</a>, og hver antakelse, med hva som skal til for å rette den, i <a href="${ASSUMPTIONS_URL}">listen over antakelser</a>. Alt er åpen kildekode.</p>
</section>`
  : `<section class="g-method" aria-labelledby="method">
  <h2 id="method">How the figures were worked out</h2>
  ${extra}
  <p>The formulas are in the <a href="${METHODS_URL}">method notes</a>, and every assumption, with what it would take to fix it, in the <a href="${ASSUMPTIONS_URL}">list of assumptions</a>. It is all open source.</p>
</section>`);

// ---------------------------------------------------------------- the three guides

/** Each guide: its slug per language and a render(lang, figures) → { title, description, h1, lede, body }. */
export const GUIDES = [
  {
    id: 'stavanger-bergen',
    slug: { nb: 'stavanger-bergen', en: 'stavanger-bergen' },
    render(lang, F) {
      const S = F.stavangerBergen;
      const n = S.noTag.rc;
      const g = S.tag.rc;
      const tollsSave = 1 - g.extras.tolls / n.extras.tolls;
      // The ferry discount, read off a crossing with no toll share in its fare (the share is never discounted).
      const plainFerry = S.ferryPeriods.findIndex((p) => !p.tollShare);
      const ferrySave = plainFerry < 0 ? null : 1 - S.tag.ferries[plainFerry].price / S.noTag.ferries[plainFerry].price;
      const fuelLine = `${km(S.drivenKm, 1)} × ${num(S.consumption, 1)} l/100 km × ${kr(S.fuelPrice.value)}/l`;
      const ferryRows = S.noTag.ferries.map((f, i) => [f.name, kr(f.price), kr(S.tag.ferries[i].price)]);
      const tollRows = S.noTag.tolls.map((x, i) => {
        const note = x.hourRule ? (lang === 'nb' ? 'timesregel' : 'hour rule')
          : [x.rush && (lang === 'nb' ? 'rushtid' : 'rush hour'), x.estimate && (lang === 'nb' ? 'anslag' : 'estimate')].filter(Boolean).join(', ');
        return [`${esc(x.name)}<span class="g-detail">${clock(lang, x.clock)}${note ? ` · ${note}` : ''}</span>`, kr(x.price), kr(S.tag.tolls[i].price)];
      });
      const ferryPeriod = (p) => `${p.name}: ${longDate(lang, p.validFrom)} – ${longDate(lang, dayBefore(p.validTo))}`;
      const toll = S.ferryPeriods.find((p) => p.tollShare > 0);
      const table = S.tables[0];
      const hourMin = table.hourRule?.minutes ?? 60;
      const rushText = (sep) => table.rush.map(([a, b]) => `${clock(lang, a)}${sep}${clock(lang, b)}`).join(lang === 'nb' ? ' og ' : ' and ');
      const rcRows = (rc, L) => [
        [L.fuel, fuelLine, krRound(rc.parts.fuel), 'fuel'],
        [L.tyres, '', krRound(rc.parts.tyres), 'tyres'],
        [L.wear, '', krRound(rc.parts.wear), 'wear'],
        [L.ferries, S.noTag.ferries.map((f) => f.name).join(', '), krRound(rc.extras.ferries), 'extras'],
        [L.tolls, '', krRound(rc.extras.tolls), 'extras'],
      ];
      if (lang === 'nb') {
        const L = { fuel: 'Drivstoff', tyres: 'Dekk', wear: 'Slitasje og service', ferries: 'Ferjer', tolls: 'Bompenger' };
        return {
          title: 'Hva koster det å kjøre fra Stavanger til Bergen? | Tursum',
          description: `Stavanger–Bergen med bil: to ferjer, bompenger, drivstoff og slitasje. ${krRound(n.total)} én vei med en dieselbil, ${krRound(g.total)} med AutoPASS-brikke. Hele regnestykket.`,
          h1: 'Hva koster det å kjøre fra Stavanger til Bergen?',
          lede: `Med en dieselstasjonsvogn fra 2006 kostet turen ${krRound(n.total)} én vei. Drivstoffet var bare ${krRound(n.parts.fuel)} av det: resten er to ferjer, bompenger i Bergen og det turen sliter på bilen.`,
          body: `${panel({ label: 'Stavanger → Bergen, én vei, uten brikke', amount: krRound(n.total), line: `${num(n.energyRatio, 1)}× det du betaler på pumpen (${krRound(n.parts.fuel)})`, sub: `${km(S.drivenKm, 1)} kjørt · ${km(S.sailedKm, 1)} med ferje` })}
${cta(calcHref(S.link('nb')), 'Regn ut turen med din bil og dagens priser')}
<section aria-labelledby="receipt">
  <h2 id="receipt">Hva pengene går til</h2>
  <p>Bilen er en dieselstasjonsvogn fra 2006 som bruker ${num(S.consumption, 1)} liter per 100 km, med dieselpris fra SSB for ${sourceDate('nb', S.fuelPrice.date)}. Dekk og slitasje er det turen bruker av dekk, bremser, olje, filtre, registerreim og clutch for denne bilen, regnet per kjørte kilometer med verkstedpris for arbeidet.</p>
  ${receiptTable({ caption: 'Kvittering for turen, uten AutoPASS-brikke', rows: rcRows(n, L), total: ['Totalt', krRound(n.total)], cols: ['Post', 'Beløp'] })}
  <p>Faste kostnader som forsikring og verditap er ikke med: dem betaler du enten du kjører eller ikke. Kalkulatoren viser dem ved siden av, aldri i summen.</p>
</section>
<section aria-labelledby="ferries">
  <h2 id="ferries">To ferjer på E39</h2>
  <p>E39 krysser to fjorder: ${S.noTag.ferries[0].name} og ${S.noTag.ferries[1].name}. Prisene er AutoPASS-prisene for personbil under 5 meter (takstgruppe AP1).${toll ? ` Billetten på ${toll.name} har ${kr(toll.tollShare)} bompenger bakt inn; den delen får ingen brikkerabatt.` : ''}</p>
  ${compareTable({ caption: 'Ferjepriser, personbil', head: ['Samband', 'Uten brikke', 'Med brikke'], rows: [...ferryRows, ['Sum', kr(n.extras.ferries), kr(g.extras.ferries)]], sum: true })}
  <p>Prisene gjaldt i disse periodene: ${S.ferryPeriods.map(ferryPeriod).join('; ')}.</p>
</section>
<section aria-labelledby="driven">
  <h2 id="driven">Kjørte kilometer, ikke rutekilometer</h2>
  <p>Ruten er ${km(S.routeKm, 1)} lang, men ${km(S.sailedKm, 1)} av den er på ferje. På ferja bruker ikke bilen drivstoff, dekk eller bremser, så alt som regnes per kilometer, regnes bare på de ${km(S.drivenKm, 1)} du kjører selv. Teller man ferjestrekningen som kjøring, blir turen ${krRound(S.asDriven)} i stedet for ${krRound(n.total)}.</p>
</section>
<section aria-labelledby="tolls">
  <h2 id="tolls">Bompenger i Bergen, og timesregelen</h2>
  <p>Med avreise kl. ${clock('nb', F.dep.slice(11, 16))} kommer du inn i Bergen i ettermiddagsrushet. Rushtid er kl. ${rushText('–')} på hverdager, og da koster stasjonene som er merket for det, mer. I ${esc(table.name)} betaler du bare for den dyreste passeringen innenfor ${hourMin} minutter; de andre koster ingenting.</p>
  ${compareTable({ caption: 'Bompasseringer, personbil', head: ['Bomstasjon', 'Uten brikke', 'Med brikke'], rows: [...tollRows, ['Sum', kr(n.extras.tolls), kr(g.extras.tolls)]], sum: true })}
  <p>Prisene i Bergen er takstene til ${esc(table.operator)} for ${esc(table.name)} fra ${longDate('nb', table.validFrom)}${table.validTo ? ` til ${longDate('nb', table.validTo)}` : ''}. En stasjon merket «anslag» har ingen egen pristabell hos oss; prisen er takstene Statens vegvesen har registrert.</p>
</section>
<section aria-labelledby="tag">
  <h2 id="tag">Hva en AutoPASS-brikke endrer</h2>
  <p>Med AutoPASS-brikke og avtale får du ${pct(tollsSave, 'nb')} rabatt på bompengene her${ferrySave != null ? ` og ${pct(ferrySave, 'nb')} på ferjebilletten, utenom bompengedelen` : ' og rabatt på ferjebilletten'}. På denne turen blir bompengene ${kr(g.extras.tolls)} i stedet for ${kr(n.extras.tolls)}, ferjene ${kr(g.extras.ferries)} i stedet for ${kr(n.extras.ferries)}, og hele turen ${krRound(g.total)}: ${krRound(n.total - g.total)} mindre. Huk av for brikken i kalkulatoren, så regner den med brikkeprisene.</p>
</section>
${methodNote('nb', `<p>Tallene gjelder en avreise ${departure('nb', F.dep)}, med bom- og ferjeprisene som gjaldt da og dieselprisen over. Ruten er hentet fra Valhalla (OpenStreetMap) og lagret, så tallene kan regnes ut på nytt av hvem som helst. Kalkulatoren bruker dagens priser og ruten du velger, så tallene der kan avvike.</p>`)}`,
        };
      }
      const L = { fuel: 'Fuel', tyres: 'Tyres', wear: 'Wear and servicing', ferries: 'Ferries', tolls: 'Tolls' };
      return {
        title: 'What does it cost to drive from Stavanger to Bergen? | Tursum',
        description: `Stavanger to Bergen by car: two ferries, tolls, fuel and wear. ${krRound(n.total)} one way in a diesel car, ${krRound(g.total)} with an AutoPASS tag. The whole sum.`,
        h1: 'What does it cost to drive from Stavanger to Bergen?',
        lede: `In a 2006 diesel estate, the trip cost ${krRound(n.total)} one way. Fuel was only ${krRound(n.parts.fuel)} of it: the rest is two ferries, tolls in Bergen and what the trip wears on the car.`,
        body: `${panel({ label: 'Stavanger → Bergen, one way, no tag', amount: krRound(n.total), line: `${num(n.energyRatio, 1)}× what you pay at the pump (${krRound(n.parts.fuel)})`, sub: `${km(S.drivenKm, 1)} driven · ${km(S.sailedKm, 1)} by ferry` })}
${cta(calcHref(S.link('en')), 'Work out the trip with your car and today’s prices')}
<section aria-labelledby="receipt">
  <h2 id="receipt">Where the money goes</h2>
  <p>The car is a 2006 diesel estate using ${num(S.consumption, 1)} litres per 100 km, with Statistics Norway’s diesel price for ${sourceDate('en', S.fuelPrice.date)}. Tyres and wear are what the trip uses up of tyres, brakes, oil, filters, timing belt and clutch for this car, per km driven, with a workshop rate for the labour.</p>
  ${receiptTable({ caption: 'Receipt for the trip, no AutoPASS tag', rows: rcRows(n, L), total: ['Total', krRound(n.total)], cols: ['Item', 'Amount'] })}
  <p>Fixed costs such as insurance and depreciation are not included: you pay them whether you drive or not. The calculator shows them beside the total, never in it.</p>
</section>
<section aria-labelledby="ferries">
  <h2 id="ferries">Two ferries on the E39</h2>
  <p>The E39 crosses two fjords: ${S.noTag.ferries[0].name} and ${S.noTag.ferries[1].name}. The prices are AutoPASS’s for a car under 5 metres (fare group AP1).${toll ? ` The ${toll.name} ticket has ${kr(toll.tollShare)} of road toll built in; that part gets no tag discount.` : ''}</p>
  ${compareTable({ caption: 'Ferry prices, car', head: ['Crossing', 'No tag', 'With tag'], rows: [...ferryRows, ['Total', kr(n.extras.ferries), kr(g.extras.ferries)]], sum: true })}
  <p>The prices applied in these periods: ${S.ferryPeriods.map(ferryPeriod).join('; ')}.</p>
</section>
<section aria-labelledby="driven">
  <h2 id="driven">Kilometres driven, not route kilometres</h2>
  <p>The route is ${km(S.routeKm, 1)} long, but ${km(S.sailedKm, 1)} of it is on a ferry. On board, the car uses no fuel, tyres or brakes, so everything counted per km is counted only on the ${km(S.drivenKm, 1)} you drive. Count the sea as driving and the trip comes to ${krRound(S.asDriven)} instead of ${krRound(n.total)}.</p>
</section>
<section aria-labelledby="tolls">
  <h2 id="tolls">Tolls in Bergen, and the hour rule</h2>
  <p>Leaving at ${F.dep.slice(11, 16)}, you reach Bergen in the afternoon rush. Rush hours are ${rushText('–')} on weekdays, when the toll points marked for it cost more. In ${esc(table.name)} you pay only for the dearest passing within ${hourMin} minutes; the others are free.</p>
  ${compareTable({ caption: 'Toll passings, car', head: ['Toll point', 'No tag', 'With tag'], rows: [...tollRows, ['Total', kr(n.extras.tolls), kr(g.extras.tolls)]], sum: true })}
  <p>Bergen’s prices are the rates of ${esc(table.operator)} for ${esc(table.name)} from ${longDate('en', table.validFrom)}${table.validTo ? ` to ${longDate('en', table.validTo)}` : ''}. A toll point marked “estimate” has no price table of ours; its price is the rate the Norwegian Public Roads Administration records.</p>
</section>
<section aria-labelledby="tag">
  <h2 id="tag">What an AutoPASS tag changes</h2>
  <p>With an AutoPASS tag and an agreement you get ${pct(tollsSave, 'en')} off the tolls here${ferrySave != null ? ` and ${pct(ferrySave, 'en')} off the ferry fare, its toll part aside` : ' and a discount on the ferry fare'}. On this trip the tolls come to ${kr(g.extras.tolls)} instead of ${kr(n.extras.tolls)}, the ferries ${kr(g.extras.ferries)} instead of ${kr(n.extras.ferries)}, and the whole trip ${krRound(g.total)}: ${krRound(n.total - g.total)} less. Tick the tag box in the calculator and it uses the tag prices.</p>
</section>
${methodNote('en', `<p>The figures are for a departure on ${departure('en', F.dep)}, at that day’s toll and ferry prices and the diesel price above. The route comes from Valhalla (OpenStreetMap) and is stored, so anyone can work the figures out again. The calculator uses today’s prices and the route you choose, so its figures may differ.</p>`)}`,
      };
    },
  },
  {
    id: 'split',
    slug: { nb: 'dele-utgifter-biltur', en: 'split-car-trip-costs' },
    render(lang, F) {
      const G = F.group;
      const ex = G.expenses;
      const ww = G.withWear;
      const wd = G.withoutDriver;
      useLang(lang);
      const message = shareText(ex, { pt: '' });
      const fuel = krRound(ex.parts.fuel);
      const copy = lang === 'nb' ? 'Kopier meldingen' : 'Copy the message';
      const copied = lang === 'nb' ? 'Kopiert' : 'Copied';
      const msg = `<figure class="g-message">
  <blockquote id="group-message"><p>${esc(message)}</p></blockquote>
  <button type="button" class="g-copy" data-copy="group-message" data-done="${copied}">${copy}</button>
</figure>`;
      if (lang === 'nb') {
        return {
          title: 'Hvordan dele utgifter på biltur? | Tursum',
          description: `Del bilturen rettferdig: drivstoff, bom og ferje delt på alle i bilen, sjåføren medregnet. Stavanger–Bergen for fire: ${krRound(ex.perPerson.expenses)} hver, ${krRound(ww.perPerson.withWear)} med slitasje.`,
          h1: 'Hvordan dele utgifter på biltur?',
          lede: `Fire venner kjører fra Stavanger til Bergen. Utleggene er ${krRound(ex.total)}, altså ${krRound(ex.perPerson.expenses)} hver. Tar dere med det turen sliter på bilen, blir det ${krRound(ww.perPerson.withWear)} hver.`,
          body: `${panel({ label: 'Hver person betaler', amount: krRound(ex.perPerson.expenses), line: `Kun utlegg · ${G.people} personer, sjåføren medregnet`, sub: `Med dekk og slitasje: ${krRound(ww.perPerson.withWear)} per person (${krRound(ww.total)} i alt).` })}
${cta(calcHref(G.link('nb')), 'Del deres egen tur')}
<section aria-labelledby="two">
  <h2 id="two">To beløp, to spørsmål</h2>
  <p><strong>Kun utlegg</strong> er pengene som går ut på turen: drivstoff ${fuel}, bompenger ${krRound(ex.extras.tolls)} og ferje ${krRound(ex.extras.ferries)}, til sammen ${krRound(ex.total)}. Det er det minste dere bør dele, og det er utgangspunktet i kalkulatoren.</p>
  <p><strong>Med dekk og slitasje</strong> legger til det turen bruker av bilen: dekk ${krRound(ww.parts.tyres)} og slitasje og service ${krRound(ww.parts.wear)}. Det er penger eieren betaler senere, hos dekkhotellet og på verkstedet. Låner dere bilen av noen, eller kjører én av dere sin egen bil langt, er det rettferdig å ta det med.</p>
  ${compareTable({ caption: `Stavanger–Bergen, én vei, ${G.people} personer`, head: ['', 'I alt', 'Per person'], rows: [['Kun utlegg', krRound(ex.total), krRound(ex.perPerson.expenses)], ['Med dekk og slitasje', krRound(ww.total), krRound(ww.perPerson.withWear)]] })}
  <p>Forsikring, verditap og andre faste kostnader er ikke med i noen av dem. De betales uansett om turen blir noe av, så de hører ikke hjemme i et spleiselag.</p>
</section>
<section aria-labelledby="driver">
  <h2 id="driver">Hvorfor sjåføren teller</h2>
  <p>Sjåføren skal også til Bergen. Deler dere bare på de tre passasjerene, betaler de ${krRound(wd.perPerson.expenses)} hver, og sjåføren reiser gratis i sin egen bil. Kalkulatoren deler derfor på alle i bilen, sjåføren medregnet. Kjører noen bare for å hjelpe de andre, kan dere sette antallet til dem som skal dele.</p>
</section>
<section aria-labelledby="message">
  <h2 id="message">En melding til gruppechatten</h2>
  <p>Kalkulatoren lager en tekst dere kan lime inn i chatten. For denne turen ser den slik ut:</p>
  ${msg}
  <p>Meldingen nevner verken adresser eller registreringsnummer. Lenken fra kalkulatoren tar med byen, ikke gateadressen, med mindre du selv krysser av for å ta med stedene.</p>
</section>
${methodNote('nb', `<p>Tallene er turen fra <a href="../stavanger-bergen/">guiden om Stavanger–Bergen</a>: en dieselstasjonsvogn fra 2006, én vei uten brikke, avreise ${departure('nb', F.dep)}, med bom- og ferjeprisene som gjaldt da.</p>`)}`,
        };
      }
      return {
        title: 'How to split the costs of a car trip | Tursum',
        description: `Split a road trip fairly: fuel, tolls and ferries shared by everyone in the car, driver included. Stavanger to Bergen for four: ${krRound(ex.perPerson.expenses)} each, ${krRound(ww.perPerson.withWear)} with wear.`,
        h1: 'How to split the costs of a car trip',
        lede: `Four friends drive from Stavanger to Bergen. The expenses come to ${krRound(ex.total)}, so ${krRound(ex.perPerson.expenses)} each. Count what the trip wears on the car too, and it is ${krRound(ww.perPerson.withWear)} each.`,
        body: `${panel({ label: 'Each person pays', amount: krRound(ex.perPerson.expenses), line: `Expenses only · ${G.people} people, including the driver`, sub: `With tyres and wear: ${krRound(ww.perPerson.withWear)} per person (${krRound(ww.total)} in all).` })}
${cta(calcHref(G.link('en')), 'Split your own trip')}
<section aria-labelledby="two">
  <h2 id="two">Two amounts, two questions</h2>
  <p><strong>Expenses only</strong> is the money that goes out on the trip: fuel ${fuel}, tolls ${krRound(ex.extras.tolls)} and ferries ${krRound(ex.extras.ferries)}, ${krRound(ex.total)} in all. It is the least you should share, and the calculator starts there.</p>
  <p><strong>With tyres and wear</strong> adds what the trip uses up of the car: tyres ${krRound(ww.parts.tyres)} and wear and servicing ${krRound(ww.parts.wear)}. The owner pays that later, at the tyre shop and the workshop. If you borrow someone’s car, or one of you drives their own car a long way, it is fair to include it.</p>
  ${compareTable({ caption: `Stavanger to Bergen, one way, ${G.people} people`, head: ['', 'In all', 'Per person'], rows: [['Expenses only', krRound(ex.total), krRound(ex.perPerson.expenses)], ['With tyres and wear', krRound(ww.total), krRound(ww.perPerson.withWear)]] })}
  <p>Insurance, depreciation and other fixed costs are in neither. They are paid whether the trip happens or not, so they do not belong in a split.</p>
</section>
<section aria-labelledby="driver">
  <h2 id="driver">Why the driver counts</h2>
  <p>The driver is going to Bergen too. Split it between the three passengers only and they pay ${krRound(wd.perPerson.expenses)} each while the driver travels free in their own car. So the calculator divides by everyone in the car, the driver included. If someone drives only to help the others, set the number to the people who share.</p>
</section>
<section aria-labelledby="message">
  <h2 id="message">A message for the group chat</h2>
  <p>The calculator writes a text you can paste into the chat. For this trip it reads:</p>
  ${msg}
  <p>The message names no address and no number plate. The calculator’s link keeps the town, not the street address, unless you tick the box to include the places.</p>
</section>
${methodNote('en', `<p>The figures are the trip from the <a href="../stavanger-bergen/">Stavanger to Bergen guide</a>: a 2006 diesel estate, one way without a tag, leaving on ${departure('en', F.dep)}, at that day’s toll and ferry prices.</p>`)}`,
      };
    },
  },
  {
    id: 'ev-winter',
    slug: { nb: 'elbil-vinter', en: 'ev-winter-trip' },
    render(lang, F) {
      const E = F.ev;
      const s = E.seasons.summer;
      const w = E.seasons.winter;
      const car = `${E.car.make} ${E.car.model}`;
      const factor = (x) => num(x / E.car.officialKwh100, 2);
      const kwhP = (x) => `${money(x, 2)}/kWh`;
      const rows = (L) => [
        [L.kwh, `${num(s.kwh100, 1)}`, `${num(w.kwh100, 1)}`],
        [L.energy, `${num(s.kwh)} kWh`, `${num(w.kwh)} kWh`],
        [L.homeKm, km(s.homeKm), km(w.homeKm)],
        [L.fastKm, km(s.fastKm), km(w.fastKm)],
        [L.home, krRound(s.homeCost), krRound(w.homeCost)],
        [L.fast, krRound(s.fastCost), krRound(w.fastCost)],
        [L.total, krRound(s.cost), krRound(w.cost)],
      ];
      const sens = (L) => [
        [L.base, krRound(w.cost)],
        [L.fastLow(kwhP(E.elFast.low)), krRound(w.cost - w.fastCost + w.fastLow)],
        [L.fastHigh(kwhP(E.elFast.high)), krRound(w.cost - w.fastCost + w.fastHigh)],
        [L.homeHigh(kwhP(E.elHome.high)), krRound(w.cost - w.homeCost + w.homeHigh)],
        [L.start80, krRound(w.start80)],
        [L.allHome, krRound(w.allHome)],
        [L.allFast, krRound(w.allFast)],
      ];
      if (lang === 'nb') {
        return {
          title: 'Hva koster en elbiltur om vinteren? Hjemme mot hurtiglading | Tursum',
          description: `Oslo–Trondheim med elbil: ${krRound(s.cost)} i strøm om sommeren, ${krRound(w.cost)} om vinteren. Se hvorfor hurtiglading og kulde flytter prisen, og hvilke antakelser som teller.`,
          h1: 'Hva koster en elbiltur om vinteren?',
          lede: `En ${car} fra ${E.car.year} bruker strøm for ${krRound(s.cost)} fra Oslo til Trondheim om sommeren og ${krRound(w.cost)} om vinteren. Kulden gjør at bilen bruker mer strøm, men det som koster mest, er at mer av den kommer fra hurtigladeren.`,
          body: `${panel({ label: `Oslo → Trondheim med elbil, om vinteren`, amount: krRound(w.cost), line: `Om sommeren: ${krRound(s.cost)}`, sub: `${km(E.km, 1)} · strøm alene, uten bompenger` })}
${cta(calcHref(E.link('nb')), 'Regn ut turen med din elbil')}
<section aria-labelledby="cold">
  <h2 id="cold">Vinter betyr mer strøm</h2>
  <p>Bilens offisielle forbruk er ${num(E.car.officialKwh100, 1)} kWh per 100 km (WLTP). På veien bruker en elbil mer: vi regner med ${factor(s.kwh100)} ganger det offisielle om sommeren og ${factor(w.kwh100)} ganger om vinteren, når batteriet og kupeen skal varmes. Turen på ${km(E.km, 1)} trenger da ${num(s.kwh)} kWh om sommeren og ${num(w.kwh)} kWh om vinteren.</p>
</section>
<section aria-labelledby="where">
  <h2 id="where">Hjemme eller på hurtiglader</h2>
  <p>Strøm hjemme koster i snitt ${kwhP(E.elHome.value)} etter strømstøtte og Norgespris (SSB, ${sourceDate('nb', E.elHome.date)}). Hurtiglading koster rundt ${kwhP(E.elFast.value)}, midtverdien av seks operatørers drop-in-priser (sett ${longDate('nb', E.elFast.date)}). Det er ${num(E.elFast.value / E.elHome.value, 1)} ganger så dyrt.</p>
  <p>Bilen starter fulladet hjemme. Et fullt batteri er ${num(E.car.batteryKwh, 1)} kWh fra stikkontakten, og du kjører ned til ${pct(E.chargeReserve, 'nb')} før du lader. Om sommeren rekker det ${km(s.homeKm)}, og bare de siste ${km(s.fastKm)} går på hurtiglader. Om vinteren rekker det ${km(w.homeKm)}, og ${km(w.fastKm)} går på hurtiglader.</p>
  ${compareTable({ caption: `Oslo–Trondheim, ${car}, én vei`, head: ['', 'Sommer', 'Vinter'], rows: rows({ kwh: 'Forbruk, kWh/100 km', energy: 'Strøm til turen', homeKm: 'Kjørt på strøm hjemmefra', fastKm: 'Kjørt på hurtiglading', home: 'Strøm hjemme', fast: 'Hurtiglading', total: 'Strøm i alt' }), sum: true })}
  <p>Hjemmestrømmen koster det samme sommer og vinter: det er det samme fulle batteriet. Hele økningen kommer fra hurtigladeren.</p>
</section>
<section aria-labelledby="moves">
  <h2 id="moves">Hvilke antakelser flytter prisen</h2>
  <p>Vinterturen, med én antakelse endret om gangen:</p>
  ${compareTable({ caption: 'Vintertur, strøm i alt', head: ['Antakelse', 'Strøm i alt'], rows: sens({ base: 'Som over', fastLow: (p) => `Billigste hurtiglader (${p})`, fastHigh: (p) => `Dyreste hurtiglader (${p})`, homeHigh: (p) => `Strøm hjemme uten støtte (${p})`, start80: `Starter med ${pct(E.chargeStartLow, 'nb')} batteri`, allHome: 'Alt fra stikkontakten hjemme', allFast: 'Alt fra hurtiglader' }) })}
  <p>Til sammenligning bruker en dieselstasjonsvogn fra 2006 drivstoff for ${krRound(E.diesel)} på samme tur. Bompenger kommer i tillegg for begge; elbiler betaler lavere takster, og kalkulatoren regner dem ut for ruten du velger.</p>
</section>
${methodNote('nb', `<p>Bilen er en ${car} fra ${E.car.year}, i versjonen som er mest registrert i det nederlandske kjøretøyregisteret (RDW), som bilvelgeren bygger på, med offisielt forbruk og rekkevidde derfra. Turen er Oslo S–Torvet i Trondheim (${km(E.km, 1)}), hentet fra Valhalla (OpenStreetMap) og lagret. Strømprisene er de nyeste kalkulatoren har, med datoene over. I kalkulatoren følger sommer og vinter datoen du reiser, og du kan bytte selv.</p>`)}`,
        };
      }
      return {
        title: 'EV road trip cost in winter: home vs fast charging | Tursum',
        description: `Oslo to Trondheim by electric car: ${krRound(s.cost)} of electricity in summer, ${krRound(w.cost)} in winter. Why fast charging and the cold move the price, and which assumptions matter.`,
        h1: 'What does an electric car trip cost in winter?',
        lede: `A ${E.car.year} ${car} uses ${krRound(s.cost)} of electricity from Oslo to Trondheim in summer and ${krRound(w.cost)} in winter. The cold makes the car use more, but what costs most is that more of it comes from fast chargers.`,
        body: `${panel({ label: 'Oslo → Trondheim by electric car, in winter', amount: krRound(w.cost), line: `In summer: ${krRound(s.cost)}`, sub: `${km(E.km, 1)} · electricity only, no tolls` })}
${cta(calcHref(E.link('en')), 'Work out the trip with your electric car')}
<section aria-labelledby="cold">
  <h2 id="cold">Winter means more electricity</h2>
  <p>The car’s official use is ${num(E.car.officialKwh100, 1)} kWh per 100 km (WLTP). On the road an electric car uses more: we count ${factor(s.kwh100)} times the official figure in summer and ${factor(w.kwh100)} times in winter, when the battery and the cabin need heating. The ${km(E.km, 1)} trip then needs ${num(s.kwh)} kWh in summer and ${num(w.kwh)} kWh in winter.</p>
</section>
<section aria-labelledby="where">
  <h2 id="where">At home or at a fast charger</h2>
  <p>Electricity at home costs ${kwhP(E.elHome.value)} on average after the government’s support (Statistics Norway, ${sourceDate('en', E.elHome.date)}). Fast charging costs about ${kwhP(E.elFast.value)}, the middle of six operators’ drop-in prices (seen ${longDate('en', E.elFast.date)}). That is ${num(E.elFast.value / E.elHome.value, 1)} times as much.</p>
  <p>The car leaves home full. A full battery is ${num(E.car.batteryKwh, 1)} kWh from the socket, and you drive down to ${pct(E.chargeReserve, 'en')} before charging. In summer that covers ${km(s.homeKm)}, and only the last ${km(s.fastKm)} run on fast charging. In winter it covers ${km(w.homeKm)}, and ${km(w.fastKm)} run on fast charging.</p>
  ${compareTable({ caption: `Oslo to Trondheim, ${car}, one way`, head: ['', 'Summer', 'Winter'], rows: rows({ kwh: 'Use, kWh/100 km', energy: 'Electricity for the trip', homeKm: 'Driven on power from home', fastKm: 'Driven on fast charging', home: 'Electricity at home', fast: 'Fast charging', total: 'Electricity in all' }), sum: true })}
  <p>The power from home costs the same in summer and winter: it is the same full battery. The whole rise comes from the fast charger.</p>
</section>
<section aria-labelledby="moves">
  <h2 id="moves">Which assumptions move the price</h2>
  <p>The winter trip, with one assumption changed at a time:</p>
  ${compareTable({ caption: 'Winter trip, electricity in all', head: ['Assumption', 'Electricity in all'], rows: sens({ base: 'As above', fastLow: (p) => `Cheapest fast charger (${p})`, fastHigh: (p) => `Dearest fast charger (${p})`, homeHigh: (p) => `Home power without support (${p})`, start80: `Leaving with ${pct(E.chargeStartLow, 'en')} battery`, allHome: 'All from the socket at home', allFast: 'All from fast chargers' }) })}
  <p>For comparison, a 2006 diesel estate uses ${krRound(E.diesel)} of fuel on the same trip. Tolls come on top for both; electric cars pay lower rates, and the calculator works them out for the route you choose.</p>
</section>
${methodNote('en', `<p>The car is a ${E.car.year} ${car}, in the version most registered in the Dutch vehicle register (RDW), which the car picker is built from, with the official use and range from there. The trip is Oslo S to Torvet in Trondheim (${km(E.km, 1)}), from Valhalla (OpenStreetMap), stored. The electricity prices are the calculator’s latest, with the dates above. In the calculator, summer and winter follow the date you travel, and you can switch.</p>`)}`,
      };
    },
  },
];

/** A guide's page path from the site root, e.g. 'guide/stavanger-bergen/' or 'en/guide/split-car-trip-costs/'. */
export const guidePath = (g, lang) => `${lang === 'nb' ? '' : `${lang}/`}guide/${g.slug[lang]}/`;
