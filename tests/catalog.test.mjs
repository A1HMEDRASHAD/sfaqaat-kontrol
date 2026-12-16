import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FEATURE_CATALOG, resolveFlag, normalizeFeatureFlags, defaultFeatureFlags,
  sanitizePermissions, adminDefaultPermissions, templatePermissions,
  expandLegacyPermissions, permissionDiff, normalizeEmail,
  validateContract, availableQty, isLowStock, applyStockMovement,
  periodOf, validateAccountingEntry, summarizeEntries, royaltyDue, toCsv,
  DEV_ONLY_PERMISSION_KEYS, GRANTABLE_PERMISSION_KEYS,
  DEFAULT_PAYMENT_SETTINGS, sanitizePaymentSettings, onlinePaymentReady,
  onlinePaymentMissing, paymentMethodsState, paymentToggleError,
  validDeviceLimit, resolveDeviceLimit, classifyDevices
} from "../js/core/catalog.js";

test("كل ميزة كبيرة جديدة مطفأة افتراضياً والقائم مفعّل", () => {
  for (const key of ["kontrol.contracts", "kontrol.inventory", "kontrol.accounting",
    "kontrol.employees", "contracts.tab", "contracts.home_strip", "app.landing",
    "store.guest_checkout", "store.invoice_email", "design.glass_v2", "payments.online"]) {
    assert.equal(resolveFlag(null, key), false, key);
  }
  for (const key of ["store.subscriptions", "store.section.paperBooks", "store.section.events", "payments.cod"]) {
    assert.equal(resolveFlag(null, key), true, key);
  }
  assert.equal(resolveFlag(null, "unknown.key"), false);
});

test("حسم المفتاح من المحفوظ بشكليه وتطبيع المجهول", () => {
  assert.equal(resolveFlag({ "kontrol.inventory": true }, "kontrol.inventory"), true);
  assert.equal(resolveFlag({ "kontrol.inventory": { on: true } }, "kontrol.inventory"), true);
  assert.equal(resolveFlag({ "store.subscriptions": { on: false } }, "store.subscriptions"), false);
  const normalized = normalizeFeatureFlags({ "kontrol.accounting": { on: true }, "bogus.key": { on: true } });
  assert.equal(normalized["kontrol.accounting"].on, true);
  assert.equal("bogus.key" in normalized, false);
  assert.equal(Object.keys(defaultFeatureFlags()).length, FEATURE_CATALOG.length);
});

test("صلاحيات المطور لا تُمنح أبداً والتنقية تسقط المجهول", () => {
  const clean = sanitizePermissions({
    "books.view": true, "access.grant": true, "features.toggle": true,
    "books.fly": true, "orders.view": false
  });
  assert.deepEqual(clean, { "books.view": true });
  for (const k of DEV_ONLY_PERMISSION_KEYS) assert.equal(GRANTABLE_PERMISSION_KEYS.includes(k), false);
});

test("إدارة الدار: وحدات العمل عدا المحاسبة والمنح والمفاتيح", () => {
  const admin = adminDefaultPermissions();
  assert.equal(admin["books.delete"], true);
  assert.equal(admin["contracts.publish"], true);
  assert.equal(admin["accounting.view"], undefined);
  assert.equal(admin["access.grant"], undefined);
  assert.equal(admin["features.toggle"], undefined);
});

test("القوالب والتحويل من المفاتيح القديمة والفرق", () => {
  const support = templatePermissions("support_only");
  assert.equal(support["support.reply"], true);
  assert.equal(support["books.view"], undefined);
  const expanded = expandLegacyPermissions({ books: true, "orders.view": true });
  assert.equal(expanded["books.price"], true);
  assert.equal(expanded["categories.view"], true);
  assert.equal(expanded["orders.view"], true);
  const diff = permissionDiff({ "books.view": true }, { "books.edit": true });
  assert.deepEqual(diff, { added: ["books.edit"], removed: ["books.view"] });
  assert.equal(normalizeEmail("  A@B.COM "), "a@b.com");
  assert.equal(normalizeEmail("not-an-email"), "");
});

