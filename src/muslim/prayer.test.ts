// Run with `npm test` (Node's built-in test runner via tsx).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveRegionDefaults } from './prayer';

const CASES: [string, number, number, string, 'shafi' | 'hanafi'][] = [
  ['Makkah', 21.42, 39.83, 'UmmAlQura', 'shafi'],
  ['Riyadh', 24.71, 46.68, 'UmmAlQura', 'shafi'],
  ['Doha', 25.29, 51.53, 'Qatar', 'shafi'],
  ['Dubai', 25.2, 55.27, 'Dubai', 'shafi'],
  ['Abu Dhabi', 24.45, 54.38, 'Dubai', 'shafi'],
  ['Kuwait City', 29.37, 47.98, 'Kuwait', 'shafi'],
  ['Baghdad', 33.31, 44.36, 'MuslimWorldLeague', 'shafi'],
  ['Basra', 30.51, 47.81, 'MuslimWorldLeague', 'shafi'],
  ['Mosul', 36.34, 43.13, 'MuslimWorldLeague', 'shafi'],
  ['Erbil', 36.19, 44.01, 'MuslimWorldLeague', 'shafi'],
  ['Istanbul', 41.01, 28.98, 'Turkey', 'hanafi'],
  ['Gaziantep', 37.07, 37.38, 'Turkey', 'hanafi'],
  ['Tbilisi', 41.72, 44.79, 'MuslimWorldLeague', 'shafi'],
  ['Tehran', 35.69, 51.39, 'Tehran', 'shafi'],
  ['Zahedan', 29.5, 60.86, 'Tehran', 'shafi'],
  ['Herat', 34.35, 62.2, 'Karachi', 'hanafi'],
  ['Kabul', 34.53, 69.17, 'Karachi', 'hanafi'],
  ['Karachi', 24.86, 67.0, 'Karachi', 'hanafi'],
  ['Cairo', 30.04, 31.24, 'Egyptian', 'shafi'],
  ['Tripoli', 32.89, 13.19, 'Egyptian', 'shafi'],
];

for (const [city, lat, lng, method, madhab] of CASES) {
  test(`${city} uses ${method}`, () => {
    assert.deepEqual(deriveRegionDefaults(lat, lng), { calcMethod: method, madhab });
  });
}
