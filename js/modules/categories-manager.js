import {
  db,
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  writeBatch,
  serverTimestamp
} from "../core/firebase-client.js";
import {
  BOOK_TAXONOMY,
  BOOK_CLASSIFICATION,
  CATEGORY_RENAMES,
  NOISE_TAG_RE,
  classifyBookByContent
} from "../core/book-classification.js";
import { can, logAudit } from "../core/permissions.js";
import { AppStore, loadCategoriesAndTags } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeNumber,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  bindFormDraft,
  clearFormDraft
} from "../core/ui.js";

let selectedCatId = null;
let searchText = "";

export async function render(container, ctx) {
  if (!can("categories.view") && !can("books.view") && !can("categories")) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>عرض الأقسام والفروع يحتاج صلاحية categories.view.</p></div>`;
    refreshIcons(container);
    return;
  }
  await loadCategoriesAndTags();
  if (ctx.focusId) selectedCatId = ctx.focusId;

  if (selectedCatId) {
    const target = AppStore.categories.find((c) => c.id === selectedCatId);
    if (target) {
      renderCategoryDetailPage(container, target, ctx);
      return;
    }
    selectedCatId = null;
  }

  renderCategoriesList(container, ctx);
}

function renderCategoriesList(container, ctx) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.(`
    ${(can("categories.edit") && can("books.edit")) ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-auto-classify">
      <i data-lucide="wand-sparkles"></i>
      <span>تصنيف كل الكتب</span>
    </button>` : ""}
    ${can("categories.create") ? `<button type="button" class="btn btn-primary btn-sm" id="btn-create-cat-top">
      <i data-lucide="folder-plus"></i>
      <span>قسم جديد</span>
    </button>` : ""}
  `);

  const q = searchText.trim().toLowerCase();
  const list = AppStore.categories.filter((c) => {
    if (!q) return true;
    const branchesTxt = (c.branches || []).map((b) => b.name).join(" ");
    return `${c.name || ""} ${branchesTxt}`.toLowerCase().includes(q);
  });

  container.innerHTML = `
    <div class="glass-card section-card" style="padding:12px 14px;">
      <input
        type="search"
        id="cat-search-input"
        class="form-control"
        placeholder="بحث ذكي في الأقسام والفروع..."
        value="${escapeHtml(searchText)}"
      />
    </div>

    ${list.length === 0 ? `
      <div class="glass-card empty-state">
        <i data-lucide="folder-tree"></i>
        <p>${AppStore.categories.length === 0 ? "لم تقم بإنشاء أي أقسام بعد — اضغط «قسم جديد» لبناء تصنيفاتك وفروعك بحرية." : "لا توجد أقسام مطابقة للبحث."}</p>
      </div>
    ` : `
      <div class="entity-cards-list">
        ${list.map((c) => `
          <article class="glass-card slim-card" data-open-cat="${escapeHtml(c.id)}">
            <div class="slim-thumb square">
              <i data-lucide="folder"></i>
            </div>
            <div class="slim-body">
              <div class="slim-title">${escapeHtml(c.name)}</div>
              <div class="slim-sub">
                ${(c.branches || []).length > 0
                  ? `الفروع: ${escapeHtml((c.branches || []).map((b) => b.name).join(" • "))}`
                  : "بدون فروع فرعية حتى الآن"
                }
              </div>
              <div class="slim-meta">
                <span class="badge ${c.visible !== false ? "badge-success" : "badge-danger"}">
                  ${c.visible !== false ? "ظاهر بالموقع" : "مخفي"}
                </span>
                <span class="badge badge-neutral">${(c.branches || []).length} فرع</span>
              </div>
            </div>
            <i data-lucide="chevron-left" class="slim-chevron"></i>
          </article>
        `).join("")}
      </div>
    `}
  `;

  document.getElementById("btn-create-cat-top")?.addEventListener("click", () => openCategoryModal(null, container, ctx));
  document.getElementById("btn-auto-classify")?.addEventListener("click", () => applyBookClassification(container, ctx));

  const searchEl = container.querySelector("#cat-search-input");
  searchEl?.addEventListener("input", (e) => {
    searchText = e.target.value;
    renderCategoriesList(container, ctx);
    const next = container.querySelector("#cat-search-input");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll("[data-open-cat]").forEach((card) => {
    card.addEventListener("click", () => {
      selectedCatId = card.getAttribute("data-open-cat");
      const found = AppStore.categories.find((x) => x.id === selectedCatId);
      if (found) renderCategoryDetailPage(container, found, ctx);
    });
  });

  refreshIcons(container);
}

function renderCategoryDetailPage(container, cat, ctx) {
  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    {
      id: "back",
      label: "رجوع",
      icon: "arrow-right",
      onClick: () => {
        selectedCatId = null;
        renderCategoriesList(container, ctx);
      }
    },
    {
      id: "add-branch",
      label: "إضافة فرع",
      icon: "git-branch-plus",
      variant: "primary",
      onClick: () => openBranchModal(cat, null, container, ctx)
    },
    {
      id: "edit-cat",
      label: "تعديل القسم",
      icon: "pencil",
      onClick: () => openCategoryModal(cat, container, ctx)
    },
    {
      id: "del-cat",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: () => handleDeleteCategory(cat, container, ctx)
    }
  ]);

  const branches = Array.isArray(cat.branches) ? cat.branches : [];

  container.innerHTML = `
    <section class="glass-card detail-hero-card">
      <div class="slim-thumb square" style="width:68px;height:68px;">
        <i data-lucide="folder-open" style="width:28px;height:28px;"></i>
      </div>
      <div style="flex:1;min-width:220px;">
        <h3 style="font-size:1.35rem;">${escapeHtml(cat.name)}</h3>
        <p class="text-muted" style="font-size:0.88rem;margin:4px 0 10px;">
          ${escapeHtml(cat.description || "قسم رئيسي قابل للتخصيص والفروع")}
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="badge ${cat.visible !== false ? "badge-success" : "badge-danger"}">
            ${cat.visible !== false ? "ظاهر في المتجر" : "مخفي حالياً"}
          </span>
          <span class="badge badge-neutral">الترتيب: ${safeNumber(cat.order, 1)}</span>
          <span class="badge badge-brand">${branches.length} فرع داخلي</span>
        </div>
      </div>
    </section>

    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="git-branch"></i><span>الفروع التابعة لقسم «${escapeHtml(cat.name)}»</span></h3>
        <button type="button" class="btn btn-primary btn-sm" id="btn-add-branch-inline">
          <i data-lucide="plus"></i>
          <span>فرع جديد</span>
        </button>
      </div>

      ${branches.length === 0 ? `
        <div class="empty-state" style="padding:26px;">
          <i data-lucide="git-branch"></i>
          <p>لا توجد فروع داخل هذا القسم بعد. يمكنك إضافة فروع لتصنيف كتبك بدقة أعلى.</p>
        </div>
      ` : `
        <div class="entity-cards-list">
          ${branches.map((br) => `
            <div class="glass-card slim-card" style="cursor:default;">
              <div class="slim-thumb square" style="width:42px;height:42px;"><i data-lucide="tag"></i></div>
              <div class="slim-body">
                <div class="slim-title">${escapeHtml(br.name)}</div>
                <div class="slim-meta">
                  <span class="badge ${br.visible !== false ? "badge-success" : "badge-danger"}">
                    ${br.visible !== false ? "ظاهر" : "مخفي"}
                  </span>
                </div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="icon-only-btn" data-edit-br="${escapeHtml(br.id)}" title="تعديل">
                  <i data-lucide="pencil"></i>
                </button>
                <button type="button" class="icon-only-btn" style="color:var(--danger);" data-del-br="${escapeHtml(br.id)}" title="حذف">
                  <i data-lucide="trash-2"></i>
                </button>
              </div>
            </div>
          `).join("")}
        </div>
      `}
    </section>
  `;

  container.querySelector("#btn-add-branch-inline")?.addEventListener("click", () => {
    openBranchModal(cat, null, container, ctx);
  });

  container.querySelectorAll("[data-edit-br]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const br = branches.find((b) => b.id === btn.getAttribute("data-edit-br"));
      if (br) openBranchModal(cat, br, container, ctx);
    });
  });

  container.querySelectorAll("[data-del-br]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const brId = btn.getAttribute("data-del-br");
      const br = branches.find((b) => b.id === brId);
      if (!br) return;
      const ok = await confirmAction({
        title: "حذف الفرع",
        message: `هل تريد حذف الفرع «${br.name}» من قسم «${cat.name}»؟`,
        danger: true
      });
      if (!ok) return;

      const updated = branches.filter((b) => b.id !== brId);
      await updateDoc(doc(db, "categories", cat.id), {
        branches: updated,
        updatedAt: serverTimestamp()
      });
      await logAudit("delete_branch", "category", cat.id, `حذف فرع ${br.name}`);
      showToast("تم حذف الفرع.", "success");
      await loadCategoriesAndTags();
      const fresh = AppStore.categories.find((c) => c.id === cat.id);
      if (fresh) renderCategoryDetailPage(container, fresh, ctx);
    });
  });

  refreshIcons(container);
}

