import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const root = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), "utf8");
test("اسما البطاقتين الكبيرتين ملء البطاقة متكيفين مع كل جهاز — أمر أحمد", () => {
  const d = read("js/modules/dashboard-home.js");
  assert.ok(d.includes(".hero-btn{container-type:inline-size"), "حجم الاسم من عرض البطاقة نفسها");
  assert.ok(d.includes(".hero-label{display:block;width:100%"), "الاسم بعرض البطاقة كله");
  assert.ok(d.includes(".hero-btn.is-orders .hero-label{font-size:clamp(2.1rem,11.5vw,8rem);font-size:clamp(2.1rem,25cqw,8rem)}"));
  assert.ok(d.includes(".hero-btn.is-book .hero-label{font-size:clamp(1.8rem,8.4vw,6.1rem);font-size:clamp(1.8rem,18.2cqw,6.1rem)}"));
  assert.ok(!d.includes(".hero-label{font-size:1.4rem"), "لا حجم ثابت صغير للاسم");
});
