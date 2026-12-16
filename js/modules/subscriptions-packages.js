import {
  db,
  collection,
  doc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from "../core/firebase-client.js";
import { orderCurrencySymbol } from "../core/currency.js";
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { can, logAudit } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  safeNumber,
  safeColor,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  bindFormDraft,
  clearFormDraft,
  normalizeWhatsAppNumber,
  formatDateArabic,
  formatCurrency,
  printInvoiceDocument
} from "../core/ui.js";

const SUB_ORDER_STATUS = {
  pending_verification: { label: "بانتظار مراجعة الإيصال", cls: "badge-warning" },
  pending_whatsapp: { label: "بانتظار تأكيد واتساب", cls: "badge-info" },
  activated: { label: "تم التفعيل", cls: "badge-success" },
  rejected: { label: "مرفوض", cls: "badge-danger" }
};

let state = {
  tab: "orders", // orders | active | packages | banks
  selectedId: null,
  subOrders: [],
  subscriptions: [],
  packages: [],
  paymentMethods: [],
  search: ""
};

export async function render(container, ctx = {}) {
  if (ctx.initialTab) state.tab = ctx.initialTab;
  await loadData();
  if (ctx.focusId) {
    state.selectedId = ctx.focusId;
    if (state.subOrders.some((o) => o.id === ctx.focusId)) state.tab = "orders";
  }
  renderCurrent(container, ctx);
}

async function loadData() {
  const [ordSnap, subSnap, pkgSnap, bankSnap] = await Promise.all([
    getDocs(collection(db, "subscription_orders")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "subscriptions")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "packages")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "payment_methods")).catch(() => ({ docs: [] }))
  ]);

  state.subOrders = ordSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  state.subscriptions = subSnap.docs
    .map((d) => ({ email: d.id, ...d.data() }))
    .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));

  state.packages = pkgSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => safeNumber(a.durationDays) - safeNumber(b.durationDays));

  state.paymentMethods = bankSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => safeNumber(a.order, 99) - safeNumber(b.order, 99));

  AppStore.cache.subOrders = state.subOrders;
}

function renderCurrent(container, ctx) {
  if (state.selectedId) {
    if (state.tab === "orders") {
      const ord = state.subOrders.find((x) => x.id === state.selectedId);
      if (ord) return renderSubOrderDetail(container, ord, ctx);
    } else if (state.tab === "active") {
      const sub = state.subscriptions.find((x) => x.email === state.selectedId);
      if (sub) return renderSubscriptionDetail(container, sub, ctx);
    } else if (state.tab === "packages") {
      const pkg = state.packages.find((x) => x.id === state.selectedId);
      if (pkg) return renderPackageDetail(container, pkg, ctx);
    } else if (state.tab === "banks") {
      const bank = state.paymentMethods.find((x) => x.id === state.selectedId);
      if (bank) return renderBankDetail(container, bank, ctx);
    }
    state.selectedId = null;
  }

  ctx.restoreMainDock?.();
  renderListShell(container, ctx);
}

function renderListShell(container, ctx) {
  const pendingCount = state.subOrders.filter(
    (o) => o.status === "pending_verification" || o.status === "pending_whatsapp"
  ).length;

  const actionBtns = {
    orders: `<button type="button" class="btn btn-ghost btn-sm" id="btn-refresh-sub-all"><i data-lucide="refresh-cw"></i><span>تحديث</span></button>`,
    active: `<button type="button" class="btn btn-primary btn-sm" id="btn-grant-sub-top"><i data-lucide="user-check"></i><span>تفعيل يدوي</span></button>`,
    packages: `<button type="button" class="btn btn-primary btn-sm" id="btn-new-pkg-top"><i data-lucide="plus-circle"></i><span>باقة جديدة</span></button>`,
    banks: `<button type="button" class="btn btn-primary btn-sm" id="btn-new-bank-top"><i data-lucide="landmark"></i><span>طريقة تحويل</span></button>`
  };
  ctx.setHeadingActions?.(actionBtns[state.tab] || "");

  container.innerHTML = `
    <div class="filter-pills-row">
      <button type="button" class="filter-pill ${state.tab === "orders" ? "active" : ""}" data-sub-tab="orders">
        طلبات الاشتراك (${pendingCount > 0 ? `${pendingCount} جديد` : state.subOrders.length})
      </button>
      <button type="button" class="filter-pill ${state.tab === "active" ? "active" : ""}" data-sub-tab="active">
        المشتركون (${state.subscriptions.length})
      </button>
      <button type="button" class="filter-pill ${state.tab === "packages" ? "active" : ""}" data-sub-tab="packages">
        الباقات والخصومات (${state.packages.length})
      </button>
      <button type="button" class="filter-pill ${state.tab === "banks" ? "active" : ""}" data-sub-tab="banks">
        الحسابات البنكية (${state.paymentMethods.length})
      </button>
    </div>

    ${state.tab === "orders" ? renderSubOrdersList() : ""}
    ${state.tab === "active" ? renderActiveSubsList() : ""}
    ${state.tab === "packages" ? renderPackagesList() : ""}
    ${state.tab === "banks" ? renderBanksList() : ""}
  `;

  container.querySelectorAll("[data-sub-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.getAttribute("data-sub-tab");
      state.selectedId = null;
      renderCurrent(container, ctx);
    });
  });

  document.getElementById("btn-refresh-sub-all")?.addEventListener("click", async () => {
    await loadData();
    renderCurrent(container, ctx);
    showToast("تم تحديث بيانات الاشتراكات.", "info");
  });
  document.getElementById("btn-grant-sub-top")?.addEventListener("click", () => openSubGrantModal(null, container, ctx));
  document.getElementById("btn-new-pkg-top")?.addEventListener("click", () => openPackageModal(null, container, ctx));
  document.getElementById("btn-new-bank-top")?.addEventListener("click", () => openBankModal(null, container, ctx));

  const searchInput = container.querySelector("#sub-smart-search");
  searchInput?.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderListShell(container, ctx);
    const next = container.querySelector("#sub-smart-search");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll("[data-open-item]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-item");
      renderCurrent(container, ctx);
    });
  });

  refreshIcons(container);
}

