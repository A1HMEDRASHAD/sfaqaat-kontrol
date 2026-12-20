import {
  db,
  collection,
  getDocs,
  query,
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

  const [booksSnap, authorsSnap, ordersSnap, subOrdersSnap, subsSnap] = await Promise.all([
    getDocs(query(collection(db, "books"), limit(200))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, "authors"), limit(200))).catch(() => ({ docs: [] })),
    can("orders")
      ? getDocs(query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(15))).catch(() =>
          getDocs(query(collection(db, "orders"), limit(15))).catch(() => ({ docs: [] }))
        )
      : Promise.resolve({ docs: [] }),
    can("subscriptions")
      ? getDocs(query(collection(db, "subscription_orders"), limit(30))).catch(() => ({ docs: [] }))
      : Promise.resolve({ docs: [] }),
    can("subscriptions")
      ? getDocs(query(collection(db, "subscriptions"), limit(200))).catch(() => ({ docs: [] }))
      : Promise.resolve({ docs: [] })
  ]);

  const books = booksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const authors = authorsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const orders = ordersSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const subOrders = subOrdersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const subs = subsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const activeSubs = subs.filter((s) => {
    if (s.status !== "active") return false;
    return !s.expiresAt || Date.parse(s.expiresAt) > Date.now();
  }).length;

  const pendingOrders = orders.filter((o) => o.status === "pending_whatsapp" || o.status === "confirmed").length;
  const pendingSubOrders = subOrders.filter((s) => s.status === "pending_verification" || s.status === "pending_whatsapp").length;
  const currency = AppStore.publicSettings.currency || "ج.م";

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="glass-card kpi-card" style="cursor:pointer;" data-go="books">
        <div class="kpi-icon navy"><i data-lucide="book-open"></i></div>
        <div class="kpi-info">
          <span>الكتب والإصدارات</span>
          <strong>${books.length}</strong>
        </div>
      </div>

      <div class="glass-card kpi-card" style="cursor:pointer;" data-go="authors">
        <div class="kpi-icon"><i data-lucide="feather"></i></div>
        <div class="kpi-info">
          <span>المؤلفون</span>
          <strong>${authors.length}</strong>
        </div>
      </div>

      <div class="glass-card kpi-card" style="cursor:pointer;" data-go="orders">
        <div class="kpi-icon blue"><i data-lucide="receipt"></i></div>
        <div class="kpi-info">
          <span>طلبات قيد التنفيذ</span>
          <strong>${pendingOrders}</strong>
        </div>
      </div>

      <div class="glass-card kpi-card" style="cursor:pointer;" data-go="subscriptions">
        <div class="kpi-icon green"><i data-lucide="crown"></i></div>
        <div class="kpi-info">
          <span>الاشتراكات النشطة</span>
          <strong>${activeSubs}</strong>
        </div>
      </div>
    </div>

    ${pendingSubOrders > 0 && can("subscriptions") ? `
      <div class="glass-card slim-card" data-go="subscriptions" style="border-color:var(--brand-border,rgba(158,27,50,0.28));">
        <div class="slim-thumb square" style="background:var(--brand-soft);color:var(--brand-600);">
          <i data-lucide="bell-ring"></i>
        </div>
        <div class="slim-body">
          <div class="slim-title">يوجد (${pendingSubOrders}) طلب اشتراك بانتظار مراجعة الإيصال والتفعيل</div>
          <div class="slim-sub">اضغط هنا لمراجعة الإيصالات وتفعيل اشتراكات العملاء فوراً</div>
        </div>
        <i data-lucide="chevron-left" class="slim-chevron"></i>
      </div>
    ` : ""}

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
    el.addEventListener("click", () => navigateTo(el.getAttribute("data-go")));
  });

  container.querySelectorAll("[data-open-order]").forEach((el) => {
    el.addEventListener("click", () => navigateTo("orders", { focusId: el.getAttribute("data-open-order") }));
  });

  refreshIcons(container);
}
