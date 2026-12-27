// Run with `npm test` (Node's built-in test runner via tsx).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { azanAlarmPlan, AZAN_ALL_IDS, ALARM_DAYS } from './reminders';

const NOW = Date.parse('2026-12-15T00:00:00Z'); // before Fajr in Tripoli
const TRIPOLI: any = { coords: { lat: 32.89, lng: 13.19, tz: 'Africa/Tripoli' } };
const DAY = 24 * 3600 * 1000;

test('books five prayers for every one of the next ALARM_DAYS days', () => {
  const plan = azanAlarmPlan(TRIPOLI, NOW);
  assert.equal(ALARM_DAYS, 7);
  assert.equal(plan.length, 5 * ALARM_DAYS);
  const last = Math.max(...plan.map((a) => a.atMs));
  assert.ok(last > NOW + 6 * DAY, 'last alarm should be on day 7');
});

test('ids stay in the native adhan band and are unique', () => {
  const plan = azanAlarmPlan(TRIPOLI, NOW);
  const ids = plan.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    // < 100000 would ring silently; the native side treats 5100000-5110000 as adhan.
    assert.ok(id >= 5100000 && id < 5110000, `id ${id} outside the adhan band`);
    assert.ok(AZAN_ALL_IDS.includes(id), `id ${id} would never be cancelled`);
  }
});

test('Fajr uses the Fajr adhan, the rest use the chosen tone', () => {
  const plan = azanAlarmPlan({ ...TRIPOLI, adhanTone: 'azan_madinah' }, NOW);
  for (const a of plan) assert.equal(a.sound, a.prayer === 'fajr' ? 'azan_fajr' : 'azan_madinah');
});

test('skips passed times, turned-off prayers, silent tone and missing location', () => {
  const plan = azanAlarmPlan({ ...TRIPOLI, reminders: { asr: false } }, NOW + 12 * 3600 * 1000);
  assert.ok(plan.every((a) => a.atMs > NOW + 12 * 3600 * 1000));
  assert.ok(plan.every((a) => a.prayer !== 'asr'));
  assert.deepEqual(azanAlarmPlan({ ...TRIPOLI, adhanTone: 'silent' }, NOW), []);
  assert.deepEqual(azanAlarmPlan({} as any, NOW), []);
});
