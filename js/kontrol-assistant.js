/* مساعد الكنترول الذكي: يدل على أي إعداد بأي صيغة وينفذ ضمن صلاحية المستخدم فقط. */
import { auth, onAuthStateChanged, getFreshIdToken } from "./core/firebase-client.js";
import { getAccessState, can, isDeveloper, logAudit } from "./core/permissions.js";
import { FEATURE_CATALOG } from "./core/catalog.js";
import { setFeatureFlag, flag } from "./core/features.js";
import { matchKnowledge, featureIntent, wantsNavigation, greeting, aiContext, directsPublicToKontrol, PUBLIC_GUARD_REPLY } from "./core/kontrol-assistant-brain.js";
import { PERSONAS, getAssistantPersona, loadAssistantPersona, setAssistantPersona } from "./core/assistant-persona.js";

const style = document.createElement("style");
style.textContent = `
.ka-btn{position:fixed;bottom:20px;inset-inline-end:16px;z-index:99992;border:0;border-radius:999px;padding:12px 18px;background:linear-gradient(135deg,#C62828,#8E1414);color:#fff;font-weight:800;cursor:pointer;box-shadow:0 12px 30px rgba(140,20,20,.35);display:none;align-items:center;gap:8px;font-family:inherit}
.ka-panel{position:fixed;inset:auto 16px 76px auto;z-index:99993;width:min(430px,calc(100vw - 32px));height:min(600px,calc(100dvh - 110px));display:none;flex-direction:column;border-radius:28px;overflow:hidden;background:rgba(255,255,255,.92);backdrop-filter:blur(22px);border:1px solid rgba(198,40,40,.25);box-shadow:0 28px 70px rgba(40,10,10,.28);font-family:inherit}
.ka-panel.open{display:flex}
.ka-head{padding:14px 18px;background:linear-gradient(135deg,#fff,#FDECEC);border-bottom:1px solid rgba(0,0,0,.06)}
.ka-head b{font-size:1.02rem}.ka-head small{display:block;color:#8E1414;font-weight:700;margin-top:2px}
.ka-msgs{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
.ka-msg{max-width:88%;padding:10px 14px;border-radius:20px;line-height:1.75;font-size:.9rem;white-space:pre-line}
.ka-msg.bot{align-self:flex-start;background:#fff;border:1px solid rgba(0,0,0,.07);border-start-start-radius:8px}
.ka-msg.me{align-self:flex-end;background:linear-gradient(135deg,#C62828,#A51D24);color:#fff;border-start-end-radius:8px}
.ka-act{align-self:flex-start;border:1px solid rgba(198,40,40,.4);background:#FFF5F5;color:#8E1414;border-radius:999px;padding:8px 16px;font-weight:800;cursor:pointer;font-family:inherit}
.ka-form{display:flex;gap:8px;padding:12px;background:#fff;border-top:1px solid rgba(0,0,0,.06)}
.ka-form input{flex:1;min-width:0;border:1px solid rgba(0,0,0,.12);border-radius:999px;padding:11px 16px;font-family:inherit}
.ka-persona{display:flex;gap:8px;padding:10px 14px;background:#fff;border-bottom:1px solid rgba(0,0,0,.06)}.ka-persona button{flex:1;border:1px solid rgba(198,40,40,.35);background:#FFF5F5;color:#8E1414;border-radius:999px;padding:8px;font-weight:800;cursor:pointer;font-family:inherit}.ka-persona button.on{background:#C62828;color:#fff}
.ka-ava{width:34px;height:34px;border-radius:50%;object-fit:cover;object-position:top;border:2px solid #fff}.ka-head{display:flex;align-items:center;gap:10px}.ka-head .ka-ava{width:46px;height:46px;border-color:rgba(198,40,40,.35)}.ka-persona img{width:26px;height:26px;border-radius:50%;object-fit:cover;object-position:top;vertical-align:middle;margin-inline-end:6px}
.ka-form button{border:0;border-radius:999px;padding:11px 18px;background:#C62828;color:#fff;font-weight:800;cursor:pointer;font-family:inherit}`;
document.head.append(style);
const btn = document.createElement("button");
btn.className = "ka-btn";
let persona = getAssistantPersona();
function paintPersona() { const p = PERSONAS[persona]; btn.innerHTML = `<img class="ka-ava" src="${p.avatar}" alt="${p.name}"> ${p.name} · مساعد الكنترول`; const av=panel.querySelector("#ka-avatar"); if(av){av.src=p.avatar;av.alt=p.name;} const h = panel.querySelector("#ka-title"); if (h) h.textContent = `${p.label} — مساعد الكنترول والمتجر`; panel.querySelectorAll("[data-ka-persona]").forEach((b) => b.classList.toggle("on", b.getAttribute("data-ka-persona") === persona)); }
const panel = document.createElement("section");
panel.className = "ka-panel"; panel.dir = "rtl";
panel.innerHTML = `<div class="ka-head"><img class="ka-ava" id="ka-avatar" alt=""><div><b id="ka-title">مساعد الكنترول الذكي</b><small id="ka-sub"></small></div></div><div class="ka-persona" role="radiogroup" aria-label="اختيار المساعد"><button type="button" data-ka-persona="mai"><img src="${PERSONAS.mai.avatar}" alt="">مي</button><button type="button" data-ka-persona="rawi"><img src="${PERSONAS.rawi.avatar}" alt="">راوي</button></div>
<div class="ka-msgs" id="ka-msgs"></div>
<form class="ka-form" id="ka-form"><input id="ka-input" placeholder="اسأل بأي صيغة: كيف أضيف كتاب؟ وين الرواتب؟" autocomplete="off"><button>اسأل</button></form>`;
document.body.append(btn, panel);
paintPersona();
panel.querySelectorAll("[data-ka-persona]").forEach((b) => { b.onclick = async () => { persona = await setAssistantPersona(b.getAttribute("data-ka-persona")); paintPersona(); add(`تمام، أنا ${PERSONAS[persona].name} من الآن، وحُفظ اختيارك لحسابك.`); }; });
window.addEventListener("kontrol-assistant-persona", (e) => { if (e.detail?.persona) { persona = e.detail.persona; paintPersona(); } });
const msgs = panel.querySelector("#ka-msgs");
let greeted = false;

