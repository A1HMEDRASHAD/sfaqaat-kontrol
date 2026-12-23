import {
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  startAfter,
  serverTimestamp,
  getFreshIdToken
} from "../core/firebase-client.js";
import { orderCurrencySymbol } from "../core/currency.js";
import { invoiceNumberOf, invoiceCodesOf } from "../core/invoice-number.js";
import { isAdminOrDev, isDeveloper, can, logAudit } from "../core/permissions.js";
import { flag } from "../core/features.js";
import * as ShippingManager from "./shipping-manager.js";
import * as CustomerUpdates from "./customer-updates.js";
import { paymentsTabHtml, bindPaymentsTab } from "./payments-manager.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  safeNumber,
  safeColor,
  showToast,
  runButtonAction,
  normalizeWhatsAppNumber,
  formatDateArabic,
  formatCurrency,
  printInvoiceDocument,
  invoiceStampBlock,
  invoiceWatermark,
  invoiceIssuedIso,
  warnLoadFailure
} from "../core/ui.js";

const STATUS_OPTIONS = [
  { key: "pending_whatsapp", label: "بانتظار تأكيد واتساب", cls: "badge-warning" },
  { key: "confirmed", label: "تم التأكيد", cls: "badge-info" },
  { key: "preparing", label: "قيد التجهيز والتغليف", cls: "badge-brand" },
  { key: "shipped", label: "خرج للتوصيل", cls: "badge-info" },
  { key: "delivered", label: "تم التسليم (مكتمل)", cls: "badge-success" },
  { key: "cancelled", label: "ملغي", cls: "badge-danger" }
];

const PAGE_SIZE = 25;

let state = {
  orders: [],
  lastDoc: null,
  hasMore: false,
  selectedId: null,
  statusFilter: "all",
  search: "",
  page: "orders",
  salesOrders: null
};

/* مركز الطلبات — أمر أحمد 2026-12-23: كل أدوات الطلبات والمبيعات
 * والشحن والدفع والفواتير وتحديثات العملاء في مكان واحد، صفحات
 * داخلية لا منبثقات، وما لا صلاحية له لا يظهر أصلًا. */
function hubPages() {
  const pages = [
    { id: "orders", label: "الطلبات", icon: "receipt", show: true },
    { id: "sales", label: "المبيعات", icon: "chart-column", show: can("orders") },
    { id: "shipping", label: "الشحن", icon: "truck", show: isDeveloper() || (flag("kontrol.shipping") && (can("settings.shipping_view") || can("settings.shipping"))) },
    { id: "payments", label: "الدفع", icon: "banknote", show: isAdminOrDev() },
    { id: "invoices", label: "الفواتير", icon: "file-text", show: isAdminOrDev() || can("orders.view") },
    { id: "updates", label: "تحديثات العملاء", icon: "messages-square", show: isDeveloper() || (flag("kontrol.customer_updates") && can("notifications.view")) }
  ];
  return pages.filter((x) => x.show);
}

function cleanInvoiceCode(order) {
  // رقم الفاتورة الموحد نفسه الذي في بريد العميل، لا رقم الطلب
  return invoiceNumberOf(order, order.id);
}

function getStatusMeta(key) {
  return STATUS_OPTIONS.find((s) => s.key === key) || { key, label: key || "جديد", cls: "badge-neutral" };
}

export async function render(container, ctx = {}) {
  await loadOrders(Boolean(ctx.forceReload));
  if (ctx.statusFilter) state.statusFilter = ctx.statusFilter;
  if (ctx.initialPage || ctx.page) state.page = ctx.initialPage || ctx.page;
  if (ctx.customerQuery) state.search = ctx.customerQuery;
  if (ctx.focusId) {
    state.selectedId = ctx.focusId;
    if (!state.orders.some((o) => o.id === ctx.focusId)) {
      const snap = await getDoc(doc(db, "orders", ctx.focusId)).catch(() => null);
      if (snap?.exists()) state.orders = [{ id: snap.id, ...snap.data() }, ...state.orders];
    }
  }

  if (state.selectedId) {
    const ord = state.orders.find((o) => o.id === state.selectedId);
    if (ord) {
      renderOrderDetailPage(container, ord, ctx);
      return;
    }
    state.selectedId = null;
  }

  renderHub(container, ctx);
}

function renderHub(container, ctx) {
  ctx.restoreMainDock?.();
  const pages = hubPages();
  if (!pages.some((x) => x.id === state.page)) state.page = "orders";
  container.innerHTML = `
    <div class="orders-hub">
      <nav class="orders-nav" aria-label="صفحات الطلبات">
        ${pages.map((x) => `
          <button type="button" class="orders-nav-btn ${state.page === x.id ? "is-active" : ""}" data-orders-page="${x.id}" aria-current="${state.page === x.id ? "page" : "false"}">
            <i data-lucide="${x.icon}"></i><span>${x.label}</span>
          </button>`).join("")}
      </nav>
      <div class="orders-host" id="orders-host"></div>
    </div>`;
  container.querySelectorAll("[data-orders-page]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.page = btn.getAttribute("data-orders-page");
      state.selectedId = null;
      renderHub(container, ctx);
    }));
  const host = container.querySelector("#orders-host");
  if (state.page === "sales") renderSalesPage(host, container, ctx);
  else if (state.page === "shipping") ShippingManager.render(host, ctx);
  else if (state.page === "payments") renderPaymentsPage(host, container, ctx);
  else if (state.page === "invoices") renderInvoicesPage(host, container, ctx);
  else if (state.page === "updates") CustomerUpdates.render(host, ctx);
  else renderOrdersList(host, ctx, container);
  refreshIcons(container);
}

