import {
  db,
  collection,
  getDocs,
  getCountFromServer,
  query,
  where,
  orderBy,
  limit
} from "../core/firebase-client.js";
import { orderCurrencySymbol } from "../core/currency.js";
import { invoiceNumberOf } from "../core/invoice-number.js";
import { can, isDeveloper, getAccessState } from "../core/permissions.js";
import { visibleAnalyticsSections } from "../core/analytics.js";
import { readEasyState, saveEasyState, shouldPromptEasy } from "../core/easy-mode.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  formatDateArabic,
  formatCurrency
} from "../core/ui.js";

const ORDER_STATUS_META = {
  pending_whatsapp: { label: "بانتظار تأكيد واتساب", cls: "badge-warning" },
  confirmed: { label: "تم التأكيد", cls: "badge-info" },
  preparing: { label: "قيد التجهيز", cls: "badge-brand" },
  shipped: { label: "خرج للتوصيل", cls: "badge-info" },
  delivered: { label: "مكتمل", cls: "badge-success" },
  cancelled: { label: "ملغي", cls: "badge-danger" }
};

/* عدّ صادق من الخادم: لا حدّ 200 يكذب، والخطأ يظهر «تعذّرت القراءة» لا صفرًا. */
async function honestCount(q) {
  try {
    const snap = await getCountFromServer(q);
    return { value: snap.data().count, error: false };
  } catch {
    return { value: null, error: true };
  }
}
const countText = (c) => (c.error ? "تعذّرت القراءة" : String(c.value));
const NO_COUNT = { value: null, error: false };

