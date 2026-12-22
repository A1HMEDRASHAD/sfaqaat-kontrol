import {
  db,
  collection,
  doc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
  serverTimestamp
} from "../core/firebase-client.js";
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { logAudit, can } from "../core/permissions.js";
import { COUPON_SCOPES, sanitizeCouponInput } from "../core/coupon-rules.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  safeNumber,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  formatDateArabic,
  formatCurrency,
  warnLoadFailure
} from "../core/ui.js";

const SCOPE_LABELS = COUPON_SCOPES;

let state = {
  tab: "coupons", // coupons | bundles
  selectedId: null,
  coupons: [],
  bundles: [],
  books: [],
  categories: []
};

export async function render(container, ctx = {}) {
  if (!can("coupons.view") && !can("coupons")) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>عرض الكوبونات والعروض يحتاج صلاحية coupons.view.</p></div>`;
    refreshIcons(container);
    return;
  }
  await loadData();
  renderCurrent(container, ctx);
}

async function loadData() {
  const [cSnap, bSnap, booksSnap, catSnap] = await Promise.all([
    getDocs(query(collection(db, "coupons"), limit(200))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "bundles"), limit(200))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "books"), limit(500))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "categories"), limit(200))).catch((e) => warnLoadFailure(e))
  ]);

  state.coupons = cSnap.docs
    .map((d) => ({ code: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  state.bundles = bSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  state.books = booksSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.title || "").localeCompare(b.title || "", "ar"));

  state.categories = catSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.order || 999) - (b.order || 999) || (a.name || "").localeCompare(b.name || "", "ar"));
  // احتياط: إن خلت وثائق الفئات، تُشتق الفئات/الفروع من الكتب نفسها
  if (!state.categories.length) {
    const byCat = new Map();
    for (const b of state.books) {
      if (!b.categoryId || !b.category) continue;
      if (!byCat.has(b.categoryId)) byCat.set(b.categoryId, { id: b.categoryId, name: b.category, branches: [] });
      const cat = byCat.get(b.categoryId);
      const branchName = b.branchName || b.branch || "";
      if (b.branchId && branchName && !cat.branches.some((x) => x.id === b.branchId)) {
        cat.branches.push({ id: b.branchId, name: branchName });
      }
    }
    state.categories = [...byCat.values()];
  }
}

function renderCurrent(container, ctx) {
  if (state.selectedId) {
    if (state.tab === "coupons") {
      const c = state.coupons.find((x) => x.code === state.selectedId);
      if (c) return renderCouponDetail(container, c, ctx);
    } else {
      const b = state.bundles.find((x) => x.id === state.selectedId);
      if (b) return renderBundleDetail(container, b, ctx);
    }
    state.selectedId = null;
  }

  ctx.restoreMainDock?.();
  renderList(container, ctx);
}

function renderList(container, ctx) {
  const currency = AppStore.publicSettings.currency || "ج.م";
  ctx.setHeadingActions?.(
    state.tab === "coupons"
      ? (can("coupons.create")
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-cp-top"><i data-lucide="plus-circle"></i><span>كوبون جديد</span></button>`
        : "")
      : (can("coupons.create")
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-bnd-top"><i data-lucide="gift"></i><span>باكج جديد</span></button>`
        : "")
  );

  container.innerHTML = `
    <div class="filter-pills-row">
      <button type="button" class="filter-pill ${state.tab === "coupons" ? "active" : ""}" data-cb-tab="coupons">
        الكوبونات والعروض التلقائية (${state.coupons.length})
      </button>
      <button type="button" class="filter-pill ${state.tab === "bundles" ? "active" : ""}" data-cb-tab="bundles">
        باكجات الكتب المجمّعة (${state.bundles.length})
      </button>
    </div>

    ${state.tab === "coupons" ? renderCouponsCards(currency) : renderBundlesCards(currency)}
  `;

  container.querySelectorAll("[data-cb-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.getAttribute("data-cb-tab");
      state.selectedId = null;
      renderCurrent(container, ctx);
    });
  });

  document.getElementById("btn-add-cp-top")?.addEventListener("click", () => openCouponModal(null, container, ctx));
  document.getElementById("btn-add-bnd-top")?.addEventListener("click", () => openBundleModal(null, container, ctx));

  container.querySelectorAll("[data-open-cb]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-cb");
      renderCurrent(container, ctx);
    });
  });

  refreshIcons(container);
}

