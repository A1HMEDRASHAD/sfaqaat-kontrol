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
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { logAudit } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  formatDateArabic,
  formatCurrency
} from "../core/ui.js";

let state = {
  tab: "coupons", // coupons | bundles
  coupons: [],
  bundles: [],
  books: []
};

export async function render(container) {
  await loadData();
  renderView(container);
}

async function loadData() {
  const [cSnap, bSnap, booksSnap] = await Promise.all([
    getDocs(collection(db, "coupons")),
    getDocs(collection(db, "bundles")),
    getDocs(collection(db, "books"))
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
}

function renderView(container) {
  const currency = AppStore.publicSettings.currency || "ر.س";

  container.innerHTML = `
    <div class="toolbar-row">
      <div class="tabs-bar">
        <button class="tab-btn ${state.tab === "coupons" ? "active" : ""}" data-cb-tab="coupons">
          <i data-lucide="ticket-percent"></i>
          <span>كوبونات الخصم (${state.coupons.length})</span>
        </button>
        <button class="tab-btn ${state.tab === "bundles" ? "active" : ""}" data-cb-tab="bundles">
          <i data-lucide="package-plus"></i>
          <span>باكجات العروض المجمّعة (${state.bundles.length})</span>
        </button>
      </div>

      ${state.tab === "coupons" ? `
        <button id="btn-add-coupon" class="btn btn-primary">
          <i data-lucide="plus-circle"></i>
          <span>إنشاء كوبون خصم جديد</span>
        </button>
      ` : `
        <button id="btn-add-bundle" class="btn btn-primary">
          <i data-lucide="gift"></i>
          <span>إنشاء باكج عرض خاص</span>
        </button>
      `}
    </div>

    ${state.tab === "coupons" ? renderCouponsSection(currency) : renderBundlesSection(currency)}
  `;

  container.querySelectorAll("[data-cb-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.getAttribute("data-cb-tab");
      renderView(container);
    });
  });

  if (state.tab === "coupons") {
    bindCouponsEvents(container);
  } else {
    bindBundlesEvents(container);
  }

  refreshIcons(container);
}

/* ============================================================================
 * قسم كوبونات الخصم (عام أو مخصص لكتاب/كتب محددة)
 * ========================================================================== */

function renderCouponsSection(currency) {
  return `
    <section class="glass-card section-card">
      <div class="alert-box" style="background:var(--gold-soft);color:var(--gold-600);border:1px solid rgba(184,134,11,0.22);">
        قاعدة المتجر الذكية: إذا أدخل العميل كوبوناً مخصصاً لكتاب معين داخل سلة تضم عدة كتب، يُطبّق الخصم على ذلك الكتاب فقط. ويسمح النظام للعميل باعتماد كوبون واحد فقط في الطلب (إما كوبون عام أو كوبون كتاب محدد).
      </div>

      ${state.coupons.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="ticket-percent"></i>
          <p>لا توجد كوبونات خصم منشأة حالياً.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>رمز الكوبون</th>
                <th>قيمة الخصم</th>
                <th>نطاق التطبيق</th>
                <th>الاستخدام / الحد</th>
                <th>الانتهاء</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${state.coupons.map((c) => {
                const expired = c.expiresAt && Date.parse(c.expiresAt) <= Date.now();
                const exhausted = c.maxUses > 0 && Number(c.usedCount || 0) >= c.maxUses;
                const isActive = c.active !== false && !expired && !exhausted;
                const scopeLabel = c.scope === "specific_books"
                  ? `كتب محددة (${(c.targetBookIds || []).length})`
                  : "الطلب بالكامل (عام)";
                const valueLabel = c.type === "percent"
                  ? `${c.value}%`
                  : formatCurrency(c.value || 0, currency);

                return `
                  <tr>
                    <td><strong class="ltr-text" style="letter-spacing:1px;">${escapeHtml(c.code)}</strong></td>
                    <td><span class="badge badge-gold">${escapeHtml(valueLabel)}</span></td>
                    <td>
                      <span class="badge ${c.scope === "specific_books" ? "badge-info" : "badge-neutral"}">
                        ${scopeLabel}
                      </span>
                    </td>
                    <td>${c.usedCount || 0} / ${c.maxUses > 0 ? c.maxUses : "غير محدود"}</td>
                    <td>${c.expiresAt ? formatDateArabic(c.expiresAt) : "مفتوح"}</td>
                    <td>
                      <span class="badge ${isActive ? "badge-success" : "badge-danger"}">
                        ${isActive ? "فعّال" : expired ? "منتهي" : exhausted ? "مكتمل" : "موقوف"}
                      </span>
                    </td>
                    <td>
                      <div class="actions-inline">
                        <button class="btn btn-ghost btn-sm" data-edit-coupon="${escapeHtml(c.code)}">
                          <i data-lucide="pencil"></i>
                          <span>تعديل</span>
                        </button>
                        <button class="btn btn-danger btn-sm" data-delete-coupon="${escapeHtml(c.code)}">
                          <i data-lucide="trash-2"></i>
                          <span>حذف</span>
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
}

