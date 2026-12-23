import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PERMISSION_CATALOG, GRANTABLE_PERMISSION_KEYS, PERMISSION_TEMPLATES,
  adminDefaultPermissions, sanitizePermissions, expandLegacyPermissions,
  templatePermissions, featureMeta
} from "../js/core/catalog.js";
import {
  validateBroadcast, buildBroadcastPayload, shouldNotifyNewBook,
  buildNewBookPayload, normalizeFcmStatus, normalizeAppLog,
  normalizeSendResult, normalizeAppLink
} from "../js/core/app-notifications.js";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const appJs = read("../js/app.js");
const books = read("../js/modules/books-manager.js");
const moduleSrc = read("../js/modules/app-notifications.js");
const bridgeClient = read("../js/core/bridge-client.js");
const access = read("../js/modules/access-manager.js");

test("app.notify قابلة للمنح للمديرة وليست افتراضية ولا في أي قالب", () => {
  const group = PERMISSION_CATALOG.find((m) => m.module === "app");
  assert.ok(group, "وحدة صلاحيات app موجودة");
  const notify = group.actions.find((a) => a.action === "notify");
  assert.ok(notify && !notify.devOnly, "ليست devOnly فتظهر في شاشة المنح");
  assert.ok(GRANTABLE_PERMISSION_KEYS.includes("app.notify"));
  // ليست من افتراضي إدارة الدار
  assert.equal(adminDefaultPermissions()["app.notify"], undefined);
  // ولا تدخل أي قالب جاهز (حتى مدير التشغيل)
  for (const t of PERMISSION_TEMPLATES) {
    assert.equal(templatePermissions(t.id)["app.notify"], undefined, t.id);
  }
  // المنح الصريح يبقى بعد التنقية، والمفاتيح القديمة لا تولّدها
  assert.deepEqual(sanitizePermissions({ "app.notify": true }), { "app.notify": true });
  assert.equal(expandLegacyPermissions({ books: true })["app.notify"], undefined);
  // شاشة المنح تعرضها تلقائياً من الكتالوج وتوضح الاستثناء
  assert.match(access, /PERMISSION_CATALOG/);
  assert.match(access, /عدا المحاسبة وإشعارات SAAD/);
});

test("مفتاح ميزة الوحدة مسجل ومفعّل افتراضياً (الصلاحية هي الحارس)", () => {
  const meta = featureMeta("kontrol.app_notifications");
  assert.ok(meta);
  assert.equal(meta.defaultOn, true);
  assert.equal(meta.scope, "kontrol");
});

test("إشعار الكتاب الجديد: إنشاء منشور أو تحويل لمنشور فقط، لا إكسسوارات", () => {
  assert.equal(shouldNotifyNewBook({ isNew: true, isPublished: true }), true);
  assert.equal(shouldNotifyNewBook({ isNew: true, isPublished: false }), false);
  assert.equal(shouldNotifyNewBook({ wasPublished: false, isPublished: true }), true);
  assert.equal(shouldNotifyNewBook({ wasPublished: true, isPublished: true }), false);
  assert.equal(shouldNotifyNewBook({ wasPublished: true, isPublished: false }), false);
  assert.equal(shouldNotifyNewBook({ isNew: true, isPublished: true, kind: "accessory" }), false);
});

test("حمولة الكتاب الجديد تحمل الغلاف والبيانات دون اختراع رابط", () => {
  const p = buildNewBookPayload({
    id: "b1", title: "رواية", authorName: "كاتب",
    coverUrl: "https://cdn.example.com/c.jpg"
  });
  assert.equal(p.bookId, "b1");
  assert.equal(p.imageUrl, "https://cdn.example.com/c.jpg");
  assert.equal(p.coverUrl, "https://cdn.example.com/c.jpg");
  assert.deepEqual(p.data, { type: "new_book", bookId: "b1" });
  assert.equal(p.url, undefined);
  // غلاف غير https لا يمر
  assert.equal(buildNewBookPayload({ id: "b2", coverUrl: "http://x/c.jpg" }).imageUrl, undefined);
});

