import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const js = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");

// التعليمات لا تظهر دائمًا: لا إرشاد لصق دائم ولا مقدمة مكررة في البحث
assert.ok(!html.includes("search-paste-hint"), "no permanent paste hint in html");
assert.ok(!js.includes("search-paste-hint"), "no permanent paste hint in js");
assert.ok(!js.includes("البحث السريع في الكنترول"), "no duplicated discover intro");

// أيقونة تعريف تفتح دليلًا تعليميًا
assert.ok(html.includes('id="btn-kontrol-help"'), "help info icon");
assert.ok(html.includes('id="kontrol-help-sheet"'), "help sheet");
assert.ok(js.includes("renderKontrolHelp") && js.includes("toggleKontrolHelp"), "help render/toggle");
assert.ok(js.includes("انسخ رسالة العميل من واتساب والصقها"), "paste taught inside help only");

// اسم الميزة قابل للنقر ويذهب إليها، وضمن صلاحية المستخدم فقط
assert.ok(js.includes("data-help-go") && js.includes("navigateTo(b.getAttribute(\"data-help-go\"))"), "feature name navigates");
assert.ok(js.includes("st.allowed()"), "help filtered by permission");
for (const id of ["books", "orders", "subscriptions", "settings-center", "access"]) {
  assert.ok(js.includes(`${id}:`) || js.includes(`"${id}":`), `guide for ${id}`);
}
console.log("kontrol-help-icon ok");
