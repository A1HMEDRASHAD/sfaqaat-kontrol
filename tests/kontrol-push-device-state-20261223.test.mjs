// حارس حالة جهاز الإشعارات: لا فشل صامت — حالة ظاهرة وسبب وإعادة محاولة واختبار.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("device registration state is visible with reason, retry and test", () => {
  const js = read("js/kontrol-alerts.js");
  assert.match(js, /registrationError/);
  assert.match(js, /deviceState/);
  assert.match(js, /kap-retry/);
  assert.match(js, /kap-test/);
  assert.match(js, /\/kontrol\/devices\/test/);
  assert.match(js, /checkPermissions/);
  assert.doesNotMatch(js, /bridge\("\/kontrol\/devices", "POST"[^)]*\)\.catch|catch \{\}\s*\n?\s*\}\);?\s*\/\/ تسجيل/);
});

test("google-services plugin is forced in android configure", () => {
  const cfg = read("scripts/configure-android.mjs");
  assert.match(cfg, /com\.google\.gms:google-services/);
  assert.match(cfg, /apply plugin: 'com\.google\.gms\.google-services'/);
});

test("قناة بصوت مميز ومانيفست وتحديث صلاحيات الجهاز", () => {
  const js = read("js/kontrol-alerts.js");
  assert.match(js, /kontrol_alerts_v2/);
  assert.match(js, /kontrol_chime\.wav/);
  assert.match(js, /refreshDeviceRegistration/);
  assert.match(js, /visibilitychange/);
  assert.match(js, /alertPermissions/);
  const cfg = read("scripts/configure-android.mjs");
  assert.match(cfg, /default_notification_channel_id/);
  assert.match(cfg, /kontrol_chime\.wav/);
  assert.match(cfg, /kontrol_notification_color/);
});
