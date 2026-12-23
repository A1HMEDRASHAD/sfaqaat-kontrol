/* صفقات كنترول — طبقة Android الأصلية + اختيار APK/ويب + تحديث داخلي نظيف.
   تعمل في الويب والتطبيق معًا: الويب يقترح APK (موصى به) أو البقاء ويب،
   والتطبيق يفحص تحديثه من الجسر ويعرض إشعارًا نظيفًا واحدًا. */
const API = "https://api.safaqatkitabiya.com";
const STORE_URL = "https://safaqatkitabiya.com";
const APK_FALLBACK = "https://github.com/A1HMEDRASHAD/sfaqaat-kontrol/releases/download/kontrol-v1.0.0-b1/KONTROL-v1.0.0.apk";
const cap = () => window.Capacitor || null;
export const isNative = () => Boolean(cap()?.isNativePlatform?.());
const plugin = (name) => cap()?.Plugins?.[name] || null;
export const nativePlugin = () => plugin("KontrolNative");

export async function nativeInfo() {
  try { return (await nativePlugin()?.getInfo?.()) || null; } catch { return null; }
}
export async function biometricAvailable() {
  try { return Boolean((await nativePlugin()?.biometricAvailable?.())?.available); } catch { return false; }
}
export async function biometricAuthenticate() {
  const p = nativePlugin();
  if (!p?.biometricAuthenticate) throw new Error("البصمة متاحة في تطبيق الكنترول على Android.");
  return p.biometricAuthenticate();
}
export async function setBiometricLock(enabled) {
  try { await nativePlugin()?.setBiometricLock?.({ enabled: Boolean(enabled) }); } catch {}
  try { localStorage.setItem("kontrol_biometric_lock", enabled ? "1" : "0"); } catch {}
}
export const biometricLockEnabled = () => {
  try { return localStorage.getItem("kontrol_biometric_lock") === "1"; } catch { return false; }
};

/* تسجيل الخروج ينهي البصمة وكل البيانات المحلية — لا يبقى أثر لحساب سابق */
export async function wipeLocalOnLogout() {
  try { await nativePlugin()?.wipeLocal?.(); } catch {}
  try {
    const keep = {};
    for (const k of ["safaqat_kontrol_theme_v1"]) keep[k] = localStorage.getItem(k);
    localStorage.clear(); sessionStorage.clear();
    for (const [k, v] of Object.entries(keep)) if (v) localStorage.setItem(k, v);
  } catch {}
  try {
    if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
  } catch {}
  try { await plugin("Preferences")?.clear?.(); } catch {}
}

export async function openStoreSite() {
  const p = nativePlugin();
  if (p?.openExternal) { try { await p.openExternal({ url: STORE_URL }); return; } catch {} }
  const browser = plugin("Browser");
  if (browser?.open) { try { await browser.open({ url: STORE_URL }); return; } catch {} }
  window.open(STORE_URL, "_blank", "noopener");
}

/* إشعار تحديث نظيف واحد — للويب والتطبيق */
function showUpdateNotice({ title, body, actionLabel, onAction }) {
  document.getElementById("kontrol-update-notice")?.remove();
  const el = document.createElement("div");
  el.id = "kontrol-update-notice";
  el.className = "kontrol-update-notice";
  el.setAttribute("role", "status");
  el.innerHTML = `<div class="kun-icon" aria-hidden="true">↻</div>
    <div class="kun-text"><strong></strong><span></span></div>
    <button type="button" class="kun-action"></button>
    <button type="button" class="kun-close" aria-label="إغلاق">×</button>`;
  el.querySelector("strong").textContent = title;
  el.querySelector("span").textContent = body;
  const btn = el.querySelector(".kun-action");
  btn.textContent = actionLabel;
  btn.onclick = () => { el.remove(); onAction?.(); };
  el.querySelector(".kun-close").onclick = () => el.remove();
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
}
window.__kontrolShowUpdateNotice = showUpdateNotice;

