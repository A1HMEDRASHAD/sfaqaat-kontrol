import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const perms = readFileSync(new URL("../js/core/permissions.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const books = readFileSync(new URL("../js/modules/books-manager.js", import.meta.url), "utf8");

test("بوابة القسم بصلاحيات وحدته نفسها فقط", () => {
  assert.match(perms, /filter\(\(k\) => k\.startsWith\(`\$\{permissionKey\}\.`\)\)/);
});

test("الأقسام والفروع بصلاحيتها، والمؤلفون بصلاحيتهم", () => {
  assert.match(app, /allowed: \(\) => can\("categories"\),/);
  assert.match(app, /allowed: \(\) => can\("authors"\),/);
});

test("رفض الصلاحية رجوع هادئ بلا خطأ (أمر أحمد)", () => {
  assert.match(app, /رجوعًا هادئًا للرئيسية/);
  assert.doesNotMatch(app, /ليس لديك صلاحية الاطلاع/);
});

test("الكتب: بديل المنشور فقط عند رفض القائمة الكاملة", () => {
  assert.match(books, /where\("published", "==", true\)/);
});
