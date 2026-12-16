// إدارة العملة في الكنترول: بناء طلب، ملخص معاينة، صلاحيات، واجهة بأصناف موجودة.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCurrencyRequest, previewSummaryRows, applyConfirmText } from "../js/core/currency.js";
import { ALL_PERMISSION_KEYS, adminDefaultPermissions, sanitizePermissions } from "../js/core/catalog.js";
import { sanitizeCouponInput } from "../js/core/coupon-rules.js";

test("بناء طلب عملة: مصدر وتاريخ إلزاميان والتطبيق الجماعي مشروط", () => {
  const bad = buildCurrencyRequest({ baseCurrency: "SAR", paypalCurrency: "USD", paypalRate: 4 });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.includes("مصدر")));
  const ok = buildCurrencyRequest({
    baseCurrency: "SAR", baseSymbol: "ر.س", paypalCurrency: "USD", paypalRate: 4,
    rateSource: "إدارة", rateDate: "2026-12-16", shippingFlat: 15,
    applyPrices: true, oldPerNew: 13, conversionSource: "إدارة", conversionDate: "2026-12-16",
    rounding: "smart", scopes: { books: true, coupons: true }
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.request.config.methods.cod.currency, "STORE");
  assert.equal(ok.request.config.methods.paypal.rate, 4);
  assert.equal(ok.request.scopes.packages, false);
  const noScope = buildCurrencyRequest({
    baseCurrency: "SAR", paypalCurrency: "USD", paypalRate: 4, rateSource: "x", rateDate: "2026-12-16",
    applyPrices: true, oldPerNew: 13, conversionSource: "x", conversionDate: "2026-12-16", scopes: {}
  });
  assert.equal(noScope.ok, false);
});

test("ملخص معاينة وتأكيد صريح يذكران القديم لا يُمس", () => {
  const preview = {
    fromCurrency: "EGP", toCurrency: "SAR", applyPrices: true,
    affected: 6, totalBefore: 650, totalAfter: 50,
    summary: { books: { scanned: 2, affected: 1, totalBefore: 130, totalAfter: 10, sample: [] } }
  };
  const rows = previewSummaryRows(preview);
  assert.equal(rows[0].affected, 1);
  assert.match(applyConfirmText(preview), /القديمة لن تُمس/);
  assert.match(applyConfirmText(preview), /نسخة احتياطية/);
});

test("صلاحيات العملة قابلة للمنح وإدارة الدار تأخذها افتراضياً", () => {
  assert.ok(ALL_PERMISSION_KEYS.includes("settings.currency"));
  assert.ok(ALL_PERMISSION_KEYS.includes("settings.currency_apply"));
  assert.equal(adminDefaultPermissions()["settings.currency_apply"], true);
  assert.equal(sanitizePermissions({ "settings.currency": true })["settings.currency"], true);
});

test("كوبون الكنترول يُوسم بعملته صراحة", () => {
  const ok = sanitizeCouponInput({ code: "SAR10", type: "fixed", value: 5, scope: "all", currency: "sar" });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.currency, "SAR");
});

test("واجهة العملة: معاينة ثم تأكيد وتراجع، بأصناف موجودة فقط", () => {
  const src = readFileSync(new URL("../js/modules/currency-manager.js", import.meta.url), "utf8");
  assert.match(src, /previewCurrency/);
  assert.match(src, /applyCurrency/);
  assert.match(src, /rollbackCurrency/);
  assert.match(src, /confirmAction/);
  assert.match(src, /glass-card section-card/);
  assert.doesNotMatch(src, /<style|style="[^"]*background/);
  const settings = readFileSync(new URL("../js/modules/settings-center.js", import.meta.url), "utf8");
  assert.match(settings, /currencyManagerHtml/);
});
