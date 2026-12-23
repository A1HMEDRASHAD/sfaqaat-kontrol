import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const books = readFileSync(new URL("../js/modules/books-manager.js", import.meta.url), "utf8");

test("الدخول من المحتوى يعرض كل الكتب لا آخر كتاب مفتوح", () => {
  // بلا تركيز صريح يُصفَّر الاختيار فتظهر القائمة؛ focusId وحده يفتح كتابًا
  assert.match(books, /if \(ctx\.focusId\) \{[\s\S]*?\} else \{[\s\S]*?state\.selectedId = null;/);
  assert.match(books, /يعرض كل الكتب أولًا دائمًا/);
});

test("كل كتاب قائم يحتكم تلقائيًا لقالب النشر الجديد عند التحميل", () => {
  assert.match(books, /function normalizeBookToPublishTemplate\(book\)/);
  assert.match(books, /state\.books = booksSnap\.docs\.map\(\(d\) => normalizeBookToPublishTemplate/);
  assert.match(books, /const more = snap\.docs\.map\(\(d\) => normalizeBookToPublishTemplate/);

  // تنفيذ فعلي للدالة على كتاب قديم ناقص البيانات
  const start = books.indexOf("const PUBLISH_STATES");
  const end = books.indexOf("function authorVerified");
  const segment = books.slice(start, end);
  const factory = new Function(
    "AVAILABILITY_MODES",
    `${segment}; return normalizeBookToPublishTemplate;`
  );
  const normalize = factory({ both: {}, paper_only: {}, ebook_only: {}, paper_out_of_stock: {} });

  const legacy = normalize({ id: "b1", title: "يمنستان", authorId: "a1", authorName: "راوي الشمال", published: true, paperPrice: 120 });
  assert.equal(legacy.publishState, "published");
  assert.equal(legacy.published, true);
  assert.deepEqual(legacy.authors, [{ id: "a1", name: "راوي الشمال" }]);
  assert.equal(legacy.authorId, "a1");
  assert.deepEqual(legacy.tags, []);
  assert.equal(legacy.availability, "both");
  assert.equal(legacy.previewPercent, 10);
  assert.equal(legacy.paperPrice, 120);
  assert.equal(legacy.isFeatured, false);
  assert.equal(legacy.viewsCount, 0);
  assert.ok(Number.isInteger(legacy.publishYear));

  const hidden = normalize({ id: "b2", title: "مسودة قديمة", published: false });
  assert.equal(hidden.publishState, "draft");
  assert.equal(hidden.published, false);

  const soon = normalize({ id: "b3", title: "قادم", publishState: "coming_soon", paperPrice: 99, oldPaperPrice: 150 });
  assert.equal(soon.paperPrice, 0, "قريبًا بلا سعر كما في القالب");
  assert.equal(soon.oldPaperPrice, null);
  assert.equal(soon.published, true);
});