function renderCouponsCards(currency) {
  if (state.coupons.length === 0) {
    return `<div class="glass-card empty-state"><i data-lucide="ticket-percent"></i><p>لا توجد كوبونات خصم منشأة حالياً.</p></div>`;
  }

  return `
    <div class="entity-cards-list">
      ${state.coupons.map((c) => {
        const valText = c.type === "percent" ? `${c.value}%` : formatCurrency(c.value || 0, currency);
        const expired = c.expiresAt && Date.parse(c.expiresAt) <= Date.now();
        const notStarted = c.startsAt && Date.parse(c.startsAt) > Date.now();
        const active = c.active !== false && !expired && !notStarted;
        return `
          <article class="glass-card slim-card" data-open-cb="${escapeHtml(c.code)}">
            <div class="slim-thumb square"><i data-lucide="ticket-percent"></i></div>
            <div class="slim-body">
              <div class="slim-title ltr-text" style="text-align:right;">${escapeHtml(c.code)}</div>
              <div class="slim-sub">${escapeHtml(SCOPE_LABELS[c.scope] || SCOPE_LABELS.all)}</div>
              <div class="slim-meta">
                <span class="badge ${active ? "badge-success" : "badge-danger"}">${active ? "فعّال" : notStarted ? "لم يبدأ بعد" : "موقوف / منتهي"}</span>
                <span class="badge badge-brand">${escapeHtml(valText)}</span>
                ${c.autoApply ? `<span class="badge badge-info">تلقائي للجميع</span>` : ""}
                ${c.currency && c.currency !== AppStore.publicSettings.currencyCode ? `<span class="badge badge-warning">بعملة ${escapeHtml(c.currency)} — لا يسري على طلبات ${escapeHtml(AppStore.publicSettings.currencyCode || "")}</span>` : ""}
              </div>
            </div>
            <i data-lucide="chevron-left" class="slim-chevron"></i>
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function renderCouponDetail(container, c, ctx) {
  const currency = AppStore.publicSettings.currency || "ج.م";
  const valText = c.type === "percent" ? `${c.value}%` : formatCurrency(c.value || 0, currency);

  ctx.setHeadingActions?.("");
  const dock = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } }
  ];
  if (can("coupons.edit")) {
    dock.push({ id: "edit", label: "تعديل", icon: "pencil", variant: "primary", onClick: () => openCouponModal(c, container, ctx) });
  }
  if (can("coupons.deactivate")) {
    dock.push({
      id: "toggle-active",
      label: c.active === false ? "تفعيل" : "إيقاف",
      icon: c.active === false ? "play-circle" : "pause-circle",
      variant: "ghost",
      onClick: async () => {
        if (!can("coupons.deactivate")) return showToast("لا صلاحية إيقاف أو تفعيل الكوبون.", "warning");
        const next = c.active === false;
        const ok = await confirmAction({
          title: next ? "تفعيل الكوبون" : "إيقاف الكوبون",
          message: `هل أنت متأكد من ${next ? "تفعيل" : "إيقاف"} الكوبون (${c.code}) فوراً في المتجر؟`,
          confirmText: next ? "نعم، تفعيل" : "نعم، إيقاف",
          cancelText: "تراجع",
          danger: !next
        });
        if (!ok) return;
        try {
          await updateDoc(doc(db, "coupons", c.code), { active: next, updatedAt: serverTimestamp() });
          await logAudit(next ? "activate_coupon" : "deactivate_coupon", "coupon", c.code,
            `${next ? "تفعيل" : "إيقاف"} كوبون ${c.code}`);
          showToast(next ? "تم تفعيل الكوبون." : "تم إيقاف الكوبون فوراً.", "success");
          await loadData();
          renderCurrent(container, ctx);
        } catch (err) {
          showToast(err?.message || "تعذر تحديث حالة الكوبون.", "danger");
        }
      }
    });
  }
  if (can("coupons.deactivate")) dock.push({
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        if (!can("coupons.deactivate")) return showToast("لا صلاحية حذف الكوبون.", "warning");
        const ok = await confirmAction({ title: "حذف الكوبون", message: `هل تريد حذف الكوبون (${c.code}) نهائياً؟`, danger: true });
        if (!ok) return;
        await deleteDoc(doc(db, "coupons", c.code));
        await logAudit("delete_coupon", "coupon", c.code, `حذف كوبون ${c.code}`);
        state.selectedId = null;
        showToast("تم حذف الكوبون.", "success");
        await loadData();
        renderCurrent(container, ctx);
      }
    });
  ctx.setContextualDock?.(dock);

  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="ltr-text" style="text-align:right;">${escapeHtml(c.code)}</h3>
        <span class="badge ${c.active !== false ? "badge-success" : "badge-danger"}">${c.active !== false ? "فعّال" : "موقوف"}</span>
      </div>
      <div class="detail-info-grid">
        <div class="info-tile"><small>قيمة الخصم</small><strong class="text-brand">${escapeHtml(valText)}</strong></div>
        <div class="info-tile"><small>النطاق</small><strong>${escapeHtml(SCOPE_LABELS[c.scope] || SCOPE_LABELS.all)}</strong></div>
        <div class="info-tile"><small>التفعيل التلقائي</small><strong>${c.autoApply ? "مفعّل تلقائياً لجميع العملاء" : "يدوي بإدخال الرمز"}</strong></div>
        <div class="info-tile"><small>الاستخدام</small><strong>${safeNumber(c.usedCount)} / ${safeNumber(c.maxUses) > 0 ? safeNumber(c.maxUses) : "مفتوح"}</strong></div>
        <div class="info-tile"><small>سقف الخصم</small><strong>${safeNumber(c.maxDiscount) > 0 ? formatCurrency(c.maxDiscount, currency) : "بلا سقف"}</strong></div>
        <div class="info-tile"><small>حد كل عميل</small><strong>${c.perCustomerLimit === 0 ? "بلا حد" : `${safeNumber(c.perCustomerLimit, 1)} مرة`}</strong></div>
        <div class="info-tile"><small>الحد الأدنى للطلب</small><strong>${safeNumber(c.minOrder) > 0 ? formatCurrency(c.minOrder, currency) : "بدون حد"}</strong></div>
        <div class="info-tile"><small>بداية الصلاحية</small><strong>${c.startsAt ? formatDateArabic(c.startsAt) : "فوراً"}</strong></div>
        <div class="info-tile"><small>الانتهاء</small><strong>${c.expiresAt ? formatDateArabic(c.expiresAt) : "مفتوح"}</strong></div>
        <div class="info-tile"><small>الجمع مع كوبون آخر</small><strong>غير مسموح — كوبون واحد لكل طلب</strong></div>
      </div>
      ${c.autoApply && c.autoMessage ? `
        <div class="switch-row" style="margin-top:12px;">
          <span>الرسالة التحفيزية للعميل: <strong>${escapeHtml(c.autoMessage)}</strong></span>
        </div>
      ` : ""}
    </section>
  `;
  refreshIcons(container);
}

function openCouponModal(coupon, container, ctx) {
  const isEdit = Boolean(coupon);
  const selectedIds = new Set(coupon?.targetBookIds || []);
  const selectedCatIds = new Set(coupon?.categoryIds || []);
  const selectedBranchIds = new Set(coupon?.branchIds || []);
  const expiresVal = coupon?.expiresAt ? String(coupon.expiresAt).slice(0, 10) : "";
  const startsVal = coupon?.startsAt ? String(coupon.startsAt).slice(0, 10) : "";
  const allBranches = state.categories.flatMap((cat) =>
    (Array.isArray(cat.branches) ? cat.branches : []).map((b) => ({ ...b, categoryName: cat.name })));

  openModal({
    title: isEdit ? `تعديل كوبون: ${coupon.code}` : "إنشاء كوبون خصم أو عرض تلقائي",
    icon: "ticket-percent",
    size: "lg",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">رمز الكوبون *</label>
          <input type="text" id="cp-code" class="form-control ltr-text" value="${escapeHtml(coupon?.code || "")}" ${isEdit ? "readonly" : ""} placeholder="مثال: WELCOME15" />
        </div>
        <div class="form-group">
          <label class="form-label">نوع الخصم</label>
          <select id="cp-type" class="form-control">
            <option value="percent" ${(coupon?.type || "percent") === "percent" ? "selected" : ""}>نسبة مئوية (%)</option>
            <option value="fixed" ${coupon?.type === "fixed" ? "selected" : ""}>مبلغ ثابت</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">قيمة الخصم *</label>
          <input type="number" step="0.01" min="0.01" id="cp-value" class="form-control" value="${safeNumber(coupon?.value, 10)}" />
        </div>
        <div class="form-group">
          <label class="form-label">نطاق تطبيق الكوبون *</label>
          <select id="cp-scope" class="form-control">
            <option value="all" ${(coupon?.scope || "all") === "all" ? "selected" : ""}>سلة المتجر بالكامل (الكتب والباكجات)</option>
            <option value="specific_books" ${coupon?.scope === "specific_books" ? "selected" : ""}>كتاب أو كتب محددة فقط</option>
            <option value="categories" ${coupon?.scope === "categories" ? "selected" : ""}>فئات محددة فقط</option>
            <option value="branches" ${coupon?.scope === "branches" ? "selected" : ""}>فروع محددة فقط</option>
            <option value="packages" ${coupon?.scope === "packages" ? "selected" : ""}>باقات الاشتراك الرقمي</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">الحد الأدنى للطلب (0 = بدون حد)</label>
          <input type="number" min="0" step="0.01" id="cp-min" class="form-control" value="${safeNumber(coupon?.minOrder, 0)}" />
        </div>
        <div class="form-group">
          <label class="form-label">الحد الأقصى للاستخدام (0 = مفتوح)</label>
          <input type="number" min="0" id="cp-max" class="form-control" value="${safeNumber(coupon?.maxUses, 0)}" />
        </div>
        <div class="form-group">
          <label class="form-label">سقف الخصم (0 = بلا سقف)</label>
          <input type="number" min="0" step="0.01" id="cp-max-discount" class="form-control" value="${safeNumber(coupon?.maxDiscount, 0)}" />
          <span class="form-hint">أقصى مبلغ خصم مهما بلغت النسبة/القيمة.</span>
        </div>
        <div class="form-group">
          <label class="form-label">حد الاستخدام لكل عميل (0 = بلا حد)</label>
          <input type="number" min="0" max="100" id="cp-per-customer" class="form-control" value="${coupon?.perCustomerLimit === undefined ? 1 : safeNumber(coupon.perCustomerLimit, 1)}" />
          <span class="form-hint">الافتراضي مرة واحدة لكل حساب؛ يفرضه الجسر خادمياً.</span>
        </div>
        <div class="form-group">
          <label class="form-label">بداية الصلاحية (اختياري)</label>
          <input type="date" id="cp-starts" class="form-control ltr-text" value="${escapeHtml(startsVal)}" />
        </div>
        <div class="form-group">
          <label class="form-label">تاريخ الانتهاء (اختياري)</label>
          <input type="date" id="cp-exp" class="form-control ltr-text" value="${escapeHtml(expiresVal)}" />
        </div>
        <div class="form-group" style="justify-content:flex-end;">
          <label class="check-pill"><input type="checkbox" id="cp-active" ${coupon?.active !== false ? "checked" : ""} /><span>تفعيل الكوبون فوراً</span></label>
        </div>

        <!-- خيار الكوبون التلقائي للجميع -->
        <div class="form-group full-span">
          <div class="switch-row">
            <div>
              <strong>تفعيل خصم تلقائي لجميع العملاء بدون كتابة الكود</strong>
              <div class="form-hint">عند تفعيله يُخصم تلقائياً للعميل مع رسالة تحفيزية حلوة في السلة أو صفحة الاشتراك.</div>
            </div>
            <label class="switch-control">
              <input type="checkbox" id="cp-auto" ${coupon?.autoApply ? "checked" : ""} />
              <span class="switch-slider"></span>
            </label>
          </div>
        </div>

        <div id="cp-auto-msg-wrap" class="form-group full-span ${coupon?.autoApply ? "" : "hidden"}">
          <label class="form-label">الرسالة التحفيزية للعميل عند الخصم التلقائي</label>
          <input type="text" id="cp-auto-msg" class="form-control" value="${escapeHtml(coupon?.autoMessage || "هدية ليك! اتفعّل خصم خاص تلقائياً على طلبك")}" />
        </div>

        <div id="cp-books-box" class="form-group full-span ${coupon?.scope === "specific_books" ? "" : "hidden"}">
          <label class="form-label">اختر الكتاب أو الكتب المستهدفة:</label>
          <input type="search" id="cp-book-search" class="form-control" placeholder="بحث ذكي في الكتب..." style="margin-bottom:6px;" />
          <div id="cp-books-grid" class="check-grid" style="max-height:190px;overflow-y:auto;">
            ${state.books.map((b) => `
              <label class="check-pill" data-bname="${escapeHtml((b.title || "").toLowerCase())}">
                <input type="checkbox" class="cp-book-cb" value="${escapeHtml(b.id)}" ${selectedIds.has(b.id) ? "checked" : ""} />
                <span>${escapeHtml(b.title)}</span>
              </label>
            `).join("")}
          </div>
        </div>

        <div id="cp-cats-box" class="form-group full-span ${coupon?.scope === "categories" ? "" : "hidden"}">
          <label class="form-label">اختر الفئة أو الفئات المشمولة:</label>
          <div class="check-grid" style="max-height:190px;overflow-y:auto;">
            ${state.categories.map((cat) => `
              <label class="check-pill">
                <input type="checkbox" class="cp-cat-cb" value="${escapeHtml(cat.id)}" ${selectedCatIds.has(cat.id) ? "checked" : ""} />
                <span>${escapeHtml(cat.name || cat.id)}</span>
              </label>
            `).join("") || `<span class="form-hint">لا فئات مسجلة بعد في إدارة الفئات.</span>`}
          </div>
        </div>

        <div id="cp-branches-box" class="form-group full-span ${coupon?.scope === "branches" ? "" : "hidden"}">
          <label class="form-label">اختر الفرع أو الفروع المشمولة:</label>
          <div class="check-grid" style="max-height:190px;overflow-y:auto;">
            ${allBranches.map((br) => `
              <label class="check-pill">
                <input type="checkbox" class="cp-branch-cb" value="${escapeHtml(br.id)}" ${selectedBranchIds.has(br.id) ? "checked" : ""} />
                <span>${escapeHtml(br.name || br.id)}${br.categoryName ? ` — ${escapeHtml(br.categoryName)}` : ""}</span>
              </label>
            `).join("") || `<span class="form-hint">لا فروع مسجلة بعد في إدارة الفئات.</span>`}
          </div>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-cp-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-cp-save">حفظ الكوبون</button>
    `
  });

  const scopeEl = document.getElementById("cp-scope");
  const booksBox = document.getElementById("cp-books-box");
  const catsBox = document.getElementById("cp-cats-box");
  const branchesBox = document.getElementById("cp-branches-box");
  scopeEl.addEventListener("change", () => {
    booksBox.classList.toggle("hidden", scopeEl.value !== "specific_books");
    catsBox.classList.toggle("hidden", scopeEl.value !== "categories");
    branchesBox.classList.toggle("hidden", scopeEl.value !== "branches");
  });

  const autoEl = document.getElementById("cp-auto");
  const autoMsgWrap = document.getElementById("cp-auto-msg-wrap");
  autoEl.addEventListener("change", () => autoMsgWrap.classList.toggle("hidden", !autoEl.checked));

  document.getElementById("cp-book-search").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll("#cp-books-grid [data-bname]").forEach((el) => {
      el.classList.toggle("hidden", q && !el.getAttribute("data-bname").includes(q));
    });
  });

  document.getElementById("btn-cp-cancel").onclick = closeModal;
  document.getElementById("btn-cp-save").onclick = async () => {
    if (isEdit && !can("coupons.edit")) return showToast("يلزم صلاحية coupons.edit لتعديل الكوبون.", "warning");
    if (!isEdit && !can("coupons.create")) return showToast("يلزم صلاحية coupons.create لإنشاء كوبون.", "warning");
    const starts = document.getElementById("cp-starts").value;
    const exp = document.getElementById("cp-exp").value;
    const checked = (sel) => Array.from(document.querySelectorAll(sel)).map((x) => x.value);
    const sanitized = sanitizeCouponInput({
      code: document.getElementById("cp-code").value,
      type: document.getElementById("cp-type").value,
      value: document.getElementById("cp-value").value,
      scope: scopeEl.value,
      targetBookIds: checked(".cp-book-cb:checked"),
      categoryIds: checked(".cp-cat-cb:checked"),
      branchIds: checked(".cp-branch-cb:checked"),
      minOrder: document.getElementById("cp-min").value,
      maxUses: document.getElementById("cp-max").value,
      maxDiscount: document.getElementById("cp-max-discount").value,
      perCustomerLimit: document.getElementById("cp-per-customer").value,
      startsAt: starts ? new Date(`${starts}T00:00:00`).toISOString() : null,
      expiresAt: exp ? new Date(`${exp}T23:59:59`).toISOString() : null,
      active: document.getElementById("cp-active").checked,
      autoApply: autoEl.checked,
      autoMessage: document.getElementById("cp-auto-msg").value,
      // مبالغ النموذج بعملة المتجر الحالية؛ الوسم صريح لا ضمني
      currency: AppStore.publicSettings.currencyCode || "EGP"
    });
    if (!sanitized.ok) return showToast(sanitized.error, "warning");
    const data = sanitized.value;
    // منع السباق غير الذري: عند تعديل كوبون قائم لا نكتب usedCount إطلاقاً حتى لا نطمس عدادات الاستخدام الحية
    const writePayload = {
      ...data,
      updatedAt: serverTimestamp(),
      ...(isEdit ? {} : { usedCount: 0, createdAt: serverTimestamp() })
    };
    await setDoc(doc(db, "coupons", data.code), writePayload, { merge: true });

    await logAudit("save_coupon", "coupon", data.code,
      `حفظ كوبون ${data.code} (نطاق ${data.scope}، سقف ${data.maxDiscount || "بلا سقف"}، حد عميل ${data.perCustomerLimit})`);
    closeModal();
    showToast("تم حفظ الكوبون.", "success");
    await loadData();
    state.selectedId = data.code;
    renderCurrent(container, ctx);
  };
}

