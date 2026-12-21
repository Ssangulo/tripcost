// Money text is the same whatever the runtime's ICU data (D-155): format.js places the symbol
// itself. The server's Node (ICU 73) writes Bokmål as "kr 913" and browsers as "913 kr"; these
// strings pass on both, so the app, the share text, the card and the built guide pages agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setLocale, money, moneyPerKm, moneyRange, currencySymbol, unit } from '../src/ui/format.js';

const S = '\u00a0'; // the space between symbol and number never breaks

test('Bokmål writes the symbol after the number: "913 kr", "1 913 kr", "913 €"', () => {
  setLocale('nb-NO', 'NOK');
  assert.equal(money(913), `913${S}kr`);
  assert.equal(money(1913), `1${S}913${S}kr`);
  assert.equal(moneyPerKm(2.38), `2,38${S}kr`);
  assert.equal(moneyRange(1054, 1787), `1${S}054–1${S}787${S}kr`);
  assert.equal(money(-5), `−5${S}kr`);
  setLocale('nb-NO', 'EUR', 0.1);
  assert.equal(money(9130), `913${S}€`);
});

test('English writes the symbol first: "kr 913", "€913"', () => {
  setLocale('en-GB', 'NOK');
  assert.equal(money(1913), `kr${S}1,913`);
  assert.equal(moneyPerKm(4.38), `kr${S}4.38`);
  assert.equal(moneyRange(1054, 1787), `kr${S}1,054–1,787`);
  assert.equal(money(-5), `-kr${S}5`);
  setLocale('en-GB', 'EUR', 0.1);
  assert.equal(money(19130), '€1,913');
  assert.equal(moneyPerKm(2.5), '€0.250');
});

test('Spanish writes the symbol after: "913 kr", "1913 €"', () => {
  setLocale('es-ES', 'NOK');
  assert.equal(money(913), `913${S}kr`);
  setLocale('es-ES', 'EUR', 0.1);
  assert.equal(money(19130), `1913${S}€`);
  assert.equal(money(191300), `19.130${S}€`);
});

test('the symbol and unit strings use the same narrow symbol', () => {
  setLocale('nb-NO', 'NOK');
  assert.equal(currencySymbol(), 'kr');
  assert.equal(unit('money/km'), 'kr/km');
  setLocale('en-GB', 'EUR', 0.1);
  assert.equal(currencySymbol(), '€');
});