function ordersStats(orders) {
  const active = orders.filter((o) => !["cancelled", "canceled"].includes(o.status));
  const revenue = active.reduce((sum, o) => sum + safeNumber(o.total), 0);
  const pending = orders.filter((o) => o.status === "pending_whatsapp").length;
  const inFlight = orders.filter((o) => ["confirmed", "preparing", "shipped"].includes(o.status)).length;
  const delivered = orders.filter((o) => o.status === "delivered").length;
  return { revenue, pending, inFlight, delivered, count: active.length,
    aov: active.length ? revenue / active.length : 0 };
}

async function loadSalesOrders() {
  if (state.salesOrders) return state.salesOrders;
  const snap = await getDocs(query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(200)))
    .catch(() => getDocs(query(collection(db, "orders"), limit(200))).catch((e) => warnLoadFailure(e)));
  state.salesOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  return state.salesOrders;
}

async function renderSalesPage(host, container, ctx) {
  host.innerHTML = `<div class="glass-card empty-state"><p>جارٍ حساب المبيعات…</p></div>`;
  const orders = await loadSalesOrders();
  if (state.page !== "sales") return;
  const currency = AppStore.publicSettings.currency || "ج.م";
  const st = ordersStats(orders);
  const now = Date.now() / 1000;
  const inDays = (d) => orders.filter((o) => !["cancelled","canceled"].includes(o.status) && (o.createdAt?.seconds || 0) >= now - d * 86400);
  const rev = (list) => list.reduce((s, o) => s + safeNumber(o.total), 0);
  const top = new Map();
  orders.forEach((o) => (o.items || []).forEach((it) => {
    const key = it.title || "كتاب";
    const cur = top.get(key) || { title: key, qty: 0, sum: 0, image: it.image || "" };
    cur.qty += safeNumber(it.qty, 1); cur.sum += safeNumber(it.unitPrice) * safeNumber(it.qty, 1);
    top.set(key, cur);
  }));
  const topBooks = [...top.values()].sort((a, b) => b.qty - a.qty).slice(0, 8);
  const maxStatus = Math.max(1, ...STATUS_OPTIONS.map((x) => orders.filter((o) => o.status === x.key).length));
  host.innerHTML = `
    <div class="orders-stats">
      <div class="orders-stat"><small>إيراد آخر ٢٠٠ طلب</small><strong>${formatCurrency(st.revenue, currency)}</strong></div>
      <div class="orders-stat"><small>اليوم</small><strong>${formatCurrency(rev(inDays(1)), currency)}</strong></div>
      <div class="orders-stat"><small>آخر ٧ أيام</small><strong>${formatCurrency(rev(inDays(7)), currency)}</strong></div>
      <div class="orders-stat"><small>متوسط الطلب</small><strong>${formatCurrency(st.aov, currency)}</strong></div>
      <div class="orders-stat is-alert"><small>بانتظار التأكيد</small><strong>${st.pending}</strong></div>
      <div class="orders-stat"><small>قيد التنفيذ والتوصيل</small><strong>${st.inFlight}</strong></div>
      <div class="orders-stat"><small>تم تسليمها</small><strong>${st.delivered}</strong></div>
      <div class="orders-stat"><small>طلبات محسوبة</small><strong>${st.count}</strong></div>
    </div>
    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="chart-column"></i><span>الطلبات بحسب الحالة</span></h4>
      <div class="orders-funnel">
        ${STATUS_OPTIONS.map((x) => { const n = orders.filter((o) => o.status === x.key).length; return `
          <div class="orders-funnel-row"><span>${x.label}</span>
          <div class="orders-funnel-bar"><i style="width:${Math.round(n / maxStatus * 100)}%"></i></div>
          <strong>${n}</strong></div>`; }).join("")}
      </div>
    </section>
    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="trophy"></i><span>الأكثر مبيعًا</span></h4>
      ${topBooks.length ? `<div class="orders-top-list">${topBooks.map((b) => `
        <div class="orders-top-row">
          ${safeUrl(b.image) ? `<img class="slim-thumb" src="${escapeHtml(safeUrl(b.image))}" alt="" width="48" height="64" loading="lazy" />` : `<div class="slim-thumb square"><i data-lucide="book"></i></div>`}
          <div class="grow"><strong>${escapeHtml(b.title)}</strong><small>${b.qty} نسخة</small></div>
          <strong>${formatCurrency(b.sum, currency)}</strong>
        </div>`).join("")}</div>` : `<p class="text-muted">لا مبيعات بعد.</p>`}
    </section>
    <button type="button" class="btn btn-primary orders-next-btn" id="btn-export-sales">
      <i data-lucide="download"></i><span>تصدير الطلبات ملفًا (CSV)</span>
    </button>`;
  host.querySelector("#btn-export-sales")?.addEventListener("click", () => {
    const rows = [["رقم الفاتورة","العميل","الهاتف","البريد","الحالة","الإجمالي","التاريخ"],
      ...orders.map((o) => [cleanInvoiceCode(o), o.customer?.name || "", o.customer?.phone || "",
        o.userEmail || "", getStatusMeta(o.status).label, safeNumber(o.total),
        o.createdAt?.seconds ? new Date(o.createdAt.seconds * 1000).toISOString() : ""])];
    const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "safaqat-orders.csv"; a.click();
    URL.revokeObjectURL(a.href);
    showToast("صُدّرت الطلبات ملفًا.", "success");
  });
  refreshIcons(host);
}

function renderPaymentsPage(host, container, ctx) {
  host.innerHTML = paymentsTabHtml();
  bindPaymentsTab(host, ctx, () => renderHub(container, ctx));
  refreshIcons(host);
}

