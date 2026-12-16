import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const cu = readFileSync(new URL("../js/modules/customer-updates.js", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../js/core/catalog.js", import.meta.url), "utf8");
test("مركز التحديثات: متغيرات كاملة وبريد موحد وعملة الطلب", () => {
  for (const v of ["trackingLine", "subscriptionEndLine", "supportEmail", "currency", "paymentStatus"]) assert.match(cu, new RegExp(v));
  assert.match(cu, /OFFICIAL_SUPPORT_EMAIL = "info@safaqatkitabiya\.com"/);
  assert.doesNotMatch(cu, /publicSettings\?\.currency \|\| "ر\.س"/);
  assert.match(cu, /المجهول يُحذف فلا يصل العميل حرفياً/);
  assert.match(cu, /invoiceNumberOf/);
  assert.match(cu, /subscriptionEndOf/);
});
test("الجماعي مطفأ افتراضياً وحالته من مصدر واحد", () => {
  assert.match(catalog, /notifications\.bulk[\s\S]*?defaultOn: false/);
  assert.match(cu, /function bulkFlagOn\(\)/);
  assert.match(cu, /state\.status\?\.flags\?\.\["notifications\.bulk"\]/);
});
