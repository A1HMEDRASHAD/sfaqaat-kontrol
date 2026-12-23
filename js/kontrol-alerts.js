/* إشعارات موظفي الكنترول — فورية وواضحة حسب صلاحية كل موظف.
   تطبيق Android: PushNotifications (FCM) وتسجيل الجهاز في الجسر.
   الويب: مركز تنبيهات بعدّاد + إشعار متصفح أثناء الفتح (بلا VAPID:
   إشعار الويب لا يصل والمتصفح مغلق، والتطبيق هو الطريق الكامل).
   الخروج يلغي تسجيل الجهاز قبل مسح البيانات المحلية. */
import { auth, onAuthStateChanged, getFreshIdToken } from "./core/firebase-client.js";
import { can, getAccessState } from "./core/permissions.js";

/* حوكمة أحمد: الجرس لا يظهر إلا لمن تصله تنبيهات فعلًا بصلاحيته. */
function alertsAllowed() {
  const a = getAccessState();
  if (!a.authenticated || a.role === "denied" || a.role === "guest") return false;
  return a.role === "developer" || a.role === "admin" ||
    can("orders.view") || can("subscriptions.view") || can("support.reply");
}
async function waitAlertsAllowed() {
  for (let i = 0; i < 40; i++) {
    if (getAccessState().authenticated) return alertsAllowed();
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const API = "https://api.safaqatkitabiya.com";
const cap = () => window.Capacitor || null;
const isNative = () => Boolean(cap()?.isNativePlatform?.());
const plugin = (n) => cap()?.Plugins?.[n] || null;
const SEEN_KEY = "kontrol_alerts_seen_v1";
const DISMISSED_KEY = "kontrol_alerts_dismissed_v1";
const PANEL_LIMIT = 10;
let pushToken = "";
// حالة تسجيل جهاز الإشعارات ظاهرة للموظف دائماً — لا فشل صامت أبداً.
let deviceState = { status: "idle", reason: "", email: "", at: "", alertPermissions: null };
let pollTimer = null;
let knownIds = null;

async function bridge(path, method = "GET", body = null) {
  const token = await getFreshIdToken();
  if (!token) throw new Error("no-session");
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store"
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || `bridge-${r.status}`);
  return d;
}

export async function unregisterKontrolDevice() {
  try { await bridge("/kontrol/devices", "DELETE", pushToken ? { token: pushToken } : {}); } catch {}
  pushToken = "";
  deviceState = { status: "idle", reason: "", email: "", at: "", alertPermissions: null };
  try { await plugin("PushNotifications")?.unregister?.(); } catch {}
}

function openAlertUrl(url) {
  try {
    const u = new URL(url, location.origin);
    if (u.origin === location.origin) { location.href = u.pathname + u.search; return; }
  } catch {}
  if (url) location.href = url;
}

async function registerNativePush() {
  const push = plugin("PushNotifications");
  if (!push) {
    deviceState = { status: "error", reason: "إضافة الإشعارات غير موجودة في هذه النسخة — حدّث التطبيق.", email: "", at: "" };
    return;
  }
  deviceState = { status: "registering", reason: "", email: "", at: "" };
  try {
    // قناة جديدة بصوت مميز: صوت القناة في أندرويد لا يتغير بعد إنشائها.
    await push.createChannel?.({
      id: "kontrol_alerts_v2", name: "تنبيهات الكنترول",
      description: "طلب جديد واشتراك ودفع ودعم — حسب صلاحيتك",
      importance: 5, visibility: 1, vibration: true, sound: "kontrol_chime.wav"
    });
    await push.deleteChannel?.({ id: "kontrol_alerts" }).catch(() => {});
  } catch {}
  try {
    let perm = await push.checkPermissions?.().catch(() => null);
    if (!perm || perm.receive !== "granted") perm = await push.requestPermissions();
    if (perm.receive !== "granted") {
      deviceState = { status: "denied", reason: "إذن الإشعارات مرفوض من إعدادات الهاتف — فعّله لتطبيق صفقات كنترول ثم أعد المحاولة.", email: "", at: "" };
      return;
    }
    await push.removeAllListeners?.();
    await push.addListener("registration", async ({ value }) => {
      pushToken = value || "";
      if (!pushToken) {
        deviceState = { status: "error", reason: "لم يصل توكن الجهاز من خدمة الإشعارات.", email: "", at: "" };
        return;
      }
      try {
        const d = await bridge("/kontrol/devices", "POST", { token: pushToken, platform: "android", channelId: "kontrol_alerts_v2" });
        deviceState = { status: "registered", reason: "", email: d.email || "", at: new Date().toISOString(), alertPermissions: d.alertPermissions || null };
      } catch (e) {
        deviceState = { status: "error", reason: `وصل توكن الجهاز لكن الجسر رفض التسجيل: ${e?.message || e}`, email: "", at: "" };
      }
      refreshDeviceLine();
    });
    await push.addListener("registrationError", (err) => {
      deviceState = { status: "error", reason: `فشل تسجيل الجهاز في خدمة الإشعارات: ${err?.error || err?.message || "خطأ غير معروف"}`, email: "", at: "" };
      refreshDeviceLine();
    });
    await push.addListener("pushNotificationActionPerformed", (action) => {
      const url = action?.notification?.data?.url;
      if (url) openAlertUrl(url);
    });
    await push.addListener("pushNotificationReceived", (n) => {
      showAlertNotice(n.title || "تنبيه كنترول", n.body || "", n.data?.url || "");
      refreshAlerts();
    });
    await push.register();
  } catch (e) {
    deviceState = { status: "error", reason: `تعذر بدء تسجيل الإشعارات: ${e?.message || e}`, email: "", at: "" };
  }
}

// تحديث صلاحيات الجهاز عند كل فتح/عودة للتطبيق وفتح اللوحة:
// صلاحية تُمنح بعد التسجيل لا تبقى محجوبة بلقطة قديمة.
async function refreshDeviceRegistration() {
  if (!isNative() || !pushToken || !auth.currentUser) return;
  try {
    const d = await bridge("/kontrol/devices", "POST", { token: pushToken, platform: "android", channelId: "kontrol_alerts_v2" });
    deviceState = { status: "registered", reason: "", email: d.email || deviceState.email, at: new Date().toISOString(), alertPermissions: d.alertPermissions || null };
    refreshDeviceLine();
  } catch (e) {
    deviceState = { ...deviceState, status: "error", reason: `تعذر تحديث تسجيل الجهاز: ${e?.message || e}` };
    refreshDeviceLine();
  }
}

function deviceLineHtml() {
  if (!isNative()) {
    return `<p class="kap-device">إشعارات الهاتف الفورية تعمل من تطبيق صفقات كنترول؛ هنا تصلك التنبيهات أثناء فتح الكنترول فقط.</p>`;
  }
  const st = deviceState;
  if (st.status === "registered") {
    const ap = st.alertPermissions || {};
    const permLine = st.alertPermissions
      ? ` تصلك: الطلبات ${ap.orders ? "✓" : "✗"} · الاشتراكات ${ap.subscriptions ? "✓" : "✗"} · الدعم ${ap.support ? "✓" : "✗"}.${ap.orders ? "" : " بلا صلاحية الطلبات لن يصلك إشعار طلب جديد."}`
      : "";
    return `<div class="kap-device ok"><span>إشعارات هذا الجهاز مسجلة وتعمل${st.email ? ` (${st.email})` : ""}.${permLine}</span>
      <button type="button" class="kap-test">أرسل إشعار اختبار لجهازي</button></div>`;
  }
  if (st.status === "registering") return `<p class="kap-device">جارٍ تسجيل إشعارات هذا الجهاز…</p>`;
  return `<div class="kap-device bad"><span>إشعارات هذا الجهاز غير مسجلة${st.reason ? `: ${st.reason}` : "."}</span>
    <button type="button" class="kap-retry">إعادة محاولة التسجيل</button></div>`;
}

function wireDeviceLine(panel) {
  panel.querySelector(".kap-retry")?.addEventListener("click", async (ev) => {
    ev.target.disabled = true; ev.target.textContent = "جارٍ التسجيل…";
    await registerNativePush();
    setTimeout(() => { panel.remove(); toggleAlertsPanel(); }, 2500);
  });
  panel.querySelector(".kap-test")?.addEventListener("click", async (ev) => {
    ev.target.disabled = true; ev.target.textContent = "جارٍ إرسال الاختبار…";
    try {
      const d = await bridge("/kontrol/devices/test", "POST", {});
      const ps = d.pushSummary || {};
      ev.target.textContent = ps.sent > 0
        ? "أُرسل الاختبار — إن لم يظهر خلال دقيقة فالمشكلة في إعدادات إشعارات الهاتف"
        : `لم يُرسل الاختبار (أجهزة: ${ps.devices || 0}، فشل: ${ps.failed || 0})`;
    } catch (e) {
      ev.target.textContent = `تعذر الاختبار: ${e?.message || e}`;
    }
  });
}

function refreshDeviceLine() {
  const panel = document.getElementById("kontrol-alerts-panel");
  if (!panel) return;
  const line = panel.querySelector(".kap-device");
  if (!line) return;
  const tmp = document.createElement("div");
  tmp.innerHTML = deviceLineHtml();
  line.replaceWith(tmp.firstElementChild);
  wireDeviceLine(panel);
}

function seenIds() {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch { return new Set(); }
}
function markSeen(ids) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...ids].slice(-200))); } catch {}
}
function dismissedIds() {
  try { return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) || "[]")); } catch { return new Set(); }
}
async function dismissAlerts(ids) {
  const clean = [...new Set(ids.filter(Boolean))];
  if (!clean.length) return;
  const local = dismissedIds();
  clean.forEach((id) => local.add(id));
  try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...local].slice(-500))); } catch {}
  lastAlerts = lastAlerts.filter((a) => !local.has(a.id));
  updateBadge(lastAlerts.filter((a) => !seenIds().has(a.id)).length);
  try { await bridge("/kontrol/alerts/dismiss", "POST", { ids: clean }); } catch {}
}

