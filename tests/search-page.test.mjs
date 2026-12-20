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
  "kontrol-search-sort",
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

// CSS: هوية Garnet بدون ضبابية على البطاقة الكاملة وتوازن الأقواس
assert.match(css, /\.search-page-card\s*\{[^}]*backdrop-filter:\s*none\s*!important/s);
assert.match(css, /\.search-filter-chip\.is-active[\s\S]*?#C4324B/);
assert.match(css, /:root\[data-sfq-theme="dark"\]\s+\.search-filter-chip\.is-active[\s\S]*?#C8374F/);
assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, "balanced braces");
assert.ok(!/#C62828|#8E1414|#9B1C1C/i.test(css), "no old red palette");

console.log("kontrol search page OK");
