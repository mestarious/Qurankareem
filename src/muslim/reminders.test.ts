// Run with `npm test` (Node's built-in test runner via tsx).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { azanAlarmPlan, extraAlarmPlan, checkInId, AZAN_ALL_IDS, EXTRA_ALL_IDS, ALARM_DAYS } from './reminders';

const NOW = Date.parse('2026-12-15T00:00:00Z'); // before Fajr in Tripoli
const TRIPOLI: any = { coords: { lat: 32.89, lng: 13.19, tz: 'Africa/Tripoli' } };
const DAY = 24 * 3600 * 1000;
const prayerOf = (id: number) => ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'][id % 10 - 1];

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
  for (const a of plan) assert.equal(a.sound, prayerOf(a.id) === 'fajr' ? 'azan_fajr' : 'azan_madinah');
});

test('skips passed times, turned-off prayers, silent tone and missing location', () => {
  const plan = azanAlarmPlan({ ...TRIPOLI, reminders: { asr: false } }, NOW + 12 * 3600 * 1000);
  assert.ok(plan.every((a) => a.atMs > NOW + 12 * 3600 * 1000));
  assert.ok(plan.every((a) => prayerOf(a.id) !== 'asr'));
  assert.deepEqual(azanAlarmPlan({ ...TRIPOLI, adhanTone: 'silent' }, NOW), []);
  assert.deepEqual(azanAlarmPlan({} as any, NOW), []);
});

test('each slot carries its later dates: a year of adhans, one per prayer per day', () => {
  for (const tz of ['Africa/Tripoli', 'Europe/London', 'America/New_York']) {
    const plan = azanAlarmPlan({ coords: { lat: 40, lng: 0, tz } } as any, NOW);
    for (const p of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
      const all = plan.filter((a) => prayerOf(a.id) === p).flatMap((a) => [a.atMs, ...(a.futureTimes || [])]).sort((a, b) => a - b);
      assert.ok(all.length >= 365, `${p}: ${all.length} dates`);
      // Clock changes and equal slots must neither repeat nor skip a day.
      for (let i = 1; i < all.length; i++) {
        const gap = (all[i] - all[i - 1]) / DAY;
        assert.ok(gap > 0.9 && gap < 1.1, `${tz} ${p}: gap of ${gap} days`);
      }
    }
    for (const a of plan) assert.deepEqual(a.futureTimes, [...a.futureTimes!].sort((x, y) => x - y));
  }
});

test('vibration follows its switch', () => {
  assert.ok(azanAlarmPlan(TRIPOLI, NOW).every((a) => a.vibration === true));
  assert.ok(azanAlarmPlan({ ...TRIPOLI, azanAlarm: { vibrate: false } }, NOW).every((a) => a.vibration === false));
});

test('iftar shares the Maghrib adhan, and rings alone when that adhan is off', () => {
  const on = { ...TRIPOLI, extraAlarms: { iftar: true } };
  assert.deepEqual(extraAlarmPlan(on, NOW), []);
  assert.ok(azanAlarmPlan(on, NOW).filter((a) => prayerOf(a.id) === 'maghrib').every((a) => a.task === 'Maghrib Adhan · Iftar time'));
  assert.ok(extraAlarmPlan({ ...on, adhanTone: 'silent' }, NOW).length > 0);
  assert.ok(extraAlarmPlan({ ...on, reminders: { maghrib: false } }, NOW).length > 0);
});

test('tahajjud keeps the coming night and its ids can be cancelled', () => {
  const plan = extraAlarmPlan({ ...TRIPOLI, extraAlarms: { tahajjud: true } }, NOW);
  assert.ok(Math.min(...plan.map((a) => a.atMs)) - NOW < DAY);
  assert.equal(new Set(plan.map((a) => a.id)).size, plan.length);
  for (const a of plan) assert.ok(EXTRA_ALL_IDS.includes(a.id));
});

test('check-in ids are stable per date and distinct across two weeks', () => {
  const ids = Array.from({ length: 15 }, (_, d) => checkInId('isha', new Date(NOW + d * DAY).toISOString().slice(0, 10)));
  assert.equal(new Set(ids).size, 15);
  assert.equal(checkInId('isha', '2026-12-15'), ids[0]);
});
