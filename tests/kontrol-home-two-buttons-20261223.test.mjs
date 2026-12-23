import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const home = readFileSync(new URL("../js/modules/dashboard-home.js", import.meta.url), "utf8");

test("الرئيسية: زران كبيران الطلبات ثم أضف كتاب، وبصلاحياتهما", () => {
  const orders = home.indexOf('class="hero-btn is-orders"');
  const book = home.indexOf('class="hero-btn is-book"');
  assert.ok(orders > -1 && book > orders, "الطلبات أولًا ثم أضف كتاب");
  assert.match(home, /can\("orders"\) \? `\s*<button type="button" class="hero-btn is-orders" data-go="orders">/);
  assert.match(home, /can\("books\.create"\) \? `\s*<button type="button" class="hero-btn is-book" data-go="books" data-ctx='\{"openAdd":true\}'>/);
  assert.match(home, /hero-actions\$\{heroCount === 1 \? " is-single" : ""\}/);
});

test("تحتهما أزرار صغيرة والتحليلات صغيرة بحجم أخواتها", () => {
  for (const label of ["الاشتراكات", "تذاكر الدعم", "أرسل إشعارًا", "التحليلات"]) {
    assert.ok(home.includes(label), label);
  }
  assert.match(home, /smallAction\(can\("subscriptions"\)/);
  assert.match(home, /smallAction\(can\("support"\)/);
  assert.match(home, /smallAction\(can\("app\.notify"\)/);
  assert.match(home, /class="small-action is-analytics" data-go="analytics"/);
  assert.match(home, /id="home-analytics"/);
});

test("كل جهاز بتجربته: جوال وتابلت وكمبيوتر", () => {
  assert.match(home, /\.hero-actions\{display:grid;grid-template-columns:1fr 1fr/);
  assert.match(home, /@media \(max-width:359px\)/);
  assert.match(home, /@media \(min-width:760px\)\{[\s\S]*?\.small-actions\{grid-template-columns:repeat\(4,1fr\)/);
  assert.match(home, /@media \(min-width:1100px\)\{[\s\S]*?\.hero-btn\{min-height:208px/);
});
