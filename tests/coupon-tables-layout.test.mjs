import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync("css/kontrol-redesign.css", "utf8");
const booksJs = fs.readFileSync("js/modules/books-manager.js", "utf8");
const internalJs = fs.readFileSync("js/modules/internal-system.js", "utf8");
const appNotifJs = fs.readFileSync("js/modules/app-notifications.js", "utf8");
const currencyJs = fs.readFileSync("js/modules/currency-manager.js", "utf8");
const shippingJs = fs.readFileSync("js/modules/shipping-manager.js", "utf8");
const cuJs = fs.readFileSync("js/modules/customer-updates.js", "utf8");
const assistantJs = fs.readFileSync("js/kontrol-assistant.js", "utf8");

test("Kontrol fair-space input-action CSS covers .input-with-action, .input-action-row, and .toolbar-filter-row", () => {
  assert.match(css, /\.input-with-action,\s*\.input-action-row\s*\{[^}]*display:\s*flex;/s);
  assert.match(css, /\.input-with-action\s*>\s*\.btn[^{]*\{[^}]*flex:\s*0 0 auto;[^}]*white-space:\s*nowrap;/s);
  assert.match(css, /\.toolbar-filter-row\s*>\s*\.btn[^{]*\{[^}]*flex:\s*0 0 auto;[^}]*white-space:\s*nowrap;/s);
  assert.match(assistantJs, /\.ka-form button\{[^}]*flex-shrink:0;white-space:nowrap/);
  assert.match(booksJs, /position:relative;flex:1 1 0%;min-width:0;/);
  assert.match(booksJs, /class="input-action-row is-wrap"/);
});

test("Kontrol mobile table CSS adapts all data-table-responsive tables cleanly without hiding data", () => {
  assert.match(css, /\.table-actions\s*\{[^}]*display:\s*inline-flex;[^}]*flex-wrap:\s*nowrap;/s);
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(css, /\.data-table\.data-table-responsive\s+tbody\s+tr\s*\{[^}]*display:\s*grid;/s);
  assert.match(css, /content:\s*attr\(data-label\);/);
  assert.match(css, /\.data-table\.data-table-responsive\.cu-ia-table\s+input\[type="text"\]/);
  assert.match(css, /\.data-table\.data-table-compact\s*\{[^}]*min-width:\s*0;/s);
  assert.doesNotMatch(css, /\.data-table\.data-table-responsive[^{]*\{[^}]*backdrop-filter:\s*blur/i);
});

test("All 16 screen tables in Kontrol opt into responsive mobile cards or compact layout with data-label and action rows", () => {
  // Inventory & internal system (7 tables)
  const internalResponsive = (internalJs.match(/data-table-responsive/g) || []).length;
  const internalCompact = (internalJs.match(/data-table-compact/g) || []).length;
  assert.equal(internalResponsive, 6, "internal-system should have 6 responsive card tables");
  assert.equal(internalCompact, 1, "internal-system royalties table should be compact 2-column");
  assert.match(internalJs, /<div class="table-actions">\s*\$\{can\("inventory\.receive"\)/);
  assert.match(internalJs, /data-inv-move=/);
  assert.match(internalJs, /data-inv-history=/);
  assert.match(internalJs, /class="cell-wide" data-label="المتوفر">بلا جرد بعد/);
  assert.equal((internalJs.match(/class="toolbar-filter-row"/g) || []).length, 3);

  // App notifications (1), currency (1), shipping (1)
  assert.equal((appNotifJs.match(/data-table-responsive/g) || []).length, 1);
  assert.match(appNotifJs, /data-label="وصل\/فشل"/);
  assert.equal((currencyJs.match(/data-table-responsive/g) || []).length, 1);
  assert.match(currencyJs, /data-label="قبل"/);
  assert.equal((shippingJs.match(/data-table-responsive/g) || []).length, 1);
  assert.match(shippingJs, /class="table-actions is-wrap"/);
  assert.match(shippingJs, /data-ship-edit=/);
  assert.match(shippingJs, /data-ship-del=/);

  // Customer updates (6 tables)
  assert.equal((cuJs.match(/data-table-responsive/g) || []).length, 6);
  assert.match(cuJs, /data-label="واتساب يدوي"/);
  assert.match(cuJs, /data-label="المزود\/الخطأ"/);
  assert.match(cuJs, /data-label="النوع\/الفاتورة"/);
  assert.match(cuJs, /data-cu-ia-test=/);
  assert.match(cuJs, /data-cu-ia-del=/);
  assert.match(cuJs, /data-cu-retry=/);
});
