// Share card: a 1200x630 image in the result panel's "pump display" style.
// Everything passed in is already formatted text; this module only draws.

export const CARD_W = 1200;
export const CARD_H = 630;

const C = {
  bg: '#1c2024',
  ink: '#f1f2f4',
  muted: '#a9adb4',
  faint: '#7d828b',
  line: 'rgba(255,255,255,0.12)',
};
const DISPLAY = "'Barlow Semi Condensed', 'Barlow', sans-serif";
const SANS = "'Barlow', system-ui, sans-serif";
const PAD = 72;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function brand(ctx, text) {
  // Mark: rounded square with the road glyph, as in the header.
  ctx.fillStyle = C.ink;
  rr(ctx, PAD, PAD - 30, 40, 40, 10);
  ctx.fill();
  ctx.strokeStyle = C.bg;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const x = PAD, y = PAD - 30, s = 40 / 24;
  const line = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x + x1 * s, y + y1 * s); ctx.lineTo(x + x2 * s, y + y2 * s); ctx.stroke(); };
  line(6, 17, 10, 7); line(18, 17, 14, 7); line(12, 8, 12, 10); line(12, 12, 12, 14); line(12, 16, 12, 17);
  ctx.fillStyle = C.ink;
  ctx.font = `600 32px ${SANS}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, PAD + 54, PAD + 1);
}

/** Load the faces the card uses; canvas does not trigger webfont loads by itself. */
export async function loadCardFonts() {
  if (!document.fonts?.load) return;
  await Promise.all([
    document.fonts.load(`600 100px ${DISPLAY}`),
    document.fonts.load(`600 30px ${SANS}`),
    document.fonts.load(`500 30px ${SANS}`),
    document.fonts.load(`400 30px ${SANS}`),
  ]);
}

/**
 * d = { brand, site, heading, total, thesis: {strong, rest}, parts: [{label, amount, share, color}], meta }
 */
/**
 * The largest size (whole px, down to `min`) at which `measure(size)` fits in `maxW`; a group's thesis
 * and a meta line with places can be long, above all in Spanish (T8).
 */
function fitSize(size, min, maxW, measure) {
  let s = size;
  while (s > min && measure(s) > maxW) s -= 1;
  return s;
}

export function drawTripCard(canvas, d) {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  brand(ctx, d.brand);

  // Heading + hero figure
  ctx.font = `500 30px ${SANS}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(d.heading, PAD, 178);
  ctx.font = `600 150px ${DISPLAY}`;
  ctx.fillStyle = C.ink;
  ctx.fillText(d.total, PAD - 4, 310);

  // Thesis: "1.7×" strong, rest regular; both shrink together to fit the card
  const width = (weight, size, text) => { ctx.font = `${weight} ${size}px ${SANS}`; return ctx.measureText(text).width; };
  const ts = fitSize(34, 22, CARD_W - 2 * PAD, (z) => width(600, z, d.thesis.strong) + 10 + width(400, z, d.thesis.rest));
  let x = PAD;
  ctx.font = `600 ${ts}px ${SANS}`;
  ctx.fillText(d.thesis.strong, x, 366);
  x += ctx.measureText(d.thesis.strong).width + 10;
  ctx.font = `400 ${ts}px ${SANS}`;
  ctx.fillText(d.thesis.rest, x, 366);

  // Segmented bar
  const barY = 404, barH = 34, gap = 3, w = CARD_W - 2 * PAD;
  const parts = d.parts.filter((p) => p.share > 0);
  const usable = w - gap * (parts.length - 1);
  x = PAD;
  for (const p of parts) {
    const pw = Math.max(4, usable * p.share);
    ctx.fillStyle = p.color;
    rr(ctx, x, barY, pw, barH, 5);
    ctx.fill();
    const pct = `${Math.round(p.share * 100)}%`;
    ctx.font = `600 18px ${SANS}`;
    if (ctx.measureText(pct).width + 20 < pw) {
      ctx.fillStyle = p.dark ? '#111113' : '#ffffff';
      ctx.fillText(pct, x + 10, barY + 24);
    }
    x += pw + gap;
  }

  // Legend with amounts, wrapping if needed
  x = PAD;
  let y = 492;
  for (const p of parts) {
    ctx.font = `400 24px ${SANS}`;
    const lw = ctx.measureText(p.label).width;
    ctx.font = `600 24px ${SANS}`;
    const aw = ctx.measureText(p.amount).width;
    const itemW = 22 + lw + 10 + aw;
    if (x + itemW > CARD_W - PAD) { x = PAD; y += 38; }
    ctx.fillStyle = p.color;
    rr(ctx, x, y - 15, 14, 14, 3);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.font = `400 24px ${SANS}`;
    ctx.fillText(p.label, x + 22, y);
    ctx.font = `600 24px ${SANS}`;
    ctx.fillText(p.amount, x + 22 + lw + 10, y);
    x += itemW + 34;
  }

  // Footer: trip facts left, site right
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, CARD_H - 84);
  ctx.lineTo(CARD_W - PAD, CARD_H - 84);
  ctx.stroke();
  ctx.font = `500 24px ${SANS}`;
  const siteW = ctx.measureText(d.site).width;
  const ms = fitSize(24, 17, CARD_W - 2 * PAD - siteW - 24, (z) => width(500, z, d.meta));
  ctx.font = `500 ${ms}px ${SANS}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(d.meta, PAD, CARD_H - 44);
  ctx.font = `500 24px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = C.faint;
  ctx.fillText(d.site, CARD_W - PAD, CARD_H - 44);
  ctx.textAlign = 'left';
  return canvas;
}

/** Generic card (no numbers) for link previews of the site itself. */
export function drawGenericCard(canvas, d) {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  brand(ctx, d.brand);
  ctx.fillStyle = C.ink;
  ctx.font = `600 104px ${DISPLAY}`;
  const words = d.title.split(' ');
  let line = '', y = 250;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > CARD_W - 2 * PAD - 120 && line) { ctx.fillText(line, PAD - 3, y); line = w; y += 104; }
    else line = test;
  }
  ctx.fillText(line, PAD - 3, y);
  ctx.font = `400 34px ${SANS}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(d.lede, PAD, y + 76);
  // The four component colours as a quiet signature bar
  const cols = ['#338ced', '#e76624', '#00a888', '#d28e05'];
  const shares = [0.56, 0.08, 0.3, 0.06];
  let x = PAD;
  const w = CARD_W - 2 * PAD - 9;
  shares.forEach((s, i) => { ctx.fillStyle = cols[i]; rr(ctx, x, CARD_H - 112, w * s, 16, 4); ctx.fill(); x += w * s + 3; });
  ctx.font = `500 24px ${SANS}`;
  ctx.fillStyle = C.faint;
  ctx.fillText(d.site, PAD, CARD_H - 52);
  return canvas;
}