/* ============================================================================
 * 2. الباكجات المجمّعة (بطاقة نحيفة ← صفحة مستقلة)
 * ========================================================================== */

function renderBundlesCards(currency) {
  if (state.bundles.length === 0) {
    return `<div class="glass-card empty-state"><i data-lucide="gift"></i><p>لا توجد باكجات مجمّعة حالياً.</p></div>`;
  }

  return `
    <div class="entity-cards-list">
      ${state.bundles.map((b) => `
        <article class="glass-card slim-card" data-open-cb="${escapeHtml(b.id)}">
          ${safeUrl(b.coverUrl) ? `<img class="slim-thumb square" src="${escapeHtml(safeUrl(b.coverUrl))}" alt="" width="50" height="50" loading="lazy" decoding="async" />` : `<div class="slim-thumb square"><i data-lucide="gift"></i></div>`}
          <div class="slim-body">
            <div class="slim-title">${escapeHtml(b.title)}</div>
            <div class="slim-sub">${(b.bookIds || []).length} كتب مجمّعة</div>
            <div class="slim-meta">
              <span class="badge ${b.active !== false ? "badge-success" : "badge-danger"}">${b.active !== false ? "ظاهر" : "مخفي"}</span>
              <span class="badge badge-brand">${formatCurrency(b.bundlePrice || 0, currency)}</span>
            </div>
          </div>
          <i data-lucide="chevron-left" class="slim-chevron"></i>
        </article>
      `).join("")}
    </div>
  `;
}

