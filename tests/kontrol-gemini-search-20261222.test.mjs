import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { synonymCombinationCount, synonymsOf } from "../js/core/search-synonyms.js";
import { rankSearchItems, normalizeSearchText } from "../js/core/search-logic.js";

const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../css/kontrol-search.css", import.meta.url), "utf8");
const redesign = readFileSync(new URL("../css/kontrol-redesign.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("مصفوفة المرادفات تولّد آلاف التركيبات", () => {
  assert.ok(synonymCombinationCount() > 10000, String(synonymCombinationCount()));
  assert.ok(synonymsOf("لون").includes("مظهر"));
  assert.ok(synonymsOf("عايز").length > 3);
});

test("البحث بالمرادف يجد الإعداد بغير اسمه الرسمي", () => {
  const items = [
    { title: "المظهر والهوية", fields: [["الأداة", "المظهر والهوية", 98], ["كلمات", "ثيم ألوان", 78]] },
    { title: "الطلبات", fields: [["القسم", "الطلبات", 95]] }
  ];
  const hits = rankSearchItems(items, "لون", 5);
  assert.equal(hits[0].item.title, "المظهر والهوية");
  assert.equal(normalizeSearchText("الإعداداتُ"), "الاعدادات");
});

test("شريط بحث واحد في التدفق فوق لوحة المفاتيح، بلا حدود حمراء ولا إطار داخلي", () => {
  assert.match(app, /visualViewport/);
  assert.match(app, /--vvh/);
  assert.doesNotMatch(app, /--kb-inset/);
  assert.doesNotMatch(css, /kb-inset/);
  assert.match(html, /interactive-widget=resizes-content/);
  assert.match(html, /kontrol-search\.css/);
  assert.match(css, /\.search-bar-row\.search-bottom-bar\{[^}]*position:static!important/);
  assert.match(css, /\.search-page \.search-input:focus,[\s\S]*?outline:0!important/);
  assert.match(css, /font-size:16px/);
  assert.doesNotMatch(redesign, /search-bottom-bar/);
});

test("فلاتر بعدّاد وبحث أخير 8 ونتائج مصنفة بتظليل ومسار وبطاقة حسم لصق", () => {
  assert.match(html, /kontrol-search-filters-count/);
  assert.match(app, /activeFilters/);
  assert.match(app, /slice\(0, 8\)/);
  assert.match(app, /ks-highlight/);
  assert.match(app, /TYPE_PATH/);
  assert.match(app, /ks-paste-card/);
  assert.match(app, /أيّها تقصد/);
});
