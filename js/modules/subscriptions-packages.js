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
  tab: "subscriptions", // subscriptions | packages
  subscriptions: [],
  packages: [],
  search: ""
};

export async function render(container) {
  await loadData();
  renderView(container);
}

async function loadData() {
  const [subsSnap, pkgsSnap] = await Promise.all([
    getDocs(collection(db, "subscriptions")),
    getDocs(collection(db, "packages"))
  ]);
  state.subscriptions = subsSnap.docs
    .map((d) => ({ email: d.id, ...d.data() }))
    .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));

  state.packages = pkgsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => Number(a.durationDays || 0) - Number(b.durationDays || 0));
}

function renderView(container) {
  const currency = AppStore.publicSettings.currency || "ر.س";

  container.innerHTML = `
    <div class="toolbar-row">
      <div class="tabs-bar">
        <button class="tab-btn ${state.tab === "subscriptions" ? "active" : ""}" data-sub-tab="subscriptions">
          <i data-lucide="crown"></i>
          <span>اشتراكات المستخدمين (${state.subscriptions.length})</span>
        </button>
        <button class="tab-btn ${state.tab === "packages" ? "active" : ""}" data-sub-tab="packages">
          <i data-lucide="layers"></i>
          <span>باقات الاشتراك (${state.packages.length})</span>
        </button>
      </div>

      ${state.tab === "subscriptions" ? `
        <button id="btn-grant-sub" class="btn btn-primary">
          <i data-lucide="user-check"></i>
          <span>تفعيل اشتراك ببريد المستخدم</span>
        </button>
      ` : `
        <button id="btn-add-pkg" class="btn btn-primary">
          <i data-lucide="plus-circle"></i>
          <span>إنشاء باقة اشتراك جديدة</span>
        </button>
      `}
    </div>

    ${state.tab === "subscriptions" ? renderSubscriptionsTable() : renderPackagesSection(currency)}
  `;

  container.querySelectorAll("[data-sub-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.getAttribute("data-sub-tab");
      renderView(container);
    });
  });

  if (state.tab === "subscriptions") {
    bindSubscriptionsEvents(container);
  } else {
    bindPackagesEvents(container);
  }

  refreshIcons(container);
}

function renderSubscriptionsTable() {
  const q = state.search.trim().toLowerCase();
  const filtered = state.subscriptions.filter((s) =>
    !q || `${s.email} ${s.packageName || ""} ${s.note || ""}`.toLowerCase().includes(q)
  );

  return `
    <section class="glass-card section-card">
      <div class="toolbar-row">
        <input
          type="text"
          id="sub-search-input"
          class="form-control"
          style="max-width:420px;"
          placeholder="بحث ببريد المشترك أو اسم الباقة..."
          value="${escapeHtml(state.search)}"
        />
      </div>

      ${filtered.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="crown"></i>
          <p>لا توجد اشتراكات مفعّلة بعد. يمكنك تفعيل اشتراك لأي مستخدم بإدخال بريده الإلكتروني.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>بريد المشترك</th>
                <th>الباقة</th>
                <th>حد الأجهزة</th>
                <th>تاريخ الانتهاء</th>
                <th>الحالة</th>
                <th>المصدر</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((s) => {
                const expired = s.expiresAt && Date.parse(s.expiresAt) <= Date.now();
                const isActive = s.status === "active" && !expired;
                return `
                  <tr>
                    <td><strong class="ltr-text">${escapeHtml(s.email)}</strong></td>
                    <td>${escapeHtml(s.packageName || "اشتراك مخصص")}</td>
                    <td><span class="badge badge-neutral">${s.maxDevices || AppStore.runtimeSettings.defaultMaxDevices || 5} أجهزة</span></td>
                    <td>${s.expiresAt ? formatDateArabic(s.expiresAt) : `<span class="badge badge-gold">دائم</span>`}</td>
                    <td>
                      <span class="badge ${isActive ? "badge-success" : expired ? "badge-warning" : "badge-danger"}">
                        ${isActive ? "نشط" : expired ? "منتهي" : "موقوف"}
                      </span>
                    </td>
                    <td><span class="badge badge-info">${escapeHtml(s.source === "google_play" ? "Google Play" : "تفعيل إداري")}</span></td>
                    <td>
                      <div class="actions-inline">
                        <button class="btn btn-ghost btn-sm" data-edit-sub="${escapeHtml(s.email)}">
                          <i data-lucide="pencil"></i>
                          <span>تعديل / تمديد</span>
                        </button>
                        <button class="btn btn-danger btn-sm" data-revoke-sub="${escapeHtml(s.email)}">
                          <i data-lucide="ban"></i>
                          <span>إيقاف</span>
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

function bindSubscriptionsEvents(container) {
  container.querySelector("#btn-grant-sub").onclick = () => openSubscriptionModal(null, container);

  const searchInput = container.querySelector("#sub-search-input");
  searchInput.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderView(container);
    const next = container.querySelector("#sub-search-input");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll("[data-edit-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sub = state.subscriptions.find((s) => s.email === btn.getAttribute("data-edit-sub"));
      if (sub) openSubscriptionModal(sub, container);
    });
  });

  container.querySelectorAll("[data-revoke-sub]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const email = btn.getAttribute("data-revoke-sub");
      const ok = await confirmAction({
        title: "إيقاف اشتراك المستخدم",
        message: `سيتم إيقاف صلاحية قراءة الكتب المشتركة للحساب (${email}) فوراً. هل أنت متأكد؟`,
        danger: true
      });
      if (!ok) return;

      await updateDoc(doc(db, "subscriptions", email), {
        status: "revoked",
        updatedAt: serverTimestamp()
      });
      await logAudit("revoke_subscription", "subscription", email, `إيقاف اشتراك ${email}`);
      showToast("تم إيقاف الاشتراك بنجاح.", "success");
      await loadData();
      renderView(container);
    });
  });
}