function openCategoryModal(cat, container, ctx) {
  const isEdit = Boolean(cat);
  const draftKey = isEdit ? `cat_edit_${cat.id}` : "cat_new";

  openModal({
    title: isEdit ? `تعديل قسم: ${cat.name}` : "إنشاء قسم رئيسي جديد",
    icon: "folder-plus",
    size: "sm",
    bodyHtml: `
      <div class="form-grid" id="cat-form-root">
        <div class="form-group full-span">
          <label class="form-label">اسم القسم *</label>
          <input type="text" id="cat-name" class="form-control" value="${escapeHtml(cat?.name || "")}" placeholder="مثال: روايات، تاريخ، أطفال..." />
        </div>
        <div class="form-group full-span">
          <label class="form-label">وصف مختصر (اختياري)</label>
          <textarea id="cat-desc" class="form-control">${escapeHtml(cat?.description || "")}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">ترتيب الظهور</label>
          <input type="number" min="1" id="cat-order" class="form-control" value="${safeNumber(cat?.order, AppStore.categories.length + 1)}" />
        </div>
        <div class="form-group" style="justify-content:flex-end;">
          <label class="check-pill">
            <input type="checkbox" id="cat-visible" ${cat?.visible !== false ? "checked" : ""} />
            <span>إظهار القسم بالموقع</span>
          </label>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-cat-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-cat-save">حفظ القسم</button>
    `
  });

  bindFormDraft(draftKey, document.getElementById("cat-form-root"));
  document.getElementById("btn-cat-cancel").onclick = closeModal;
  document.getElementById("btn-cat-save").onclick = async () => {
    if (isEdit ? !can("categories.edit") : !can("categories.create")) {
      return showToast(isEdit ? "لا صلاحية تعديل الأقسام." : "لا صلاحية إنشاء الأقسام.", "warning");
    }
    const name = document.getElementById("cat-name").value.trim();
    if (!name) return showToast("يرجى إدخال اسم القسم.", "warning");
    const order = safeNumber(document.getElementById("cat-order").value, NaN);
    if (!Number.isInteger(order) || order < 1) return showToast("ترتيب الظهور عدد صحيح موجب.", "warning");

    const payload = {
      name,
      description: document.getElementById("cat-desc").value.trim(),
      order,
      visible: document.getElementById("cat-visible").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) {
      await updateDoc(doc(db, "categories", cat.id), payload);
      await logAudit("update_category", "category", cat.id, `تعديل قسم ${name}`);
    } else {
      const ref = await addDoc(collection(db, "categories"), {
        ...payload,
        branches: [],
        createdAt: serverTimestamp()
      });
      selectedCatId = ref.id;
      await logAudit("create_category", "category", ref.id, `إنشاء قسم ${name}`);
    }

    clearFormDraft(draftKey);
    closeModal();
    showToast("تم حفظ القسم بنجاح.", "success");
    await loadCategoriesAndTags();
    const fresh = AppStore.categories.find((c) => c.id === (cat?.id || selectedCatId));
    if (fresh && selectedCatId) renderCategoryDetailPage(container, fresh, ctx);
    else renderCategoriesList(container, ctx);
  };
}

