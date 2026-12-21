// Share dialog: a preview of the trip card plus three ways out: the device's share sheet
// (image + text + link where supported), copy link, download image.
// Private by default (Tursum T6, audit A12): the text and the image leave the places out unless the
// user ticks "Name the places"; the full text and link that will be sent are shown before sending.
// The link follows the same box (T8): unticked, a street address in it is cut to its town. With 2+
// people the text is the group-chat message and "Copy to group chat" leads (D-139).

import { drawTripCard, loadCardFonts } from './card.js';

let dlg, img, msgField, msgLabel, placesBox, placesRow, placesText, status, nativeBtn, copyBtn, dlBtn, titleEl, closeBtn;
let current = null; // { blob, objectUrl, opts, text, url }
let drawSeq = 0;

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
    <label class="check share-places"><input type="checkbox"><span class="check-box" aria-hidden="true"></span><span class="check-text"></span></label>
    <div class="share-link">
      <label class="share-msg-label" for="share-msg"></label>
      <textarea id="share-msg" readonly spellcheck="false" rows="3"></textarea>
    </div>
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
  msgField = dlg.querySelector('#share-msg');
  msgLabel = dlg.querySelector('.share-msg-label');
  placesRow = dlg.querySelector('.share-places');
  placesBox = placesRow.querySelector('input');
  placesText = placesRow.querySelector('span:last-child');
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
  msgField.addEventListener('focus', () => msgField.select());
  placesBox.addEventListener('change', () => { if (current) paint(current.opts, placesBox.checked); });

  nativeBtn.addEventListener('click', async () => {
    const { opts, blob } = current;
    const file = new File([blob], opts.filename, { type: 'image/png' });
    const text = `${current.text}\n${current.url}`;
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: opts.title, text });
      else await navigator.share({ title: opts.title, text: current.text, url: current.url });
    } catch (err) {
      if (err?.name !== 'AbortError') status.textContent = opts.labels.failed;
    }
  });
  copyBtn.addEventListener('click', async () => {
    const { opts } = current;
    try {
      await navigator.clipboard.writeText(`${current.text}\n${current.url}`);
      status.textContent = opts.labels.copied;
    } catch {
      msgField.focus();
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

/** The text box shows exactly what is sent: the text, then the full link (T6). */
function fitMessage() {
  msgField.style.height = 'auto';
  msgField.style.height = `${msgField.scrollHeight + 2}px`;
}

/** Text, card image and message for the places choice; a newer call wins. */
async function paint(opts, withPlaces) {
  const my = ++drawSeq;
  const { text, card, url } = opts.build(withPlaces);
  msgField.value = `${text}\n${url}`;
  img.alt = text;
  if (current) Object.assign(current, { opts, text, url }); // copy sends the new text even mid-redraw
  if (dlg.open) fitMessage();
  await loadCardFonts();
  if (my !== drawSeq) return;
  const canvas = drawTripCard(document.createElement('canvas'), card);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (my !== drawSeq) return;
  if (current?.objectUrl) URL.revokeObjectURL(current.objectUrl);
  current = { blob, objectUrl: URL.createObjectURL(blob), opts, text, url };
  img.src = current.objectUrl;
}

/**
 * opts = { title, filename, build(withPlaces) -> { text, card (drawTripCard data), url }, hasPlaces, group,
 *          labels: { heading, native, copy, download, close, copied, copyFailed, failed, places, message } }
 * hasPlaces: the trip has a route whose places can be named; the box starts unticked every time.
 * group: 2+ people; copying (to a group chat) is the first and primary action.
 */
export async function openShare(opts) {
  if (!dlg) build();
  const L = opts.labels;
  titleEl.textContent = L.heading;
  closeBtn.setAttribute('aria-label', L.close);
  nativeBtn.textContent = L.native;
  copyBtn.textContent = L.copy;
  dlBtn.textContent = L.download;
  placesText.textContent = L.places;
  msgLabel.textContent = L.message;
  placesRow.hidden = !opts.hasPlaces;
  placesBox.checked = false;
  nativeBtn.hidden = !navigator.share;
  const copyFirst = !!opts.group || !navigator.share;
  copyBtn.classList.toggle('btn-primary', copyFirst);
  nativeBtn.classList.toggle('btn-primary', !copyFirst);
  if (copyFirst) nativeBtn.before(copyBtn);
  else copyBtn.before(nativeBtn);
  status.textContent = '';
  await paint(opts, false);
  if (!dlg.open) dlg.showModal();
  fitMessage();
  (copyFirst ? copyBtn : nativeBtn).focus();
}