function openSubscriptionModal(sub, container) {
  const isEdit = Boolean(sub);
  const defaultDevices = AppStore.runtimeSettings.defaultMaxDevices || 5;

  openModal({
    title: isEdit ? `تعديل اشتراك: ${sub.email}` : "تفعيل اشتراك جديد عبر البريد الإلكتروني",
    icon: "crown",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">البريد الإلكتروني للمستخدم *</label>
          <input type="email" id="sub-email" class="form-control ltr-text" value="${escapeHtml(sub?.email || "")}" ${isEdit ? "readonly" : ""} placeholder="reader@gmail.com" />
        </div>

        <div class="form-group">
          <label class="form-label">اختر الباقة</label>
          <select id="sub-package-select" class="form-control">
            <option value="">— مدة مخصصة يدوياً —</option>
            ${state.packages.map((p) => `
              <option value="${p.id}" data-days="${p.durationDays}" data-devices="${p.maxDevices || defaultDevices}" ${sub?.packageId === p.id ? "selected" : ""}>
                ${escapeHtml(p.name)} (${p.durationDays} يوم)
              </option>
            `).join("")}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">مدة التفعيل بالأيام (اتركه 0 لاشتراك دائم)</label>
          <input type="number" min="0" id="sub-days" class="form-control" value="30" />
        </div>

        <div class="form-group">
          <label class="form-label">الحد الأقصى للأجهزة لهذا المشترك</label>
          <input type="number" min="1" max="20" id="sub-max-devices" class="form-control" value="${sub?.maxDevices || defaultDevices}" />
          <small class="form-hint">الافتراضي في النظام هو ${defaultDevices} أجهزة (جهاز رئيسي + إضافية).</small>
        </div>

        <div class="form-group">
          <label class="form-label">حالة الاشتراك</label>
          <select id="sub-status" class="form-control">
            <option value="active" ${(sub?.status || "active") === "active" ? "selected" : ""}>نشط ومفعّل</option>
            <option value="revoked" ${sub?.status === "revoked" ? "selected" : ""}>موقوف</option>
          </select>
        </div>

        <div class="form-group full-span">
          <label class="form-label">ملاحظة إدارية (اختياري)</label>
          <input type="text" id="sub-note" class="form-control" value="${escapeHtml(sub?.note || "")}" placeholder="مثال: اشتراك هدية، أو تحويل بنكي مباشر" />
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-sub-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-sub-save">
        <i data-lucide="check-circle"></i>
        <span>اعتماد وتفعيل الاشتراك</span>
      </button>
    `
  });

  const pkgSelect = document.getElementById("sub-package-select");
  pkgSelect.addEventListener("change", () => {
    const opt = pkgSelect.selectedOptions[0];
    if (opt && opt.value) {
      document.getElementById("sub-days").value = opt.getAttribute("data-days") || 30;
      document.getElementById("sub-max-devices").value = opt.getAttribute("data-devices") || defaultDevices;
    }
  });

  document.getElementById("btn-sub-cancel").onclick = closeModal;
  document.getElementById("btn-sub-save").onclick = async () => {
    const email = document.getElementById("sub-email").value.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      showToast("يرجى إدخال بريد إلكتروني صحيح.", "warning");
      return;
    }

    const days = Number(document.getElementById("sub-days").value || 0);
    const chosenPkg = state.packages.find((p) => p.id === pkgSelect.value);
    const maxDevices = Math.max(1, Number(document.getElementById("sub-max-devices").value || defaultDevices));
    const status = document.getElementById("sub-status").value;

    const expiresAt = days > 0
      ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
      : null;

    const ok = await confirmAction({
      title: "تأكيد تفعيل الاشتراك",
      message: `سيتم ضبط اشتراك الحساب (${email}) لمدة ${days > 0 ? `${days} يوماً` : "دائمة"} بحد أقصى ${maxDevices} أجهزة.`
    });
    if (!ok) return;

    await setDoc(doc(db, "subscriptions", email), {
      email,
      status,
      packageId: chosenPkg?.id || "custom",
      packageName: chosenPkg?.name || (days > 0 ? `باقة ${days} يوم` : "اشتراك مفتوح"),
      maxDevices,
      expiresAt,
      source: sub?.source || "manual_admin",
      note: document.getElementById("sub-note").value.trim(),
      updatedAt: serverTimestamp(),
      ...(isEdit ? {} : { createdAt: serverTimestamp() })
    }, { merge: true });

    await logAudit("grant_subscription", "subscription", email, `تفعيل اشتراك ${email} (${days || "دائم"} يوم)`);
    closeModal();
    showToast("تم تفعيل الاشتراك بنجاح وسيتعرف عليه التطبيق فوراً.", "success");
    await loadData();
    renderView(container);
  };
}

function renderPackagesSection(currency) {
  return `
    <section class="glass-card section-card">
      <div class="alert-box" style="background:var(--info-soft);color:var(--info);border:1px solid rgba(29,78,216,0.2);">
        يمكنك إنشاء الباقات الآن وإدارتها بالكامل. وعند تفعيل حساب مطور Google Play مستقبلاً، يكفي لصق معرّف الباقة (Product ID) في خانة الربط لكل باقة دون تعديل الكود.
      </div>

      ${state.packages.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="layers"></i>
          <p>لا توجد باقات اشتراك منشأة بعد (مثل: شهرية، 3 أشهر، 6 أشهر، سنوية).</p>
        </div>
      ` : `
        <div class="cards-grid">
          ${state.packages.map((p) => `
            <div class="glass-card section-card" style="display:flex;flex-direction:column;gap:10px;">
              <div class="section-header" style="margin-bottom:0;">
                <strong>${escapeHtml(p.name)}</strong>
                <span class="badge ${p.active !== false ? "badge-success" : "badge-danger"}">
                  ${p.active !== false ? "مفعّلة" : "مخفية"}
                </span>
              </div>
              <div style="font-size:1.5rem;font-weight:800;color:var(--navy-900);">
                ${formatCurrency(p.price || 0, currency)}
                <small class="text-muted" style="font-size:0.85rem;"> / ${p.durationDays} يوم</small>
              </div>
              <div class="text-muted" style="font-size:0.85rem;">
                حد الأجهزة: <strong>${p.maxDevices || 5}</strong> أجهزة
              </div>
              <div style="font-size:0.8rem;">
                Google Play ID:
                <span class="badge ${p.googlePlayProductId ? "badge-gold" : "badge-neutral"} ltr-text">
                  ${escapeHtml(p.googlePlayProductId || "غير مربوط بعد")}
                </span>
              </div>
              <div class="actions-inline" style="margin-top:auto;padding-top:10px;">
                <button class="btn btn-ghost btn-sm" data-edit-pkg="${p.id}">
                  <i data-lucide="pencil"></i>
                  <span>تعديل</span>
                </button>
                <button class="btn btn-danger btn-sm" data-delete-pkg="${p.id}">
                  <i data-lucide="trash-2"></i>
                  <span>حذف</span>
                </button>
              </div>
            </div>
          `).join("")}
        </div>
      `}
    </section>
  `;
}

function bindPackagesEvents(container) {
  container.querySelector("#btn-add-pkg").onclick = () => openPackageModal(null, container);

  container.querySelectorAll("[data-edit-pkg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pkg = state.packages.find((p) => p.id === btn.getAttribute("data-edit-pkg"));
      if (pkg) openPackageModal(pkg, container);
    });
  });

  container.querySelectorAll("[data-delete-pkg]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pkg = state.packages.find((p) => p.id === btn.getAttribute("data-delete-pkg"));
      if (!pkg) return;
      const ok = await confirmAction({
        title: "حذف باقة الاشتراك",
        message: `هل تريد حذف الباقة «${pkg.name}»؟ لن تتأثر الاشتراكات النشطة حالياً.`,
        danger: true
      });
      if (!ok) return;

      await deleteDoc(doc(db, "packages", pkg.id));
      await logAudit("delete_package", "package", pkg.id, `حذف باقة ${pkg.name}`);
      showToast("تم حذف الباقة.", "success");
      await loadData();
      renderView(container);
    });
  });
}