function openBranchModal(cat, branch, container, ctx) {
  const isEdit = Boolean(branch);
  openModal({
    title: isEdit ? `تعديل فرع: ${branch.name}` : `إضافة فرع داخل «${cat.name}»`,
    icon: "git-branch",
    size: "sm",
    bodyHtml: `
      <div class="form-group">
        <label class="form-label">اسم الفرع *</label>
        <input type="text" id="br-name" class="form-control" value="${escapeHtml(branch?.name || "")}" placeholder="مثال: فانتازيا، غموض، تاريخ حديث..." />
      </div>
      <label class="check-pill">
        <input type="checkbox" id="br-visible" ${branch?.visible !== false ? "checked" : ""} />
        <span>إظهار الفرع للمستخدمين</span>
      </label>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-br-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-br-save">حفظ الفرع</button>
    `
  });

  document.getElementById("btn-br-cancel").onclick = closeModal;
  document.getElementById("btn-br-save").onclick = async () => {
    if (!can("categories.edit") && !can("categories.create")) {
      return showToast("لا صلاحية إدارة الفروع.", "warning");
    }
    const name = document.getElementById("br-name").value.trim();
    if (!name) return showToast("يرجى إدخال اسم الفرع.", "warning");
    const visible = document.getElementById("br-visible").checked;

    const current = Array.isArray(cat.branches) ? [...cat.branches] : [];
    const next = isEdit
      ? current.map((b) => (b.id === branch.id ? { ...b, name, visible } : b))
      : [...current, { id: `br_${Date.now()}`, name, visible }];

    await updateDoc(doc(db, "categories", cat.id), {
      branches: next,
      updatedAt: serverTimestamp()
    });
    await logAudit("save_branch", "category", cat.id, `حفظ فرع ${name} في قسم ${cat.name}`);
    closeModal();
    showToast("تم حفظ الفرع بنجاح.", "success");
    await loadCategoriesAndTags();
    const fresh = AppStore.categories.find((c) => c.id === cat.id);
    if (fresh) renderCategoryDetailPage(container, fresh, ctx);
  };
}

