// Calendar helpers for toll pricing (src/model/route/calendar.js): Oslo local time, holidays, rush exceptions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  osloParts, easterSunday, norwegianPublicHolidays, isNorwegianPublicHoliday, isWednesdayBeforeEaster,
  isRushException, inWindows, addDays, RUSH_EXCEPTIONS,
} from '../src/model/route/calendar.js';

test('calendar: Easter Sunday 2026-04-05, 2027-03-28 (and a few known years)', () => {
  assert.equal(easterSunday(2026), '2026-04-05');
  assert.equal(easterSunday(2027), '2027-03-28');
  assert.equal(easterSunday(2024), '2024-03-31');
  assert.equal(easterSunday(2025), '2025-04-20');
  assert.equal(easterSunday(2038), '2038-04-25');
});

test('calendar: all Norwegian public holidays in 2026', () => {
  assert.deepEqual(norwegianPublicHolidays(2026), [
    '2026-01-01', // 1. nyttårsdag
    '2026-04-02', // skjærtorsdag
    '2026-04-03', // langfredag
    '2026-04-05', // 1. påskedag
    '2026-04-06', // 2. påskedag
    '2026-05-01', // arbeidernes dag
    '2026-05-14', // Kristi himmelfartsdag
    '2026-05-17', // grunnlovsdagen
    '2026-05-24', // 1. pinsedag
    '2026-05-25', // 2. pinsedag
    '2026-12-25',
    '2026-12-26',
  ]);
  assert.ok(isNorwegianPublicHoliday('2026-05-25'));
  assert.ok(!isNorwegianPublicHoliday('2026-05-26'));
  assert.ok(!isNorwegianPublicHoliday('2026-12-24'), 'Christmas Eve is not a public holiday');
  assert.ok(isNorwegianPublicHoliday('2027-03-25'), 'Maundy Thursday 2027');
  assert.ok(isNorwegianPublicHoliday('2027-05-06'), 'Ascension Day 2027');
});

test('calendar: addDays crosses month and year ends', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

test('calendar: osloParts in winter (UTC+1) and summer (UTC+2)', () => {
  assert.deepEqual(osloParts(new Date('2026-01-15T06:30:00Z')), { ymd: '2026-01-15', weekday: 4, hour: 7, minute: 30, minutes: 450 });
  assert.deepEqual(osloParts(new Date('2026-07-15T06:30:00Z')), { ymd: '2026-07-15', weekday: 3, hour: 8, minute: 30, minutes: 510 });
  // Local date differs from the UTC date just before midnight UTC.
  assert.equal(osloParts(new Date('2026-12-31T23:30:00Z')).ymd, '2027-01-01');
  assert.equal(osloParts(new Date('2027-01-03T23:00:00Z')).weekday, 1, 'Monday 00:00 in Oslo');
  assert.equal(osloParts(new Date('2027-01-03T23:00:00Z')).hour, 0);
});

test('calendar: DST start 2026-03-29 (02:00 → 03:00) and end 2026-10-25 (03:00 → 02:00)', () => {
  // Spring: 00:59Z is 01:59 CET, 01:00Z is 03:00 CEST.
  assert.equal(osloParts(new Date('2026-03-29T00:59:00Z')).hour, 1);
  assert.equal(osloParts(new Date('2026-03-29T01:00:00Z')).hour, 3);
  assert.equal(osloParts(new Date('2026-03-29T06:00:00Z')).minutes, 8 * 60);
  // Autumn: 00:30Z is 02:30 CEST, 01:30Z is 02:30 CET (the hour repeats).
  assert.equal(osloParts(new Date('2026-10-25T00:30:00Z')).hour, 2);
  assert.equal(osloParts(new Date('2026-10-25T01:30:00Z')).hour, 2);
  assert.equal(osloParts(new Date('2026-10-25T06:00:00Z')).minutes, 7 * 60);
  assert.equal(osloParts(new Date('2026-10-25T06:00:00Z')).weekday, 7);
});

test('calendar: rush exceptions by name', () => {
  assert.ok(isRushException('2026-07-01', ['july']));
  assert.ok(isRushException('2026-07-31', ['july']));
  assert.ok(!isRushException('2026-08-03', ['july']));
  assert.ok(isRushException('2026-12-24', ['christmas-eve']));
  assert.ok(!isRushException('2026-12-24', ['public-holidays']));
  assert.ok(isRushException('2026-12-31', ['new-years-eve']));
  assert.ok(isRushException('2026-04-01', ['wednesday-before-easter']));
  assert.ok(isWednesdayBeforeEaster('2027-03-24'));
  assert.ok(isRushException('2026-05-14', ['public-holidays']));
  assert.ok(!isRushException('2026-07-01', ['public-holidays']));
  assert.ok(!isRushException('2026-07-01', []));
  assert.throws(() => isRushException('2026-07-01', ['easter-week']), /unknown exception/);
  assert.deepEqual(RUSH_EXCEPTIONS.length, 5);
});

test('calendar: inWindows, end inclusive (NVDB) vs end exclusive (city tables)', () => {
  const nvdb = [['06:30', '08:59'], ['15:00', '16:59']];
  assert.ok(!inWindows(389, nvdb, { endInclusive: true }), '06:29');
  assert.ok(inWindows(390, nvdb, { endInclusive: true }), '06:30');
  assert.ok(inWindows(539, nvdb, { endInclusive: true }), '08:59 counts');
  assert.ok(!inWindows(540, nvdb, { endInclusive: true }), '09:00 does not');
  const table = [['06:30', '09:00']];
  assert.ok(inWindows(539, table, { endInclusive: false }), '08:59');
  assert.ok(!inWindows(540, table, { endInclusive: false }), '09:00 is the exclusive end');
  assert.ok(inWindows(540, table, { endInclusive: true }));
  assert.ok(!inWindows(600, [], {}));
  assert.ok(inWindows(30, [['23:00', '01:00']]), 'a window may wrap past midnight');
});
