import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const js = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../css/kontrol-search.css", import.meta.url), "utf8");
const redesign = fs.readFileSync(new URL("../css/kontrol-redesign.css", import.meta.url), "utf8");

// أيقونة البحث العلوية كما هي وتفتح صفحة بحث كاملة بدون نافذة منبثقة
assert.ok(html.includes('id="btn-open-search-overlay"'), "top search icon preserved");
assert.ok(html.includes('id="search-page"'), "dedicated search page section");
assert.ok(!html.includes('id="search-overlay"'), "no popup search overlay");

// أدوات البحث والتصفية
for (const type of ["all", "book", "author", "order", "suborder", "section"]) {
  assert.ok(html.includes(`data-search-filter="${type}"`), `missing filter chip: ${type}`);
}
for (const id of [
  "global-quick-search",
  "btn-clear-global-search",
  "btn-back-from-search",
  "btn-kontrol-search-sort",
  "kontrol-search-sort-sheet",
  "btn-kontrol-search-filters-toggle",
  "btn-kontrol-search-voice",
  "kontrol-search-result-count",
  "btn-kontrol-search-load-more"
]) {
  assert.ok(html.includes(`id="${id}"`), `missing control #${id}`);
}

// تكامل الصفحة والصلاحيات والرابط القابل للمشاركة
assert.ok(js.includes('if (targetId === "search")'), "navigateTo handles search page");
assert.ok(js.includes('if (deepView === "search")'), "deep link ?view=search supported");
assert.ok(js.includes("btn-refresh-search-index") && js.includes("btn-kontrol-search-share"));
assert.ok(js.includes("btn-clear-kontrol-recents") && js.includes("data-remove-recent"));
assert.ok(js.includes("searchDebounceTimer"), "debounced input preserved");
assert.ok(js.includes("authorAvatarSrc"), "author avatar fallback preserved");
assert.ok(js.includes("Math.max(pool.length, 500)"), "rank full pool before filtering");
assert.ok(js.includes("syncKontrolSearchUrl()"), "sync q/type/sort to URL");
assert.ok(js.includes("allowedByType"), "permission-aware filter chips");

// CSS: صفحة بحث كاملة ملء الشاشة دون إطار بطاقة ولا ضبابية وتوازن الأقواس
assert.match(css, /body\.is-search-page \.app-banner,[\s\S]*?display:none!important/);
assert.match(css, /\.search-page\{[\s\S]*?height:var\(--vvh,100dvh\)/);
assert.match(css, /\.search-page-card\{[\s\S]*?display:flex;flex-direction:column/);
assert.ok(!html.includes('search-page-bar'), "no old top search bar");
assert.ok(html.includes('class="search-topbar"') && html.includes('search-topbar-title'), "clean search topbar");
assert.ok(html.includes('search-bar-row search-bottom-bar'), "single bottom search bar");
assert.ok(html.includes('search-filter-card') && html.includes('search-chip-wrap'), "filter card with wrapped capsules");
assert.ok(!html.includes('<select id="kontrol-search-sort"'), "native sort select replaced by custom sort sheet");
assert.ok(js.includes('data-kontrol-search-sort') && js.includes('is-typing'), "custom sort + typing behaviour wired");
assert.match(css, /\.search-bottom-bar \.search-field-shell\{[\s\S]*?background:#fff/);
assert.match(css, /\.search-bar-row\.search-bottom-bar\{[\s\S]*?position:static!important/);
assert.ok(!redesign.includes("search-bottom-bar"), "old floating-bar layers demolished");
assert.match(css, /\.search-filter-chip\.is-active\{background:#7A1C2E/);
assert.match(css, /:root\[data-sfq-theme="dark"\] \.search-page \.search-filter-chip\.is-active\{background:#C85A6E/);
assert.match(redesign, /button\[aria-busy="true"\]/);
assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, "balanced braces");
assert.ok(!/#C62828|#8E1414|#9B1C1C/i.test(css), "no old red palette");


// بحث الجوال: احتواء كامل داخل الشاشة، لا قص ولا اتساع خارج الجهاز
assert.ok(css.includes("بناء جديد نظيف"), "clean search rebuild layer");
assert.match(css, /\.search-page-card\{[\s\S]*?overflow:hidden/);
assert.match(css, /\.search-quick-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css, /\.search-page \.search-page-results\{[\s\S]*?flex:1 1 auto;min-height:0;overflow-y:auto/);

console.log("kontrol search page OK");