function openPackageModal(pkg, container) {
  const isEdit = Boolean(pkg);
  const defaultDevices = AppStore.runtimeSettings.defaultMaxDevices || 5;

  openModal({
    title: isEdit ? `تعديل الباقة: ${pkg.name}` : "إنشاء باقة اشتراك جديدة",
    icon: "layers",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">اسم الباقة *</label>
          <input type="text" id="pkg-name" class="form-control" value="${escapeHtml(pkg?.name || "")}" placeholder="مثال: الباقة الشهرية / الباقة السنوية" />
        </div>
        <div class="form-group">
          <label class="form-label">المدة بالأيام *</label>
          <input type="number" min="1" id="pkg-days" class="form-control" value="${pkg?.durationDays ?? 30}" />
        </div>
        <div class="form-group">
          <label class="form-label">السعر</label>
          <input type="number" step="0.01" min="0" id="pkg-price" class="form-control" value="${pkg?.price ?? 0}" />
        </div>
        <div class="form-group">
          <label class="form-label">الحد الأقصى للأجهزة</label>
          <input type="number" min="1" max="20" id="pkg-devices" class="form-control" value="${pkg?.maxDevices ?? defaultDevices}" />
        </div>
        <div class="form-group">
          <label class="form-label">معرّف جوجل بلاي (Google Play Product ID)</label>
          <input type="text" id="pkg-gp-id" class="form-control ltr-text" value="${escapeHtml(pkg?.googlePlayProductId || "")}" placeholder="اختياري — مثال: safaqat_monthly_sub" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">مزايا الباقة (كل ميزة في سطر مستقل)</label>
          <textarea id="pkg-features" class="form-control" placeholder="قراءة غير محدودة لجميع الكتب الإلكترونية&#10;ملفات شخصية عائلية وملف للأطفال&#10;مزامنة سحابية للقراءة والملاحظات">${escapeHtml((pkg?.features || []).join("\n"))}</textarea>
        </div>
        <div class="form-group full-span">
          <label class="check-pill">
            <input type="checkbox" id="pkg-active" ${pkg?.active !== false ? "checked" : ""} />
            <span>إظهار الباقة للمستخدمين</span>
          </label>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-pkg-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-pkg-save">
        <i data-lucide="save"></i>
        <span>حفظ الباقة</span>
      </button>
    `
  });

  document.getElementById("btn-pkg-cancel").onclick = closeModal;
  document.getElementById("btn-pkg-save").onclick = async () => {
    const name = document.getElementById("pkg-name").value.trim();
    const durationDays = Number(document.getElementById("pkg-days").value || 0);
    if (!name || durationDays < 1) {
      showToast("يرجى إدخال اسم الباقة ومدتها بالأيام.", "warning");
      return;
    }

    const features = document.getElementById("pkg-features").value
      .split("\n")
      .map((f) => f.trim())
      .filter(Boolean);

    const payload = {
      name,
      durationDays,
      price: Number(document.getElementById("pkg-price").value || 0),
      maxDevices: Math.max(1, Number(document.getElementById("pkg-devices").value || defaultDevices)),
      googlePlayProductId: document.getElementById("pkg-gp-id").value.trim(),
      features,
      active: document.getElementById("pkg-active").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) {
      await updateDoc(doc(db, "packages", pkg.id), payload);
      await logAudit("update_package", "package", pkg.id, `تعديل باقة ${name}`);
    } else {
      const ref = await addDoc(collection(db, "packages"), { ...payload, createdAt: serverTimestamp() });
      await logAudit("create_package", "package", ref.id, `إنشاء باقة ${name}`);
    }

    closeModal();
    showToast("تم حفظ الباقة بنجاح.", "success");
    await loadData();
    renderView(container);
  };
}
