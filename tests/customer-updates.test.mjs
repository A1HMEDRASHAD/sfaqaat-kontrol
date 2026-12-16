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
test("بطاقة إعداد المزودين للمطور فقط والأسرار لا تعود ولا تُسجل", () => {
  assert.match(cu, /function renderProviderConfigCard\(\) \{\n  if \(!isDeveloper\(\)\) return "";/);
  assert.match(cu, /إعداد مزودي واتساب والبريد \(للمطور فقط\)/);
  assert.match(cu, /مفتاح WhatsApp API الرئيسي/);
  assert.match(cu, /Phone Number ID/);
  assert.match(cu, /WABA ID/);
  assert.match(cu, /\/notifications\/provider-config/);
  assert.match(cu, /\/notifications\/provider-config\/test/);
  assert.match(cu, /type="password"/);
  assert.match(cu, /PROVIDER_CONFIG_ENCRYPTION_KEY|envName/);
  assert.match(cu, /التعايش/);
  assert.match(cu, /Brevo/);
  assert.match(cu, /Mailjet/);
  // سجل التدقيق بأسماء الحقول فقط: لا قيمة سرية في logAudit
  assert.doesNotMatch(cu, /logAudit\([^)]*secrets\[/);
});
