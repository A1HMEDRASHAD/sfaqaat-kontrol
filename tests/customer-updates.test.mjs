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
test("بطاقة إعداد مزود البريد للمطور فقط والأسرار لا تعود ولا تُسجل، وواتساب يدوي بلا خانة مفتاح", () => {
  assert.match(cu, /function renderProviderConfigCard\(\) \{\n  if \(!isDeveloper\(\)\) return "";/);
  assert.match(cu, /إعداد مزود البريد \(للمطور فقط\)/);
  assert.match(cu, /واتساب يدوي بالكامل/);
  assert.doesNotMatch(cu, /cu-pc-wa-phone-id|cu-pc-secret-whatsappToken/);
  assert.match(cu, /\/notifications\/provider-config/);
  assert.match(cu, /\/notifications\/provider-config\/test/);
  assert.match(cu, /type="password"/);
  assert.match(cu, /PROVIDER_CONFIG_ENCRYPTION_KEY|envName/);
  assert.match(cu, /Brevo/);
  assert.match(cu, /Mailjet/);
  // سجل التدقيق بأسماء الحقول فقط: لا قيمة سرية في logAudit
  assert.doesNotMatch(cu, /logAudit\([^)]*secrets\[/);
});

test("واتساب يدوي لكل حالة + تسجيل اختياري صادق + بريد فقط عبر الجسر", () => {
  assert.match(cu, /MANUAL_WA_KEYS/);
  assert.match(cu, /data-cu-manual-wa/);
  assert.match(cu, /wa\.me\//);
  assert.match(cu, /\/notifications\/manual-log/);
  assert.match(cu, /manual_sent/);
  assert.match(cu, /manual_opened/);
  assert.match(cu, /channels: \["email"\]/);
  assert.doesNotMatch(cu, /channelRow\("whatsapp"\)/);
});

test("تنبيهات داخلية: تبويب ومستلمون وصلاحيات وحصص مزودين", () => {
  assert.match(cu, /renderInternalAlertsTab/);
  assert.match(cu, /\/notifications\/internal-alerts\/recipients/);
  assert.match(cu, /\/notifications\/internal-alerts\/test/);
  assert.match(cu, /\/notifications\/internal-alerts\/ack/);
  assert.match(catalog, /kontrol\.internal_alerts[\s\S]*?defaultOn: true/);
  assert.match(catalog, /alerts_view/);
  assert.match(catalog, /alerts_edit/);
  assert.match(catalog, /alerts_test/);
  assert.match(catalog, /store\.invoice_email[\s\S]*?defaultOn: true/);
});

test("سجل الإرسال يقرأ items من الجسر ويعيد محاولة الطابور", () => {
  assert.match(cu, /data\.items/);
  assert.match(cu, /queued_provider/);
});
