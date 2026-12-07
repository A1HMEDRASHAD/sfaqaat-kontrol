import {
  db,
  collection,
  doc,
  getDocs,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from "../core/firebase-client.js";
import { isAdminOrDev, logAudit } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  normalizeWhatsAppNumber,
  formatDateArabic,
  formatCurrency,
  printInvoiceDocument
} from "../core/ui.js";

const STATUS_OPTIONS = [
  { key: "pending_whatsapp", label: "بانتظار تأكيد واتساب", cls: "badge-warning" },
  { key: "confirmed", label: "تم التأكيد", cls: "badge-info" },
  { key: "preparing", label: "قيد التجهيز والتغليف", cls: "badge-gold" },
  { key: "shipped", label: "خرج للتوصيل", cls: "badge-info" },
  { key: "delivered", label: "تم التسليم (مكتمل)", cls: "badge-success" },
  { key: "cancelled", label: "ملغي", cls: "badge-danger" }
];

let orders = [];
let statusFilter = "all";
let searchFilter = "";

export async function render(container, ctx = {}) {
  await loadOrders();
  renderView(container);

  if (ctx.focusId) {
    const found = orders.find((o) => o.id === ctx.focusId);
    if (found) openOrderInvoiceModal(found, container);
  }
}

async function loadOrders() {
  const snap = await getDocs(collection(db, "orders"));
  orders = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

function getStatusMeta(key) {
  return STATUS_OPTIONS.find((s) => s.key === key) || { key, label: key || "جديد", cls: "badge-neutral" };
}

function renderView(container) {
  const currency = AppStore.publicSettings.currency || "ر.س";
  const q = searchFilter.trim().toLowerCase();

  const filtered = orders.filter((o) => {
    if (statusFilter !== "all" && o.status !== statusFilter) return false;
    if (!q) return true;
    return `${o.orderNumber || o.id} ${o.customer?.name || ""} ${o.customer?.phone || ""} ${o.userEmail || ""}`
      .toLowerCase()
      .includes(q);
  });

  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="toolbar-row">
        <div class="form-grid" style="flex:1;">
          <input
            type="text"
            id="orders-search-input"
            class="form-control"
            placeholder="بحث برقم الفاتورة، اسم العميل، أو رقم الهاتف..."
            value="${escapeHtml(searchFilter)}"
          />
          <select id="orders-status-filter" class="form-control">
            <option value="all">جميع حالات الطلب (${orders.length})</option>
            ${STATUS_OPTIONS.map((s) => `
              <option value="${s.key}" ${statusFilter === s.key ? "selected" : ""}>${s.label}</option>
            `).join("")}
          </select>
        </div>
        <button id="btn-refresh-orders" class="btn btn-ghost">
          <i data-lucide="refresh-cw"></i>
          <span>تحديث القائمة</span>
        </button>
      </div>

      ${filtered.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="receipt"></i>
          <p>لا توجد طلبات أو فواتير مطابقة للبحث.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>رقم الفاتورة</th>
                <th>العميل والهاتف</th>
                <th>المنتجات</th>
                <th>الإجمالي</th>
                <th>الحالة</th>
                <th>التاريخ</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((o) => {
                const st = getStatusMeta(o.status);
                const count = (o.items || []).reduce((s, i) => s + Number(i.qty || 1), 0);
                return `
                  <tr>
                    <td><strong>#${escapeHtml(o.orderNumber || o.id.slice(0, 8))}</strong></td>
                    <td>
                      <strong>${escapeHtml(o.customer?.name || "عميل")}</strong>
                      <div class="text-muted ltr-text" style="font-size:0.8rem;">${escapeHtml(o.customer?.phone || o.userEmail || "")}</div>
                    </td>
                    <td>${count} منتج</td>
                    <td>
                      <strong>${formatCurrency(o.total || 0, currency)}</strong>
                      ${o.couponCode ? `<div class="badge badge-gold" style="margin-top:3px;">كوبون: ${escapeHtml(o.couponCode)}</div>` : ""}
                    </td>
                    <td><span class="badge ${st.cls}">${st.label}</span></td>
                    <td>${formatDateArabic(o.createdAt)}</td>
                    <td>
                      <div class="actions-inline">
                        <button class="btn btn-primary btn-sm" data-open-order="${o.id}">
                          <i data-lucide="file-text"></i>
                          <span>الفاتورة والمعالجة</span>
                        </button>
                        <button class="btn btn-ghost btn-sm" data-pdf-order="${o.id}">
                          <i data-lucide="printer"></i>
                          <span>PDF</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `}
    </section>
  `;

  const searchEl = container.querySelector("#orders-search-input");
  searchEl.addEventListener("input", (e) => {
    searchFilter = e.target.value;
    renderView(container);
    const next = container.querySelector("#orders-search-input");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelector("#orders-status-filter").addEventListener("change", (e) => {
    statusFilter = e.target.value;
    renderView(container);
  });

  container.querySelector("#btn-refresh-orders").onclick = async () => {
    await loadOrders();
    renderView(container);
    showToast("تم تحديث قائمة الطلبات.", "info");
  };

  container.querySelectorAll("[data-open-order]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const order = orders.find((o) => o.id === btn.getAttribute("data-open-order"));
      if (order) openOrderInvoiceModal(order, container);
    });
  });

  container.querySelectorAll("[data-pdf-order]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const order = orders.find((o) => o.id === btn.getAttribute("data-pdf-order"));
      if (order) printInvoiceDocument(buildPrintableInvoiceHtml(order));
    });
  });

  refreshIcons(container);
}

function openOrderInvoiceModal(order, container) {
  const currency = AppStore.publicSettings.currency || "ر.س";
  const st = getStatusMeta(order.status);
  const waDigits = normalizeWhatsAppNumber(order.customer?.phone || "");
  const mapsUrl = order.location?.mapsUrl ||
    (order.location?.lat && order.location?.lng
      ? `https://maps.google.com/?q=${order.location.lat},${order.location.lng}`
      : "");

  const waReplyText = encodeURIComponent(
    `مرحباً ${order.customer?.name || ""}، معك فريق ${AppStore.labels.siteName}.\n` +
    `بخصوص طلبك رقم #${order.orderNumber || order.id.slice(0, 8)} بقيمة ${formatCurrency(order.total || 0, currency)}، ` +
    `حالة الطلب حالياً: ${st.label}.`
  );

  openModal({
    title: `فاتورة الطلب #${order.orderNumber || order.id.slice(0, 8)}`,
    icon: "receipt",
    size: "lg",
    bodyHtml: `
      <div class="two-col-grid">
        <div class="upload-box">
          <strong>بيانات العميل والتوصيل</strong>
          <div>الاسم: <strong>${escapeHtml(order.customer?.name || "—")}</strong></div>
          <div>الهاتف: <span class="ltr-text">${escapeHtml(order.customer?.phone || "—")}</span></div>
          <div>البريد: <span class="ltr-text">${escapeHtml(order.userEmail || "—")}</span></div>
          <div>العنوان: ${escapeHtml(order.location?.address || order.customer?.address || "—")}</div>
          <div class="actions-inline" style="margin-top:6px;">
            ${mapsUrl ? `
              <a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener" class="btn btn-gold btn-sm">
                <i data-lucide="map-pin"></i>
                <span>فتح موقع العميل GPS</span>
              </a>
            ` : `<span class="badge badge-neutral">لم يتم إرفاق إحداثيات GPS</span>`}
            ${waDigits ? `
              <a href="https://wa.me/${waDigits}?text=${waReplyText}" target="_blank" rel="noopener" class="btn btn-success btn-sm">
                <i data-lucide="message-circle"></i>
                <span>مراسلة العميل واتساب</span>
              </a>
            ` : ""}
          </div>
        </div>

        <div class="upload-box">
          <strong>إدارة حالة الطلب</strong>
          <div class="form-group">
            <label class="form-label">الحالة الحالية</label>
            <select id="ord-status-select" class="form-control">
              ${STATUS_OPTIONS.map((opt) => `
                <option value="${opt.key}" ${order.status === opt.key ? "selected" : ""}>${opt.label}</option>
              `).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">ملاحظة إدارية / رقم تتبع الشحن</label>
            <input type="text" id="ord-admin-note" class="form-control" value="${escapeHtml(order.adminNote || "")}" placeholder="مثال: تم التسليم لشركة الشحن برقم..." />
          </div>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>المنتج</th>
              <th>الكمية</th>
              <th>سعر الوحدة</th>
              <th>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            ${(order.items || []).map((item) => `
              <tr>
                <td>
                  <div class="item-cell">
                    ${item.image ? `<img class="item-thumb" src="${escapeHtml(item.image)}" alt="" />` : ""}
                    <div>
                      <strong>${escapeHtml(item.title)}</strong>
                      <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(item.type === "bundle" ? "باكج عرض خاص" : item.type === "accessory" ? "إكسسوار" : "كتاب ورقي")}</div>
                    </div>
                  </div>
                </td>
                <td>${item.qty || 1}</td>
                <td>${formatCurrency(item.unitPrice || 0, currency)}</td>
                <td><strong>${formatCurrency((item.unitPrice || 0) * (item.qty || 1), currency)}</strong></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>

      <div class="switch-row">
        <div>
          <span>المجموع الفرعي: <strong>${formatCurrency(order.subtotal || order.total || 0, currency)}</strong></span>
          ${order.discount ? ` | <span class="text-success">الخصم (${escapeHtml(order.couponCode || "")}): -${formatCurrency(order.discount, currency)}</span>` : ""}
          ${order.shippingFee ? ` | <span>الشحن: ${formatCurrency(order.shippingFee, currency)}</span>` : ""}
        </div>
        <div style="font-size:1.15rem;">
          الإجمالي النهائي: <strong>${formatCurrency(order.total || 0, currency)}</strong>
        </div>
      </div>
    `,
    footerHtml: `
      ${isAdminOrDev() ? `
        <button type="button" class="btn btn-danger" id="btn-ord-delete" style="margin-left:auto;">
          <i data-lucide="trash-2"></i>
          <span>حذف الفاتورة</span>
        </button>
      ` : ""}
      <button type="button" class="btn btn-ghost" id="btn-ord-pdf">
        <i data-lucide="printer"></i>
        <span>تصدير الفاتورة PDF</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-ord-save">
        <i data-lucide="check-circle"></i>
        <span>حفظ وتحديث الحالة</span>
      </button>
    `
  });

  document.getElementById("btn-ord-pdf").onclick = () => {
    printInvoiceDocument(buildPrintableInvoiceHtml(order));
  };

  document.getElementById("btn-ord-save").onclick = async () => {
    const newStatus = document.getElementById("ord-status-select").value;
    const adminNote = document.getElementById("ord-admin-note").value.trim();

    const ok = await confirmAction({
      title: "تحديث حالة الطلب",
      message: `هل تريد اعتماد الحالة الجديدة (${getStatusMeta(newStatus).label}) للطلب #${order.orderNumber || order.id.slice(0, 8)}؟`
    });
    if (!ok) return;

    await updateDoc(doc(db, "orders", order.id), {
      status: newStatus,
      adminNote,
      updatedAt: serverTimestamp()
    });
    await logAudit("update_order", "order", order.id, `تحديث الطلب #${order.orderNumber || order.id} إلى ${newStatus}`);
    closeModal();
    showToast("تم تحديث حالة الطلب بنجاح.", "success");
    await loadOrders();
    renderView(container);
  };

  const btnDelete = document.getElementById("btn-ord-delete");
  if (btnDelete) {
    btnDelete.onclick = async () => {
      const ok = await confirmAction({
        title: "حذف الفاتورة نهائياً",
        message: "سيتم حذف هذا الطلب من السجل السحابي نهائياً. هل أنت متأكد؟",
        danger: true
      });
      if (!ok) return;
      await deleteDoc(doc(db, "orders", order.id));
      await logAudit("delete_order", "order", order.id, `حذف الفاتورة #${order.orderNumber || order.id}`);
      closeModal();
      showToast("تم حذف الفاتورة.", "success");
      await loadOrders();
      renderView(container);
    };
  }
}

