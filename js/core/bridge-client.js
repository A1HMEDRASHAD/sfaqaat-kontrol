import { getFreshIdToken } from "./firebase-client.js";

export const BRIDGE_BASE_URL = "https://safaqat-bridge.a1hmedrashad.workers.dev";

async function authorizedFetch(path, options = {}) {
  const token = await getFreshIdToken();
  if (!token) {
    throw new Error("انتهت جلسة الدخول، يرجى إعادة تسجيل الدخول.");
  }

  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${BRIDGE_BASE_URL}${path}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    throw new Error(data.message || `فشل الاتصال بالجسر السحابي (${response.status})`);
  }
  return data;
}

/**
 * رفع ملف إلى خزنة Cloudflare R2 مع شريط تقدم حقيقي (يدعم PDF و APK والصور)
 */
export async function uploadToBridge(file, folder, { bookId = "", replaceKey = "", onProgress = null } = {}) {
  const token = await getFreshIdToken();
  if (!token) {
    throw new Error("انتهت جلسة الدخول، يرجى إعادة تسجيل الدخول.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);
  if (bookId) formData.append("bookId", bookId);
  if (replaceKey) formData.append("replaceKey", replaceKey);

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
  return await authorizedFetch("/admin/features", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, on: on === true })
  });
}

/** كل مفاتيح الميزات من الجسر (GET /admin/features) لفريق الكنترول. */
export async function fetchFeaturesViaBridge() {
  return await authorizedFetch("/admin/features", { method: "GET" });
}

/** حفظ صورة معاينة الرابط (OG) عند الجسر: POST /settings/preview بتوكن المطور. */
export async function saveLinkPreviewViaBridge({ ogImageUrl, ogImageKey = "" } = {}) {
  return await authorizedFetch("/settings/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ogImageUrl, ogImageKey, url: ogImageUrl, key: ogImageKey })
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
  const res = await fetch(`${BRIDGE_BASE_URL}/health`);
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
