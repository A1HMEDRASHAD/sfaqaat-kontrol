import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const books = readFileSync(new URL("../js/modules/books-manager.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../css/book-publish.css", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("صفحة نشر كتاب كاملة لا معالج خطوات", () => {
  assert.match(books, /function renderBookPublishPage\(book, container, ctx\)/);
  assert.ok(!books.includes("wizard-step-btn"), "لا أزرار خطوات في نموذج الكتاب");
  assert.ok(!books.includes("btn-bk-next"), "لا زر تالي");
  // الطبقات الثلاث
  assert.match(books, /النشر السريع/);
  assert.match(books, /إعدادات الكتاب/);
  assert.match(books, /إعدادات متقدمة/);
});

test("الإلزامي فقط: غلاف واسم ومؤلف، وقائمة تحقق", () => {
  assert.match(books, /id="bp-cover-drop"/);
  assert.match(books, /id="bk-title"/);
  assert.match(books, /id="bp-checklist"/);
  assert.match(books, /ينقص قبل النشر/);
  assert.match(books, /حفظ مسودة/);
});

test("مؤلفون متعددون بتوافق رجعي وإنشاء فوري", () => {
  assert.match(books, /authors: selectedAuthors\.map/);
  assert.match(books, /authorId: primary\.id/);
  assert.match(books, /authorName: primary\.name/);
  assert.match(books, /function bookAuthors\(book\)/);
  assert.match(books, /data-author-chip/);
  assert.match(books, /openQuickAuthorSubModal\(\$\("bk-author-search"\)/);
  // إنشاء مؤلف بلا صلاحية لا يظهر زرّه
  assert.match(books, /canCreateAuthor \?/);
});

test("حالات النشر الأربع وحوكمتها", () => {
  for (const key of ["published", "coming_soon", "preview_only", "draft"]) {
    assert.ok(books.includes(`${key}:`), key);
  }
  assert.match(books, /publishState: targetState/);
  assert.match(books, /published: visible/);
  // بلا صلاحية نشر لا تظهر كبسولة منشور
  assert.match(books, /key !== "published" \|\| canPublish/);
  // قريبًا/للاطلاع بلا سعر
  assert.match(books, /paperPrice: noPriceState \? 0/);
  assert.match(books, /bp-price-field/);
  // إشعار SAAD عند النشر الفعلي فقط
  assert.match(books, /published: targetState === "published"/);
  // سجل تدقيق
  assert.match(books, /createdBy: actor\.email/);
  assert.match(books, /updatedBy: actor\.email/);
});

test("تحذير الملف الرقمي ومعاينة حية", () => {
  assert.match(books, /bp-ebook-warn/);
  assert.match(books, /غير قابل للقراءة/);
  assert.match(books, /id="bp-preview"/);
  assert.match(books, /معاينة حية/);
});

test("أجهزة: جوال وتابلت وكمبيوتر، وربط الملفات", () => {
  assert.match(css, /@media \(min-width: 768px\)/);
  assert.match(css, /@media \(min-width: 1024px\)/);
  assert.match(css, /\.bp-action-bar \{[^}]*position: sticky/);
  // متغيرات هوية فقط: لا ألوان صلبة تكسر الوضع الليلي
  assert.ok(!/#[0-9a-fA-F]{3,8}/.test(css), "لا ألوان hex صلبة في CSS الصفحة");
  assert.ok(index.includes("css/book-publish.css"));
  assert.ok(sw.includes('"./css/book-publish.css"'));
});
