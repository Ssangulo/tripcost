// Measuring use (D-141), prepared in Tursum T9 and turned on in T11: a cookieless counter
// (GoatCounter) that gets the page's path without its query and a few named events. It never sends
// places, plates, coordinates or prices: the query (where a trip lives) is never read here, and an
// event is one of the fixed names below.
//
// Off while COUNTER is null. T11 sets it to the GoatCounter site's count endpoint, e.g.
// 'https://<code>.goatcounter.com/count', after checking the endpoint's parameters against
// GoatCounter's documentation (p = path, t = title, r = referrer, e = event).
// Checked in T11 (2026-12-21, goatcounter.com/help/pixel, /help/events and count.js): p is the path or
// the event name (an event name must not start with '/'), e=true marks an event, r the referrer, rnd is
// ignored (a cache buster); count.js itself sends with navigator.sendBeacon (falls back to an image).
// We send no t (title) and no q (query). Like count.js, nothing is counted from a local or private host.

export const COUNTER = null;

/** The only events that are counted: a route planned, a plate looked up, the share dialog opened. */
export const EVENTS = ['route', 'plate', 'share', 'share-group'];

/** The count request for a page path or an event, or null when nothing may be sent. Pure, for tests. */
export function countUrl(endpoint, { path, event, referrer = '', origin = '' }) {
  if (!endpoint) return null;
  const u = new URL(endpoint);
  if (event) {
    if (!EVENTS.includes(event)) return null;
    u.searchParams.set('p', event);
    u.searchParams.set('e', 'true');
  } else {
    u.searchParams.set('p', String(path).split(/[?#]/)[0]); // the path only: a trip lives in the query
    // Where the visit came from, by site only (a search engine, a chat app); never its path or query.
    let from = '';
    try { from = referrer ? new URL(referrer).origin : ''; } catch {}
    if (from && from !== origin) u.searchParams.set('r', from);
  }
  u.searchParams.set('rnd', Math.random().toString(36).slice(2, 8)); // no cached answer
  return u.href;
}

/** Local and private hosts, never counted (count.js skips the same ones). */
export const isLocal = (host) => /(localhost$|^127\.|^10\.|^172\.(1[6-9]|2[0-9]|3[0-1])\.|^192\.168\.|^0\.0\.0\.0$|^\[?::1\]?$)/.test(String(host));

function send(url) {
  if (!url || isLocal(location.hostname)) return;
  try { navigator.sendBeacon?.(url) || fetch(url, { mode: 'no-cors', keepalive: true }); } catch {}
}

/** The page view: path only, once per load. */
export const countPage = () => send(countUrl(COUNTER, { path: location.pathname, referrer: document.referrer, origin: location.origin }));

/** A named event (EVENTS); anything else is dropped. */
export const countEvent = (name) => send(countUrl(COUNTER, { event: name }));