function showAlertNotice(title, body, url) {
  document.getElementById("kontrol-alert-notice")?.remove();
  const el = document.createElement("div");
  el.id = "kontrol-alert-notice";
  el.className = "kontrol-update-notice show";
  el.setAttribute("role", "alert");
  el.innerHTML = `<div class="kun-icon" aria-hidden="true">!</div>
    <div class="kun-text"><strong></strong><span></span></div>
    <button type="button" class="kun-action">فتح</button>
    <button type="button" class="kun-close" aria-label="إغلاق">×</button>`;
  el.querySelector("strong").textContent = title;
  el.querySelector("span").textContent = body;
  el.querySelector(".kun-action").onclick = () => { el.remove(); if (url) openAlertUrl(url); };
  el.querySelector(".kun-close").onclick = () => el.remove();
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 30000);
}

function bellButton() {
  let btn = document.getElementById("btn-kontrol-alerts");
  if (btn) return btn;
  const anchor = document.getElementById("btn-go-store-site");
  if (!anchor) return null;
  btn = document.createElement("button");
  btn.id = "btn-kontrol-alerts";
  btn.type = "button";
  btn.className = "banner-circle-btn btn-kontrol-alerts";
  btn.setAttribute("aria-label", "تنبيهات الكنترول");
  btn.title = "تنبيهات الكنترول";
  btn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span class="kba-count hidden"></span>`;
  btn.onclick = () => toggleAlertsPanel();
  anchor.parentElement?.insertBefore(btn, anchor);
  return btn;
}

let lastAlerts = [];
function toggleAlertsPanel() {
  refreshDeviceRegistration();
  document.getElementById("kontrol-alerts-panel")?.remove();
  const panel = document.createElement("div");
  panel.id = "kontrol-alerts-panel";
  panel.className = "kontrol-alerts-panel";
  const enableWeb = !isNative() && "Notification" in window && Notification.permission === "default"
    ? `<button type="button" class="kap-enable">فعّل إشعارات المتصفح أثناء فتح الكنترول</button>` : "";
  const shown = lastAlerts.slice(0, PANEL_LIMIT);
  const more = lastAlerts.length > PANEL_LIMIT
    ? `<p class="kap-more">و${lastAlerts.length - PANEL_LIMIT} تنبيهًا آخر — احذف الظاهر لتظهر البقية.</p>` : "";
  panel.innerHTML = `<div class="kap-head"><strong>تنبيهاتك (${lastAlerts.length})</strong>
      <span class="kap-head-actions">
        ${lastAlerts.length ? `<button type="button" class="kap-clear">حذف الكل</button>` : ""}
        <button type="button" class="kun-close" aria-label="إغلاق">×</button>
      </span></div>
    ${enableWeb}
    ${deviceLineHtml()}
    <div class="kap-list">${shown.length ? shown.map(() => `
      <div class="kap-item">
        <button type="button" class="kap-open"><strong></strong><small></small></button>
        <button type="button" class="kap-dismiss" aria-label="حذف التنبيه" title="حذف">×</button>
      </div>`).join("") : `<p class="kap-empty">لا تنبيهات — كل شيء تمام.</p>`}</div>
    ${more}`;
  panel.querySelector(".kun-close").onclick = () => panel.remove();
  panel.querySelector(".kap-clear")?.addEventListener("click", async () => {
    await dismissAlerts(lastAlerts.map((a) => a.id));
    panel.remove(); toggleAlertsPanel();
  });
  wireDeviceLine(panel);
  panel.querySelector(".kap-enable")?.addEventListener("click", async () => {
    try { await Notification.requestPermission(); } catch {}
    panel.remove();
  });
  panel.querySelectorAll(".kap-item").forEach((item, i) => {
    const a = shown[i];
    item.querySelector("strong").textContent = a.title || "تنبيه";
    item.querySelector("small").textContent = a.createdAt
      ? new Date(a.createdAt).toLocaleString("ar-EG") : "";
    item.querySelector(".kap-open").onclick = async () => {
      await dismissAlerts([a.id]);
      panel.remove(); openAlertUrl(a.kontrolUrl);
    };
    item.querySelector(".kap-dismiss").onclick = async () => {
      item.remove();
      await dismissAlerts([a.id]);
      if (!panel.querySelector(".kap-item")) { panel.remove(); toggleAlertsPanel(); }
    };
  });
  document.body.appendChild(panel);
  const seen = seenIds();
  lastAlerts.forEach((a) => seen.add(a.id));
  markSeen(seen);
  updateBadge(0);
}

function updateBadge(unread) {
  const btn = bellButton();
  const badge = btn?.querySelector(".kba-count");
  if (!badge) return;
  badge.textContent = unread > 99 ? "99+" : String(unread);
  badge.classList.toggle("hidden", unread <= 0);
}

async function refreshAlerts() {
  if (!auth.currentUser) return;
  try {
    const d = await bridge("/kontrol/alerts");
    const dismissed = dismissedIds();
    lastAlerts = (Array.isArray(d.alerts) ? d.alerts : []).filter((a) => !dismissed.has(a.id));
    const seen = seenIds();
    const fresh = lastAlerts.filter((a) => !seen.has(a.id));
    updateBadge(fresh.length);
    if (knownIds !== null) {
      for (const a of fresh.filter((x) => !knownIds.has(x.id)).slice(0, 3)) {
        showAlertNotice(a.title || "تنبيه كنترول", "اضغط فتح للوصول إليه مباشرة.", a.kontrolUrl);
        if (!isNative() && "Notification" in window && Notification.permission === "granted") {
          try {
            const n = new Notification(a.title || "تنبيه كنترول", { body: "تنبيه جديد في صفقات كنترول", tag: a.id });
            n.onclick = () => { window.focus(); openAlertUrl(a.kontrolUrl); };
          } catch {}
        }
      }
    }
    knownIds = new Set(lastAlerts.map((a) => a.id));
  } catch {}
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshDeviceRegistration();
});

onAuthStateChanged(auth, async (user) => {
  clearInterval(pollTimer); pollTimer = null;
  knownIds = null;
  if (!user) { updateBadge(0); return; }
  if (!(await waitAlertsAllowed())) {
    document.getElementById("btn-kontrol-alerts")?.remove();
    document.getElementById("kontrol-alerts-panel")?.remove();
    return;
  }
  bellButton();
  if (isNative()) registerNativePush();
  refreshAlerts();
  pollTimer = setInterval(() => { if (!document.hidden) refreshAlerts(); }, 60000);
});
