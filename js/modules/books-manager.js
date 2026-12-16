import {
  db,
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  startAfter,
  serverTimestamp
} from "../core/firebase-client.js";
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { logAudit } from "../core/permissions.js";
import { AppStore, loadCategoriesAndTags, registerTagsToIndex } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  safeNumber,
  showToast,
  openModal,
  closeModal,
  openSubModal,
  closeSubModal,
  confirmAction,
  attachSmartSearch,
  bindFormDraft,
  clearFormDraft,
  formatCurrency
} from "../core/ui.js";

const AVAILABILITY_MODES = {
  both: { label: "ورقي وإلكتروني", cls: "badge-success" },
  paper_only: { label: "ورقي فقط", cls: "badge-info" },
  ebook_only: { label: "إلكتروني فقط (تطبيق)", cls: "badge-brand" },
  paper_out_of_stock: { label: "نفد الورقي (متاح بالتطبيق)", cls: "badge-warning" }
};

const PAGE_SIZE = 24;

let state = {
  mode: "books", // books | accessories
  selectedId: null,
  books: [],
  lastBookDoc: null,
  hasMoreBooks: false,
  authors: [],
  accessories: [],
  searchQuery: "",
  categoryFilter: "all",
  selectedIds: new Set()
};

export async function render(container, ctx = {}) {
  if (ctx.initialTab === "accessories") state.mode = "accessories";
  else if (ctx.initialTab === "books") state.mode = "books";

  await Promise.all([
    loadCategoriesAndTags(),
    loadInitialData(Boolean(ctx.forceReload))
  ]);

  if (ctx.focusId) {
    state.selectedId = ctx.focusId;
    state.mode = "books";
  }

  renderCurrent(container, ctx);
}

async function loadInitialData(force = false) {
  if (!force && state.books.length > 0 && state.authors.length > 0) return;

  const [booksSnap, authorsSnap, accSnap] = await Promise.all([
    getDocs(query(collection(db, "books"), orderBy("createdAt", "desc"), limit(PAGE_SIZE))).catch(() =>
      getDocs(query(collection(db, "books"), limit(PAGE_SIZE)))
    ),
    getDocs(collection(db, "authors")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "accessories")).catch(() => ({ docs: [] }))
  ]);

  state.books = booksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.lastBookDoc = booksSnap.docs[booksSnap.docs.length - 1] || null;
  state.hasMoreBooks = booksSnap.docs.length === PAGE_SIZE;

  state.authors = authorsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  state.accessories = accSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  AppStore.cache.books = state.books;
  AppStore.cache.authors = state.authors;
}

async function loadMoreBooks(container, ctx) {
  if (!state.lastBookDoc) return;
  const snap = await getDocs(
    query(collection(db, "books"), orderBy("createdAt", "desc"), startAfter(state.lastBookDoc), limit(PAGE_SIZE))
  ).catch(() => ({ docs: [] }));

  const more = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.books = [...state.books, ...more];
  state.lastBookDoc = snap.docs[snap.docs.length - 1] || null;
  state.hasMoreBooks = snap.docs.length === PAGE_SIZE;
  AppStore.cache.books = state.books;
  renderCurrent(container, ctx);
}

function renderCurrent(container, ctx) {
  if (state.mode === "books" && state.selectedId) {
    const book = state.books.find((b) => b.id === state.selectedId);
    if (book) {
      renderBookDetailPage(container, book, ctx);
      return;
    }
    state.selectedId = null;
  }

  if (state.mode === "accessories" && state.selectedId) {
    const acc = state.accessories.find((a) => a.id === state.selectedId);
    if (acc) {
      renderAccessoryDetailPage(container, acc, ctx);
      return;
    }
    state.selectedId = null;
  }

  ctx.restoreMainDock?.();
  if (state.mode === "books") renderBooksList(container, ctx);
  else renderAccessoriesList(container, ctx);
}

/* ============================================================================
 * 1. قائمة الكتب بنظام البطاقات النحيفة + التصفية الأفقية المتحركة
 * ========================================================================== */

