import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { isMultiAuthorBook, primaryAuthorLabel, buildAuthorCapsuleHtml } from "../js/core/book-authors.js";

/* أمر أحمد 2026-12-23: المؤلفون المتعددون خيار اختياري نادر،
   الأصل مؤلف واحد، وخيار «كتاب مجموعة مؤلفين» في الإعدادات المتقدمة. */

test("الأصل مؤلف واحد: بلا حقل وبلا تعدد ليس مجموعة", () => {
  assert.equal(isMultiAuthorBook({ authorId: "a1", authorName: "راوي الشمال" }), false);
  assert.equal(isMultiAuthorBook({ authors: [{ id: "a1", name: "راوي الشمال" }], multiAuthor: false }), false);
  assert.equal(isMultiAuthorBook({}), false);
  assert.equal(primaryAuthorLabel({ authorId: "a1", authorName: "راوي الشمال" }), "راوي الشمال");
});

test("الحقل الصريح يفعّل المجموعة ولو بمؤلف واحد حاليًا", () => {
  assert.equal(isMultiAuthorBook({ authors: [{ id: "a1", name: "راوي الشمال" }], multiAuthor: true }), true);
});

test("كتاب قائم بأكثر من مؤلف يبقى مجموعة دون كسر ولو غاب الحقل", () => {
  const group = { authors: [{ id: "a1", name: "راوي الشمال" }, { id: "a2", name: "مؤلف ثانٍ" }] };
  assert.equal(isMultiAuthorBook(group), true);
  assert.equal(primaryAuthorLabel(group), "راوي الشمال وآخرون");
  assert.ok(buildAuthorCapsuleHtml(group).includes("وآخرون"));
  // حتى لو وُجد حقل خاطئ، لا يختفي مؤلف قائم من العرض
  assert.equal(isMultiAuthorBook({ ...group, multiAuthor: false }), true);
});

test("مصفوفة معاينة النشر: واحد ليس مجموعة، وأكثر مجموعة", () => {
  assert.equal(isMultiAuthorBook([{ id: "a1", name: "راوي الشمال" }]), false);
  assert.equal(isMultiAuthorBook([{ id: "a1", name: "راوي الشمال" }, { id: "a2", name: "ثانٍ" }]), true);
});

const bmPath = new URL("../js/modules/books-manager.js", import.meta.url);
if (existsSync(bmPath)) {
  const bm = readFileSync(bmPath, "utf8");
  test("الكنترول: خيار المجموعة في الإعدادات المتقدمة والأصل مفرد", () => {
    const adv = bm.indexOf('id="bp-layer-advanced"');
    const toggle = bm.indexOf('id="bk-multi-author"');
    assert.ok(adv > -1 && toggle > adv, "المفتاح داخل الإعدادات المتقدمة");
    assert.ok(bm.includes("كتاب مجموعة مؤلفين"));
    assert.ok(bm.includes('multiAuthor ? "المؤلفون *" : "المؤلف *"'));
    assert.ok(bm.includes("multiAuthor: multiAuthor || selectedAuthors.length > 1"));
    // لا إلغاء للمجموعة وفيها مشاركون حتى لا يضيع أحد
    assert.ok(bm.includes("أزل المشاركين أولًا"));
    // قائم متعدد يفتح مفعّلًا
    assert.ok(bm.includes("book?.multiAuthor === true || selectedAuthors.length > 1"));
  });
}
