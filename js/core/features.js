import { db, doc, setDoc, serverTimestamp } from "./firebase-client.js";
import { AppStore } from "./store.js";
import { featureMeta, resolveFlag } from "./catalog.js";
import { isDeveloper, getAccessState, logAudit } from "./permissions.js";

/**
 * مفاتيح الميزات: settings/features وثيقة واحدة يبدّلها المطور وحده
 * بضغطة زر من شاشة «الميزات». المتجر يقرأ الوثيقة نفسها عند إقلاعه
 * (تنفيذ المتجر عند فريقه)؛ الكنترول يقرأها مع بقية الإعدادات.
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
  await setDoc(doc(db, "settings", "features"), {
    version: 1,
    flags: next,
    updatedBy: actor.email,
    updatedAt: serverTimestamp()
  }, { merge: true });
  AppStore.features = next;
  AppStore.featuresMeta = { updatedBy: actor.email, updatedAt: new Date() };
  await logAudit(on ? "feature_on" : "feature_off", "feature", key,
    `${on ? "إظهار" : "إخفاء"} ميزة «${meta.label}» (${key})`);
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