function add(text, who = "bot") {
  const d = document.createElement("div");
  d.className = `ka-msg ${who}`; d.textContent = text;
  msgs.append(d); msgs.scrollTop = msgs.scrollHeight;
  return d;
}
function actionBtn(label, fn) {
  const b = document.createElement("button");
  b.className = "ka-act"; b.textContent = label;
  b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { add(e.message || "تعذر التنفيذ."); } };
  msgs.append(b); msgs.scrollTop = msgs.scrollHeight;
}
const ROUTE_GROUP = {
  home: "home", books: "content", categories: "content", authors: "content",
  accessories: "content", contracts: "content", orders: "sales",
  subscriptions: "sales", "customer-updates": "sales", coupons: "sales",
  events: "sales", distribution: "sales", settings: "system", "settings-center": "system", team: "system",
  internal: "system", features: "system", access: "system", "dev-studio": "system"
};
function navigate(route) {
  const pill = document.querySelector(`[data-subtab-id="${route}"]`);
  if (pill) { pill.click(); return true; }
  // افتح مجموعة التبويبة وحدها من الشريط، ثم التبويبة بعد رسمها
  const groupBtn = document.querySelector(`[data-dock-id="${ROUTE_GROUP[route] || ""}"]`);
  if (!groupBtn) return false;
  groupBtn.click();
  setTimeout(() => document.querySelector(`[data-subtab-id="${route}"]`)?.click(), 350);
  return true;
}

async function askAi(question, access) {
  try {
    const token = await getFreshIdToken().catch(() => null);
    const r = await fetch("https://api.safaqatkitabiya.com/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ message: question, mode: "kontrol", persona, context: aiContext(access, can, persona) })
    });
    const d = await r.json().catch(() => null);
    return r.ok ? (d?.reply || d?.text || "") : "";
  } catch (_) { return ""; }
}