/* ============================================================================
 * 1. طلبات الاشتراك الواردة من الموقع (بالإيصال والتحويل البنكي والواتساب)
 * ========================================================================== */

function renderSubOrdersList() {
  const currency = AppStore.publicSettings.currency || "ر.س";
  const q = state.search.trim().toLowerCase();
  const list = state.subOrders.filter((o) =>
    !q || `${o.ticketCode || ""} ${o.targetEmail || ""} ${o.customerName || ""} ${o.packageName || ""}`.toLowerCase().includes(q)
  );

  return `
    <div class="glass-card section-card" style="padding:12px 14px;">
      <input type="search" id="sub-smart-search" class="form-control" placeholder="بحث برقم التذكرة SFQ-SUB، البريد المستفيد، أو اسم العميل..." value="${escapeHtml(state.search)}" />
    </div>

    ${list.length === 0 ? `
      <div class="glass-card empty-state">
        <i data-lucide="inbox"></i>
        <p>لا توجد طلبات اشتراك واردة من الموقع حالياً.</p>
      </div>
    ` : `
      <div class="entity-cards-list">
        ${list.map((o) => {
          const st = SUB_ORDER_STATUS[o.status] || { label: o.status || "جديد", cls: "badge-neutral" };
          return `
            <article class="glass-card slim-card" data-open-item="${escapeHtml(o.id)}">
              ${safeUrl(o.receiptUrl) ? `<img class="slim-thumb square" src="${escapeHtml(safeUrl(o.receiptUrl))}" alt="إيصال" />`
                : `<div class="slim-thumb square"><i data-lucide="crown"></i></div>`
              }
              <div class="slim-body">
                <div class="slim-title ltr-text" style="text-align:right;">${escapeHtml(String(o.ticketCode || o.id.slice(0, 12)).replace(/^#/, ""))}</div>
                <div class="slim-sub">${escapeHtml(o.customerName || "عميل")} ← <span class="ltr-text">${escapeHtml(o.targetEmail || "")}</span></div>
                <div class="slim-meta">
                  <span class="badge ${st.cls}">${st.label}</span>
                  <span class="badge badge-neutral">${escapeHtml(o.packageName || "باقة")}</span>
                  <span class="badge badge-brand">${formatCurrency(o.total || 0, orderCurrencySymbol(o, currency))}</span>
                </div>
              </div>
              <i data-lucide="chevron-left" class="slim-chevron"></i>
            </article>
          `;
        }).join("")}
      </div>
    `}
  `;
}

