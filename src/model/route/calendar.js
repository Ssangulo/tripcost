// Calendar helpers for toll pricing: local Oslo time, Norwegian public holidays and the rush-hour
// exceptions that city toll tables use. Pure functions, no DOM, no fetch; run in browsers and Node.
//
// Dates are passed around as local Oslo calendar days, 'YYYY-MM-DD' strings ("ymd"), so no
// function here depends on the machine's own time zone.

const OSLO = 'Europe/Oslo';
let fmt = null; // Intl.DateTimeFormat is costly to build; one instance is reused.
const WEEKDAY = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/**
 * Local Europe/Oslo parts of an instant. DST-safe: the offset comes from the tz database via Intl.
 * Returns { ymd: 'YYYY-MM-DD', weekday: 1 (Mon) … 7 (Sun), hour, minute, minutes (since midnight) }.
 */
export function osloParts(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) throw new TypeError('osloParts: invalid date');
  fmt ||= new Intl.DateTimeFormat('en-GB', {
    timeZone: OSLO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const p = {};
  for (const { type, value } of fmt.formatToParts(d)) p[type] = value;
  const hour = Number(p.hour) % 24;
  const minute = Number(p.minute);
  return {
    ymd: `${p.year}-${p.month}-${p.day}`,
    weekday: WEEKDAY[p.weekday],
    hour,
    minute,
    minutes: hour * 60 + minute,
  };
}

const pad = (n) => String(n).padStart(2, '0');

/** Shift a 'YYYY-MM-DD' calendar day by n days (pure calendar arithmetic, no time zone). */
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Easter Sunday (Gregorian calendar, anonymous / Meeus–Jones–Butcher algorithm) as 'YYYY-MM-DD'. */
export function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

const holidayCache = new Map();

/**
 * Norwegian public holidays (offentlige høytidsdager, lov om 1. og 17. mai som høgtidsdager and
 * lov om helligdager og helligdagsfred) of a year, as sorted 'YYYY-MM-DD' strings: 1 Jan, Maundy
 * Thursday, Good Friday, Easter Sunday, Easter Monday, 1 May, 17 May, Ascension Day, Whit Sunday,
 * Whit Monday, 25 Dec, 26 Dec. Ordinary Sundays are not listed (rush rules are Mon–Fri anyway).
 */
export function norwegianPublicHolidays(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const easter = easterSunday(year);
  const list = [
    `${year}-01-01`,
    addDays(easter, -3), // Skjærtorsdag
    addDays(easter, -2), // Langfredag
    easter, // 1. påskedag
    addDays(easter, 1), // 2. påskedag
    `${year}-05-01`,
    `${year}-05-17`,
    addDays(easter, 39), // Kristi himmelfartsdag
    addDays(easter, 49), // 1. pinsedag
    addDays(easter, 50), // 2. pinsedag
    `${year}-12-25`,
    `${year}-12-26`,
  ].sort();
  holidayCache.set(year, list);
  return list;
}

/** True when the 'YYYY-MM-DD' day is a Norwegian public holiday. */
export function isNorwegianPublicHoliday(ymd) {
  return norwegianPublicHolidays(Number(ymd.slice(0, 4))).includes(ymd);
}

/** True on the Wednesday before Easter (onsdag før skjærtorsdag). */
export function isWednesdayBeforeEaster(ymd) {
  return ymd === addDays(easterSunday(Number(ymd.slice(0, 4))), -4);
}

/** The exception names city tables use in `rush.exceptions` (data/tolls/projects/*.json). */
export const RUSH_EXCEPTIONS = ['public-holidays', 'july', 'christmas-eve', 'new-years-eve', 'wednesday-before-easter'];

/**
 * True when any of the table's rush exceptions applies on the day. An unknown exception name throws,
 * so a new rule in the data can't be silently ignored.
 */
export function isRushException(ymd, exceptions = []) {
  for (const name of exceptions || []) {
    switch (name) {
      case 'public-holidays':
        if (isNorwegianPublicHoliday(ymd)) return true;
        break;
      case 'july':
        if (ymd.slice(5, 7) === '07') return true;
        break;
      case 'christmas-eve':
        if (ymd.slice(5) === '12-24') return true;
        break;
      case 'new-years-eve':
        if (ymd.slice(5) === '12-31') return true;
        break;
      case 'wednesday-before-easter':
        if (isWednesdayBeforeEaster(ymd)) return true;
        break;
      default:
        throw new Error(`isRushException: unknown exception "${name}"`);
    }
  }
  return false;
}

/** 'HH:MM' → minutes since midnight. */
export function hhmmToMinutes(s) {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

/**
 * True when `minutes` (since midnight, whole minutes) falls in one of the [["HH:MM","HH:MM"], …]
 * windows. endInclusive: true → the end minute itself counts (NVDB: "08:59" covers 08:59:59);
 * false → the end is exclusive (city tables: "09:00" means up to 08:59:59). A window whose end is
 * before its start wraps past midnight.
 */
export function inWindows(minutes, windows, { endInclusive = false } = {}) {
  for (const [from, to] of windows || []) {
    const a = hhmmToMinutes(from);
    const b = hhmmToMinutes(to);
    const beforeEnd = endInclusive ? minutes <= b : minutes < b;
    if (a <= b ? minutes >= a && beforeEnd : minutes >= a || beforeEnd) return true;
  }
  return false;
}