function renderBundleDetail(container, bnd, ctx) {
  const currency = AppStore.publicSettings.currency || "ج.م";
  const titles = (bnd.bookIds || []).map((id) => state.books.find((b) => b.id === id)?.title).filter(Boolean);

  ctx.setHeadingActions?.("");
  const bndDock = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } }
  ];
  if (can("coupons.edit")) {
    bndDock.push({ id: "edit", label: "تعديل", icon: "pencil", variant: "primary", onClick: () => openBundleModal(bnd, container, ctx) });
  }
  if (can("coupons.deactivate")) {
    bndDock.push({
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        if (!can("coupons.deactivate")) return showToast("لا صلاحية حذف الباكج.", "warning");
        const ok = await confirmAction({ title: "حذف الباكج", message: `حذف باكج «${bnd.title}» نهائياً؟`, danger: true });
        if (!ok) return;
        await deleteDoc(doc(db, "bundles", bnd.id));
        if (bnd.coverKey) await deleteFromBridge(bnd.coverKey).catch(() => {});
        state.selectedId = null;
        showToast("تم حذف الباكج.", "success");
        await loadData();
        renderCurrent(container, ctx);
      }
    });
  }
  ctx.setContextualDock?.(bndDock);

  container.innerHTML = `
    <section class="glass-card detail-hero-card">
      ${safeUrl(bnd.coverUrl) ? `<img class="detail-cover-lg" style="height:120px;" src="${escapeHtml(safeUrl(bnd.coverUrl))}" alt="" />` : ""}
      <div style="flex:1;">
        <h3>${escapeHtml(bnd.title)}</h3>
        <div class="text-brand" style="font-size:1.3rem;font-weight:800;margin:6px 0;">
          ${formatCurrency(bnd.bundlePrice || 0, currency)}
          ${bnd.originalTotalPrice > bnd.bundlePrice ? `<small class="text-muted" style="text-decoration:line-through;margin-right:8px;">${formatCurrency(bnd.originalTotalPrice, currency)}</small>` : ""}
        </div>
        <p class="text-muted">${escapeHtml(bnd.description || "")}</p>
        <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
          ${titles.map((t) => `<span class="badge badge-neutral">${escapeHtml(t)}</span>`).join("")}
        </div>
      </div>
    </section>
  `;
  refreshIcons(container);
}