test("تحقق الإشعار العام وحمولته: عنوان ونص وصورة https ورابط صالح", () => {
  assert.ok(validateBroadcast({ title: "", body: "نص" }).length);
  assert.ok(validateBroadcast({ title: "عنوان", body: "" }).length);
  assert.ok(validateBroadcast({ title: "ع", body: "ن", imageUrl: "http://x/i.jpg" }).length);
  assert.ok(validateBroadcast({ title: "ع", body: "ن", url: "javascript:alert(1)" }).length);
  assert.deepEqual(validateBroadcast({
    title: "إصدار جديد", body: "وصل SAAD الآن",
    imageUrl: "https://cdn.example.com/i.jpg", url: "/book/b1"
  }), []);
  const p = buildBroadcastPayload(
    { title: " ع ", body: " ن ", imageUrl: "https://x/i.jpg", url: "https://safaqatkitabiya.com" },
    "key-1"
  );
  assert.equal(p.title, "ع");
  assert.equal(p.image, "https://x/i.jpg");
  assert.equal(p.link, "https://safaqatkitabiya.com/");
  assert.equal(p.audience, "all");
  assert.equal(p.idempotencyKey, "key-1");
  assert.equal(normalizeAppLink("//evil.example.com"), "");
});

test("تطبيع حالة FCM والسجل ونتيجة الإرسال بصدق وبأشكال بديلة", () => {
  assert.deepEqual(
    normalizeFcmStatus({ fcm: { configured: true, topic: "all", tokenCount: 42 } }),
    { configured: true, projectId: "", topic: "all", devices: 42, lastSentAt: "", message: "" }
  );
  assert.equal(normalizeFcmStatus({ providers: { fcm: { configured: false } } }).configured, false);
  assert.equal(normalizeFcmStatus({}).configured, null); // لا ادعاء بلا تصريح

  const log = normalizeAppLog({ items: [{
    id: "l1", title: "كتاب جديد", kind: "new_book", status: "queued",
    sentCount: 0, actorEmail: "a@b.com", createdAt: "2026-12-17T00:00:00Z"
  }]});
  assert.equal(log[0].status, "queued");
  assert.equal(log[0].kind, "new_book");
  assert.equal(normalizeAppLog({ log: [] }).length, 0);

  assert.equal(normalizeSendResult({ status: "queued_provider" }).status, "queued_provider");
  assert.equal(normalizeSendResult({ duplicate: true }).status, "duplicate");
  const sent = normalizeSendResult({ ok: true, summary: { sent: 10, failed: 1 } });
  assert.equal(sent.status, "sent");
  assert.equal(sent.sentCount, 10);
  assert.equal(sent.failedCount, 1);
});

test("توصيل الواجهة: تبويبة نظام بالصلاحية، ونقاط جسر، ومحفزات نشر بلا إكسسوارات", () => {
  // تبويبة في مجموعة النظام خلف app.notify والمفتاح
  assert.match(appJs, /id: "app-notifications"/);
  assert.match(appJs, /kontrolFeatureVisible\("kontrol\.app_notifications"\) && can\("app\.notify"\)/);
  // الوحدة نفسها ترفض بلا صلاحية وتؤكد قبل الإرسال العام
  assert.match(moduleSrc, /if \(!can\("app\.notify"\)/);
  assert.match(moduleSrc, /confirmAction\(\{\s*\n\s*title: "إرسال إشعار عام"/);
  assert.match(moduleSrc, /uploadToBridge\(file, "public\/app-notifications"\)/);
  // نقاط الجسر الأربع
  for (const path of [
    "/app/notifications/status", "/app/notifications/log",
    "/app/notifications/broadcast", "/app/notifications/new-book"
  ]) assert.ok(bridgeClient.includes(path), path);
  // محفزات النشر الثلاثة: حفظ، جماعي للمخفي فقط، تبديل مفرد
  assert.match(books, /await autoNotifyNewBook\(\s*\n\s*\{ id: savedBookId/);
  assert.match(books, /bookPublishState\(r\.value\) !== "published"/);
  assert.match(books, /if \(next\) \{\s*\n\s*await autoNotifyNewBook/);
  // قسم الإكسسوارات لا يستدعي الإشعار أبداً
  const accessoriesSection = books.slice(books.indexOf("4. الإكسسوارات الأدبية"));
  assert.ok(!accessoriesSection.includes("autoNotifyNewBook"));
  assert.ok(!accessoriesSection.includes("notifyNewBook"));
});
