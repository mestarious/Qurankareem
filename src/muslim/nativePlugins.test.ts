import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Releases up to 1.0.2 shipped without these, so location never worked.
test('the Android app includes every installed Capacitor plugin', () => {
  assert.match(readFileSync('android/settings.gradle', 'utf8'), /^apply from: 'capacitor\.settings\.gradle'/m);
  assert.match(readFileSync('android/app/build.gradle', 'utf8'), /^apply from: 'capacitor\.build\.gradle'/m);
  const wired = readFileSync('android/app/capacitor.build.gradle', 'utf8');
  for (const p of ['geolocation', 'local-notifications', 'haptics']) assert.ok(wired.includes(`:capacitor-${p}'`), p);
});
