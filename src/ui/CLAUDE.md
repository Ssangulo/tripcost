# src/ui/: the page

One job: show the model's result; no maths and no numbers here (defaults come from `data/`).

## Rules
- Design rules: `DESIGN.md`. Use the installed `frontend-design` plugin for UI work.
- No method/sources text in the UI (D-025); the exceptions are the map attribution line (D-034),
  the "Vehicle data: Statens vegvesen" line under a looked-up car (D-100) and the tiny "Entur"
  footnote under ferry departures (D-158).
- A badge's explanation comes from `notes.js` + the `src.*` strings (D-162), never from a node's `source.text`,
  which is the project's own record. A new input or source kind needs its string in all three languages.
- The reference car is never named in the UI or share card (D-068); `tests/carname.test.js` checks it.
- Every string in `src/i18n/en.json`, `nb.json` and `es.json` (D-009); a test keeps the keys in sync.
- URL state keys are part of the contract (D-081); old links must keep working.
- The page's language is its path: `/` Bokmål, `/en/`, `/es/` (D-138, T9). The three pages are written by
  `node scripts/pages.mjs` from `scripts/page.template.html` + `src/i18n`; never edit `index.html` by hand.
  Fetch project files through `asset()` (`paths.js`), never a path relative to the page.
- Guide pages (T10, D-140, D-153): `guide/<slug>/` and `en/guide/<slug>/`, also written by `pages.mjs`
  (`scripts/guide.template.html`, words and figures in `scripts/guides/`); styles `guide.css`, script
  `guide.js` (copy button, counter). The calculator does not link to them while `SHOW_GUIDES` is off (D-169). Their method text is allowed there (D-140), never in the app.

## Browser checks
- Plain pages: playwright-core (not in the repo) driving `~/.cache/ms-playwright/chromium-1134`
  with `--no-sandbox --disable-gpu --disable-dev-shm-usage`, `waitUntil: 'domcontentloaded'`.
- With a real map: headless Chromium needs Xvfb (WebGL via SwiftShader); the R3 "done" section of
  `docs/_archive/route-R0-R3.md` lists what was checked. Xvfb is not installed in any env (the copy
  in `~/miniforge3/pkgs` has a placeholder xkbcomp path): `conda create -y -p <scratchpad>/xenv -c
  conda-forge --override-channels xorg-xvfb-server xkbcomp xkeyboard-config`, run
  `xenv/bin/Xvfb :97 -screen 0 1400x1000x24 -nolisten tcp`, launch Chromium headed with
  `DISPLAY=:97` and `--use-angle=swiftshader --enable-unsafe-swiftshader` (V7, 2026-12-16).
- Blocking outside services with `context.route`: anchor the pattern to the host
  (`/^https:\/\/[^/]*photon\.komoot/`); a bare `photon` or `kartverket` also matches our own
  `src/route/*.js` modules and the page never boots (T7). First visit = no query (the path sets the
  language, a browser `locale` changes nothing); any `?lang=` link opens the reference car (`carOfQuery`).
- Pages: `/`, `/en/`, `/es/`; an old `?lang=en|es` link at `/` is sent to its page. The old project path:
  serve a scratch folder holding a symlink `tripcost` → the repo and open `/tripcost/en/` (T9).
- Check en/nb/es, light/dark and a phone width. Phone shots: `isMobile: true, hasTouch: true` (headed
  Chromium otherwise draws a 15 px scrollbar that hides overflow); overflow = `scrollWidth >
  clientWidth`, also at 320 px in Spanish (the longest strings). The map loads only when scrolled
  into view (IntersectionObserver), so scroll to `.map-wrap` before a phone shot of it.
- Accessibility: axe-core 4 injected with `page.addScriptTag`, tags wcag2a/aa + wcag21a/aa, every
  `<details>` opened first. Install it and playwright-core together in one scratch folder
  (`npm install playwright-core@1.46.1 axe-core@4`); an `npm install` in a folder with no
  `package.json` prunes packages it did not install (V9, 2026-12-16).

Do NOT load: `vendor/maplibre/`, `og.png`.
