import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseKontrolIntent, matchesIntentStatus, mergePinnedTools } from "../js/core/kontrol-tools.js";

const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const dash = readFileSync(new URL("../js/modules/dashboard-home.js", import.meta.url), "utf8");
const access = readFileSync(new URL("../js/modules/access-manager.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("فهم القصد كنظام SAAD: نوع وحالة وباقي الكلام بحث", () => {
  assert.deepEqual(parseKontrolIntent("طلبات معلقة"), { query: "", type: "order", status: "pending", understood: ["order", "pending"] });
  const i = parseKontrolIntent("كتب تاريخ");
  assert.equal(i.type, "book"); assert.equal(i.query, "تاريخ");
  assert.equal(parseKontrolIntent("نقطة توزيع الرياض").type, "distribution");
  assert.equal(parseKontrolIntent("اشتراكات نشطة").status, "active");
  assert.ok(matchesIntentStatus({ status: "pending_whatsapp" }, "pending"));
  assert.ok(!matchesIntentStatus({ status: "active" }, "pending"));
});

test("بحث عميق ضمن الصلاحية: وصف وعملاء واشتراكات وتوزيع وأقسام", () => {
  assert.ok(app.includes('["الوصف", b.description'));
  for (const c of ["users", "subscriptions", "packages", "distribution_points", "categories"]) {
    assert.ok(app.includes(`"${c}"`), c);
  }
  assert.ok(app.includes('can("events")') && app.includes('can("subscriptions")'));
  assert.ok(index.includes('data-search-filter="customer"'));
  assert.ok(index.includes('data-search-filter="distribution"'));
  assert.ok(app.includes("chosen.ctx"));
});

test("تثبيت: المستخدم لنفسه والمطوّر للموظفين، مقيد بالمسموح", () => {
  assert.deepEqual(mergePinnedTools(["books", "dev-studio"], ["orders"], ["books", "orders"]), ["orders", "books"]);
  assert.ok(dash.includes("المثبتة") && dash.includes("data-pin") && dash.includes("togglePin"));
  assert.ok(access.includes("data-pin-tool") && access.includes("byDev: true"));
});

test("وصول سريع: أيقونات كبيرة على سكة تمرير", () => {
  assert.ok(dash.includes("quick-rail") && dash.includes("overflow-x:auto"));
  assert.ok(dash.includes("width:56px;height:56px") && dash.includes("width:30px;height:30px"));
  assert.ok(dash.includes("مرّر يمينًا ويسارًا"));
});
