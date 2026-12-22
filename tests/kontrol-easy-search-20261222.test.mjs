import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deepSearchText, rankSearchItems } from "../js/core/search-logic.js";
import { sanitizeEasyTools, shouldPromptEasy, EASY_PROMPT_INTERVAL_MS } from "../js/core/easy-mode.js";

const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const dash = readFileSync(new URL("../js/modules/dashboard-home.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("كل حقول السجل قابلة للبحث، والأسرار والصور خارج الفهرس", () => {
  const rec = { id: "x1", title: "كتاب", description: "حكاية عن مدينة النحاس", customer: { city: "تعز", note: "يتصل مساءً" }, token: "SECRETVALUE", coverUrl: "https://example.com/a.jpg", tags: ["تاريخ"] };
  const text = deepSearchText(rec);
  assert.match(text, /النحاس/); assert.match(text, /تعز/); assert.match(text, /مساءً/);
  assert.doesNotMatch(text, /SECRETVALUE/); assert.doesNotMatch(text, /example\.com/);
  const items = [{ title: "كتاب", fields: [["كل الحقول", text, 26]] }];
  assert.equal(rankSearchItems(items, "النحاس").length, 1);
  assert.equal(rankSearchItems(items, "تعز").length, 1);
});

test("خطأ حرف واحد لا يضيّع النتيجة", () => {
  const items = [{ title: "الاشتراكات", fields: [["العنوان", "الاشتراكات", 100]] }];
  assert.equal(rankSearchItems(items, "الاشتراكت").length, 1);
});

test("الفهرس بلا حد عددي وكل مجموعة بصلاحيتها فقط", () => {
  assert.match(app, /getDocs\(collection\(db, name\)\)/);
  assert.doesNotMatch(app.slice(app.indexOf("async function ensureSearchIndex"), app.indexOf("function openSearchPage")), /limit\(/);
  for (const gate of ['can("contracts.view")', 'can("coupons")', 'can("support")', 'can("employees.view")', 'can("accounting.view")', "isDeveloper()"]) {
    assert.ok(app.includes(gate), gate);
  }
  assert.doesNotMatch(app, /books_private|authors_private/);
  assert.match(index, /data-search-filter="record"/);
});

test("الوضع السهل: أدوات مسموحة فقط، وتنبيه أسبوعي لمن لم يفعّله", () => {
  assert.deepEqual(sanitizeEasyTools(["books", "dev-studio", "books", "home"], ["books", "orders"]), ["books"]);
  const now = 1_000_000_000_000;
  assert.equal(shouldPromptEasy({ enabled: false, lastPromptAt: 0 }, now), true);
  assert.equal(shouldPromptEasy({ enabled: false, lastPromptAt: now - 1000 }, now), false);
  assert.equal(shouldPromptEasy({ enabled: false, lastPromptAt: now - EASY_PROMPT_INTERVAL_MS }, now), true);
  assert.equal(shouldPromptEasy({ enabled: true, lastPromptAt: 0 }, now), false);
  assert.match(dash, /فعّل الوضع السهل/);
  assert.match(dash, /easy-grid/);
  assert.match(dash, /غيّر أدواتي/);
  assert.match(sw, /easy-mode\.js/);
});

test("بحث واحد فقط: لا خانات بحث داخل الأقسام", () => {
  const files = ["app-notifications","authors-manager","books-manager","categories-manager","contracts-manager","customer-updates","internal-system","orders-invoices","subscriptions-packages"];
  for (const f of files) {
    const src = readFileSync(new URL(`../js/modules/${f}.js`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /type="search"/, f);
  }
  const quotes = readFileSync(new URL("../js/quotes-settings.js", import.meta.url), "utf8");
  assert.doesNotMatch(quotes, /type="search"/);
  // خانة البحث الموحد الوحيدة في index، والمنتقيات داخل النماذج فقط
  assert.equal((index.match(/type="search"/g) || []).length, 1);
});

test("الوضع السهل متكيف: المختار وحده في الواجهة كلها كصلاحيات مؤقتة", async () => {
  const { easyFocusIds, easyRouteAllowed } = await import("../js/core/easy-mode.js");
  const allowed = ["books", "orders", "dev-studio"];
  assert.deepEqual(easyFocusIds({ enabled: true, tools: ["dev-studio"] }, allowed), ["dev-studio"]);
  assert.deepEqual(easyFocusIds({ enabled: false, tools: ["dev-studio"] }, allowed), []);
  assert.equal(easyRouteAllowed({ enabled: true, tools: ["dev-studio"] }, allowed, "dev-studio"), true);
  assert.equal(easyRouteAllowed({ enabled: true, tools: ["dev-studio"] }, allowed, "books"), false);
  assert.equal(easyRouteAllowed({ enabled: true, tools: ["books", "orders"] }, allowed, "orders"), true);
  // الدوك والتبويبات والبحث والدليل كلها مقيدة بالمختار، وأداة واحدة تُفتح مباشرة
  assert.match(app, /function easyFocus\(\)/);
  assert.match(app, /focus\.set\.has\(st\.id\)/);
  assert.match(app, /pool = pool\.filter\(\(item\) => focusNow\.set\.has\(item\.route\)\)/);
  assert.match(app, /easy-focus-bar/);
  assert.match(dash, /chosen\.length === 1\) navigateTo\(chosen\[0\]\)/);
  assert.match(dash, /easy\.tools\.length === 1\) \{ navigateTo\(easy\.tools\[0\]\)/);
});
