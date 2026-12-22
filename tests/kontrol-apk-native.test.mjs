import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("kontrol APK: capacitor identity and workflow", () => {
  const cfg = JSON.parse(read("capacitor.config.json"));
  assert.equal(cfg.appId, "com.safaqatkitabiya.kontrol");
  assert.ok(existsSync(new URL("../.github/workflows/build-kontrol-apk.yml", import.meta.url)));
  const wf = read(".github/workflows/build-kontrol-apk.yml");
  assert.match(wf, /KONTROL-v/);
  assert.match(wf, /kontrol-v\$\{KONTROL_VERSION_NAME\}/);
});

test("kontrol APK: web offers APK recommended, site capsule, clean update", () => {
  const html = read("index.html");
  assert.match(html, /btn-go-store-site/);
  assert.match(html, /الذهاب للموقع/);
  assert.match(html, /تحميل تطبيق APK — الموصى به/);
  const js = read("js/kontrol-native.js");
  assert.match(js, /نوصي بتطبيق APK/);
  assert.match(js, /البقاء على الويب/);
  assert.match(js, /kontrol-update-notice/);
  assert.match(js, /\/kontrol\/update/);
});

test("kontrol security: full page, biometric, logout wipes", () => {
  const totp = read("js/totp-ui.js");
  assert.match(totp, /kontrol-security-page/);
  assert.match(totp, /الأمان والمصادقة/);
  assert.doesNotMatch(totp, /max-height:92dvh/);
  const fb = read("js/core/firebase-client.js");
  assert.match(fb, /wipeLocalOnLogout/);
  const native = read("js/kontrol-native.js");
  assert.match(native, /localStorage\.clear\(\)/);
  const configure = read("scripts/configure-android.mjs");
  assert.match(configure, /BiometricPrompt/);
  assert.match(configure, /wipeLocal/);
});