function renderInvoicesPage(host, container, ctx) {
  const currency = AppStore.publicSettings.currency || "ج.م";
  host.innerHTML = `
    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="file-text"></i><span>فواتير الطلبات المحمّلة</span></h4>
      <p class="text-muted">كل فاتورة برقمها الموحد وختم الدار وحمايتها ضد التزوير، تُصدَّر PDF من هنا أو من صفحة طلبها.</p>
      <div class="orders-top-list">
        ${state.orders.map((o) => `
          <div class="orders-top-row">
            <div class="grow"><strong class="ltr-text" style="text-align:right;">${escapeHtml(cleanInvoiceCode(o))}</strong>
            <small>${escapeHtml(o.customer?.name || "عميل")} • ${formatDateArabic(o.createdAt)}</small></div>
            <strong>${formatCurrency(o.total || 0, orderCurrencySymbol(o, currency))}</strong>
            <button type="button" class="btn btn-primary btn-sm" data-invoice-pdf="${escapeHtml(o.id)}">
              <i data-lucide="printer"></i><span>PDF</span></button>
          </div>`).join("") || `<p class="text-muted">لا فواتير بعد.</p>`}
      </div>
    </section>`;
  host.querySelectorAll("[data-invoice-pdf]").forEach((btn) => btn.addEventListener("click", () => {
    const o = state.orders.find((x) => x.id === btn.getAttribute("data-invoice-pdf"));
    if (o) printInvoiceDocument(buildInstitutionalInvoicePdf(o), { id: o.id, kind: "order", filename: cleanInvoiceCode(o) });
  }));
  wireSignatureCard(host);
  refreshIcons(host);
}

async function loadOrders(force = false) {
  if (!force && state.orders.length > 0) return;
  const snap = await getDocs(
    query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(PAGE_SIZE))
  ).catch(() => getDocs(query(collection(db, "orders"), limit(PAGE_SIZE))));

  state.orders = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  state.lastDoc = snap.docs[snap.docs.length - 1] || null;
  state.hasMore = snap.docs.length === PAGE_SIZE;
  AppStore.cache.orders = state.orders;
}

async function loadMoreOrders(container, ctx, hubContainer = container) {
  if (!state.lastDoc) return;
  const snap = await getDocs(
    query(collection(db, "orders"), orderBy("createdAt", "desc"), startAfter(state.lastDoc), limit(PAGE_SIZE))
  ).catch((e) => warnLoadFailure(e));

  state.orders = [...state.orders, ...snap.docs.map((d) => ({ id: d.id, ...d.data() }))];
  state.lastDoc = snap.docs[snap.docs.length - 1] || null;
  state.hasMore = snap.docs.length === PAGE_SIZE;
  AppStore.cache.orders = state.orders;
  renderHub(hubContainer, ctx);
}

function renderOrdersList(container, ctx, hubContainer = container) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.(`
    <button type="button" class="btn btn-ghost btn-sm" id="btn-refresh-orders-top">
      <i data-lucide="refresh-cw"></i>
      <span>تحديث</span>
    </button>
  `);

  const currency = AppStore.publicSettings.currency || "ج.م";
  const q = state.search.trim().toLowerCase();

  const filtered = state.orders.filter((o) => {
    if (state.statusFilter !== "all" && o.status !== state.statusFilter) return false;
    if (!q) return true;
    return `${invoiceCodesOf(o, o.id).join(" ")} ${o.customer?.name || ""} ${o.customer?.phone || ""} ${o.userEmail || ""}`
      .toLowerCase()
      .includes(q);
  });

  const stats = ordersStats(state.orders);
  container.innerHTML = `
    <div class="orders-stats">
      <div class="orders-stat is-alert"><small>بانتظار التأكيد</small><strong>${stats.pending}</strong></div>
      <div class="orders-stat"><small>قيد التنفيذ</small><strong>${stats.inFlight}</strong></div>
      <div class="orders-stat"><small>تم تسليمها</small><strong>${stats.delivered}</strong></div>
      <div class="orders-stat"><small>إيراد المحمّل</small><strong>${formatCurrency(stats.revenue, currency)}</strong></div>
    </div>
    <div class="glass-card section-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
      ${state.search ? `<div class="filter-pills-row"><button type="button" class="filter-pill active" id="btn-clear-unified-filter" title="مسح التصفية"><span>من البحث الموحد: ${escapeHtml(state.search)}</span><i data-lucide="x"></i></button></div>` : ""}
      <div class="filter-pills-row">
        <button type="button" class="filter-pill ${state.statusFilter === "all" ? "active" : ""}" data-st-pill="all">
          الكل (${state.orders.length})
        </button>
        ${STATUS_OPTIONS.map((s) => `
          <button type="button" class="filter-pill ${state.statusFilter === s.key ? "active" : ""}" data-st-pill="${s.key}">
            ${s.label}
          </button>
        `).join("")}
      </div>
    </div>

    ${filtered.length === 0 ? `
      <div class="glass-card empty-state">
        <i data-lucide="receipt"></i>
        <p>لا توجد طلبات مطابقة للتصفية الحالية.</p>
      </div>
    ` : `
      <div class="entity-cards-list">
        ${filtered.map((o) => {
          const st = getStatusMeta(o.status);
          const firstImg = o.items?.[0]?.image || "";
          const itemsCount = (o.items || []).reduce((s, i) => s + safeNumber(i.qty, 1), 0);
          return `
            <article class="glass-card slim-card" data-open-order="${escapeHtml(o.id)}">
              ${safeUrl(firstImg) ? `<img class="slim-thumb" src="${escapeHtml(safeUrl(firstImg))}" alt="" width="48" height="64" loading="lazy" decoding="async" />`
                : `<div class="slim-thumb square"><i data-lucide="receipt"></i></div>`
              }
              <div class="slim-body">
                <div class="slim-title ltr-text" style="text-align:right;">${escapeHtml(cleanInvoiceCode(o))} <button type="button" class="copy-chip" data-copy-value="${escapeHtml(cleanInvoiceCode(o))}" title="نسخ رقم الفاتورة"><i data-lucide="copy"></i><span>نسخ</span></button></div>
                <div class="slim-sub">${escapeHtml(o.customer?.name || "عميل")} • ${itemsCount} منتج • ${formatDateArabic(o.createdAt)}</div>
                <div class="slim-meta">
                  <span class="badge ${st.cls}">${st.label}</span>
                  <span class="badge badge-neutral">${formatCurrency(o.total || 0, orderCurrencySymbol(o, currency))}</span>
                  ${o.couponCode ? `<span class="badge badge-brand">${escapeHtml(o.couponCode)}</span>` : ""}
                </div>
              </div>
              <i data-lucide="chevron-left" class="slim-chevron"></i>
            </article>
          `;
        }).join("")}
      </div>
    `}

    ${state.hasMore ? `
      <div style="text-align:center;">
        <button type="button" id="btn-load-more-orders" class="btn btn-ghost">تحميل المزيد من الفواتير</button>
      </div>
    ` : ""}
  `;

  document.getElementById("btn-refresh-orders-top")?.addEventListener("click", async () => {
    await loadOrders(true);
    renderHub(hubContainer, ctx);
    showToast("تم تحديث قائمة الطلبات.", "info");
  });

  container.querySelector("#btn-clear-unified-filter")?.addEventListener("click", () => {
    state.search = "";
    renderOrdersList(container, ctx, hubContainer);
  });
  const searchEl = container.querySelector("#orders-smart-search");
  searchEl?.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderOrdersList(container, ctx, hubContainer);
    const next = container.querySelector("#orders-smart-search");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll("[data-st-pill]").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.statusFilter = pill.getAttribute("data-st-pill");
      renderOrdersList(container, ctx, hubContainer);
    });
  });

  container.querySelectorAll("[data-open-order]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-order");
      const found = state.orders.find((o) => o.id === state.selectedId);
      if (found) renderOrderDetailPage(hubContainer, found, ctx);
    });
  });

  container.querySelector("#btn-load-more-orders")?.addEventListener("click", () => loadMoreOrders(container, ctx, hubContainer));
  refreshIcons(container);
}