function renderSubOrderDetail(container, ord, ctx) {
  const currency = orderCurrencySymbol(ord, AppStore.publicSettings.currency || "ج.م");
  const st = SUB_ORDER_STATUS[ord.status] || { label: ord.status || "جديد", cls: "badge-neutral" };
  const ticket = String(ord.ticketCode || ord.id.slice(0, 12)).replace(/^#/, "");
  const waDigits = normalizeWhatsAppNumber(ord.customerPhone || "");

  ctx.setHeadingActions?.("");
  const dock = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } },
    {
      id: "activate",
      label: "اعتماد وتفعيل",
      icon: "check-circle",
      variant: "primary",
      onClick: () => handleApproveSubOrder(ord, container, ctx)
    },
    {
      id: "pdf",
      label: "فاتورة PDF",
      icon: "printer",
      onClick: () => printInvoiceDocument(buildSubOrderInvoicePdf(ord))
    },
    {
      id: "reject",
      label: "رفض",
      icon: "x-circle",
      variant: "danger",
      onClick: () => handleRejectSubOrder(ord, container, ctx)
    }
  ];
  ctx.setContextualDock?.(dock);

  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <div>
          <h3 class="ltr-text" style="text-align:right;">${escapeHtml(ticket)}</h3>
          <small class="text-muted">تاريخ الطلب: ${formatDateArabic(ord.createdAt)}</small>
        </div>
        <span class="badge ${st.cls}">${st.label}</span>
      </div>

      <div class="detail-info-grid">
        <div class="info-tile"><small>البريد المستهدف للتفعيل</small><strong class="ltr-text">${escapeHtml(ord.targetEmail || "—")}</strong></div>
        <div class="info-tile"><small>الباقة المطلوبة</small><strong>${escapeHtml(ord.packageName || "—")} (${safeNumber(ord.durationDays, 30)} يوم)</strong></div>
        <div class="info-tile"><small>وسيلة التحويل</small><strong>${escapeHtml(ord.paymentMethodName || "تحويل مباشر")}</strong></div>
        <div class="info-tile"><small>المبلغ النهائي</small><strong class="text-brand">${formatCurrency(ord.total || 0, currency)}</strong></div>
        <div class="info-tile"><small>اسم العميل</small><strong>${escapeHtml(ord.customerName || "—")}</strong></div>
        <div class="info-tile"><small>جوال التواصل</small><strong class="ltr-text">${escapeHtml(ord.customerPhone || "—")}</strong></div>
      </div>

      ${waDigits ? `
        <div style="margin-top:12px;">
          <a href="https://wa.me/${waDigits}?text=${encodeURIComponent(`مرحباً ${ord.customerName || ""}، بخصوص طلب اشتراكك رقم ${ticket} على البريد ${ord.targetEmail || ""}`)}" target="_blank" rel="noopener" class="btn btn-success btn-sm">
            <i data-lucide="message-circle"></i>
            <span>مراسلة العميل عبر واتساب</span>
          </a>
        </div>
      ` : ""}
    </section>

    <section class="glass-card section-card">
      <h4 class="section-title" style="margin-bottom:12px;"><i data-lucide="image"></i><span>إيصال التحويل المرفق</span></h4>
      ${safeUrl(ord.receiptUrl) && can("subscriptions.view_receipts") ? `
        <div style="text-align:center;">
          <a href="${escapeHtml(safeUrl(ord.receiptUrl))}" target="_blank" rel="noopener">
            <img src="${escapeHtml(safeUrl(ord.receiptUrl))}" style="max-width:100%;max-height:420px;border-radius:16px;border:1px solid var(--glass-border);" alt="إيصال التحويل" />
          </a>
          <div class="form-hint" style="margin-top:8px;">اضغط على صورة الإيصال لفتحها بالحجم الكامل والتحقق من المبلغ والرقم المرجعي.</div>
        </div>
      ` : `<p class="text-muted">لم يرفع العميل صورة إيصال (تواصل مباشر عبر الواتساب).</p>`}
    </section>
  `;

  refreshIcons(container);
}

async function handleApproveSubOrder(ord, container, ctx) {
  if (!can("subscriptions.approve")) return showToast("لا صلاحية اعتماد الاشتراكات.", "warning");
  if (ord.status === "activated" || ord.subscriptionActivatedAt) {
    return showToast("هذا الطلب مفعّل أصلاً؛ الاعتماد الثاني كان سيمدّد الاشتراك مرتين.", "warning");
  }
  const email = (ord.targetEmail || "").toLowerCase().trim();
  if (!email) return showToast("لا يوجد بريد مستهدف في الطلب.", "danger");

  const days = safeNumber(ord.durationDays, NaN);
  if (!Number.isInteger(days) || days < 1) {
    return showToast("مدة الاشتراك في الطلب غير صالحة؛ لا يُعتمد طلب بلا مدة موجبة حتى لا يتحول لاشتراك دائم.", "danger");
  }
  const requestedDevices = safeNumber(ord.maxDevices, NaN);
  const fallbackDevices = safeNumber(AppStore.runtimeSettings.defaultMaxDevices, 5);
  const maxDevices = Number.isInteger(requestedDevices) && requestedDevices >= 1 && requestedDevices <= 20
    ? requestedDevices
    : (Number.isInteger(fallbackDevices) && fallbackDevices >= 1 && fallbackDevices <= 20 ? fallbackDevices : 5);
  const ok = await confirmAction({
    title: "اعتماد الحوالة وتفعيل الاشتراك",
    message: `سيتم تفعيل باقة «${ord.packageName}» لمدة ${days} يوماً للحساب (${email}) فوراً وسيتعرف عليه تطبيق «ص» والموقع.`
  });
  if (!ok) return;

  const prevSub = state.subscriptions?.find((x) => x.email === email);
  const prevExpiry = prevSub?.expiresAt ? new Date(prevSub.expiresAt).getTime() : 0;
  const expiresAt = new Date(Math.max(Date.now(), prevExpiry || 0) + days * 24 * 60 * 60 * 1000).toISOString();

  await setDoc(doc(db, "subscriptions", email), {
    email,
    status: "active",
    packageId: ord.packageId || "custom",
    packageName: ord.packageName || `باقة ${days} يوم`,
    maxDevices,
    expiresAt,
    source: "site_transfer",
    ticketCode: ord.ticketCode || "",
    kind: ord.kind || "purchase",
    trialUsedAt: ord.kind === "trial" ? new Date().toISOString() : (prevSub?.trialUsedAt || null),
    autoRenew: ord.autoRenew !== false, cancelAtPeriodEnd: false,
    note: `تفعيل من طلب الموقع ${ord.ticketCode || ord.id}`,
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp()
  }, { merge: true });

  await updateDoc(doc(db, "subscription_orders", ord.id), {
    status: "activated",
    activatedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await logAudit("activate_sub_order", "subscription_order", ord.id, `تفعيل اشتراك ${email} من طلب ${ord.ticketCode || ord.id}`);
  import("./customer-updates.js").then((m) => m.notifyOrderEvent?.("subscription", ord.id, "subscription_activated")).catch(() => {});
  showToast("تم تأكيد الحوالة وتفعيل الاشتراك بنجاح!", "success");
  await loadData();
  renderCurrent(container, ctx);
}

async function handleRejectSubOrder(ord, container, ctx) {
  if (!can("subscriptions.reject")) return showToast("لا صلاحية رفض الاشتراكات.", "warning");
  if (ord.status === "activated" || ord.subscriptionActivatedAt) {
    return showToast("طلب مفعّل لا يُرفض؛ أوقف الاشتراك من قائمة المشتركين إن لزم.", "warning");
  }
  openModal({
    title: "رفض طلب الاشتراك",
    icon: "x-circle",
    size: "sm",
    bodyHtml: `
      <div class="form-group">
        <label class="form-label">سبب الرفض (يظهر للعميل في حالة الطلب)</label>
        <textarea id="rej-reason" class="form-control" placeholder="مثال: لم تصل الحوالة أو الإيصال غير واضح..."></textarea>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-rej-cancel">تراجع</button>
      <button type="button" class="btn btn-danger" id="btn-rej-confirm">تأكيد الرفض</button>
    `
  });

  document.getElementById("btn-rej-cancel").onclick = closeModal;
  document.getElementById("btn-rej-confirm").onclick = async () => {
    const reason = document.getElementById("rej-reason").value.trim() || "تعذر التحقق من الحوالة.";
    await updateDoc(doc(db, "subscription_orders", ord.id), {
      status: "rejected",
      adminNote: reason,
      updatedAt: serverTimestamp()
    });
    await logAudit("reject_sub_order", "subscription_order", ord.id, `رفض طلب اشتراك ${ord.targetEmail}`);
    closeModal();
    showToast("تم رفض الطلب وإبلاغ العميل بالسبب.", "info");
    await loadData();
    renderCurrent(container, ctx);
  };
}

/* ============================================================================
 * 2. المشتركون النشطون (تفعيل يدوي / تمديد / إيقاف)
 * ========================================================================== */

function renderActiveSubsList() {
  const q = state.search.trim().toLowerCase();
  const list = state.subscriptions.filter((s) =>
    !q || `${s.email} ${s.packageName || ""}`.toLowerCase().includes(q)
  );

  return `
    <div class="glass-card section-card" style="padding:12px 14px;">
      <input type="search" id="sub-smart-search" class="form-control" placeholder="بحث ذكي ببريد المشترك أو اسم الباقة..." value="${escapeHtml(state.search)}" />
    </div>

    ${list.length === 0 ? `
      <div class="glass-card empty-state"><i data-lucide="crown"></i><p>لا توجد اشتراكات مسجلة بعد.</p></div>
    ` : `
      <div class="entity-cards-list">
        ${list.map((s) => {
          const expired = s.expiresAt && Date.parse(s.expiresAt) <= Date.now();
          const active = s.status === "active" && !expired;
          return `
            <article class="glass-card slim-card" data-open-item="${escapeHtml(s.email)}">
              <div class="slim-thumb circle"><i data-lucide="crown"></i></div>
              <div class="slim-body">
                <div class="slim-title ltr-text" style="text-align:right;">${escapeHtml(s.email)}</div>
                <div class="slim-sub">${escapeHtml(s.packageName || "اشتراك مخصص")} • ينتهي: ${s.expiresAt ? formatDateArabic(s.expiresAt) : "دائم"}</div>
                <div class="slim-meta">
                  <span class="badge ${active ? "badge-success" : expired ? "badge-warning" : "badge-danger"}">
                    ${active ? "نشط" : expired ? "منتهي" : "موقوف"}
                  </span>
                  <span class="badge badge-neutral">${s.maxDevices || 5} أجهزة</span>
                </div>
              </div>
              <i data-lucide="chevron-left" class="slim-chevron"></i>
            </article>
          `;
        }).join("")}
      </div>
    `}
  `;
}

function renderSubscriptionDetail(container, sub, ctx) {
  const expired = sub.expiresAt && Date.parse(sub.expiresAt) <= Date.now();
  const active = sub.status === "active" && !expired;

  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } },
    { id: "edit", label: "تمديد / تعديل", icon: "pencil", variant: "primary", onClick: () => openSubGrantModal(sub, container, ctx) },
    {
      id: "revoke",
      label: "إيقاف",
      icon: "ban",
      variant: "danger",
      onClick: async () => {
        const ok = await confirmAction({ title: "إيقاف الاشتراك", message: `هل تريد إيقاف اشتراك (${sub.email}) فوراً؟`, danger: true });
        if (!ok) return;
        if (!can("subscriptions.approve")) return showToast("لا صلاحية إيقاف الاشتراكات.", "warning");
        await updateDoc(doc(db, "subscriptions", sub.email), { status: "revoked", updatedAt: serverTimestamp() });
        await logAudit("revoke_subscription", "subscription", sub.email, `إيقاف اشتراك ${sub.email}`);
        showToast("تم إيقاف الاشتراك.", "success");
        await loadData();
        renderCurrent(container, ctx);
      }
    }
  ]);

  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="ltr-text" style="text-align:right;">${escapeHtml(sub.email)}</h3>
        <span class="badge ${active ? "badge-success" : expired ? "badge-warning" : "badge-danger"}">
          ${active ? "نشط ومفعّل" : expired ? "منتهي الصلاحية" : "موقوف"}
        </span>
      </div>
      <div class="detail-info-grid">
        <div class="info-tile"><small>الباقة</small><strong>${escapeHtml(sub.packageName || "مخصص")}</strong></div>
        <div class="info-tile"><small>تاريخ الانتهاء</small><strong>${sub.expiresAt ? formatDateArabic(sub.expiresAt) : "مفتوح (دائم)"}</strong></div>
        <div class="info-tile"><small>الحد الأقصى للأجهزة</small><strong>${sub.maxDevices || 5} أجهزة</strong></div>
        <div class="info-tile"><small>ملاحظة</small><strong>${escapeHtml(sub.note || "—")}</strong></div>
      </div>
    </section>
  `;
  refreshIcons(container);
}

