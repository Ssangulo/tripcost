// The guide pages (Tursum T10, D-140): static text, so the only script is a copy button for the group
// message and the page view for the counter (path only, D-141; off until T11 turns it on).
import { countPage } from './count.js';

countPage();

for (const btn of document.querySelectorAll('button[data-copy]')) {
  const label = btn.textContent;
  btn.addEventListener('click', async () => {
    const text = document.getElementById(btn.dataset.copy)?.innerText.trim() ?? '';
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = btn.dataset.done;
      setTimeout(() => { btn.textContent = label; }, 2000);
    } catch {
      // No clipboard (an old browser, a page not served over HTTPS): select the text to copy by hand.
      const range = document.createRange();
      range.selectNodeContents(document.getElementById(btn.dataset.copy));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
  });
}