export async function render(container, ctx) {
  const { navigateTo, restoreMainDock } = ctx;
  const tools = (ctx.pinnableTools || []).filter((t) => t.id !== "home");
  let pins = [...(ctx.myPins || [])];
  restoreMainDock?.();

  /* الوضع السهل: أدوات المستخدم المختارة وحدها، أزرار كبيرة بشاشة كاملة */
  const email = getAccessState().email || "me";
  const allowedIds = tools.map((t) => t.id);
  let easy = readEasyState(email, allowedIds);
  const easyCss = `
      .easy-wrap{display:flex;flex-direction:column;gap:16px;padding:6px 2px 20px}
      .easy-head{text-align:center;padding:18px 10px 4px}
      .easy-head h2{margin:0 0 6px;font-size:1.7rem}
      .easy-head p{margin:0;opacity:.7}
      .easy-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px}
      .easy-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:148px;padding:20px 12px;border-radius:26px;border:1px solid var(--border,rgba(0,0,0,.08));background:var(--surface,#fff);color:inherit;font:inherit;font-size:1.15rem;font-weight:800;cursor:pointer;overflow:hidden;text-align:center}
      .easy-btn:active{transform:scale(.98)}
      .easy-btn .easy-icon{display:grid;place-items:center;width:72px;height:72px;border-radius:22px;background:var(--brand-soft,rgba(158,27,50,.08));color:var(--brand-text,#9e1b32)}
      .easy-btn .easy-icon svg{width:38px;height:38px}
      .easy-btn.is-primary{background:var(--brand-600,#9e1b32);color:#fff}
      .easy-btn.is-primary .easy-icon{background:rgba(255,255,255,.18);color:#fff}
      .easy-btn small{font-weight:500;opacity:.65;font-size:.85rem}
      .easy-foot{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
      .easy-pick{display:flex;flex-direction:column;gap:10px}
      .easy-pick-row{display:flex;align-items:center;gap:12px;padding:16px;border-radius:18px;border:1px solid var(--border,rgba(0,0,0,.08));background:var(--surface,#fff);cursor:pointer;font-size:1.05rem;font-weight:700;overflow:hidden}
      .easy-pick-row input{width:26px;height:26px;flex:0 0 auto;accent-color:var(--brand-text,#9e1b32)}
      .easy-pick-row .easy-icon{display:grid;place-items:center;width:48px;height:48px;border-radius:14px;background:var(--brand-soft,rgba(158,27,50,.08));color:var(--brand-text,#9e1b32);flex:0 0 auto}
      .easy-banner{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
      .easy-banner p{flex:1 1 220px;margin:0;min-width:0}
  `;
  const renderEasyPicker = () => {
    container.innerHTML = `<style>${easyCss}</style>
      <section class="glass-card section-card easy-wrap">
        <div class="easy-head"><h2>الوضع السهل</h2>
        <p>اختر أدواتك: تتكيف الواجهة كلها لها وحدها، كأنك منحت نفسك صلاحيات مؤقتة عليها فقط. وتقدر تغيّرها متى شئت.</p></div>
        <div class="easy-pick">
          ${tools.map((t) => `
            <label class="easy-pick-row">
              <input type="checkbox" data-easy-tool="${escapeHtml(t.id)}" ${easy.tools.includes(t.id) ? "checked" : ""} />
              <span class="easy-icon"><i data-lucide="${escapeHtml(t.icon || "layers")}"></i></span>
              <span>${escapeHtml(t.label)}</span>
            </label>`).join("")}
        </div>
        <div class="easy-foot">
          <button type="button" class="btn btn-primary big-action" id="btn-easy-save"><i data-lucide="check"></i><span>فعّل الوضع السهل</span></button>
          <button type="button" class="btn btn-ghost big-action" id="btn-easy-cancel"><span>رجوع</span></button>
        </div>
      </section>`;
    refreshIcons(container);
    container.querySelector("#btn-easy-save")?.addEventListener("click", () => {
      const chosen = [...container.querySelectorAll("[data-easy-tool]:checked")].map((el) => el.getAttribute("data-easy-tool"));
      easy = saveEasyState(email, { enabled: chosen.length > 0, tools: chosen, lastPromptAt: Date.now() }, allowedIds);
      /* أداة واحدة: تدخلها مباشرة والواجهة كلها لها وحدها */
      if (chosen.length === 1) navigateTo(chosen[0]);
      else render(container, ctx);
    });
    container.querySelector("#btn-easy-cancel")?.addEventListener("click", () => render(container, ctx));
  };
  if (ctx.easyPicker) { renderEasyPicker(); return; }
  /* أداة واحدة مختارة: الرئيسية نفسها هي الأداة، بلا خطوة زائدة */
  if (easy.enabled && easy.tools.length === 1) { navigateTo(easy.tools[0]); return; }
  if (easy.enabled && easy.tools.length) {
    const chosen = easy.tools.map((id) => tools.find((t) => t.id === id)).filter(Boolean);
    container.innerHTML = `<style>${easyCss}</style>
      <section class="easy-wrap" aria-label="الوضع السهل">
        <div class="easy-head"><h2>أهلًا بك</h2><p>أدواتك المختارة وحدها في الواجهة كلها، اضغط ما تريده.</p></div>
        <div class="easy-grid">
          ${chosen.map((t, i) => `
            <button type="button" class="easy-btn ${i === 0 ? "is-primary" : ""}" data-easy-go="${escapeHtml(t.id)}">
              <span class="easy-icon"><i data-lucide="${escapeHtml(t.icon || "layers")}"></i></span>
              <span>${escapeHtml(t.label)}</span>
              <small>${escapeHtml(t.groupLabel || "")}</small>
            </button>`).join("")}
        </div>
        <div class="easy-foot">
          <button type="button" class="btn btn-ghost big-action" id="btn-easy-edit"><i data-lucide="pencil"></i><span>غيّر أدواتي</span></button>
          <button type="button" class="btn btn-ghost big-action" id="btn-easy-off"><span>الوضع العادي</span></button>
        </div>
      </section>`;
    refreshIcons(container);
    container.querySelectorAll("[data-easy-go]").forEach((el) =>
      el.addEventListener("click", () => navigateTo(el.getAttribute("data-easy-go"))));
    container.querySelector("#btn-easy-edit")?.addEventListener("click", renderEasyPicker);
    container.querySelector("#btn-easy-off")?.addEventListener("click", () => {
      easy = saveEasyState(email, { ...easy, enabled: false, lastPromptAt: Date.now() }, allowedIds);
      render(container, ctx);
    });
    return;
  }
  const showEasyPrompt = shouldPromptEasy(easy);
  if (showEasyPrompt) {
    easy = saveEasyState(email, { ...easy, lastPromptAt: Date.now() }, allowedIds);
  }

  container.innerHTML = `
    <div class="glass-card section-card">
      <div class="empty-state" style="padding:26px;">
        <div class="boot-spinner" style="margin:0 auto 10px;"></div>
        <p>جاري تحميل ملخص المنصة...</p>
      </div>
    </div>
  `;

  const [booksC, authorsC, pendingOrdersC, pendingSubsC, activeSubsC, ticketsC, ordersSnap] = await Promise.all([
    can("books") ? honestCount(query(collection(db, "books"))) : Promise.resolve(NO_COUNT),
    can("authors") ? honestCount(query(collection(db, "authors"))) : Promise.resolve(NO_COUNT),
    can("orders") ? honestCount(query(collection(db, "orders"), where("status", "in", ["pending_whatsapp", "confirmed"]))) : Promise.resolve(NO_COUNT),
    can("subscriptions") ? honestCount(query(collection(db, "subscription_orders"), where("status", "in", ["pending_verification", "pending_whatsapp"]))) : Promise.resolve(NO_COUNT),
    can("subscriptions") ? honestCount(query(collection(db, "subscriptions"), where("status", "==", "active"))) : Promise.resolve(NO_COUNT),
    can("support") ? honestCount(query(collection(db, "support_tickets"), where("status", "!=", "closed"))) : Promise.resolve(NO_COUNT),
    can("orders")
      ? getDocs(query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(15))).catch(() =>
          getDocs(query(collection(db, "orders"), limit(15))).catch(() => ({ docs: [], __error: true }))
        )
      : Promise.resolve({ docs: [] })
  ]);

  const orders = ordersSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const currency = AppStore.publicSettings.currency || "ج.م";

  /* واجهة أحمد 2026-12-23: زران كبيران أفقيان أول ما يراه الموظف —
   * الطلبات ثم أضف كتاب — وتحتهما أزرار صغيرة لباقي الروتين اليومي.
   * ما لا صلاحية له لا يظهر أصلًا (قاعدة أحمد). */
  const heroCount = (can("orders") ? 1 : 0) + (can("books.create") ? 1 : 0);
  const smallAction = (show, go, ctxJson, icon, label, count) => show ? `
      <button type="button" class="small-action" data-go="${go}" data-ctx='${ctxJson}'>
        <span class="small-icon"><i data-lucide="${icon}"></i></span>
        <span class="small-label">${label}</span>
        ${count ? `<strong class="small-count${count.error ? " is-error" : ""}">${countText(count)}</strong>` : ""}
      </button>` : "";

  container.innerHTML = `
    <style>
      /* الزرّان الكبيران: جوالًا جنبًا إلى جنب، وتابلت/كمبيوتر أكبر وأوسع تنفسًا */
      .hero-actions{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px}
      .hero-actions.is-single{grid-template-columns:1fr}
      .hero-btn{container-type:inline-size;position:relative;display:flex;flex-direction:column;align-items:stretch;justify-content:space-between;gap:6px;min-height:148px;padding:16px 18px;min-width:0;overflow:hidden;text-align:right;cursor:pointer;font:inherit;color:#fff;border:0;border-radius:26px;box-shadow:0 14px 30px rgba(36,26,29,.16)}
      .hero-btn:active{transform:scale(.985)}
      .hero-btn.is-orders{background:var(--brand-600,#9e1b32)}
      .hero-btn.is-book{background:#241a1d}
      .hero-icon{display:grid;place-items:center;width:48px;height:48px;border-radius:18px;background:rgba(255,255,255,.18);color:#fff}
      .hero-icon svg{width:30px;height:30px}
      /* الاسم ملء البطاقة: حجمه من عرض البطاقة نفسها فيتكيف مع كل جهاز */
      .hero-label{display:block;width:100%;font-weight:900;line-height:1.2;white-space:nowrap}
      .hero-btn.is-orders .hero-label{font-size:clamp(2.1rem,11.5vw,8rem);font-size:clamp(2.1rem,25cqw,8rem)}
      .hero-btn.is-book .hero-label{font-size:clamp(1.8rem,8.4vw,6.1rem);font-size:clamp(1.8rem,18.2cqw,6.1rem)}
      .hero-actions.is-single .hero-btn.is-orders .hero-label{font-size:clamp(2.4rem,13cqw,6rem)}
      .hero-actions.is-single .hero-btn.is-book .hero-label{font-size:clamp(2.1rem,9.5cqw,5rem)}
      .hero-sub{font-size:.92rem;font-weight:600;opacity:.85;line-height:1.5;min-width:0;overflow-wrap:break-word}
      .small-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px}
      .small-action{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;min-height:64px;padding:12px 14px;min-width:0;overflow:hidden;text-align:right;cursor:pointer;font:inherit;color:inherit;background:var(--surface,#fff);border:1px solid var(--border,rgba(0,0,0,.08));border-radius:20px}
      .small-action:active{transform:scale(.985)}
      .small-icon{flex:0 0 42px;display:grid;place-items:center;width:42px;height:42px;border-radius:14px;background:var(--brand-soft,rgba(158,27,50,.08));color:var(--brand-text,#9e1b32)}
      /* النص بسطر كامل تحت الأيقونة والعدد: لا ينكسر حرفًا حرفًا أبدًا */
      .small-label{order:3;flex:1 1 100%;min-width:0;font-size:.98rem;font-weight:700;line-height:1.5}
      .small-count{flex:0 0 auto;margin-inline-start:auto;min-width:38px;text-align:center;padding:4px 10px;border-radius:999px;background:var(--brand-soft,rgba(158,27,50,.08));color:var(--brand-text,#9e1b32);font-size:1.1rem;line-height:1.35}
      .small-count.is-error{font-size:.78rem;font-weight:800;max-width:96px;overflow-wrap:break-word}
      @media (max-width:359px){.hero-btn{min-height:136px;padding:14px}.small-label{font-size:.9rem}}
      @media (min-width:760px){
        .hero-actions{gap:16px;margin-bottom:16px}
        .hero-btn{min-height:186px;padding:24px;border-radius:30px}
        .hero-icon{width:64px;height:64px;border-radius:20px}.hero-icon svg{width:36px;height:36px}
        .hero-sub{font-size:1rem}
        .small-actions{grid-template-columns:repeat(4,1fr);gap:12px}
        .small-action{min-height:72px}
      }
      @media (min-width:1100px){
        .hero-actions{gap:20px}
        .hero-btn{min-height:208px;padding:28px}
        .small-action{flex-wrap:nowrap;min-height:78px;padding:14px 16px}
        .small-label{order:initial;flex:1 1 auto;font-size:1.05rem}
        .small-count{margin-inline-start:0}
      }
      .analytics-card{display:flex;align-items:center;gap:16px;width:100%;min-height:104px;margin-bottom:16px;padding:20px 22px;text-align:right;cursor:pointer;font:inherit;color:#fff;border:0;border-radius:28px;background:linear-gradient(120deg,#241a1d 0%,#5c1626 58%,var(--brand-600,#9e1b32) 100%);box-shadow:0 16px 34px rgba(36,26,29,.22);overflow:hidden}
      .analytics-card:active{transform:scale(.99)}
      .analytics-card-icon{flex:0 0 62px;display:grid;place-items:center;width:62px;height:62px;border-radius:20px;background:rgba(255,255,255,.16);color:#fff}
      .analytics-card-icon svg{width:34px;height:34px}
      .analytics-card-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:5px}
      .analytics-card-body strong{font-size:clamp(1.35rem,4.5vw,1.9rem);font-weight:900;line-height:1.3}
      .analytics-card-body small{font-size:.94rem;line-height:1.75;opacity:.86}
      .analytics-card-bars{flex:0 0 auto;display:flex;align-items:flex-end;gap:5px;height:58px}
      .analytics-card-bars i{display:block;width:11px;border-radius:6px 6px 3px 3px;background:rgba(255,255,255,.78)}
      .analytics-card-arrow{flex:0 0 26px;width:26px;height:26px}
      @media (max-width:560px){.analytics-card-bars{display:none}.analytics-card{padding:18px;gap:13px}.analytics-card-icon{flex-basis:54px;width:54px;height:54px}}
      .big-action{display:flex;align-items:center;justify-content:center;gap:8px;min-height:56px;padding:12px;min-width:0;overflow:hidden;font-size:1.05rem}
      .big-action span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kpi-info{min-width:0;overflow:hidden}
      .kpi-info span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .filter-pills-row{flex-wrap:wrap}
      .filter-pills-row .btn{max-width:100%;min-width:0;overflow:hidden}
      .filter-pills-row .btn span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .quick-rail{display:flex;gap:12px;overflow-x:auto;overflow-y:hidden;touch-action:pan-x pan-y;padding:6px 2px 12px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;scrollbar-width:none}
      .quick-rail::-webkit-scrollbar{display:none}
      .quick-tile{position:relative;flex:0 0 92px;width:92px;scroll-snap-align:start;display:flex;flex-direction:column;align-items:center;gap:8px;padding:16px 8px 12px;border-radius:22px;border:1px solid var(--border,rgba(0,0,0,.08));background:var(--surface,#fff);color:inherit;font:inherit;cursor:pointer;min-width:0;overflow:hidden}
      .quick-tile .quick-icon{display:grid;place-items:center;width:56px;height:56px;border-radius:18px;background:var(--brand-soft,rgba(158,27,50,.08));color:var(--brand-text,#9e1b32)}
      .quick-tile .quick-icon svg{width:30px;height:30px}
      .quick-tile .quick-label{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;font-size:.92rem}
      .quick-tile .quick-group{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.75rem;opacity:.65}
      .quick-tile.is-primary{background:var(--brand-600,#9e1b32);color:#fff}
      .quick-tile.is-primary .quick-icon{background:rgba(255,255,255,.18);color:#fff}
      .quick-tile.is-dark{background:#241a1d;color:#fff}
      .quick-tile.is-dark .quick-icon{background:rgba(255,255,255,.14);color:#fff}
      .pin-btn{position:absolute;top:6px;inset-inline-end:6px;width:30px;height:30px;border-radius:50%;border:0;display:grid;place-items:center;background:transparent;color:inherit;opacity:.45;cursor:pointer}
      .pin-btn svg{width:16px;height:16px}
      .pin-btn[aria-pressed="true"]{opacity:1;color:var(--brand-text,#9e1b32)}
      .easy-banner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}
      .easy-banner p{flex:1 1 220px;margin:0;min-width:0}
      .quick-tile.is-primary .pin-btn[aria-pressed="true"],.quick-tile.is-dark .pin-btn[aria-pressed="true"]{color:#fff}
    </style>

    ${showEasyPrompt ? `
    <section class="glass-card section-card easy-banner" aria-label="تنبيه الوضع السهل">
      <p><strong>فعّل الوضع السهل</strong> لتسهيل الأمور: أدواتك التي تختارها وحدها، أزرار كبيرة واضحة.</p>
      <button type="button" class="btn btn-primary" id="btn-easy-activate"><i data-lucide="sparkles"></i><span>فعّله الآن</span></button>
      <button type="button" class="btn btn-ghost" id="btn-easy-dismiss" aria-label="إغلاق التنبيه"><i data-lucide="x"></i></button>
    </section>` : ""}

    ${heroCount ? `
    <section class="hero-actions${heroCount === 1 ? " is-single" : ""}" aria-label="الأهم اليوم">
      ${can("orders") ? `
      <button type="button" class="hero-btn is-orders" data-go="orders">
        <span class="hero-icon"><i data-lucide="receipt"></i></span>
        <span class="hero-label">الطلبات</span>
        <span class="hero-sub">${pendingOrdersC.error ? "تعذّرت قراءة العدد" : `${pendingOrdersC.value} بانتظار التأكيد والتنفيذ`}</span>
      </button>` : ""}
      ${can("books.create") ? `
      <button type="button" class="hero-btn is-book" data-go="books" data-ctx='{"openAdd":true}'>
        <span class="hero-icon"><i data-lucide="book-plus"></i></span>
        <span class="hero-label">أضف كتابًا</span>
        <span class="hero-sub">كتاب جديد بكل بياناته وملفاته</span>
      </button>` : ""}
    </section>` : ""}

    <section class="small-actions" aria-label="روتين اليوم">
      ${smallAction(can("subscriptions"), "subscriptions", '{"initialTab":"orders"}', "crown", "الاشتراكات", pendingSubsC)}
      ${smallAction(can("support"), "team", '{"initialTab":"support"}', "life-buoy", "تذاكر الدعم", ticketsC)}
      ${smallAction(can("app.notify"), "app-notifications", "{}", "bell-ring", "أرسل إشعارًا", null)}
    </section>

    ${visibleAnalyticsSections(can, isDeveloper()).length > 1 ? `
    <button type="button" class="analytics-card" data-go="analytics" aria-label="فتح الاستوديو التحليلي">
      <span class="analytics-card-icon"><i data-lucide="chart-column"></i></span>
      <span class="analytics-card-body">
        <strong>الاستوديو التحليلي</strong>
        <small>المشروع كاملًا في مكان واحد: مبيعات واشتراكات ومحتوى وفريق، برسوم واضحة وتصدير بصيغ مختلفة — بحسب صلاحياتك.</small>
      </span>
      <span class="analytics-card-bars" aria-hidden="true"><i style="height:38%"></i><i style="height:62%"></i><i style="height:48%"></i><i style="height:86%"></i><i style="height:100%"></i></span>
      <i data-lucide="arrow-left" class="analytics-card-arrow"></i>
    </button>` : ""}

    <div class="kpi-grid" id="home-analytics">
      ${can("books") ? `<div class="glass-card kpi-card" style="cursor:pointer;" data-go="books">
        <div class="kpi-icon navy"><i data-lucide="book-open"></i></div>
        <div class="kpi-info"><span>الكتب والإصدارات</span><strong>${countText(booksC)}</strong></div>
      </div>` : ""}
      ${can("authors") ? `<div class="glass-card kpi-card" style="cursor:pointer;" data-go="authors">
        <div class="kpi-icon"><i data-lucide="feather"></i></div>
        <div class="kpi-info"><span>المؤلفون</span><strong>${countText(authorsC)}</strong></div>
      </div>` : ""}
      ${can("orders") ? `<div class="glass-card kpi-card" style="cursor:pointer;" data-go="orders">
        <div class="kpi-icon blue"><i data-lucide="receipt"></i></div>
        <div class="kpi-info"><span>طلبات قيد التنفيذ</span><strong>${countText(pendingOrdersC)}</strong></div>
      </div>` : ""}
      ${can("subscriptions") ? `<div class="glass-card kpi-card" style="cursor:pointer;" data-go="subscriptions">
        <div class="kpi-icon green"><i data-lucide="crown"></i></div>
        <div class="kpi-info"><span>الاشتراكات النشطة</span><strong>${countText(activeSubsC)}</strong></div>
      </div>` : ""}
    </div>

    <section class="glass-card section-card" id="quick-access-section"></section>

    ${can("orders") ? `
      <section>
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="clock"></i><span>أحدث الطلبات</span></h3>
          <button type="button" class="btn btn-ghost btn-sm" data-go="orders">
            <span>عرض الكل</span>
            <i data-lucide="arrow-left"></i>
          </button>
        </div>

        ${orders.length === 0 ? `
          <div class="glass-card empty-state">
            <i data-lucide="inbox"></i>
            <p>لا توجد طلبات مسجلة حتى الآن.</p>
          </div>
        ` : `
          <div class="entity-cards-list">
            ${orders.slice(0, 6).map((o) => {
              const st = ORDER_STATUS_META[o.status] || { label: o.status || "جديد", cls: "badge-neutral" };
              const invNo = invoiceNumberOf(o, o.id);
              const firstImg = o.items?.[0]?.image || "";
              return `
                <article class="glass-card slim-card" data-open-order="${escapeHtml(o.id)}">
                  ${safeUrl(firstImg) ? `<img class="slim-thumb" src="${escapeHtml(safeUrl(firstImg))}" alt="" width="48" height="64" loading="lazy" decoding="async" />`
                    : `<div class="slim-thumb square"><i data-lucide="receipt"></i></div>`
                  }
                  <div class="slim-body">
                    <div class="slim-title ltr-text" style="text-align:right;">${escapeHtml(invNo)}</div>
                    <div class="slim-sub">${escapeHtml(o.customer?.name || o.userEmail || "عميل")} • ${formatDateArabic(o.createdAt)}</div>
                    <div class="slim-meta">
                      <span class="badge ${st.cls}">${st.label}</span>
                      <span class="badge badge-neutral">${formatCurrency(o.total || 0, orderCurrencySymbol(o, currency))}</span>
                    </div>
                  </div>
                  <i data-lucide="chevron-left" class="slim-chevron"></i>
                </article>
              `;
            }).join("")}
          </div>
        `}
      </section>
    ` : ""}
  `;

  const tileHtml = (t) => `
    <div class="quick-tile ${t.id === "books" ? "is-primary" : t.id === "dev-studio" ? "is-dark" : ""}" role="button" tabindex="0" data-go="${escapeHtml(t.id)}" aria-label="${escapeHtml(t.label)}">
      <button type="button" class="pin-btn" data-pin="${escapeHtml(t.id)}" aria-pressed="${pins.includes(t.id)}" aria-label="${pins.includes(t.id) ? "إلغاء تثبيت" : "تثبيت"} ${escapeHtml(t.label)}" title="${pins.includes(t.id) ? "إلغاء التثبيت" : "تثبيت في رئيسيتك"}"><i data-lucide="pin"></i></button>
      <span class="quick-icon"><i data-lucide="${escapeHtml(t.icon || "layers")}"></i></span>
      <span class="quick-label">${escapeHtml(t.label)}</span>
      <span class="quick-group">${escapeHtml(t.groupLabel || "")}</span>
    </div>`;
  const renderQuick = () => {
    const box = container.querySelector("#quick-access-section");
    if (!box) return;
    const pinned = pins.map((id) => tools.find((t) => t.id === id)).filter(Boolean);
    box.innerHTML = `
      ${pinned.length ? `
        <div class="section-header"><h3 class="section-title"><i data-lucide="pin"></i><span>المثبتة</span></h3></div>
        <div class="quick-rail" aria-label="أدواتي المثبتة">${pinned.map(tileHtml).join("")}</div>` : ""}
      <div class="section-header"><h3 class="section-title"><i data-lucide="zap"></i><span>وصول سريع</span></h3></div>
      <div class="quick-rail" aria-label="وصول سريع">${tools.map(tileHtml).join("")}</div>
      <p style="margin:2px 4px 0;opacity:.65;font-size:.85rem;">مرّر بالعجلة أو اسحب بالماوس أو باللمس، واضغط الدبوس لتثبيت أداة في رئيسيتك.</p>
      <button type="button" class="btn btn-ghost" id="btn-easy-open" style="margin-top:10px;"><i data-lucide="sparkles"></i><span>الوضع السهل: أدواتي أزرارًا كبيرة</span></button>`;
    box.querySelector("#btn-easy-open")?.addEventListener("click", renderEasyPicker);
    box.querySelectorAll("[data-pin]").forEach((btn) => btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      try { pins = await ctx.togglePin(btn.getAttribute("data-pin")); } catch (_) {}
      renderQuick();
  container.querySelector("#btn-easy-activate")?.addEventListener("click", renderEasyPicker);
  container.querySelector("#btn-easy-dismiss")?.addEventListener("click", (e) => {
    e.currentTarget.closest(".easy-banner")?.remove();
  });
      refreshIcons(box);
    }));
    box.querySelectorAll(".quick-tile[data-go]").forEach((el) => {
      el.addEventListener("click", () => navigateTo(el.getAttribute("data-go")));
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigateTo(el.getAttribute("data-go")); } });
    });
    refreshIcons(box);
  };
  renderQuick();

  container.querySelectorAll("[data-go]:not(.quick-tile)").forEach((el) => {
    el.addEventListener("click", () => {
      let extra = {};
      try { extra = JSON.parse(el.getAttribute("data-ctx") || "{}"); } catch { extra = {}; }
      navigateTo(el.getAttribute("data-go"), extra);
    });
  });

  container.querySelectorAll("[data-open-order]").forEach((el) => {
    el.addEventListener("click", () => navigateTo("orders", { focusId: el.getAttribute("data-open-order") }));
  });

  refreshIcons(container);
}
