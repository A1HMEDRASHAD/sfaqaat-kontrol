import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const js = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../css/kontrol-redesign.css", import.meta.url), "utf8");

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
assert.match(css, /body\.is-search-page\s+\.app-banner[\s\S]*?display:\s*none\s*!important/);
assert.match(css, /\.search-page\s*\{[^}]*min-height:\s*100dvh/s);
assert.match(css, /\.search-page-card\s*\{[^}]*backdrop-filter:\s*none\s*!important[^}]*border-radius:\s*0\s*!important[^}]*border:\s*none\s*!important[^}]*box-shadow:\s*none\s*!important/s);
assert.ok(!html.includes('search-page-bar'), "old top search bar replaced by SAAD topbar + floating bottom bar");
assert.ok(html.includes('class="search-topbar"') && html.includes('search-topbar-title'), "SAAD search topbar cloned");
assert.ok(html.includes('search-bar-row search-bottom-bar'), "SAAD floating bottom search bar cloned");
assert.ok(html.includes('search-filter-card') && html.includes('search-chip-wrap'), "SAAD filter card with wrapped capsules cloned");
assert.ok(!html.includes('<select id="kontrol-search-sort"'), "native sort select replaced by SAAD glass sort sheet");
assert.ok(js.includes('data-kontrol-search-sort') && js.includes('is-typing'), "custom sort + typing behaviour wired");
assert.match(css, /\.search-bottom-bar \.search-field-shell\{[^}]*backdrop-filter:blur\(28px\)/s);
assert.match(css, /body\.is-search-page \.search-page \.search-bar-row\.search-bottom-bar\{position:fixed!important/);
assert.match(css, /\.search-filter-chip\.is-active[\s\S]*?#C4324B/);
assert.match(css, /:root\[data-sfq-theme="dark"\]\s+\.search-filter-chip\.is-active[\s\S]*?#C8374F/);
assert.match(css, /button\[aria-busy="true"\]/);
assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, "balanced braces");
assert.ok(!/#C62828|#8E1414|#9B1C1C/i.test(css), "no old red palette");


// بحث الجوال: احتواء كامل داخل الشاشة، لا قص ولا اتساع خارج الجهاز
assert.ok(css.includes("بحث الجوال أحمد 2026-12-20"), "mobile search containment layer");
assert.match(css, /\.search-page\{[^}]*overflow-x:clip/);
assert.match(css, /\.search-quick-grid\{[^}]*repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css, /\.search-overlay-results[^{]*\{display:block;width:100%;max-width:100%;min-width:0/);

console.log("kontrol search page OK");
