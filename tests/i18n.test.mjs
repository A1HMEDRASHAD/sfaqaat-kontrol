import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import { ENTRIES, DICT, translateString, normalizeLang, getLang, setLang, formatNumber, formatDate, formatCurrency } from "../js/i18n.js";
import { parseQuotesImport } from "../js/core/quotes-import.js";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("dictionary is large with en/tr parity and no duplicate Arabic keys", () => {
  assert.ok(ENTRIES.length >= 700, `entries=${ENTRIES.length}`);
  assert.equal(new Set(ENTRIES.map(([ar]) => ar)).size, ENTRIES.length);
  assert.equal(Object.keys(DICT.en).length, ENTRIES.length);
  assert.equal(Object.keys(DICT.tr).length, ENTRIES.length);
  for (const [ar, en, tr] of ENTRIES) assert.ok(ar && en && tr, ar);
});

test("exact, longest-phrase and word-boundary translation", () => {
  assert.equal(translateString("حذف", "en"), "Delete");
  assert.equal(translateString("حذف الكتاب نهائياً", "en"), "Delete book permanently");
  assert.equal(translateString("تم حفظ الإعدادات بنجاح.", "en"), "Settings saved successfully.");
  assert.equal(translateString("المقتطف بالإنجليزية", "tr"), "İngilizce alıntı");
  // حدود الكلمات: لا تُترجم كلمة داخل كلمة أخرى
  assert.equal(translateString("مميز", "en"), "Featured");
  assert.equal(translateString("العروض والكوبونات", "en"), "Offers & coupons");
  assert.equal(translateString("حذف", "ar"), "حذف");
  assert.equal(translateString("Safaqat 123", "en"), "Safaqat 123");
  assert.equal(normalizeLang("tr-TR"), "tr");
  assert.equal(normalizeLang("fr"), "ar");
});

test("Intl helpers follow the UI language", () => {
  assert.equal(formatNumber(1234.5, undefined, "en"), "1,234.5");
  assert.equal(formatNumber(1234.5, undefined, "tr"), "1.234,5");
  assert.ok(formatDate("2026-12-21T00:00:00Z", { year: "numeric" }, "en").includes("2026"));
  assert.ok(formatCurrency(10, "EGP", "en").includes("10"));
});

test("wiring: index loads i18n first, sw caches it, assistant sends language", () => {
  const index = read("../index.html"), sw = read("../sw.js"), assistant = read("../js/kontrol-assistant.js");
  assert.ok(index.indexOf("./js/i18n.js") < index.indexOf("./js/app.js"));
  assert.ok(index.includes('localStorage.setItem("safaqat-lang","ar")'));
  assert.ok(index.includes('document.documentElement.dir="rtl"'));
  assert.ok(sw.includes('"./js/i18n.js"') && sw.includes('"./js/core/quotes-import.js"'));
  assert.ok(assistant.includes("language: getLang()"));
  const i18n = read("../js/i18n.js");
  for (const needle of ["placeholder", "title", "aria-label", "لا منتقي لغة في الكنترول", "data-no-i18n", "documentElement.dir"])
    assert.ok(i18n.includes(needle), needle);
});

test("kontrol is Arabic only", () => {
  assert.equal(getLang(), "ar");
  assert.equal(setLang("en"), "ar");
  assert.equal(setLang("tr"), "ar");
});

test("quotes CRUD fields saved to author_quotes, existing docs preserved on edit", () => {
  const ai = read("../js/kontrol-ai.js");
  for (const id of ["sq-text-en", "sq-text-tr", "sq-author-en", "sq-author-tr", "sq-source", "sq-source-en", "sq-source-tr", "sq-tags", "sq-categories", "sq-taste"])
    assert.ok(ai.includes(`id="${id}"`), id);
  for (const field of ["textEn", "textTr", "authorEn", "authorTr", "sourceEn", "sourceTr"])
    assert.ok(ai.includes(field), field);
  assert.ok(ai.includes('collection(db, "author_quotes")'));
  assert.ok(ai.includes("updateDoc(doc(db, \"author_quotes\", id)"));
  assert.ok(ai.includes("deleteDoc(doc(db, \"author_quotes\", id))"));
  assert.ok(ai.includes("writeBatch(db)"));
  assert.ok(ai.includes('doc(db, "settings", "quotes")') && ai.includes("rotationSeconds"));
  // التعديل لا يفرض published/kind/createdAt من جديد
  const editBlock = ai.slice(ai.indexOf("await updateDoc"), ai.indexOf("await updateDoc") + 300);
  assert.ok(!editBlock.includes("published") && !editBlock.includes("createdAt"));
});

test("batch import parses JSON and CSV/TSV with translations, tags, categories, taste", () => {
  const json = parseQuotesImport(JSON.stringify([
    { text: "نص", author: "كاتب", source: "كتاب", textEn: "Text", authorEn: "Writer", textTr: "Metin", authorTr: "Yazar", tags: "حكمة، أمل", categories: ["أدب"], taste: "هادئ" },
    { text: "نص", author: "كاتب" },
    { text: "بلا كاتب" }
  ]));
  assert.equal(json.quotes.length, 1);
  assert.equal(json.duplicates, 1);
  assert.equal(json.invalid, 1);
  assert.deepEqual(json.quotes[0].tags, ["حكمة", "أمل"]);
  assert.deepEqual(json.quotes[0].categories, ["أدب"]);
  assert.equal(json.quotes[0].taste, "هادئ");

  const csv = parseQuotesImport('text,author,source,textEn,authorEn\n"نص, بفاصلة",كاتب,مصدر,Text,Writer');
  assert.equal(csv.quotes[0].text, "نص, بفاصلة");
  assert.equal(csv.quotes[0].authorEn, "Writer");

  const tsv = parseQuotesImport("نص أول\tكاتب أول\tمصدر أول");
  assert.equal(tsv.format, "tsv");
  assert.equal(tsv.quotes[0].source, "مصدر أول");
  assert.throws(() => parseQuotesImport("[{bad json"));
});
