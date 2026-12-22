import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const root = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), "utf8");
test("بطاقة الكتاب: كبسولة سعر فوق وكبسولة نسخ معرف تحتها دون إظهار المعرف", () => {
  const bm = read("js/modules/books-manager.js");
  assert.ok(bm.includes('class="kontrol-book-price"'));
  assert.ok(bm.includes("kontrol-book-copy-id"));
  assert.ok(bm.includes("<span>نسخ معرف الكتاب</span>"));
  assert.ok(!bm.includes('<span dir="ltr">${escapeHtml(b.isbn || b.id)}</span>'), "المعرف لا يظهر نصًا في البطاقة");
  const css = read("css/kontrol-redesign.css");
  assert.ok(css.includes(".kontrol-book-footer{flex-direction:column"));
  assert.ok(css.includes(".kontrol-book-copy-id{width:100%"));
});
