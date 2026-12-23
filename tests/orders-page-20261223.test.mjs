import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const orders = readFileSync(new URL("../js/modules/orders-invoices.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../css/orders-page.css", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("مركز الطلبات: ست صفحات داخلية بصلاحياتها", () => {
  for (const id of ["orders", "sales", "shipping", "payments", "invoices", "updates"])
    assert.match(orders, new RegExp(`id: "${id}"`));
  assert.match(orders, /ShippingManager\.render/);
  assert.match(orders, /CustomerUpdates\.render/);
  assert.match(orders, /paymentsTabHtml/);
  assert.match(orders, /hubPages\(\)/);
});

test("لا منبثقات ولا قوائم أصلية في صفحة الطلبات", () => {
  assert.doesNotMatch(orders, /confirmAction|openModal|<select/);
  assert.match(orders, /data-status-pill/);
  assert.match(orders, /اضغط ثانية لتأكيد/);
});

test("أدوات المبيعات والبحث والخطوات", () => {
  assert.doesNotMatch(orders, /type="search"/);
  assert.match(orders, /الأكثر مبيعًا/);
  assert.match(orders, /تصدير الطلبات ملفًا/);
  assert.match(orders, /orders-timeline/);
  assert.match(orders, /الخطوة التالية/);
});

test("الشحن وتحديثات العملاء داخل الطلبات لا أزرارًا مستقلة", () => {
  assert.equal((app.match(/hidden: true/g) || []).length, 2);
  assert.match(app, /filter\(\(st\) => !st\.hidden\)/);
});

test("التنسيق مسجل ومتكيف وليلي آمن", () => {
  assert.match(index, /orders-page\.css\?v=20261223p29/);
  assert.match(sw, /orders-page\.css/);
  assert.match(css, /@media \(min-width:1100px\)/);
  assert.match(css, /@media \(min-width:760px\)/);
  assert.doesNotMatch(css, /background:\s*#(fff|ffffff|000)\b/i);
});
