import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  visibleAnalyticsSections, canExportSection, timeSeries, growth,
  groupCount, buildExport, toCsv
} from "../js/core/analytics.js";

const mod = readFileSync(new URL("../js/modules/analytics-studio.js", import.meta.url), "utf8");
const home = readFileSync(new URL("../js/modules/dashboard-home.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../css/analytics-studio.css", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

const canFrom = (set) => (p) => set.includes(p) ||
  set.some((k) => k.startsWith(`${p}.`));

test("الحوكمة: كل موظف يرى أقسامه فقط، والمطور وحده قسم المطور", () => {
  const support = visibleAnalyticsSections(canFrom(["support.view", "reviews.view"])).map((s) => s.id);
  assert.deepEqual(support, ["overview", "support"]);
  const orders = visibleAnalyticsSections(canFrom(["orders.view"])).map((s) => s.id);
  assert.ok(orders.includes("sales") && orders.includes("customers"));
  assert.ok(!orders.includes("accounting") && !orders.includes("developer"));
  const dev = visibleAnalyticsSections(() => true, true).map((s) => s.id);
  assert.equal(dev.length, 12);
  assert.ok(dev.includes("developer") && dev.includes("saad") && dev.includes("team"));
});

test("التصدير محتكِم بصلاحية التقارير أو القسم", () => {
  assert.equal(canExportSection("sales", canFrom(["orders.view"])), false);
  assert.equal(canExportSection("sales", canFrom(["orders.export"])), true);
  assert.equal(canExportSection("content", canFrom(["reports.export"])), true);
  assert.equal(canExportSection("team", canFrom([]), true), true);
});

test("المحرك: سلسلة زمنية ونمو وتجميع", () => {
  const now = Date.now();
  const rows = [
    { createdAt: { seconds: now / 1000 - 86400 }, total: 100, status: "delivered" },
    { createdAt: { seconds: now / 1000 - 2 * 86400 }, total: 50, status: "delivered" },
    { createdAt: { seconds: now / 1000 - 40 * 86400 }, total: 30, status: "cancelled" }
  ];
  const series = timeSeries(rows, 7, (r) => r.total, now);
  assert.equal(series.reduce((a, s) => a + s.value, 0), 150);
  const g = growth(rows, 30, (r) => r.total, now);
  assert.equal(g.cur, 150);
  assert.equal(g.prev, 30);
  assert.equal(groupCount(rows, (r) => r.status)[0].value, 2);
});

test("التصدير بصيغ مختلفة بحسب البيانات", () => {
  const sections = [{ title: "المبيعات", kpis: [{ label: "الإيراد", value: 150 }],
    rows: [["الفاتورة", "الإجمالي"], ["INV-1", 100]] }];
  assert.match(buildExport("csv", "تقرير", sections), /INV-1/);
  assert.match(buildExport("excel", "تقرير", sections), /\t/);
  assert.equal(JSON.parse(buildExport("json", "تقرير", sections)).sections[0].title, "المبيعات");
  assert.match(buildExport("md", "تقرير", sections), /\| الفاتورة/);
  assert.match(buildExport("html", "تقرير", sections), /dir="rtl"/);
  assert.match(toCsv([["أ,ب"]]), /"أ,ب"/);
});

test("الصفحة: أقسام كاملة ورسوم وبلا منبثقات ولا قوائم أصلية", () => {
  for (const id of ["overview", "sales", "subscriptions", "content", "saad", "customers",
    "support", "marketing", "team", "inventory", "accounting", "developer"])
    assert.match(mod, new RegExp(`sections\\.${id} =`));
  assert.match(mod, /lineChart/);
  assert.match(mod, /barChart/);
  assert.match(mod, /donut/);
  assert.match(mod, /weekdaySeries/);
  assert.doesNotMatch(mod, /openModal|confirmAction|<select/);
  /* لا يُحمَّل مصدر بلا صلاحيته */
  assert.match(mod, /if \(s\.devOnly \? !isDeveloper\(\) : !can\(s\.perm\)\) return;/);
});

test("بطاقة الرئيسية تفتح الاستوديو، والتنسيق مسجل ومتكيف", () => {
  assert.match(home, /class="small-action is-analytics" data-go="analytics"/);
  assert.doesNotMatch(home, /data-scroll-to/);
  assert.match(app, /id: "analytics"/);
  assert.match(app, /AnalyticsStudio/);
  assert.match(index, /analytics-studio\.css\?v=20261223p29/);
  assert.match(sw, /analytics-studio\.js/);
  assert.match(css, /@media \(min-width:760px\)/);
  assert.match(css, /@media print/);
});
