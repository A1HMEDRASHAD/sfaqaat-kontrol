// حارس إشعارات الموظفين: تسجيل جهاز، مركز تنبيهات، إلغاء عند الخروج.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("alerts module: native push + web center + permission-filtered endpoint", () => {
  const js = read("js/kontrol-alerts.js");
  assert.match(js, /PushNotifications/);
  assert.match(js, /kontrol_alerts/);
  assert.match(js, /\/kontrol\/devices/);
  assert.match(js, /\/kontrol\/alerts/);
  assert.match(js, /btn-kontrol-alerts/);
  assert.match(js, /pushNotificationActionPerformed/);
  const html = read("index.html");
  assert.match(html, /kontrol-alerts\.js/);
  const sw = read("sw.js");
  assert.match(sw, /kontrol-alerts\.js/);
});

test("logout unregisters the device before sign-out", () => {
  const fb = read("js/core/firebase-client.js");
  const unreg = fb.indexOf("unregisterKontrolDevice");
  const signOutAt = fb.indexOf("await signOut(auth)");
  assert.ok(unreg > -1 && signOutAt > unreg);
});
