import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const orders = readFileSync(new URL("../js/modules/orders-invoices.js", import.meta.url), "utf8");
const subs = readFileSync(new URL("../js/modules/subscriptions-packages.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../css/components.css", import.meta.url), "utf8");

test("kontrol invoices: glass banner, red frames, no solid red, no invented data", () => {
  for (const src of [orders, subs]) {
    assert.match(src, /sfq-invoice-banner/);
    assert.match(src, /backdrop-filter:blur\(18px\) saturate\(165%\)/);
    assert.ok(!src.includes('background:${brandColor};color:#fff'), "solid red banner removed");
    assert.match(src, /invoiceStampBlock\(/);
    assert.match(src, /invoiceWatermark\(\)/);
    assert.ok(!src.includes("رقم السجل التجاري:") && !src.includes("الرقم الضريبي:"));
  }
  assert.match(orders, /shippingText/);
  assert.match(css, /sfq-invoice-parties/);
});
