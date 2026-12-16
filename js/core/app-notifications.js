/**
 * منطق إشعارات تطبيق صاد SAAD النقي: بلا DOM وبلا Firebase، حتى يُختبر
 * بـ node مباشرة. الوحدة (modules/app-notifications.js) تعرض وترسل عبر
 * الجسر فقط؛ الإرسال الفعلي FCM خادمي في الجسر، لا سر ولا مفتاح هنا.
 *
 * عقد الجسر الذي يستهلكه الكنترول:
 *   GET  /app/notifications/status  -> حالة FCM (مهيأ؟ موضوع/أجهزة؟)
 *   GET  /app/notifications/log?limit=100 -> سجل الإرسال
 *   POST /app/notifications/broadcast    {title, body, imageUrl, url, idempotencyKey}
 *   POST /app/notifications/new-book {bookId, title, authorName, coverUrl, ...}
 * الردود تُطبَّع هنا بتسامح مع أسماء الحقول البديلة، والحالة تُعرض بصدق:
 * sent = أُرسل، queued = في الطابور ولم يُرسل بعد، failed = فشل.
 */

export const APP_NOTIFY_PERMISSION = "app.notify";
export const APP_NOTIFICATIONS_FLAG = "kontrol.app_notifications";

export const APP_SEND_STATUS = {
  sent: { label: "أُرسل", cls: "badge-success" },
  queued: { label: "في الطابور — لم يُرسل بعد", cls: "badge-warning" },
  queued_provider: { label: "في طابور المزود — لم يُرسل بعد", cls: "badge-warning" },
  pending: { label: "قيد المعالجة", cls: "badge-warning" },
  partial: { label: "أُرسل جزئياً", cls: "badge-warning" },
  skipped: { label: "تُخطي", cls: "badge-neutral" },
  duplicate: { label: "مكرر — لم يُرسل ثانية", cls: "badge-neutral" },
  failed: { label: "فشل الإرسال", cls: "badge-danger" }
};

export function appSendStatusMeta(status) {
  return APP_SEND_STATUS[String(status || "").toLowerCase()] ||
    { label: String(status || "غير معروف"), cls: "badge-neutral" };
}

/** رابط إشعار مقبول: https كامل، أو مسار داخلي، أو رابط عميق للتطبيق. */
export function normalizeAppLink(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const url = new URL(raw);
    if (["https:", "saad:", "safaqat:"].includes(url.protocol)) return url.href;
  } catch (_) {}
  return "";
}

export function isValidAppLink(value) {
  return String(value ?? "").trim() === "" || normalizeAppLink(value) !== "";
}

/** صورة الإشعار: https فقط (FCM لا يجلب غيرها بثقة). */
export function normalizeAppImageUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.href : "";
  } catch (_) {
    return "";
  }
}

const TITLE_MAX = 120;
const BODY_MAX = 500;

/** تحقق إشعار عام قبل الإرسال؛ يعيد قائمة أخطاء عربية (فارغة = صالح). */
export function validateBroadcast(input = {}) {
  const errors = [];
  const title = String(input.title || "").trim();
  const body = String(input.body || "").trim();
  if (!title) errors.push("اكتب عنوان الإشعار.");
  if (title.length > TITLE_MAX) errors.push(`عنوان الإشعار أطول من ${TITLE_MAX} حرفاً.`);
  if (!body) errors.push("اكتب نص الإشعار.");
  if (body.length > BODY_MAX) errors.push(`نص الإشعار أطول من ${BODY_MAX} حرفاً.`);
  if (String(input.imageUrl || "").trim() && !normalizeAppImageUrl(input.imageUrl)) {
    errors.push("رابط الصورة يجب أن يكون https صالحاً، أو ارفع الصورة من الجهاز.");
  }
  if (!isValidAppLink(input.url ?? input.link)) {
    errors.push("رابط الإشعار يجب أن يكون https أو مساراً داخلياً يبدأ بـ / أو رابطاً عميقاً للتطبيق.");
  }
  return errors;
}

/** حمولة الإرسال العام كما تُرسل للجسر (حقول بديلة للتوافق مع عقد الجسر). */
export function buildBroadcastPayload(input = {}, idempotencyKey = "") {
  const imageUrl = normalizeAppImageUrl(input.imageUrl);
  const url = normalizeAppLink(input.url ?? input.link);
  return {
    title: String(input.title || "").trim(),
    body: String(input.body || "").trim(),
    ...(imageUrl ? { imageUrl, image: imageUrl } : {}),
    ...(url ? { url, link: url } : {}),
    audience: "all",
    source: "kontrol",
    ...(idempotencyKey ? { idempotencyKey: String(idempotencyKey) } : {})
  };
}

/**
 * هل يستحق هذا الحفظ إشعار «كتاب جديد»؟
 * نعم فقط عند: إنشاء كتاب منشور، أو تحويل كتاب مخفي إلى منشور.
 * لا عند تعديل كتاب منشور أصلاً، ولا عند الإخفاء، ولا للإكسسوارات
 * أبداً (مجموعة مستقلة لا تمر من هنا أصلاً، والحارس هنا صريح أيضاً).
 */
