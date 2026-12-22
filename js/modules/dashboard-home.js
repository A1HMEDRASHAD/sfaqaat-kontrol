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
import { can, isDeveloper } from "../core/permissions.js";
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
  restoreMainDock?.();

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
    (can("authors") || can("books")) ? honestCount(query(collection(db, "authors"))) : Promise.resolve(NO_COUNT),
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

  const needCard = (show, go, ctxJson, icon, label, count) => show ? `
      <button type="button" class="glass-card need-card" data-go="${go}" data-ctx='${ctxJson}'>
        <span class="need-icon"><i data-lucide="${icon}"></i></span>
        <span class="need-label">${label}</span>
        <strong class="need-count">${countText(count)}</strong>
      </button>` : "";

  container.innerHTML = `
    <style>
      .need-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
      .need-card{display:flex;align-items:center;gap:10px;padding:14px;min-width:0;overflow:hidden;text-align:right;cursor:pointer;font:inherit;color:inherit}
      .need-icon{flex:0 0 auto;display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--brand-soft,rgba(158,27,50,.08));color:var(--brand-600,#9e1b32)}
      .need-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .need-count{flex:0 0 auto;font-size:1.35rem}
      .big-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}
      .big-action{display:flex;align-items:center;justify-content:center;gap:8px;min-height:56px;padding:12px;min-width:0;overflow:hidden;font-size:1.05rem}
      .big-action span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kpi-info{min-width:0;overflow:hidden}
      .kpi-info span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .filter-pills-row{flex-wrap:wrap}
      .filter-pills-row .btn{max-width:100%;min-width:0;overflow:hidden}
      .filter-pills-row .btn span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    </style>

    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="sun"></i><span>اليوم يحتاجك</span></h3>
      </div>
      <div class="need-grid">
        ${needCard(can("orders"), "orders", '{"statusFilter":"pending_whatsapp"}', "receipt", "طلبات بانتظار تأكيد", pendingOrdersC)}
        ${needCard(can("subscriptions"), "subscriptions", '{"initialTab":"orders"}', "crown", "اشتراكات بانتظار اعتماد", pendingSubsC)}
        ${needCard(can("support"), "team", '{"initialTab":"support"}', "life-buoy", "تذاكر دعم مفتوحة", ticketsC)}
      </div>
      <div class="big-actions" style="margin-top:12px;">
        ${can("books.create") ? `<button type="button" class="btn btn-primary big-action" data-go="books" data-ctx='{"openAdd":true}'><i data-lucide="book-plus"></i><span>أضف كتابًا</span></button>` : ""}
        ${can("orders") ? `<button type="button" class="btn btn-ghost big-action" data-go="orders"><i data-lucide="receipt"></i><span>راجع الطلبات</span></button>` : ""}
        ${can("app.notify") ? `<button type="button" class="btn btn-ghost big-action" data-go="app-notifications"><i data-lucide="bell-ring"></i><span>أرسل إشعارًا</span></button>` : ""}
      </div>
    </section>

    <div class="kpi-grid">
      ${can("books") ? `<div class="glass-card kpi-card" style="cursor:pointer;" data-go="books">
        <div class="kpi-icon navy"><i data-lucide="book-open"></i></div>
        <div class="kpi-info"><span>الكتب والإصدارات</span><strong>${countText(booksC)}</strong></div>
      </div>` : ""}
      ${(can("authors") || can("books")) ? `<div class="glass-card kpi-card" style="cursor:pointer;" data-go="authors">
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

    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="zap"></i><span>وصول سريع</span></h3>
      </div>
      <div class="filter-pills-row">
        ${can("books") ? `
          <button type="button" class="btn btn-primary btn-sm" data-go="books">
            <i data-lucide="book-plus"></i><span>الكتب والإكسسوارات</span>
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-go="categories">
            <i data-lucide="folder-tree"></i><span>الأقسام والفروع</span>
          </button>
        ` : ""}
        ${can("authors") ? `
          <button type="button" class="btn btn-ghost btn-sm" data-go="authors">
            <i data-lucide="feather"></i><span>المؤلفون</span>
          </button>
        ` : ""}
        ${can("orders") ? `
          <button type="button" class="btn btn-ghost btn-sm" data-go="orders">
            <i data-lucide="receipt"></i><span>الطلبات والفواتير</span>
          </button>
        ` : ""}
        ${can("subscriptions") ? `
          <button type="button" class="btn btn-ghost btn-sm" data-go="subscriptions">
            <i data-lucide="crown"></i><span>الاشتراكات والبنوك</span>
          </button>
        ` : ""}
        ${can("coupons") ? `
          <button type="button" class="btn btn-ghost btn-sm" data-go="coupons">
            <i data-lucide="ticket-percent"></i><span>الكوبونات والباكجات</span>
          </button>
        ` : ""}
        ${isDeveloper() ? `
          <button type="button" class="btn btn-dark btn-sm" data-go="dev-studio">
            <i data-lucide="cpu"></i><span>استوديو المطور</span>
          </button>
        ` : ""}
      </div>
    </section>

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
              const invNo = String(o.orderNumber || o.id.slice(0, 10)).replace(/^#/, "");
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

  container.querySelectorAll("[data-go]").forEach((el) => {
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