function renderBooksList(container, ctx) {
  const currency = AppStore.publicSettings.currency || "ر.س";
  ctx.setHeadingActions?.(`
    <button type="button" class="btn btn-primary btn-sm" id="btn-add-book-top">
      <i data-lucide="book-plus"></i>
      <span>إضافة كتاب</span>
    </button>
  `);

  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.books.filter((b) => {
    if (state.categoryFilter !== "all" && b.categoryId !== state.categoryFilter && b.category !== state.categoryFilter) {
      return false;
    }
    if (!q) return true;
    return `${b.title || ""} ${b.authorName || ""} ${b.category || ""} ${(b.tags || []).join(" ")}`.toLowerCase().includes(q);
  });

  container.innerHTML = `
    <div class="glass-card section-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
      <input
        type="search"
        id="books-smart-filter"
        class="form-control"
        placeholder="بحث ذكي بعنوان الكتاب، المؤلف، أو الهاشتاج..."
        value="${escapeHtml(state.searchQuery)}"
      />
      <div class="filter-pills-row">
        <button type="button" class="filter-pill ${state.categoryFilter === "all" ? "active" : ""}" data-cat-pill="all">
          الكل (${state.books.length})
        </button>
        ${AppStore.categories.map((c) => `
          <button type="button" class="filter-pill ${state.categoryFilter === c.id ? "active" : ""}" data-cat-pill="${escapeHtml(c.id)}">
            ${escapeHtml(c.name)}
          </button>
        `).join("")}
      </div>
    </div>

    <div class="glass-card section-card" style="padding:10px 14px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
      <strong>المحدد: ${state.selectedIds.size}</strong>
      <button type="button" class="btn btn-ghost btn-sm" id="btn-select-all-books">تحديد الكل</button>
      <button type="button" class="btn btn-ghost btn-sm" id="btn-clear-book-selection" ${state.selectedIds.size ? "" : "disabled"}>إلغاء التحديد</button>
      <button type="button" class="btn btn-primary btn-sm" id="btn-bulk-publish-books" ${state.selectedIds.size ? "" : "disabled"}>نشر المحدد</button>
      <button type="button" class="btn btn-ghost btn-sm" id="btn-bulk-hide-books" ${state.selectedIds.size ? "" : "disabled"}>إخفاء المحدد</button>
      <button type="button" class="btn btn-danger btn-sm" id="btn-bulk-delete-books" ${state.selectedIds.size ? "" : "disabled"}>حذف المحدد</button>
    </div>

    ${filtered.length === 0 ? `
      <div class="glass-card empty-state">
        <i data-lucide="book-open"></i>
        <p>لا توجد كتب مطابقة للبحث. اضغط «إضافة كتاب» لإضافة أول إصدار.</p>
      </div>
    ` : `
      <div class="entity-cards-list">
        ${filtered.map((b) => {
          const av = AVAILABILITY_MODES[b.availability] || AVAILABILITY_MODES.both;
          return `
            <article class="glass-card slim-card" data-open-book="${escapeHtml(b.id)}" style="${state.selectedIds.has(b.id) ? "outline:2px solid var(--brand-500);outline-offset:2px;" : ""}">
              <input type="checkbox" data-select-book="${escapeHtml(b.id)}" ${state.selectedIds.has(b.id) ? "checked" : ""} aria-label="تحديد الكتاب" style="width:22px;height:22px;flex-shrink:0;accent-color:var(--brand-500);" />
              ${safeUrl(b.coverUrl) ? `<img class="slim-thumb" src="${escapeHtml(safeUrl(b.coverUrl))}" alt="" loading="lazy" />`
                : `<div class="slim-thumb"><i data-lucide="book"></i></div>`
              }
              <div class="slim-body">
                <div class="slim-title">${escapeHtml(b.title)}</div>
                <div class="slim-sub">${escapeHtml(b.authorName || "بدون مؤلف")} • ${escapeHtml(b.category || "غير مصنف")}</div>
                <div class="slim-meta">
                  <span class="badge ${b.published !== false ? "badge-success" : "badge-danger"}">
                    ${b.published !== false ? "منشور" : "مخفي"}
                  </span>
                  <span class="badge ${av.cls}">${av.label}</span>
                  <span class="badge badge-neutral">${formatCurrency(b.paperPrice || 0, currency)}</span>
                </div>
              </div>
              <i data-lucide="chevron-left" class="slim-chevron"></i>
            </article>
          `;
        }).join("")}
      </div>
    `}

    ${state.hasMoreBooks ? `
      <div style="text-align:center;">
        <button type="button" id="btn-load-more-books" class="btn btn-ghost">
          <i data-lucide="chevrons-down"></i>
          <span>تحميل المزيد من الكتب</span>
        </button>
      </div>
    ` : ""}
  `;

  document.getElementById("btn-add-book-top")?.addEventListener("click", () => openBookWizardModal(null, container, ctx));

  const searchInput = container.querySelector("#books-smart-filter");
  searchInput?.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderBooksList(container, ctx);
    const next = container.querySelector("#books-smart-filter");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll("[data-cat-pill]").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.categoryFilter = pill.getAttribute("data-cat-pill");
      renderBooksList(container, ctx);
    });
  });

  container.querySelectorAll("[data-open-book]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-book");
      renderCurrent(container, ctx);
    });
  });

  container.querySelectorAll("[data-select-book]").forEach((box) => {
    box.addEventListener("click", (e) => e.stopPropagation());
    box.addEventListener("change", () => {
      const id = box.getAttribute("data-select-book");
      if (box.checked) state.selectedIds.add(id); else state.selectedIds.delete(id);
      renderBooksList(container, ctx);
    });
  });
  container.querySelector("#btn-select-all-books")?.addEventListener("click", () => {
    filtered.forEach((b) => state.selectedIds.add(b.id));
    renderBooksList(container, ctx);
  });
  container.querySelector("#btn-clear-book-selection")?.addEventListener("click", () => {
    state.selectedIds.clear();
    renderBooksList(container, ctx);
  });
  container.querySelector("#btn-bulk-publish-books")?.addEventListener("click", () => handleBulkBooks(true, container, ctx));
  container.querySelector("#btn-bulk-hide-books")?.addEventListener("click", () => handleBulkBooks(false, container, ctx));
  container.querySelector("#btn-bulk-delete-books")?.addEventListener("click", () => handleBulkDeleteBooks(container, ctx));

  container.querySelector("#btn-load-more-books")?.addEventListener("click", () => loadMoreBooks(container, ctx));
  refreshIcons(container);
}

/* ============================================================================
 * 2. الصفحة المستقلة الكاملة للكتاب داخل لوحة التحكم
 * ========================================================================== */

function renderBookDetailPage(container, book, ctx) {
  const currency = AppStore.publicSettings.currency || "ر.س";
  const av = AVAILABILITY_MODES[book.availability] || AVAILABILITY_MODES.both;

  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    {
      id: "back",
      label: "رجوع",
      icon: "arrow-right",
      onClick: () => {
        state.selectedId = null;
        renderCurrent(container, ctx);
      }
    },
    {
      id: "edit",
      label: "تعديل",
      icon: "pencil",
      variant: "primary",
      onClick: () => openBookWizardModal(book, container, ctx)
    },
    {
      id: "toggle",
      label: book.published !== false ? "إخفاء" : "إظهار",
      icon: book.published !== false ? "eye-off" : "eye",
      onClick: () => handleToggleBook(book, container, ctx)
    },
    {
      id: "delete",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: () => handleDeleteBook(book, container, ctx)
    }
  ]);

  container.innerHTML = `
    <section class="glass-card detail-hero-card">
      <div style="display:flex;gap:10px;flex-shrink:0;">
        ${safeUrl(book.coverUrl) ? `<img class="detail-cover-lg" src="${escapeHtml(safeUrl(book.coverUrl))}" alt="الغلاف الأمامي" />`
          : `<div class="detail-cover-lg" style="display:flex;align-items:center;justify-content:center;color:var(--brand-500);"><i data-lucide="book-open"></i></div>`
        }
        ${safeUrl(book.backCoverUrl) ? `<img class="detail-cover-lg" style="width:92px;opacity:0.9;" src="${escapeHtml(safeUrl(book.backCoverUrl))}" alt="الغلاف الخلفي" title="الغلاف الخلفي (لتدوير 360°)" />`
          : ""
        }
      </div>

      <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <span class="badge ${book.published !== false ? "badge-success" : "badge-danger"}">
            ${book.published !== false ? "منشور بالموقع والتطبيق" : "مخفي حالياً"}
          </span>
          <span class="badge ${av.cls}">${av.label}</span>
          ${book.isFeatured ? `<span class="badge badge-brand">اختيار الإدارة</span>` : ""}
          ${book.isKids ? `<span class="badge badge-info">ملف الأطفال</span>` : ""}
          ${book.isFree ? `<span class="badge badge-success">مجاني بالتطبيق</span>` : ""}
        </div>

        <h3 style="font-size:1.4rem;">${escapeHtml(book.title)}</h3>
        <div class="text-muted">المؤلف: <strong>${escapeHtml(book.authorName || "غير محدد")}</strong></div>
        <div class="text-muted">
          القسم: <strong>${escapeHtml(book.category || "غير مصنف")}</strong>
          ${book.branchName ? ` ← <strong>${escapeHtml(book.branchName)}</strong>` : ""}
        </div>
      </div>
    </section>

    <div class="detail-info-grid">
      <div class="info-tile">
        <small>السعر الورقي</small>
        <strong class="text-brand">${formatCurrency(book.paperPrice || 0, currency)}</strong>
      </div>
      <div class="info-tile">
        <small>السعر قبل الخصم</small>
        <strong>${book.oldPaperPrice ? formatCurrency(book.oldPaperPrice, currency) : "—"}</strong>
      </div>
      <div class="info-tile">
        <small>المخزون الورقي</small>
        <strong>${safeNumber(book.paperStock)} نسخة</strong>
      </div>
      <div class="info-tile">
        <small>نسبة المعاينة في تطبيق ص</small>
        <strong>${book.isFree ? "100% (مجاني)" : `${safeNumber(book.previewPercent, 10)}%`}</strong>
      </div>
      <div class="info-tile">
        <small>ملف النسخة الرقمية</small>
        <strong>${book.ebookKey ? "مرفوع بالخزنة المحمية" : "غير مرفوع"}</strong>
      </div>
      <div class="info-tile">
        <small>المشاهدات / القراءات / التقييم</small>
        <strong>${safeNumber(book.viewsCount)} / ${safeNumber(book.readsCount)} / ${safeNumber(book.ratingAvg).toFixed(1)}</strong>
      </div>
    </div>

    <section class="glass-card section-card">
      <h4 class="section-title" style="margin-bottom:8px;"><i data-lucide="align-right"></i><span>نبذة الكتاب والهاشتاجات</span></h4>
      <p style="white-space:pre-line;color:var(--text-secondary);">${escapeHtml(book.description || "لا توجد نبذة مضافة.")}</p>
      ${(book.tags || []).length > 0 ? `
        <div class="tags-chips-box" style="margin-top:12px;">
          ${book.tags.map((t) => `<span class="tag-chip"># ${escapeHtml(t)}</span>`).join("")}
        </div>
      ` : ""}
    </section>
  `;

  refreshIcons(container);
}

