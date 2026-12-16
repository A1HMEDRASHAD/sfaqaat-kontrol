import {
  db, collection, doc, getDocs, addDoc, setDoc, updateDoc, deleteDoc,
  query, where, limit, writeBatch, serverTimestamp
} from "../core/firebase-client.js";
import {
  STOCK_MOVEMENT_TYPES, availableQty, isLowStock, applyStockMovement,
  DEFAULT_ACCOUNTING_ACCOUNTS, periodOf, validateAccountingEntry,
  summarizeEntries, royaltyDue, toCsv, normalizeEmail
} from "../core/catalog.js";
import { kontrolFeatureVisible, hiddenFeatureBanner } from "../core/features.js";
import { can, isDeveloper, getAccessState, logAudit } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons, escapeHtml, safeNumber, showToast, confirmAction,
  openModal, closeModal, formatDateArabic
} from "../core/ui.js";

/**
 * النظام الداخلي للدار: مخزون + محاسبة + موظفون.
 * كل وحدة خلف مفتاحها (مطفأ افتراضياً) وصلاحياتها المستقلة معاً،
 * والمطور يراها دائماً للتجربة قبل الإظهار.
 * المجموعات: inventory_items / stock_movements / accounting_accounts /
 * accounting_entries / accounting_periods / employees / salary_payments.
 * حجز المخزون والقيود التلقائية من الطلبات تحتاج إنشاء الطلبات خادمياً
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
  invFilter: "all", invSearch: ""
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
      getDocs(query(collection(db, "books"), limit(300))).catch(() => ({ docs: [] })),
      getDocs(collection(db, "inventory_items")).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, "stock_movements"), limit(200))).catch(() => ({ docs: [] }))
    ]);
    state.books = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.items = iSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.movements = mSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } else if (state.tab === "accounting") {
    const [aSnap, eSnap, pSnap, bSnap, oSnap] = await Promise.all([
      getDocs(collection(db, "accounting_accounts")).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, "accounting_entries"), limit(500))).catch(() => ({ docs: [] })),
      getDocs(collection(db, "accounting_periods")).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, "books"), limit(300))).catch(() => ({ docs: [] })),
      can("orders.view")
        ? getDocs(query(collection(db, "orders"), limit(200))).catch(() => ({ docs: [] }))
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
    const snap = await getDocs(collection(db, "employees")).catch(() => ({ docs: [] }));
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
      <div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>الكتاب</th><th>المتوفر</th><th>محجوز</th><th>قابل للبيع</th><th>حد التنبيه</th><th>إجراء</th></tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td><strong>${escapeHtml(r.book.title || "كتاب")}</strong><br><small class="text-muted">${escapeHtml(r.book.authorName || "")}${r.initialized ? "" : " • بلا جرد"}</small></td>
              <td>${r.initialized
                ? `${r.onHand} ${isLowStock(r) ? `<span class="badge badge-danger">منخفض</span>` : ""}`
                : `—<br><small class="text-muted">معلن بالكتاب: ${r.declaredStock} (غير مجرود)</small>`}</td>
              <td>${r.initialized ? r.reserved : "—"}</td>
              <td>${r.initialized ? availableQty(r) : "—"}</td>
              <td>${r.reorderLevel || "—"}</td>
              <td>
                ${can("inventory.receive") || can("inventory.adjust")
                  ? `<button type="button" class="btn btn-ghost btn-sm" data-inv-move="${escapeHtml(r.book.id)}">حركة</button>` : ""}
                <button type="button" class="btn btn-ghost btn-sm" data-inv-history="${escapeHtml(r.book.id)}">السجل</button>
              </td>
            </tr>`).join("") || `<tr><td colspan="6" class="text-muted">لا نتائج.</td></tr>`}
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
      const batch = writeBatch(db);
      for (const r of missing) {
        batch.set(doc(db, "inventory_items", r.book.id), {
          bookId: r.book.id, bookTitle: r.book.title || "", authorName: r.book.authorName || "",
          onHand: 0, reserved: 0, reorderLevel: 5,
          location: "", costPrice: 0, updatedAt: serverTimestamp()
        });
      }
      await batch.commit();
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
          : `<div class="data-table-wrap"><table class="data-table">
              <thead><tr><th>التاريخ</th><th>النوع</th><th>الكمية</th><th>ملاحظة</th><th>بواسطة</th></tr></thead>
              <tbody>${moves.map((m) => `
                <tr><td>${formatDateArabic(m.createdAt)}</td>
                <td>${STOCK_MOVEMENT_TYPES[m.type] || escapeHtml(m.type || "")}</td>
                <td>${safeNumber(m.qty) > 0 ? "+" : ""}${safeNumber(m.qty)}</td>
                <td>${escapeHtml(m.note || "—")}</td>
                <td>${escapeHtml(m.actorEmail || "")}</td></tr>`).join("")}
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
    const result = applyStockMovement({ onHand: row.onHand }, qty);
    if (result.error) return showToast(result.error, "warning");
    const actor = getAccessState();
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, "inventory_items", row.book.id), {
        bookId: row.book.id, bookTitle: row.book.title || "", authorName: row.book.authorName || "",
        onHand: result.onHand, reserved: row.reserved,
        reorderLevel: Math.max(0, safeNumber(document.getElementById("mv-reorder").value, 5)),
        location: document.getElementById("mv-location").value.trim(),
        costPrice: safeNumber(row.item?.costPrice),
        updatedAt: serverTimestamp()
      }, { merge: true });
      const moveRef = doc(collection(db, "stock_movements"));
      batch.set(moveRef, {
        bookId: row.book.id, bookTitle: row.book.title || "", type, qty,
        refType: "manual", refId: "",
        note: document.getElementById("mv-note").value.trim(),
        actorEmail: actor.email, createdAt: serverTimestamp()
      });
      await batch.commit();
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
      const sales = safeNumber(line.price ?? book.price) * Math.max(1, safeNumber(line.qty ?? line.quantity, 1));
      const key = book.authorName || "مؤلف";
      dues.set(key, (dues.get(key) || 0) + royaltyDue(sales, pct));
    }
  }
  return [...dues.entries()].map(([author, due]) => ({ author, due })).sort((a, b) => b.due - a.due);
}

function renderAccounting() {
  const entries = monthEntries();
  const sum = summarizeEntries(entries);
  const currency = AppStore.publicSettings.currency || "ر.س";
  const locked = periodLocked(state.month);
  const royalties = can("accounting.view_reports") ? royaltyReport() : [];

  return `
    <div class="alert-box alert-info" style="margin-bottom:12px;">
      محاسبة مبسطة لإدارة الدار وتقاريرها، ليست محاسبة ضريبية رسمية؛ تُصدَّر للمحاسب.
      العملة المعروضة من إعدادات المتجر (${escapeHtml(currency)}) وقرار عملة المحاسبة وعمولة المؤلفين بانتظار أحمد.
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:12px;">
      <div class="form-group" style="margin:0;">
        <label class="form-label">الشهر</label>
        <input type="month" id="acc-month" class="form-control" value="${escapeHtml(state.month)}" />
      </div>
      ${can("accounting.create_entry")
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-acc-new"><i data-lucide="plus"></i><span>قيد جديد</span></button>` : ""}
      ${state.accounts.length === 0 && can("accounting.create_entry")
        ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-acc-seed"><i data-lucide="list-tree"></i><span>تهيئة شجرة الحسابات</span></button>` : ""}
      ${can("accounting.export")
        ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-acc-export"><i data-lucide="download"></i><span>تصدير الشهر CSV</span></button>` : ""}
      ${can("accounting.close_period")
        ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-acc-close-period">
             <i data-lucide="${locked ? "lock-open" : "lock"}"></i><span>${locked ? "فتح الفترة" : "إقفال الفترة"}</span></button>` : ""}
      ${locked ? `<span class="badge badge-warning">فترة مقفلة</span>` : ""}
    </div>
    <div class="stat-grid">
      <div class="info-tile"><small>دخل الشهر</small><strong>${sum.income.toLocaleString("en-US")} ${escapeHtml(currency)}</strong></div>
      <div class="info-tile"><small>مصروف الشهر</small><strong>${sum.expense.toLocaleString("en-US")} ${escapeHtml(currency)}</strong></div>
      <div class="info-tile"><small>الصافي</small><strong>${sum.net.toLocaleString("en-US")} ${escapeHtml(currency)}</strong></div>
      <div class="info-tile"><small>قيود</small><strong>${sum.count}</strong></div>
    </div>
    <section class="glass-card section-card" style="margin-bottom:14px;">
      <div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>التاريخ</th><th>الحساب</th><th>النوع</th><th>المبلغ</th><th>ملاحظة</th><th>بواسطة</th><th></th></tr></thead>
        <tbody>
          ${entries.map((e) => `
            <tr>
              <td>${escapeHtml(e.date || "")}</td>
              <td>${escapeHtml(accountName(e.accountCode))}</td>
              <td><span class="badge ${e.type === "income" ? "badge-success" : e.type === "expense" ? "badge-danger" : "badge-neutral"}">
                ${e.type === "income" ? "دخل" : e.type === "expense" ? "مصروف" : "تحويل"}</span></td>
              <td>${safeNumber(e.amount).toLocaleString("en-US")} ${escapeHtml(e.currency || currency)}</td>
              <td>${escapeHtml(e.note || "—")}</td>
              <td>${escapeHtml(e.actorEmail || "")}</td>
              <td>${can("accounting.edit_entry") && (!locked || isDeveloper())
                ? `<button type="button" class="icon-only-btn" style="color:var(--danger);" data-acc-del="${escapeHtml(e.id)}" aria-label="حذف القيد"><i data-lucide="trash-2"></i></button>` : ""}</td>
            </tr>`).join("") || `<tr><td colspan="7" class="text-muted">لا قيود في هذا الشهر.</td></tr>`}
        </tbody>
      </table></div>
    </section>
    ${can("accounting.view_reports") ? `
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:10px;"><i data-lucide="feather"></i><span>مستحقات المؤلفين التقديرية</span></h3>
        ${royalties.length === 0
          ? `<p class="text-muted">تظهر هنا متى حُددت نسبة عمولة (royaltyPercent) على الكتب ووُجدت طلبات عليها. النسبة الافتراضية قرار أحمد لم يُحسم بعد.</p>`
          : `<div class="data-table-wrap"><table class="data-table">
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

function openEntryModal(container, ctx) {
  const accounts = state.accounts.length ? state.accounts : DEFAULT_ACCOUNTING_ACCOUNTS;
  const currency = AppStore.publicSettings.currency || "ر.س";
  openModal({
    title: "قيد محاسبي جديد",
    icon: "calculator",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">النوع</label>
          <select id="en-type" class="form-control">
            <option value="income">دخل</option>
            <option value="expense">مصروف</option>
            <option value="transfer">تحويل</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">الحساب</label>
          <select id="en-account" class="form-control">
            ${accounts.map((a) => `<option value="${escapeHtml(a.code)}">${escapeHtml(a.name)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">المبلغ</label>
          <input type="number" id="en-amount" class="form-control" min="0" step="0.01" />
        </div>
        <div class="form-group">
          <label class="form-label">العملة</label>
          <input type="text" id="en-currency" class="form-control" value="${escapeHtml(currency)}" />
        </div>
        <div class="form-group">
          <label class="form-label">التاريخ</label>
          <input type="date" id="en-date" class="form-control" value="${new Date().toISOString().slice(0, 10)}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">ملاحظة</label>
          <input type="text" id="en-note" class="form-control" placeholder="مثال: دفعة طباعة رواية... / مبيعات معرض..." />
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
    if (periodLocked(periodOf(data.date)) && !isDeveloper()) {
      return showToast("هذه الفترة مقفلة؛ القيد فيها للمطور وحده.", "warning");
    }
    try {
      const ref = await addDoc(collection(db, "accounting_entries"), {
        ...data, period: periodOf(data.date), refType: "manual", refId: "",
        actorEmail: getAccessState().email, createdAt: serverTimestamp()
      });
      await logAudit("create_entry", "accounting", ref.id,
        `قيد ${data.type === "income" ? "دخل" : data.type === "expense" ? "مصروف" : "تحويل"} ${accountName(data.accountCode)} ${data.amount} ${data.currency}`);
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

function renderEmployees() {
  return `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      ${can("employees.create")
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-emp-new"><i data-lucide="user-plus"></i><span>موظف جديد</span></button>` : ""}
    </div>
    <div class="alert-box alert-info" style="margin-bottom:12px;">
      بيانات الموظف هنا لا تمنح أي دخول للكنترول؛ الدخول يُمنح بالبريد من شاشة «الصلاحيات» وحدها.
    </div>
    ${state.employees.length === 0
      ? `<div class="glass-card empty-state"><i data-lucide="users"></i><p>لا موظفون مسجلون بعد.</p></div>`
      : `<div class="entity-cards-list">
          ${state.employees.map((e) => `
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
          <label class="form-label">الجنس (لخطاب مساعد الكنترول)</label>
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
      ${!isNew && can("employees.pay_salary") ? `
        <button type="button" class="btn btn-ghost btn-sm" id="btn-emp-pay" style="margin-top:12px;">
          <i data-lucide="banknote"></i><span>صرف راتب هذا الشهر</span>
        </button>` : ""}
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-emp-cancel">تراجع</button>
      ${can("employees.edit") || can("employees.create")
        ? `<button type="button" class="btn btn-primary" id="btn-emp-save"><i data-lucide="save"></i><span>حفظ</span></button>` : ""}
    `
  });

  document.getElementById("btn-emp-cancel")?.addEventListener("click", closeModal);
  document.getElementById("btn-emp-save")?.addEventListener("click", async () => {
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

  document.getElementById("btn-emp-pay")?.addEventListener("click", async () => {
    const amount = safeNumber(emp.baseSalary);
    if (amount <= 0) return showToast("حدد الراتب الأساسي أولاً.", "warning");
    const period = new Date().toISOString().slice(0, 7);
    const ok = await confirmAction({
      title: "صرف راتب",
      message: `تسجيل صرف راتب ${emp.name} عن ${period} بمبلغ ${amount.toLocaleString("en-US")}؟ سيُسجَّل قيد رواتب في المحاسبة إن كانت مفعّلة وبصلاحيتك.`
    });
    if (!ok) return;
    try {
      const actor = getAccessState();
      const dupSnap = await getDocs(query(collection(db, "salary_payments"),
        where("employeeId", "==", emp.id), where("period", "==", period), limit(1))).catch(() => ({ docs: [] }));
      if (dupSnap.docs.length > 0) {
        return showToast(`راتب ${emp.name} عن ${period} مسجل أصلاً؛ لا صرف مكرر.`, "warning");
      }
      const payRef = await addDoc(collection(db, "salary_payments"), {
        employeeId: emp.id, employeeName: emp.name, period, amount,
        actorEmail: actor.email, createdAt: serverTimestamp()
      });
      // قيد محاسبي تلقائي متى توفرت الصلاحية؛ غيابها لا يمنع تسجيل الصرف
      if (can("accounting.create_entry")) {
        await addDoc(collection(db, "accounting_entries"), {
          type: "expense", accountCode: "salaries", amount,
          currency: AppStore.publicSettings.currency || "ر.س",
          date: new Date().toISOString().slice(0, 10), period,
          refType: "employee", refId: emp.id,
          note: `راتب ${emp.name} عن ${period}`,
          actorEmail: actor.email, createdAt: serverTimestamp()
        }).catch(() => {});
      }
      await logAudit("pay_salary", "employee", emp.id, `صرف راتب ${emp.name} عن ${period}: ${amount}`);
      closeModal();
      showToast("سُجّل صرف الراتب.", "success");
      await loadTab();
      renderMain(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر تسجيل صرف الراتب.", "danger");
    }
  });
}

/* ============================================================================
 * 4. الحضور والإجازات + المهام والإشعارات + تقارير المؤسسة
 * ========================================================================== */