export function shouldNotifyNewBook({ isNew = false, wasPublished = false, isPublished = false, kind = "book" } = {}) {
  if (kind !== "book") return false;
  if (isPublished !== true) return false;
  return isNew === true || wasPublished !== true;
}

/** حمولة إشعار الكتاب الجديد: بيانات الكتاب فقط، والجسر يبني النص والرابط. */
export function buildNewBookPayload(book = {}) {
  const coverUrl = normalizeAppImageUrl(book.coverUrl || book.imageUrl);
  const url = normalizeAppLink(book.url || book.shareUrl || book.link);
  return {
    bookId: String(book.id || book.bookId || ""),
    title: String(book.title || "").trim(),
    authorName: String(book.authorName || "").trim(),
    ...(coverUrl ? { coverUrl, imageUrl: coverUrl, image: coverUrl } : {}),
    ...(url ? { url, link: url } : {}),
    data: { type: "new_book", bookId: String(book.id || book.bookId || "") },
    source: "kontrol"
  };
}

function pick(...values) {
  for (const v of values) {
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return "";
}

function numOrNull(v) {
  const n = Number(v);
  return v === undefined || v === null || v === "" || !Number.isFinite(n) ? null : n;
}

/**
 * تطبيع حالة FCM من الجسر مهما كان شكلها:
 * {fcm:{configured,...}} أو {configured} أو {providers:{fcm:{...}}} إلخ.
 * configured=null تعني الجسر لم يصرّح، فلا تُدّعى تهيئة ولا غيابها.
 */
export function normalizeFcmStatus(raw = {}) {
  const root = raw && typeof raw === "object" ? raw : {};
  const fcm = root.fcm || root.providers?.fcm || root.provider || root;
  const configuredRaw = pick(fcm.configured, root.configured, fcm.ready, root.ready);
  return {
    configured: configuredRaw === "" ? null : configuredRaw === true || configuredRaw === "true",
    projectId: String(pick(fcm.projectId, fcm.project, root.projectId) || ""),
    topic: String(pick(fcm.topic, root.topic, fcm.defaultTopic) || ""),
    devices: numOrNull(pick(fcm.devices, fcm.deviceCount, fcm.tokens, fcm.tokenCount,
      root.devices, root.deviceCount, root.tokens, root.subscribers)),
    lastSentAt: pick(fcm.lastSentAt, root.lastSentAt, fcm.lastSendAt) || "",
    message: String(pick(fcm.message, root.message, fcm.note) || "")
  };
}

/** تطبيع سجل الإرسال: items أو log أو entries أو مصفوفة مباشرة. */
export function normalizeAppLog(raw = {}) {
  const list = Array.isArray(raw) ? raw
    : raw.items || raw.log || raw.entries || raw.notifications || [];
  if (!Array.isArray(list)) return [];
  return list.map((e, i) => {
    const item = e && typeof e === "object" ? e : {};
    return {
      id: String(pick(item.id, item.logId, `row-${i}`)),
      title: String(pick(item.title, item.subject, "إشعار")),
      body: String(pick(item.body, item.text, item.message) || ""),
      imageUrl: normalizeAppImageUrl(pick(item.imageUrl, item.image, item.coverUrl)),
      url: normalizeAppLink(pick(item.url, item.link)),
      kind: String(pick(item.kind, item.type, item.event, "broadcast")),
      bookId: String(pick(item.bookId) || ""),
      status: String(pick(item.status, item.result, "unknown")).toLowerCase(),
      sentCount: numOrNull(pick(item.sentCount, item.successCount, item.delivered, item.recipients)),
      failedCount: numOrNull(pick(item.failedCount, item.failureCount, item.failed)),
      actorEmail: String(pick(item.actorEmail, item.actor, item.sentBy) || ""),
      error: String(pick(item.error, item.errorMessage) || ""),
      createdAt: pick(item.createdAt, item.sentAt, item.at) || ""
    };
  });
}

/** تطبيع نتيجة إرسال واحد لعرض صادق: حالة وعدّادات إن صرّح بها الجسر. */
export function normalizeSendResult(raw = {}) {
  const root = raw && typeof raw === "object" ? raw : {};
  const first = Array.isArray(root.results) ? (root.results[0] || {}) : {};
  const status = String(pick(root.status, first.status,
    root.duplicate || first.duplicate ? "duplicate" : "",
    root.ok === true ? "sent" : "") || "unknown").toLowerCase();
  return {
    status,
    duplicate: root.duplicate === true || first.duplicate === true || status === "duplicate",
    logId: String(pick(root.logId, first.logId, root.id) || ""),
    sentCount: numOrNull(pick(root.sentCount, first.sentCount, root.successCount,
      root.summary?.sent, root.recipients)),
    failedCount: numOrNull(pick(root.failedCount, first.failedCount, root.failureCount,
      root.summary?.failed)),
    message: String(pick(root.message, first.message) || "")
  };
}