function openSubGrantModal(sub, container, ctx) {
  const isEdit = Boolean(sub);
  const defDev = AppStore.runtimeSettings.defaultMaxDevices || 5;

  openModal({
    title: isEdit ? `تعديل اشتراك: ${sub.email}` : "تفعيل اشتراك يدوي بالبريد",
    icon: "crown",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">البريد الإلكتروني للمشترك *</label>
          <input type="email" id="sg-email" class="form-control ltr-text" value="${escapeHtml(sub?.email || "")}" ${isEdit ? "readonly" : ""} placeholder="reader@gmail.com" />
        </div>
        <div class="form-group">
          <label class="form-label">اختر باقة جاهزة</label>
          <select id="sg-pkg" class="form-control">
            <option value="">— مدة مخصصة —</option>
            ${state.packages.map((p) => `
              <option value="${escapeHtml(p.id)}" data-days="${safeNumber(p.durationDays)}" data-dev="${safeNumber(p.maxDevices, defDev)}" ${sub?.packageId === p.id ? "selected" : ""}>
                ${escapeHtml(p.name)} (${safeNumber(p.durationDays)} يوم)
              </option>
            `).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">المدة بالأيام (0 = دائم)</label>
          <input type="number" min="0" id="sg-days" class="form-control" value="30" />
        </div>
        <div class="form-group">
          <label class="form-label">حد الأجهزة</label>
          <input type="number" min="1" max="20" id="sg-dev" class="form-control" value="${safeNumber(sub?.maxDevices, defDev)}" />
        </div>
        <div class="form-group">
          <label class="form-label">الحالة</label>
          <select id="sg-status" class="form-control">
            <option value="active" ${(sub?.status || "active") === "active" ? "selected" : ""}>نشط</option>
            <option value="revoked" ${sub?.status === "revoked" ? "selected" : ""}>موقوف</option>
          </select>
        </div>
        <div class="form-group full-span">
          <label class="form-label">ملاحظة</label>
          <input type="text" id="sg-note" class="form-control" value="${escapeHtml(sub?.note || "")}" />
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-sg-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-sg-save">اعتماد الاشتراك</button>
    `
  });

  const pkgSel = document.getElementById("sg-pkg");
  pkgSel.addEventListener("change", () => {
    const opt = pkgSel.selectedOptions[0];
    if (opt?.value) {
      document.getElementById("sg-days").value = opt.getAttribute("data-days") || 30;
      document.getElementById("sg-dev").value = opt.getAttribute("data-dev") || defDev;
    }
  });

  document.getElementById("btn-sg-cancel").onclick = closeModal;
  document.getElementById("btn-sg-save").onclick = async () => {
    if (!can("subscriptions.approve")) return showToast("لا صلاحية تفعيل/تعديل الاشتراكات.", "warning");
    const email = document.getElementById("sg-email").value.trim().toLowerCase();
    if (!email || !email.includes("@") || /\s/.test(email)) return showToast("أدخل بريداً صحيحاً.", "warning");
    const days = safeNumber(document.getElementById("sg-days").value, NaN);
    const grantDevices = safeNumber(document.getElementById("sg-dev").value, NaN);
    if (!Number.isInteger(days) || days < 0) return showToast("المدة عدد صحيح غير سالب (0 = دائم بقرار إداري صريح).", "warning");
    if (!Number.isInteger(grantDevices) || grantDevices < 1 || grantDevices > 20) return showToast("حد الأجهزة عدد صحيح بين 1 و20.", "warning");
    const pkg = state.packages.find((p) => p.id === pkgSel.value);
    const expiresAt = days > 0 ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString() : null;

    await setDoc(doc(db, "subscriptions", email), {
      email,
      status: document.getElementById("sg-status").value,
      packageId: pkg?.id || "custom",
      packageName: pkg?.name || (days > 0 ? `باقة ${days} يوم` : "اشتراك مفتوح"),
      maxDevices: grantDevices,
      expiresAt,
      source: sub?.source || "manual_admin",
      note: document.getElementById("sg-note").value.trim(),
      updatedAt: serverTimestamp(),
      ...(isEdit ? {} : { createdAt: serverTimestamp() })
    }, { merge: true });

    await logAudit("grant_subscription", "subscription", email, `تفعيل يدوي لاشتراك ${email}`);
    closeModal();
    showToast("تم حفظ وتفعيل الاشتراك.", "success");
    await loadData();
    state.selectedId = email;
    renderCurrent(container, ctx);
  };
}

/* ============================================================================
 * 3. باقات الاشتراك بالأسعار والخصومات والمزايا
 * ========================================================================== */

function renderPackagesList() {
  const currency = AppStore.publicSettings.currency || "ر.س";
  return state.packages.length === 0 ? `
    <div class="glass-card empty-state"><i data-lucide="layers"></i><p>لا توجد باقات منشأة بعد. اضغط «باقة جديدة» لإنشاء باقاتك الشهرية أو السنوية.</p></div>
  ` : `
    <div class="entity-cards-list">
      ${state.packages.map((p) => {
        const hasDisc = safeNumber(p.oldPrice) > safeNumber(p.price);
        return `
          <article class="glass-card slim-card" data-open-item="${escapeHtml(p.id)}">
            <div class="slim-thumb square"><i data-lucide="layers"></i></div>
            <div class="slim-body">
              <div class="slim-title">${escapeHtml(p.name)}</div>
              <div class="slim-sub">${safeNumber(p.durationDays)} يوم • ${safeNumber(p.maxDevices, 5)} أجهزة</div>
              <div class="slim-meta">
                <span class="badge ${p.active !== false ? "badge-success" : "badge-danger"}">${p.active !== false ? "ظاهرة" : "مخفية"}</span>
                <span class="badge badge-brand">${formatCurrency(p.price || 0, currency)}</span>
                ${hasDisc ? `<span class="badge badge-warning">بدلاً من ${formatCurrency(p.oldPrice, currency)}</span>` : ""}
                ${p.isPopular ? `<span class="badge badge-info">الأكثر طلباً</span>` : ""}
              </div>
            </div>
            <i data-lucide="chevron-left" class="slim-chevron"></i>
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function renderPackageDetail(container, pkg, ctx) {
  const currency = AppStore.publicSettings.currency || "ر.س";
  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } },
    { id: "edit", label: "تعديل الباقة", icon: "pencil", variant: "primary", onClick: () => openPackageModal(pkg, container, ctx) },
    {
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        const ok = await confirmAction({ title: "حذف الباقة", message: `هل تريد حذف باقة «${pkg.name}»؟`, danger: true });
        if (!ok) return;
        if (!can("subscriptions.edit_packages")) return showToast("لا صلاحية حذف الباقات.", "warning");
        await deleteDoc(doc(db, "packages", pkg.id));
        state.selectedId = null;
        showToast("تم حذف الباقة.", "success");
        await loadData();
        renderCurrent(container, ctx);
      }
    }
  ]);

  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <h3>${escapeHtml(pkg.name)}</h3>
        <span class="badge ${pkg.active !== false ? "badge-success" : "badge-danger"}">${pkg.active !== false ? "مفعّلة بالموقع" : "مخفية"}</span>
      </div>
      <div class="detail-info-grid">
        <div class="info-tile"><small>السعر الحالي</small><strong class="text-brand">${formatCurrency(pkg.price || 0, currency)}</strong></div>
        <div class="info-tile"><small>السعر قبل الخصم</small><strong>${pkg.oldPrice ? formatCurrency(pkg.oldPrice, currency) : "—"}</strong></div>
        <div class="info-tile"><small>المدة</small><strong>${safeNumber(pkg.durationDays)} يوم</strong></div>
        <div class="info-tile"><small>حد الأجهزة</small><strong>${safeNumber(pkg.maxDevices, 5)} أجهزة</strong></div>
      </div>
      ${(pkg.features || []).length > 0 ? `
        <div style="margin-top:14px;">
          <strong style="display:block;margin-bottom:6px;">مزايا الباقة:</strong>
          <ul style="padding-right:18px;color:var(--text-secondary);">
            ${pkg.features.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}
          </ul>
        </div>
      ` : ""}
    </section>
  `;
  refreshIcons(container);
}

function openPackageModal(pkg, container, ctx) {
  const isEdit = Boolean(pkg);
  const draftKey = isEdit ? `pkg_edit_${pkg.id}` : "pkg_new";

  openModal({
    title: isEdit ? `تعديل باقة: ${pkg.name}` : "إنشاء باقة اشتراك جديدة",
    icon: "layers",
    bodyHtml: `
      <div class="form-grid" id="pkg-form-root">
        <div class="form-group full-span">
          <label class="form-label">اسم الباقة *</label>
          <input type="text" id="pk-name" class="form-control" value="${escapeHtml(pkg?.name || "")}" placeholder="مثال: الباقة الشهرية / الباقة الذهبية السنوية" />
        </div>
        <div class="form-group">
          <label class="form-label">المدة بالأيام *</label>
          <input type="number" min="1" id="pk-days" class="form-control" value="${safeNumber(pkg?.durationDays, 30)}" />
        </div>
        <div class="form-group">
          <label class="form-label">السعر بعد الخصم (السعر الفعلي) *</label>
          <input type="number" step="0.01" min="0" id="pk-price" class="form-control" value="${safeNumber(pkg?.price, 0)}" />
        </div>
        <div class="form-group">
          <label class="form-label">السعر قبل الخصم (اختياري لإبراز العرض)</label>
          <input type="number" step="0.01" min="0" id="pk-old-price" class="form-control" value="${pkg?.oldPrice == null ? "" : safeNumber(pkg?.oldPrice)}" />
        </div>
        <div class="form-group">
          <label class="form-label">حد الأجهزة</label>
          <input type="number" min="1" max="20" id="pk-dev" class="form-control" value="${safeNumber(pkg?.maxDevices, 5)}" />
        </div>
        <div class="form-group"><label class="form-label">أيام التجربة المجانية (0 = بلا)</label>
          <input type="number" min="0" max="90" id="pk-trial" class="form-control" value="${safeNumber(pkg?.trialDays, 0)}" /></div>
        <div class="form-group"><label class="form-label">حد التنزيل دون اتصال (0 = بلا حد)</label>
          <input type="number" min="0" id="pk-downloads" class="form-control" value="${safeNumber(pkg?.maxDownloads, 0)}" /></div>
        <div class="form-group"><label class="form-label">فترة السماح بعد الانتهاء (أيام)</label>
          <input type="number" min="0" max="30" id="pk-grace" class="form-control" value="${safeNumber(pkg?.graceDays, 0)}" /></div>
        <div class="form-group"><label class="form-label">ترتيب العرض</label>
          <input type="number" id="pk-sort" class="form-control" value="${safeNumber(pkg?.sortOrder, 0)}" /></div>
        <div class="form-group"><label class="form-label">المستوى</label>
          <select id="pk-tier" class="form-control">${["basic","plus","premium","family"].map(t=>`<option value="${t}" ${pkg?.tier===t?"selected":""}>${{basic:"أساسية",plus:"بلس",premium:"مميزة",family:"عائلية"}[t]}</option>`).join("")}</select></div>
        <div class="form-group full-span">
          <label class="form-label">وصف تسويقي قصير (يظهر بإعلانات الباقات داخل صفحات الكتب)</label>
          <input type="text" id="pk-badge" class="form-control" value="${escapeHtml(pkg?.promoTagline || "")}" placeholder="مثال: وفر 40% واقرأ كل الروايات بلا حدود!" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">المزايا (كل ميزة في سطر)</label>
          <textarea id="pk-features" class="form-control">${escapeHtml((pkg?.features || []).join("\n"))}</textarea>
        </div>
        <div class="form-group full-span">
          <div class="check-grid">
            <label class="check-pill"><input type="checkbox" id="pk-active" ${pkg?.active !== false ? "checked" : ""} /><span>إظهار الباقة للمستخدمين</span></label>
            <label class="check-pill"><input type="checkbox" id="pk-popular" ${pkg?.isPopular ? "checked" : ""} /><span>تمييزها كـ «الأكثر طلباً»</span></label>
            <label class="check-pill"><input type="checkbox" id="pk-autorenew" ${pkg?.autoRenew !== false ? "checked" : ""} /><span>تجديد تلقائي متاح</span></label>
            <label class="check-pill"><input type="checkbox" id="pk-upgrade" ${pkg?.upgradeable !== false ? "checked" : ""} /><span>قابلة للترقية إليها</span></label>
            <label class="check-pill"><input type="checkbox" id="pk-cancel" ${pkg?.cancellable !== false ? "checked" : ""} /><span>إلغاء عند نهاية الفترة متاح</span></label>
          </div>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-pk-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-pk-save">حفظ الباقة</button>
    `
  });

  bindFormDraft(draftKey, document.getElementById("pkg-form-root"));
  document.getElementById("btn-pk-cancel").onclick = closeModal;
  document.getElementById("btn-pk-save").onclick = async () => {
    if (!can("subscriptions.edit_packages")) return showToast("لا صلاحية تعديل الباقات.", "warning");
    const name = document.getElementById("pk-name").value.trim();
    const durationDays = safeNumber(document.getElementById("pk-days").value, NaN);
    const price = safeNumber(document.getElementById("pk-price").value, NaN);
    const oldPriceRaw = document.getElementById("pk-old-price").value.trim();
    const oldPrice = oldPriceRaw === "" ? null : safeNumber(oldPriceRaw, NaN);
    const maxDevices = safeNumber(document.getElementById("pk-dev").value, NaN);
    if (!name) return showToast("أدخل اسم الباقة.", "warning");
    if (!Number.isInteger(durationDays) || durationDays < 1) return showToast("مدة الباقة عدد صحيح موجب بالأيام.", "warning");
    if (!Number.isFinite(price) || price <= 0) return showToast("سعر الباقة يجب أن يكون موجباً.", "warning");
    if (oldPrice !== null && (!Number.isFinite(oldPrice) || oldPrice <= price)) {
      return showToast("السعر قبل الخصم يجب أن يكون أكبر من سعر الباقة، أو اتركه فارغاً.", "warning");
    }
    if (!Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 20) return showToast("حد الأجهزة عدد صحيح بين 1 و20.", "warning");
    const trialDays = safeNumber(document.getElementById("pk-trial").value, NaN);
    const maxDownloads = safeNumber(document.getElementById("pk-downloads").value, NaN);
    const graceDays = safeNumber(document.getElementById("pk-grace").value, NaN);
    if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 90) return showToast("أيام التجربة عدد صحيح بين 0 و90.", "warning");
    if (!Number.isInteger(maxDownloads) || maxDownloads < 0) return showToast("حد التنزيل عدد صحيح غير سالب.", "warning");
    if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 30) return showToast("فترة السماح عدد صحيح بين 0 و30.", "warning");

    const features = document.getElementById("pk-features").value.split("\n").map((x) => x.trim()).filter(Boolean);
    const payload = {
      name,
      durationDays,
      price,
      oldPrice,
      maxDevices,
      promoTagline: document.getElementById("pk-badge").value.trim(),
      features,
      trialDays,
      maxDownloads,
      graceDays,
      sortOrder: safeNumber(document.getElementById("pk-sort").value, 0),
      tier: document.getElementById("pk-tier").value,
      autoRenew: document.getElementById("pk-autorenew").checked,
      upgradeable: document.getElementById("pk-upgrade").checked,
      cancellable: document.getElementById("pk-cancel").checked,
      active: document.getElementById("pk-active").checked,
      isPopular: document.getElementById("pk-popular").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) await updateDoc(doc(db, "packages", pkg.id), payload);
    else {
      const ref = await addDoc(collection(db, "packages"), { ...payload, createdAt: serverTimestamp() });
      state.selectedId = ref.id;
    }

    clearFormDraft(draftKey);
    closeModal();
    showToast("تم حفظ الباقة.", "success");
    await loadData();
    renderCurrent(container, ctx);
  };
}

/* ============================================================================
 * 4. طرق التحويل البنكي والمحافظ المحلية (مع رفع شعار البنك/المحفظة)
 * ========================================================================== */

function renderBanksList() {
  return state.paymentMethods.length === 0 ? `
    <div class="glass-card empty-state">
      <i data-lucide="landmark"></i>
      <p>لم تقم بإضافة حسابات بنكية أو محافظ تحويل محلية بعد. أضفها هنا لتظهر تلقائياً عند شراء الاشتراك.</p>
    </div>
  ` : `
    <div class="entity-cards-list">
      ${state.paymentMethods.map((b) => `
        <article class="glass-card slim-card" data-open-item="${escapeHtml(b.id)}">
          ${safeUrl(b.iconUrl) ? `<img class="slim-thumb square" style="object-fit:contain;padding:4px;background:#fff;" src="${escapeHtml(safeUrl(b.iconUrl))}" alt="" />`
            : `<div class="slim-thumb square"><i data-lucide="landmark"></i></div>`
          }
          <div class="slim-body">
            <div class="slim-title">${escapeHtml(b.bankName)}</div>
            <div class="slim-sub ltr-text" style="text-align:right;">${escapeHtml(b.accountNumber || b.iban || "")}</div>
            <div class="slim-meta">
              <span class="badge ${b.active !== false ? "badge-success" : "badge-danger"}">${b.active !== false ? "مفعّلة" : "موقوفة"}</span>
              ${b.country ? `<span class="badge badge-neutral">${escapeHtml(b.country)}</span>` : ""}
            </div>
          </div>
          <i data-lucide="chevron-left" class="slim-chevron"></i>
        </article>
      `).join("")}
    </div>
  `;
}

function renderBankDetail(container, bank, ctx) {
  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } },
    { id: "edit", label: "تعديل", icon: "pencil", variant: "primary", onClick: () => openBankModal(bank, container, ctx) },
    {
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        const ok = await confirmAction({ title: "حذف طريقة الدفع", message: `هل تريد حذف «${bank.bankName}»؟`, danger: true });
        if (!ok) return;
        if (bank.iconKey) await deleteFromBridge(bank.iconKey).catch(() => {});
        if (!can("subscriptions.edit_packages")) return showToast("لا صلاحية حذف وسائل الدفع.", "warning");
        await deleteDoc(doc(db, "payment_methods", bank.id));
        state.selectedId = null;
        showToast("تم حذف طريقة الدفع.", "success");
        await loadData();
        renderCurrent(container, ctx);
      }
    }
  ]);

  container.innerHTML = `
    <section class="glass-card detail-hero-card">
      ${safeUrl(bank.iconUrl) ? `<img src="${escapeHtml(safeUrl(bank.iconUrl))}" style="width:76px;height:76px;border-radius:16px;object-fit:contain;background:#fff;padding:8px;border:1px solid var(--glass-border);" alt="" />`
        : `<div class="slim-thumb square" style="width:76px;height:76px;"><i data-lucide="landmark"></i></div>`
      }
      <div style="flex:1;min-width:220px;">
        <h3>${escapeHtml(bank.bankName)}</h3>
        <div class="detail-info-grid" style="margin-top:12px;">
          <div class="info-tile"><small>اسم المستفيد</small><strong>${escapeHtml(bank.accountHolder || "—")}</strong></div>
          <div class="info-tile"><small>رقم الحساب / المحفظة</small><strong class="ltr-text">${escapeHtml(bank.accountNumber || "—")}</strong></div>
          <div class="info-tile"><small>رقم الآيبان (IBAN)</small><strong class="ltr-text">${escapeHtml(bank.iban || "—")}</strong></div>
          <div class="info-tile"><small>الدولة</small><strong>${escapeHtml(bank.country || "دولي / عام")}</strong></div>
        </div>
        ${bank.instructions ? `<p class="text-muted" style="margin-top:12px;">${escapeHtml(bank.instructions)}</p>` : ""}
      </div>
    </section>
  `;
  refreshIcons(container);
}

