import {
  db, collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc,
  query, where, limit, writeBatch, runTransaction, serverTimestamp
} from "../core/firebase-client.js";
import {
  STOCK_MOVEMENT_TYPES, availableQty, isLowStock, applyStockMovement,
  DEFAULT_ACCOUNTING_ACCOUNTS, periodOf, validateAccountingEntry,
  royaltyDue, toCsv, normalizeEmail
} from "../core/catalog.js";
import { kontrolFeatureVisible, hiddenFeatureBanner } from "../core/features.js";
import {
  attendanceDocId, validateAttendance, attendanceSummary, validateLeaveRequest,
  inclusiveDays, eachDate, salaryDocId, salaryCalc, validateSalaryPayment,
  validateEmployee, duplicateEmployee, stockMovementSignError, validateReserved,
  chunk, validateAccountingAccount, summarizeEntriesByCurrency, validateTask,
  isTaskOverdue, taskSummary, reportSummary
} from "../core/enterprise.js";
import { can, isDeveloper, getAccessState, logAudit } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons, escapeHtml, safeNumber, showToast, confirmAction,
  openModal, closeModal, formatDateArabic, runButtonAction,
  warnLoadFailure
} from "../core/ui.js";

/**
 * النظام الداخلي للدار: مخزون + محاسبة + موظفون.
 * كل وحدة خلف مفتاحها (مطفأ افتراضياً) وصلاحياتها المستقلة معاً،
 * والمطور يراها دائماً للتجربة قبل الإظهار.
 * المجموعات: inventory_items / stock_movements / accounting_accounts /
 * accounting_entries / accounting_periods / employees / salary_payments.
 * حجز المخزون اليدوي متاح هنا؛ الحجز والقيود التلقائية من الطلبات تحتاج إنشاء الطلبات خادمياً
 * في الجسر (مرحلة لاحقة)؛ هنا الإدارة اليدوية الكاملة ونموذج البيانات.
 */
const TABS = [
  { id: "inventory", label: "المخزون", flag: "kontrol.inventory", perm: "inventory.view" },
  { id: "accounting", label: "المحاسبة", flag: "kontrol.accounting", perm: "accounting.view" },
  { id: "employees", label: "الموظفون", flag: "kontrol.employees", perm: "employees.view" },
  { id: "attendance", label: "الحضور والإجازات", flag: "kontrol.attendance", perm: "attendance.view" },
  { id: "tasks", label: "المهام والإشعارات", flag: "kontrol.tasks", perm: "tasks.view" },
  { id: "reports", label: "تقارير المؤسسة", flag: "kontrol.reports", perm: "reports.view" }
];

let state = {
  tab: "inventory",
  books: [], items: [], movements: [],
  accounts: [], entries: [], periods: [], orders: [],
  employees: [], attendance: [], leaves: [], tasks: [], month: new Date().toISOString().slice(0, 7),
  invFilter: "all", invSearch: "", empSearch: "", empFilter: "all",
  attMonth: new Date().toISOString().slice(0, 7), taskFilter: "all",
  repMonth: ""
};

function allowedTabs() {
  return TABS.filter((t) => kontrolFeatureVisible(t.flag) && can(t.perm));
}

export async function render(container, ctx = {}) {
  const allowed = allowedTabs();
  if (allowed.length === 0) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>النظام الداخلي غير مفعّل أو بلا صلاحية عرض.</p></div>`;
    refreshIcons(container);
    return;
  }
  if (ctx.initialTab && allowed.some((t) => t.id === ctx.initialTab)) state.tab = ctx.initialTab;
  if (!allowed.some((t) => t.id === state.tab)) state.tab = allowed[0].id;
  await loadTab();
  renderMain(container, ctx);
}

async function loadTab() {
  if (state.tab === "inventory") {
    const [bSnap, iSnap, mSnap] = await Promise.all([
      getDocs(query(collection(db, "books"), limit(300))).catch((e) => warnLoadFailure(e)),
      getDocs(query(collection(db, "inventory_items"), limit(500))).catch((e) => warnLoadFailure(e)),
      getDocs(query(collection(db, "stock_movements"), limit(200))).catch((e) => warnLoadFailure(e))
    ]);
    state.books = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.items = iSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.movements = mSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } else if (state.tab === "accounting") {
    const [aSnap, eSnap, pSnap, bSnap, oSnap] = await Promise.all([
      getDocs(query(collection(db, "accounting_accounts"), limit(200))).catch((e) => warnLoadFailure(e)),
      getDocs(query(collection(db, "accounting_entries"), limit(500))).catch((e) => warnLoadFailure(e)),
      getDocs(query(collection(db, "accounting_periods"), limit(120))).catch((e) => warnLoadFailure(e)),
      getDocs(query(collection(db, "books"), limit(300))).catch((e) => warnLoadFailure(e)),
      can("orders.view")
        ? getDocs(query(collection(db, "orders"), limit(200))).catch((e) => warnLoadFailure(e))
        : Promise.resolve({ docs: [] })
    ]);
    state.accounts = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.entries = eSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    state.periods = pSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.books = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.orders = oSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } else if (["attendance", "tasks"].includes(state.tab)) {
    await loadEnterprise();
  } else if (state.tab === "reports") {
    await loadReports();
  } else if (state.tab === "employees") {
    const snap = await getDocs(query(collection(db, "employees"), limit(300))).catch((e) => warnLoadFailure(e));
    state.employees = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  }
}

function renderMain(container, ctx) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.("");
  const tab = TABS.find((t) => t.id === state.tab);
  container.innerHTML = `
    ${hiddenFeatureBanner(tab.flag)}
    <div class="filter-pills-row">
      ${allowedTabs().map((t) => `
        <button type="button" class="filter-pill ${state.tab === t.id ? "active" : ""}" data-internal-tab="${t.id}">${t.label}</button>
      `).join("")}
    </div>
    ${state.tab === "inventory" ? renderInventory() : ""}
    ${state.tab === "accounting" ? renderAccounting() : ""}
    ${state.tab === "employees" ? renderEmployees() : ""}
    ${state.tab === "attendance" ? renderAttendance() : ""}
    ${state.tab === "tasks" ? renderTasks() : ""}
    ${state.tab === "reports" ? renderReports() : ""}
  `;
  container.querySelectorAll("[data-internal-tab]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.tab = btn.getAttribute("data-internal-tab");
      await loadTab();
      renderMain(container, ctx);
    });
  });
  if (state.tab === "inventory") bindInventory(container, ctx);
  if (state.tab === "accounting") bindAccounting(container, ctx);
  if (state.tab === "employees") bindEmployees(container, ctx);
  if (state.tab === "attendance") bindAttendance(container, ctx);
  if (state.tab === "tasks") bindTasks(container, ctx);
  if (state.tab === "reports") bindReports(container, ctx);
  refreshIcons(container);
}

function downloadCsv(filename, rows) {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  showToast(`تم تصدير الملف ${filename}.`, "success");
}

/* ============================================================================
 * 1. المخزون
 * ========================================================================== */

function inventoryRows() {
  const byId = new Map(state.items.map((i) => [i.id, i]));
  return state.books
    // مخزون ورقي فقط: الكتاب الإلكتروني وحده لا نسخ ورقية له أصلاً.
    .filter((b) => b.published !== false && b.availability !== "ebook_only")
    .map((b) => {
      const item = byId.get(b.id);
      return {
        book: b,
        item: item || null,
        // النسخ الحقيقية من سجل الجرد فقط. قيمة paperStock بحقل الكتاب
        // «معلنة» لا مجرودة (أغلبها 50 افتراضية زُرعت عند استيراد المدونة)
        // فلا تدخل أي إجمالي حتى يُنشأ سجل جرد فعلي للكتاب.
        onHand: item ? safeNumber(item.onHand) : 0,
        declaredStock: safeNumber(b.paperStock),
        reserved: item ? safeNumber(item.reserved) : 0,
        reorderLevel: item ? safeNumber(item.reorderLevel) : 0,
        initialized: Boolean(item)
      };
    })
    .sort((a, b) => (a.book.title || "").localeCompare(b.book.title || "", "ar"));
}

function renderInventory() {
  const rows = inventoryRows().filter((r) => {
    if (state.invFilter === "low" && !isLowStock(r)) return false;
    if (state.invFilter === "uninitialized" && r.initialized) return false;
    const q = state.invSearch.trim().toLowerCase();
    return !q || `${r.book.title || ""} ${r.book.authorName || ""}`.toLowerCase().includes(q);
  });
  const all = inventoryRows();
  const counted = all.filter((r) => r.initialized);
  const lowCount = counted.filter((r) => isLowStock(r)).length;
  const uninitCount = all.length - counted.length;
  const declaredUncounted = all.filter((r) => !r.initialized)
    .reduce((s, r) => s + r.declaredStock, 0);

  return `
    <div class="stat-grid">
      <div class="info-tile"><small>كتب ورقية منشورة</small><strong>${all.length}</strong></div>
      <div class="info-tile"><small>إجمالي النسخ المجرودة</small><strong>${counted.reduce((s, r) => s + r.onHand, 0)}</strong></div>
      <div class="info-tile"><small>قارب النفاد (من المجرود)</small><strong>${lowCount}</strong></div>
      <div class="info-tile"><small>بلا سجل جرد</small><strong>${uninitCount}</strong></div>
    </div>
    ${uninitCount > 0 ? `<div class="alert-box alert-warning" style="margin-bottom:12px;">
      ${uninitCount} كتاباً بلا سجل جرد بعد، فلا تُحسب نسخها في الإجمالي.
      مجموع «المخزون المعلن» بحقولها ${declaredUncounted} نسخة، وأغلبه قيمة
      افتراضية (50 لكل كتاب) زُرعت عند استيراد المدونة وليست جرداً فعلياً؛
      الرقم الحقيقي يظهر بعد إدخال الجرد بحركة مخزون لكل كتاب.
    </div>` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      ${can("inventory.adjust") && uninitCount > 0
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-inv-init"><i data-lucide="database-zap"></i><span>إنشاء سجلات جرد فارغة (${uninitCount})</span></button>` : ""}
      ${can("inventory.export")
        ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-inv-export"><i data-lucide="download"></i><span>تصدير CSV</span></button>` : ""}
    </div>
    <div class="filter-pills-row">
      ${[["all", "الكل"], ["low", "قارب النفاد"], ["uninitialized", "بلا سجل"]]
        .map(([id, label]) => `<button type="button" class="filter-pill ${state.invFilter === id ? "active" : ""}" data-inv-filter="${id}">${label}</button>`).join("")}
    </div>
    <div class="form-group" style="margin-bottom:12px;">
      <input type="search" id="inv-search" class="form-control" placeholder="ابحث بعنوان الكتاب أو المؤلف..."
        value="${escapeHtml(state.invSearch)}" />
    </div>
    <section class="glass-card section-card">
      <div class="data-table-wrap"><table class="data-table data-table-responsive inv-table">
        <thead><tr><th>الكتاب</th><th>المتوفر</th><th>محجوز</th><th>قابل للبيع</th><th>حد التنبيه</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td class="cell-primary" data-label="الكتاب"><strong>${escapeHtml(r.book.title || "كتاب")}</strong><br><small class="text-muted">${escapeHtml(r.book.authorName || "")}${r.initialized ? "" : " • بلا جرد"}</small></td>
              ${r.initialized ? `
              <td data-label="المتوفر">${r.onHand} ${isLowStock(r) ? `<span class="badge badge-danger">منخفض</span>` : ""}</td>
              <td data-label="محجوز">${r.reserved}</td>
              <td data-label="قابل للبيع">${availableQty(r)}</td>
              ` : `
              <td class="cell-wide" data-label="المتوفر">بلا جرد بعد <small class="text-muted">(معلن بالكتاب: ${r.declaredStock} — غير مجرود)</small></td>
              <td data-label="محجوز">—</td>
              <td data-label="قابل للبيع">—</td>
              `}
              <td data-label="حد التنبيه">${r.reorderLevel || "—"}</td>
              <td class="cell-actions" data-label="إجراءات">
                <div class="table-actions">
                  ${can("inventory.receive") || can("inventory.adjust")
                    ? `<button type="button" class="btn btn-ghost btn-sm" data-inv-move="${escapeHtml(r.book.id)}">حركة</button>` : ""}
                  <button type="button" class="btn btn-ghost btn-sm" data-inv-history="${escapeHtml(r.book.id)}">السجل</button>
                </div>
              </td>
            </tr>`).join("") || `<tr><td colspan="6" class="table-empty-cell text-muted">لا نتائج.</td></tr>`}
        </tbody>
      </table></div>
    </section>
  `;
}

function bindInventory(container, ctx) {
  container.querySelectorAll("[data-inv-filter]").forEach((btn) => {
    btn.addEventListener("click", () => { state.invFilter = btn.getAttribute("data-inv-filter"); renderMain(container, ctx); });
  });
  container.querySelector("#inv-search")?.addEventListener("input", (e) => {
    state.invSearch = e.target.value;
    const pos = e.target.selectionStart;
    renderMain(container, ctx);
    const input = container.querySelector("#inv-search");
    input?.focus();
    input?.setSelectionRange(pos, pos);
  });

  container.querySelector("#btn-inv-init")?.addEventListener("click", async () => {
    const missing = inventoryRows().filter((r) => !r.initialized);
    const ok = await confirmAction({
      title: "إنشاء سجلات جرد فارغة",
      message: `إنشاء سجل جرد يبدأ من صفر لـ ${missing.length} كتاباً؟ لا تُنسخ قيمة «المخزون المعلن» بحقل الكتاب (أغلبها 50 افتراضية من الاستيراد) ولا يُمس أي سجل موجود؛ أدخل الجرد الفعلي بعدها بحركة استلام لكل كتاب.`
    });
    if (!ok) return;
    try {
      for (const part of chunk(missing, 400)) {
        const batch = writeBatch(db);
        for (const r of part) {
          batch.set(doc(db, "inventory_items", r.book.id), {
            bookId: r.book.id, bookTitle: r.book.title || "", authorName: r.book.authorName || "",
            onHand: 0, reserved: 0, reorderLevel: 5,
            location: "", costPrice: 0, updatedAt: serverTimestamp()
          });
        }
        await batch.commit();
      }
      await logAudit("init_inventory", "inventory", "", `إنشاء سجلات جرد فارغة لـ ${missing.length} كتاباً (تبدأ من صفر)`);
      showToast("أُنشئت سجلات الجرد الفارغة؛ أدخل الجرد الفعلي بحركات الاستلام.", "success");
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذرت تهيئة المخزون.", "danger");
    }
  });

  container.querySelector("#btn-inv-export")?.addEventListener("click", () => {
    downloadCsv("inventory.csv", [
      ["الكتاب", "المؤلف", "حالة الجرد", "المتوفر المجرود", "محجوز", "قابل للبيع", "حد التنبيه", "المخزون المعلن بحقل الكتاب (غير مجرود)"],
      ...inventoryRows().map((r) => [r.book.title || "", r.book.authorName || "", r.initialized ? "مجرود" : "بلا جرد", r.initialized ? r.onHand : "", r.initialized ? r.reserved : "", r.initialized ? availableQty(r) : "", r.reorderLevel, r.declaredStock])
    ]);
  });

  container.querySelectorAll("[data-inv-move]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const row = inventoryRows().find((r) => r.book.id === btn.getAttribute("data-inv-move"));
      if (row) openMovementModal(row, container, ctx);
    });
  });
  container.querySelectorAll("[data-inv-history]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const bookId = btn.getAttribute("data-inv-history");
      const book = state.books.find((b) => b.id === bookId);
      const moves = state.movements.filter((m) => m.bookId === bookId);
      openModal({
        title: `سجل حركات «${book?.title || "كتاب"}»`,
        icon: "history",
        bodyHtml: moves.length === 0
          ? `<p class="text-muted">لا حركات مسجلة بعد. الحركات سجل لا يُعدَّل؛ التصحيح بحركة عكسية.</p>`
          : `<div class="data-table-wrap"><table class="data-table data-table-responsive">
              <thead><tr><th>التاريخ</th><th>النوع</th><th>الكمية</th><th>ملاحظة</th><th>بواسطة</th></tr></thead>
              <tbody>${moves.map((m) => `
                <tr><td class="cell-primary" data-label="التاريخ">${formatDateArabic(m.createdAt)}</td>
                <td data-label="النوع">${STOCK_MOVEMENT_TYPES[m.type] || escapeHtml(m.type || "")}</td>
                <td data-label="الكمية">${safeNumber(m.qty) > 0 ? "+" : ""}${safeNumber(m.qty)}</td>
                <td class="cell-wide" data-label="ملاحظة">${escapeHtml(m.note || "—")}</td>
                <td class="cell-wide" data-label="بواسطة">${escapeHtml(m.actorEmail || "—")}</td></tr>`).join("")}
              </tbody></table></div>`,
        footerHtml: `<button type="button" class="btn btn-ghost" id="btn-hist-close">إغلاق</button>`
      });
      document.getElementById("btn-hist-close")?.addEventListener("click", closeModal);
    });
  });
}