async function handleDeleteCategory(cat, container, ctx) {
  if (!can("categories.delete")) return showToast("لا صلاحية حذف الأقسام.", "warning");
  const ok = await confirmAction({
    title: "حذف القسم نهائياً",
    message: `سيتم حذف القسم «${cat.name}» وجميع فروعه. هل أنت متأكد؟`,
    danger: true
  });
  if (!ok) return;

  await deleteDoc(doc(db, "categories", cat.id));
  await logAudit("delete_category", "category", cat.id, `حذف قسم ${cat.name}`);
  selectedCatId = null;
  showToast("تم حذف القسم.", "success");
  await loadCategoriesAndTags();
  renderCategoriesList(container, ctx);
}

/* إنشاء الفئات والفروع الحقيقية وتصنيف كل كتاب بفئته وفرعه.
 * آمن للتكرار: يعيد التسمية مع الحفاظ على المعرّفات، ويحدّث الكتب فقط. */
async function applyBookClassification(container, ctx) {
  if (!can("categories.edit") || !can("books.edit")) {
    return showToast("التصنيف الجماعي يتطلب صلاحيتي categories.edit وbooks.edit.", "warning");
  }
  const total = Object.keys(BOOK_CLASSIFICATION).length;
  const ok = await confirmAction({
    title: "تصنيف كل الكتب",
    message: `سيُنشئ ${BOOK_TAXONOMY.length} فئات و${BOOK_TAXONOMY.reduce((n, c) => n + c.branches.length, 0)} فرعاً، ويصنّف كل كتاب (${total} كتاباً مصنّفاً من عنوانه ونبذته) بفئته وفرعه بدل فئة واحدة. لا يُحذف أي كتاب. متابعة؟`
  });
  if (!ok) return;
  try {
    showToast("جارٍ إنشاء الفئات وتصنيف الكتب...", "info");
    const catSnap = await getDocs(collection(db, "categories"));
    const existing = catSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const byName = new Map(existing.map((c) => [CATEGORY_RENAMES[c.name] || c.name, c]));
    const catIds = new Map();
    for (let i = 0; i < BOOK_TAXONOMY.length; i++) {
      const tax = BOOK_TAXONOMY[i];
      const payload = {
        name: tax.name,
        description: tax.description,
        order: i + 1,
        visible: true,
        branches: tax.branches,
        updatedAt: serverTimestamp()
      };
      const found = byName.get(tax.name);
      if (found) {
        await updateDoc(doc(db, "categories", found.id), payload);
        catIds.set(tax.name, found.id);
      } else {
        const ref = await addDoc(collection(db, "categories"), { ...payload, createdAt: serverTimestamp() });
        catIds.set(tax.name, ref.id);
      }
    }
    const branchIdOf = (catName, branchName) =>
      BOOK_TAXONOMY.find((c) => c.name === catName)?.branches.find((b) => b.name === branchName)?.id || "";

    const booksSnap = await getDocs(collection(db, "books"));
    const counts = {};
    let updated = 0;
    for (let i = 0; i < booksSnap.docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const d of booksSnap.docs.slice(i, i + 400)) {
        const book = { id: d.id, ...d.data() };
        const cls = classifyBookByContent(book);
        const tags = [...new Set([
          ...(book.tags || []).filter((t) => !NOISE_TAG_RE.test(String(t).trim())),
          cls.branch,
          ...(cls.series ? ["سلسلة"] : [])
        ])];
        batch.update(doc(db, "books", d.id), {
          categoryId: catIds.get(cls.category) || "",
          category: cls.category,
          branchId: branchIdOf(cls.category, cls.branch),
          branchName: cls.branch,
          branch: cls.branch,
          tags,
          isKids: cls.category === "أدب الأطفال",
          updatedAt: serverTimestamp()
        });
        counts[cls.category] = (counts[cls.category] || 0) + 1;
        updated++;
      }
      await batch.commit();
    }
    await logAudit("auto_classify_books", "category", "all",
      `تصنيف ${updated} كتاباً: ` + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join("، "));
    showToast(`تم تصنيف ${updated} كتاباً في ${BOOK_TAXONOMY.length} فئات.`, "success");
    await loadCategoriesAndTags();
    renderCategoriesList(container, ctx);
  } catch (e) {
    console.error(e);
    showToast("تعذّر التصنيف: " + (e?.message || e), "danger");
  }
}
