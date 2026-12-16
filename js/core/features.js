import { toggleFeatureViaBridge } from "./bridge-client.js";
import { AppStore } from "./store.js";
import { featureMeta, resolveFlag, paymentToggleError } from "./catalog.js";
import { isDeveloper, getAccessState, logAudit } from "./permissions.js";

/**
 * مفاتيح الميزات: وثيقة واحدة عند الجسر (R2 الخاص به، وتُزامَن نسخة
 * settings/features في Firestore عند الإمكان) يبدّلها المطور وحده بضغطة
 * زر من شاشة «الميزات». الكنترول يقرأها من الجسر مع بقية الإعدادات،
 * والواجهات العامة من GET /features عند الجسر.
 *
 * إخفاء حقيقي لا تجميلي: مفتاح kontrol مطفأ = التبويبة غائبة عن غير
 * المطور وفحوص الوحدة ترفض أفعاله. المطور يرى الوحدة دائماً مع شريط
 * «مخفية عن غيرك» حتى يجرّب قبل الإظهار ولا تنزعج المديرة.
 */

export function flag(key) {
  return resolveFlag(AppStore.features, key);
}

/** هل تظهر وحدة كنترول لهذا المستخدم؟ المطور دائماً، وغيره بالمفتاح. */
export function kontrolFeatureVisible(key) {
  return isDeveloper() || flag(key);
}

export async function setFeatureFlag(key, on) {
  if (!isDeveloper()) throw new Error("تبديل مفاتيح الميزات للمطور وحده.");
  const meta = featureMeta(key);
  if (!meta) throw new Error("مفتاح ميزة غير معروف.");
  if (key === "store.guest_checkout" && on) {
    throw new Error("الشراء كضيف ملغي بقرار الإدارة؛ الشراء بحساب وبريد موثّق فقط.");
  }
  const payErr = paymentToggleError(AppStore.features, AppStore.paymentSettings, key, on === true);
  if (payErr) throw new Error(payErr);
  const actor = getAccessState();
  const next = {
    ...AppStore.features,
    [key]: {
      on: on === true,
      scope: meta.scope,
      label: meta.label,
      updatedBy: actor.email,
      updatedAt: new Date().toISOString()
    }
  };
  // الكتابة عبر الجسر لا مباشرة في Firestore. يُرسل المفتاح وحده؛
  // حالة الخادم هي الحقيقة ولا تُقبل خريطة عميل قد تقلب مفاتيح أخرى.
  const saved = await toggleFeatureViaBridge(key, on === true);
  // حالة الخادم هي الحقيقة بعد الحفظ (قد تفرض إطفاء مفاتيح ملغاة مثلاً)
  AppStore.features = saved?.flags && typeof saved.flags === "object"
    ? { ...next, ...saved.flags }
    : next;
  AppStore.featuresMeta = {
    updatedBy: saved?.updatedBy || actor.email,
    updatedAt: saved?.updatedAt ? new Date(saved.updatedAt) : new Date()
  };
  // الجسر يكتب سجل التدقيق خادمياً؛ فشل سجل الواجهة لا يُفشل تبديلاً نجح.
  await logAudit(on ? "feature_on" : "feature_off", "feature", key,
    `${on ? "إظهار" : "إخفاء"} ميزة «${meta.label}» (${key})`).catch(() => {});
  return next[key];
}

/** شريط تنبيه داخل وحدة مطفأة يراه المطور وحده. */
export function hiddenFeatureBanner(key) {
  if (flag(key) || !isDeveloper()) return "";
  const meta = featureMeta(key);
  return `<div class="alert-box alert-warning" style="margin-bottom:12px;">
    هذه الوحدة مخفية حالياً عن غيرك (مفتاح «${meta?.label || key}» مطفأ).
    فعّلها من شاشة «الميزات» في النظام متى أردت إظهارها.
  </div>`;
}