function openMovementModal(row, container, ctx) {
  openModal({
    title: `حركة مخزون: ${row.book.title || "كتاب"}`,
    icon: "package",
    bodyHtml: `
      <p class="form-hint" style="margin-bottom:10px;">${row.initialized
        ? `المتوفر المجرود حالياً ${row.onHand} نسخة.`
        : `لا سجل جرد لهذا الكتاب بعد؛ تبدأ الحركة من صفر. «المخزون المعلن» بحقل الكتاب ${row.declaredStock} نسخة (غالباً افتراضي من الاستيراد) ولا يُعتمد جرداً.`}</p>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">نوع الحركة</label>
          <select id="mv-type" class="form-control">
            ${Object.entries(STOCK_MOVEMENT_TYPES).map(([id, label]) => `<option value="${id}">${label}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">الكمية (موجبة دخول، سالبة خروج)</label>
          <input type="number" id="mv-qty" class="form-control" step="1" placeholder="مثال: 50 أو -3" />
        </div>
        <div class="form-group">
          <label class="form-label">حد تنبيه النفاد</label>
          <input type="number" id="mv-reorder" class="form-control" min="0" step="1" value="${row.reorderLevel || 5}" />
        </div>
        <div class="form-group">
          <label class="form-label">المحجوز بعد الحركة (لطلبات مؤكدة)</label>
          <input type="number" id="mv-reserved" class="form-control" min="0" step="1" value="${row.reserved}"
            ${can("inventory.adjust") ? "" : "disabled"} />
        </div>
        <div class="form-group">
          <label class="form-label">مكان التخزين</label>
          <input type="text" id="mv-location" class="form-control" value="${escapeHtml(row.item?.location || "")}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">ملاحظة</label>
          <input type="text" id="mv-note" class="form-control" placeholder="مثال: دفعة طبعة ثانية من المطبعة" />
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-mv-cancel">تراجع</button>
      <button type="button" class="btn btn-primary" id="btn-mv-save"><i data-lucide="save"></i><span>تسجيل الحركة</span></button>
    `
  });

  document.getElementById("btn-mv-cancel")?.addEventListener("click", closeModal);
  document.getElementById("btn-mv-save")?.addEventListener("click", async () => {
    const type = document.getElementById("mv-type").value;
    if (type === "receive" && !can("inventory.receive")) return showToast("لا صلاحية استلام.", "warning");
    if (type !== "receive" && !can("inventory.adjust")) return showToast("لا صلاحية تسوية مخزون.", "warning");
    const qty = Number(document.getElementById("mv-qty").value);
    const signError = stockMovementSignError(type, qty);
    if (signError) return showToast(signError, "warning");
    const result = applyStockMovement({ onHand: row.onHand }, qty);
    if (result.error) return showToast(result.error, "warning");
    const reserved = can("inventory.adjust")
      ? Number(document.getElementById("mv-reserved").value || 0) : row.reserved;
    const reservedError = validateReserved(result.onHand, reserved);
    if (reservedError) return showToast(reservedError, "warning");
    const actor = getAccessState();
    try {
      const itemRef = doc(db, "inventory_items", row.book.id);
      const moveRef = doc(collection(db, "stock_movements"));
      const reorderLevel = Math.max(0, safeNumber(document.getElementById("mv-reorder").value, 5));
      const location = document.getElementById("mv-location").value.trim();
      const note = document.getElementById("mv-note").value.trim();
      const wantedReserved = can("inventory.adjust")
        ? Number(document.getElementById("mv-reserved").value || 0) : null;

      // معاملة ذرية: إعادة قراءة onHand الحية قبل تعديل المخزون لمنع السباقات
      await runTransaction(db, async (tx) => {
        const liveSnap = await tx.get(itemRef);
        const liveData = liveSnap.exists() ? liveSnap.data() : {};
        const liveOnHand = liveSnap.exists() ? safeNumber(liveData.onHand) : 0;
        const liveReserved = liveSnap.exists() ? safeNumber(liveData.reserved) : 0;
        const txResult = applyStockMovement({ onHand: liveOnHand }, qty);
        if (txResult.error) throw new Error(txResult.error);
        const nextReserved = wantedReserved !== null ? wantedReserved : liveReserved;
        const txResErr = validateReserved(txResult.onHand, nextReserved);
        if (txResErr) throw new Error(txResErr);

        tx.set(itemRef, {
          bookId: row.book.id, bookTitle: row.book.title || "", authorName: row.book.authorName || "",
          onHand: txResult.onHand, reserved: nextReserved,
          reorderLevel, location,
          costPrice: safeNumber(liveData.costPrice ?? row.item?.costPrice),
          updatedAt: serverTimestamp()
        }, { merge: true });
        tx.set(moveRef, {
          bookId: row.book.id, bookTitle: row.book.title || "", type, qty,
          refType: "manual", refId: "", note,
          actorEmail: actor.email, createdAt: serverTimestamp()
        });
      });
      await logAudit("stock_movement", "inventory", row.book.id,
        `${STOCK_MOVEMENT_TYPES[type]} ${qty > 0 ? "+" : ""}${qty} ل«${row.book.title}»`);
      closeModal();
      showToast("سُجّلت الحركة.", "success");
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر تسجيل الحركة.", "danger");
    }
  });
}

/* ============================================================================
 * 2. المحاسبة
 * ========================================================================== */

function accountName(code) {
  return state.accounts.find((a) => a.code === code)?.name ||
    DEFAULT_ACCOUNTING_ACCOUNTS.find((a) => a.code === code)?.name || code;
}

function monthEntries() {
  return state.entries.filter((e) => periodOf(e.date) === state.month);
}

function periodLocked(period) {
  return state.periods.some((p) => p.id === period && p.locked === true);
}

/** مستحقات المؤلفين من طلبات محملة ونسبة royaltyPercent على الكتاب إن وجدت. */
function royaltyReport() {
  const byBook = new Map(state.books.map((b) => [b.id, b]));
  const dues = new Map();
  for (const order of state.orders) {
    if (["cancelled", "canceled", "rejected"].includes(String(order.status || "").toLowerCase())) continue;
    for (const line of order.items || order.lines || []) {
      const book = byBook.get(line.bookId || line.id);
      if (!book) continue;
      const pct = safeNumber(book.royaltyPercent);
      if (pct <= 0) continue;
      // بنود الطلب تحفظ unitPrice والكتب تحفظ paperPrice (مع توافق خلفي مع price)
      const unitPrice = safeNumber(line.unitPrice ?? line.price ?? book.paperPrice ?? book.price);
      const sales = unitPrice * Math.max(1, safeNumber(line.qty ?? line.quantity, 1));
      const key = book.authorName || "مؤلف";
      dues.set(key, (dues.get(key) || 0) + royaltyDue(sales, pct));
    }
  }
  return [...dues.entries()].map(([author, due]) => ({ author, due })).sort((a, b) => b.due - a.due);
}

function renderAccounting() {
  const entries = monthEntries();
  const byCurrency = summarizeEntriesByCurrency(entries);
  const currency = AppStore.publicSettings.currency || "ج.م";
  const locked = periodLocked(state.month);
  const royalties = can("accounting.view_reports") ? royaltyReport() : [];

  return `
    <div class="alert-box alert-info" style="margin-bottom:12px;">
      محاسبة مبسطة لإدارة الدار وتقاريرها، ليست محاسبة ضريبية رسمية؛ تُصدَّر للمحاسب.
      العملة المعروضة من إعدادات المتجر (${escapeHtml(currency)}) وقرار عملة المحاسبة وعمولة المؤلفين بانتظار أحمد.
    </div>
    <div class="toolbar-filter-row">
      <div class="form-group">
        <label class="form-label">الشهر</label>
        <input type="month" id="acc-month" class="form-control" value="${escapeHtml(state.month)}" />
      </div>
      ${can("accounting.create_entry")
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-acc-new"><i data-lucide="plus"></i><span>قيد جديد</span></button>` : ""}
      ${state.accounts.length === 0 && (can("accounting.create_entry") || can("accounting.manage_accounts"))
        ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-acc-seed"><i data-lucide="list-tree"></i><span>تهيئة شجرة الحسابات</span></button>` : ""}
      ${can("accounting.export")
        ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-acc-export"><i data-lucide="download"></i><span>تصدير الشهر CSV</span></button>` : ""}
      ${can("accounting.close_period")
        ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-acc-close-period">
             <i data-lucide="${locked ? "lock-open" : "lock"}"></i><span>${locked ? "فتح الفترة" : "إقفال الفترة"}</span></button>` : ""}
      ${locked ? `<span class="badge badge-warning">فترة مقفلة</span>` : ""}
    </div>
    ${byCurrency.length === 0
      ? `<div class="stat-grid"><div class="info-tile"><small>قيود الشهر</small><strong>0</strong></div></div>`
      : byCurrency.map((c) => `
    <div class="stat-grid">
      <div class="info-tile"><small>دخل الشهر (${escapeHtml(c.currency)})</small><strong>${c.income.toLocaleString("en-US")}</strong></div>
      <div class="info-tile"><small>مصروف الشهر (${escapeHtml(c.currency)})</small><strong>${c.expense.toLocaleString("en-US")}</strong></div>
      <div class="info-tile"><small>الصافي (${escapeHtml(c.currency)})</small><strong>${c.net.toLocaleString("en-US")}</strong></div>
      <div class="info-tile"><small>قيود (${escapeHtml(c.currency)})</small><strong>${c.count}</strong></div>
    </div>`).join("")}
    <section class="glass-card section-card" style="margin-bottom:14px;">
      <div class="data-table-wrap"><table class="data-table data-table-responsive">
        <thead><tr><th>التاريخ</th><th>الحساب</th><th>النوع</th><th>المبلغ</th><th>ملاحظة</th><th>بواسطة</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${entries.map((e) => {
            const canAct = can("accounting.edit_entry") && (!locked || isDeveloper());
            return `
            <tr>
              <td data-label="التاريخ">${escapeHtml(e.date || "")}</td>
              <td class="cell-primary" data-label="الحساب"><strong>${escapeHtml(accountName(e.accountCode))}</strong></td>
              <td data-label="النوع"><span class="badge ${e.type === "income" ? "badge-success" : e.type === "expense" ? "badge-danger" : "badge-neutral"}">
                ${e.type === "income" ? "دخل" : e.type === "expense" ? "مصروف" : "تحويل"}</span></td>
              <td data-label="المبلغ">${safeNumber(e.amount).toLocaleString("en-US")} ${escapeHtml(e.currency || currency)}</td>
              <td class="cell-wide" data-label="ملاحظة">${escapeHtml(e.note || "—")}</td>
              <td class="cell-wide" data-label="بواسطة">${escapeHtml(e.actorEmail || "—")}</td>
              <td class="cell-actions${canAct ? "" : " is-empty"}" data-label="إجراءات">${canAct
                ? `<div class="table-actions">
                    <button type="button" class="btn btn-ghost btn-sm" data-acc-edit="${escapeHtml(e.id)}">تعديل</button>
                    <button type="button" class="icon-only-btn" style="color:var(--danger);" data-acc-del="${escapeHtml(e.id)}" aria-label="حذف القيد"><i data-lucide="trash-2"></i></button>
                  </div>` : ""}</td>
            </tr>`;
          }).join("") || `<tr><td colspan="7" class="table-empty-cell text-muted">لا قيود في هذا الشهر.</td></tr>`}
        </tbody>
      </table></div>
    </section>
    <section class="glass-card section-card" style="margin-bottom:14px;">
      <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
        <h3 class="section-title"><i data-lucide="list-tree"></i><span>شجرة الحسابات (${state.accounts.length || DEFAULT_ACCOUNTING_ACCOUNTS.length})</span></h3>
        ${can("accounting.manage_accounts")
          ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-acc-account-new"><i data-lucide="plus"></i><span>حساب جديد</span></button>` : ""}
      </div>
      ${state.accounts.length === 0
        ? `<p class="text-muted">لم تُهيَّأ الشجرة بعد؛ القيود تستخدم الحسابات الجاهزة افتراضياً حتى التهيئة.</p>`
        : `<div class="data-table-wrap"><table class="data-table data-table-responsive">
            <thead><tr><th>الرمز</th><th>الحساب</th><th>النوع</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>${[...state.accounts].sort((a, b) => String(a.code).localeCompare(String(b.code))).map((a) => {
              const canEditAcc = can("accounting.manage_accounts");
              return `
              <tr><td data-label="الرمز" dir="ltr">${escapeHtml(a.code)}</td>
              <td class="cell-primary" data-label="الحساب"><strong>${escapeHtml(a.name || "")}</strong></td>
              <td data-label="النوع">${{ income: "دخل", expense: "مصروف", asset: "أصل", liability: "التزام" }[a.type] || escapeHtml(a.type || "")}</td>
              <td data-label="الحالة">${a.active === false ? "معطّل" : "نشط"}</td>
              <td class="cell-actions${canEditAcc ? "" : " is-empty"}" data-label="إجراءات">${canEditAcc ? `<div class="table-actions"><button type="button" class="btn btn-ghost btn-sm" data-acc-account-edit="${escapeHtml(a.code)}">تعديل</button></div>` : ""}</td></tr>`;
            }).join("")}
            </tbody></table></div>`}
    </section>
    ${can("accounting.view_reports") ? `
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:10px;"><i data-lucide="feather"></i><span>مستحقات المؤلفين التقديرية</span></h3>
        ${royalties.length === 0
          ? `<p class="text-muted">تظهر هنا متى حُددت نسبة عمولة (royaltyPercent) على الكتب ووُجدت طلبات عليها. النسبة الافتراضية قرار أحمد لم يُحسم بعد.</p>`
          : `<div class="data-table-wrap"><table class="data-table data-table-compact">
              <thead><tr><th>المؤلف</th><th>المستحق التقديري</th></tr></thead>
              <tbody>${royalties.map((r) => `<tr><td>${escapeHtml(r.author)}</td><td>${r.due.toLocaleString("en-US")} ${escapeHtml(currency)}</td></tr>`).join("")}</tbody>
            </table></div>`}
      </section>` : ""}
  `;
}

function bindAccounting(container, ctx) {
  container.querySelector("#acc-month")?.addEventListener("change", (e) => {
    if (e.target.value) { state.month = e.target.value; renderMain(container, ctx); }
  });

  container.querySelector("#btn-acc-seed")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "تهيئة شجرة الحسابات",
      message: `إنشاء ${DEFAULT_ACCOUNTING_ACCOUNTS.length} حساباً جاهزاً لدار نشر (مبيعات، طباعة، رواتب، عمولات...)؟ قابلة للتعديل لاحقاً.`
    });
    if (!ok) return;
    try {
      const batch = writeBatch(db);
      for (const a of DEFAULT_ACCOUNTING_ACCOUNTS) {
        batch.set(doc(db, "accounting_accounts", a.code), { ...a, active: true, updatedAt: serverTimestamp() }, { merge: true });
      }
      await batch.commit();
      await logAudit("seed_accounting_accounts", "accounting", "", "تهيئة شجرة حسابات الدار");
      showToast("هُيّئت شجرة الحسابات.", "success");
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذرت التهيئة.", "danger");
    }
  });

  container.querySelector("#btn-acc-new")?.addEventListener("click", () => openEntryModal(container, ctx));

  container.querySelector("#btn-acc-export")?.addEventListener("click", () => {
    downloadCsv(`accounting-${state.month}.csv`, [
      ["التاريخ", "الحساب", "النوع", "المبلغ", "العملة", "ملاحظة", "بواسطة"],
      ...monthEntries().map((e) => [e.date, accountName(e.accountCode), e.type, safeNumber(e.amount), e.currency || "", e.note || "", e.actorEmail || ""])
    ]);
  });

  container.querySelector("#btn-acc-close-period")?.addEventListener("click", async () => {
    const locked = periodLocked(state.month);
    if (locked && !isDeveloper()) return showToast("فتح فترة مقفلة للمطور وحده.", "warning");
    const ok = await confirmAction({
      title: locked ? "فتح الفترة" : "إقفال الفترة",
      message: locked
        ? `فتح فترة ${state.month} للتعديل مجدداً؟`
        : `إقفال فترة ${state.month}؟ لن تُعدَّل قيودها بعدها إلا من المطور.`,
      danger: !locked
    });
    if (!ok) return;
    try {
      await setDoc(doc(db, "accounting_periods", state.month), {
        period: state.month, locked: !locked,
        updatedBy: getAccessState().email, updatedAt: serverTimestamp()
      }, { merge: true });
      await logAudit(locked ? "open_period" : "close_period", "accounting", state.month,
        `${locked ? "فتح" : "إقفال"} فترة ${state.month}`);
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر تغيير حالة الفترة.", "danger");
    }
  });

  container.querySelectorAll("[data-acc-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = state.entries.find((e) => e.id === btn.getAttribute("data-acc-edit"));
      if (entry) openEntryModal(container, ctx, entry);
    });
  });
  container.querySelector("#btn-acc-account-new")?.addEventListener("click", () =>
    openAccountModal(container, ctx, null));
  container.querySelectorAll("[data-acc-account-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const account = state.accounts.find((a) => a.code === btn.getAttribute("data-acc-account-edit"));
      if (account) openAccountModal(container, ctx, account);
    });
  });

  container.querySelectorAll("[data-acc-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const entry = state.entries.find((e) => e.id === btn.getAttribute("data-acc-del"));
      const ok = await confirmAction({
        title: "حذف قيد",
        message: `حذف قيد ${accountName(entry?.accountCode)} بمبلغ ${safeNumber(entry?.amount)}؟`,
        danger: true
      });
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "accounting_entries", entry.id));
        await logAudit("delete_entry", "accounting", entry.id,
          `حذف قيد ${accountName(entry.accountCode)} ${safeNumber(entry.amount)}`);
        await loadTab();
        renderMain(container, ctx);
      } catch (err) {
        showToast(err?.message || "تعذر حذف القيد.", "danger");
      }
    });
  });
}

function openAccountModal(container, ctx, account) {
  const isNew = !account;
  openModal({
    title: isNew ? "حساب محاسبي جديد" : `حساب ${account.name || account.code}`,
    icon: "list-tree",
    bodyHtml: `<div class="form-grid">
      <div class="form-group"><label class="form-label">الرمز (إنجليزي، ثابت بعد الإنشاء)</label>
        <input id="ac-code" class="form-control ltr-text" dir="ltr" value="${escapeHtml(account?.code || "")}" ${isNew ? "" : "readonly"} placeholder="printing_yemen" /></div>
      <div class="form-group"><label class="form-label">الاسم *</label>
        <input id="ac-name" class="form-control" value="${escapeHtml(account?.name || "")}" /></div>
      <div class="form-group"><label class="form-label">النوع</label>
        <select id="ac-type" class="form-control">
          ${[["income", "دخل"], ["expense", "مصروف"], ["asset", "أصل"], ["liability", "التزام"]]
            .map(([v, l]) => `<option value="${v}" ${account?.type === v ? "selected" : ""}>${l}</option>`).join("")}
        </select></div>
      <div class="form-group"><label class="form-label">الحالة</label>
        <select id="ac-active" class="form-control">
          <option value="true" ${account?.active !== false ? "selected" : ""}>نشط</option>
          <option value="false" ${account?.active === false ? "selected" : ""}>معطّل (يختفي من القيود الجديدة)</option>
        </select></div></div>`,
    footerHtml: `<button type="button" class="btn btn-ghost" id="btn-ac-cancel">تراجع</button>
      <button type="button" class="btn btn-primary" id="btn-ac-save"><i data-lucide="save"></i><span>حفظ الحساب</span></button>`
  });
  document.getElementById("btn-ac-cancel")?.addEventListener("click", closeModal);
  document.getElementById("btn-ac-save")?.addEventListener("click", async () => {
    if (!can("accounting.manage_accounts")) return showToast("لا صلاحية إدارة شجرة الحسابات.", "warning");
    const data = {
      code: document.getElementById("ac-code").value.trim().toLowerCase(),
      name: document.getElementById("ac-name").value.trim(),
      type: document.getElementById("ac-type").value,
      active: document.getElementById("ac-active").value === "true"
    };
    const errors = validateAccountingAccount(data);
    if (errors.length) return showToast(errors[0], "warning");
    if (isNew && state.accounts.some((a) => a.code === data.code)) {
      return showToast("رمز الحساب مستخدم أصلاً.", "warning");
    }
    try {
      await setDoc(doc(db, "accounting_accounts", data.code),
        { ...data, updatedAt: serverTimestamp() }, { merge: true });
      await logAudit(isNew ? "create_account" : "update_account", "accounting", data.code,
        `${isNew ? "إنشاء" : "تعديل"} حساب ${data.name} (${data.code})`);
      closeModal();
      showToast("حُفظ الحساب.", "success");
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر حفظ الحساب.", "danger");
    }
  });
}

function openEntryModal(container, ctx, entry = null) {
  const allAccounts = state.accounts.length ? state.accounts : DEFAULT_ACCOUNTING_ACCOUNTS;
  const accounts = allAccounts.filter((a) => a.active !== false || a.code === entry?.accountCode);
  const currency = AppStore.publicSettings.currency || "ج.م";
  openModal({
    title: entry ? "تعديل قيد محاسبي" : "قيد محاسبي جديد",
    icon: "calculator",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">النوع</label>
          <select id="en-type" class="form-control">
            ${[["income", "دخل"], ["expense", "مصروف"], ["transfer", "تحويل"]]
              .map(([v, l]) => `<option value="${v}" ${entry?.type === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">الحساب</label>
          <select id="en-account" class="form-control">
            ${accounts.map((a) => `<option value="${escapeHtml(a.code)}" ${entry?.accountCode === a.code ? "selected" : ""}>${escapeHtml(a.name)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">المبلغ</label>
          <input type="number" id="en-amount" class="form-control" min="0" step="0.01" value="${entry ? safeNumber(entry.amount) : ""}" />
        </div>
        <div class="form-group">
          <label class="form-label">العملة</label>
          <input type="text" id="en-currency" class="form-control" value="${escapeHtml(entry?.currency || currency)}" />
        </div>
        <div class="form-group">
          <label class="form-label">التاريخ</label>
          <input type="date" id="en-date" class="form-control" value="${escapeHtml(entry?.date || new Date().toISOString().slice(0, 10))}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">ملاحظة</label>
          <input type="text" id="en-note" class="form-control" value="${escapeHtml(entry?.note || "")}" placeholder="مثال: دفعة طباعة رواية... / مبيعات معرض..." />
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-en-cancel">تراجع</button>
      <button type="button" class="btn btn-primary" id="btn-en-save"><i data-lucide="save"></i><span>حفظ القيد</span></button>
    `
  });
  document.getElementById("btn-en-cancel")?.addEventListener("click", closeModal);
  document.getElementById("btn-en-save")?.addEventListener("click", async () => {
    const data = {
      type: document.getElementById("en-type").value,
      accountCode: document.getElementById("en-account").value,
      amount: Number(document.getElementById("en-amount").value),
      currency: document.getElementById("en-currency").value.trim() || currency,
      date: document.getElementById("en-date").value,
      note: document.getElementById("en-note").value.trim()
    };
    const errors = validateAccountingEntry(data);
    if (errors.length) return showToast(errors[0], "warning");
    if (entry && !can("accounting.edit_entry")) return showToast("لا صلاحية تعديل القيود.", "warning");
    if (!entry && !can("accounting.create_entry")) return showToast("لا صلاحية إنشاء قيود.", "warning");
    if ((periodLocked(periodOf(data.date)) ||
        (entry && periodLocked(periodOf(entry.date)))) && !isDeveloper()) {
      return showToast("هذه الفترة مقفلة؛ القيد فيها للمطور وحده.", "warning");
    }
    try {
      let refId = entry?.id;
      if (entry) {
        await updateDoc(doc(db, "accounting_entries", entry.id), {
          ...data, period: periodOf(data.date),
          editedBy: getAccessState().email, updatedAt: serverTimestamp()
        });
      } else {
        const ref = await addDoc(collection(db, "accounting_entries"), {
          ...data, period: periodOf(data.date), refType: "manual", refId: "",
          actorEmail: getAccessState().email, createdAt: serverTimestamp()
        });
        refId = ref.id;
      }
      await logAudit(entry ? "edit_entry" : "create_entry", "accounting", refId,
        `${entry ? "تعديل" : "قيد"} ${data.type === "income" ? "دخل" : data.type === "expense" ? "مصروف" : "تحويل"} ${accountName(data.accountCode)} ${data.amount} ${data.currency}`);
      closeModal();
      showToast("حُفظ القيد.", "success");
      state.month = periodOf(data.date) || state.month;
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر حفظ القيد.", "danger");
    }
  });
}

/* ============================================================================
 * 3. الموظفون (بيانات ورواتب؛ منفصلة تماماً عن صلاحيات الدخول)
 * ========================================================================== */

const EMPLOYEE_STATUSES = { active: "نشط", leave: "إجازة", ended: "منتهي" };

function filteredEmployees() {
  const q = state.empSearch.trim().toLowerCase();
  return state.employees.filter((e) =>
    (state.empFilter === "all" || (e.status || "active") === state.empFilter) &&
    (!q || `${e.name || ""} ${e.jobTitle || ""} ${e.email || ""} ${e.accessEmail || ""}`.toLowerCase().includes(q)));
}

function renderEmployees() {
  const list = filteredEmployees();
  return `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      ${can("employees.create")
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-emp-new"><i data-lucide="user-plus"></i><span>موظف جديد</span></button>` : ""}
      ${can("employees.export")
        ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-emp-export"><i data-lucide="download"></i><span>تصدير CSV</span></button>` : ""}
    </div>
    <div class="filter-pills-row">
      ${[["all", "الكل"], ["active", "نشط"], ["leave", "إجازة"], ["ended", "منتهي"]]
        .map(([id, label]) => `<button type="button" class="filter-pill ${state.empFilter === id ? "active" : ""}" data-emp-filter="${id}">${label}</button>`).join("")}
    </div>
    <div class="form-group" style="margin-bottom:12px;">
      <input type="search" id="emp-search" class="form-control" placeholder="ابحث بالاسم أو المسمى أو البريد..."
        value="${escapeHtml(state.empSearch)}" />
    </div>
    <div class="alert-box alert-info" style="margin-bottom:12px;">
      بيانات الموظف هنا لا تمنح أي دخول للكنترول؛ الدخول يُمنح بالبريد من شاشة «الصلاحيات» وحدها.
    </div>
    ${list.length === 0
      ? `<div class="glass-card empty-state"><i data-lucide="users"></i><p>${state.employees.length ? "لا نتائج مطابقة." : "لا موظفون مسجلون بعد."}</p></div>`
      : `<div class="entity-cards-list">
          ${list.map((e) => `
            <article class="glass-card slim-card" data-open-emp="${escapeHtml(e.id)}">
              <div class="slim-thumb circle">${escapeHtml((e.name || "م").charAt(0))}</div>
              <div class="slim-body">
                <div class="slim-title">${escapeHtml(e.name || "موظف")}</div>
                <div class="slim-sub">${escapeHtml(e.jobTitle || "")}${e.phone ? ` • ${escapeHtml(e.phone)}` : ""}</div>
                <div class="slim-meta">
                  <span class="badge ${e.status === "ended" ? "badge-danger" : e.status === "leave" ? "badge-warning" : "badge-success"}">
                    ${EMPLOYEE_STATUSES[e.status] || "نشط"}</span>
                  ${safeNumber(e.baseSalary) > 0 ? `<span class="badge badge-neutral">الراتب ${safeNumber(e.baseSalary).toLocaleString("en-US")}</span>` : ""}
                  ${e.accessEmail ? `<span class="badge badge-brand">له دخول كنترول</span>` : ""}${e.gender ? `<span class="badge badge-neutral">${e.gender === "female" ? "أنثى" : "ذكر"}</span>` : ""}
                </div>
              </div>
              <i data-lucide="chevron-left" class="slim-chevron"></i>
            </article>`).join("")}
        </div>`}
  `;
}

function bindEmployees(container, ctx) {
  container.querySelector("#btn-emp-new")?.addEventListener("click", () => openEmployeeModal(null, container, ctx));
  container.querySelectorAll("[data-emp-filter]").forEach((btn) => {
    btn.addEventListener("click", () => { state.empFilter = btn.getAttribute("data-emp-filter"); renderMain(container, ctx); });
  });
  container.querySelector("#emp-search")?.addEventListener("input", (e) => {
    state.empSearch = e.target.value;
    const pos = e.target.selectionStart;
    renderMain(container, ctx);
    const input = container.querySelector("#emp-search");
    input?.focus();
    input?.setSelectionRange(pos, pos);
  });
  container.querySelector("#btn-emp-export")?.addEventListener("click", () => {
    downloadCsv("employees.csv", [
      ["الاسم", "المسمى", "الحالة", "الهاتف", "البريد", "بريد الدخول", "تاريخ التعيين", "الراتب الأساسي"],
      ...filteredEmployees().map((e) => [e.name || "", e.jobTitle || "",
        EMPLOYEE_STATUSES[e.status] || "نشط", e.phone || "", e.email || "",
        e.accessEmail || "", e.hiredAt || "", safeNumber(e.baseSalary)])
    ]);
  });
  container.querySelectorAll("[data-open-emp]").forEach((card) => {
    card.addEventListener("click", () => {
      const emp = state.employees.find((e) => e.id === card.getAttribute("data-open-emp"));
      if (emp) openEmployeeModal(emp, container, ctx);
    });
  });
}

function openEmployeeModal(emp, container, ctx) {
  const isNew = !emp;
  openModal({
    title: isNew ? "موظف جديد" : `بيانات ${emp.name || "موظف"}`,
    icon: "user-round",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">الاسم *</label>
          <input type="text" id="emp-name" class="form-control" value="${escapeHtml(emp?.name || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">المسمى الوظيفي</label>
          <input type="text" id="emp-job" class="form-control" value="${escapeHtml(emp?.jobTitle || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">الجنس</label>
          <select id="emp-gender" class="form-control">
            <option value="" ${!emp?.gender ? "selected" : ""}>— اختر —</option>
            <option value="male" ${emp?.gender === "male" ? "selected" : ""}>ذكر</option>
            <option value="female" ${emp?.gender === "female" ? "selected" : ""}>أنثى</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">الهاتف</label>
          <input type="tel" id="emp-phone" class="form-control ltr-text" dir="ltr" value="${escapeHtml(emp?.phone || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">البريد</label>
          <input type="email" id="emp-email" class="form-control ltr-text" dir="ltr" value="${escapeHtml(emp?.email || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">تاريخ التعيين</label>
          <input type="date" id="emp-hired" class="form-control" value="${escapeHtml(emp?.hiredAt || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">الراتب الأساسي</label>
          <input type="number" id="emp-salary" class="form-control" min="0" step="0.01" value="${safeNumber(emp?.baseSalary) || ""}" />
        </div>
        <div class="form-group">
          <label class="form-label">الحالة</label>
          <select id="emp-status" class="form-control">
            ${Object.entries(EMPLOYEE_STATUSES).map(([id, label]) =>
              `<option value="${id}" ${emp?.status === id ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">بريد دخول الكنترول (ربط فقط، لا يمنح صلاحية)</label>
          <input type="email" id="emp-access-email" class="form-control ltr-text" dir="ltr" value="${escapeHtml(emp?.accessEmail || "")}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">ملاحظات</label>
          <textarea id="emp-notes" class="form-control" style="min-height:64px;">${escapeHtml(emp?.notes || "")}</textarea>
        </div>
      </div>
      ${!isNew ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        ${can("employees.pay_salary") ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-emp-pay">
          <i data-lucide="banknote"></i><span>صرف راتب</span></button>` : ""}
        ${can("employees.pay_salary") || can("employees.export") ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-emp-salaries">
          <i data-lucide="receipt-text"></i><span>سجل الرواتب</span></button>` : ""}
        ${can("employees.deactivate") && emp.status !== "ended" ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-emp-end">
          <i data-lucide="user-x"></i><span>إنهاء الخدمة</span></button>` : ""}
      </div>` : ""}
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-emp-cancel">تراجع</button>
      ${(isNew ? can("employees.create") : can("employees.edit"))
        ? `<button type="button" class="btn btn-primary" id="btn-emp-save"><i data-lucide="save"></i><span>حفظ</span></button>` : ""}
    `
  });

  document.getElementById("btn-emp-cancel")?.addEventListener("click", closeModal);
  document.getElementById("btn-emp-save")?.addEventListener("click", async () => {
    if (isNew ? !can("employees.create") : !can("employees.edit")) {
      return showToast(isNew ? "لا صلاحية إنشاء موظفين." : "لا صلاحية تعديل الموظفين.", "warning");
    }
    const name = document.getElementById("emp-name").value.trim();
    if (!name) return showToast("اسم الموظف إلزامي.", "warning");
    const salary = Number(document.getElementById("emp-salary").value || 0);
    if (!Number.isFinite(salary) || salary < 0) return showToast("الراتب يجب ألا يكون سالباً.", "warning");
    const accessEmailRaw = document.getElementById("emp-access-email").value.trim();
    const data = {
      name,
      jobTitle: document.getElementById("emp-job").value.trim(),
      gender: ["male","female"].includes(document.getElementById("emp-gender").value) ? document.getElementById("emp-gender").value : "",
      phone: document.getElementById("emp-phone").value.trim(),
      email: normalizeEmail(document.getElementById("emp-email").value) || "",
      hiredAt: document.getElementById("emp-hired").value,
      baseSalary: salary,
      status: document.getElementById("emp-status").value,
      accessEmail: accessEmailRaw ? (normalizeEmail(accessEmailRaw) || "") : "",
      notes: document.getElementById("emp-notes").value.trim(),
      updatedAt: serverTimestamp()
    };
    if (accessEmailRaw && !data.accessEmail) return showToast("بريد دخول الكنترول غير صالح.", "warning");
    const empErrors = validateEmployee(data);
    if (empErrors.length) return showToast(empErrors[0], "warning");
    const dup = duplicateEmployee(state.employees, data, emp?.id || "");
    if (dup) return showToast(`البريد مرتبط أصلاً بالموظف «${dup.name}»؛ لا ربط مكرر.`, "warning");
    try {
      let id = emp?.id;
      if (isNew) {
        const ref = await addDoc(collection(db, "employees"), { ...data, createdAt: serverTimestamp() });
        id = ref.id;
      } else {
        await updateDoc(doc(db, "employees", id), data);
      }
      await logAudit(isNew ? "create_employee" : "update_employee", "employee", id,
        `${isNew ? "إنشاء" : "تعديل"} موظف ${name}`);
      closeModal();
      showToast("حُفظت بيانات الموظف.", "success");
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر حفظ الموظف.", "danger");
    }
  });

  document.getElementById("btn-emp-end")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "إنهاء خدمة",
      message: `إنهاء خدمة ${emp.name}؟ يبقى سجله ورواتبه، ولا يُحذف شيء. سحب دخول الكنترول إن وجد من شاشة «الصلاحيات» وحدها.`,
      danger: true
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, "employees", emp.id), { status: "ended", updatedAt: serverTimestamp() });
      await logAudit("deactivate_employee", "employee", emp.id, `إنهاء خدمة ${emp.name}`);
      closeModal();
      showToast("أُنهيت الخدمة وبقي السجل.", "success");
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر إنهاء الخدمة.", "danger");
    }
  });

  document.getElementById("btn-emp-salaries")?.addEventListener("click", async () => {
    const snap = await getDocs(query(collection(db, "salary_payments"),
      where("employeeId", "==", emp.id), limit(60))).catch((e) => warnLoadFailure(e));
    const pays = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(b.period || "").localeCompare(String(a.period || "")));
    openModal({
      title: `سجل رواتب ${emp.name}`,
      icon: "receipt-text",
      bodyHtml: pays.length === 0
        ? `<p class="text-muted">لا رواتب مسجلة بعد.</p>`
        : `<div class="data-table-wrap"><table class="data-table data-table-responsive">
            <thead><tr><th>الشهر</th><th>الأساسي</th><th>بدلات</th><th>خصومات</th><th>غياب</th><th>الصافي</th><th>بواسطة</th></tr></thead>
            <tbody>${pays.map((x) => `<tr><td class="cell-primary" data-label="الشهر"><strong>${escapeHtml(x.period || "")}</strong></td>
              <td data-label="الأساسي">${safeNumber(x.baseSalary ?? x.amount).toLocaleString("en-US")}</td>
              <td data-label="بدلات">${safeNumber(x.allowances).toLocaleString("en-US")}</td>
              <td data-label="خصومات">${safeNumber(x.deductions).toLocaleString("en-US")}</td>
              <td data-label="غياب">${safeNumber(x.absentDays)} يوم</td>
              <td data-label="الصافي"><strong>${safeNumber(x.net ?? x.amount).toLocaleString("en-US")}</strong></td>
              <td class="cell-wide" data-label="بواسطة">${escapeHtml(x.actorEmail || "—")}</td></tr>`).join("")}</tbody></table></div>
           <p class="form-hint">الإجمالي المسجل: ${pays.reduce((sum, x) => sum + safeNumber(x.net ?? x.amount), 0).toLocaleString("en-US")}</p>`,
      footerHtml: `${can("employees.export") && pays.length ? `<button type="button" class="btn btn-ghost" id="btn-sal-export">تصدير CSV</button>` : ""}
        <button type="button" class="btn btn-primary" id="btn-sal-close">إغلاق</button>`
    });
    document.getElementById("btn-sal-close")?.addEventListener("click", closeModal);
    document.getElementById("btn-sal-export")?.addEventListener("click", () => {
      downloadCsv(`salaries-${emp.id}.csv`, [
        ["الموظف", "الشهر", "الأساسي", "بدلات", "خصومات", "أيام غياب", "خصم الغياب", "الصافي", "ملاحظة", "بواسطة"],
        ...pays.map((x) => [emp.name, x.period || "", safeNumber(x.baseSalary ?? x.amount),
          safeNumber(x.allowances), safeNumber(x.deductions), safeNumber(x.absentDays),
          safeNumber(x.absentDeduction), safeNumber(x.net ?? x.amount), x.note || "", x.actorEmail || ""])
      ]);
    });
  });

  document.getElementById("btn-emp-pay")?.addEventListener("click", () => {
    if (safeNumber(emp.baseSalary) <= 0) return showToast("حدد الراتب الأساسي أولاً.", "warning");
    openModal({
      title: `صرف راتب ${emp.name}`,
      icon: "banknote",
      bodyHtml: `<div class="form-grid">
        <div class="form-group"><label class="form-label">شهر الراتب</label>
          <input type="month" id="sal-period" class="form-control" value="${new Date().toISOString().slice(0, 7)}" /></div>
        <div class="form-group"><label class="form-label">الأساسي</label>
          <input type="number" id="sal-base" class="form-control" min="0" step="0.01" value="${safeNumber(emp.baseSalary)}" /></div>
        <div class="form-group"><label class="form-label">بدلات/مكافأة</label>
          <input type="number" id="sal-allow" class="form-control" min="0" step="0.01" value="0" /></div>
        <div class="form-group"><label class="form-label">خصومات أخرى</label>
          <input type="number" id="sal-deduct" class="form-control" min="0" step="0.01" value="0" /></div>
        <div class="form-group"><label class="form-label">أيام غياب (خصم الأساسي/30 لليوم)</label>
          <input type="number" id="sal-absent" class="form-control" min="0" max="31" step="1" value="0" /></div>
        <div class="form-group full-span"><label class="form-label">ملاحظة</label>
          <input id="sal-note" class="form-control" placeholder="مثال: تحويل بنكي / نقداً" /></div>
      </div>
      <p class="form-hint" id="sal-net-hint" style="margin-top:10px;"></p>`,
      footerHtml: `<button type="button" class="btn btn-ghost" id="btn-sal-cancel">تراجع</button>
        <button type="button" class="btn btn-primary" id="btn-sal-save"><i data-lucide="banknote"></i><span>تسجيل الصرف</span></button>`
    });
    const readCalc = () => salaryCalc({
      baseSalary: Number(document.getElementById("sal-base").value),
      allowances: Number(document.getElementById("sal-allow").value),
      deductions: Number(document.getElementById("sal-deduct").value),
      absentDays: Number(document.getElementById("sal-absent").value)
    });
    const refreshHint = () => {
      const c = readCalc();
      document.getElementById("sal-net-hint").textContent =
        `الإجمالي ${c.gross.toLocaleString("en-US")} − خصومات ${c.deductions.toLocaleString("en-US")} − خصم غياب ${c.absentDeduction.toLocaleString("en-US")} = الصافي ${c.net.toLocaleString("en-US")}`;
    };
    ["sal-base", "sal-allow", "sal-deduct", "sal-absent"].forEach((id) =>
      document.getElementById(id)?.addEventListener("input", refreshHint));
    refreshHint();
    document.getElementById("btn-sal-cancel")?.addEventListener("click", closeModal);
    document.getElementById("btn-sal-save")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      const period = document.getElementById("sal-period").value;
      const calc = readCalc();
      const errors = validateSalaryPayment({ employeeId: emp.id, period, net: calc.net });
      if (errors.length) return showToast(errors[0], "warning");
      const okConfirm = await confirmAction({
        title: emp.status === "ended" ? "تأكيد صرف راتب (موظف منتهي الخدمة)" : "تأكيد صرف الراتب",
        message: emp.status === "ended"
          ? `${emp.name} منتهي الخدمة؛ هل أنت متأكد من تسجيل صرف راتب صافي ${calc.net.toLocaleString("en-US")} عن ${period}؟`
          : `هل أنت متأكد من صرف راتب ${emp.name} عن ${period} بصافي ${calc.net.toLocaleString("en-US")}؟`,
        confirmText: "نعم، تأكيد الصرف",
        cancelText: "تراجع",
        danger: true
      });
      if (!okConfirm) return;
      runButtonAction(btn, async () => {
        try {
          const actor = getAccessState();
          const payId = salaryDocId(emp.id, period);
          const legacy = await getDocs(query(collection(db, "salary_payments"),
            where("employeeId", "==", emp.id), where("period", "==", period), limit(1))).catch((e) => warnLoadFailure(e));
          if (legacy?.docs.length) {
            showToast(`راتب ${emp.name} عن ${period} مسجل أصلاً؛ لا صرف مكرر.`, "warning");
            return false;
          }
          const payRef = doc(db, "salary_payments", payId);
          const note = document.getElementById("sal-note").value.trim();
          const canEntry = can("accounting.create_entry");
          const entryRef = doc(collection(db, "accounting_entries"));
          const periodRef = doc(db, "accounting_periods", period);
          let entryNote = "";

          // معاملة ذرية: منع الصرف المزدوج المتزامن وإنشاء قيد الرواتب في نفس العملية
          await runTransaction(db, async (tx) => {
            const existing = await tx.get(payRef);
            if (existing.exists()) {
              throw new Error(`__DUP__راتب ${emp.name} عن ${period} مسجل أصلاً؛ لا صرف مكرر.`);
            }
            const periodSnap = canEntry ? await tx.get(periodRef) : null;
            tx.set(payRef, {
              employeeId: emp.id, employeeName: emp.name, period,
              baseSalary: calc.base, allowances: calc.allowances, deductions: calc.deductions,
              absentDays: calc.absentDays, absentDeduction: calc.absentDeduction,
              gross: calc.gross, net: calc.net, amount: calc.net,
              note,
              actorEmail: actor.email, createdAt: serverTimestamp()
            });
            if (canEntry) {
              if (periodSnap?.exists() && periodSnap.data()?.locked === true && !isDeveloper()) {
                entryNote = " الفترة المحاسبية مقفلة فلم يُنشأ قيد الرواتب؛ أنشئه يدوياً بعد فتحها.";
              } else {
                tx.set(entryRef, {
                  type: "expense", accountCode: "salaries", amount: calc.net,
                  currency: AppStore.publicSettings.currency || "ج.م",
                  date: new Date().toISOString().slice(0, 10), period,
                  refType: "employee", refId: emp.id,
                  note: `راتب ${emp.name} عن ${period}`,
                  actorEmail: actor.email, createdAt: serverTimestamp()
                });
                entryNote = " وسُجّل قيد رواتب في المحاسبة.";
              }
            } else {
              entryNote = " بلا صلاحية محاسبة فلم يُنشأ قيد رواتب.";
            }
          });
          await logAudit("pay_salary", "employee", emp.id,
            `صرف راتب ${emp.name} عن ${period}: صافي ${calc.net}`);
          closeModal();
          showToast(`سُجّل صرف الراتب.${entryNote}`, "success");
          await loadTab();
          renderMain(container, ctx);
          return true;
        } catch (err) {
          if (String(err?.message || "").startsWith("__DUP__")) {
            showToast(err.message.replace("__DUP__", ""), "warning");
          } else {
            showToast(err?.message || "تعذر تسجيل صرف الراتب.", "danger");
          }
          return false;
        }
      }, { loadingText: "جارٍ الصرف...", doneText: "تم الصرف" });
    });
  });
}

/* ============================================================================
 * 4. الحضور والإجازات + المهام والإشعارات + تقارير المؤسسة
 * ========================================================================== */
const ATT_STATUSES = { present: "حاضر", absent: "غائب", late: "متأخر", leave: "إجازة" };
const TASK_STATUSES = { open: "مفتوحة", doing: "قيد التنفيذ", done: "منجزة" };

/**
 * تحميل بصلاحية كل مجموعة: لا تُجلب بيانات حضور/مهام/موظفين
 * لمن لا صلاحية عرضها (قواعد Firestore هي الفرض الحقيقي على أي حال).
 */
async function loadEnterprise() {
  const needEmployees = can("employees.view") || can("attendance.view") || can("tasks.view");
  const grab = async (name, allowed, lim) => allowed
    ? (await getDocs(lim ? query(collection(db, name), limit(lim)) : collection(db, name))
        .catch((e) => warnLoadFailure(e))).docs.map((d) => ({ id: d.id, ...d.data() }))
    : [];
  const [employees, attendance, leaves, tasks] = await Promise.all([
    grab("employees", needEmployees, 300),
    grab("attendance_records", can("attendance.view"), 500),
    grab("leave_requests", can("attendance.view"), 300),
    grab("tasks", can("tasks.view"), 300)
  ]);
  state.employees = employees;
  state.attendance = attendance.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  state.leaves = leaves.sort((a, b) => String(b.from || "").localeCompare(String(a.from || "")));
  state.tasks = tasks.sort((a, b) => String(a.due || "9999").localeCompare(String(b.due || "9999")));
}
const empName = (id) => state.employees.find((e) => e.id === id)?.name || "موظف";
const today = () => new Date().toISOString().slice(0, 10);
const LEAVE_STATUSES = { pending: "بانتظار الاعتماد", approved: "معتمدة", rejected: "مرفوضة", cancelled: "ملغاة" };

function renderAttendance() {
  const pending = state.leaves.filter((l) => l.status === "pending");
  const decided = state.leaves.filter((l) => l.status !== "pending").slice(0, 20);
  const summary = attendanceSummary(state.attendance, state.attMonth);
  return `
  <div class="toolbar-filter-row">
    <div class="form-group"><label class="form-label">شهر الملخص</label>
      <input type="month" id="att-month" class="form-control" value="${escapeHtml(state.attMonth)}" /></div>
    ${can("attendance.record") ? `<button class="btn btn-primary btn-sm" id="btn-att-new"><i data-lucide="calendar-check"></i><span>تسجيل حضور/غياب</span></button>` : ""}
    ${can("attendance.request_leave") ? `<button class="btn btn-ghost btn-sm" id="btn-leave-new"><i data-lucide="palmtree"></i><span>طلب إجازة</span></button>` : ""}
    ${can("attendance.export") ? `<button class="btn btn-ghost btn-sm" id="btn-att-csv"><i data-lucide="download"></i><span>تصدير CSV</span></button>` : ""}
  </div>
  <div class="stat-grid">
    <div class="info-tile"><small>حاضر (${escapeHtml(state.attMonth)})</small><strong>${summary.byStatus.present}</strong></div>
    <div class="info-tile"><small>متأخر</small><strong>${summary.byStatus.late}</strong></div>
    <div class="info-tile"><small>غائب</small><strong>${summary.byStatus.absent}</strong></div>
    <div class="info-tile"><small>إجازة</small><strong>${summary.byStatus.leave}</strong></div>
  </div>
  ${summary.byEmployee.length ? `<section class="glass-card section-card" style="margin-bottom:14px;">
    <h3>ملخص الشهر لكل موظف</h3>
    <div class="data-table-wrap"><table class="data-table data-table-responsive">
      <thead><tr><th>الموظف</th><th>حاضر</th><th>متأخر</th><th>غائب</th><th>إجازة</th></tr></thead>
      <tbody>${summary.byEmployee.map((r) => `<tr><td class="cell-primary" data-label="الموظف"><strong>${escapeHtml(empName(r.employeeId))}</strong></td>
        <td data-label="حاضر">${r.present}</td><td data-label="متأخر">${r.late}</td><td data-label="غائب">${r.absent}</td><td data-label="إجازة">${r.leave}</td></tr>`).join("")}
      </tbody></table></div></section>` : ""}
  ${pending.length ? `<div class="glass-card section-card"><h3>طلبات إجازة بانتظار الاعتماد (${pending.length})</h3>
    ${pending.map((l) => `<div class="slim-card glass-card"><div class="slim-body">
      <div class="slim-title">${escapeHtml(empName(l.employeeId))} — ${escapeHtml(l.from || "")} ← ${escapeHtml(l.to || "")} (${inclusiveDays(l.from, l.to)} يوم)</div>
      <div class="slim-sub">${escapeHtml(l.reason || "")}</div></div>
      ${can("attendance.approve_leave") ? `<button class="btn btn-primary btn-sm" data-leave-ok="${escapeHtml(l.id)}">اعتماد</button>
      <button class="btn btn-ghost btn-sm" data-leave-no="${escapeHtml(l.id)}">رفض</button>` : ""}</div>`).join("")}</div>` : ""}
  ${decided.length ? `<div class="glass-card section-card"><h3>قرارات إجازة سابقة</h3>
    ${decided.map((l) => `<div class="slim-card glass-card"><div class="slim-body">
      <div class="slim-title">${escapeHtml(empName(l.employeeId))} — ${escapeHtml(l.from || "")} ← ${escapeHtml(l.to || "")}</div>
      <div class="slim-sub">${LEAVE_STATUSES[l.status] || escapeHtml(l.status || "")}${l.decidedBy ? ` • بقرار ${escapeHtml(l.decidedBy)}` : ""}${l.reason ? ` • ${escapeHtml(l.reason)}` : ""}</div>
    </div></div>`).join("")}</div>` : ""}
  <div class="glass-card section-card"><h3>سجل الحضور</h3>
  ${state.attendance.length ? state.attendance.slice(0, 60).map((a) => `
    <div class="slim-card glass-card"><div class="slim-body">
      <div class="slim-title">${escapeHtml(empName(a.employeeId))} — ${ATT_STATUSES[a.status] || escapeHtml(a.status || "")}</div>
      <div class="slim-sub">${escapeHtml(a.date || "")}${a.checkIn ? ` • دخول ${escapeHtml(a.checkIn)}` : ""}${a.checkOut ? ` • خروج ${escapeHtml(a.checkOut)}` : ""}${a.note ? ` • ${escapeHtml(a.note)}` : ""}</div>
    </div></div>`).join("") : `<p>لا سجلات بعد.</p>`}</div>`;
}
function bindAttendance(container, ctx) {
  const empOptions = state.employees
    .filter((e) => (e.status || "active") !== "ended")
    .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name || "")}</option>`).join("");
  container.querySelector("#att-month")?.addEventListener("change", (e) => {
    if (e.target.value) { state.attMonth = e.target.value; renderMain(container, ctx); }
  });
  container.querySelector("#btn-att-new")?.addEventListener("click", () => {
    openModal({ title: "تسجيل حضور/غياب", icon: "calendar-check", bodyHtml: `<div class="form-grid">
      <div class="form-group"><label class="form-label">الموظف</label><select id="att-emp" class="form-control">${empOptions}</select></div>
      <div class="form-group"><label class="form-label">التاريخ</label><input type="date" id="att-date" class="form-control" value="${today()}"></div>
      <div class="form-group"><label class="form-label">الحالة</label><select id="att-status" class="form-control">
        ${Object.entries(ATT_STATUSES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
      <div class="form-group"><label class="form-label">وقت الدخول (اختياري)</label><input type="time" id="att-in" class="form-control"></div>
      <div class="form-group"><label class="form-label">وقت الخروج (اختياري)</label><input type="time" id="att-out" class="form-control"></div>
      <div class="form-group"><label class="form-label">ملاحظة</label><input id="att-note" class="form-control"></div></div>
      <p class="form-hint" style="margin-top:8px;">سجل واحد لكل موظف في اليوم؛ إعادة التسجيل لليوم نفسه تحدّثه ولا تكرره.</p>`,
      footerHtml: `<button class="btn btn-primary" id="att-save">حفظ</button>` });
    document.getElementById("att-save").onclick = async () => {
      const data = {
        employeeId: document.getElementById("att-emp").value,
        date: document.getElementById("att-date").value,
        status: document.getElementById("att-status").value,
        checkIn: document.getElementById("att-in").value,
        checkOut: document.getElementById("att-out").value,
        note: document.getElementById("att-note").value.trim()
      };
      const errors = validateAttendance(data, today());
      if (errors.length) {
        return showToast(errors[0] + (empOptions ? "" : " أضف موظفاً من وحدة الموظفين أولاً."), "warning");
      }
      try {
        // معرّف حتمي: upsert لليوم نفسه بدل وثيقة جديدة مكررة
        await setDoc(doc(db, "attendance_records", attendanceDocId(data.employeeId, data.date)), {
          ...data, actorEmail: getAccessState().email, updatedAt: serverTimestamp()
        }, { merge: true });
        await logAudit("attendance_record", "attendance", data.employeeId,
          `تسجيل ${ATT_STATUSES[data.status]} ${empName(data.employeeId)} ${data.date}`);
        closeModal(); await loadEnterprise(); renderMain(container, ctx);
      } catch (err) { showToast(err?.message || "تعذر تسجيل الحضور.", "danger"); }
    };
  });
  container.querySelector("#btn-leave-new")?.addEventListener("click", () => {
    openModal({ title: "طلب إجازة", icon: "palmtree", bodyHtml: `<div class="form-grid">
      <div class="form-group"><label class="form-label">الموظف</label><select id="lv-emp" class="form-control">${empOptions}</select></div>
      <div class="form-group"><label class="form-label">من</label><input type="date" id="lv-from" class="form-control" value="${today()}"></div>
      <div class="form-group"><label class="form-label">إلى</label><input type="date" id="lv-to" class="form-control" value="${today()}"></div>
      <div class="form-group full-span"><label class="form-label">السبب</label><input id="lv-reason" class="form-control"></div></div>`,
      footerHtml: `<button class="btn btn-primary" id="lv-save">إرسال الطلب</button>` });
    document.getElementById("lv-save").onclick = async () => {
      const data = {
        employeeId: document.getElementById("lv-emp").value,
        from: document.getElementById("lv-from").value,
        to: document.getElementById("lv-to").value,
        reason: document.getElementById("lv-reason").value.trim()
      };
      const errors = validateLeaveRequest(data, state.leaves);
      if (errors.length) return showToast(errors[0], "warning");
      try {
        const ref = await addDoc(collection(db, "leave_requests"), {
          ...data, days: inclusiveDays(data.from, data.to), status: "pending",
          actorEmail: getAccessState().email, createdAt: serverTimestamp()
        });
        await logAudit("leave_request", "leave", ref.id,
          `طلب إجازة ${empName(data.employeeId)} ${data.from} ← ${data.to}`);
        closeModal(); await loadEnterprise(); renderMain(container, ctx);
      } catch (err) { showToast(err?.message || "تعذر إرسال طلب الإجازة.", "danger"); }
    };
  });
  container.querySelectorAll("[data-leave-ok],[data-leave-no]").forEach((b) => b.onclick = async () => {
    const id = b.getAttribute("data-leave-ok") || b.getAttribute("data-leave-no");
    const ok = b.hasAttribute("data-leave-ok");
    const leave = state.leaves.find((l) => l.id === id);
    const confirmed = await confirmAction({
      title: ok ? "اعتماد طلب الإجازة" : "رفض طلب الإجازة",
      message: `هل أنت متأكد من ${ok ? "اعتماد" : "رفض"} إجازة ${leave ? empName(leave.employeeId) : "الموظف"}${leave ? ` (${leave.from} ← ${leave.to})` : ""}؟`,
      confirmText: ok ? "نعم، اعتماد" : "نعم، رفض",
      cancelText: "تراجع",
      danger: !ok
    });
    if (!confirmed) return;
    runButtonAction(b, async () => {
      try {
        if (ok && leave) {
          const clash = validateLeaveRequest(leave, state.leaves.filter((l) => l.status === "approved"));
          if (clash.length) { showToast(clash[0], "warning"); return false; }
        }
        await updateDoc(doc(db, "leave_requests", id), {
          status: ok ? "approved" : "rejected",
          decidedBy: getAccessState().email, decidedAt: serverTimestamp()
        });
        // الاعتماد يزرع أيام «إجازة» في سجل الحضور دون دهس سجل قائم لليوم
        if (ok && leave && can("attendance.record")) {
          for (const date of eachDate(leave.from, leave.to)) {
            const ref = doc(db, "attendance_records", attendanceDocId(leave.employeeId, date));
            const existing = await getDoc(ref).catch(() => null);
            if (!existing?.exists()) {
              await setDoc(ref, {
                employeeId: leave.employeeId, date, status: "leave",
                note: "إجازة معتمدة", actorEmail: getAccessState().email,
                updatedAt: serverTimestamp()
              });
            }
          }
        }
        await logAudit(ok ? "leave_approve" : "leave_reject", "leave", id,
          `${ok ? "اعتماد" : "رفض"} إجازة ${leave ? empName(leave.employeeId) : ""}`);
        showToast(ok ? "تم اعتماد الإجازة." : "تم رفض الإجازة.", "success");
        await loadEnterprise(); renderMain(container, ctx);
        return true;
      } catch (err) {
        showToast(err?.message || "تعذر تنفيذ قرار الإجازة.", "danger");
        return false;
      }
    }, { loadingText: ok ? "جارٍ الاعتماد..." : "جارٍ الرفض..." });
  });
  container.querySelector("#btn-att-csv")?.addEventListener("click", () =>
    downloadCsv(`attendance-${state.attMonth}.csv`, [["الموظف", "التاريخ", "الحالة", "دخول", "خروج", "ملاحظة"],
      ...state.attendance.filter((a) => String(a.date || "").startsWith(state.attMonth))
        .map((a) => [empName(a.employeeId), a.date, ATT_STATUSES[a.status] || a.status,
          a.checkIn || "", a.checkOut || "", a.note || ""])]));
}

function renderTasks() {
  const summary = taskSummary(state.tasks, today());
  const pendingLeaves = can("attendance.view")
    ? state.leaves.filter((l) => l.status === "pending").length : 0;
  const myEmail = getAccessState().email;
  const list = state.tasks.filter((t) => {
    if (state.taskFilter === "overdue") return isTaskOverdue(t, today());
    if (state.taskFilter === "mine") {
      return t.assigneeEmail === myEmail ||
        state.employees.some((e) => e.id === t.assigneeEmployeeId &&
          (e.accessEmail === myEmail || e.email === myEmail));
    }
    return state.taskFilter === "all" || t.status === state.taskFilter;
  });
  return `
  ${(summary.overdue || pendingLeaves || summary.highOpen) ? `<div class="alert-box alert-warning" style="margin-bottom:12px">
    إشعارات داخلية: ${summary.overdue} مهمة متأخرة • ${summary.highOpen} عالية الأولوية مفتوحة${pendingLeaves ? ` • ${pendingLeaves} طلب إجازة بانتظار الاعتماد` : ""}</div>` : ""}
  <div style="margin-bottom:12px">${can("tasks.create") ? `<button class="btn btn-primary btn-sm" id="btn-task-new"><i data-lucide="list-plus"></i><span>مهمة جديدة</span></button>` : ""}</div>
  <div class="filter-pills-row">
    ${[["all", `الكل (${summary.total})`], ["open", `مفتوحة (${summary.open})`],
       ["doing", `قيد التنفيذ (${summary.doing})`], ["done", `منجزة (${summary.done})`],
       ["overdue", `متأخرة (${summary.overdue})`], ["mine", "مهامي"]]
      .map(([id, label]) => `<button type="button" class="filter-pill ${state.taskFilter === id ? "active" : ""}" data-task-filter="${id}">${label}</button>`).join("")}
  </div>
  ${list.length ? list.map((t) => `
    <div class="slim-card glass-card"><div class="slim-body">
      <div class="slim-title">${escapeHtml(t.title || "")}${isTaskOverdue(t, today()) ? ` <span class="badge badge-danger">متأخرة</span>` : ""}</div>
      <div class="slim-sub">${escapeHtml(t.assigneeName || t.assigneeEmail || "بلا مسند")}${t.due ? ` • تستحق ${escapeHtml(t.due)}` : ""} • ${TASK_STATUSES[t.status] || escapeHtml(t.status || "")}${t.priority === "high" ? " • أولوية عالية" : ""}${t.description ? ` • ${escapeHtml(t.description)}` : ""}</div>
    </div>
    ${can("tasks.edit") && t.status === "open" ? `<button class="btn btn-ghost btn-sm" data-task-status="${escapeHtml(t.id)}" data-next="doing">بدء</button>` : ""}
    ${can("tasks.edit") && t.status !== "done" ? `<button class="btn btn-ghost btn-sm" data-task-status="${escapeHtml(t.id)}" data-next="done">إنجاز</button>` : ""}
    ${can("tasks.edit") && t.status === "done" ? `<button class="btn btn-ghost btn-sm" data-task-status="${escapeHtml(t.id)}" data-next="open">إعادة فتح</button>` : ""}
    ${can("tasks.edit") ? `<button class="btn btn-ghost btn-sm" data-task-edit="${escapeHtml(t.id)}">تعديل</button>` : ""}
    ${can("tasks.delete") ? `<button class="btn btn-ghost btn-sm" data-task-del="${escapeHtml(t.id)}">حذف</button>` : ""}</div>`).join("")
    : `<div class="glass-card empty-state"><p>لا مهام في هذا العرض.</p></div>`}`;
}

function openTaskModal(container, ctx, task = null) {
  const empOptions = `<option value="">— بلا إسناد لموظف —</option>` + state.employees
    .filter((e) => (e.status || "active") !== "ended")
    .map((e) => `<option value="${escapeHtml(e.id)}" ${task?.assigneeEmployeeId === e.id ? "selected" : ""}>${escapeHtml(e.name || "")}</option>`).join("");
  openModal({ title: task ? "تعديل مهمة" : "مهمة جديدة", icon: "list-plus", bodyHtml: `<div class="form-grid">
    <div class="form-group full-span"><label class="form-label">العنوان *</label>
      <input id="tk-title" class="form-control" value="${escapeHtml(task?.title || "")}"></div>
    <div class="form-group"><label class="form-label">المسند إليه (موظف)</label>
      <select id="tk-emp" class="form-control">${empOptions}</select></div>
    <div class="form-group"><label class="form-label">أو اسم/بريد حر</label>
      <input id="tk-assignee" class="form-control" value="${escapeHtml(task?.assigneeEmployeeId ? "" : (task?.assigneeName || task?.assigneeEmail || ""))}"></div>
    <div class="form-group"><label class="form-label">الاستحقاق</label>
      <input type="date" id="tk-due" class="form-control" value="${escapeHtml(task?.due || "")}"></div>
    <div class="form-group"><label class="form-label">الأولوية</label><select id="tk-pri" class="form-control">
      <option value="normal" ${task?.priority !== "high" ? "selected" : ""}>عادية</option>
      <option value="high" ${task?.priority === "high" ? "selected" : ""}>عالية</option></select></div>
    <div class="form-group full-span"><label class="form-label">وصف</label>
      <textarea id="tk-desc" class="form-control" style="min-height:56px;">${escapeHtml(task?.description || "")}</textarea></div></div>`,
    footerHtml: `<button class="btn btn-primary" id="tk-save">حفظ</button>` });
  document.getElementById("tk-save").onclick = async () => {
    const employeeId = document.getElementById("tk-emp").value;
    const employee = state.employees.find((e) => e.id === employeeId);
    const data = {
      title: document.getElementById("tk-title").value.trim(),
      assigneeEmployeeId: employeeId,
      assigneeName: employee?.name || document.getElementById("tk-assignee").value.trim(),
      assigneeEmail: employee?.accessEmail || employee?.email || "",
      due: document.getElementById("tk-due").value,
      priority: document.getElementById("tk-pri").value,
      description: document.getElementById("tk-desc").value.trim()
    };
    const errors = validateTask(data);
    if (errors.length) return showToast(errors[0], "warning");
    try {
      if (task) {
        await updateDoc(doc(db, "tasks", task.id), { ...data, updatedAt: serverTimestamp() });
        await logAudit("task_edit", "task", task.id, `تعديل مهمة: ${data.title}`);
      } else {
        const ref = await addDoc(collection(db, "tasks"), {
          ...data, status: "open",
          createdBy: getAccessState().email, createdAt: serverTimestamp()
        });
        await logAudit("task_create", "task", ref.id, `مهمة: ${data.title}`);
      }
      closeModal(); await loadEnterprise(); renderMain(container, ctx);
    } catch (err) { showToast(err?.message || "تعذر حفظ المهمة.", "danger"); }
  };
}

function bindTasks(container, ctx) {
  container.querySelectorAll("[data-task-filter]").forEach((btn) => {
    btn.addEventListener("click", () => { state.taskFilter = btn.getAttribute("data-task-filter"); renderMain(container, ctx); });
  });
  container.querySelector("#btn-task-new")?.addEventListener("click", () => openTaskModal(container, ctx));
  container.querySelectorAll("[data-task-edit]").forEach((b) => b.onclick = () => {
    const task = state.tasks.find((t) => t.id === b.getAttribute("data-task-edit"));
    if (task) openTaskModal(container, ctx, task);
  });
  container.querySelectorAll("[data-task-status]").forEach((b) => b.onclick = async () => {
    const id = b.getAttribute("data-task-status");
    const next = b.getAttribute("data-next");
    const task = state.tasks.find((t) => t.id === id);
    try {
      await updateDoc(doc(db, "tasks", id), {
        status: next,
        ...(next === "done" ? { doneBy: getAccessState().email, doneAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp()
      });
      await logAudit("task_status", "task", id,
        `مهمة «${task?.title || ""}» صارت ${TASK_STATUSES[next] || next}`);
      await loadEnterprise(); renderMain(container, ctx);
    } catch (err) { showToast(err?.message || "تعذر تغيير حالة المهمة.", "danger"); }
  });
  container.querySelectorAll("[data-task-del]").forEach((b) => b.onclick = async () => {
    if (!await confirmAction({ title: "حذف مهمة", message: "حذف هذه المهمة نهائياً؟", danger: true })) return;
    try {
      await deleteDoc(doc(db, "tasks", b.getAttribute("data-task-del")));
      await logAudit("task_delete", "task", b.getAttribute("data-task-del"), "حذف مهمة");
      await loadEnterprise(); renderMain(container, ctx);
    } catch (err) { showToast(err?.message || "تعذر حذف المهمة.", "danger"); }
  });
}

async function loadReports() {
  const grab = async (name, perm, lim = 300) => perm
    ? (await getDocs(query(collection(db, name), limit(lim))).catch((e) => warnLoadFailure(e))).docs.map((d) => ({ id: d.id, ...d.data() }))
    : [];
  [state.repOrders, state.repSubs, state.repBooks, state.repEntries, state.repItems] = await Promise.all([
    grab("orders", can("orders.view")), grab("subscription_orders", can("subscriptions.view")),
    grab("books", can("books.view")), grab("accounting_entries", can("accounting.view_reports"), 500),
    grab("inventory_items", can("inventory.view"))]);
  await loadEnterprise();
}
function currentReport() {
  return reportSummary({
    orders: can("orders.view") ? (state.repOrders || []) : [],
    subscriptions: can("subscriptions.view") ? (state.repSubs || []) : [],
    books: can("books.view") ? (state.repBooks || []) : [],
    entries: can("accounting.view_reports") ? (state.repEntries || []) : [],
    items: can("inventory.view") ? (state.repItems || []) : [],
    employees: can("employees.view") ? state.employees : [],
    tasks: can("tasks.view") ? state.tasks : [],
    leaves: can("attendance.view") ? state.leaves : [],
    period: state.repMonth, todayStr: today()
  });
}
function renderReports() {
  const r = currentReport();
  const card = (t, v, sub = "") => `<div class="glass-card section-card"><h3>${t}</h3><p style="font-size:1.5rem;font-weight:800">${v}</p><small>${sub}</small></div>`;
  const truncated = (state.repOrders || []).length >= 300 || (state.repEntries || []).length >= 500;
  return `<div class="toolbar-filter-row">
    <div class="form-group"><label class="form-label">فترة الطلبات والمالية (فارغ = الكل المحمّل)</label>
      <input type="month" id="rep-month" class="form-control" value="${escapeHtml(state.repMonth)}" /></div>
    ${state.repMonth ? `<button class="btn btn-ghost btn-sm" id="btn-rep-all">كل الفترات</button>` : ""}
    ${can("reports.export") ? `<button class="btn btn-primary btn-sm" id="btn-rep-csv"><i data-lucide="download"></i><span>تصدير تقرير CSV</span></button>` : ""}
  </div>
  ${truncated ? `<div class="alert-box alert-warning" style="margin-bottom:12px;">بلغ التحميل حدّه (300 طلب/500 قيد)؛ الأرقام عن المحمّل فقط وقد تنقص الأقدم. تضييق الفترة أو التصدير من وحدة المحاسبة أدق.</div>` : ""}
  <div class="form-grid">
    ${can("orders.view") ? card("المبيعات/الطلبات", r.orders.live,
      `إجمالي غير الملغي ${r.orders.sales.toLocaleString("en-US")} • ملغي ${r.orders.cancelled} من ${r.orders.total}`) : ""}
    ${can("subscriptions.view") ? card("طلبات الاشتراك", r.subscriptions.total) : ""}
    ${can("books.view") ? card("الكتب", r.books.total, `منشور ${r.books.published}`) : ""}
    ${can("accounting.view_reports") ? (r.finance.length
      ? r.finance.map((c) => card(`المالية (${escapeHtml(c.currency)})`, c.net.toLocaleString("en-US"),
          `دخل ${c.income.toLocaleString("en-US")} • مصروف ${c.expense.toLocaleString("en-US")} • قيود ${c.count}`)).join("")
      : card("المالية", "0", "لا قيود في الفترة")) : ""}
    ${can("inventory.view") ? card("المخزون", r.inventory.onHand,
      `نسخة مجرودة في ${r.inventory.items} صنفاً • محجوز ${r.inventory.reserved} • قرب النفاد ${r.inventory.low}`) : ""}
    ${can("employees.view") || can("tasks.view") || can("attendance.view")
      ? card("الموظفون والمهام", can("employees.view") ? r.employees.total : "—",
          `${can("employees.view") ? `نشط ${r.employees.active}` : ""}${can("tasks.view") ? ` • مهام مفتوحة ${r.tasks.open + r.tasks.doing} (متأخرة ${r.tasks.overdue})` : ""}${can("attendance.view") ? ` • إجازات معلقة ${r.leavesPending}` : ""}`)
      : ""}
  </div>`;
}
function bindReports(container, ctx) {
  container.querySelector("#rep-month")?.addEventListener("change", (e) => {
    state.repMonth = e.target.value || "";
    renderMain(container, ctx);
  });
  container.querySelector("#btn-rep-all")?.addEventListener("click", () => {
    state.repMonth = "";
    renderMain(container, ctx);
  });
  container.querySelector("#btn-rep-csv")?.addEventListener("click", () => {
    const r = currentReport();
    const rows = [["القسم", "القيمة", "تفصيل"], ["الفترة", r.period || "الكل المحمّل", ""]];
    if (can("orders.view")) {
      rows.push(["طلبات غير ملغاة", r.orders.live, `من ${r.orders.total}`]);
      rows.push(["مبيعات غير الملغي", r.orders.sales, ""]);
      rows.push(["طلبات ملغاة", r.orders.cancelled, ""]);
    }
    if (can("subscriptions.view")) rows.push(["طلبات الاشتراك", r.subscriptions.total, ""]);
    if (can("books.view")) rows.push(["الكتب", r.books.total, `منشور ${r.books.published}`]);
    if (can("accounting.view_reports")) {
      for (const c of r.finance) {
        rows.push([`مالية ${c.currency} صافي`, c.net, `دخل ${c.income} مصروف ${c.expense} قيود ${c.count}`]);
      }
    }
    if (can("inventory.view")) {
      rows.push(["نسخ مجرودة", r.inventory.onHand, `أصناف ${r.inventory.items}`]);
      rows.push(["محجوز", r.inventory.reserved, ""]);
      rows.push(["قرب النفاد", r.inventory.low, ""]);
    }
    if (can("employees.view")) rows.push(["الموظفون", r.employees.total, `نشط ${r.employees.active}`]);
    if (can("tasks.view")) {
      rows.push(["مهام مفتوحة", r.tasks.open, ""]);
      rows.push(["مهام قيد التنفيذ", r.tasks.doing, ""]);
      rows.push(["مهام متأخرة", r.tasks.overdue, ""]);
      rows.push(["مهام منجزة", r.tasks.done, ""]);
    }
    if (can("attendance.view")) rows.push(["إجازات معلقة", r.leavesPending, ""]);
    downloadCsv(`safaqat-report-${r.period || "all"}.csv`, rows);
  });
}
