import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const dash = readFileSync(new URL("../js/modules/dashboard-home.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("المرحلة 0: عدّ صادق بلا limit(200) وخطأ ظاهر", () => {
  assert.ok(!dash.includes("limit(200)"));
  assert.ok(dash.includes("getCountFromServer"));
  assert.ok(dash.includes("تعذّرت القراءة"));
  assert.ok(!index.includes("v=20261221"));
});

test("المرحلة 1: زران كبيران الطلبات وأضف كتاب حسب الصلاحية (أمر أحمد 2026-12-23)", () => {
  assert.ok(dash.includes("hero-btn is-orders") && dash.includes("hero-btn is-book"));
  assert.ok(dash.includes("أضف كتابًا") && dash.includes('can("books.create")'));
  assert.ok(dash.includes("الطلبات") && dash.includes('can("orders")'));
  assert.ok(dash.includes("أرسل إشعارًا") && dash.includes('can("app.notify")'));
  assert.ok(dash.includes('can("support")'));
  // استوديو المطور للمطور وحده: الأدوات تأتي مصفاة بالصلاحية من app.js
  const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.ok(dash.includes("ctx.pinnableTools"));
  assert.ok(app.includes("pinnableTools: allTools().filter((t) => t.allowed)"));
  assert.ok(app.includes('allowed: () => isDeveloper()'));
  // كبسولات لا يخرج نصها
  assert.ok(dash.includes("text-overflow:ellipsis") && dash.includes("overflow:hidden"));
});
