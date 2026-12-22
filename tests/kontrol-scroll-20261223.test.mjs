import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("search results scroll vertically and never shrink content", () => {
  const css = read("css/kontrol-search.css");
  assert.match(css, /\.search-page \.search-page-results\{[^}]*overflow-y:auto;overflow-x:hidden/);
  assert.match(css, /\.search-page \.search-page-results\{[^}]*touch-action:pan-y/);
  assert.match(css, /\.search-page \.search-page-results\{[^}]*display:block/);
});

test("no horizontal strip traps vertical touch scrolling", () => {
  const css = read("css/kontrol-search.css");
  for (const sel of [".search-chips-scroll", ".filter-pills-row", ".subtabs-strip", ".wizard-steps", ".cu-tabs", ".data-table-wrap", ".quick-rail"]) {
    assert.ok(css.includes(sel), sel);
  }
  assert.match(css, /touch-action:pan-x pan-y/);
  assert.doesNotMatch(css, /touch-action:pan-x;/);
  assert.match(read("js/modules/dashboard-home.js"), /\.quick-rail\{[^}]*touch-action:pan-x pan-y/);
});

test("recent chips wrap inside the screen instead of overflowing", () => {
  const css = read("css/kontrol-search.css");
  assert.match(css, /\.search-page \.search-chips-scroll\{[^}]*flex-wrap:wrap[^}]*overflow:visible/);
  assert.match(css, /\.search-recent-chip\{[^}]*max-width:100%/);
});

test("modal and customer cards keep scrolling without shrinking children", () => {
  const css = read("css/kontrol-search.css");
  assert.match(css, /\.modal-body>\*\{flex:0 0 auto\}/);
  assert.match(css, /\.cu-cards\{touch-action:pan-y/);
  assert.match(read("css/customer-updates.css"), /max-height: max\(240px, calc\(100dvh - 340px\)\)/);
});

test("page overflow-x uses clip so it creates no scroll trap", () => {
  assert.match(read("css/variables.css"), /overflow-x: clip;/);
});
