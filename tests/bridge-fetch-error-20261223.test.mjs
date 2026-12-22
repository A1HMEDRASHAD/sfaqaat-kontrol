import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const root = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), "utf8");
test("لا يظهر Failed to fetch الخام: كل fetch للجسر يمر برسالة عربية", () => {
  const bc = read("js/core/bridge-client.js");
  assert.ok(bc.includes("bridgeNetworkError"));
  assert.ok(bc.includes("isBridgeAllowedOrigin"));
  assert.ok(!/catch\(\(e\) => \{[^}]*throw e;/.test(bc), "إعادة رمي خام في bridge-client");
  for (const f of ["js/modules/customer-updates.js", "js/totp-ui.js"])
    assert.ok(read(f).includes("bridgeNetworkError"), f);
});
test("تبديل الميزات يعيد المحاولة مرة وشاشة الميزات تنبه على المعاينة", () => {
  assert.ok(read("js/core/bridge-client.js").includes("retrySafe: true"));
  const fm = read("js/modules/features-manager.js");
  assert.ok(fm.includes("isBridgeAllowedOrigin"));
  assert.ok(fm.includes("kontrol.safaqatkitabiya.com"));
});