async function handle(question) {
  const access = getAccessState();
  add(question, "me");
  if (directsPublicToKontrol(question)) { add(PUBLIC_GUARD_REPLY); return; }
  // تبديل ميزة: للمطور وحده، وبزر تأكيد
  const fi = featureIntent(question, FEATURE_CATALOG);
  if (fi) {
    if (!isDeveloper()) { add("هذا خارج صلاحيتك الحالية، راجع الإدارة."); return; }
    if (flag(fi.key) === fi.on) { add(`ميزة «${fi.label}» ${fi.on ? "مفعّلة" : "مطفأة"} أصلاً.`); return; }
    add(`سأ${fi.on ? "فعّل" : "طفئ"} ميزة «${fi.label}» فوراً. أكّد التنفيذ:`);
    actionBtn(fi.on ? "تفعيل الآن" : "إطفاء الآن", async () => {
      await setFeatureFlag(fi.key, fi.on);
      await logAudit("assistant_feature_toggle", "feature", fi.key, `${fi.on ? "تفعيل" : "إطفاء"} ${fi.label} عبر مساعد الكنترول`).catch(() => {});
      add(`تم ${fi.on ? "تفعيل" : "إطفاء"} «${fi.label}».`);
    });
    return;
  }
  const { best, forbiddenHit } = matchKnowledge(question, access, can);
  if (!best && forbiddenHit) { add("هذا خارج صلاحيتك الحالية، راجع الإدارة."); return; }
  if (best) {
    add(best.how);
    if (best.scope === "store" || !best.route) {
      actionBtn("افتح المتجر العام", async () => { window.open("https://safaqatkitabiya.com" + (best.storePath || "/"), "_blank", "noopener"); });
    } else {
      actionBtn(`خذني إلى «${best.title}»`, async () => {
        if (!navigate(best.route)) add("افتحها من الشريط السفلي: " + best.title);
        else { panel.classList.remove("open"); }
      });
    }
    if (!wantsNavigation(question)) {
      const ai = await askAi(question, access);
      if (ai && ai.length > 20) add(ai);
    }
    return;
  }
  const ai = await askAi(question, access);
  add(ai || "لم أفهم قصدك تماماً؛ جرّب صيغة أخرى مثل: كيف أضيف كتاب؟ وين أغيّر رقم الواتساب؟ كيف أصرف راتب؟");
}

btn.onclick = () => {
  panel.classList.toggle("open");
  if (panel.classList.contains("open") && !greeted) {
    greeted = true;
    const access = getAccessState();
    panel.querySelector("#ka-sub").textContent = access.roleLabel || "";
    add(greeting(access, persona));
  }
  panel.querySelector("#ka-input").focus();
};
panel.querySelector("#ka-form").onsubmit = (e) => {
  e.preventDefault();
  const input = panel.querySelector("#ka-input");
  const q = input.value.trim(); if (!q) return;
  input.value = ""; handle(q);
};
function refreshAssistantVisibility() {
  const access = getAccessState();
  const ok = auth.currentUser && access.role && !["denied", "guest"].includes(access.role);
  // المطور يراه دائماً للتجربة وإعادة التفعيل؛ غيره بمفتاحه فقط
  btn.style.display = ok && (isDeveloper() || flag("kontrol.assistant")) ? "inline-flex" : "none";
  if (!auth.currentUser) { panel.classList.remove("open"); greeted = false; msgs.innerHTML = ""; }
}
onAuthStateChanged(auth, async (user) => { if (user) { persona = await loadAssistantPersona().catch(() => persona); paintPersona(); } refreshAssistantVisibility(); });
// الصلاحيات والمفاتيح تُحسم بعد حدث الدخول؛ حدث التطبيق يعيد التقييم
window.addEventListener("kontrol-access-ready", refreshAssistantVisibility);
