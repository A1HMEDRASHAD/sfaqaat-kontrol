import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const redesign = readFileSync(new URL("../css/kontrol-redesign.css", import.meta.url), "utf8");
const home = readFileSync(new URL("../js/modules/dashboard-home.js", import.meta.url), "utf8");

test("الليلي: المتغيرات المستخدمة في القوالب معرّفة وتنقلب", () => {
  for (const v of ["--surface", "--card-bg", "--border", "--brand-text"]) {
    assert.ok(redesign.includes(`${v}: #FFFFFF`) || redesign.includes(`${v}: rgba`) || redesign.includes(`${v}: #A3243A`), `${v} نهاري`);
    assert.ok(redesign.includes(`${v}: #1F1619`) || redesign.includes(`${v}: rgba(245`) || redesign.includes(`${v}: #F599A7`), `${v} ليلي`);
  }
});

test("الليلي: لا نص بلون الدار الداكن الثابت في الرئيسية", () => {
  assert.ok(!home.includes("color:var(--brand-600"), "brand-text بدل brand-600 للنص");
  assert.ok(home.includes("var(--surface,#fff)"), "السطح بمتغير ينقلب");
});

test("الليلي: كتلة الإصلاح الشامل موجودة", () => {
  assert.ok(redesign.includes("إصلاح الوضع الليلي الشامل"));
  assert.ok(redesign.includes(':root[data-sfq-theme="dark"] .kontrol-alerts-panel'));
});