async function sigApi(method, body) {
  const token = await getFreshIdToken();
  const r = await fetch("https://api.safaqatkitabiya.com/admin/invoice-signature", {
    method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.message || "تعذر حفظ التوقيع");
  return d;
}
function wireSignatureCard(container) {
  const file = container.querySelector("#sig-file");
  if (!file) return;
  const status = container.querySelector("#sig-status");
  sigApi("GET").then((d) => {
    if (status) status.textContent = d.hasSignature
      ? `التوقيع مضبوط (آخر تحديث ${d.updatedAt || ""}) ويظهر في الفاتورة مع الختم الرقمي.`
      : "الختم الرقمي من الشعار يُطبع تلقائيًا؛ ارفع صورة توقيع/ختم لتظهر أيضًا وتُحدَّث أي وقت.";
  }).catch(() => {});
  file.addEventListener("change", async () => {
    const f = file.files?.[0]; if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      const scale = Math.min(1, 800 / bmp.width);
      const cv = document.createElement("canvas");
      cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
      const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(bmp, 0, 0, cv.width, cv.height);
      await sigApi("POST", { jpegB64: cv.toDataURL("image/jpeg", 0.9) });
      showToast("حُفظ توقيع الدار وسيظهر في الفواتير", "success");
      wireSignatureCard(container);
    } catch (e) { showToast(e.message || "تعذر رفع التوقيع", "error"); }
  });
  container.querySelector("#sig-delete")?.addEventListener("click", async () => {
    try { await sigApi("DELETE"); showToast("حُذف التوقيع، وبقي الختم الرقمي", "success"); wireSignatureCard(container); }
    catch (e) { showToast(e.message || "تعذر الحذف", "error"); }
  });
}