test("تحقق التعاقد: مسودة بالعنوان، ونشر بملخص وصورة وارتباط", () => {
  assert.deepEqual(validateContract({ title: "تعاقد" }), []);
  assert.ok(validateContract({}).length > 0);
  const publishErrors = validateContract({ title: "تعاقد" }, { forPublish: true });
  assert.equal(publishErrors.length, 3);
  assert.deepEqual(validateContract({
    title: "تعاقد", summary: "ملخص", imageUrl: "https://x/y.jpg", authorId: "a1", type: "new_book"
  }, { forPublish: true }), []);
  assert.ok(validateContract({ title: "ت", ctaUrl: "javascript:alert(1)" }).length > 0);
});

test("المخزون: متاح ومنخفض وحركة لا تسلب", () => {
  assert.equal(availableQty({ onHand: 10, reserved: 3 }), 7);
  assert.equal(availableQty({ onHand: 2, reserved: 5 }), 0);
  assert.equal(isLowStock({ onHand: 5, reorderLevel: 5 }), true);
  assert.equal(isLowStock({ onHand: 5, reorderLevel: 0 }), false);
  assert.deepEqual(applyStockMovement({ onHand: 10 }, -3), { onHand: 7 });
  assert.ok(applyStockMovement({ onHand: 2 }, -3).error);
  assert.ok(applyStockMovement({ onHand: 2 }, 0).error);
  assert.ok(applyStockMovement({ onHand: 2 }, 1.5).error);
});

test("المحاسبة: فترة وتحقق وملخص وعمولة", () => {
  assert.equal(periodOf("2026-12-16"), "2026-12");
  assert.equal(periodOf("16/12/2026"), "");
  assert.deepEqual(validateAccountingEntry({
    type: "income", accountCode: "sales_paper", amount: 100, date: "2026-12-16"
  }), []);
  assert.ok(validateAccountingEntry({ type: "income", accountCode: "", amount: -5, date: "" }).length >= 3);
  assert.deepEqual(summarizeEntries([
    { type: "income", amount: 300 }, { type: "expense", amount: 120 },
    { type: "transfer", amount: 999 }, { type: "income", amount: "50" }
  ]), { income: 350, expense: 120, net: 230, count: 3 });
  assert.equal(royaltyDue(1000, 10), 100);
  assert.equal(royaltyDue(1000, 0), 0);
});

test("CSV آمن من حقن الصيغ", () => {
  const csv = toCsv([["=SUM(A1:A2)", 'قال "مرحباً"']]);
  assert.ok(csv.includes(`"'=SUM(A1:A2)"`));
  assert.ok(csv.includes(`"قال ""مرحباً"""`));
});

test("الدفع: إلكتروني مطفأ افتراضياً وعند الاستلام قائم، والتهيئة بلا أسرار", () => {
  assert.equal(DEFAULT_PAYMENT_SETTINGS.provider, "paypal");
  assert.equal(DEFAULT_PAYMENT_SETTINGS.environment, "sandbox");
  assert.equal(DEFAULT_PAYMENT_SETTINGS.paypal.clientId, "");
  const clean = sanitizePaymentSettings({
    provider: "evil", environment: "prod", currency: "EGP",
    secret: "x", paypal: { clientId: " abc ", clientSecret: "shh", token: "t" },
    appliesTo: { subscriptions: true, paperBooks: false }
  });
  assert.equal(clean.provider, "paypal");
  assert.equal(clean.environment, "sandbox");
  assert.equal(clean.currency, "USD");
  assert.equal(clean.paypal.clientId, "abc");
  assert.equal("clientSecret" in clean.paypal, false);
  assert.equal("secret" in clean, false);
  assert.deepEqual(clean.appliesTo, { subscriptions: true, paperBooks: false });
  assert.equal(sanitizePaymentSettings({ currency: "eur" }).currency, "EUR");
});

