/* مساعد الكنترول الذكي: يدل على أي إعداد بأي صيغة وينفذ ضمن صلاحية المستخدم فقط. */
import { auth, onAuthStateChanged, getFreshIdToken } from "./core/firebase-client.js";
import { getAccessState, can, isDeveloper, logAudit } from "./core/permissions.js";
import { FEATURE_CATALOG } from "./core/catalog.js";
import { setFeatureFlag, flag } from "./core/features.js";
import { matchKnowledge, featureIntent, wantsNavigation, greeting, aiContext, directsPublicToKontrol, PUBLIC_GUARD_REPLY } from "./core/kontrol-assistant-brain.js";
import { PERSONAS, getAssistantPersona, loadAssistantPersona } from "./core/assistant-persona.js";

const style = document.createElement("style");
style.textContent = `
/* المساعد عنصر داخل الشريط السفلي نفسه (لا فقاعة عائمة): صورة مي/راوي + الاسم،
   بنفس مقاس وإيقاع عناصر الـdock. الشريط يُعاد رسمه من الداخل فقط، فبقاء الزر
   شقيقاً لحاوية العناصر داخل #bottom-dock يحفظه في كل تبديل سياقي. */
#bottom-dock.ka-dock-has-assistant{display:flex;align-items:center;gap:4px;width:min(calc(100% - 16px),560px)}
#bottom-dock.ka-dock-has-assistant #dock-items-wrap{flex:1 1 auto;min-width:0}
.ka-dock-btn{position:relative;z-index:2;flex:0 0 56px;display:none;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:6px 6px;border:0;border-radius:9999px;background:transparent;color:var(--text-secondary,#5E4A4F);font-size:.72rem;font-weight:700;line-height:1.1;cursor:pointer;font-family:inherit;white-space:nowrap;min-height:44px;transition:color .2s ease,transform .15s ease}
.ka-dock-btn:active{transform:scale(.95)}
.ka-dock-btn .ka-ava{width:26px;height:26px;border:2px solid var(--brand-border,rgba(196,50,75,.45));box-shadow:0 3px 10px rgba(33,20,23,.18);flex-shrink:0}
.ka-dock-btn[aria-expanded="true"]{color:var(--brand-600,#A3243A)}
.ka-dock-btn[aria-expanded="true"] .ka-ava{border-color:var(--brand-500,#C4324B);box-shadow:0 0 0 3px var(--brand-soft,rgba(196,50,75,.22))}
.ka-dock-btn:focus-visible{outline:2px solid var(--brand-500,#C4324B);outline-offset:-2px}
@media (max-width:420px){#bottom-dock.ka-dock-has-assistant .dock-item{padding-inline:3px;font-size:.67rem}.ka-dock-btn{flex-basis:48px;font-size:.67rem}.ka-dock-btn .ka-ava{width:24px;height:24px}}
.ka-panel{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom,0px));z-index:70;width:min(430px,calc(100vw - 24px));height:min(600px,calc(100dvh - 128px));display:none;flex-direction:column;border-radius:26px;overflow:hidden;background:var(--sfq-glass-floating-bg,rgba(251,247,242,.92));backdrop-filter:blur(16px) saturate(140%);-webkit-backdrop-filter:blur(16px) saturate(140%);border:1px solid var(--sfq-glass-floating-border,rgba(33,20,23,.12));box-shadow:0 24px 60px rgba(33,20,23,.24);color:var(--sfq-ink,#211417);font-family:inherit}
.ka-close{margin-inline-start:auto;flex:0 0 44px;width:44px;height:44px;border:1px solid var(--brand-border,rgba(196,50,75,.24));border-radius:9999px;background:var(--brand-soft,rgba(196,50,75,.10));color:var(--brand-600,#A3243A);font-size:1.25rem;font-weight:800;cursor:pointer;font-family:inherit;line-height:1}
.ka-close:hover,.ka-close:active{background:var(--brand-500,#C4324B);color:#FFF8F4}
.ka-close:focus-visible{outline:2px solid var(--brand-500,#C4324B);outline-offset:2px}
.ka-panel.open{display:flex}
.ka-head{padding:12px 14px;background:var(--sfq-surface-raised,#FFFDFB);border-bottom:1px solid var(--sfq-border,rgba(33,20,23,.10))}
.ka-head b{font-size:1rem;color:var(--sfq-ink,#211417)}.ka-head small{display:block;color:var(--brand-500,#C4324B);font-weight:700;margin-top:2px}
.ka-msgs{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
.ka-msg{max-width:88%;padding:10px 14px;border-radius:18px;line-height:1.7;font-size:.9rem;white-space:pre-line;overflow-wrap:anywhere;color:var(--sfq-ink,#211417)}
.ka-msg.bot{align-self:flex-start;background:var(--sfq-surface,#FFFFFF);border:1px solid var(--sfq-border,rgba(33,20,23,.10));border-start-start-radius:6px}
.ka-msg.me{align-self:flex-end;background:linear-gradient(135deg,#C4324B,#A3243A);color:#FFF8F4;border-start-end-radius:6px}
.ka-approval{align-self:flex-start;max-width:92%;padding:12px;border:1.5px solid var(--brand-500,#C4324B);border-radius:16px;background:var(--brand-soft,rgba(196,50,75,.08));display:flex;flex-direction:column;gap:4px}.ka-approval small{color:var(--text-secondary,#5E4A4F)}.ka-act{align-self:flex-start;min-height:44px;border:1px solid var(--brand-border,rgba(196,50,75,.32));background:var(--brand-soft,rgba(196,50,75,.08));color:var(--brand-500,#C4324B);border-radius:9999px;padding:8px 16px;font-weight:700;cursor:pointer;font-family:inherit;max-width:100%;overflow-wrap:break-word}
.ka-act:focus-visible{outline:2px solid var(--brand-500,#C4324B);outline-offset:2px}
.ka-form{display:flex;gap:8px;padding:10px 12px;background:var(--sfq-surface,#FFFFFF);border-top:1px solid var(--sfq-border,rgba(33,20,23,.10))}
.ka-form input{flex:1;min-width:0;min-height:44px;border:1px solid var(--sfq-border,rgba(33,20,23,.16));border-radius:9999px;padding:10px 16px;background:var(--sfq-bg,#FBF7F2);color:var(--sfq-ink,#211417);font-family:inherit}
.ka-form input:focus-visible{outline:2px solid var(--brand-500,#C4324B);outline-offset:1px}
.ka-ava{width:34px;height:34px;border-radius:50%;object-fit:cover;object-position:top;border:2px solid var(--sfq-surface,#fff);flex-shrink:0}.ka-head{display:flex;align-items:center;gap:10px}.ka-head .ka-ava{width:46px;height:46px;border-color:var(--brand-border,rgba(196,50,75,.35))}
.ka-form button{min-height:44px;border:0;border-radius:9999px;padding:10px 18px;background:var(--brand-500,#C4324B);color:#FFF8F4;font-weight:700;cursor:pointer;font-family:inherit;flex-shrink:0;white-space:nowrap}
.ka-form button:focus-visible{outline:2px solid var(--brand-500,#C4324B);outline-offset:2px}`;
document.head.append(style);
const btn = document.createElement("button");
btn.type = "button";
btn.className = "ka-dock-btn";
btn.setAttribute("aria-haspopup", "dialog");
btn.setAttribute("aria-expanded", "false");
btn.setAttribute("aria-controls", "ka-panel");
let persona = getAssistantPersona();
function paintPersona() { const p = PERSONAS[persona]; const existingImg = btn.querySelector("img.ka-ava"); const existingLbl = btn.querySelector("span"); if (existingImg && existingLbl) { if (existingImg.getAttribute("src") !== p.avatar) existingImg.src = p.avatar; existingLbl.textContent = p.name; } else { btn.innerHTML = `<img class="ka-ava" src="${p.avatar}" alt=""><span>${p.name}</span>`; } btn.title = `${p.label} — مساعد الكنترول والمتجر`; btn.setAttribute("aria-label", `فتح ${p.label}، مساعد الكنترول`); const av=panel.querySelector("#ka-avatar"); if(av){if(av.getAttribute("src")!==p.avatar)av.src=p.avatar;av.alt=p.name;} const h = panel.querySelector("#ka-title"); if (h) h.textContent = `${p.label} — مساعد الكنترول والمتجر`; }
const panel = document.createElement("section");
panel.className = "ka-panel"; panel.dir = "rtl"; panel.id = "ka-panel";
panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "false");
panel.setAttribute("aria-label", "مساعد الكنترول مي وراوي");
panel.innerHTML = `<div class="ka-head"><img class="ka-ava" id="ka-avatar" alt=""><div><b id="ka-title">مساعد الكنترول الذكي</b><small id="ka-sub"></small></div><button type="button" class="ka-close" id="ka-close" aria-label="إغلاق المساعد">×</button></div>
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
window.addEventListener("kontrol-assistant-persona", (e) => { if (e.detail?.persona) { persona = e.detail.persona; paintPersona(); } });
const msgs = panel.querySelector("#ka-msgs");
let greeted = false;

function add(text, who = "bot") {
  const d = document.createElement("div");
  d.className = `ka-msg ${who}`; d.textContent = text;
  msgs.append(d); msgs.scrollTop = msgs.scrollHeight;
  return d;
}
function approvalCard(title, lines) {
  const d = document.createElement("div"); d.className = "ka-approval";
  const b = document.createElement("b"); b.textContent = title; d.append(b);
  for (const line of lines || []) { const sm = document.createElement("small"); sm.textContent = line; d.append(sm); }
  msgs.append(d); msgs.scrollTop = msgs.scrollHeight;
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
  subscriptions: "sales", "customer-updates": "sales", shipping: "sales", coupons: "sales",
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
    if (!r.ok && d?.code === "AI_QUOTA") { const resetMs = d.resetAt ? Date.parse(d.resetAt) : 0; const mins = resetMs > Date.now() ? Math.max(1, Math.ceil((resetMs - Date.now()) / 60000)) : 0; return "المساعد تحت الصيانة مؤقتاً الآن ولا يستطيع المساعدة في هذه اللحظة." + (mins ? ` العودة المتوقعة بعد نحو ${mins} دقيقة، وسيعمل تلقائياً عندها.` : " لا نعرف موعد العودة بدقة بعد؛ سيعمل تلقائياً متى عادت الخدمة."); }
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
    if (!isDeveloper()) { add(`لا أقدر أنفّذ تبديل «${fi.label}» بحسابك: السبب أن مفاتيح الميزات صلاحية مطور فقط (features.toggle) ويتحقق منها الخادم، ودورك الحالي ${access.roleLabel || access.role || "موظف"}. أقدر أدلّك على مكانها أو أساعدك في أي إجراء ضمن صلاحيتك، واطلب التبديل من المطور إن احتجته.`); return; }
    if (flag(fi.key) === fi.on) { add(`ميزة «${fi.label}» ${fi.on ? "مفعّلة" : "مطفأة"} أصلاً.`); return; }
    approvalCard(`بطاقة موافقة: ${fi.on ? "تفعيل" : "إطفاء"} ميزة «${fi.label}»؟`,
      [`الحالة الحالية: ${flag(fi.key) ? "مفعّلة" : "مطفأة"} ← الجديدة: ${fi.on ? "مفعّلة" : "مطفأة"}`, "يتحقق الخادم من صلاحية المطور، ويُسجَّل التنفيذ في سجل التدقيق باسمك."]);
    actionBtn(fi.on ? "موافق، فعّل الآن" : "موافق، أطفئ الآن", async () => {
      await setFeatureFlag(fi.key, fi.on);
      await logAudit("assistant_feature_toggle", "feature", fi.key, `${fi.on ? "تفعيل" : "إطفاء"} ${fi.label} عبر مساعد الكنترول`).catch(() => {});
      add(`تم ${fi.on ? "تفعيل" : "إطفاء"} «${fi.label}».`);
    });
    return;
  }
  const { best, forbiddenHit } = matchKnowledge(question, access, can);
  if (!best && forbiddenHit) {
    const ai = await askAi(question, access);
    add(ai || "هذا الجزء تحديداً يحتاج صلاحية أعلى، فلا أقدر أعرض تفاصيله. لكن أقدر أساعدك في البدائل المتاحة لك أو أدلّك على من يملك الصلاحية، وقل لي وش تحتاج بالضبط.");
    return;
  }
  if (best) {
    add(best.how);
    if (best.scope === "store" || !best.route) {
      actionBtn("افتح المتجر العام", async () => { window.open("https://safaqatkitabiya.com" + (best.storePath || "/"), "_blank", "noopener"); });
    } else {
      approvalCard(`بطاقة موافقة: أنقلك إلى «${best.title}»؟`, ["هذا القسم ضمن صلاحيتك الحالية."]);
      actionBtn(`موافق، خذني إلى «${best.title}»`, async () => {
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
  add(ai || `فهمت عليك جزئياً. حدّد لي أكثر عن «${question.slice(0, 60)}» — هل تقصد إعداداً، كتاباً، طلباً، أم سؤالاً عاماً؟ وأمشي معك خطوة بخطوة.`);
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
panel.querySelector("#ka-form").onsubmit = async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const input = panel.querySelector("#ka-input");
  const submitBtn = form.querySelector("button[type='submit']");
  if (submitBtn?.disabled) return;
  const q = input.value.trim(); if (!q) return;
  input.value = "";
  if (submitBtn) { submitBtn.disabled = true; submitBtn.setAttribute("aria-busy", "true"); }
  form.setAttribute("aria-busy", "true");
  try {
    await handle(q);
  } finally {
    form.removeAttribute("aria-busy");
    if (submitBtn) { submitBtn.disabled = false; submitBtn.removeAttribute("aria-busy"); }
  }
};
function refreshAssistantVisibility() {
  const access = getAccessState();
  const ok = auth.currentUser && access.role && !["denied", "guest"].includes(access.role);
  // المطور يراه دائماً للتجربة وإعادة التفعيل؛ غيره بمفتاحه فقط
  const visible = Boolean(ok && (isDeveloper() || (flag("kontrol.assistant") && flag("assistant.surface.kontrol") && flag("assistant.audience.employees"))));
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
