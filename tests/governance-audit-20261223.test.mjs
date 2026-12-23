import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const app = read("../js/app.js");
const home = read("../js/modules/dashboard-home.js");
const orders = read("../js/modules/orders-invoices.js");
const team = read("../js/modules/team-support.js");
const tools = read("../js/core/kontrol-tools.js");
const ui = read("../js/core/ui.js");
const alerts = read("../js/kontrol-alerts.js");

test("كل قسم بصلاحيته وحده: لا كتب تفتح أقسامًا ولا إدارة تتجاوز", () => {
  assert.match(app, /allowed: \(\) => can\("categories"\),/);
  assert.doesNotMatch(app, /allowed: \(\) => isAdminOrDev\(\)/);
  assert.match(app, /allowed: \(\) => can\("employees\.view"\) \|\| can\("audit\.view"\)/);
  assert.match(team, /if \(can\("employees\.view"\)\) tabs\.push\("staff"\)/);
});

test("مركز الطلبات: صفحاته بصلاحياتها وصاحب الشحن/التحديثات يدخله", () => {
  assert.match(app, /can\("orders"\) \|\| can\("settings\.shipping_view"\)/);
  assert.match(orders, /id: "orders", label: "الطلبات", icon: "receipt", show: can\("orders"\)/);
  assert.match(orders, /show: can\("subscriptions\.edit_packages"\)/);
  assert.match(orders, /show: can\("orders\.view"\)/);
  assert.match(orders, /state\.page = pages\[0\]\?\.id/);
  assert.match(orders, /if \(can\("orders"\)\) await loadOrders/);
});

test("الرئيسية والبحث: لا عدّاد ولا نتيجة بلا صلاحية قسمها", () => {
  assert.doesNotMatch(home, /can\("authors"\) \|\| can\("books"\)/);
  assert.doesNotMatch(app, /can\("authors"\) \|\| can\("books"\)/);
  assert.doesNotMatch(app, /can\("subscriptions"\) \|\| isAdminOrDev\(\)/);
  assert.match(home, /can\("books"\) \|\| can\("authors"\) \|\| can\("orders"\) \|\| can\("subscriptions"\)/);
});

test("أدوات البحث المنفردة بصلاحية فعلها", () => {
  assert.match(app, /if \(entry\.perm && !can\(entry\.perm\)\) continue;/);
  for (const perm of ["books.create", "authors.create", "coupons.create", "contracts.create", "subscriptions.edit_packages"])
    assert.ok(tools.includes(`perm: "${perm}"`), perm);
});

test("لا خطأ صلاحية يراه الموظف أبدًا", () => {
  assert.match(ui, /رفض صلاحية ليس خطأً يراه الموظف/);
  for (const src of [app, home, orders, team]) assert.doesNotMatch(src, /يحتاج صلاحية [a-z]+\./);
});

test("جرس التنبيهات لمن تصله تنبيهات بصلاحيته فقط", () => {
  assert.match(alerts, /function alertsAllowed\(\)/);
  assert.match(alerts, /can\("orders\.view"\) \|\| can\("subscriptions\.view"\) \|\| can\("support\.reply"\)/);
  assert.match(alerts, /btn-kontrol-alerts"\)\?\.remove\(\)/);
});