/* ============================================================================
 * 3. نموذج إضافة/تعديل الكتاب بخطوات (الكشف التدريجي + الحفظ التلقائي للمسودة)
 * ========================================================================== */

function openBookWizardModal(book, container, ctx) {
  const isEdit = Boolean(book);
  const draftKey = isEdit ? `book_edit_${book.id}` : "book_new";

  let activeStep = 1;
  let coverUrl = book?.coverUrl || "";
  let coverKey = book?.coverKey || "";
  let backCoverUrl = book?.backCoverUrl || "";
  let backCoverKey = book?.backCoverKey || "";
  let ebookKey = book?.ebookKey || "";
  let ebookUrl = book?.ebookUrl || "";

  let selectedAuthorId = book?.authorId || "";
  let selectedAuthorName = book?.authorName || "";
  let selectedAuthorEmail = book?.authorEmail || "";
  let selectedTags = Array.isArray(book?.tags) ? [...book.tags] : [];

  const bodyHtml = `
    <div class="wizard-steps">
      <button type="button" class="wizard-step-btn active" data-step="1">1. الهوية والتصنيف</button>
      <button type="button" class="wizard-step-btn" data-step="2">2. التسعير والمعاينة</button>
      <button type="button" class="wizard-step-btn" data-step="3">3. الأغلفة والملف الرقمي</button>
    </div>

    <div id="book-wizard-form">
      <!-- الخطوة 1: الهوية والمؤلف والقسم والفرع والهاشتاجات الذكية -->
      <div data-step-panel="1" class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">عنوان الكتاب *</label>
          <input type="text" id="bk-title" class="form-control" value="${escapeHtml(book?.title || "")}" placeholder="مثال: رواية يمنستان" />
        </div>

        <div class="form-group full-span">
          <label class="form-label">المؤلف * (بحث ذكي أو إنشاء فوري)</label>
          <div class="input-with-action">
            <div style="position:relative;flex:1;">
              <input type="text" id="bk-author-search" class="form-control" value="${escapeHtml(selectedAuthorName)}" placeholder="اكتب حرفين للبحث في المؤلفين..." autocomplete="off" />
              <div id="bk-author-dropdown" class="smart-dropdown hidden"></div>
            </div>
            <button type="button" id="btn-quick-author" class="btn btn-primary btn-sm" title="إنشاء مؤلف جديد">
              <i data-lucide="plus"></i>
            </button>
          </div>
          <small id="bk-author-hint" class="form-hint">${selectedAuthorId ? `مرتبط بالمؤلف: ${escapeHtml(selectedAuthorName)}` : "اختر المؤلف أو اضغط + لإنشائه"}</small>
        </div>

        <div class="form-group">
          <label class="form-label">القسم الرئيسي (من أقسامك المنشأة)</label>
          <div class="input-with-action">
            <select id="bk-category-select" class="form-control">
              <option value="">— اختر قسماً —</option>
              ${AppStore.categories.map((c) => `
                <option value="${escapeHtml(c.id)}" ${(book?.categoryId === c.id || book?.category === c.name) ? "selected" : ""}>${escapeHtml(c.name)}</option>
              `).join("")}
            </select>
            <button type="button" id="btn-quick-category" class="btn btn-ghost btn-sm" title="إنشاء قسم جديد">
              <i data-lucide="plus"></i>
            </button>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">الفرع التابع للقسم (اختياري)</label>
          <select id="bk-branch-select" class="form-control">
            <option value="">— بدون فرع —</option>
          </select>
        </div>

        <!-- الهاشتاجات الذكية (تقترح من قاعدة البيانات وتضيف جديداً) -->
        <div class="form-group full-span">
          <label class="form-label">الهاشتاجات (بحث واقتراح ذكي من الهاشتاجات المسجلة)</label>
          <div class="input-with-action">
            <div style="position:relative;flex:1;">
              <input type="text" id="bk-tag-input" class="form-control" placeholder="اكتب هاشتاجاً لاختياره أو اضغط + لإضافته..." autocomplete="off" />
              <div id="bk-tag-dropdown" class="smart-dropdown hidden"></div>
            </div>
            <button type="button" id="btn-add-tag-chip" class="btn btn-ghost btn-sm">
              <i data-lucide="plus"></i>
              <span>إضافة</span>
            </button>
          </div>
          <div id="bk-tags-chips" class="tags-chips-box"></div>
        </div>

        <div class="form-group full-span">
          <label class="form-label">نبذة الكتاب</label>
          <textarea id="bk-desc" class="form-control" placeholder="اكتب وصفاً شيقاً يظهر في صفحة الكتاب...">${escapeHtml(book?.description || "")}</textarea>
        </div>
      </div>

      <!-- الخطوة 2: التسعير والتوفر ونسبة المعاينة في تطبيق ص -->
      <div data-step-panel="2" class="form-grid hidden">
        <div class="form-group">
          <label class="form-label">حالة توفر الكتاب</label>
          <select id="bk-availability" class="form-control">
            ${Object.entries(AVAILABILITY_MODES).map(([k, v]) => `
              <option value="${k}" ${(book?.availability || "both") === k ? "selected" : ""}>${v.label}</option>
            `).join("")}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">سعر النسخة الورقية</label>
          <input type="number" step="0.01" min="0" id="bk-price" class="form-control" value="${safeNumber(book?.paperPrice, 0)}" />
        </div>

        <div class="form-group">
          <label class="form-label">السعر قبل الخصم (لإظهار بطاقة الخصم المتحركة)</label>
          <input type="number" step="0.01" min="0" id="bk-old-price" class="form-control" value="${book?.oldPaperPrice == null ? "" : safeNumber(book?.oldPaperPrice)}" />
        </div>

        <div class="form-group">
          <label class="form-label">المخزون الورقي</label>
          <input type="number" min="0" id="bk-stock" class="form-control" value="${safeNumber(book?.paperStock, 50)}" />
        </div>

        <div class="form-group">
          <label class="form-label">نسبة المعاينة المجانية في تطبيق «ص» (%)</label>
          <input type="number" min="0" max="100" id="bk-preview-pct" class="form-control" value="${safeNumber(book?.previewPercent, 10)}" />
          <small class="form-hint">الافتراضي 10% داخل تطبيق ص فقط (الموقع لا يستدعي الملف الرقمي).</small>
        </div>

        <div class="form-group">
          <label class="form-label">عدد الصفحات</label>
          <input type="number" min="0" id="bk-pages" class="form-control" value="${book?.pagesCount == null ? "" : safeNumber(book?.pagesCount)}" />
        </div>

        <div class="form-group">
          <label class="form-label">سنة الإصدار</label>
          <input type="number" id="bk-year" class="form-control" value="${safeNumber(book?.publishYear, new Date().getFullYear())}" />
        </div>

        <div class="form-group">
          <label class="form-label">ISBN (اختياري)</label>
          <input type="text" id="bk-isbn" class="form-control ltr-text" value="${escapeHtml(book?.isbn || "")}" />
        </div>

        <div class="form-group full-span">
          <div class="check-grid">
            <label class="check-pill"><input type="checkbox" id="bk-published" ${book?.published !== false ? "checked" : ""} /><span>نشر الكتاب فوراً</span></label>
            <label class="check-pill"><input type="checkbox" id="bk-featured" ${book?.isFeatured ? "checked" : ""} /><span>كتاب بارز ومختار</span></label>
            <label class="check-pill"><input type="checkbox" id="bk-kids" ${book?.isKids ? "checked" : ""} /><span>مناسب لملف الأطفال</span></label>
            <label class="check-pill"><input type="checkbox" id="bk-free" ${book?.isFree ? "checked" : ""} /><span>مجاني بالكامل في التطبيق</span></label>
          </div>
        </div>
      </div>

      <!-- الخطوة 3: الغلاف الأمامي + الغلاف الخلفي (360°) + الملف الرقمي المحمي -->
      <div data-step-panel="3" class="form-grid hidden">
        <div class="form-group full-span">
          <label class="form-label">الغلاف الأمامي للكتاب</label>
          <div class="upload-box">
            <div class="upload-preview-row">
              <img id="bk-cover-prev" class="upload-thumb ${safeUrl(coverUrl) ? "" : "hidden"}" src="${escapeHtml(safeUrl(coverUrl))}" alt="" />
              <input type="file" id="bk-cover-file" accept="image/*" class="form-control" style="flex:1;" />
            </div>
            <div id="bk-cover-prog-wrap" class="hidden">
              <div class="progress-track"><div id="bk-cover-prog" class="progress-fill"></div></div>
              <small id="bk-cover-prog-txt" class="form-hint"></small>
            </div>
          </div>
        </div>

        <div class="form-group full-span">
          <label class="form-label">الغلاف الخلفي للكتاب (اختياري — يظهر عند تدوير الكتاب 360°)</label>
          <div class="upload-box">
            <div class="upload-preview-row">
              <img id="bk-back-prev" class="upload-thumb ${safeUrl(backCoverUrl) ? "" : "hidden"}" src="${escapeHtml(safeUrl(backCoverUrl))}" alt="" />
              <input type="file" id="bk-back-file" accept="image/*" class="form-control" style="flex:1;" />
            </div>
            <div id="bk-back-prog-wrap" class="hidden">
              <div class="progress-track"><div id="bk-back-prog" class="progress-fill"></div></div>
              <small id="bk-back-prog-txt" class="form-hint"></small>
            </div>
          </div>
        </div>

        <div class="form-group full-span">
          <label class="form-label">ملف الكتاب الرقمي المحمي (PDF أو EPUB لتطبيق ص فقط)</label>
          <div class="upload-box">
            <input type="file" id="bk-ebook-file" accept=".pdf,.epub,application/pdf,application/epub+zip" class="form-control" />
            <small id="bk-ebook-txt" class="form-hint">${ebookKey ? `الملف الحالي: ${escapeHtml(ebookKey)}` : "لم يتم رفع ملف رقمي بعد."}</small>
            <div id="bk-ebook-prog-wrap" class="hidden">
              <div class="progress-track"><div id="bk-ebook-prog" class="progress-fill"></div></div>
              <small id="bk-ebook-prog-txt" class="form-hint"></small>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  openModal({
    title: isEdit ? `تعديل كتاب: ${book.title}` : "إضافة كتاب جديد",
    icon: "book-open",
    size: "lg",
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-bk-prev" style="margin-left:auto;">السابق</button>
      <button type="button" class="btn btn-ghost" id="btn-bk-next">التالي</button>
      <button type="button" class="btn btn-primary" id="btn-bk-save">
        <i data-lucide="save"></i>
        <span>${isEdit ? "حفظ التعديلات" : "نشر الكتاب"}</span>
      </button>
    `
  });

  bindFormDraft(draftKey, document.getElementById("book-wizard-form"));

  // تبديل الخطوات
  const switchStep = (n) => {
    activeStep = Math.min(3, Math.max(1, n));
    document.querySelectorAll(".wizard-step-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.getAttribute("data-step")) === activeStep);
    });
    document.querySelectorAll("[data-step-panel]").forEach((p) => {
      p.classList.toggle("hidden", Number(p.getAttribute("data-step-panel")) !== activeStep);
    });
    document.getElementById("btn-bk-prev").classList.toggle("hidden", activeStep === 1);
    document.getElementById("btn-bk-next").classList.toggle("hidden", activeStep === 3);
  };
  switchStep(1);

  document.querySelectorAll(".wizard-step-btn").forEach((b) => {
    b.addEventListener("click", () => switchStep(Number(b.getAttribute("data-step"))));
  });
  document.getElementById("btn-bk-prev").onclick = () => switchStep(activeStep - 1);
  document.getElementById("btn-bk-next").onclick = () => switchStep(activeStep + 1);

  // تحديث قائمة الفروع حسب القسم المختار
  const catSelect = document.getElementById("bk-category-select");
  const branchSelect = document.getElementById("bk-branch-select");
  const syncBranches = () => {
    const cat = AppStore.categories.find((c) => c.id === catSelect.value);
    const branches = cat?.branches || [];
    branchSelect.innerHTML = `<option value="">— بدون فرع —</option>` + branches.map((br) => `
      <option value="${escapeHtml(br.id)}" ${(book?.branchId === br.id) ? "selected" : ""}>${escapeHtml(br.name)}</option>
    `).join("");
  };
  syncBranches();
  catSelect.addEventListener("change", syncBranches);

  // إنشاء قسم سريع عبر النافذة المتداخلة
  document.getElementById("btn-quick-category").onclick = () => {
    openSubModal({
      title: "إنشاء قسم جديد سريعاً",
      icon: "folder-plus",
      bodyHtml: `
        <div class="form-group">
          <label class="form-label">اسم القسم *</label>
          <input type="text" id="qc-name" class="form-control" placeholder="اكتب اسم القسم..." />
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-ghost" id="btn-qc-cancel">إلغاء</button>
        <button type="button" class="btn btn-primary" id="btn-qc-save">إنشاء واختيار</button>
      `
    });
    document.getElementById("btn-qc-cancel").onclick = closeSubModal;
    document.getElementById("btn-qc-save").onclick = async () => {
      const name = document.getElementById("qc-name").value.trim();
      if (!name) return showToast("أدخل اسم القسم.", "warning");
      const ref = await addDoc(collection(db, "categories"), {
        name,
        description: "",
        order: AppStore.categories.length + 1,
        visible: true,
        branches: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      await loadCategoriesAndTags();
      catSelect.innerHTML = `<option value="">— اختر قسماً —</option>` + AppStore.categories.map((c) => `
        <option value="${escapeHtml(c.id)}" ${c.id === ref.id ? "selected" : ""}>${escapeHtml(c.name)}</option>
      `).join("");
      syncBranches();
      closeSubModal();
      showToast(`تم إنشاء القسم «${name}».`, "success");
    };
  };

  // البحث الذكي عن المؤلف + إنشاء سريع
  const authorInput = document.getElementById("bk-author-search");
  const authorDrop = document.getElementById("bk-author-dropdown");
  const authorHint = document.getElementById("bk-author-hint");

  attachSmartSearch({
    inputEl: authorInput,
    dropdownEl: authorDrop,
    getItems: () => state.authors.map((a) => ({
      title: a.name,
      subtitle: a.linkedEmail ? `موثّق: ${a.linkedEmail}` : "مؤلف مسجل",
      image: a.avatarUrl || "",
      raw: a
    })),
    onSelect: (chosen) => {
      selectedAuthorId = chosen.raw.id;
      selectedAuthorName = chosen.raw.name;
      selectedAuthorEmail = chosen.raw.linkedEmail || "";
      authorInput.value = selectedAuthorName;
      authorHint.textContent = `تم الربط بالمؤلف: ${selectedAuthorName}`;
    },
    emptyText: "المؤلف غير مسجل — اضغط + لإنشائه فوراً"
  });

  document.getElementById("btn-quick-author").onclick = () => {
    openQuickAuthorSubModal(authorInput.value.trim(), (newAuthor) => {
      state.authors.unshift(newAuthor);
      selectedAuthorId = newAuthor.id;
      selectedAuthorName = newAuthor.name;
      selectedAuthorEmail = newAuthor.linkedEmail || "";
      authorInput.value = newAuthor.name;
      authorHint.textContent = `تم إنشاء وربط المؤلف: ${newAuthor.name}`;
    });
  };

  // محرك الهاشتاجات الذكية
  const tagInput = document.getElementById("bk-tag-input");
  const tagDrop = document.getElementById("bk-tag-dropdown");
  const tagsBox = document.getElementById("bk-tags-chips");

  const renderTags = () => {
    tagsBox.innerHTML = selectedTags.map((t, i) => `
      <span class="tag-chip">
        <span># ${escapeHtml(t)}</span>
        <button type="button" data-rm-tag="${i}" aria-label="حذف"><i data-lucide="x" style="width:13px;height:13px;"></i></button>
      </span>
    `).join("");
    tagsBox.querySelectorAll("[data-rm-tag]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedTags.splice(Number(btn.getAttribute("data-rm-tag")), 1);
        renderTags();
      });
    });
    refreshIcons(tagsBox);
  };
  renderTags();

  const pushTag = (rawVal) => {
    const clean = String(rawVal || "").replace(/^#+/, "").trim();
    if (!clean) return;
    if (!selectedTags.includes(clean)) selectedTags.push(clean);
    tagInput.value = "";
    tagDrop.classList.add("hidden");
    renderTags();
  };

  attachSmartSearch({
    inputEl: tagInput,
    dropdownEl: tagDrop,
    minChars: 1,
    getItems: () => AppStore.tagsIndex
      .filter((t) => !selectedTags.includes(t))
      .map((t) => ({ title: `# ${t}`, subtitle: "هاشتاج مسجل في المنصة", rawTag: t })),
    onSelect: (chosen) => pushTag(chosen.rawTag),
    emptyText: "هاشتاج جديد — اضغط «إضافة» لاعتماده"
  });

  document.getElementById("btn-add-tag-chip").onclick = () => pushTag(tagInput.value);
  tagInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "," || e.key === "،") {
      e.preventDefault();
      pushTag(tagInput.value);
    }
  });

  // رفع الغلاف الأمامي والخلفي والملف الرقمي
  document.getElementById("bk-cover-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const wrap = document.getElementById("bk-cover-prog-wrap");
    const fill = document.getElementById("bk-cover-prog");
    const txt = document.getElementById("bk-cover-prog-txt");
    wrap.classList.remove("hidden");
    try {
      const ext = (file.name.match(/\.[a-z0-9]+$/i) || [".jpg"])[0].toLowerCase();
      const res = await uploadToBridge(file, "public/covers", {
        replaceKey: book?.id ? `public/covers/${book.id}-front${ext}` : "",
        onProgress: (p) => { fill.style.width = `${p}%`; txt.textContent = `${p}%`; }
      });
      if (coverKey && coverKey !== book?.coverKey && coverKey !== res.key) deleteFromBridge(coverKey).catch(() => {});
      coverUrl = safeUrl(res.url);
      coverKey = res.key;
      const prev = document.getElementById("bk-cover-prev");
      prev.src = safeUrl(coverUrl);
      prev.classList.remove("hidden");
      txt.textContent = "تم رفع الغلاف الأمامي.";
    } catch (err) {
      txt.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("bk-back-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const wrap = document.getElementById("bk-back-prog-wrap");
    const fill = document.getElementById("bk-back-prog");
    const txt = document.getElementById("bk-back-prog-txt");
    wrap.classList.remove("hidden");
    try {
      const ext = (file.name.match(/\.[a-z0-9]+$/i) || [".jpg"])[0].toLowerCase();
      const res = await uploadToBridge(file, "public/covers", {
        replaceKey: book?.id ? `public/covers/${book.id}-back${ext}` : "",
        onProgress: (p) => { fill.style.width = `${p}%`; txt.textContent = `${p}%`; }
      });
      if (backCoverKey && backCoverKey !== book?.backCoverKey && backCoverKey !== res.key) deleteFromBridge(backCoverKey).catch(() => {});
      backCoverUrl = safeUrl(res.url);
      backCoverKey = res.key;
      const prev = document.getElementById("bk-back-prev");
      prev.src = safeUrl(backCoverUrl);
      prev.classList.remove("hidden");
      txt.textContent = "تم رفع الغلاف الخلفي (لتدوير 360°).";
    } catch (err) {
      txt.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("bk-ebook-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const wrap = document.getElementById("bk-ebook-prog-wrap");
    const fill = document.getElementById("bk-ebook-prog");
    const txt = document.getElementById("bk-ebook-prog-txt");
    wrap.classList.remove("hidden");
    try {
      const ext = (file.name.match(/\.[a-z0-9]+$/i) || [".pdf"])[0].toLowerCase();
      const res = await uploadToBridge(file, "books", {
        bookId: book?.id || `bk_${Date.now()}`,
        replaceKey: book?.id ? `books/${book.id}${ext}` : "",
        onProgress: (p) => { fill.style.width = `${p}%`; txt.textContent = `جاري رفع الكتاب... ${p}%`; }
      });
      if (ebookKey && ebookKey !== book?.ebookKey && ebookKey !== res.key) deleteFromBridge(ebookKey).catch(() => {});
      ebookKey = res.key;
      ebookUrl = safeUrl(res.url);
      document.getElementById("bk-ebook-txt").textContent = `تم الرفع بنجاح: ${res.key}`;
      txt.textContent = "اكتمل الرفع في الخزنة المحمية.";
    } catch (err) {
      txt.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  // الحفظ النهائي
  document.getElementById("btn-bk-save").onclick = async () => {
    const title = document.getElementById("bk-title").value.trim();
    if (!title) {
      switchStep(1);
      return showToast("يرجى إدخال عنوان الكتاب.", "warning");
    }

    if (!selectedAuthorId) {
      const typed = authorInput.value.trim();
      const exact = state.authors.find((a) => a.name.toLowerCase() === typed.toLowerCase());
      if (exact) {
        selectedAuthorId = exact.id;
        selectedAuthorName = exact.name;
        selectedAuthorEmail = exact.linkedEmail || "";
      } else {
        switchStep(1);
        return showToast("اختر المؤلف من القائمة أو أنشئه عبر زر +.", "warning");
      }
    }

    const published = document.getElementById("bk-published").checked;
    const availability = document.getElementById("bk-availability").value;
    const paperPrice = safeNumber(document.getElementById("bk-price").value, NaN);
    const oldPaperPriceRaw = document.getElementById("bk-old-price").value.trim();
    const oldPaperPrice = oldPaperPriceRaw === "" ? null : safeNumber(oldPaperPriceRaw, NaN);
    const paperStock = safeNumber(document.getElementById("bk-stock").value, NaN);
    const previewPercent = safeNumber(document.getElementById("bk-preview-pct").value, NaN);
    const pagesRaw = document.getElementById("bk-pages").value.trim();
    const pagesCount = pagesRaw === "" ? null : safeNumber(pagesRaw, NaN);
    const publishYear = safeNumber(document.getElementById("bk-year").value, NaN);
    const sellsPaper = availability === "both" || availability === "paper_only";
    if (!Object.prototype.hasOwnProperty.call(AVAILABILITY_MODES, availability)) {
      switchStep(2);
      return showToast("حالة توفر غير صالحة.", "warning");
    }
    if (!Number.isFinite(paperPrice) || paperPrice < 0 || (sellsPaper && paperPrice <= 0)) {
      switchStep(2);
      return showToast("سعر النسخة الورقية يجب أن يكون موجباً عند توفر الكتاب ورقياً، ولا يُقبل السالب أو الصفر.", "warning");
    }
    if (oldPaperPrice !== null && (!Number.isFinite(oldPaperPrice) || oldPaperPrice <= paperPrice)) {
      switchStep(2);
      return showToast("السعر قبل الخصم يجب أن يكون أكبر من السعر الحالي، أو اتركه فارغاً.", "warning");
    }
    if (!Number.isInteger(paperStock) || paperStock < 0) {
      switchStep(2);
      return showToast("المخزون الورقي يجب أن يكون عدداً صحيحاً غير سالب.", "warning");
    }
    if (!Number.isFinite(previewPercent) || previewPercent < 0 || previewPercent > 100) {
      switchStep(2);
      return showToast("نسبة المعاينة يجب أن تكون بين 0 و100%.", "warning");
    }
    if (pagesCount !== null && (!Number.isInteger(pagesCount) || pagesCount <= 0)) {
      switchStep(2);
      return showToast("عدد الصفحات يجب أن يكون عدداً صحيحاً موجباً، أو اتركه فارغاً.", "warning");
    }
    if (!Number.isInteger(publishYear) || publishYear < 1000 || publishYear > new Date().getFullYear() + 5) {
      switchStep(2);
      return showToast("سنة الإصدار غير صالحة.", "warning");
    }
    if (published && !safeUrl(coverUrl)) {
      switchStep(3);
      return showToast("لا يمكن نشر كتاب بلا غلاف أمامي واضح. ارفع الغلاف أولاً أو ألغِ «نشر الكتاب فوراً».", "warning");
    }

    const catObj = AppStore.categories.find((c) => c.id === catSelect.value);
    const branchObj = (catObj?.branches || []).find((br) => br.id === branchSelect.value);

    const payload = {
      title,
      authorId: selectedAuthorId,
      authorName: selectedAuthorName,
      authorEmail: selectedAuthorEmail.toLowerCase(),
      categoryId: catObj?.id || "",
      category: catObj?.name || "",
      branchId: branchObj?.id || "",
      branchName: branchObj?.name || "",
      tags: selectedTags,
      description: document.getElementById("bk-desc").value.trim(),
      availability,
      paperPrice,
      oldPaperPrice,
      paperStock,
      previewPercent,
      pagesCount,
      publishYear,
      isbn: document.getElementById("bk-isbn").value.trim(),
      coverUrl: safeUrl(coverUrl),
      coverKey,
      backCoverUrl: safeUrl(backCoverUrl),
      backCoverKey,
      ebookKey,
      ebookUrl: safeUrl(ebookUrl),
      published,
      isFeatured: document.getElementById("bk-featured").checked,
      isKids: document.getElementById("bk-kids").checked,
      isFree: document.getElementById("bk-free").checked,
      updatedAt: serverTimestamp()
    };

    const btnSave = document.getElementById("btn-bk-save");
    btnSave.disabled = true;

    try {
      if (isEdit) {
        await updateDoc(doc(db, "books", book.id), payload);
        // بعد نجاح الحفظ فقط: احذف النسخ السابقة إن تغيّر مفتاحها،
        // حتى لا تتراكم أغلفة/ملفات قديمة في R2.
        for (const [oldKey, newKey] of [[book.coverKey, coverKey], [book.backCoverKey, backCoverKey], [book.ebookKey, ebookKey]]) {
          if (oldKey && oldKey !== newKey) await deleteFromBridge(oldKey).catch(() => {});
        }
        await logAudit("update_book", "book", book.id, `تعديل كتاب ${title}`);
      } else {
        const ref = await addDoc(collection(db, "books"), {
          ...payload,
          viewsCount: 0,
          readsCount: 0,
          favoritesCount: 0,
          ratingSum: 0,
          ratingCount: 0,
          ratingAvg: 0,
          createdAt: serverTimestamp()
        });
        state.selectedId = ref.id;
        await logAudit("create_book", "book", ref.id, `نشر كتاب ${title}`);
      }

      await registerTagsToIndex(selectedTags);
      clearFormDraft(draftKey);
      closeModal();
      showToast("تم حفظ الكتاب بنجاح.", "success");
      await loadInitialData(true);
      renderCurrent(container, ctx);
    } catch (err) {
      btnSave.disabled = false;
      showToast(err.message || "فشل حفظ الكتاب.", "danger");
    }
  };
}

function openQuickAuthorSubModal(prefillName, onCreated) {
  let avatarUrl = "";
  let avatarKey = "";

  openSubModal({
    title: "إنشاء مؤلف جديد سريعاً",
    icon: "user-plus",
    bodyHtml: `
      <div class="form-group">
        <label class="form-label">اسم المؤلف *</label>
        <input type="text" id="qa-name" class="form-control" value="${escapeHtml(prefillName)}" />
      </div>
      <div class="form-group">
        <label class="form-label">صورة المؤلف (اختياري)</label>
        <input type="file" id="qa-avatar-file" accept="image/*" class="form-control" />
        <small id="qa-avatar-st" class="form-hint"></small>
      </div>
      <div class="form-group">
        <label class="form-label">نبذة مختصرة</label>
        <textarea id="qa-bio" class="form-control"></textarea>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-qa-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-qa-save">إنشاء وربط</button>
    `
  });

  document.getElementById("qa-avatar-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = document.getElementById("qa-avatar-st");
    st.textContent = "جاري رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/avatars");
      avatarUrl = safeUrl(res.url);
      avatarKey = res.key;
      st.textContent = "تم رفع الصورة.";
    } catch (err) {
      st.textContent = err.message;
    }
  });

  document.getElementById("btn-qa-cancel").onclick = closeSubModal;
  document.getElementById("btn-qa-save").onclick = async () => {
    const name = document.getElementById("qa-name").value.trim();
    if (!name) return showToast("أدخل اسم المؤلف.", "warning");
    const docData = {
      name,
      bio: document.getElementById("qa-bio").value.trim(),
      avatarUrl: safeUrl(avatarUrl),
      avatarKey,
      bannerUrl: "",
      bannerKey: "",
      linkedEmail: "",
      isVerified: false,
      socialLinks: {},
      followersCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    const ref = await addDoc(collection(db, "authors"), docData);
    await logAudit("quick_create_author", "author", ref.id, `إنشاء سريع للمؤلف ${name}`);
    closeSubModal();
    showToast(`تم إنشاء المؤلف «${name}».`, "success");
    onCreated({ id: ref.id, ...docData });
  };
}

async function handleBulkBooks(publish, container, ctx) {
  const books = state.books.filter((b) => state.selectedIds.has(b.id));
  if (!books.length) return;
  const ok = await confirmAction({
    title: publish ? "نشر الكتب المحددة" : "إخفاء الكتب المحددة",
    message: `هل تريد ${publish ? "نشر" : "إخفاء"} ${books.length} كتاب محدد؟`
  });
  if (!ok) return;
  const results = await Promise.allSettled(books.map(async (book) => {
    await updateDoc(doc(db, "books", book.id), { published: publish, updatedAt: serverTimestamp() });
    await logAudit("toggle_book", "book", book.id, `${publish ? "نشر" : "إخفاء"} جماعي ${book.title}`);
  }));
  const failed = results.filter((r) => r.status === "rejected").length;
  state.selectedIds.clear();
  showToast(failed ? `تم مع فشل ${failed} من ${books.length}.` : `تم ${publish ? "نشر" : "إخفاء"} ${books.length} كتاب.`, failed ? "warning" : "success");
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

async function handleBulkDeleteBooks(container, ctx) {
  const books = state.books.filter((b) => state.selectedIds.has(b.id));
  if (!books.length) return;
  const ok = await confirmAction({
    title: "حذف الكتب المحددة نهائياً",
    message: `سيتم حذف ${books.length} كتاب محدد وجميع ملفاتها السحابية. هل أنت متأكد؟`,
    danger: true
  });
  if (!ok) return;
  const results = await Promise.allSettled(books.map(async (book) => {
    if (book.coverKey) await deleteFromBridge(book.coverKey).catch(() => {});
    if (book.backCoverKey) await deleteFromBridge(book.backCoverKey).catch(() => {});
    if (book.ebookKey) await deleteFromBridge(book.ebookKey).catch(() => {});
    await deleteDoc(doc(db, "books", book.id));
    await logAudit("delete_book", "book", book.id, `حذف جماعي كتاب ${book.title}`);
  }));
  const failed = results.filter((r) => r.status === "rejected").length;
  state.selectedIds.clear();
  showToast(failed ? `تم مع فشل ${failed} من ${books.length}.` : `تم حذف ${books.length} كتاب.`, failed ? "warning" : "success");
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

async function handleToggleBook(book, container, ctx) {
  const next = book.published === false;
  const ok = await confirmAction({
    title: next ? "إظهار الكتاب" : "إخفاء الكتاب",
    message: `هل تريد ${next ? "إظهار ونشر" : "إخفاء"} كتاب «${book.title}»؟`
  });
  if (!ok) return;
  await updateDoc(doc(db, "books", book.id), { published: next, updatedAt: serverTimestamp() });
  await logAudit("toggle_book", "book", book.id, `${next ? "إظهار" : "إخفاء"} ${book.title}`);
  showToast("تم تحديث حالة الكتاب.", "success");
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

async function handleDeleteBook(book, container, ctx) {
  const ok = await confirmAction({
    title: "حذف الكتاب نهائياً",
    message: `سيتم حذف كتاب «${book.title}» وجميع ملفاته السحابية. هل أنت متأكد؟`,
    danger: true
  });
  if (!ok) return;
  if (book.coverKey) await deleteFromBridge(book.coverKey).catch(() => {});
  if (book.backCoverKey) await deleteFromBridge(book.backCoverKey).catch(() => {});
  if (book.ebookKey) await deleteFromBridge(book.ebookKey).catch(() => {});
  await deleteDoc(doc(db, "books", book.id));
  await logAudit("delete_book", "book", book.id, `حذف كتاب ${book.title}`);
  state.selectedId = null;
  showToast("تم حذف الكتاب.", "success");
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

/* ============================================================================
 * 4. الإكسسوارات الأدبية (بطاقة نحيفة ← صفحة مستقلة)
 * ========================================================================== */

function renderAccessoriesList(container, ctx) {
  const currency = AppStore.publicSettings.currency || "ر.س";
  ctx.setHeadingActions?.(`
    <button type="button" class="btn btn-primary btn-sm" id="btn-add-acc-top">
      <i data-lucide="plus-circle"></i>
      <span>إكسسوار جديد</span>
    </button>
  `);

  container.innerHTML = state.accessories.length === 0 ? `
    <div class="glass-card empty-state">
      <i data-lucide="sparkles"></i>
      <p>لا توجد إكسسوارات أدبية مضافة حالياً.</p>
    </div>
  ` : `
    <div class="entity-cards-list">
      ${state.accessories.map((item) => `
        <article class="glass-card slim-card" data-open-acc="${escapeHtml(item.id)}">
          ${safeUrl(item.imageUrl) ? `<img class="slim-thumb square" src="${escapeHtml(safeUrl(item.imageUrl))}" alt="" />`
            : `<div class="slim-thumb square"><i data-lucide="sparkles"></i></div>`
          }
          <div class="slim-body">
            <div class="slim-title">${escapeHtml(item.title)}</div>
            <div class="slim-sub">المخزون: ${safeNumber(item.stock)}</div>
            <div class="slim-meta">
              <span class="badge ${item.active !== false ? "badge-success" : "badge-danger"}">
                ${item.active !== false ? "ظاهر" : "مخفي"}
              </span>
              <span class="badge badge-neutral">${formatCurrency(item.price || 0, currency)}</span>
            </div>
          </div>
          <i data-lucide="chevron-left" class="slim-chevron"></i>
        </article>
      `).join("")}
    </div>
  `;

  document.getElementById("btn-add-acc-top")?.addEventListener("click", () => openAccessoryModal(null, container, ctx));
  container.querySelectorAll("[data-open-acc]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-acc");
      renderCurrent(container, ctx);
    });
  });
  refreshIcons(container);
}

function renderAccessoryDetailPage(container, item, ctx) {
  const currency = AppStore.publicSettings.currency || "ر.س";
  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } },
    { id: "edit", label: "تعديل", icon: "pencil", variant: "primary", onClick: () => openAccessoryModal(item, container, ctx) },
    {
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        const ok = await confirmAction({ title: "حذف الإكسسوار", message: `هل تريد حذف «${item.title}» نهائياً؟`, danger: true });
        if (!ok) return;
        if (item.imageKey) await deleteFromBridge(item.imageKey).catch(() => {});
        await deleteDoc(doc(db, "accessories", item.id));
        state.selectedId = null;
        showToast("تم حذف الإكسسوار.", "success");
        await loadInitialData(true);
        renderCurrent(container, ctx);
      }
    }
  ]);

  container.innerHTML = `
    <section class="glass-card detail-hero-card">
      ${safeUrl(item.imageUrl) ? `<img class="detail-cover-lg" style="height:120px;" src="${escapeHtml(safeUrl(item.imageUrl))}" alt="" />`
        : `<div class="slim-thumb square" style="width:96px;height:96px;"><i data-lucide="sparkles"></i></div>`
      }
      <div style="flex:1;">
        <h3>${escapeHtml(item.title)}</h3>
        <div class="text-brand" style="font-size:1.25rem;font-weight:800;margin:6px 0;">${formatCurrency(item.price || 0, currency)}</div>
        <p class="text-muted">${escapeHtml(item.description || "لا يوجد وصف.")}</p>
      </div>
    </section>
  `;
  refreshIcons(container);
}

