import {
  db,
  collection,
  getDocs,
  query,
  orderBy,
  limit
} from "../core/firebase-client.js";
import { can, isDeveloper } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  formatDateArabic,
  formatCurrency
} from "../core/ui.js";

const ORDER_STATUS_META = {
  pending_whatsapp: { label: "بانتظار تأكيد واتساب", cls: "badge-warning" },
  confirmed: { label: "تم التأكيد", cls: "badge-info" },
  preparing: { label: "قيد التجهيز", cls: "badge-gold" },
  shipped: { label: "خرج للتوصيل", cls: "badge-info" },
  delivered: { label: "مكتمل", cls: "badge-success" },
  cancelled: { label: "ملغي", cls: "badge-danger" }
};

export async function render(container, { navigateTo }) {
  container.innerHTML = `
    <div class="glass-card section-card">
      <div class="empty-state">
        <div class="boot-spinner" style="margin:0 auto 12px;"></div>
        <p>جاري تحميل مؤشرات الأداء...</p>
      </div>
    </div>
  `;

  const [booksSnap, authorsSnap, ordersSnap, subsSnap, ticketsSnap] = await Promise.all([
    getDocs(collection(db, "books")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "authors")).catch(() => ({ docs: [] })),
    can("orders")
      ? getDocs(query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(50))).catch(() =>
          getDocs(collection(db, "orders")).catch(() => ({ docs: [] }))
        )
      : Promise.resolve({ docs: [] }),
    can("subscriptions")
      ? getDocs(collection(db, "subscriptions")).catch(() => ({ docs: [] }))
      : Promise.resolve({ docs: [] }),
    can("support")
      ? getDocs(collection(db, "support_tickets")).catch(() => ({ docs: [] }))
      : Promise.resolve({ docs: [] })
  ]);

  const books = booksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const authors = authorsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const orders = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const subs = subsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const tickets = ticketsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const activeSubs = subs.filter((s) => {
    if (s.status !== "active") return false;
    if (!s.expiresAt) return true;
    return Date.parse(s.expiresAt) > Date.now();
  }).length;

  const pendingOrders = orders.filter((o) => o.status === "pending_whatsapp" || o.status === "confirmed").length;
  const openTickets = tickets.filter((t) => t.status !== "closed").length;
  const currency = AppStore.publicSettings.currency || "ر.س";
  const latestOrders = orders.slice(0, 6);

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="glass-card kpi-card">
        <div class="kpi-icon navy"><i data-lucide="book-open"></i></div>
        <div class="kpi-info">
          <span>إجمالي الإصدارات</span>
          <strong>${books.length}</strong>
        </div>
      </div>

      <div class="glass-card kpi-card">
        <div class="kpi-icon"><i data-lucide="feather"></i></div>
        <div class="kpi-info">
          <span>المؤلفون المسجلون</span>
          <strong>${authors.length}</strong>
        </div>
      </div>

      <div class="glass-card kpi-card">
        <div class="kpi-icon blue"><i data-lucide="shopping-bag"></i></div>
        <div class="kpi-info">
          <span>طلبات بانتظار التنفيذ</span>
          <strong>${pendingOrders}</strong>
        </div>
      </div>

      <div class="glass-card kpi-card">
        <div class="kpi-icon green"><i data-lucide="crown"></i></div>
        <div class="kpi-info">
          <span>الاشتراكات النشطة</span>
          <strong>${activeSubs}</strong>
        </div>
      </div>
    </div>

    <div class="two-col-grid">
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title">
            <i data-lucide="zap"></i>
            <span>إجراءات سريعة</span>
          </h3>
        </div>
        <div class="form-grid">
          ${can("books") ? `
            <button class="btn btn-primary" data-quick-nav="books">
              <i data-lucide="book-plus"></i>
              <span>إدارة الكتب والإكسسوارات</span>
            </button>` : ""}
          ${can("authors") ? `
            <button class="btn btn-ghost" data-quick-nav="authors">
              <i data-lucide="user-plus"></i>
              <span>إدارة المؤلفين</span>
            </button>` : ""}
          ${can("orders") ? `
            <button class="btn btn-gold" data-quick-nav="orders">
              <i data-lucide="receipt"></i>
              <span>متابعة الطلبات (${pendingOrders})</span>
            </button>` : ""}
          ${can("subscriptions") ? `
            <button class="btn btn-ghost" data-quick-nav="subscriptions">
              <i data-lucide="sparkles"></i>
              <span>تفعيل اشتراك لمستخدم</span>
            </button>` : ""}
          ${can("coupons") ? `
            <button class="btn btn-ghost" data-quick-nav="coupons">
              <i data-lucide="ticket-percent"></i>
              <span>العروض والباكجات والكوبونات</span>
            </button>` : ""}
          ${can("support") ? `
            <button class="btn btn-ghost" data-quick-nav="team">
              <i data-lucide="life-buoy"></i>
              <span>تذاكر الدعم المفتوحة (${openTickets})</span>
            </button>` : ""}
          ${isDeveloper() ? `
            <button class="btn btn-ghost" data-quick-nav="dev-studio">
              <i data-lucide="cpu"></i>
              <span>فتح استوديو المطور</span>
            </button>` : ""}
        </div>
      </section>

      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title">
            <i data-lucide="sliders-horizontal"></i>
            <span>حالة المنظومة الحالية</span>
          </h3>
        </div>
        <div class="form-group" style="gap: 10px;">
          <div class="switch-row">
            <span>وضع دفع المتجر الورقي</span>
            <span class="badge badge-gold">
              ${AppStore.runtimeSettings.paymentModeWeb === "gateway_live" ? "بوابة دفع إلكترونية" : "فواتير واتساب / عند الاستلام"}
            </span>
          </div>
          <div class="switch-row">
            <span>وضع اشتراكات التطبيق</span>
            <span class="badge badge-info">
              ${AppStore.runtimeSettings.paymentModeApp === "google_play_billing" ? "Google Play Billing" : "تفعيل إداري مباشر"}
            </span>
          </div>
          <div class="switch-row">
            <span>الحد الافتراضي للأجهزة</span>
            <span class="badge badge-neutral">${AppStore.runtimeSettings.defaultMaxDevices || 5} أجهزة</span>
          </div>
          <div class="switch-row">
            <span>الكتب الإلكترونية بالموقع والتطبيق</span>
            <span class="badge ${AppStore.publicSettings.visibility?.ebooks ? "badge-success" : "badge-danger"}">
              ${AppStore.publicSettings.visibility?.ebooks ? "ظاهرة ومفعّلة" : "مخفية حالياً"}
            </span>
          </div>
        </div>
      </section>
    </div>

    ${can("orders") ? `
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title">
            <i data-lucide="clock"></i>
            <span>أحدث الطلبات الواردة</span>
          </h3>
          <button class="btn btn-ghost btn-sm" data-quick-nav="orders">
            <i data-lucide="arrow-left"></i>
            <span>عرض جميع الطلبات</span>
          </button>
        </div>

        ${latestOrders.length === 0 ? `
          <div class="empty-state">
            <i data-lucide="inbox"></i>
            <p>لا توجد طلبات مسجلة حتى الآن.</p>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>رقم الفاتورة</th>
                  <th>العميل</th>
                  <th>عدد المنتجات</th>
                  <th>الإجمالي</th>
                  <th>الحالة</th>
                  <th>التاريخ</th>
                </tr>
              </thead>
              <tbody>
                ${latestOrders.map((o) => {
                  const st = ORDER_STATUS_META[o.status] || { label: o.status || "جديد", cls: "badge-neutral" };
                  const itemsCount = Array.isArray(o.items) ? o.items.reduce((acc, i) => acc + Number(i.qty || 1), 0) : 0;
                  return `
                    <tr>
                      <td><strong>#${escapeHtml(o.orderNumber || o.id.slice(0, 8))}</strong></td>
                      <td>${escapeHtml(o.customer?.name || o.userEmail || "عميل")}</td>
                      <td>${itemsCount}</td>
                      <td><strong>${escapeHtml(formatCurrency(o.total, currency))}</strong></td>
                      <td><span class="badge ${st.cls}">${st.label}</span></td>
                      <td>${formatDateArabic(o.createdAt)}</td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        `}
      </section>
    ` : ""}
  `;

  container.querySelectorAll("[data-quick-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigateTo(btn.getAttribute("data-quick-nav")));
  });

  refreshIcons(container);
}
