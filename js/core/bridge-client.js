import { getFreshIdToken } from "./firebase-client.js";

export const BRIDGE_BASE_URL = "https://api.safaqatkitabiya.com";

const FEATURES_CACHE_TTL_MS = 2 * 60 * 1000;
const CURRENCY_CACHE_TTL_MS = 5 * 60 * 1000;
let featuresCache = { at: 0, value: null };
let featuresInFlight = null;
let currencyCache = { at: 0, value: null };
let currencyInFlight = null;

export function invalidateBridgeReadCaches() {
  featuresCache = { at: 0, value: null };
  currencyCache = { at: 0, value: null };
}

// أصول يسمح لها الجسر بقراءة ردوده (CORS). روابط المعاينة (raw.githack)
// ليست منها عمدًا: أصلها مشترك مع أي موقع، فلا تُفتح لها مسارات الإدارة.
// من المعاينة يفشل أي طلب جسر بـ"Failed to fetch" الخام؛ نحوّله لرسالة
// عربية صادقة تشرح السبب وتدل على الكنترول الحي.
const BRIDGE_ALLOWED_ORIGINS = new Set([
  "https://safaqatkitabiya.com", "https://www.safaqatkitabiya.com",
  "https://kontrol.safaqatkitabiya.com", "https://app.safaqatkitabiya.com",
  "https://a1hmedrashad.github.io", "https://localhost", "http://localhost"
]);
export function isBridgeAllowedOrigin() {
  try { return BRIDGE_ALLOWED_ORIGINS.has(location.origin); } catch { return true; }
}
export function bridgeNetworkError(e) {
  if (!isBridgeAllowedOrigin())
    return new Error("أنت على رابط معاينة، والحفظ عبر الجسر لا يعمل منه. افتح الكنترول الحي kontrol.safaqatkitabiya.com وبدّل من هناك.");
  return new Error("تعذر الاتصال بالجسر السحابي؛ تحقق من الإنترنت ثم أعد المحاولة.");
}