function openBankModal(bank, container, ctx) {
  const isEdit = Boolean(bank);
  let iconUrl = bank?.iconUrl || "";
  let iconKey = bank?.iconKey || "";

  openModal({
    title: isEdit ? `تعديل: ${bank.bankName}` : "إضافة حساب بنكي أو محفظة تحويل",
    icon: "landmark",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">اسم البنك أو المحفظة *</label>
          <input type="text" id="bk-m-name" class="form-control" value="${escapeHtml(bank?.bankName || "")}" placeholder="مثال: مصرف الراجحي / STC Pay / فودافون كاش / الكريمي" />
        </div>
        <div class="form-group">
          <label class="form-label">الدولة (اختياري)</label>
          <input type="text" id="bk-m-country" class="form-control" value="${escapeHtml(bank?.country || "")}" placeholder="السعودية / مصر / اليمن..." />
        </div>
        <div class="form-group full-span">
          <label class="form-label">اسم صاحب الحساب (المستفيد) *</label>
          <input type="text" id="bk-m-holder" class="form-control" value="${escapeHtml(bank?.accountHolder || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">رقم الحساب أو المحفظة *</label>
          <input type="text" id="bk-m-acc" class="form-control ltr-text" value="${escapeHtml(bank?.accountNumber || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">رقم IBAN (اختياري)</label>
          <input type="text" id="bk-m-iban" class="form-control ltr-text" value="${escapeHtml(bank?.iban || "")}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">أيقونة أو شعار البنك / المحفظة (تظهر بشكل أنيق للعميل)</label>
          <input type="file" id="bk-m-icon" accept="image/*" class="form-control" />
          <small id="bk-m-icon-st" class="form-hint">${safeUrl(iconUrl) ? "الشعار مرفوع حالياً." : ""}</small>
        </div>
        <div class="form-group full-span">
          <label class="form-label">تعليمات إضافية للعميل (اختياري)</label>
          <input type="text" id="bk-m-notes" class="form-control" value="${escapeHtml(bank?.instructions || "")}" placeholder="مثال: بعد التحويل ارفع صورة الإيصال مباشرة" />
        </div>
        <div class="form-group full-span">
          <label class="check-pill"><input type="checkbox" id="bk-m-active" ${bank?.active !== false ? "checked" : ""} /><span>تفعيل طريقة الدفع هذه في الموقع</span></label>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-bkm-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-bkm-save">حفظ</button>
    `
  });

  document.getElementById("bk-m-icon").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = document.getElementById("bk-m-icon-st");
    st.textContent = "جاري رفع شعار البنك...";
    try {
      const res = await uploadToBridge(file, "public/brand", { oldKey: iconKey !== (bank?.iconKey || "") ? iconKey : "" });
      iconUrl = safeUrl(res.url);
      iconKey = res.key;
      st.textContent = "تم رفع الشعار بنجاح.";
    } catch (err) { st.textContent = err.message; }
  });

  document.getElementById("btn-bkm-cancel").onclick = closeModal;
  document.getElementById("btn-bkm-save").onclick = async () => {
    if (!can("subscriptions.edit_packages")) return showToast("لا صلاحية تعديل وسائل الدفع.", "warning");
    const bankName = document.getElementById("bk-m-name").value.trim();
    const accountHolder = document.getElementById("bk-m-holder").value.trim();
    const accountNumber = document.getElementById("bk-m-acc").value.trim();
    if (!bankName || !accountHolder || !accountNumber) {
      return showToast("يرجى إكمال اسم البنك واسم المستفيد ورقم الحساب.", "warning");
    }

    const payload = {
      bankName,
      country: document.getElementById("bk-m-country").value.trim(),
      accountHolder,
      accountNumber,
      iban: document.getElementById("bk-m-iban").value.trim(),
      iconUrl: safeUrl(iconUrl),
      iconKey,
      instructions: document.getElementById("bk-m-notes").value.trim(),
      active: document.getElementById("bk-m-active").checked,
      order: bank?.order ?? (state.paymentMethods.length + 1),
      updatedAt: serverTimestamp()
    };

    if (isEdit) { await updateDoc(doc(db, "payment_methods", bank.id), payload); if (bank.iconKey && bank.iconKey !== iconKey) await deleteFromBridge(bank.iconKey).catch(() => {}); }
    else {
      const ref = await addDoc(collection(db, "payment_methods"), { ...payload, createdAt: serverTimestamp() });
      state.selectedId = ref.id;
    }

    closeModal();
    showToast("تم حفظ طريقة التحويل.", "success");
    await loadData();
    renderCurrent(container, ctx);
  };
}

function buildSubOrderInvoicePdf(ord) {
  const currency = orderCurrencySymbol(ord, AppStore.publicSettings.currency || "ج.م");
  const siteName = AppStore.labels.siteName || "دار صفقات كتابية للنشر والتوزيع";
  const brandColor = safeColor(AppStore.branding.primaryColor);
  const ticket = String(ord.ticketCode || ord.id.slice(0, 12)).replace(/^#/, "");

  return `
    <div dir="rtl" style="max-width:760px;margin:0 auto;border:1px solid #E5DFDD;border-radius:18px;overflow:hidden;font-family:'IBM Plex Sans Arabic',sans-serif;">
      <div style="background:${brandColor};color:#fff;padding:22px 26px;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <h1 style="font-size:19px;margin:0;color:#fff;">${escapeHtml(siteName)}</h1>
          <div style="font-size:12px;opacity:0.9;">وثيقة وفاتورة اشتراك رقمي معتمدة</div>
        </div>
        <div style="text-align:left;">
          <div style="font-size:16px;font-weight:800;" dir="ltr">${escapeHtml(ticket)}</div>
          <div style="font-size:12px;">${formatDateArabic(ord.createdAt)}</div>
        </div>
      </div>
      <div style="padding:24px 26px;font-size:13.5px;line-height:2;">
        <div><strong>العميل:</strong> ${escapeHtml(ord.customerName || "—")} | <strong>الجوال:</strong> <span dir="ltr">${escapeHtml(ord.customerPhone || "—")}</span></div>
        <div><strong>البريد المستفيد من الاشتراك:</strong> <span dir="ltr">${escapeHtml(ord.targetEmail || "—")}</span></div>
        <div><strong>الباقة المختارة:</strong> ${escapeHtml(ord.packageName || "—")} (${ord.durationDays || 30} يوماً)</div>
        <div><strong>وسيلة السداد:</strong> ${escapeHtml(ord.paymentMethodName || "تحويل بنكي")}</div>
        <div style="margin-top:14px;padding:12px 16px;background:#FAF7F5;border-radius:12px;font-size:16px;">
          الإجمالي المسدد: <strong style="color:${brandColor};">${formatCurrency(ord.total || 0, currency)}</strong>
        </div>
      </div>
    </div>
  `;
}