function bindCouponsEvents(container) {
  container.querySelector("#btn-add-coupon").onclick = () => openCouponModal(null, container);

  container.querySelectorAll("[data-edit-coupon]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = state.coupons.find((x) => x.code === btn.getAttribute("data-edit-coupon"));
      if (c) openCouponModal(c, container);
    });
  });

  container.querySelectorAll("[data-delete-coupon]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const code = btn.getAttribute("data-delete-coupon");
      const ok = await confirmAction({
        title: "حذف كوبون الخصم",
        message: `هل أنت متأكد من حذف الكوبون (${code}) نهائياً؟`,
        danger: true
      });
      if (!ok) return;

      await deleteDoc(doc(db, "coupons", code));
      await logAudit("delete_coupon", "coupon", code, `حذف كوبون ${code}`);
      showToast("تم حذف الكوبون.", "success");
      await loadData();
      renderView(container);
    });
  });
}

function openCouponModal(coupon, container) {
  const isEdit = Boolean(coupon);
  const selectedIds = new Set(coupon?.targetBookIds || []);
  const expiresInputVal = coupon?.expiresAt ? coupon.expiresAt.slice(0, 10) : "";

  openModal({
    title: isEdit ? `تعديل كوبون: ${coupon.code}` : "إنشاء كوبون خصم جديد",
    icon: "ticket-percent",
    size: "lg",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">رمز الكوبون * (أحرف إنجليزية وأرقام)</label>
          <input type="text" id="cp-code" class="form-control ltr-text" value="${escapeHtml(coupon?.code || "")}" ${isEdit ? "readonly" : ""} placeholder="مثال: SAFAQAT20" />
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
          <input type="number" step="0.01" min="0.01" id="cp-value" class="form-control" value="${coupon?.value ?? 10}" />
        </div>

        <div class="form-group">
          <label class="form-label">نطاق التطبيق *</label>
          <select id="cp-scope" class="form-control">
            <option value="all" ${(coupon?.scope || "all") === "all" ? "selected" : ""}>خصم عام على إجمالي الطلب</option>
            <option value="specific_books" ${coupon?.scope === "specific_books" ? "selected" : ""}>خصم مخصص لكتاب أو كتب محددة فقط</option>
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">الحد الأدنى للطلب (0 = بدون حد)</label>
          <input type="number" min="0" step="0.01" id="cp-min-order" class="form-control" value="${coupon?.minOrder ?? 0}" />
        </div>

        <div class="form-group">
          <label class="form-label">الحد الأقصى لعدد الاستخدامات (0 = مفتوح)</label>
          <input type="number" min="0" id="cp-max-uses" class="form-control" value="${coupon?.maxUses ?? 0}" />
        </div>

        <div class="form-group">
          <label class="form-label">تاريخ الانتهاء (اختياري)</label>
          <input type="date" id="cp-expires" class="form-control ltr-text" value="${escapeHtml(expiresInputVal)}" />
        </div>

        <div class="form-group" style="justify-content:flex-end;">
          <label class="check-pill">
            <input type="checkbox" id="cp-active" ${coupon?.active !== false ? "checked" : ""} />
            <span>تفعيل الكوبون فوراً</span>
          </label>
        </div>

        <div id="cp-books-picker" class="form-group full-span ${coupon?.scope === "specific_books" ? "" : "hidden"}">
          <label class="form-label">اختر الكتاب أو الكتب التي ينطبق عليها هذا الكوبون فقط:</label>
          <input type="text" id="cp-book-filter" class="form-control" placeholder="تصفية سريعة لقائمة الكتب..." style="margin-bottom:8px;" />
          <div id="cp-books-list" class="check-grid" style="max-height:200px;overflow-y:auto;padding:4px;">
            ${state.books.map((b) => `
              <label class="check-pill" data-cp-book-name="${escapeHtml((b.title || "").toLowerCase())}">
                <input type="checkbox" class="cp-book-checkbox" value="${b.id}" ${selectedIds.has(b.id) ? "checked" : ""} />
                <span>${escapeHtml(b.title)}</span>
              </label>
            `).join("")}
          </div>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-cp-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-cp-save">
        <i data-lucide="save"></i>
        <span>حفظ الكوبون</span>
      </button>
    `
  });

  const scopeEl = document.getElementById("cp-scope");
  const pickerEl = document.getElementById("cp-books-picker");
  scopeEl.addEventListener("change", () => {
    pickerEl.classList.toggle("hidden", scopeEl.value !== "specific_books");
  });

  const bookFilterEl = document.getElementById("cp-book-filter");
  bookFilterEl.addEventListener("input", () => {
    const q = bookFilterEl.value.trim().toLowerCase();
    document.querySelectorAll("#cp-books-list [data-cp-book-name]").forEach((lbl) => {
      lbl.classList.toggle("hidden", q && !lbl.getAttribute("data-cp-book-name").includes(q));
    });
  });

  document.getElementById("btn-cp-cancel").onclick = closeModal;
  document.getElementById("btn-cp-save").onclick = async () => {
    const rawCode = document.getElementById("cp-code").value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const value = Number(document.getElementById("cp-value").value || 0);
    const scope = scopeEl.value;

    if (!rawCode || rawCode.length < 3) {
      showToast("يرجى إدخال رمز كوبون صحيح (3 أحرف أو أرقام على الأقل).", "warning");
      return;
    }
    if (value <= 0) {
      showToast("يرجى إدخال قيمة خصم أكبر من الصفر.", "warning");
      return;
    }

    const targetBookIds = scope === "specific_books"
      ? Array.from(document.querySelectorAll(".cp-book-checkbox:checked")).map((c) => c.value)
      : [];

    if (scope === "specific_books" && targetBookIds.length === 0) {
      showToast("يرجى اختيار كتاب واحد على الأقل للكوبون المخصص.", "warning");
      return;
    }

    const expDate = document.getElementById("cp-expires").value;
    const expiresAt = expDate ? new Date(`${expDate}T23:59:59`).toISOString() : null;

    await setDoc(doc(db, "coupons", rawCode), {
      code: rawCode,
      type: document.getElementById("cp-type").value,
      value,
      scope,
      targetBookIds,
      minOrder: Number(document.getElementById("cp-min-order").value || 0),
      maxUses: Number(document.getElementById("cp-max-uses").value || 0),
      usedCount: coupon?.usedCount || 0,
      expiresAt,
      active: document.getElementById("cp-active").checked,
      updatedAt: serverTimestamp(),
      ...(isEdit ? {} : { createdAt: serverTimestamp() })
    }, { merge: true });

    await logAudit("save_coupon", "coupon", rawCode, `حفظ كوبون ${rawCode} (${scope})`);
    closeModal();
    showToast("تم حفظ الكوبون بنجاح.", "success");
    await loadData();
    renderView(container);
  };
}

/* ============================================================================
 * صانع الباكجات والعروض المجمّعة (Bundle Builder)
 * ========================================================================== */

function renderBundlesSection(currency) {
  return `
    <section class="glass-card section-card">
      ${state.bundles.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="gift"></i>
          <p>لا توجد باكجات مجمّعة بعد. يمكنك تجميع عدة روايات في عرض واحد بسعر مخفّض.</p>
        </div>
      ` : `
        <div class="cards-grid">
          ${state.bundles.map((bnd) => {
            const includedTitles = (bnd.bookIds || [])
              .map((id) => state.books.find((b) => b.id === id)?.title)
              .filter(Boolean);
            return `
              <div class="glass-card section-card" style="display:flex;flex-direction:column;gap:10px;">
                <div class="item-cell">
                  ${bnd.coverUrl
                    ? `<img class="item-thumb" src="${escapeHtml(bnd.coverUrl)}" alt="" />`
                    : `<div class="item-thumb"><i data-lucide="gift"></i></div>`
                  }
                  <div style="flex:1;">
                    <strong>${escapeHtml(bnd.title)}</strong>
                    <div>
                      <span class="badge ${bnd.active !== false ? "badge-success" : "badge-danger"}">
                        ${bnd.active !== false ? "ظاهر بالعروض" : "مخفي"}
                      </span>
                    </div>
                  </div>
                </div>

                <div style="font-size:1.3rem;font-weight:800;color:var(--navy-900);">
                  ${formatCurrency(bnd.bundlePrice || 0, currency)}
                  ${bnd.originalTotalPrice > bnd.bundlePrice
                    ? `<small class="text-muted" style="text-decoration:line-through;font-size:0.85rem;margin-right:8px;">${formatCurrency(bnd.originalTotalPrice, currency)}</small>`
                    : ""
                  }
                </div>

                <div class="text-muted" style="font-size:0.83rem;">
                  يتضمن (${includedTitles.length}): ${escapeHtml(includedTitles.join(" + ") || "—")}
                </div>

                <div class="actions-inline" style="margin-top:auto;padding-top:8px;">
                  <button class="btn btn-ghost btn-sm" data-edit-bundle="${bnd.id}">
                    <i data-lucide="pencil"></i>
                    <span>تعديل</span>
                  </button>
                  <button class="btn btn-danger btn-sm" data-delete-bundle="${bnd.id}">
                    <i data-lucide="trash-2"></i>
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `}
    </section>
  `;
}

function bindBundlesEvents(container) {
  container.querySelector("#btn-add-bundle").onclick = () => openBundleModal(null, container);

  container.querySelectorAll("[data-edit-bundle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const bnd = state.bundles.find((x) => x.id === btn.getAttribute("data-edit-bundle"));
      if (bnd) openBundleModal(bnd, container);
    });
  });

  container.querySelectorAll("[data-delete-bundle]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const bnd = state.bundles.find((x) => x.id === btn.getAttribute("data-delete-bundle"));
      if (!bnd) return;
      const ok = await confirmAction({
        title: "حذف الباكج",
        message: `هل تريد حذف عرض الباكج «${bnd.title}» نهائياً؟`,
        danger: true
      });
      if (!ok) return;

      if (bnd.coverKey) await deleteFromBridge(bnd.coverKey).catch(() => {});
      await deleteDoc(doc(db, "bundles", bnd.id));
      await logAudit("delete_bundle", "bundle", bnd.id, `حذف باكج ${bnd.title}`);
      showToast("تم حذف الباكج.", "success");
      await loadData();
      renderView(container);
    });
  });
}

function openBundleModal(bundle, container) {
  const isEdit = Boolean(bundle);
  const selectedIds = new Set(bundle?.bookIds || []);
  let coverUrl = bundle?.coverUrl || "";
  let coverKey = bundle?.coverKey || "";

  openModal({
    title: isEdit ? `تعديل الباكج: ${bundle.title}` : "إنشاء باكج عرض خاص (كوكتيل كتب)",
    icon: "gift",
    size: "lg",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">عنوان الباكج *</label>
          <input type="text" id="bnd-title" class="form-control" value="${escapeHtml(bundle?.title || "")}" placeholder="مثال: ثلاثية الخيال والغموض" />
        </div>

        <div class="form-group">
          <label class="form-label">سعر الباكج الخاص *</label>
          <input type="number" step="0.01" min="0" id="bnd-price" class="form-control" value="${bundle?.bundlePrice ?? 0}" />
        </div>

        <div class="form-group">
          <label class="form-label">مجموع أسعار الكتب المختارة (تلقائي)</label>
          <input type="number" step="0.01" id="bnd-orig-price" class="form-control" value="${bundle?.originalTotalPrice ?? 0}" readonly />
        </div>

        <div class="form-group full-span">
          <label class="form-label">وصف العرض</label>
          <textarea id="bnd-desc" class="form-control" placeholder="اكتب تفاصيل هذا الباكج وما يميزه...">${escapeHtml(bundle?.description || "")}</textarea>
        </div>

        <div class="form-group full-span">
          <label class="form-label">صورة غلاف العرض (اختياري)</label>
          <input type="file" id="bnd-cover-file" accept="image/*" class="form-control" />
          <small id="bnd-cover-status" class="form-hint">${coverUrl ? "صورة العرض الحالية مرفوعة." : ""}</small>
        </div>

        <div class="form-group full-span">
          <label class="form-label">اختر الكتب المشمولة في الباكج *</label>
          <div class="check-grid" style="max-height:210px;overflow-y:auto;padding:4px;">
            ${state.books.map((b) => `
              <label class="check-pill">
                <input type="checkbox" class="bnd-book-check" value="${b.id}" data-price="${b.paperPrice || 0}" ${selectedIds.has(b.id) ? "checked" : ""} />
                <span>${escapeHtml(b.title)} (${b.paperPrice || 0})</span>
              </label>
            `).join("")}
          </div>
        </div>

        <div class="form-group full-span">
          <label class="check-pill">
            <input type="checkbox" id="bnd-active" ${bundle?.active !== false ? "checked" : ""} />
            <span>إظهار الباكج في قسم العروض بالموقع العام</span>
          </label>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-bnd-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-bnd-save">
        <i data-lucide="save"></i>
        <span>حفظ الباكج</span>
      </button>
    `
  });

  const recalcOriginal = () => {
    const sum = Array.from(document.querySelectorAll(".bnd-book-check:checked"))
      .reduce((acc, el) => acc + Number(el.getAttribute("data-price") || 0), 0);
    document.getElementById("bnd-orig-price").value = sum;
  };

  document.querySelectorAll(".bnd-book-check").forEach((c) => c.addEventListener("change", recalcOriginal));

  document.getElementById("bnd-cover-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const status = document.getElementById("bnd-cover-status");
    status.textContent = "جاري رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/bundles");
      coverUrl = res.url;
      coverKey = res.key;
      status.textContent = "تم رفع صورة الباكج بنجاح.";
    } catch (err) {
      status.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("btn-bnd-cancel").onclick = closeModal;
  document.getElementById("btn-bnd-save").onclick = async () => {
    const title = document.getElementById("bnd-title").value.trim();
    const bookIds = Array.from(document.querySelectorAll(".bnd-book-check:checked")).map((c) => c.value);
    if (!title || bookIds.length < 2) {
      showToast("يرجى إدخال عنوان الباكج واختيار كتابين على الأقل.", "warning");
      return;
    }

    const payload = {
      title,
      bookIds,
      bundlePrice: Number(document.getElementById("bnd-price").value || 0),
      originalTotalPrice: Number(document.getElementById("bnd-orig-price").value || 0),
      description: document.getElementById("bnd-desc").value.trim(),
      coverUrl,
      coverKey,
      active: document.getElementById("bnd-active").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) {
      await updateDoc(doc(db, "bundles", bundle.id), payload);
      await logAudit("update_bundle", "bundle", bundle.id, `تعديل باكج ${title}`);
    } else {
      const ref = await addDoc(collection(db, "bundles"), { ...payload, createdAt: serverTimestamp() });
      await logAudit("create_bundle", "bundle", ref.id, `إنشاء باكج ${title}`);
    }

    closeModal();
    showToast("تم حفظ الباكج بنجاح.", "success");
    await loadData();
    renderView(container);
  };
}
