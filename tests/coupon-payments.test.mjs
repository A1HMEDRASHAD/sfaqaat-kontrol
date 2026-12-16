// اختبارات نقية: قواعد كوبون الكنترول وملخص إعدادات دفع الجسر للمطور.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizeCouponInput } from "../js/core/coupon-rules.js";
import { summarizeBridgePaymentsConfig } from "../js/core/catalog.js";

test("كوبون كنترول: سقف وبداية وحد عميل وفئات/فروع", () => {
  const ok = sanitizeCouponInput({
    code: " cat10 ", type: "percent", value: 10, scope: "categories",
    categoryIds: ["cat1", "cat1"], maxDiscount: 30, perCustomerLimit: 2,
    startsAt: "2026-12-20T00:00:00.000Z", expiresAt: "2026-12-31T23:59:59.000Z",
    active: true
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.code, "CAT10");
  assert.deepEqual(ok.value.categoryIds, ["cat1"]);
  assert.equal(ok.value.maxDiscount, 30);
  assert.equal(ok.value.perCustomerLimit, 2);
  assert.equal(ok.value.stackable, false);

  // الافتراضي: مرة واحدة لكل عميل
  const def = sanitizeCouponInput({ code: "ABC", type: "fixed", value: 5, scope: "all" });
  assert.equal(def.value.perCustomerLimit, 1);
  assert.equal(def.value.maxDiscount, 0);

  assert.equal(sanitizeCouponInput({ code: "ABC", type: "percent", value: 10, scope: "branches" }).ok, false);
  assert.equal(sanitizeCouponInput({
    code: "ABC", type: "percent", value: 10, scope: "all",
    startsAt: "2026-12-31T00:00:00Z", expiresAt: "2026-12-20T00:00:00Z"
  }).ok, false);
  assert.equal(sanitizeCouponInput({
    code: "ABC", type: "percent", value: 10, scope: "all", perCustomerLimit: 101
  }).ok, false);
});

test("إعدادات دفع الجسر: قيم غير سرية صريحة للمطور", () => {
  const rows = summarizeBridgePaymentsConfig({
    online: false, mode: "sandbox", configured: false,
    clientIdConfigured: true, clientSecretConfigured: false,
    serviceAccountConfigured: true, egpPerUsd: 50, fxRate: 50, fxConfigured: true,
    storeCurrency: "EGP", paypalCurrency: "USD", fxSource: "إدارة", fxDate: "2026-12-16",
    shippingFlatEgp: 0, shippingConfigured: false
  });
  const text = rows.map((r) => `${r.label}: ${r.value}`).join("\n");
  assert.match(text, /مطفأ/);
  assert.match(text, /Sandbox/);
  assert.match(text, /50 EGP مقابل وحدة USD/);
  assert.match(text, /الشحن 0 صراحة/);
  assert.doesNotMatch(text, /secret|Secret.*[A-Za-z0-9]{16}/);
});

test("صلاحيات الكوبونات في الواجهة: إنشاء/تعديل/إيقاف", () => {
  const src = readFileSync(new URL("../js/modules/coupons-bundles.js", import.meta.url), "utf8");
  assert.match(src, /can\("coupons\.create"\)/);
  assert.match(src, /can\("coupons\.edit"\)/);
  assert.match(src, /can\("coupons\.deactivate"\)/);
  assert.match(src, /cp-max-discount/);
  assert.match(src, /cp-per-customer/);
  assert.match(src, /cp-starts/);
  assert.match(src, /cp-cat-cb/);
  assert.match(src, /cp-branch-cb/);
});
