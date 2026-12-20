import {
  db,
  collection,
  doc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  startAfter,
  serverTimestamp
} from "../core/firebase-client.js";
import { orderCurrencySymbol } from "../core/currency.js";
import { isAdminOrDev, can, logAudit } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  safeNumber,
  safeColor,
  showToast,
  confirmAction,
  runButtonAction,
  normalizeWhatsAppNumber,
  formatDateArabic,
  formatCurrency,
  printInvoiceDocument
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
  search: ""
};

function cleanInvoiceCode(order) {
  return String(order.orderNumber || `SFQ-${order.id.slice(0, 10)}`).replace(/^#/, "");
}

function getStatusMeta(key) {
  return STATUS_OPTIONS.find((s) => s.key === key) || { key, label: key || "جديد", cls: "badge-neutral" };
}

export async function render(container, ctx = {}) {
  await loadOrders(Boolean(ctx.forceReload));
  if (ctx.focusId) state.selectedId = ctx.focusId;

  if (state.selectedId) {
    const ord = state.orders.find((o) => o.id === state.selectedId);
    if (ord) {
      renderOrderDetailPage(container, ord, ctx);
      return;
    }
    state.selectedId = null;
  }

  renderOrdersList(container, ctx);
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

async function loadMoreOrders(container, ctx) {
  if (!state.lastDoc) return;
  const snap = await getDocs(
    query(collection(db, "orders"), orderBy("createdAt", "desc"), startAfter(state.lastDoc), limit(PAGE_SIZE))
  ).catch(() => ({ docs: [] }));

  state.orders = [...state.orders, ...snap.docs.map((d) => ({ id: d.id, ...d.data() }))];
  state.lastDoc = snap.docs[snap.docs.length - 1] || null;
  state.hasMore = snap.docs.length === PAGE_SIZE;
  AppStore.cache.orders = state.orders;
  renderOrdersList(container, ctx);
}

function renderOrdersList(container, ctx) {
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
    return `${cleanInvoiceCode(o)} ${o.customer?.name || ""} ${o.customer?.phone || ""} ${o.userEmail || ""}`
      .toLowerCase()
      .includes(q);
  });

  container.innerHTML = `
    <div class="glass-card section-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
      <input
        type="search"
        id="orders-smart-search"
        class="form-control"
        placeholder="بحث ذكي برقم الفاتورة SFQ، اسم العميل، أو الجوال..."
        value="${escapeHtml(state.search)}"
      />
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
                <div class="slim-title ltr-text" style="text-align:right;">${escapeHtml(cleanInvoiceCode(o))}</div>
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
    renderOrdersList(container, ctx);
    showToast("تم تحديث قائمة الطلبات.", "info");
  });

  const searchEl = container.querySelector("#orders-smart-search");
  searchEl?.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderOrdersList(container, ctx);
    const next = container.querySelector("#orders-smart-search");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll("[data-st-pill]").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.statusFilter = pill.getAttribute("data-st-pill");
      renderOrdersList(container, ctx);
    });
  });

  container.querySelectorAll("[data-open-order]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-order");
      const found = state.orders.find((o) => o.id === state.selectedId);
      if (found) renderOrderDetailPage(container, found, ctx);
    });
  });

  container.querySelector("#btn-load-more-orders")?.addEventListener("click", () => loadMoreOrders(container, ctx));
  refreshIcons(container);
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
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderOrdersList(container, ctx); } },
    { id: "save", label: "حفظ الحالة", icon: "check-circle", variant: "primary", onClick: () => document.getElementById("btn-save-order-status")?.click() },
    { id: "pdf", label: "تصدير PDF", icon: "printer", onClick: () => printInvoiceDocument(buildInstitutionalInvoicePdf(order)) }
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
          <select id="ord-status-sel" class="form-control">
            ${STATUS_OPTIONS.map((opt) => `
              <option value="${opt.key}" ${order.status === opt.key ? "selected" : ""}>${opt.label}</option>
            `).join("")}
          </select>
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

  container.querySelector("#btn-save-order-status")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (!can("orders.edit_status")) return showToast("لا صلاحية تغيير حالة الطلبات.", "warning");
    const newStatus = container.querySelector("#ord-status-sel").value;
    if (["cancelled", "canceled"].includes(newStatus) && !can("orders.cancel")) {
      return showToast("إلغاء الطلب يحتاج صلاحية orders.cancel.", "warning");
    }
    if (newStatus === "refunded" && !can("orders.refund")) {
      return showToast("الاسترداد يحتاج صلاحية orders.refund.", "warning");
    }
    const adminNote = container.querySelector("#ord-note-inp").value.trim();
    const ok = await confirmAction({
      title: "تحديث حالة الطلب",
      message: `تغيير حالة الفاتورة ${invCode} إلى «${getStatusMeta(newStatus).label}»؟`,
      danger: ["cancelled", "canceled", "refunded"].includes(newStatus)
    });
    if (!ok) return;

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
    const ok = await confirmAction({
      title: "حذف الفاتورة نهائياً",
      message: `هل أنت متأكد من حذف الفاتورة ${invCode} من السجل؟`,
      danger: true
    });
    if (!ok) return;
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
    renderOrdersList(container, ctx);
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
 * قالب الفاتورة الرسمية PDF بتصميم مؤسسي أنيق مع رابط موقع قابل للضغط
 */
export function buildInstitutionalInvoicePdf(order) {
  const currency = orderCurrencySymbol(order, AppStore.publicSettings.currency || "ج.م");
  const siteName = AppStore.labels.siteName || "دار صفقات كتابية للنشر والتوزيع";
  const logoUrl = AppStore.branding.logoUrl || "";
  const brandColor = safeColor(AppStore.branding.primaryColor);
  const invCode = cleanInvoiceCode(order);
  const st = getStatusMeta(order.status);
  const mapsLat = safeNumber(order.location?.lat, NaN);
  const mapsLng = safeNumber(order.location?.lng, NaN);
  const mapsUrl = safeUrl(order.location?.mapsUrl) ||
    (Number.isFinite(mapsLat) && Number.isFinite(mapsLng)
      ? `https://maps.google.com/?q=${mapsLat},${mapsLng}`
      : "");

  return `
    <div dir="rtl" style="max-width:790px;margin:0 auto;border:1px solid #E5DFDD;border-radius:18px;overflow:hidden;font-family:'IBM Plex Sans Arabic',sans-serif;">
      <div style="background:${brandColor};color:#fff;padding:24px 28px;display:flex;justify-content:space-between;align-items:center;">
        <div style="display:flex;align-items:center;gap:14px;">
          ${safeUrl(logoUrl) ? `<img src="${escapeHtml(safeUrl(logoUrl))}" style="height:44px;width:auto;object-fit:contain;" />` : ""}
          <div>
            <h1 style="font-size:19px;margin:0;color:#fff;">${escapeHtml(siteName)}</h1>
            <div style="font-size:12px;opacity:0.88;">فاتورة مبيعات رسمية معتمدة</div>
          </div>
        </div>
        <div style="text-align:left;">
          <div style="font-size:16px;font-weight:800;letter-spacing:0.4px;" dir="ltr">${escapeHtml(invCode)}</div>
          <div style="font-size:12px;opacity:0.9;">التاريخ: ${formatDateArabic(order.createdAt)}</div>
          <div style="font-size:12px;font-weight:700;margin-top:3px;">الحالة: ${st.label}</div>
        </div>
      </div>

      <div style="padding:24px 28px;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;background:#FAF7F5;border:1px solid #EFE7E4;border-radius:12px;padding:14px;font-size:13px;margin-bottom:20px;">
          <div>
            <strong style="color:${brandColor};">بيانات العميل</strong><br/>
            الاسم: ${escapeHtml(order.customer?.name || "—")}<br/>
            الجوال: <span dir="ltr">${escapeHtml(order.customer?.phone || "—")}</span><br/>
            البريد: <span dir="ltr">${escapeHtml(order.userEmail || "—")}</span>
          </div>
          <div>
            <strong style="color:${brandColor};">عنوان التوصيل</strong><br/>
            ${escapeHtml(order.location?.address || order.customer?.address || "—")}<br/>
            ${safeUrl(mapsUrl) ? `<a href="${escapeHtml(safeUrl(mapsUrl))}" style="color:${brandColor};font-weight:700;text-decoration:underline;">فتح الموقع الجغرافي على الخريطة</a>` : ""}
          </div>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
          <thead>
            <tr style="background:#FAF7F5;border-bottom:2px solid ${brandColor};color:#1C1616;">
              <th style="padding:10px;text-align:right;">البند / الكتاب</th>
              <th style="padding:10px;text-align:center;">الكمية</th>
              <th style="padding:10px;text-align:center;">سعر الوحدة</th>
              <th style="padding:10px;text-align:left;">الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            ${(order.items || []).map((it) => `
              <tr style="border-bottom:1px solid #EFE7E4;">
                <td style="padding:10px;">${escapeHtml(it.title)}</td>
                <td style="padding:10px;text-align:center;">${safeNumber(it.qty, 1)}</td>
                <td style="padding:10px;text-align:center;">${formatCurrency(it.unitPrice || 0, currency)}</td>
                <td style="padding:10px;text-align:left;font-weight:700;">${formatCurrency(safeNumber(it.unitPrice) * safeNumber(it.qty, 1), currency)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>

        <div style="display:flex;justify-content:space-between;align-items:flex-end;border-top:2px solid #EFE7E4;padding-top:14px;">
          <div style="font-size:12px;color:#7C7070;">
            هذه الفاتورة صادرة إلكترونياً من منظومة ${escapeHtml(siteName)}.
          </div>
          <div style="text-align:left;font-size:14px;line-height:1.9;">
            <div>المجموع الفرعي: <strong>${formatCurrency(order.subtotal || order.total || 0, currency)}</strong></div>
            ${order.discount > 0 ? `<div style="color:#15803D;">الخصم (${escapeHtml(order.couponCode || "تلقائي")}): <strong>-${formatCurrency(order.discount, currency)}</strong></div>` : ""}
            <div style="font-size:18px;color:${brandColor};margin-top:4px;">الإجمالي النهائي: <strong>${formatCurrency(order.total || 0, currency)}</strong></div>
          </div>
        </div>
      </div>
    </div>
  `;
}