const ATT_STATUSES = { present: "حاضر", absent: "غائب", late: "متأخر", leave: "إجازة" };
const TASK_STATUSES = { open: "مفتوحة", doing: "قيد التنفيذ", done: "منجزة" };

async function loadEnterprise() {
  const [eSnap, aSnap, lSnap, tSnap] = await Promise.all([
    getDocs(collection(db, "employees")).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, "attendance_records"), limit(300))).catch(() => ({ docs: [] })),
    getDocs(collection(db, "leave_requests")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "tasks")).catch(() => ({ docs: [] }))
  ]);
  state.employees = eSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.attendance = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  state.leaves = lSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.tasks = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.due || "9999").localeCompare(String(b.due || "9999")));
}
const empName = (id) => state.employees.find((e) => e.id === id)?.name || "موظف";
const today = () => new Date().toISOString().slice(0, 10);

function renderAttendance() {
  const pending = state.leaves.filter((l) => l.status === "pending");
  return `
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
    ${can("attendance.record") ? `<button class="btn btn-primary btn-sm" id="btn-att-new"><i data-lucide="calendar-check"></i><span>تسجيل حضور/غياب</span></button>` : ""}
    ${can("attendance.request_leave") ? `<button class="btn btn-ghost btn-sm" id="btn-leave-new"><i data-lucide="palmtree"></i><span>طلب إجازة</span></button>` : ""}
    ${can("attendance.export") ? `<button class="btn btn-ghost btn-sm" id="btn-att-csv"><i data-lucide="download"></i><span>تصدير CSV</span></button>` : ""}
  </div>
  ${pending.length ? `<div class="glass-card section-card"><h3>طلبات إجازة بانتظار الاعتماد (${pending.length})</h3>
    ${pending.map((l) => `<div class="slim-card glass-card"><div class="slim-body">
      <div class="slim-title">${escapeHtml(empName(l.employeeId))} — ${escapeHtml(l.from || "")} ← ${escapeHtml(l.to || "")}</div>
      <div class="slim-sub">${escapeHtml(l.reason || "")}</div></div>
      ${can("attendance.approve_leave") ? `<button class="btn btn-primary btn-sm" data-leave-ok="${l.id}">اعتماد</button>
      <button class="btn btn-ghost btn-sm" data-leave-no="${l.id}">رفض</button>` : ""}</div>`).join("")}</div>` : ""}
  <div class="glass-card section-card"><h3>سجل الحضور</h3>
  ${state.attendance.length ? state.attendance.slice(0, 60).map((a) => `
    <div class="slim-card glass-card"><div class="slim-body">
      <div class="slim-title">${escapeHtml(empName(a.employeeId))} — ${ATT_STATUSES[a.status] || a.status}</div>
      <div class="slim-sub">${escapeHtml(a.date || "")}${a.note ? ` • ${escapeHtml(a.note)}` : ""}</div>
    </div></div>`).join("") : `<p>لا سجلات بعد.</p>`}</div>`;
}
function bindAttendance(container, ctx) {
  const empOptions = state.employees.map((e) => `<option value="${e.id}">${escapeHtml(e.name || "")}</option>`).join("");
  container.querySelector("#btn-att-new")?.addEventListener("click", () => {
    openModal({ title: "تسجيل حضور/غياب", icon: "calendar-check", bodyHtml: `<div class="form-grid">
      <div class="form-group"><label class="form-label">الموظف</label><select id="att-emp" class="form-control">${empOptions}</select></div>
      <div class="form-group"><label class="form-label">التاريخ</label><input type="date" id="att-date" class="form-control" value="${today()}"></div>
      <div class="form-group"><label class="form-label">الحالة</label><select id="att-status" class="form-control">
        ${Object.entries(ATT_STATUSES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
      <div class="form-group"><label class="form-label">ملاحظة</label><input id="att-note" class="form-control"></div></div>`,
      footerHtml: `<button class="btn btn-primary" id="att-save">حفظ</button>` });
    document.getElementById("att-save").onclick = async () => {
      if (!document.getElementById("att-emp").value || !document.getElementById("att-date").value) {
        return showToast("اختر الموظف والتاريخ أولاً (أضف موظفاً من وحدة الموظفين إن لم يوجد).", "warning");
      }
      try {
      await addDoc(collection(db, "attendance_records"), {
        employeeId: document.getElementById("att-emp").value,
        date: document.getElementById("att-date").value,
        status: document.getElementById("att-status").value,
        note: document.getElementById("att-note").value.trim(),
        actorEmail: getAccessState().email, createdAt: serverTimestamp() });
      await logAudit("attendance_record", "attendance", "", "تسجيل حضور/غياب");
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
      const lvFrom = document.getElementById("lv-from").value;
      const lvTo = document.getElementById("lv-to").value;
      if (!document.getElementById("lv-emp").value || !lvFrom || !lvTo || lvTo < lvFrom) {
        return showToast("اختر الموظف وفترة إجازة صحيحة (إلى لا تسبق من).", "warning");
      }
      try {
      await addDoc(collection(db, "leave_requests"), {
        employeeId: document.getElementById("lv-emp").value,
        from: document.getElementById("lv-from").value, to: document.getElementById("lv-to").value,
        reason: document.getElementById("lv-reason").value.trim(), status: "pending",
        actorEmail: getAccessState().email, createdAt: serverTimestamp() });
      closeModal(); await loadEnterprise(); renderMain(container, ctx);
      } catch (err) { showToast(err?.message || "تعذر إرسال طلب الإجازة.", "danger"); }
    };
  });
  container.querySelectorAll("[data-leave-ok],[data-leave-no]").forEach((b) => b.onclick = async () => {
    const id = b.getAttribute("data-leave-ok") || b.getAttribute("data-leave-no");
    const ok = b.hasAttribute("data-leave-ok");
    await updateDoc(doc(db, "leave_requests", id), { status: ok ? "approved" : "rejected", decidedBy: getAccessState().email });
    await logAudit(ok ? "leave_approve" : "leave_reject", "leave", id, ok ? "اعتماد إجازة" : "رفض إجازة");
    await loadEnterprise(); renderMain(container, ctx);
  });
  container.querySelector("#btn-att-csv")?.addEventListener("click", () =>
    downloadCsv("attendance.csv", [["الموظف", "التاريخ", "الحالة", "ملاحظة"],
      ...state.attendance.map((a) => [empName(a.employeeId), a.date, ATT_STATUSES[a.status] || a.status, a.note || ""])]));
}

function renderTasks() {
  const overdue = state.tasks.filter((t) => t.status !== "done" && t.due && t.due < today());
  const pendingLeaves = state.leaves.filter((l) => l.status === "pending").length;
  return `
  ${(overdue.length || pendingLeaves) ? `<div class="alert-box alert-warning" style="margin-bottom:12px">
    إشعارات داخلية: ${overdue.length} مهمة متأخرة${pendingLeaves ? ` • ${pendingLeaves} طلب إجازة بانتظار الاعتماد` : ""}</div>` : ""}
  <div style="margin-bottom:12px">${can("tasks.create") ? `<button class="btn btn-primary btn-sm" id="btn-task-new"><i data-lucide="list-plus"></i><span>مهمة جديدة</span></button>` : ""}</div>
  ${state.tasks.length ? state.tasks.map((t) => `
    <div class="slim-card glass-card"><div class="slim-body">
      <div class="slim-title">${escapeHtml(t.title || "")}</div>
      <div class="slim-sub">${escapeHtml(t.assigneeName || t.assigneeEmail || "")}${t.due ? ` • تستحق ${escapeHtml(t.due)}` : ""} • ${TASK_STATUSES[t.status] || t.status}${t.priority === "high" ? " • أولوية عالية" : ""}</div>
    </div>
    ${can("tasks.edit") && t.status !== "done" ? `<button class="btn btn-ghost btn-sm" data-task-done="${t.id}">إنجاز</button>` : ""}
    ${can("tasks.delete") ? `<button class="btn btn-ghost btn-sm" data-task-del="${t.id}">حذف</button>` : ""}</div>`).join("")
    : `<div class="glass-card empty-state"><p>لا مهام بعد.</p></div>`}`;
}
function bindTasks(container, ctx) {
  container.querySelector("#btn-task-new")?.addEventListener("click", () => {
    openModal({ title: "مهمة جديدة", icon: "list-plus", bodyHtml: `<div class="form-grid">
      <div class="form-group full-span"><label class="form-label">العنوان *</label><input id="tk-title" class="form-control"></div>
      <div class="form-group"><label class="form-label">المسند إليه (الاسم أو البريد)</label><input id="tk-assignee" class="form-control"></div>
      <div class="form-group"><label class="form-label">الاستحقاق</label><input type="date" id="tk-due" class="form-control"></div>
      <div class="form-group"><label class="form-label">الأولوية</label><select id="tk-pri" class="form-control">
        <option value="normal">عادية</option><option value="high">عالية</option></select></div></div>`,
      footerHtml: `<button class="btn btn-primary" id="tk-save">حفظ</button>` });
    document.getElementById("tk-save").onclick = async () => {
      const title = document.getElementById("tk-title").value.trim();
      if (!title) return showToast("عنوان المهمة إلزامي.", "warning");
      await addDoc(collection(db, "tasks"), { title,
        assigneeName: document.getElementById("tk-assignee").value.trim(),
        due: document.getElementById("tk-due").value,
        priority: document.getElementById("tk-pri").value, status: "open",
        createdBy: getAccessState().email, createdAt: serverTimestamp() });
      await logAudit("task_create", "task", "", `مهمة: ${title}`);
      closeModal(); await loadEnterprise(); renderMain(container, ctx);
    };
  });
  container.querySelectorAll("[data-task-done]").forEach((b) => b.onclick = async () => {
    await updateDoc(doc(db, "tasks", b.getAttribute("data-task-done")), { status: "done", doneBy: getAccessState().email });
    await loadEnterprise(); renderMain(container, ctx);
  });
  container.querySelectorAll("[data-task-del]").forEach((b) => b.onclick = async () => {
    if (!await confirmAction({ title: "حذف مهمة", message: "حذف هذه المهمة نهائياً؟" })) return;
    await deleteDoc(doc(db, "tasks", b.getAttribute("data-task-del")));
    await loadEnterprise(); renderMain(container, ctx);
  });
}

async function loadReports() {
  const grab = async (name, perm, lim = 300) => perm
    ? (await getDocs(query(collection(db, name), limit(lim))).catch(() => ({ docs: [] }))).docs.map((d) => ({ id: d.id, ...d.data() }))
    : [];
  [state.repOrders, state.repSubs, state.repBooks, state.repEntries, state.repItems] = await Promise.all([
    grab("orders", can("orders.view")), grab("subscription_orders", can("subscriptions.view")),
    grab("books", can("books.view")), grab("accounting_entries", can("accounting.view_reports"), 500),
    grab("inventory_items", can("inventory.view"))]);
  await loadEnterprise();
}
function renderReports() {
  const orders = state.repOrders || [], subs = state.repSubs || [], books = state.repBooks || [];
  const entries = state.repEntries || [], items = state.repItems || [];
  const sales = orders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const fin = summarizeEntries(entries);
  const low = items.filter((i) => isLowStock(i)).length;
  const card = (t, v, sub = "") => `<div class="glass-card section-card"><h3>${t}</h3><p style="font-size:1.5rem;font-weight:800">${v}</p><small>${sub}</small></div>`;
  return `<div style="margin-bottom:12px">${can("reports.export") ? `<button class="btn btn-primary btn-sm" id="btn-rep-csv"><i data-lucide="download"></i><span>تصدير تقرير CSV</span></button>` : ""}</div>
  <div class="form-grid">
    ${can("orders.view") ? card("المبيعات/الطلبات", orders.length, `إجمالي ${sales.toLocaleString("en-US")}`) : ""}
    ${can("subscriptions.view") ? card("طلبات الاشتراك", subs.length) : ""}
    ${can("books.view") ? card("الكتب", books.length, `منشور ${books.filter((b) => b.published !== false).length}`) : ""}
    ${can("accounting.view_reports") ? card("المالية", fin.net.toLocaleString("en-US"), `دخل ${fin.income.toLocaleString("en-US")} • مصروف ${fin.expense.toLocaleString("en-US")}`) : ""}
    ${can("inventory.view") ? card("المخزون", items.length, `قرب النفاد ${low}`) : ""}
    ${can("employees.view") || can("tasks.view") || can("attendance.view")
      ? card("الموظفون والمهام", can("employees.view") ? state.employees.length : "—",
          `${can("tasks.view") ? `مهام مفتوحة ${state.tasks.filter((t) => t.status !== "done").length}` : ""}${can("attendance.view") ? ` • إجازات معلقة ${state.leaves.filter((l) => l.status === "pending").length}` : ""}`)
      : ""}
  </div>`;
}
function bindReports(container) {
  container.querySelector("#btn-rep-csv")?.addEventListener("click", () => {
    const rows = [["القسم", "القيمة"]];
    if (can("orders.view")) rows.push(["الطلبات", (state.repOrders || []).length]);
    if (can("subscriptions.view")) rows.push(["طلبات الاشتراك", (state.repSubs || []).length]);
    if (can("books.view")) rows.push(["الكتب", (state.repBooks || []).length]);
    if (can("inventory.view")) rows.push(["أصناف المخزون", (state.repItems || []).length]);
    if (can("employees.view")) rows.push(["الموظفون", state.employees.length]);
    if (can("tasks.view")) rows.push(["مهام مفتوحة", state.tasks.filter((t) => t.status !== "done").length]);
    downloadCsv("safaqat-report.csv", rows);
  });
}