function renderOrderDetailPage(container, order, ctx) {
  const currency = orderCurrencySymbol(order, AppStore.publicSettings.currency || "ج.م");
  const invCode = cleanInvoiceCode(order);
  const st = getStatusMeta(order.status);
  const waDigits = normalizeWhatsAppNumber(order.customer?.phone || "");
  const mapsLat = safeNumber(order.location?.lat, NaN);
  const mapsLng = safeNumber(order.location?.lng, NaN);
  const mapsUrl = safeUrl(order.location?.mapsUrl) ||
    (Number.isFinite(mapsLat) && Number.isFinite(mapsLng)
      ? `https://maps.google.com/?q=${mapsLat},${mapsLng}`
      : "");

  const waMsg = encodeURIComponent(
    `مرحباً ${order.customer?.name || ""}، معك فريق ${AppStore.labels.siteName}.\n` +
    `بخصوص الفاتورة رقم ${invCode} بقيمة ${formatCurrency(order.total || 0, currency)}، الحالة الحالية: ${st.label}.`
  );

  ctx.setHeadingActions?.("");
  const dockActions = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderHub(container, ctx); } },
    { id: "save", label: "حفظ الحالة", icon: "check-circle", variant: "primary", onClick: () => document.getElementById("btn-save-order-status")?.click() },
    { id: "pdf", label: "تصدير PDF", icon: "printer", onClick: () => printInvoiceDocument(buildInstitutionalInvoicePdf(order), { id: order.id, kind: "order", filename: invCode }) }
  ];
  if (waDigits) {
    dockActions.push({
      id: "wa",
      label: "واتساب",
      icon: "message-circle",
      onClick: () => window.open(`https://wa.me/${waDigits}?text=${waMsg}`, "_blank", "noopener")
    });
  }
  ctx.setContextualDock?.(dockActions);

  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <div>
          <h3 class="ltr-text" style="text-align:right;font-size:1.3rem;">${escapeHtml(invCode)}</h3>
          <small class="text-muted">تاريخ الإصدار: ${formatDateArabic(order.createdAt)}</small>
        </div>
        <span class="badge ${st.cls}">${st.label}</span>
      </div>

      <div class="orders-timeline" aria-label="مراحل الطلب">
        ${STATUS_OPTIONS.filter((x) => x.key !== "cancelled").map((x, i, arr) => {
          const cur = arr.findIndex((y) => y.key === order.status);
          return `<div class="orders-step ${cur >= i ? "is-done" : ""}">${x.label}</div>`;
        }).join("")}
      </div>
      ${(() => { const flow = STATUS_OPTIONS.filter((x) => x.key !== "cancelled");
        const idx = flow.findIndex((x) => x.key === order.status);
        const next = idx >= 0 ? flow[idx + 1] : null;
        return next && can("orders.edit_status") ? `
        <button type="button" class="btn btn-primary orders-next-btn" id="btn-next-status" data-next="${next.key}">
          <i data-lucide="arrow-left"></i><span>الخطوة التالية: ${next.label}</span>
        </button>` : ""; })()}
      <div class="two-col-grid">
        <div class="info-tile" style="display:flex;flex-direction:column;gap:6px;">
          <small>بيانات العميل والتوصيل</small>
          <div>الاسم: <strong>${escapeHtml(order.customer?.name || "—")}</strong></div>
          <div>الجوال: <strong class="ltr-text">${escapeHtml(order.customer?.phone || "—")}</strong></div>
          <div>البريد: <span class="ltr-text">${escapeHtml(order.userEmail || "—")}</span></div>
          <div>العنوان: ${escapeHtml(order.location?.address || order.customer?.address || "—")}</div>
          ${safeUrl(mapsUrl) ? `
            <a href="${escapeHtml(safeUrl(mapsUrl))}" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="margin-top:6px;width:fit-content;">
              <i data-lucide="map-pin"></i>
              <span>فتح الموقع على خرائط جوجل</span>
            </a>
          ` : ""}
        </div>

        <div class="info-tile" style="display:flex;flex-direction:column;gap:10px;">
          <small>تحديث حالة الطلب (ينعكس لحظياً للعميل)</small>
          <input type="hidden" id="ord-status-sel" value="${escapeHtml(order.status || "pending_whatsapp")}" />
          <div class="filter-pills-row" role="radiogroup" aria-label="حالة الطلب">
            ${STATUS_OPTIONS.map((opt) => `
              <button type="button" class="filter-pill ${order.status === opt.key ? "active" : ""}" data-status-pill="${opt.key}" role="radio" aria-checked="${order.status === opt.key}">${opt.label}</button>
            `).join("")}
          </div>
          <input type="text" id="ord-note-inp" class="form-control" value="${escapeHtml(order.adminNote || "")}" placeholder="ملاحظة للعميل أو رقم التتبع..." />
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-save-order-status" class="btn btn-primary btn-sm">
              <i data-lucide="save"></i>
              <span>اعتماد الحالة</span>
            </button>
            ${(isAdminOrDev() && can("orders.cancel")) ? `
              <button type="button" id="btn-del-order" class="btn btn-danger btn-sm">
                <i data-lucide="trash-2"></i>
                <span>حذف</span>
              </button>
            ` : ""}
          </div>
        </div>
      </div>
    </section>

    ${(can("orders.view") || isAdminOrDev()) ? `
    <section class="glass-card section-card" aria-label="عناوين العميل المحفوظة">
      <h4 class="section-title" style="margin-bottom:8px;"><i data-lucide="map-pin"></i><span>عناوين العميل المحفوظة في حسابه</span></h4>
      <p class="text-muted" style="font-size:0.88rem;line-height:1.75;margin-bottom:10px;">
        عناوين شحن حفظها العميل في حسابه (المتجر/SAAD)؛ تُعرض عند الحاجة فقط لمعالجة هذا الطلب،
        قراءة فقط دون تعديل، ويُسجَّل الاطّلاع في سجل التدقيق.
      </p>
      ${order.userId ? `
      <button type="button" id="btn-load-customer-addresses" class="btn btn-ghost btn-sm">
        <i data-lucide="eye"></i><span>عرض عناوين العميل المحفوظة</span>
      </button>
      <div id="customer-addresses-host" style="margin-top:12px;"></div>` : `
      <p class="text-muted" style="font-size:0.88rem;">هذا الطلب بلا حساب مرتبط، فلا عناوين محفوظة له.</p>`}
    </section>` : ""}

    <section class="glass-card section-card">
      <h4 class="section-title" style="margin-bottom:12px;"><i data-lucide="shopping-bag"></i><span>محتويات الفاتورة</span></h4>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${(order.items || []).map((it) => `
          <div class="slim-card glass-card" style="cursor:default;">
            ${safeUrl(it.image) ? `<img class="slim-thumb" src="${escapeHtml(safeUrl(it.image))}" alt="" width="48" height="64" loading="lazy" decoding="async" />` : `<div class="slim-thumb"><i data-lucide="book"></i></div>`}
            <div class="slim-body">
              <div class="slim-title">${escapeHtml(it.title)}</div>
              <div class="slim-sub">الكمية: ${safeNumber(it.qty, 1)} × ${formatCurrency(it.unitPrice || 0, currency)}</div>
            </div>
            <strong class="text-brand">${formatCurrency(safeNumber(it.unitPrice) * safeNumber(it.qty, 1), currency)}</strong>
          </div>
        `).join("")}
      </div>

      <div class="switch-row" style="margin-top:14px;">
        <div>
          <span>المجموع الفرعي: <strong>${formatCurrency(order.subtotal || order.total || 0, currency)}</strong></span>
          ${safeNumber(order.shipping) > 0 ? ` | <span>الشحن: <strong>${formatCurrency(order.shipping, currency)}</strong></span>` : ""}
          ${order.discount > 0 ? ` | <span class="text-success">الخصم (${escapeHtml(order.couponCode || "تلقائي")}): -${formatCurrency(order.discount, currency)}</span>` : ""}
        </div>
        <strong class="text-brand" style="font-size:1.15rem;">الإجمالي: ${formatCurrency(order.total || 0, currency)}</strong>
      </div>
    </section>
  `;

  container.querySelectorAll("[data-status-pill]").forEach((pill) => pill.addEventListener("click", () => {
    container.querySelector("#ord-status-sel").value = pill.getAttribute("data-status-pill");
    container.querySelectorAll("[data-status-pill]").forEach((x) => {
      const on = x === pill; x.classList.toggle("active", on); x.setAttribute("aria-checked", String(on));
    });
    const saveBtn = container.querySelector("#btn-save-order-status");
    if (saveBtn) { saveBtn.dataset.armed = ""; saveBtn.querySelector("span").textContent = "اعتماد الحالة"; }
  }));
  container.querySelector("#btn-next-status")?.addEventListener("click", (e) => {
    const pill = container.querySelector(`[data-status-pill="${e.currentTarget.getAttribute("data-next")}"]`);
    pill?.click();
    container.querySelector("#btn-save-order-status")?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  container.querySelector("#btn-save-order-status")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (!can("orders.edit_status")) return showToast("لا صلاحية تغيير حالة الطلبات.", "warning");
    const newStatus = container.querySelector("#ord-status-sel").value;
    if (["cancelled", "canceled"].includes(newStatus) && !can("orders.cancel")) {
      return showToast("إلغاء الطلب يحتاج صلاحيتي orders.edit_status وorders.cancel معاً.", "warning");
    }
    if (newStatus === "refunded" && !can("orders.refund")) {
      return showToast("الاسترداد يحتاج صلاحية orders.refund.", "warning");
    }
    const adminNote = container.querySelector("#ord-note-inp").value.trim();
    if (btn.dataset.armed !== newStatus) {
      btn.dataset.armed = newStatus;
      btn.querySelector("span").textContent = `اضغط ثانية لتأكيد: ${getStatusMeta(newStatus).label}`;
      return;
    }

    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      await updateDoc(doc(db, "orders", order.id), {
        status: newStatus,
        adminNote,
        updatedAt: serverTimestamp()
      });
      await logAudit("update_order", "order", order.id, `تحديث ${invCode} إلى ${newStatus}`);
      // تحديث العميل تلقائياً بريداً وواتساب بحسب مصفوفة المركز (صامت عند غياب مزود: طابور)
      import("./customer-updates.js").then((m) => m.notifyOrderEvent?.("order", order.id, newStatus)).catch(() => {});
      showToast("تم تحديث حالة الطلب بنجاح.", "success");
      await loadOrders(true);
      const fresh = state.orders.find((o) => o.id === order.id);
      if (fresh) renderOrderDetailPage(container, fresh, ctx);
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      showToast(err?.message || "تعذر تحديث حالة الطلب.", "danger");
    }
  });

  container.querySelector("#btn-del-order")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (!(isAdminOrDev() && can("orders.cancel"))) {
      return showToast("حذف الفاتورة يتطلب صلاحية الإدارة مع orders.cancel.", "warning");
    }
    if (btn.dataset.armed !== "yes") {
      btn.dataset.armed = "yes";
      btn.querySelector("span").textContent = "اضغط ثانية لحذفها نهائيًا";
      return;
    }
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      await deleteDoc(doc(db, "orders", order.id));
      await logAudit("delete_order", "order", order.id, `حذف الفاتورة ${invCode}`);
      state.selectedId = null;
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      showToast(err?.message || "تعذر حذف الفاتورة.", "danger");
      return;
    }
    showToast("تم حذف الفاتورة.", "success");
    await loadOrders(true);
    renderHub(container, ctx);
  });

  const addrBtn = container.querySelector("#btn-load-customer-addresses");
  addrBtn?.addEventListener("click", () => {
    if (!(can("orders.view") || isAdminOrDev())) {
      return showToast("عرض عناوين العميل يحتاج صلاحية orders.view.", "warning");
    }
    runButtonAction(addrBtn, async () => {
      const host = container.querySelector("#customer-addresses-host");
      try {
        const snap = await getDocs(collection(db, "users", order.userId, "addresses"));
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.isDefault === true) - (a.isDefault === true));
        await logAudit("view_customer_addresses", "order", order.id,
          `اطّلاع على عناوين عميل الفاتورة ${invCode} المحفوظة (${list.length})`);
        if (host) {
          host.innerHTML = list.length === 0
            ? `<p class="text-muted" style="font-size:0.9rem;">لا عناوين محفوظة في حساب هذا العميل بعد.</p>`
            : `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;">
                ${list.map((a) => {
                  const maps = safeUrl(a.mapsUrl);
                  const line = [a.country, a.region, a.city, a.detail].filter(Boolean).join(" — ");
                  return `
                  <article class="info-tile" style="display:flex;flex-direction:column;gap:5px;">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      <strong>${escapeHtml(a.label || a.recipientName || "عنوان محفوظ")}</strong>
                      ${a.isDefault === true ? `<span class="badge badge-brand">الافتراضي</span>` : ""}
                    </div>
                    <div style="font-size:0.9rem;line-height:1.8;">
                      <div>${escapeHtml(a.recipientName || "—")} • <span class="ltr-text">${escapeHtml(a.phone || "—")}</span></div>
                      <div>${escapeHtml(line || "—")}</div>
                      ${a.notes ? `<div class="text-muted">${escapeHtml(a.notes)}</div>` : ""}
                      ${maps ? `<a href="${escapeHtml(maps)}" target="_blank" rel="noopener" style="font-weight:700;">فتح الموقع على الخريطة</a>` : ""}
                    </div>
                  </article>`;
                }).join("")}
              </div>`;
          refreshIcons(host);
        }
        showToast(list.length ? `عُرضت عناوين العميل المحفوظة (${list.length}).` : "لا عناوين محفوظة لهذا العميل.", "success");
        return true;
      } catch (err) {
        if (host) host.innerHTML = `<p class="text-muted" style="font-size:0.9rem;">تعذر تحميل عناوين العميل: ${escapeHtml(err?.message || "")}</p>`;
        showToast(err?.message || "تعذر تحميل عناوين العميل المحفوظة.", "danger");
        return false;
      }
    }, { loadingText: "جارٍ التحميل...", doneText: "تم العرض", burst: false });
  });

  refreshIcons(container);
}

/**
 * قالب الفاتورة الرسمية — تصميم Gemini 2026-12-20: بانر زجاجي شفاف
 * بإطار أحمر أنيق يُظهر الشعار الأحمر، بطاقات وجدول وملخص مؤطرة،
 * أيقونات نصية SVG مضمّنة، A4 طباعة وجوال. لا بيانات مخترعة:
 * السجل/الضريبة/QR لا تظهر إلا إن وُجدت فعلياً في الطلب.
 */
const INV_ICON = (paths) =>
  `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C8102E" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;">${paths}</svg>`;
const INV_ICONS = {
  user: INV_ICON('<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
  phone: INV_ICON('<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>'),
  mail: INV_ICON('<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>'),
  pin: INV_ICON('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'),
  hash: INV_ICON('<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>'),
  calendar: INV_ICON('<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>'),
  truck: INV_ICON('<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18h-5"/><path d="M15 8h4l3 5v4a1 1 0 0 1-1 1h-2"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'),
  card: INV_ICON('<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>'),
  shield: INV_ICON('<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>'),
  globe: INV_ICON('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>'),
  stamp: INV_ICON('<path d="M5 22h14"/><path d="M19 22v-4a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v4"/><path d="M12 15V9"/><path d="M9 9h6a2 2 0 0 0 0-4h-1a2 2 0 0 1-2-2 2 2 0 0 0-2 2H9a2 2 0 0 0 0 4Z"/>')
};

export function buildInstitutionalInvoicePdf(order) {
  const currency = orderCurrencySymbol(order, AppStore.publicSettings.currency || "ج.م");
  const siteName = AppStore.labels.siteName || "دار صفقات كتابية للنشر والتوزيع";
  const logoUrl = AppStore.branding.logoUrl || "";
  const invCode = invoiceNumberOf(order, order.id);
  const st = getStatusMeta(order.status);
  const mapsLat = safeNumber(order.location?.lat, NaN);
  const mapsLng = safeNumber(order.location?.lng, NaN);
  const mapsUrl = safeUrl(order.location?.mapsUrl) ||
    (Number.isFinite(mapsLat) && Number.isFinite(mapsLng)
      ? `https://maps.google.com/?q=${mapsLat},${mapsLng}`
      : "");
  const payMethod = order.paymentMethodName || (String(order.paymentMode || "").includes("paypal") ? "PayPal" : order.paymentMode ? "الدفع عند الاستلام" : "");
  const payStatus = order.paymentStatus === "paid" || order.status === "paid" ? "مدفوع" : "";
  const payRef = order.paypalCaptureId || order.paymentId || order.paypalOrderId || "";
  const shippingText = order.shippingStatus === "price_to_confirm" || order.shippingPriced === false
    ? "يُؤكَّد قبل الشحن"
    : formatCurrency(safeNumber(order.shipping), currency);
  const row = (icon, label, value, ltr = false) => value ? `
    <div style="display:flex;gap:7px;align-items:flex-start;margin-bottom:6px;">
      <span style="flex-shrink:0;margin-top:2px;">${INV_ICONS[icon] || ""}</span>
      <span style="color:#4B5563;">${label}: </span>
      <strong ${ltr ? 'dir="ltr"' : ""}>${escapeHtml(value)}</strong>
    </div>` : "";

  return `
    <div dir="rtl" class="sfq-invoice" style="position:relative;max-width:794px;margin:0 auto;background:#FFFFFF;border:1.5px solid rgba(200,16,46,0.45);border-radius:14px;overflow:hidden;font-family:'IBM Plex Sans Arabic',sans-serif;color:#18181B;letter-spacing:0;font-variant-numeric:tabular-nums;">
      ${invoiceWatermark()}
      <div class="sfq-invoice-banner" style="margin:14px 14px 0;background:linear-gradient(135deg,rgba(255,255,255,0.72),rgba(254,242,244,0.88));backdrop-filter:blur(18px) saturate(165%);-webkit-backdrop-filter:blur(18px) saturate(165%);border:1.5px solid rgba(200,16,46,0.55);border-radius:14px;box-shadow:0 10px 30px rgba(200,16,46,0.10),inset 0 1px 0 rgba(255,255,255,0.9);padding:18px 22px;min-height:104px;box-sizing:border-box;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:14px;min-width:0;">
          ${safeUrl(logoUrl) ? `<img src="${escapeHtml(safeUrl(logoUrl))}" alt="${escapeHtml(siteName)}" style="height:46px;width:auto;max-width:152px;object-fit:contain;display:block;" />` : ""}
          <div>
            <h1 style="font-size:20px;font-weight:800;margin:0;color:#990D24;line-height:1.35;">${escapeHtml(siteName)}</h1>
            <div style="font-size:12.5px;color:#4B5563;margin-top:3px;">فاتورة مبيعات رسمية معتمدة</div>
          </div>
        </div>
        <div style="text-align:left;background:rgba(255,255,255,0.88);border:1px solid rgba(200,16,46,0.45);border-radius:12px;padding:10px 14px;min-width:185px;">
          <div style="font-size:11px;color:#6B7280;">${INV_ICONS.hash} رقم الفاتورة</div>
          <div style="font-size:15px;font-weight:800;color:#990D24;margin:2px 0;" dir="ltr">${escapeHtml(invCode)}</div>
          <div style="font-size:11.5px;color:#4B5563;">${INV_ICONS.calendar} ${formatDateArabic(order.createdAt)}</div>
          <div style="display:inline-block;margin-top:6px;padding:3px 10px;border-radius:999px;background:#FEF2F4;border:1px solid rgba(200,16,46,0.35);color:#990D24;font-size:11.5px;font-weight:700;">${escapeHtml(st.label)}</div>
        </div>
      </div>

      <div class="sfq-invoice-body" style="padding:20px 28px 28px;">
        <div class="sfq-invoice-parties" style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:20px;font-size:12.5px;line-height:1.65;">
          <div style="background:rgba(255,255,255,0.88);border:1px solid rgba(200,16,46,0.32);border-radius:12px;padding:14px 16px;">
            <div style="font-size:13.5px;font-weight:800;color:#C8102E;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid rgba(200,16,46,0.25);">بيانات العميل</div>
            ${row("user", "الاسم", order.customer?.name || "—")}
            ${row("phone", "الجوال", order.customer?.phone, true)}
            ${row("mail", "البريد", order.userEmail, true)}
          </div>
          <div style="background:rgba(255,255,255,0.88);border:1px solid rgba(200,16,46,0.32);border-radius:12px;padding:14px 16px;">
            <div style="font-size:13.5px;font-weight:800;color:#C8102E;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid rgba(200,16,46,0.25);">التوصيل والدفع</div>
            ${row("pin", "عنوان التوصيل", order.location?.address || order.customer?.address || "—")}
            ${row("truck", "الشحن", shippingText)}
            ${row("card", "طريقة الدفع", payMethod)}
            ${row("shield", "حالة الدفع", payStatus)}
            ${row("hash", "رقم العملية", payRef, true)}
            ${safeUrl(mapsUrl) ? `<a href="${escapeHtml(safeUrl(mapsUrl))}" style="color:#C8102E;font-weight:700;text-decoration:underline;">${INV_ICONS.pin} فتح الموقع الجغرافي على الخريطة</a>` : ""}
          </div>
        </div>

        <table class="sfq-invoice-table" style="width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:20px;border:1px solid rgba(200,16,46,0.35);border-radius:12px;overflow:hidden;">
          <thead>
            <tr style="background:#FEF2F4;border-bottom:2px solid rgba(200,16,46,0.65);color:#990D24;">
              <th style="padding:11px 12px;text-align:center;font-size:11.5px;">#</th>
              <th style="padding:11px 12px;text-align:right;font-size:11.5px;">البند / الكتاب</th>
              <th style="padding:11px 12px;text-align:center;font-size:11.5px;">الكمية</th>
              <th style="padding:11px 12px;text-align:center;font-size:11.5px;">سعر الوحدة</th>
              <th style="padding:11px 12px;text-align:left;font-size:11.5px;">الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            ${(order.items || []).map((it, idx) => `
              <tr style="background:${idx % 2 === 0 ? "#FFFFFF" : "#FAF8F8"};border-bottom:1px solid rgba(200,16,46,0.14);">
                <td style="padding:10px 12px;text-align:center;color:#6B7280;">${idx + 1}</td>
                <td style="padding:10px 12px;font-weight:700;">
                  ${safeUrl(it.image) ? `<img src="${escapeHtml(safeUrl(it.image))}" alt="" width="36" height="48" style="width:36px;height:48px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-left:8px;" />` : ""}
                  ${escapeHtml(it.title)}
                </td>
                <td style="padding:10px 12px;text-align:center;">${safeNumber(it.qty, 1)}</td>
                <td style="padding:10px 12px;text-align:center;">${formatCurrency(it.unitPrice || 0, currency)}</td>
                <td style="padding:10px 12px;text-align:left;font-weight:700;">${formatCurrency(safeNumber(it.unitPrice) * safeNumber(it.qty, 1), currency)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>

        <div style="display:flex;justify-content:flex-end;margin-bottom:20px;">
          <div style="width:330px;max-width:100%;background:rgba(255,255,255,0.88);border:1px solid rgba(200,16,46,0.35);border-radius:12px;padding:14px 16px;font-size:13px;line-height:1.9;">
            <div style="display:flex;justify-content:space-between;"><span style="color:#4B5563;">المجموع الفرعي:</span><strong>${formatCurrency(order.subtotal || order.total || 0, currency)}</strong></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#4B5563;">${INV_ICONS.truck} الشحن:</span><strong>${escapeHtml(shippingText)}</strong></div>
            ${order.discount > 0 ? `<div style="display:flex;justify-content:space-between;color:#15803D;"><span>الخصم (${escapeHtml(order.couponCode || "تلقائي")}):</span><strong>-${formatCurrency(order.discount, currency)}</strong></div>` : ""}
            ${Number(order.signatureService?.amount) > 0 ? `<div style="display:flex;justify-content:space-between;"><span style="color:#4B5563;">${escapeHtml(order.signatureService.name || "خدمة توقيع الدار")}:</span><strong>${formatCurrency(order.signatureService.amount, currency)}</strong></div>` : ""}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding:10px 12px;background:#FEF2F4;border:1.5px solid rgba(200,16,46,0.85);border-radius:10px;font-size:19px;color:#C8102E;">
              <strong>الإجمالي النهائي:</strong><strong>${formatCurrency(order.total || 0, currency)}</strong>
            </div>
          </div>
        </div>

        <div style="display:flex;align-items:flex-start;gap:8px;padding:12px 14px;border-radius:12px;background:rgba(255,255,255,0.88);border:1px solid rgba(200,16,46,0.32);font-size:11.5px;color:#4B5563;line-height:1.8;margin-bottom:14px;">
          <span style="flex-shrink:0;margin-top:2px;">${INV_ICONS.shield}</span>
          <div>هذه الفاتورة صادرة إلكترونياً من منظومة ${escapeHtml(siteName)}، وتحتفظ الدار بكامل السجل المرتبط برقمها.</div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:stretch;gap:14px;flex-wrap:wrap;">
          <div style="font-size:11.5px;color:#4B5563;line-height:1.9;">
            <div>${INV_ICONS.mail} <span dir="ltr">info@safaqatkitabiya.com</span></div>
            <div>${INV_ICONS.globe} <span dir="ltr">safaqatkitabiya.com</span></div>
            <div>شكراً لثقتكم بـ${escapeHtml(siteName)}.</div>
          </div>
          ${invoiceStampBlock(invCode, order.total || 0, order.userEmail || order.customer?.email || "", invoiceIssuedIso(order.createdAt))}
        </div>
      </div>
    </div>
  `;
}
