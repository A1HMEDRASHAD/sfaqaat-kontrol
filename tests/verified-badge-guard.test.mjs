import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/* حارس شارة التوثيق الصارمة في الكنترول: isVerified===true وبريد مرتبط
 * معاً؛ الحفظ لا يمنح التوثيق من البريد وحده، والشارة verified-crimson. */

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? jsFiles(path) : entry.name.endsWith(".js") ? [path] : [];
  });
}

test("guard: no OR verification anywhere in kontrol js", () => {
  for (const file of jsFiles("js")) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /isVerified\s*\|\|/, `${file}: isVerified OR`);
    assert.doesNotMatch(source, /\|\|\s*Boolean\(linkedEmail\)/, `${file}: linkedEmail OR`);
    assert.doesNotMatch(source, /verified-badge/, `${file}: legacy badge shape`);
  }
});

test("guard: authors manager gates badge strictly and save never auto-verifies from email", () => {
  const src = readFileSync("js/modules/authors-manager.js", "utf8");
  assert.match(src, /author\.isVerified === true &&\s*\(String\(author\.linkedEmail \|\| ""\)\.trim\(\) !== "" \|\| author\.hasLinkedEmail === true\)/);
  assert.match(src, /const verified = isStrictlyVerifiedAuthor\(a\);/);
  assert.match(src, /const verified = isStrictlyVerifiedAuthor\(au\);/);
  assert.match(src, /isVerified: document\.getElementById\("au-verified"\)\.checked === true,/);
  assert.match(src, /author\?\.isVerified === true \? "checked" : ""/);
  assert.match(src, /class="verified-crimson"/);
});

test("guard: books manager never labels email-only author as verified", () => {
  const src = readFileSync("js/modules/books-manager.js", "utf8");
  // نفس الشرط الصارم مركزيًا في authorVerified وتستعمله كل الأسطح
  assert.match(src, /function authorVerified\(author\) \{\s*return author\?\.isVerified === true &&\s*\(String\(author\.linkedEmail \|\| ""\)\.trim\(\) !== "" \|\| author\.hasLinkedEmail === true\);/);
  assert.match(src, /authorVerified\(a\) \? "مؤلف موثّق لدى الدار"/);
});

test("guard: crimson badge shape matches the store", () => {
  const css = readFileSync("css/components.css", "utf8");
  assert.match(css, /\.verified-crimson\{display:inline-flex;align-items:center;justify-content:center;color:var\(--crimson-badge,#C4324B\);flex-shrink:0\}/);
  assert.match(css, /\.verified-crimson i,\.verified-crimson svg\{width:16px;height:16px;fill:var\(--crimson-badge,#C4324B\);color:#fff\}/);
});