test("الدفع: الجاهزية والحالة جنباً لجنب وحارس آخر وسيلة", () => {
  const bare = sanitizePaymentSettings({});
  assert.equal(onlinePaymentReady(bare), false);
  assert.ok(onlinePaymentMissing(bare).some((m) => m.includes("Client ID")));
  const ready = sanitizePaymentSettings({ paypal: { clientId: "cid" } });
  assert.equal(onlinePaymentReady(ready), true);
  assert.equal(onlinePaymentReady(sanitizePaymentSettings({
    paypal: { clientId: "cid" }, appliesTo: { subscriptions: false, paperBooks: false }
  })), false);

  // افتراضياً: عند الاستلام فعّال، الإلكتروني مطفأ وغير مهيأ
  let [cod, online] = paymentMethodsState(null, bare);
  assert.deepEqual([cod.effective, online.on, online.effective], [true, false, false]);
  // مفتاح مفعّل بلا تهيئة لا يظهر للعميل
  [cod, online] = paymentMethodsState({ "payments.online": { on: true } }, bare);
  assert.deepEqual([online.on, online.ready, online.effective], [true, false, false]);
  [cod, online] = paymentMethodsState({ "payments.online": { on: true } }, ready);
  assert.equal(online.effective, true);

  // لا إطفاء لآخر وسيلة فعّالة، والإطفاء بضغطة مسموح متى وُجد بديل فعّال
  assert.ok(paymentToggleError(null, bare, "payments.cod", false).length > 0);
  assert.equal(paymentToggleError({ "payments.online": { on: true } }, ready, "payments.cod", false), "");
  assert.equal(paymentToggleError(null, bare, "payments.online", false), "");
  assert.equal(paymentToggleError(null, bare, "payments.cod", true), "");
});

test("حد أجهزة SAAD: حد المشترك ثم الباقة ثم العام ثم 5 (كما الجسر)", () => {
  const runtime = { defaultMaxDevices: 2 };
  const pkg = { maxDevices: 3 };
  assert.equal(resolveDeviceLimit({ maxDevicesOverride: 7, maxDevices: 1 }, pkg, runtime), 7);
  assert.equal(resolveDeviceLimit({ maxDevicesOverride: null, maxDevices: 1 }, pkg, runtime), 1);
  assert.equal(resolveDeviceLimit({ maxDevicesOverride: null, maxDevices: null }, pkg, runtime), 3);
  assert.equal(resolveDeviceLimit({ maxDevices: 4 }, null, runtime), 4);
  assert.equal(resolveDeviceLimit({}, null, runtime), 2);
  assert.equal(resolveDeviceLimit(null, null, null), 5);
  // غير الصالح لا يمر: صفر/كسر/فوق 20/نص يسقط للمستوى التالي
  assert.equal(validDeviceLimit(0), null);
  assert.equal(validDeviceLimit(2.5), null);
  assert.equal(validDeviceLimit(21), null);
  assert.equal(validDeviceLimit("x"), null);
  assert.equal(resolveDeviceLimit({ maxDevicesOverride: 99 }, { maxDevices: 0 }, { defaultMaxDevices: -1 }), 5);
});

test("تصنيف الأجهزة: الأقدم داخل الحد، الملغي يحرّر مقعداً، فوق الحد محجوب", () => {
  const devices = [
    { id: "new", firstSeenAt: "2026-12-03T00:00:00Z" },
    { id: "old", firstSeenAt: "2026-12-01T00:00:00Z" },
    { id: "mid", firstSeenAt: "2026-12-02T00:00:00Z" }
  ];
  assert.deepEqual(classifyDevices(devices, 2).map((d) => [d.id, d.deviceStatus]),
    [["old", "allowed"], ["mid", "allowed"], ["new", "over"]]);
  const afterRevoke = devices.map((d) => d.id === "old" ? { ...d, revoked: true } : d);
  assert.deepEqual(classifyDevices(afterRevoke, 2).map((d) => [d.id, d.deviceStatus]),
    [["old", "revoked"], ["mid", "allowed"], ["new", "allowed"]]);
  assert.deepEqual(classifyDevices([], 3), []);
});
