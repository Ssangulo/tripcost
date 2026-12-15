# Plate lookup proxy (D-091)

A Cloudflare Worker that looks up a Norwegian plate in Statens vegvesen's technical-data API and
returns only the fields the calculator needs (`trim.js`).
- The API key is a Worker secret and never reaches the browser or this repo.
- Only the origins in `wrangler.toml` get an answer, at most 10 lookups per minute per IP.
- Nothing is stored or logged.

The site calls `GET https://tripcost-plate.tripcost.workers.dev/no/<plate>` (deployed 2026-12-11;
electric fields since 2026-12-15, EV_PLAN V4).
Tests: `tests/plate-proxy.test.js`, offline.

## One-time setup (Daniel)
1. **Vegvesen key:** save it in `~/.config/tripcost/vegvesen.key` (`chmod 600`), never in the repo.
2. **Cloudflare:**
   - create a free account at https://dash.cloudflare.com/sign-up;
   - then create an API token: My Profile → API Tokens → Create Token → template "Edit Cloudflare
     Workers" (choose your account; zone: all zones);
   - save it in `~/.config/tripcost/cloudflare.token` (`chmod 600`).
   - If the dashboard asks you to choose a `workers.dev` subdomain, pick one.

## Deploy (Claude can run this once both files exist)
```bash
cd proxy
export CLOUDFLARE_API_TOKEN="$(cat ~/.config/tripcost/cloudflare.token)"
npx -y wrangler@4 deploy
npx -y wrangler@4 secret put VEGVESEN_KEY < ~/.config/tripcost/vegvesen.key
```

## Check by hand
`node scripts/plate-check.mjs AB12345` calls Vegvesen directly with the key file and prints the
trimmed fields only.

## Before the plate field goes on the live page
Statens vegvesen must confirm by email that a public, non-commercial site may use the key this
way (docs/CAR_PLAN.md "Plate lookup (Norway)").
