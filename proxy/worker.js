// Cloudflare Worker: Norwegian plate lookup for the calculator (D-091, docs/CAR_PLAN.md).
// GET /no/<plate> → Statens vegvesen technical data, trimmed (proxy/trim.js).
// Keeps the API key secret (Worker secret VEGVESEN_KEY), answers only the allowed origins,
// limits lookups per IP, and stores and logs nothing.
import { normalisePlate, trimVehicle } from './trim.js';

const API = 'https://akfell-datautlevering.atlas.vegvesen.no/enkeltoppslag/kjoretoydata';

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') ?? '';
    const allowed = String(env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors = allowed.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : null;
    const reply = (status, body) => new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(cors ?? {}) },
    });

    if (!cors) return reply(403, { error: 'origin' });
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    }
    if (req.method !== 'GET') return reply(405, { error: 'method' });

    const m = new URL(req.url).pathname.match(/^\/no\/([^/]+)$/);
    const plate = m ? normalisePlate(decodeURIComponent(m[1])) : null;
    if (!plate) return reply(400, { error: 'plate' });

    if (env.LIMITER) {
      const { success } = await env.LIMITER.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'unknown' });
      if (!success) return reply(429, { error: 'rate' });
    }
    if (!env.VEGVESEN_KEY) return reply(503, { error: 'unconfigured' });

    let r;
    try {
      r = await fetch(`${API}?kjennemerke=${encodeURIComponent(plate)}`, {
        headers: { 'SVV-Authorization': `Apikey ${env.VEGVESEN_KEY}`, Accept: 'application/json' },
      });
    } catch {
      return reply(502, { error: 'upstream' });
    }
    if (r.status === 429) return reply(503, { error: 'quota' });
    if (r.status === 404) return reply(404, { error: 'notFound' });
    if (!r.ok) return reply(502, { error: 'upstream', status: r.status });
    const car = trimVehicle(await r.json().catch(() => null));
    return car ? reply(200, car) : reply(404, { error: 'notFound' });
  },
};
