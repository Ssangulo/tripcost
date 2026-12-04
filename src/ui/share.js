// Share dialog: a preview of the trip card plus three ways out: the device's share sheet
// (image + text + link where supported), copy link, download image.

import { drawTripCard, loadCardFonts } from './card.js';

let dlg, img, linkField, status, nativeBtn, copyBtn, dlBtn, titleEl, closeBtn;
let current = null; // { blob, objectUrl, opts }

const CLOSE = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

function build() {
  dlg = document.createElement('dialog');
  dlg.className = 'share';
  dlg.innerHTML = `
    <div class="share-head">
      <h2 class="share-title" id="share-title"></h2>
      <button type="button" class="icon-btn share-close">${CLOSE}</button>
    </div>
    <img class="share-preview" alt="" width="1200" height="630">
    <div class="share-link"><input type="text" readonly spellcheck="false"></div>
    <div class="share-actions">
      <button type="button" class="btn btn-primary" data-act="native"></button>
      <button type="button" class="btn" data-act="copy"></button>
      <button type="button" class="btn" data-act="download"></button>
    </div>
    <p class="share-status" role="status"></p>`;
  dlg.setAttribute('aria-labelledby', 'share-title');
  document.body.append(dlg);
  titleEl = dlg.querySelector('.share-title');
  closeBtn = dlg.querySelector('.share-close');
  img = dlg.querySelector('.share-preview');
  linkField = dlg.querySelector('.share-link input');
  status = dlg.querySelector('.share-status');
  nativeBtn = dlg.querySelector('[data-act="native"]');
  copyBtn = dlg.querySelector('[data-act="copy"]');
  dlBtn = dlg.querySelector('[data-act="download"]');

  closeBtn.addEventListener('click', () => dlg.close());
  // Click on the backdrop closes; clicks inside the box don't.
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => {
    if (current?.objectUrl) URL.revokeObjectURL(current.objectUrl);
    current = null;
  });
  linkField.addEventListener('focus', () => linkField.select());

  nativeBtn.addEventListener('click', async () => {
    const { opts, blob } = current;
    const file = new File([blob], opts.filename, { type: 'image/png' });
    const text = `${opts.text}\n${opts.url}`;
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: opts.title, text });
      else await navigator.share({ title: opts.title, text: opts.text, url: opts.url });
    } catch (err) {
      if (err?.name !== 'AbortError') status.textContent = opts.labels.failed;
    }
  });
  copyBtn.addEventListener('click', async () => {
    const { opts } = current;
    try {
      await navigator.clipboard.writeText(`${opts.text}\n${opts.url}`);
      status.textContent = opts.labels.copied;
    } catch {
      linkField.focus();
      status.textContent = opts.labels.copyFailed;
    }
  });
  dlBtn.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = current.objectUrl;
    a.download = current.opts.filename;
    a.click();
  });
}

/**
 * opts = { title, text, url, filename, card (drawTripCard data),
 *          labels: { heading, native, copy, download, close, copied, copyFailed, failed } }
 */
export async function openShare(opts) {
  if (!dlg) build();
  const L = opts.labels;
  titleEl.textContent = L.heading;
  closeBtn.setAttribute('aria-label', L.close);
  nativeBtn.textContent = L.native;
  copyBtn.textContent = L.copy;
  dlBtn.textContent = L.download;
  nativeBtn.hidden = !navigator.share;
  copyBtn.classList.toggle('btn-primary', !navigator.share);
  linkField.value = opts.url;
  status.textContent = '';
  img.alt = opts.text;

  await loadCardFonts();
  const canvas = drawTripCard(document.createElement('canvas'), opts.card);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (current?.objectUrl) URL.revokeObjectURL(current.objectUrl);
  current = { blob, objectUrl: URL.createObjectURL(blob), opts };
  img.src = current.objectUrl;
  if (!dlg.open) dlg.showModal();
  (nativeBtn.hidden ? copyBtn : nativeBtn).focus();
}