async function checkNativeUpdate() {
  if (!isNative()) return;
  const info = await nativeInfo();
  const current = Number(info?.versionCode || 0);
  try {
    const r = await fetch(`${API}/kontrol/update?versionCode=${current}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    const latest = d.latest || d;
    if (d.hasUpdate && latest?.apkUrl) {
      showUpdateNotice({
        title: `تحديث الكنترول ${latest.versionName || ""} جاهز`,
        body: "ثبّته من داخل التطبيق ليبقى كل شيء مستقرًا ومحدّثًا.",
        actionLabel: "تحديث الآن",
        onAction: async () => {
          const p = nativePlugin();
          if (p?.openExternal) { try { await p.openExternal({ url: latest.apkUrl }); return; } catch {} }
          window.open(latest.apkUrl, "_blank", "noopener");
        },
      });
    }
  } catch {}
}

/* اختيار APK / ويب في Control Web — نوصي بالـAPK */
async function maybeOfferApk() {
  if (isNative()) return;
  const isAndroid = /Android/i.test(navigator.userAgent || "");
  if (!isAndroid) return;
  try {
    if (Date.now() - Number(localStorage.getItem("kontrol_apk_choice_at") || 0) < 14 * 864e5) return;
  } catch {}
  let apkUrl = APK_FALLBACK;
  try {
    const r = await fetch(`${API}/kontrol/update`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (d.latest?.apkUrl) apkUrl = d.latest.apkUrl;
  } catch {}
  const el = document.createElement("div");
  el.id = "kontrol-apk-choice";
  el.className = "kontrol-apk-choice";
  el.innerHTML = `<div class="kac-card" role="dialog" aria-modal="true" aria-labelledby="kac-title">
    <h3 id="kac-title">كيف تريد العمل على الكنترول؟</h3>
    <p>نوصي بتطبيق APK: استقرار أفضل، قفل بالبصمة، وتحديث داخلي. أو ابقَ على الويب كما أنت — القرار لك.</p>
    <a class="kac-apk" href="${apkUrl}">تحميل تطبيق APK — الموصى به</a>
    <button type="button" class="kac-web">البقاء على الويب</button>
  </div>`;
  const done = () => {
    try { localStorage.setItem("kontrol_apk_choice_at", String(Date.now())); } catch {}
    el.remove();
  };
  el.querySelector(".kac-web").onclick = done;
  el.querySelector(".kac-apk").addEventListener("click", done);
  document.body.appendChild(el);
}

/* قفل البصمة عند فتح التطبيق إن فعّله الموظف */
async function maybeBiometricLock() {
  if (!isNative() || !biometricLockEnabled()) return;
  const veil = document.createElement("div");
  veil.id = "kontrol-lock-veil";
  veil.className = "kontrol-lock-veil";
  veil.innerHTML = `<button type="button" class="klv-btn" aria-label="الفتح بالسمات الحيوية">
      <svg viewBox="0 0 24 24" width="54" height="54" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 11a3 3 0 0 1 3 3c0 2.5-.5 4.5-1 6"/><path d="M9 14c0 3-.3 5-1 7"/><path d="M6.5 10.5A6 6 0 0 1 18 12c0 3-.2 5.5-.7 8"/><path d="M4.6 8A8.5 8.5 0 0 1 20.5 12c0 2-.1 4-.4 6"/><path d="M12 8a4 4 0 0 1 4 4c0 1.5-.1 3-.3 4.5"/></svg>
    </button><strong>مغلق بالسمات الحيوية</strong><span>اضغط الأيقونة للفتح</span>`;
  document.body.appendChild(veil);
  const unlock = async () => {
    try { await biometricAuthenticate(); veil.remove(); }
    catch { veil.querySelector("span").textContent = "تعذر التحقق — اضغط للمحاولة مجددًا"; }
  };
  veil.querySelector(".klv-btn").onclick = unlock;
  unlock();
}

function wireCapsules() {
  document.getElementById("btn-go-store-site")?.addEventListener("click", openStoreSite);
  document.getElementById("btn-download-kontrol-apk")?.addEventListener("click", async () => {
    let apkUrl = APK_FALLBACK;
    try {
      const r = await fetch(`${API}/kontrol/update`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (d.latest?.apkUrl) apkUrl = d.latest.apkUrl;
    } catch {}
    window.open(apkUrl, "_blank", "noopener");
  });
  // زر الرجوع في Android: إغلاق البحث/الأمان أولًا ثم خروج
  plugin("App")?.addListener?.("backButton", ({ canGoBack }) => {
    const sec = document.getElementById("kontrol-security-page");
    if (sec && !sec.classList.contains("hidden")) { sec.classList.add("hidden"); return; }
    if (canGoBack) window.history.back();
    else plugin("App")?.exitApp?.();
  });
}

function boot() {
  if (isNative()) document.body.classList.add('is-kontrol-native');
  wireCapsules();
  maybeBiometricLock();
  checkNativeUpdate();
  setTimeout(maybeOfferApk, 2500);
  setInterval(checkNativeUpdate, 6 * 60 * 60 * 1000);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
