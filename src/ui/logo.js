// The Tursum logo (D-168): a T with a winding road cut into it, and the name drawn as artwork. The paths are
// the chosen kit's own, unchanged. The one copy: scripts/pages.mjs writes it into every page's header, and
// card.js draws it on the share card and the link previews. Units: a 378 x 100 box.
export const LOGO = {
  width: 378,
  height: 100,
  tile: { size: 100, radius: 21 },
  mark: 'M16 16H84V36H68V84H45C49 74 64 68 64 57C64 49 49 48 49 44C49 41 54 38 61 35C51 37 42 40 42 45C42 51 52 52 52 57C52 62 40 66 32 73V36H16Z',
  name: { x: 115, y: 22 }, // where the letters start
  letters: [ // [x from the start of the name, path]
    [0, 'M0 0H43V11H28V56H15V11H0Z'], // T
    [42, 'M0 14H12V39Q12 46.5 19 46.5C23 46.5 26 43.5 26 39V14H38V56H26.5V51.5C24 55 20 57 14.5 57Q0 57 0 41Z'], // u
    [87, 'M0 14H11.5V20C14 14.9 18 12.7 24.7 13.3V25C18 24.2 12 26.4 12 34V56H0Z'], // r
    [115, 'M35 25L24.5 27C23.8 24 21.3 22 17.5 22C14 22 12 23.3 12 25.3C12 31.7 35.6 27.1 35.6 43.2C35.6 52.3 28.1 57 17.9 57C8 57 1.6 52.9 0 45.4L10.6 43C11.6 46.5 14.5 48 18.5 48C21.8 48 24 46.7 24 44.5C24 38 0.6 42.6 0.6 26.6C0.6 18.2 7.5 13 17.7 13C27.3 13 33.4 17.4 35 25Z'], // s
    [156, 'M0 14H12V39Q12 46.5 19 46.5C23 46.5 26 43.5 26 39V14H38V56H26.5V51.5C24 55 20 57 14.5 57Q0 57 0 41Z'], // u
    [201, 'M0 14H11.5V18.5C14.3 14.9 18.3 13 23.3 13C28.4 13 32.5 15 34.8 19.2C38 15.1 42.4 13 48.2 13Q62 13 62 29V56H50V31.5Q50 23.5 43.8 23.5Q37 23.5 37 31.5V56H25V31.5Q25 23.5 18.8 23.5Q12 23.5 12 31.5V56H0Z'], // m
  ],
};

/** The header's inline SVG: ink from the text colour, the T in the page background, so it follows the theme.
 *  Hidden from screen readers; the link carries the name as text. */
export function logoSvg() {
  const { width, height, tile, mark, name, letters } = LOGO;
  return `<svg class="logo" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">`
    + `<rect width="${tile.size}" height="${tile.size}" rx="${tile.radius}" fill="currentColor"/><path fill="var(--bg)" d="${mark}"/>`
    + `<g fill="currentColor" transform="translate(${name.x} ${name.y})">${letters.map(([x, d]) => `<path transform="translate(${x} 0)" d="${d}"/>`).join('')}</g></svg>`;
}
