/* مساعد الكنترول الذكي: يدل على أي إعداد بأي صيغة وينفذ ضمن صلاحية المستخدم فقط. */
import { auth, onAuthStateChanged, getFreshIdToken } from "./core/firebase-client.js";
import { getAccessState, can, isDeveloper, logAudit } from "./core/permissions.js";
import { FEATURE_CATALOG } from "./core/catalog.js";
import { setFeatureFlag, flag } from "./core/features.js";
import { matchKnowledge, featureIntent, wantsNavigation, greeting, aiContext, directsPublicToKontrol, PUBLIC_GUARD_REPLY } from "./core/kontrol-assistant-brain.js";
import { PERSONAS, getAssistantPersona, loadAssistantPersona, setAssistantPersona } from "./core/assistant-persona.js";

const style = document.createElement("style");
style.textContent = `
/* المساعد عنصر داخل الشريط السفلي نفسه (لا فقاعة عائمة): صورة مي/راوي + الاسم،
   بنفس مقاس وإيقاع عناصر الـdock. الشريط يُعاد رسمه من الداخل فقط، فبقاء الزر
   شقيقاً لحاوية العناصر داخل #bottom-dock يحفظه في كل تبديل سياقي. */
#bottom-dock.ka-dock-has-assistant{display:flex;align-items:stretch;gap:4px;width:min(calc(100% - 16px),560px)}
#bottom-dock.ka-dock-has-assistant #dock-items-wrap{flex:1 1 auto;min-width:0}
.ka-dock-btn{position:relative;z-index:2;flex:0 0 54px;display:none;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:6px 4px;border:0;border-radius:26px;background:transparent;color:var(--text-secondary,#7A5A5A);font-size:.74rem;font-weight:700;line-height:1.1;cursor:pointer;font-family:inherit;white-space:nowrap;transition:color .25s ease,transform .15s ease}
.ka-dock-btn:active{transform:scale(.94)}
.ka-dock-btn .ka-ava{width:26px;height:26px;border:2px solid rgba(198,40,40,.45);box-shadow:0 4px 12px rgba(140,20,20,.25)}
.ka-dock-btn[aria-expanded="true"]{color:#8E1414}
.ka-dock-btn[aria-expanded="true"] .ka-ava{border-color:#C62828;box-shadow:0 0 0 3px rgba(198,40,40,.22),0 6px 16px rgba(140,20,20,.35)}
.ka-dock-btn:focus-visible{outline:2px solid #C62828;outline-offset:-2px}
@media (max-width:420px){#bottom-dock.ka-dock-has-assistant .dock-item{padding-inline:2px;font-size:.68rem}.ka-dock-btn{flex-basis:48px;font-size:.68rem}.ka-dock-btn .ka-ava{width:24px;height:24px}}
.ka-panel{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom,0px));z-index:70;width:min(430px,calc(100vw - 24px));height:min(600px,calc(100dvh - 128px));display:none;flex-direction:column;border-radius:28px;overflow:hidden;background:rgba(255,255,255,.94);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);border:1px solid rgba(198,40,40,.25);box-shadow:0 28px 70px rgba(40,10,10,.28);font-family:inherit}
.ka-close{margin-inline-start:auto;flex:0 0 auto;width:34px;height:34px;border:0;border-radius:50%;background:#FFF5F5;color:#8E1414;font-size:1.05rem;font-weight:800;cursor:pointer;font-family:inherit;line-height:1}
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
btn.type = "button";
btn.className = "ka-dock-btn";
btn.setAttribute("aria-haspopup", "dialog");
btn.setAttribute("aria-expanded", "false");
btn.setAttribute("aria-controls", "ka-panel");
let persona = getAssistantPersona();
function paintPersona() { const p = PERSONAS[persona]; btn.innerHTML = `<img class="ka-ava" src="${p.avatar}" alt=""><span>${p.name}</span>`; btn.title = `${p.label} — مساعد الكنترول والمتجر`; btn.setAttribute("aria-label", `فتح ${p.label}، مساعد الكنترول`); const av=panel.querySelector("#ka-avatar"); if(av){av.src=p.avatar;av.alt=p.name;} const h = panel.querySelector("#ka-title"); if (h) h.textContent = `${p.label} — مساعد الكنترول والمتجر`; panel.querySelectorAll("[data-ka-persona]").forEach((b) => b.classList.toggle("on", b.getAttribute("data-ka-persona") === persona)); }
const panel = document.createElement("section");
panel.className = "ka-panel"; panel.dir = "rtl"; panel.id = "ka-panel";
panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "false");
panel.setAttribute("aria-label", "مساعد الكنترول مي وراوي");
panel.innerHTML = `<div class="ka-head"><img class="ka-ava" id="ka-avatar" alt=""><div><b id="ka-title">مساعد الكنترول الذكي</b><small id="ka-sub"></small></div><button type="button" class="ka-close" id="ka-close" aria-label="إغلاق المساعد">×</button></div><div class="ka-persona" role="radiogroup" aria-label="اختيار المساعد"><button type="button" data-ka-persona="mai"><img src="${PERSONAS.mai.avatar}" alt="">مي</button><button type="button" data-ka-persona="rawi"><img src="${PERSONAS.rawi.avatar}" alt="">راوي</button></div>
<div class="ka-msgs" id="ka-msgs"></div>
<form class="ka-form" id="ka-form"><input id="ka-input" placeholder="اسأل بأي صيغة: كيف أضيف كتاب؟ وين الرواتب؟" autocomplete="off"><button>اسأل</button></form>`;
document.body.append(panel);
// يُركَّب داخل الشريط السفلي نفسه؛ إن لم يوجد بعد (قبل رسم اللوحة) يُعاد تركيبه عند أول ظهور
function mountInDock() {
  const dock = document.getElementById("bottom-dock");
  if (dock && btn.parentElement !== dock) dock.append(btn);
  return Boolean(dock);
}
mountInDock();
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
  internal: "system", "app-notifications": "system", features: "system", access: "system", "dev-studio": "system"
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
        else { closePanel(); }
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

function openPanel() {
  mountInDock();
  panel.classList.add("open");
  btn.setAttribute("aria-expanded", "true");
  if (!greeted) {
    greeted = true;
    const access = getAccessState();
    panel.querySelector("#ka-sub").textContent = access.roleLabel || "";
    add(greeting(access, persona));
  }
  panel.querySelector("#ka-input").focus();
}
function closePanel() {
  panel.classList.remove("open");
  btn.setAttribute("aria-expanded", "false");
}
btn.onclick = () => { panel.classList.contains("open") ? closePanel() : openPanel(); };
panel.querySelector("#ka-close").onclick = () => { closePanel(); btn.focus(); };
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && panel.classList.contains("open")) { closePanel(); btn.focus(); }
});
document.addEventListener("pointerdown", (e) => {
  if (!panel.classList.contains("open")) return;
  if (!panel.contains(e.target) && !btn.contains(e.target)) closePanel();
});
// اختصار PWA «المساعد»: ?assistant=1 يفتح اللوحة فور حسم الصلاحية ثم ينظّف الرابط
let wantsAssistantDeepLink = new URLSearchParams(window.location.search).get("assistant") === "1";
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
  const visible = Boolean(ok && (isDeveloper() || flag("kontrol.assistant")));
  mountInDock();
  btn.style.display = visible ? "flex" : "none";
  document.getElementById("bottom-dock")?.classList.toggle("ka-dock-has-assistant", visible);
  if (!visible) closePanel();
  if (!auth.currentUser) { greeted = false; msgs.innerHTML = ""; }
  if (visible && wantsAssistantDeepLink) {
    wantsAssistantDeepLink = false;
    const url = new URL(window.location.href);
    url.searchParams.delete("assistant");
    window.history.replaceState(null, "", url);
    openPanel();
  }
}
onAuthStateChanged(auth, async (user) => { if (user) { persona = await loadAssistantPersona().catch(() => persona); paintPersona(); } refreshAssistantVisibility(); });
// الصلاحيات والمفاتيح تُحسم بعد حدث الدخول؛ حدث التطبيق يعيد التقييم
window.addEventListener("kontrol-access-ready", refreshAssistantVisibility);
