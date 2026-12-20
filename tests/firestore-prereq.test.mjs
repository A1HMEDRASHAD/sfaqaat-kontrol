import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
test("بريد المؤلف عبر authors_private عند الجسر لا الوثيقة العامة", () => {
  const am = read("../js/modules/authors-manager.js");
  assert.match(am, /fetchAuthorsPrivateViaBridge/);
  assert.match(am, /saveAuthorPrivateViaBridge/);
  assert.ok(!/payload = \{[^}]*linkedEmail,/.test(am));
  assert.match(read("../js/modules/books-manager.js"), /fetchAuthorsPrivateViaBridge/);
});
