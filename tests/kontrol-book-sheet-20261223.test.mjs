import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const books = readFileSync(new URL("../js/modules/books-manager.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../css/book-publish.css", import.meta.url), "utf8");

test("الضغط على كتاب يفتح البطاقة المنسدلة لا صفحة التفاصيل مباشرة", () => {
  assert.match(books, /function openBookSheet\(book, container, ctx\)/);
  assert.match(books, /if \(book\) openBookSheet\(book, container, ctx\);/);
  // صفحة الكتاب تُفتح من داخل البطاقة بزرها
  assert.match(books, /data-sheet-open-page[\s\S]*?state\.selectedId = book\.id;/);
});

test("البطاقة تظهر المؤلفين كاملًا والرئيسي أولًا بوسمه وخلفيته", () => {
  assert.match(books, /const authors = normalizeBookAuthors\(book, state\.authors\);/);
  assert.match(books, /authors\.map\(\(a, i\) =>/);
  assert.match(books, /i === 0 \? "المؤلف الرئيسي" : "مؤلف مشارك"/);
  assert.match(books, /authorBannerSrc\(a\)/);
  assert.match(books, /isVerifiedBookAuthor\(a\)/);
});

test("البطاقة تنسدل لأعلى وتُغلق بالسحب لأسفل والخلفية وEscape", () => {
  assert.match(css, /\.book-sheet \{[\s\S]*?transform: translateY\(105%\);/);
  assert.match(css, /\.book-sheet-backdrop\.is-open \.book-sheet \{ transform: translateY\(0\); \}/);
  assert.match(books, /data-sheet-handle/);
  assert.match(books, /if \(deltaY > 90\) closeBookSheet\(\);/);
  assert.match(books, /e\.key === "Escape"/);
  assert.match(books, /if \(e\.target === backdrop\) closeBookSheet\(\);/);
});

test("تنسيق البطاقة بمتغيرات الهوية فقط فالوضع الليلي آمن", () => {
  const sheetCss = css.slice(css.indexOf(".book-sheet-backdrop"));
  assert.match(sheetCss, /background: var\(--card-solid/);
  assert.match(sheetCss, /color: var\(--text-primary\)/);
  assert.doesNotMatch(sheetCss, /background:\s*#fff/i);
});
