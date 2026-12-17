import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const books = readFileSync(new URL("../js/modules/books-manager.js", import.meta.url), "utf8");
const authors = readFileSync(new URL("../js/modules/authors-manager.js", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../js/core/bridge-client.js", import.meta.url), "utf8");

test("الجسر: نداءات books-private المصادقة بالطرق الثلاث", () => {
  assert.ok(bridge.includes('authorizedFetch("/admin/books-private"'));
  assert.ok(bridge.includes('method: "POST"'));
  assert.ok(bridge.includes("`/admin/books-private/${encodeURIComponent(bookId)}`"));
  assert.ok(bridge.includes('method: "GET"'));
  assert.ok(bridge.includes('method: "DELETE"'));
});

test("حفظ كتاب: لا خاص في وثيقة books، وحذف بقايا القديم، والخاص للجسر", () => {
  assert.ok(!books.includes("authorEmail: selectedAuthorEmail.toLowerCase(),\n      categoryId"));
  assert.ok(!/^\s+ebookKey,\n\s+ebookUrl:/m.test(books));
  assert.ok(!books.includes("ebookUrl: safeUrl(ebookUrl)"));
  assert.ok(books.includes("ebookKey: deleteField()"));
  assert.ok(books.includes("authorEmail: deleteField()"));
  assert.ok(books.includes("ebookUrl: deleteField()"));
  assert.ok(books.includes("saveBookPrivateViaBridge({"));
  // فشل الخاص خطأ واضح لا نجاح كامل
  assert.ok(books.includes("لم يكتمل الحفظ"));
});

test("تحرير وحذف كتاب: جلب الخاص وحذفه مع ملف الخزنة", () => {
  assert.ok(books.includes("fetchBookPrivateViaBridge(book.id)"));
  assert.ok(books.includes("deleteBookPrivateViaBridge(book.id)"));
  assert.ok(books.includes("deleteBookVaultAndPrivate(book)"));
  // الرجوع الاحتياطي لقيم ما قبل الترحيل موجود فقط كقراءة
  assert.ok(books.includes("const legacyEbookKey = book?.ebookKey"));
  assert.ok(books.includes("const legacyAuthorEmail = book?.authorEmail"));
});

test("مؤلف: authorName فقط على books والبريد لخاص كل كتاب مع حفظ المفتاح", () => {
  assert.ok(authors.includes("batch.update(bDoc.ref, { authorName: name })"));
  assert.ok(!authors.includes("authorEmail: linkedEmail }"));
  assert.ok(authors.includes("fetchBookPrivateViaBridge(bDoc.id)"));
  assert.ok(authors.includes("saveBookPrivateViaBridge({"));
  assert.ok(authors.includes("ebookKey: currentKey"));
  assert.ok(authors.includes("authorEmail: linkedEmail"));
});