function openBundleModal(bnd, container, ctx) {
  const isEdit = Boolean(bnd);
  const selectedIds = new Set(bnd?.bookIds || []);
  let coverUrl = bnd?.coverUrl || "";
  let coverKey = bnd?.coverKey || "";

  openModal({
    title: isEdit ? `تعديل باكج: ${bnd.title}` : "إنشاء باكج عرض خاص",
    icon: "gift",
    size: "lg",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span"><label class="form-label">عنوان الباكج *</label><input type="text" id="bd-title" class="form-control" value="${escapeHtml(bnd?.title || "")}" /></div>
        <div class="form-group"><label class="form-label">سعر الباكج الخاص *</label><input type="number" step="0.01" id="bd-price" class="form-control" value="${safeNumber(bnd?.bundlePrice, 0)}" /></div>
        <div class="form-group"><label class="form-label">مجموع الأسعار الأصلية</label><input type="number" step="0.01" id="bd-orig" class="form-control" value="${safeNumber(bnd?.originalTotalPrice, 0)}" readonly /></div>
        <div class="form-group full-span"><label class="form-label">الوصف</label><textarea id="bd-desc" class="form-control">${escapeHtml(bnd?.description || "")}</textarea></div>
        <div class="form-group full-span"><label class="form-label">صورة العرض</label><input type="file" id="bd-file" accept="image/*" class="form-control" /><small id="bd-st" class="form-hint">${safeUrl(coverUrl) ? "مرفوعة." : ""}</small></div>
        <div class="form-group full-span">
          <label class="form-label">اختر الكتب المشمولة (كتابين على الأقل) *</label>
          <div class="check-grid" style="max-height:190px;overflow-y:auto;">
            ${state.books.map((b) => `
              <label class="check-pill">
                <input type="checkbox" class="bd-bk-cb" value="${escapeHtml(b.id)}" data-p="${safeNumber(b.paperPrice)}" ${selectedIds.has(b.id) ? "checked" : ""} />
                <span>${escapeHtml(b.title)} (${safeNumber(b.paperPrice)})</span>
              </label>
            `).join("")}
          </div>
        </div>
        <div class="form-group full-span"><label class="check-pill"><input type="checkbox" id="bd-active" ${bnd?.active !== false ? "checked" : ""} /><span>إظهار الباكج بالعروض</span></label></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-bd-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-bd-save">حفظ الباكج</button>
    `
  });

  document.querySelectorAll(".bd-bk-cb").forEach((el) => {
    el.addEventListener("change", () => {
      const sum = Array.from(document.querySelectorAll(".bd-bk-cb:checked")).reduce((s, c) => s + safeNumber(c.getAttribute("data-p")), 0);
      document.getElementById("bd-orig").value = sum;
    });
  });

  document.getElementById("bd-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = document.getElementById("bd-st");
    st.textContent = "جاري الرفع...";
    try {
      const res = await uploadToBridge(file, "public/bundles", { oldKey: coverKey !== (bnd?.coverKey || "") ? coverKey : "" });
      coverUrl = safeUrl(res.url);
      coverKey = res.key;
      st.textContent = "تم الرفع.";
    } catch (err) { st.textContent = err.message; }
  });

  document.getElementById("btn-bd-cancel").onclick = closeModal;
  document.getElementById("btn-bd-save").onclick = async () => {
    if (isEdit ? !can("coupons.edit") : !can("coupons.create")) {
      return showToast(isEdit ? "لا صلاحية تعديل الباكج." : "لا صلاحية إنشاء الباكج.", "warning");
    }
    const title = document.getElementById("bd-title").value.trim();
    const bookIds = Array.from(document.querySelectorAll(".bd-bk-cb:checked")).map((c) => c.value);
    if (!title || bookIds.length < 2) return showToast("أدخل العنوان واختر كتابين على الأقل.", "warning");
    const bundlePrice = safeNumber(document.getElementById("bd-price").value, NaN);
    const originalTotalPrice = safeNumber(document.getElementById("bd-orig").value, NaN);
    if (!Number.isFinite(bundlePrice) || bundlePrice <= 0) return showToast("سعر الباكج يجب أن يكون موجباً.", "warning");
    if (!Number.isFinite(originalTotalPrice) || originalTotalPrice < 0) return showToast("مجموع الأسعار الأصلية غير صالح.", "warning");
    if (originalTotalPrice > 0 && bundlePrice > originalTotalPrice) {
      return showToast("سعر الباكج لا يتجاوز مجموع الأسعار الأصلية للكتب المشمولة.", "warning");
    }

    const payload = {
      title,
      bookIds,
      bundlePrice,
      originalTotalPrice,
      description: document.getElementById("bd-desc").value.trim(),
      coverUrl: safeUrl(coverUrl),
      coverKey,
      active: document.getElementById("bd-active").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) { await updateDoc(doc(db, "bundles", bnd.id), payload); if (bnd.coverKey && bnd.coverKey !== coverKey) await deleteFromBridge(bnd.coverKey).catch(() => {}); }
    else {
      const ref = await addDoc(collection(db, "bundles"), { ...payload, createdAt: serverTimestamp() });
      state.selectedId = ref.id;
    }

    closeModal();
    showToast("تم حفظ الباكج.", "success");
    await loadData();
    renderCurrent(container, ctx);
  };
}