async function authorizedFetch(path, options = {}) {
  const token = await getFreshIdToken();
  if (!token) {
    throw new Error("انتهت جلسة الدخول، يرجى إعادة تسجيل الدخول.");
  }

  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);

  const attempt = () => fetch(`${BRIDGE_BASE_URL}${path}`, {
    ...options,
    headers,
    signal: options.signal || (typeof AbortSignal !== "undefined" && AbortSignal.timeout
      ? AbortSignal.timeout(20000) : undefined)
  });
  let response;
  try {
    response = await attempt();
  } catch (e) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError")
      throw new Error("تأخر رد الجسر السحابي؛ تحقق من الاتصال ثم أعد المحاولة.");
    // إعادة محاولة واحدة للطلبات الآمنة (قراءة أو تبديل قيمة ثابتة):
    // انقطاع لحظي في إنترنت ضعيف لا يجب أن يُفشل التبديل.
    const safe = options.retrySafe === true || !options.method || options.method === "GET";
    if (!safe || !isBridgeAllowedOrigin()) throw bridgeNetworkError(e);
    await new Promise((r) => setTimeout(r, 900));
    try { response = await attempt(); }
    catch (e2) {
      if (e2?.name === "TimeoutError" || e2?.name === "AbortError")
        throw new Error("تأخر رد الجسر السحابي؛ تحقق من الاتصال ثم أعد المحاولة.");
      throw bridgeNetworkError(e2);
    }
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const err = new Error(data.message || data.errors?.join("؛ ") ||
      `فشل الاتصال بالجسر السحابي (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}

/**
 * رفع ملف إلى خزنة Cloudflare R2 مع شريط تقدم حقيقي (يدعم PDF و APK والصور)
 */
export async function uploadToBridge(file, folder, { bookId = "", replaceKey = "", oldKey = "", onProgress = null } = {}) {
  const token = await getFreshIdToken();
  if (!token) {
    throw new Error("انتهت جلسة الدخول، يرجى إعادة تسجيل الدخول.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);
  if (bookId) formData.append("bookId", bookId);
  if (replaceKey) formData.append("replaceKey", replaceKey);
  if (oldKey) formData.append("oldKey", oldKey);

  return await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BRIDGE_BASE_URL}/upload`, true);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && typeof onProgress === "function") {
        const pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
        onProgress(pct, evt.loaded, evt.total);
      }
    };

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch (_) {}

      if (xhr.status >= 200 && xhr.status < 300 && data.ok !== false) {
        if (typeof onProgress === "function") onProgress(100, file.size, file.size);
        resolve(data);
      } else {
        reject(new Error(data.message || `فشل رفع الملف (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("تعذر الاتصال بالجسر السحابي أثناء رفع الملف."));
    xhr.onabort = () => reject(new Error("تم إلغاء عملية الرفع."));
    xhr.send(formData);
  });
}

/**
 * تبديل مفتاح ميزة عبر الجسر (POST /admin/features) بتوكن المطور.
 * لا كتابة مباشرة في settings/features من المتصفح: قواعد Firestore الحية
 * ترفضها (Missing or insufficient permissions) حتى للمطور، ومفتاح API أو
 * توكن المستخدم لا يتجاوزان القواعد. الجسر يتحقق خادمياً من التوكن ودور
 * المطور ثم يحفظ في خزنة R2 الخاصة به، فلا سر حساب خدمة ولا قاعدة
 * Firestore منشورة لازمة، ويزامن نسخة Firestore عند الإمكان فقط.
 */
export async function toggleFeatureViaBridge(key, on) {
  const saved = await authorizedFetch("/admin/features", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, on: on === true }),
    retrySafe: true
  });
  featuresCache = { at: Date.now(), value: saved };
  return saved;
}

/**
 * إعدادات الدفع/الشحن من الجسر للمطور فقط (GET /admin/payments/config):
 * حالة وقيم غير سرية (سعر التحويل، رسم الشحن) وطريقة تغييرها في بيئة
 * الجسر. لا سر يعود من الجسر أبداً.
 */
export async function fetchBridgePaymentsConfig() {
  return await authorizedFetch("/admin/payments/config", { method: "GET" });
}

/** إعداد العملة من مصدر الحقيقة الخادمي (GET /admin/currency). */
export async function fetchCurrencyConfig() {
  return await authorizedFetch("/admin/currency", { method: "GET" });
}

/** عملة المتجر العامة بلا صلاحية (GET /currency) مع single-flight وكاش TTL. */
export async function fetchPublicCurrency({ force = false } = {}) {
  if (!force && currencyCache.value && (Date.now() - currencyCache.at) < CURRENCY_CACHE_TTL_MS) {
    return currencyCache.value;
  }
  if (!force && currencyInFlight) return currencyInFlight;
  currencyInFlight = (async () => {
    const res = await fetch(`${BRIDGE_BASE_URL}/currency`).catch((e) => { throw bridgeNetworkError(e); });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.message || "تعذرت قراءة عملة المتجر.");
    currencyCache = { at: Date.now(), value: data.currency };
    return data.currency;
  })().finally(() => { currencyInFlight = null; });
  return currencyInFlight;
}

/** معاينة عملة بلا أي كتابة (POST /admin/currency/preview). */
export async function previewCurrency(request) {
  return await authorizedFetch("/admin/currency/preview", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request)
  });
}

/** تطبيق مؤكد بهاش المعاينة (POST /admin/currency/apply). */
export async function applyCurrency(request) {
  const res = await authorizedFetch("/admin/currency/apply", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request)
  });
  currencyCache = { at: 0, value: null };
  return res;
}

/** تراجع بضغطة من النسخة الاحتياطية (POST /admin/currency/rollback). */
export async function rollbackCurrency(backupId) {
  const res = await authorizedFetch("/admin/currency/rollback", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ backupId, confirm: true })
  });
  currencyCache = { at: 0, value: null };
  return res;
}

/** كل مفاتيح الميزات من الجسر (GET /admin/features) مع single-flight وكاش TTL. */
export async function fetchFeaturesViaBridge({ force = false } = {}) {
  if (!force && featuresCache.value && (Date.now() - featuresCache.at) < FEATURES_CACHE_TTL_MS) {
    return featuresCache.value;
  }
  if (!force && featuresInFlight) return featuresInFlight;
  featuresInFlight = authorizedFetch("/admin/features", { method: "GET" })
    .then((data) => {
      featuresCache = { at: Date.now(), value: data };
      return data;
    })
    .finally(() => { featuresInFlight = null; });
  return featuresInFlight;
}

/** حفظ صورة معاينة الرابط (OG) عند الجسر: POST /settings/preview بتوكن المطور. */
export async function saveLinkPreviewViaBridge({ ogImageUrl, ogImageKey = "" } = {}) {
  return await authorizedFetch("/settings/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ogImageUrl, ogImageKey, url: ogImageUrl, key: ogImageKey })
  });
}

/* ============================================================================
 * إشعارات تطبيق SAAD عبر الجسر (FCM خادمياً؛ لا مفتاح في المتصفح).
 * الوحدة لمن مُنح app.notify أو المطور، والجسر يفرض الصلاحية خادمياً أيضاً.
 * ========================================================================== */

/** حالة FCM عند الجسر: GET /app/notifications/status */
export async function fetchAppNotificationStatus() {
  return await authorizedFetch("/app/notifications/status", { method: "GET" });
}

/** سجل إرسال إشعارات التطبيق: GET /app/notifications/log?limit= */
export async function fetchAppNotificationLog(limit = 100) {
  const n = Math.min(200, Math.max(1, Number(limit) || 100));
  return await authorizedFetch(`/app/notifications/log?limit=${n}`, { method: "GET" });
}

/** إرسال عام لكل مستخدمي التطبيق: POST /app/notifications/broadcast */
export async function sendAppBroadcast(payload) {
  return await authorizedFetch("/app/notifications/broadcast", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {})
  });
}

/** إشعار كتاب جديد/محول لمنشور: POST /app/notifications/new-book */
export async function notifyNewBookViaBridge(payload) {
  return await authorizedFetch("/app/notifications/new-book", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {})
  });
}

export async function deleteFromBridge(key) {
  if (!key) return;
  return await authorizedFetch("/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key })
  });
}

export async function getBridgeHealth() {
  const res = await fetch(`${BRIDGE_BASE_URL}/health`).catch((e) => { throw bridgeNetworkError(e); });
  return await res.json();
}

export async function getStorageStats() {
  return await authorizedFetch("/admin/stats", { method: "GET" });
}

export async function listStorageFiles(prefix = "", cursor = "") {
  const params = new URLSearchParams();
  if (prefix) params.set("prefix", prefix);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return await authorizedFetch(`/admin/files${qs ? `?${qs}` : ""}`, { method: "GET" });
}

/* مناطق الشحن (عقد الجسر): قراءة/حفظ/اختبار عنوان بلا إرسال لأي عميل. */
export async function fetchAdminShipping() {
  // الجسر يصفح النتائج (الافتراضي 100)؛ اجلب كل الصفحات حتى لا تُفقد مناطق عند الحفظ
  const first = await authorizedFetch("/admin/shipping?page=1&pageSize=500", { method: "GET" });
  const zones = Array.isArray(first?.zones) ? [...first.zones] : [];
  const pages = Math.max(1, Number(first?.pages) || 1);
  for (let page = 2; page <= pages; page++) {
    const next = await authorizedFetch(`/admin/shipping?page=${page}&pageSize=500`, { method: "GET" });
    if (Array.isArray(next?.zones)) zones.push(...next.zones);
  }
  return { ...first, zones };
}
export async function saveAdminShipping(zones, general = null) {
  // عقد الجسر: configured يميز السعر المضبوط (والصفر المجاني) عن غير المضبوط
  const mapped = (zones || []).map((z) => ({
    ...z,
    configured: z.price !== null && z.price !== undefined && z.price !== "",
    price: z.price ?? 0, perItem: z.perItem ?? 0, perKg: z.perKg ?? 0
  }));
  return await authorizedFetch("/admin/shipping", {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(general ? { zones: mapped, general } : { zones: mapped })
  });
}
export async function testAdminShipping(payload) {
  return await authorizedFetch("/admin/shipping/test", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {})
  });
}

/* تحديث كتالوج الجسر وفهرس القارئ في R2 بعد حفظ/نشر/حذف كتاب:
 * الجسر يخدم الكتالوج من R2 (TTL 6 ساعات) حمايةً لحصة Firestore،
 * فهذا النداء يجعل تعديل الكنترول يظهر فوراً دون قراءات دورية.
 * مُهدّأ: نداء واحد كل 10 ثوانٍ مهما تعددت العمليات، ولا يعطّل الحفظ. */
let catalogRefreshTimer = null;
export function refreshCatalogViaBridge() {
  if (catalogRefreshTimer) return;
  catalogRefreshTimer = setTimeout(() => {
    catalogRefreshTimer = null;
    authorizedFetch("/admin/catalog/refresh", { method: "POST" }).catch(() => {});
  }, 3000);
}

/** نشر إصدار تطبيق عبر الجسر: يكتب app_releases ويرسل إشعار تحديث FCM فوراً */
export async function publishAppRelease(payload) {
  return authorizedFetch("/app/releases", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

/* ============================================================================
 * بيانات الكتاب الخاصة (books_private عند الجسر): مفتاح ملف النسخة الرقمية
 * وبريد المؤلف المرتبط لا يُكتبان في وثيقة books العامة إطلاقاً، بل هنا فقط
 * بتوكن Firebase (authorizedFetch يضيف Authorization: Bearer).
 * ========================================================================== */

/** حفظ/تحديث الخاص: POST /admin/books-private {bookId, ebookKey, authorEmail} */
export async function saveBookPrivateViaBridge({ bookId, ebookKey = "", authorEmail = "" } = {}) {
  return await authorizedFetch("/admin/books-private", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bookId, ebookKey: ebookKey || "", authorEmail: authorEmail || "" })
  });
}

/** جلب الخاص: GET /admin/books-private/{id} → {ok, ebookKey, authorEmail} */
export async function fetchBookPrivateViaBridge(bookId) {
  return await authorizedFetch(`/admin/books-private/${encodeURIComponent(bookId)}`, { method: "GET" });
}

/** حذف الخاص: DELETE /admin/books-private/{id} */
export async function deleteBookPrivateViaBridge(bookId) {
  return await authorizedFetch(`/admin/books-private/${encodeURIComponent(bookId)}`, { method: "DELETE" });
}

/** بريد المؤلفين المرتبط من authors_private عند الجسر (صلاحية authors.*). */
export async function fetchAuthorsPrivateViaBridge() {
  const data = await authorizedFetch("/admin/authors-private", { method: "GET" });
  return data.emails || {};
}
export async function saveAuthorPrivateViaBridge({ authorId, linkedEmail = "", isVerified } = {}) {
  return await authorizedFetch("/admin/authors-private", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ authorId, linkedEmail: linkedEmail || "",
      ...(typeof isVerified === "boolean" ? { isVerified } : {}) })
  });
}

/** حسابات وهمية/غير موثقة مُعلَّمة من إشارات التسجيل (للمطور/الإدارة). */
export async function fetchFakeUsers() {
  return await authorizedFetch("/admin/fake-users", { method: "GET" });
}
export async function cleanupFakeUsers(uids) {
  return await authorizedFetch("/admin/fake-users/cleanup", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uids })
  });
}