function buildPrintableInvoiceHtml(order) {
  const currency = AppStore.publicSettings.currency || "ر.س";
  const logoUrl = AppStore.publicSettings.logoUrl || "";
  const siteName = AppStore.labels.siteName || "دار صفقات كتابية للنشر والتوزيع";
  const st = getStatusMeta(order.status);

  return `
    <div dir="rtl" style="max-width:780px;margin:0 auto;border:1px solid #E2E8F0;border-radius:16px;padding:28px;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #14213D;padding-bottom:16px;margin-bottom:20px;">
        <div style="display:flex;align-items:center;gap:14px;">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" style="width:56px;height:56px;border-radius:12px;object-fit:cover;" />` : ""}
          <div>
            <h1 style="font-size:20px;color:#14213D;margin:0;">${escapeHtml(siteName)}</h1>
            <p style="margin:4px 0 0;color:#64748B;font-size:13px;">فاتورة طلب رسمية</p>
          </div>
        </div>
        <div style="text-align:left;">
          <div style="font-size:18px;font-weight:800;color:#14213D;">#${escapeHtml(order.orderNumber || order.id.slice(0, 8))}</div>
          <div style="font-size:13px;color:#64748B;">التاريخ: ${formatDateArabic(order.createdAt)}</div>
          <div style="font-size:13px;font-weight:700;color:#9E7312;">الحالة: ${st.label}</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;background:#FAF8F5;padding:14px;border-radius:12px;margin-bottom:20px;font-size:13px;">
        <div>
          <strong>بيانات العميل:</strong><br/>
          الاسم: ${escapeHtml(order.customer?.name || "—")}<br/>
          الهاتف: ${escapeHtml(order.customer?.phone || "—")}<br/>
          البريد: ${escapeHtml(order.userEmail || "—")}
        </div>
        <div>
          <strong>عنوان التوصيل:</strong><br/>
          ${escapeHtml(order.location?.address || order.customer?.address || "—")}<br/>
          ${order.location?.mapsUrl ? `الخريطة: ${escapeHtml(order.location.mapsUrl)}` : ""}
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
        <thead>
          <tr style="background:#14213D;color:#fff;">
            <th style="padding:10px;text-align:right;">المنتج</th>
            <th style="padding:10px;text-align:center;">الكمية</th>
            <th style="padding:10px;text-align:center;">سعر الوحدة</th>
            <th style="padding:10px;text-align:left;">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          ${(order.items || []).map((item) => `
            <tr style="border-bottom:1px solid #E2E8F0;">
              <td style="padding:10px;">${escapeHtml(item.title)}</td>
              <td style="padding:10px;text-align:center;">${item.qty || 1}</td>
              <td style="padding:10px;text-align:center;">${formatCurrency(item.unitPrice || 0, currency)}</td>
              <td style="padding:10px;text-align:left;font-weight:700;">${formatCurrency((item.unitPrice || 0) * (item.qty || 1), currency)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>

      <div style="text-align:left;font-size:14px;line-height:1.9;">
        <div>المجموع الفرعي: <strong>${formatCurrency(order.subtotal || order.total || 0, currency)}</strong></div>
        ${order.discount ? `<div>الخصم (${escapeHtml(order.couponCode || "")}): <strong>-${formatCurrency(order.discount, currency)}</strong></div>` : ""}
        ${order.shippingFee ? `<div>رسوم الشحن: <strong>${formatCurrency(order.shippingFee, currency)}</strong></div>` : ""}
        <div style="font-size:18px;color:#14213D;margin-top:6px;border-top:2px solid #E2E8F0;padding-top:8px;">
          الإجمالي المستحق: <strong>${formatCurrency(order.total || 0, currency)}</strong>
        </div>
      </div>
    </div>
  `;
}