function openAccessoryModal(item, container, ctx) {
  const isEdit = Boolean(item);
  let imageUrl = item?.imageUrl || "";
  let imageKey = item?.imageKey || "";

  openModal({
    title: isEdit ? `تعديل: ${item.title}` : "إضافة إكسسوار أدبي",
    icon: "sparkles",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">الاسم *</label>
          <input type="text" id="acc-title" class="form-control" value="${escapeHtml(item?.title || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">السعر *</label>
          <input type="number" step="0.01" min="0" id="acc-price" class="form-control" value="${safeNumber(item?.price, 0)}" />
        </div>
        <div class="form-group">
          <label class="form-label">المخزون</label>
          <input type="number" min="0" id="acc-stock" class="form-control" value="${safeNumber(item?.stock, 20)}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">الوصف</label>
          <textarea id="acc-desc" class="form-control">${escapeHtml(item?.description || "")}</textarea>
        </div>
        <div class="form-group full-span">
          <label class="form-label">صورة المنتج</label>
          <input type="file" id="acc-img-file" accept="image/*" class="form-control" />
          <small id="acc-img-st" class="form-hint">${safeUrl(imageUrl) ? "الصورة الحالية مرفوعة." : ""}</small>
        </div>
        <div class="form-group full-span">
          <label class="check-pill"><input type="checkbox" id="acc-active" ${item?.active !== false ? "checked" : ""} /><span>إظهار بالمتجر</span></label>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-acc-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-acc-save">حفظ</button>
    `
  });

  document.getElementById("acc-img-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = document.getElementById("acc-img-st");
    st.textContent = "جاري الرفع...";
    try {
      const res = await uploadToBridge(file, "public/accessories");
      imageUrl = safeUrl(res.url);
      imageKey = res.key;
      st.textContent = "تم رفع الصورة.";
    } catch (err) {
      st.textContent = err.message;
    }
  });

  document.getElementById("btn-acc-cancel").onclick = closeModal;
  document.getElementById("btn-acc-save").onclick = async () => {
    const title = document.getElementById("acc-title").value.trim();
    if (!title) return showToast("أدخل اسم الإكسسوار.", "warning");
    const price = safeNumber(document.getElementById("acc-price").value, NaN);
    const stock = safeNumber(document.getElementById("acc-stock").value, NaN);
    if (!Number.isFinite(price) || price <= 0) return showToast("سعر الإكسسوار يجب أن يكون موجباً.", "warning");
    if (!Number.isInteger(stock) || stock < 0) return showToast("مخزون الإكسسوار يجب أن يكون عدداً صحيحاً غير سالب.", "warning");

    const payload = {
      title,
      price,
      stock,
      description: document.getElementById("acc-desc").value.trim(),
      imageUrl: safeUrl(imageUrl),
      imageKey,
      active: document.getElementById("acc-active").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) await updateDoc(doc(db, "accessories", item.id), payload);
    else {
      const ref = await addDoc(collection(db, "accessories"), { ...payload, createdAt: serverTimestamp() });
      state.selectedId = ref.id;
    }

    closeModal();
    showToast("تم حفظ الإكسسوار.", "success");
    await loadInitialData(true);
    renderCurrent(container, ctx);
  };
}
