import {
  db,
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  query,
  orderBy,
  limit,
  startAfter,
  where,
  serverTimestamp
} from "../core/firebase-client.js";
import { authorAvatarSrc, authorBannerSrc } from "../core/author-avatar.js";
import { buildAuthorCapsuleHtml, normalizeBookAuthors, allAuthorNames, isVerifiedBookAuthor } from "../core/book-authors.js";
import {
  uploadToBridge,
  deleteFromBridge,
  refreshCatalogViaBridge,
  saveBookPrivateViaBridge,
  fetchBookPrivateViaBridge,
  deleteBookPrivateViaBridge, fetchAuthorsPrivateViaBridge
} from "../core/bridge-client.js";
import { can, logAudit, getAccessState } from "../core/permissions.js";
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
  formatCurrency,
  formatDateArabic,
  warnLoadFailure
} from "../core/ui.js";
import {
  ACCESSORY_FILTERS,
  ACCESSORY_SORTS,
  sanitizeAccessoryInput,
  accessoryStatus,
  discountPercent,
  filterAccessories,
  accessoryStats,
  findDuplicateAccessory
} from "../core/accessory-rules.js";

const AVAILABILITY_MODES = {
  both: { label: "ورقي وإلكتروني", cls: "badge-success" },
  paper_only: { label: "ورقي فقط", cls: "badge-info" },
  ebook_only: { label: "إلكتروني فقط (تطبيق)", cls: "badge-brand" },
  paper_out_of_stock: { label: "نفد الورقي (متاح بالتطبيق)", cls: "badge-warning" }
};

/**
 * إشعار SAAD التلقائي عند نشر كتاب جديد أو تحويله لمنشور فقط.
 * الإكسسوارات مجموعة مستقلة ولا تمر من هنا أبداً. لا يعطّل حفظ الكتاب:
 * فشله يُعلَم به بتحذير منفصل، والكتاب يبقى منشوراً كما حُفظ.
 */
async function autoNotifyNewBook(book, opts) {
  try {
    const m = await import("./app-notifications.js");
    const result = await m.notifyNewBookPublished(book, opts);
    if (result?.attempted && !result.ok) {
      showToast(`نُشر الكتاب، لكن إشعار تطبيق SAADاد لم يكتمل${result.error ? `: ${result.error}` : ""}. راجع «النظام ← إشعارات SAAD».`, "warning");
    }
    return result;
  } catch (_) {
    return { attempted: true, ok: false, status: "failed" };
  }
}

/**
 * حذف ملف النسخة الرقمية من الخزنة + بيانات الكتاب الخاصة عند الجسر.
 * المفتاح من الخاص (GET) مع رجوع احتياطي لقيمة book القديمة قبل الترحيل.
 * فشل حذف الخاص (غير 404) يرمي خطأ حتى لا تُحذف الوثيقة ويبقى خاص يتيم.
 */
async function deleteBookVaultAndPrivate(book) {
  let ebookKey = book?.ebookKey || "";
  try {
    const priv = await fetchBookPrivateViaBridge(book.id);
    if (priv?.ebookKey) ebookKey = priv.ebookKey;
  } catch (err) {
    if (err?.status !== 404 && !ebookKey) throw err;
  }
  if (ebookKey) await deleteFromBridge(ebookKey).catch(() => {});
  try {
    await deleteBookPrivateViaBridge(book.id);
  } catch (err) {
    if (err?.status !== 404) throw err;
  }
}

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
  selectedIds: new Set(),
  accessoriesLoaded: false,
  accSearchQuery: "",
  accFilter: "all",
  accSort: "newest",
  accSelectedIds: new Set()
};

export async function render(container, ctx = {}) {
  if (!can("books.view") && !can("books")) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>عرض الكتب والإكسسوارات يحتاج صلاحية books.view.</p></div>`;
    refreshIcons(container);
    return;
  }
  if (ctx.initialTab === "accessories") state.mode = "accessories";
  else if (ctx.initialTab === "books") state.mode = "books";

  await Promise.all([
    loadCategoriesAndTags(),
    loadInitialData(Boolean(ctx.forceReload))
  ]);

  if (ctx.focusId) {
    state.selectedId = ctx.focusId;
    state.mode = "books";
  } else {
    // الدخول من «المحتوى» أو أي مدخل خارجي يعرض كل الكتب أولًا دائمًا،
    // لا آخر كتاب كان مفتوحًا (أمر أحمد 2026-12-23). فتح كتاب بعينه
    // يكون من القائمة أو بتركيز صريح focusId من البحث/رابط عميق.
    state.selectedId = null;
  }

  renderCurrent(container, ctx);
  if (ctx.openAdd && can("books.create")) openBookWizardModal(null, container, ctx);
}

async function loadInitialData(force = false) {
  if (!force && state.books.length > 0 && state.authors.length > 0 && state.accessoriesLoaded) return;

  const [booksSnap, authorsSnap, accSnap, privateEmails] = await Promise.all([
    // من عنده تعديل/إنشاء بلا اطلاع: القواعد ترفض قائمة فيها مخفي،
    // فيُقرأ المنشور فقط بدل أن ينهار القسم كله (أمر أحمد 2026-12-23).
    getDocs(query(collection(db, "books"), orderBy("createdAt", "desc"), limit(PAGE_SIZE)))
      .catch(() => getDocs(query(collection(db, "books"), limit(PAGE_SIZE))))
      .catch(() => getDocs(query(collection(db, "books"), where("published", "==", true), limit(PAGE_SIZE)))),
    getDocs(query(collection(db, "authors"), limit(300))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "accessories"), limit(200))).catch((e) => warnLoadFailure(e)),
    fetchAuthorsPrivateViaBridge().catch(() => ({}))
  ]);

  state.books = booksSnap.docs.map((d) => normalizeBookToPublishTemplate({ id: d.id, ...d.data() }));
  state.lastBookDoc = booksSnap.docs[booksSnap.docs.length - 1] || null;
  state.hasMoreBooks = booksSnap.docs.length === PAGE_SIZE;

  state.authors = authorsSnap.docs
    .map((d) => ({ id: d.id, ...d.data(),
      linkedEmail: privateEmails[d.id] || d.data().linkedEmail || "",
      hasLinkedEmail: Boolean(privateEmails[d.id] || d.data().linkedEmail) ||
        d.data().hasLinkedEmail === true }))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  state.accessories = accSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  state.accessoriesLoaded = true;
  AppStore.cache.books = state.books;
  AppStore.cache.authors = state.authors;
}

async function loadMoreBooks(container, ctx) {
  if (!state.lastBookDoc) return;
  const snap = await getDocs(
    query(collection(db, "books"), orderBy("createdAt", "desc"), startAfter(state.lastBookDoc), limit(PAGE_SIZE))
  ).catch((e) => warnLoadFailure(e));

  const more = snap.docs.map((d) => normalizeBookToPublishTemplate({ id: d.id, ...d.data() }));
  state.books = [...state.books, ...more];
  state.lastBookDoc = snap.docs[snap.docs.length - 1] || null;
  state.hasMoreBooks = snap.docs.length === PAGE_SIZE;
  AppStore.cache.books = state.books;
  renderCurrent(container, ctx);
}

function renderCurrent(container, ctx) {
  closeBookSheet();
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
  const currency = AppStore.publicSettings.currency || "ج.م";
  ctx.setHeadingActions?.(can("books.create") ? `
    <button type="button" class="btn btn-primary btn-sm" id="btn-add-book-top">
      <i data-lucide="book-plus"></i>
      <span>إضافة كتاب</span>
    </button>
  ` : "");

  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.books.filter((b) => {
    if (state.categoryFilter !== "all" && b.categoryId !== state.categoryFilter && b.category !== state.categoryFilter) {
      return false;
    }
    if (!q) return true;
    return `${b.title || ""} ${allAuthorNames(b).join(" ")} ${b.category || ""} ${(b.tags || []).join(" ")}`.toLowerCase().includes(q);
  });

  container.innerHTML = `
    <div class="glass-card section-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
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

    <div class="glass-card bulk-bar">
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
      <div class="kontrol-books-grid">
        ${filtered.map((b) => {
          const av = AVAILABILITY_MODES[b.availability] || AVAILABILITY_MODES.both;
          const pst = PUBLISH_STATES[bookPublishState(b)];
          return `
            <article class="kontrol-book-card${state.selectedIds.has(b.id) ? " is-selected" : ""}" data-open-book="${escapeHtml(b.id)}" tabindex="0" role="button" aria-label="فتح بطاقة ${escapeHtml(b.title)}">
              <div class="kontrol-book-cover">
                ${safeUrl(b.coverUrl) ? `<img src="${escapeHtml(safeUrl(b.coverUrl))}" alt="${escapeHtml(b.title)}" loading="lazy" decoding="async" />`
                  : `<div class="kontrol-book-cover-empty"><i data-lucide="book-open"></i></div>`
                }
                <div class="kontrol-book-badges">
                  <span class="badge ${pst.cls}">${pst.label}</span>
                  <span class="badge ${av.cls}">${av.label}</span>
                </div>
                <label class="kontrol-book-select" title="تحديد الكتاب">
                  <input type="checkbox" data-select-book="${escapeHtml(b.id)}" ${state.selectedIds.has(b.id) ? "checked" : ""} aria-label="تحديد الكتاب" />
                </label>
              </div>
              <div class="kontrol-book-body">
                <div class="kontrol-book-title">${escapeHtml(b.title)}</div>
                <div class="kontrol-book-author">${buildAuthorCapsuleHtml(b, { records: state.authors, size: "sm" }) || "<span>بدون مؤلف</span>"}</div>
                <div class="kontrol-book-category">${escapeHtml(b.category || "غير مصنف")}</div>
                <div class="kontrol-book-footer">
                  <span class="kontrol-book-price">${bookPublishState(b) === "coming_soon" ? "قريبًا" : bookPublishState(b) === "preview_only" ? "للاطلاع فقط" : formatCurrency(b.paperPrice || 0, currency)}</span>
                  <button type="button" class="copy-chip kontrol-book-copy-id" data-copy-value="${escapeHtml(b.isbn || b.id)}" title="نسخ معرف الكتاب" aria-label="نسخ معرف الكتاب"><i data-lucide="copy"></i><span>نسخ معرف الكتاب</span></button>
                </div>
              </div>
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
    const open = () => {
      const book = state.books.find((b) => b.id === card.getAttribute("data-open-book"));
      if (book) openBookSheet(book, container, ctx);
    };
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    });
  });

  container.querySelectorAll(".kontrol-book-select").forEach((el) => {
    el.addEventListener("click", (e) => e.stopPropagation());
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
 * بطاقة الكتاب المنسدلة (أمر أحمد 2026-12-23): الضغط على كتاب في
 * المحتوى يفتح بطاقة أنيقة تنسدل لأعلى تظهر فيها المؤلفون كاملًا،
 * الرئيسي أولًا بوسمه وخلفيته، ومنها تُفتح صفحة الكتاب أو تعديله.
 * تُغلق بالسحب لأسفل أو الخلفية أو زر الإغلاق أو Escape.
 * ========================================================================== */

let bookSheetEl = null;

function closeBookSheet() {
  const backdrop = bookSheetEl;
  if (!backdrop) return;
  bookSheetEl = null;
  backdrop.classList.remove("is-open");
  document.removeEventListener("keydown", onBookSheetKeydown, true);
  setTimeout(() => backdrop.remove(), 400);
}

function onBookSheetKeydown(e) {
  if (e.key === "Escape") { e.preventDefault(); closeBookSheet(); }
}

function openBookSheet(book, container, ctx) {
  closeBookSheet();
  const currency = AppStore.publicSettings.currency || "ج.م";
  const av = AVAILABILITY_MODES[book.availability] || AVAILABILITY_MODES.both;
  const pst = PUBLISH_STATES[bookPublishState(book)];
  const authors = normalizeBookAuthors(book, state.authors);
  const priceLabel = bookPublishState(book) === "coming_soon" ? "قريبًا"
    : bookPublishState(book) === "preview_only" ? "للاطلاع فقط"
    : formatCurrency(book.paperPrice || 0, currency);

  const backdrop = document.createElement("div");
  backdrop.className = "book-sheet-backdrop";
  backdrop.innerHTML = `
    <section class="book-sheet" role="dialog" aria-modal="true" aria-label="بطاقة ${escapeHtml(book.title)}">
      <div class="book-sheet-handle" data-sheet-handle aria-hidden="true"></div>
      <div class="book-sheet-scroll">
        <div class="book-sheet-head">
          ${safeUrl(book.coverUrl)
            ? `<img class="book-sheet-cover" src="${escapeHtml(safeUrl(book.coverUrl))}" alt="غلاف ${escapeHtml(book.title)}" />`
            : `<div class="book-sheet-cover book-sheet-cover-empty"><i data-lucide="book-open"></i></div>`}
          <div class="book-sheet-head-main">
            <div class="book-sheet-badges">
              <span class="badge ${pst.cls}">${pst.label}</span>
              <span class="badge ${av.cls}">${av.label}</span>
              ${book.isFeatured ? `<span class="badge badge-brand">اختيار الإدارة</span>` : ""}
            </div>
            <h3 class="book-sheet-title">${escapeHtml(book.title)}</h3>
            <div class="book-sheet-meta">${escapeHtml(book.category || "غير مصنف")}${book.branchName ? ` ← ${escapeHtml(book.branchName)}` : ""}</div>
            <div class="book-sheet-price">${escapeHtml(priceLabel)}</div>
          </div>
          <button type="button" class="book-sheet-close" data-sheet-close aria-label="إغلاق البطاقة"><i data-lucide="x"></i></button>
        </div>

        <h4 class="book-sheet-authors-title">
          <i data-lucide="${authors.length > 1 ? "users" : "user"}"></i><span>${authors.length > 1 ? "المؤلفون" : "المؤلف"}</span>
          ${authors.length > 1 ? `<span class="book-sheet-authors-count tabular-nums">${authors.length}</span>` : ""}
        </h4>
        ${authors.length ? authors.map((a, i) => `
          <div class="book-sheet-author${i === 0 ? " is-primary" : ""}" style="background-image:url(&quot;${escapeHtml(authorBannerSrc(a))}&quot;)">
            <img class="book-sheet-author-avatar" src="${escapeHtml(authorAvatarSrc(a))}" alt="" loading="lazy" />
            <div class="book-sheet-author-main">
              <div class="book-sheet-author-name">
                <span>${escapeHtml(a.name)}</span>
                ${isVerifiedBookAuthor(a) ? `<span class="verified-crimson" title="مؤلف موثّق لدى الدار"><i data-lucide="badge-check"></i></span>` : ""}
              </div>
              <div class="book-sheet-author-role">${authors.length > 1 ? (i === 0 ? "المؤلف الرئيسي" : "مؤلف مشارك") : "مؤلف الكتاب"}</div>
            </div>
            ${i === 0 && authors.length > 1 ? `<span class="book-sheet-author-tag">الرئيسي</span>` : ""}
          </div>`).join("")
        : `<p class="text-muted">بدون مؤلف</p>`}

        ${book.description ? `<p class="book-sheet-desc">${escapeHtml(book.description)}</p>` : ""}
      </div>
      <div class="book-sheet-actions">
        <button type="button" class="btn btn-primary" data-sheet-open-page>
          <i data-lucide="book-open"></i><span>فتح صفحة الكتاب</span>
        </button>
        ${can("books.edit") ? `
        <button type="button" class="btn btn-ghost" data-sheet-edit>
          <i data-lucide="pencil"></i><span>تعديل</span>
        </button>` : ""}
      </div>
    </section>`;

  document.body.appendChild(backdrop);
  bookSheetEl = backdrop;
  refreshIcons(backdrop);
  requestAnimationFrame(() => requestAnimationFrame(() => backdrop.classList.add("is-open")));
  document.addEventListener("keydown", onBookSheetKeydown, true);

  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeBookSheet(); });
  backdrop.querySelector("[data-sheet-close]")?.addEventListener("click", closeBookSheet);
  backdrop.querySelector("[data-sheet-open-page]")?.addEventListener("click", () => {
    closeBookSheet();
    state.selectedId = book.id;
    renderCurrent(container, ctx);
  });
  backdrop.querySelector("[data-sheet-edit]")?.addEventListener("click", () => {
    closeBookSheet();
    openBookWizardModal(book, container, ctx);
  });

  // سحب المقبض لأسفل للإغلاق (تنسدل للأعلى وللأسفل كما طلب أحمد)
  const sheet = backdrop.querySelector(".book-sheet");
  const handle = backdrop.querySelector("[data-sheet-handle]");
  let startY = null, deltaY = 0;
  handle?.addEventListener("pointerdown", (e) => {
    startY = e.clientY; deltaY = 0;
    sheet.classList.add("is-dragging");
    handle.setPointerCapture?.(e.pointerId);
  });
  handle?.addEventListener("pointermove", (e) => {
    if (startY === null) return;
    deltaY = Math.max(0, e.clientY - startY);
    sheet.style.transform = `translateY(${deltaY}px)`;
  });
  const endDrag = () => {
    if (startY === null) return;
    startY = null;
    sheet.classList.remove("is-dragging");
    sheet.style.transform = "";
    if (deltaY > 90) closeBookSheet();
    deltaY = 0;
  };
  handle?.addEventListener("pointerup", endDrag);
  handle?.addEventListener("pointercancel", endDrag);

  backdrop.querySelector("[data-sheet-close]")?.focus?.();
}

/* ============================================================================
 * 2. الصفحة المستقلة الكاملة للكتاب داخل لوحة التحكم
 * ========================================================================== */

function renderBookDetailPage(container, book, ctx) {
  const currency = AppStore.publicSettings.currency || "ج.م";
  const av = AVAILABILITY_MODES[book.availability] || AVAILABILITY_MODES.both;

  ctx.setHeadingActions?.("");
  const bookDock = [
    {
      id: "back",
      label: "رجوع",
      icon: "arrow-right",
      onClick: () => {
        state.selectedId = null;
        renderCurrent(container, ctx);
      }
    }
  ];
  if (can("books.edit")) {
    bookDock.push({
      id: "edit",
      label: "تعديل",
      icon: "pencil",
      variant: "primary",
      onClick: () => openBookWizardModal(book, container, ctx)
    });
  }
  if (can("books.publish")) {
    bookDock.push({
      id: "toggle",
      label: bookPublishState(book) === "published" ? "إخفاء" : "نشر",
      icon: bookPublishState(book) === "published" ? "eye-off" : "eye",
      onClick: () => handleToggleBook(book, container, ctx)
    });
  }
  if (can("books.delete")) {
    bookDock.push({
      id: "delete",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: () => handleDeleteBook(book, container, ctx)
    });
  }
  ctx.setContextualDock?.(bookDock);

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
          <span class="badge ${PUBLISH_STATES[bookPublishState(book)].cls}">
            ${bookPublishState(book) === "published" ? "منشور بالموقع والتطبيق" : PUBLISH_STATES[bookPublishState(book)].label}
          </span>
          <span class="badge ${av.cls}">${av.label}</span>
          ${book.isFeatured ? `<span class="badge badge-brand">اختيار الإدارة</span>` : ""}
          ${book.isKids ? `<span class="badge badge-info">ملف الأطفال</span>` : ""}
          ${book.isFree ? `<span class="badge badge-success">مجاني بالتطبيق</span>` : ""}
        </div>

        <h3 style="font-size:1.4rem;">${escapeHtml(book.title)}</h3>
        <div>${buildAuthorCapsuleHtml(book, { records: state.authors, size: "lg" })}</div>
        <div class="bp-detail-authors">${bookAuthors(book).map((a) => {
          const full = state.authors.find((x) => x.id === a.id);
          return `<span class="bp-preview-author"><img src="${escapeHtml(authorAvatarSrc(full || a))}" alt="" loading="lazy" /><span>${escapeHtml(a.name)}</span>${authorVerified(full) ? `<span class="verified-crimson" title="مؤلف موثّق لدى الدار"><i data-lucide="badge-check"></i></span>` : ""}</span>`;
        }).join("") || `<span class="text-muted">بدون مؤلف</span>`}</div>
        ${book.createdBy || book.updatedBy ? `<div class="text-muted"><small>سجل التدقيق: ${book.createdBy ? `أنشأه ${escapeHtml(book.createdBy)}` : ""}${book.updatedBy ? ` • آخر تعديل بواسطة ${escapeHtml(book.updatedBy)}` : ""}</small></div>` : ""}
        <div class="text-muted">
          القسم: <strong>${escapeHtml(book.category || "غير مصنف")}</strong>
          ${book.branchName ? ` ← <strong>${escapeHtml(book.branchName)}</strong>` : ""}
        </div>
      </div>
    </section>

    <div class="detail-info-grid">
      <div class="info-tile">
        <small>السعر الورقي</small>
        <strong class="text-brand">${bookPublishState(book) === "coming_soon" ? "قريبًا — بلا سعر" : bookPublishState(book) === "preview_only" ? "للاطلاع فقط — ليس للبيع" : formatCurrency(book.paperPrice || 0, currency)}</strong>
      </div>
      <div class="info-tile">
        <small>السعر قبل الخصم</small>
        <strong>${book.oldPaperPrice ? formatCurrency(book.oldPaperPrice, currency) : "—"}</strong>
      </div>
      <div class="info-tile">
        <small>المخزون الورقي المعلن بحقل الكتاب</small>
        <strong>${safeNumber(book.paperStock)} نسخة</strong>
      </div>
      <div class="info-tile">
        <small>نسبة المعاينة في تطبيق SAAD</small>
        <strong>${book.isFree ? "100% (مجاني)" : `${safeNumber(book.previewPercent, 10)}%`}</strong>
      </div>
      <div class="info-tile">
        <small>ملف النسخة الرقمية</small>
        <strong id="bk-detail-ebook-status">${book.ebookKey ? "مرفوع بالخزنة المحمية" : "جارٍ التحقق…"}</strong>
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

  // حالة الملف الرقمي من الخاص عند الجسر؛ قيمة book القديمة رجوع احتياطي فقط
  fetchBookPrivateViaBridge(book.id)
    .then((priv) => {
      const el = document.getElementById("bk-detail-ebook-status");
      if (el) el.textContent = (priv?.ebookKey || book.ebookKey) ? "مرفوع بالخزنة المحمية" : "غير مرفوع";
    })
    .catch(() => {
      const el = document.getElementById("bk-detail-ebook-status");
      if (el) el.textContent = book.ebookKey ? "مرفوع بالخزنة المحمية" : "غير مرفوع";
    });
}

/* ============================================================================
 * 3. صفحة نشر كتاب كاملة (أمر أحمد 2026-12-23)
 * شاشة واحدة بثلاث طبقات: نشر سريع (غلاف + اسم + مؤلفون فقط إلزاميًا)،
 * ثم إعدادات الكتاب، ثم إعدادات متقدمة. حالات: منشور/قريبًا/للاطلاع
 * فقط/مسودة. مؤلفون متعددون بتوافق رجعي: authorId/authorName = الأول.
 * ========================================================================== */

const PUBLISH_STATES = {
  published: { label: "منشور", cls: "badge-success", icon: "globe" },
  coming_soon: { label: "قريبًا", cls: "badge-warning", icon: "clock" },
  preview_only: { label: "للاطلاع فقط", cls: "badge-info", icon: "eye" },
  draft: { label: "مسودة", cls: "badge-danger", icon: "file-pen" }
};

/** حالة نشر الكتاب؛ الكتب القديمة بلا publishState تُشتق من published. */
function bookPublishState(book) {
  if (book?.publishState && PUBLISH_STATES[book.publishState]) return book.publishState;
  return book?.published === false ? "draft" : "published";
}

/** مؤلفو الكتاب مرتبين (الأول رئيسي)؛ القديم بمؤلف واحد يصبح أول القائمة. */
function bookAuthors(book) {
  if (Array.isArray(book?.authors) && book.authors.length) {
    return book.authors.filter((a) => a?.id && a?.name).map((a) => ({ id: a.id, name: a.name }));
  }
  if (book?.authorId || book?.authorName) return [{ id: book.authorId || "", name: book.authorName || "" }];
  return [];
}

/**
 * احتكام تلقائي لقالب النشر الجديد (أمر أحمد 2026-12-23): كل كتاب قائم
 * يُطبَّع عند التحميل إلى شكل صفحة النشر كاملًا بكل بياناته كأنه نُشر
 * بهذا القالب — حالة نشر مشتقة، مؤلفون متعددون والرئيسي أولهم،
 * وحقول ناقصة بقيم القالب الافتراضية. لا يمسّ بيانات حقيقية موجودة،
 * ولا يكتب في القاعدة؛ نحن نعدّل البيانات فقط، والحفظ يكتب القالب.
 */
function normalizeBookToPublishTemplate(book) {
  if (!book || typeof book !== "object") return book;
  const authors = bookAuthors(book);
  const primary = authors[0] || { id: "", name: "" };
  const publishState = bookPublishState(book);
  const noPrice = publishState === "coming_soon" || publishState === "preview_only";
  const num = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const str = (v) => (typeof v === "string" ? v : "");
  const year = Number(book.publishYear);
  return {
    ...book,
    title: str(book.title),
    authors,
    // مجموعة المؤلفين خيار اختياري؛ القائم بأكثر من مؤلف يبقى مجموعة
    multiAuthor: book.multiAuthor === true || authors.length > 1,
    authorId: primary.id || str(book.authorId),
    authorName: primary.name || str(book.authorName),
    categoryId: str(book.categoryId),
    category: str(book.category),
    branchId: str(book.branchId),
    branchName: str(book.branchName),
    tags: Array.isArray(book.tags) ? book.tags.filter((t) => typeof t === "string" && t.trim()) : [],
    description: str(book.description),
    availability: AVAILABILITY_MODES[book.availability] ? book.availability : "both",
    paperPrice: noPrice ? 0 : num(book.paperPrice),
    oldPaperPrice: noPrice || book.oldPaperPrice == null ? null : (num(book.oldPaperPrice, null) || null),
    paperStock: Math.floor(num(book.paperStock)),
    previewPercent: Math.min(100, num(book.previewPercent, 10)),
    pagesCount: book.pagesCount == null ? null : (Math.floor(num(book.pagesCount)) || null),
    publishYear: Number.isInteger(year) && year >= 1000 ? year : new Date().getFullYear(),
    isbn: str(book.isbn),
    coverUrl: str(book.coverUrl),
    coverKey: str(book.coverKey),
    backCoverUrl: str(book.backCoverUrl),
    backCoverKey: str(book.backCoverKey),
    publishState,
    published: publishState !== "draft",
    isFeatured: book.isFeatured === true,
    isKids: book.isKids === true,
    isFree: book.isFree === true,
    viewsCount: num(book.viewsCount),
    readsCount: num(book.readsCount),
    favoritesCount: num(book.favoritesCount),
    ratingSum: num(book.ratingSum),
    ratingCount: num(book.ratingCount),
    ratingAvg: num(book.ratingAvg),
    createdBy: str(book.createdBy),
    updatedBy: str(book.updatedBy)
  };
}

function authorVerified(author) {
  return author?.isVerified === true &&
    (String(author.linkedEmail || "").trim() !== "" || author.hasLinkedEmail === true);
}

function openBookWizardModal(book, container, ctx) {
  renderBookPublishPage(book, container, ctx);
}

function renderBookPublishPage(book, container, ctx) {
  const isEdit = Boolean(book);
  const draftKey = isEdit ? `book_edit_${book.id}` : "book_new";
  const currency = AppStore.publicSettings.currency || "ج.م";
  const canPublish = can("books.publish");
  const canCreateAuthor = can("authors.create");

  let coverUrl = book?.coverUrl || "";
  let coverKey = book?.coverKey || "";
  let backCoverUrl = book?.backCoverUrl || "";
  let backCoverKey = book?.backCoverKey || "";
  const legacyEbookKey = book?.ebookKey || "";
  const legacyAuthorEmail = book?.authorEmail || "";
  let ebookKey = legacyEbookKey;
  let originalEbookKey = legacyEbookKey;
  let privateLoadFailed = false;
  let persistedBookId = isEdit ? book.id : "";

  // المؤلفون المختارون مرتبين؛ الأول رئيسي وبريده لخاص الكتاب عند الجسر
  let selectedAuthors = bookAuthors(book).map((a) => {
    const full = state.authors.find((x) => x.id === a.id);
    return {
      id: a.id,
      name: a.name,
      email: full?.linkedEmail || (a.id === book?.authorId ? legacyAuthorEmail : ""),
      avatarUrl: full?.avatarUrl || "",
      bannerUrl: full?.bannerUrl || "",
      isVerified: full?.isVerified === true,
      hasLinkedEmail: full?.hasLinkedEmail === true || Boolean(full?.linkedEmail)
    };
  });
  // الأصل مؤلف واحد؛ «كتاب مجموعة مؤلفين» خيار من الإعدادات المتقدمة،
  // وكتاب قائم بأكثر من مؤلف يفتح مفعّلًا حتى لا ينكسر.
  let multiAuthor = book?.multiAuthor === true || selectedAuthors.length > 1;
  let selectedTags = Array.isArray(book?.tags) ? [...book.tags] : [];
  let publishState = bookPublishState(book);
  // بلا صلاحية نشر: لا يظهر خيار «منشور» أصلًا (قاعدة أحمد)،
  // وكتاب منشور قائم يبقى على حالته دون أن تُعرض الكبسولات.
  const stateLocked = isEdit && publishState === "published" && !canPublish;
  if (!isEdit && !canPublish) publishState = "draft";

  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([{
    id: "back",
    label: "رجوع",
    icon: "arrow-right",
    onClick: () => renderCurrent(container, ctx)
  }]);

  const stateCapsules = Object.entries(PUBLISH_STATES)
    .filter(([key]) => key !== "published" || canPublish)
    .map(([key, v]) => `
      <button type="button" class="bp-state-pill${publishState === key ? " active" : ""}" data-bp-state="${key}" aria-pressed="${publishState === key}">
        <i data-lucide="${v.icon}"></i><span>${v.label}</span>
      </button>`).join("");

  container.innerHTML = `
  <div class="bp-page" id="book-publish-form">
    <header class="bp-head">
      <h3>${isEdit ? `تعديل كتاب: ${escapeHtml(book.title)}` : "نشر كتاب جديد"}</h3>
      <p>الغلاف واسم الكتاب والمؤلف فقط إلزامية — انشر الآن وأكمل الباقي متى شئت.</p>
    </header>

    <div class="bp-layout">
      <div class="bp-main">
        <!-- الطبقة 0: النشر السريع -->
        <section class="glass-card bp-card" aria-label="النشر السريع">
          <div class="bp-quick">
            <div class="bp-cover-col">
              <button type="button" id="bp-cover-drop" class="bp-cover-drop${safeUrl(coverUrl) ? " has-cover" : ""}" aria-label="رفع غلاف الكتاب">
                ${safeUrl(coverUrl)
                  ? `<img id="bk-cover-prev" src="${escapeHtml(safeUrl(coverUrl))}" alt="غلاف الكتاب" />`
                  : `<span class="bp-cover-empty"><i data-lucide="image-plus"></i><strong>غلاف الكتاب *</strong><small>اضغط أو اسحب الصورة هنا</small></span>`}
              </button>
              <input type="file" id="bk-cover-file" accept="image/*" class="hidden" />
              <div class="bp-cover-actions">
                <button type="button" class="btn btn-ghost btn-sm" id="btn-bp-cover-replace"><i data-lucide="replace"></i><span>${safeUrl(coverUrl) ? "استبدال الغلاف" : "رفع الغلاف"}</span></button>
                <button type="button" class="btn btn-ghost btn-sm ${safeUrl(coverUrl) ? "" : "hidden"}" id="btn-bp-cover-remove"><i data-lucide="trash-2"></i><span>إزالة</span></button>
              </div>
              <div id="bk-cover-prog-wrap" class="hidden">
                <div class="progress-track"><div id="bk-cover-prog" class="progress-fill"></div></div>
                <small id="bk-cover-prog-txt" class="form-hint"></small>
              </div>
            </div>

            <div class="bp-quick-fields">
              <div class="form-group">
                <label class="form-label" for="bk-title">اسم الكتاب *</label>
                <input type="text" id="bk-title" class="form-control bp-title-input" value="${escapeHtml(book?.title || "")}" placeholder="مثال: رواية يمنستان" autocomplete="off" />
              </div>

              <div class="form-group">
                <label class="form-label" for="bk-author-search"><span id="bp-author-label">المؤلف *</span> <small class="form-hint" id="bp-author-hint"></small></label>
                <div id="bp-author-chips" class="bp-author-chips"></div>
                <div class="input-with-action">
                  <div style="position:relative;flex:1 1 0%;min-width:0;">
                    <input type="text" id="bk-author-search" class="form-control" placeholder="ابحث عن مؤلف الكتاب..." autocomplete="off" />
                    <div id="bk-author-dropdown" class="smart-dropdown hidden"></div>
                  </div>
                  ${canCreateAuthor ? `
                  <button type="button" id="btn-quick-author" class="btn btn-primary btn-sm" title="إنشاء مؤلف جديد وربطه فورًا">
                    <i data-lucide="user-plus"></i><span>مؤلف جديد</span>
                  </button>` : ""}
                </div>
                <small class="form-hint">${canCreateAuthor
                  ? "المؤلف غير الموجود أنشئه من هنا فيرتبط بالكتاب فورًا دون مغادرة الصفحة."
                  : "اختر من المؤلفين المسجلين؛ إنشاء مؤلف جديد يحتاج صلاحية المؤلفين."}</small>
              </div>

              <div class="form-group">
                <label class="form-label">حالة النشر</label>
                ${stateLocked
                  ? `<p class="form-hint">هذا الكتاب منشور؛ تغيير حالة نشره يحتاج صلاحية النشر، وتبقى حالته كما هي.</p>`
                  : `<div class="bp-state-row" role="group" aria-label="حالة النشر">${stateCapsules}</div>
                     <small class="form-hint" id="bp-state-hint"></small>`}
              </div>

              <ul class="bp-checklist" id="bp-checklist" aria-live="polite"></ul>
            </div>
          </div>
        </section>

        <!-- الطبقة 1: إعدادات الكتاب -->
        <details class="glass-card bp-card bp-layer" id="bp-layer-settings">
          <summary><i data-lucide="settings-2"></i><span>إعدادات الكتاب</span><small>بيانات إضافية اختيارية تكمل الكتاب</small><i data-lucide="chevron-down" class="bp-layer-chevron"></i></summary>
          <div class="form-grid bp-layer-body">
            <div class="form-group">
              <label class="form-label">القسم الرئيسي</label>
              <div class="input-with-action">
                <select id="bk-category-select" class="form-control">
                  <option value="">— اختر قسماً —</option>
                  ${AppStore.categories.map((c) => `
                    <option value="${escapeHtml(c.id)}" ${(book?.categoryId === c.id || book?.category === c.name) ? "selected" : ""}>${escapeHtml(c.name)}</option>
                  `).join("")}
                </select>
                <button type="button" id="btn-quick-category" class="btn btn-ghost btn-sm" title="إنشاء قسم جديد"><i data-lucide="plus"></i></button>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">الفرع التابع للقسم (اختياري)</label>
              <select id="bk-branch-select" class="form-control"><option value="">— بدون فرع —</option></select>
            </div>
            <div class="form-group full-span">
              <label class="form-label">الهاشتاجات</label>
              <div class="input-with-action">
                <div style="position:relative;flex:1 1 0%;min-width:0;">
                  <input type="text" id="bk-tag-input" class="form-control" placeholder="اكتب هاشتاجاً لاختياره أو اضغط إضافة..." autocomplete="off" />
                  <div id="bk-tag-dropdown" class="smart-dropdown hidden"></div>
                </div>
                <button type="button" id="btn-add-tag-chip" class="btn btn-ghost btn-sm"><i data-lucide="plus"></i><span>إضافة</span></button>
              </div>
              <div id="bk-tags-chips" class="tags-chips-box"></div>
            </div>
            <div class="form-group full-span">
              <label class="form-label">نبذة الكتاب</label>
              <textarea id="bk-desc" class="form-control" placeholder="اكتب وصفاً شيقاً يظهر في صفحة الكتاب...">${escapeHtml(book?.description || "")}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">حالة توفر الكتاب</label>
              <select id="bk-availability" class="form-control">
                ${Object.entries(AVAILABILITY_MODES).map(([k, v]) => `
                  <option value="${k}" ${(book?.availability || "both") === k ? "selected" : ""}>${v.label}</option>
                `).join("")}
              </select>
            </div>
            <div class="form-group bp-price-field">
              <label class="form-label">سعر النسخة الورقية</label>
              <input type="number" step="0.01" min="0" id="bk-price" class="form-control" value="${book?.paperPrice == null ? "" : safeNumber(book.paperPrice)}" placeholder="0.00" />
            </div>
            <div class="form-group bp-price-field">
              <label class="form-label">السعر قبل الخصم (اختياري)</label>
              <input type="number" step="0.01" min="0" id="bk-old-price" class="form-control" value="${book?.oldPaperPrice == null ? "" : safeNumber(book.oldPaperPrice)}" />
            </div>
            <div class="form-group bp-price-field">
              <label class="form-label">المخزون الورقي المعلن</label>
              <input type="number" min="0" id="bk-stock" class="form-control" value="${book?.paperStock == null ? "" : safeNumber(book.paperStock)}" placeholder="العدد المتاح" />
              <small class="form-hint">العدد الفعلي المتاح للبيع؛ الجرد الدقيق من وحدة المخزون.</small>
            </div>
            <div class="form-group">
              <label class="form-label">عدد الصفحات</label>
              <input type="number" min="0" id="bk-pages" class="form-control" value="${book?.pagesCount == null ? "" : safeNumber(book.pagesCount)}" />
            </div>
            <div class="form-group">
              <label class="form-label">سنة الإصدار</label>
              <input type="number" id="bk-year" class="form-control" value="${safeNumber(book?.publishYear, new Date().getFullYear())}" />
            </div>
            <div class="form-group">
              <label class="form-label">ISBN (اختياري)</label>
              <input type="text" id="bk-isbn" class="form-control ltr-text" value="${escapeHtml(book?.isbn || "")}" />
            </div>
          </div>
        </details>

        <!-- الطبقة 2: إعدادات متقدمة -->
        <details class="glass-card bp-card bp-layer" id="bp-layer-advanced">
          <summary><i data-lucide="sparkles"></i><span>إعدادات متقدمة</span><small>تنقل الكتاب إلى تجربة احترافية</small><i data-lucide="chevron-down" class="bp-layer-chevron"></i></summary>
          <div class="form-grid bp-layer-body">
            <div class="form-group full-span">
              <label class="check-pill"><input type="checkbox" id="bk-multi-author" ${multiAuthor ? "checked" : ""} /><span>كتاب مجموعة مؤلفين</span></label>
              <small class="form-hint" id="bp-multi-hint">الأصل مؤلف واحد لكتابه. فعّل هذا الخيار النادر فقط إن كان الكتاب لمجموعة مؤلفين، فتضيف مؤلفين مشاركين من حقل المؤلف أعلى الصفحة — الأول هو الرئيسي ويظهر «وآخرون» في الكنترول والموقع.</small>
            </div>
            <div class="form-group full-span">
              <label class="form-label">الغلاف الخلفي (اختياري — تدوير 360°)</label>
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
              <label class="form-label">ملف الكتاب الرقمي المحمي (PDF أو EPUB لتطبيق SAAD فقط)</label>
              <div class="upload-box">
                <input type="file" id="bk-ebook-file" accept=".pdf,.epub,application/pdf,application/epub+zip" class="form-control" />
                <small id="bk-ebook-txt" class="form-hint">${ebookKey ? `الملف الحالي: ${escapeHtml(ebookKey)}` : (isEdit ? "جارٍ التحقق من الملف الرقمي الحالي…" : "لم يتم رفع ملف رقمي بعد.")}</small>
                <div id="bk-ebook-prog-wrap" class="hidden">
                  <div class="progress-track"><div id="bk-ebook-prog" class="progress-fill"></div></div>
                  <small id="bk-ebook-prog-txt" class="form-hint"></small>
                </div>
              </div>
              <p class="bp-warn hidden" id="bp-ebook-warn"><i data-lucide="triangle-alert"></i><span>تنبيه: بلا ملف رقمي سيظهر الكتاب في تطبيق SAAD غير قابل للقراءة.</span></p>
            </div>
            <div class="form-group">
              <label class="form-label">نسبة المعاينة المجانية في SAAD (%)</label>
              <input type="number" min="0" max="100" id="bk-preview-pct" class="form-control" value="${safeNumber(book?.previewPercent, 10)}" />
              <small class="form-hint">الافتراضي 10% داخل التطبيق فقط.</small>
            </div>
            <div class="form-group full-span">
              <div class="check-grid">
                <label class="check-pill"><input type="checkbox" id="bk-featured" ${book?.isFeatured ? "checked" : ""} /><span>كتاب بارز ومختار</span></label>
                <label class="check-pill"><input type="checkbox" id="bk-kids" ${book?.isKids ? "checked" : ""} /><span>مناسب لملف الأطفال</span></label>
                <label class="check-pill"><input type="checkbox" id="bk-free" ${book?.isFree ? "checked" : ""} /><span>مجاني بالكامل في التطبيق</span></label>
              </div>
            </div>
          </div>
        </details>
      </div>

      <aside class="bp-preview-col" aria-label="معاينة حية">
        <button type="button" class="btn btn-ghost btn-sm bp-preview-toggle" id="btn-bp-preview-toggle" aria-expanded="false">
          <i data-lucide="eye"></i><span>معاينة كما سيظهر</span>
        </button>
        <div class="glass-card bp-preview" id="bp-preview">
          <small class="bp-preview-label">معاينة حية — كما سيظهر في المتجر والتطبيق</small>
          <div class="bp-preview-cover" id="bp-preview-cover">
            ${safeUrl(coverUrl) ? `<img src="${escapeHtml(safeUrl(coverUrl))}" alt="" />` : `<i data-lucide="book-open"></i>`}
          </div>
          <div class="bp-preview-badges" id="bp-preview-badges"></div>
          <strong class="bp-preview-title" id="bp-preview-title">${escapeHtml(book?.title || "اسم الكتاب")}</strong>
          <div class="bp-preview-authors" id="bp-preview-authors"></div>
          <div class="bp-preview-meta" id="bp-preview-meta"></div>
        </div>
      </aside>
    </div>

    <div class="bp-action-bar">
      <button type="button" class="btn btn-ghost bp-draft-btn" id="btn-bk-draft">
        <i data-lucide="file-pen"></i><span>حفظ مسودة</span>
      </button>
      <button type="button" class="btn btn-primary bp-save-btn" id="btn-bk-save">
        <i data-lucide="rocket"></i><span id="btn-bk-save-label">نشر الكتاب</span>
      </button>
    </div>
  </div>`;

  refreshIcons(container);
  bindFormDraft(draftKey, document.getElementById("book-publish-form"));

  const $ = (id) => document.getElementById(id);
  const titleInput = $("bk-title");

  /* ---------- المعاينة الحية وقائمة التحقق ---------- */
  const STATE_HINTS = {
    published: "يظهر في المتجر والتطبيق ويُباع بسعره.",
    coming_soon: "يظهر للجمهور «قريبًا» بلا سعر وبلا شراء حتى تنشره.",
    preview_only: "يظهر للاطلاع فقط، ليس للبيع ولا بسعر.",
    draft: "مسودة داخلية لا يراها الجمهور، أكملها وانشرها متى شئت."
  };

  const missingItems = () => {
    const missing = [];
    if (!safeUrl(coverUrl)) missing.push("غلاف الكتاب");
    if (!titleInput.value.trim()) missing.push("اسم الكتاب");
    if (!selectedAuthors.length) missing.push("مؤلف واحد على الأقل");
    return missing;
  };

  const renderPreview = () => {
    const st = PUBLISH_STATES[publishState];
    const price = safeNumber($("bk-price")?.value, NaN);
    $("bp-preview-cover").innerHTML = safeUrl(coverUrl)
      ? `<img src="${escapeHtml(safeUrl(coverUrl))}" alt="" />`
      : `<i data-lucide="book-open"></i>`;
    $("bp-preview-title").textContent = titleInput.value.trim() || "اسم الكتاب";
    $("bp-preview-badges").innerHTML =
      `<span class="badge ${st.cls}">${st.label}</span>` +
      ($("bk-featured")?.checked ? `<span class="badge badge-brand">اختيار الإدارة</span>` : "") +
      ($("bk-free")?.checked ? `<span class="badge badge-success">مجاني بالتطبيق</span>` : "");
    $("bp-preview-authors").innerHTML = selectedAuthors.length
      ? buildAuthorCapsuleHtml(selectedAuthors, { size: "md" })
      : `<span class="text-muted">بدون مؤلف بعد</span>`;
    const catName = AppStore.categories.find((c) => c.id === $("bk-category-select")?.value)?.name || "";
    const priceText = publishState === "coming_soon" ? "قريبًا — بلا سعر"
      : publishState === "preview_only" ? "للاطلاع فقط — ليس للبيع"
      : Number.isFinite(price) && price > 0 ? formatCurrency(price, currency) : "بلا سعر بعد";
    $("bp-preview-meta").textContent = [catName, priceText].filter(Boolean).join(" • ");

    const items = [
      ["غلاف الكتاب", Boolean(safeUrl(coverUrl))],
      ["اسم الكتاب", Boolean(titleInput.value.trim())],
      ["مؤلف واحد على الأقل", selectedAuthors.length > 0]
    ];
    $("bp-checklist").innerHTML = items.map(([label, ok]) => `
      <li class="${ok ? "is-done" : ""}"><i data-lucide="${ok ? "circle-check" : "circle"}"></i><span>${label}</span></li>`).join("");

    const hint = $("bp-state-hint");
    if (hint) hint.textContent = STATE_HINTS[publishState];
    const label = $("btn-bk-save-label");
    label.textContent = isEdit
      ? (publishState === "published" ? "حفظ ونشر" : `حفظ (${st.label})`)
      : (publishState === "published" ? "نشر الكتاب" : publishState === "draft" ? "حفظ مسودة" : `حفظ (${st.label})`);
    $("btn-bk-draft").classList.toggle("hidden", publishState === "draft");

    // «قريبًا / للاطلاع فقط» بلا سعر: تُخفى حقول السعر والمخزون
    const hidePrice = publishState === "coming_soon" || publishState === "preview_only";
    container.querySelectorAll(".bp-price-field").forEach((el) => el.classList.toggle("hidden", hidePrice));

    const availability = $("bk-availability")?.value || "both";
    const ebookWarn = $("bp-ebook-warn");
    if (ebookWarn) {
      ebookWarn.classList.toggle("hidden",
        !(publishState === "published" && availability !== "paper_only" && !ebookKey));
    }
    refreshIcons(container);
  };

  /* ---------- المؤلفون المتعددون ---------- */
  const renderAuthorChips = () => {
    const box = $("bp-author-chips");
    box.innerHTML = selectedAuthors.map((a, i) => `
      <span class="bp-author-chip" ${multiAuthor ? `draggable="true" data-author-chip="${i}" title="اسحب للترتيب — الأول هو الرئيسي"` : ""}>
        <img src="${escapeHtml(authorAvatarSrc(a))}" alt="" loading="lazy" />
        <span class="bp-author-chip-name">${escapeHtml(a.name)}</span>
        ${authorVerified(a) ? `<span class="verified-crimson" title="مؤلف موثّق لدى الدار"><i data-lucide="badge-check"></i></span>` : ""}
        ${multiAuthor && i === 0 ? `<small class="bp-author-main">الرئيسي</small>` : multiAuthor ? `
          <button type="button" data-author-up="${i}" aria-label="تقديم ${escapeHtml(a.name)}" title="تقديم"><i data-lucide="chevron-right"></i></button>` : ""}
        <button type="button" data-author-rm="${i}" aria-label="إزالة ${escapeHtml(a.name)}" title="إزالة"><i data-lucide="x"></i></button>
      </span>`).join("");
    box.querySelectorAll("[data-author-rm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedAuthors.splice(Number(btn.getAttribute("data-author-rm")), 1);
        syncAuthorMode();
      });
    });
    box.querySelectorAll("[data-author-up]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.getAttribute("data-author-up"));
        [selectedAuthors[i - 1], selectedAuthors[i]] = [selectedAuthors[i], selectedAuthors[i - 1]];
        renderAuthorChips();
        renderPreview();
      });
    });
    box.querySelectorAll("[data-author-chip]").forEach((chip) => {
      chip.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", chip.getAttribute("data-author-chip"));
        chip.classList.add("is-dragging");
      });
      chip.addEventListener("dragend", () => chip.classList.remove("is-dragging"));
      chip.addEventListener("dragover", (e) => e.preventDefault());
      chip.addEventListener("drop", (e) => {
        e.preventDefault();
        const from = Number(e.dataTransfer.getData("text/plain"));
        const to = Number(chip.getAttribute("data-author-chip"));
        if (!Number.isInteger(from) || from === to) return;
        const [moved] = selectedAuthors.splice(from, 1);
        selectedAuthors.splice(to, 0, moved);
        renderAuthorChips();
        renderPreview();
      });
    });
    refreshIcons(box);
  };

  /* وضع المؤلف: الأصل واحد، والمجموعة خيار من الإعدادات المتقدمة */
  const syncAuthorMode = () => {
    const search = $("bk-author-search");
    const lockedSingle = !multiAuthor && selectedAuthors.length >= 1;
    $("bp-author-label").textContent = multiAuthor ? "المؤلفون *" : "المؤلف *";
    $("bp-author-hint").textContent = multiAuthor
      ? "أضف مؤلفًا ثم مؤلفًا — الأول هو الرئيسي"
      : lockedSingle
        ? "مؤلف واحد — لإضافة مشاركين فعّل «كتاب مجموعة مؤلفين» من الإعدادات المتقدمة"
        : "مؤلف الكتاب الواحد";
    search.placeholder = multiAuthor ? "ابحث عن مؤلف لإضافته..." : "ابحث عن مؤلف الكتاب...";
    search.disabled = lockedSingle;
    const quickBtn = $("btn-quick-author");
    if (quickBtn) quickBtn.disabled = lockedSingle;
    const toggle = $("bk-multi-author");
    if (toggle) toggle.checked = multiAuthor;
    renderAuthorChips();
    renderPreview();
  };

  $("bk-multi-author")?.addEventListener("change", (e) => {
    if (!e.target.checked && selectedAuthors.length > 1) {
      e.target.checked = true;
      return showToast("هذا كتاب مجموعة مؤلفين وفيه مؤلفون مشاركون — أزل المشاركين أولًا إن أردت إرجاعه لمؤلف واحد، حتى لا يضيع أحد.", "warning");
    }
    multiAuthor = e.target.checked;
    syncAuthorMode();
    if (multiAuthor) {
      showToast("فُعّل «كتاب مجموعة مؤلفين» — أضف المؤلفين المشاركين من حقل المؤلفين أعلى الصفحة، والأول هو الرئيسي.", "success");
    }
  });

  const addAuthor = (author) => {
    if (!multiAuthor && selectedAuthors.length >= 1) {
      return showToast("الأصل مؤلف واحد لهذا الكتاب — فعّل «كتاب مجموعة مؤلفين» من الإعدادات المتقدمة لإضافة مؤلفين مشاركين.", "warning");
    }
    if (selectedAuthors.some((a) => a.id === author.id)) {
      return showToast(`المؤلف «${author.name}» مضاف أصلًا.`, "warning");
    }
    selectedAuthors.push({
      id: author.id,
      name: author.name,
      email: author.linkedEmail || "",
      avatarUrl: author.avatarUrl || "",
      isVerified: author.isVerified === true,
      hasLinkedEmail: author.hasLinkedEmail === true || Boolean(author.linkedEmail)
    });
    $("bk-author-search").value = "";
    renderAuthorChips();
    renderPreview();
  };

  attachSmartSearch({
    inputEl: $("bk-author-search"),
    dropdownEl: $("bk-author-dropdown"),
    getItems: () => state.authors
      .filter((a) => !selectedAuthors.some((s) => s.id === a.id))
      .map((a) => ({
        title: a.name,
        subtitle: authorVerified(a) ? "مؤلف موثّق لدى الدار" : "مؤلف مسجل — اضغط لإضافته",
        image: authorAvatarSrc(a),
        raw: a
      })),
    onSelect: (chosen) => addAuthor(chosen.raw),
    emptyText: canCreateAuthor ? "المؤلف غير مسجل — اضغط «مؤلف جديد» لإنشائه وربطه فوراً" : "المؤلف غير مسجل"
  });

  $("btn-quick-author")?.addEventListener("click", () => {
    if (!canCreateAuthor) return showToast("إنشاء مؤلف جديد يتطلب صلاحية authors.create.", "warning");
    openQuickAuthorSubModal($("bk-author-search").value.trim(), (newAuthor) => {
      state.authors.unshift(newAuthor);
      addAuthor(newAuthor);
      showToast(`أُنشئ المؤلف «${newAuthor.name}» ورُبط بالكتاب.`, "success");
    });
  });

  /* ---------- حالة النشر ---------- */
  container.querySelectorAll("[data-bp-state]").forEach((pill) => {
    pill.addEventListener("click", () => {
      publishState = pill.getAttribute("data-bp-state");
      container.querySelectorAll("[data-bp-state]").forEach((p) => {
        const active = p.getAttribute("data-bp-state") === publishState;
        p.classList.toggle("active", active);
        p.setAttribute("aria-pressed", String(active));
      });
      renderPreview();
    });
  });

  /* ---------- الغلاف: ضغط/سحب/استبدال/إزالة ---------- */
  const coverDrop = $("bp-cover-drop");
  const coverFile = $("bk-cover-file");
  const syncCoverUi = () => {
    coverDrop.classList.toggle("has-cover", Boolean(safeUrl(coverUrl)));
    coverDrop.innerHTML = safeUrl(coverUrl)
      ? `<img id="bk-cover-prev" src="${escapeHtml(safeUrl(coverUrl))}" alt="غلاف الكتاب" />`
      : `<span class="bp-cover-empty"><i data-lucide="image-plus"></i><strong>غلاف الكتاب *</strong><small>اضغط أو اسحب الصورة هنا</small></span>`;
    $("btn-bp-cover-replace").querySelector("span").textContent = safeUrl(coverUrl) ? "استبدال الغلاف" : "رفع الغلاف";
    $("btn-bp-cover-remove").classList.toggle("hidden", !safeUrl(coverUrl));
    refreshIcons(container);
    renderPreview();
  };
  const uploadCover = async (file) => {
    if (!file) return;
    const wrap = $("bk-cover-prog-wrap");
    const fill = $("bk-cover-prog");
    const txt = $("bk-cover-prog-txt");
    wrap.classList.remove("hidden");
    try {
      const res = await uploadToBridge(file, "public/covers", {
        oldKey: coverKey && coverKey !== (book?.coverKey || "") ? coverKey : "",
        onProgress: (p) => { fill.style.width = `${p}%`; txt.textContent = `${p}%`; }
      });
      if (coverKey && coverKey !== book?.coverKey && coverKey !== res.key) deleteFromBridge(coverKey).catch(() => {});
      coverUrl = safeUrl(res.url);
      coverKey = res.key;
      txt.textContent = "تم رفع الغلاف.";
      syncCoverUi();
    } catch (err) {
      txt.textContent = err.message;
      showToast(err.message, "danger");
    }
  };
  coverDrop.addEventListener("click", () => coverFile.click());
  $("btn-bp-cover-replace").addEventListener("click", () => coverFile.click());
  coverFile.addEventListener("change", (e) => uploadCover(e.target.files?.[0]));
  coverDrop.addEventListener("dragover", (e) => { e.preventDefault(); coverDrop.classList.add("is-dragover"); });
  coverDrop.addEventListener("dragleave", () => coverDrop.classList.remove("is-dragover"));
  coverDrop.addEventListener("drop", (e) => {
    e.preventDefault();
    coverDrop.classList.remove("is-dragover");
    uploadCover(e.dataTransfer.files?.[0]);
  });
  $("btn-bp-cover-remove").addEventListener("click", () => {
    coverUrl = "";
    coverKey = "";
    coverFile.value = "";
    syncCoverUi();
  });

  /* ---------- القسم والفرع والهاشتاجات ---------- */
  const catSelect = $("bk-category-select");
  const branchSelect = $("bk-branch-select");
  const syncBranches = () => {
    const cat = AppStore.categories.find((c) => c.id === catSelect.value);
    branchSelect.innerHTML = `<option value="">— بدون فرع —</option>` + (cat?.branches || []).map((br) => `
      <option value="${escapeHtml(br.id)}" ${(book?.branchId === br.id) ? "selected" : ""}>${escapeHtml(br.name)}</option>
    `).join("");
  };
  syncBranches();
  catSelect.addEventListener("change", () => { syncBranches(); renderPreview(); });

  $("btn-quick-category").addEventListener("click", () => {
    if (!can("categories.create")) return showToast("إنشاء قسم جديد يتطلب صلاحية categories.create.", "warning");
    openSubModal({
      title: "إنشاء قسم جديد سريعاً",
      icon: "folder-plus",
      bodyHtml: `<div class="form-group"><label class="form-label">اسم القسم *</label>
        <input type="text" id="qc-name" class="form-control" placeholder="اكتب اسم القسم..." /></div>`,
      footerHtml: `
        <button type="button" class="btn btn-ghost" id="btn-qc-cancel">إلغاء</button>
        <button type="button" class="btn btn-primary" id="btn-qc-save">إنشاء واختيار</button>`
    });
    $("btn-qc-cancel").onclick = closeSubModal;
    $("btn-qc-save").onclick = async () => {
      const name = $("qc-name").value.trim();
      if (!name) return showToast("أدخل اسم القسم.", "warning");
      const ref = await addDoc(collection(db, "categories"), {
        name, description: "", order: AppStore.categories.length + 1,
        visible: true, branches: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      await loadCategoriesAndTags();
      catSelect.innerHTML = `<option value="">— اختر قسماً —</option>` + AppStore.categories.map((c) => `
        <option value="${escapeHtml(c.id)}" ${c.id === ref.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("");
      syncBranches();
      closeSubModal();
      renderPreview();
      showToast(`تم إنشاء القسم «${name}».`, "success");
    };
  });

  const tagInput = $("bk-tag-input");
  const tagDrop = $("bk-tag-dropdown");
  const tagsBox = $("bk-tags-chips");
  const renderTags = () => {
    tagsBox.innerHTML = selectedTags.map((t, i) => `
      <span class="tag-chip"><span># ${escapeHtml(t)}</span>
        <button type="button" data-rm-tag="${i}" aria-label="حذف"><i data-lucide="x" style="width:13px;height:13px;"></i></button>
      </span>`).join("");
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
  $("btn-add-tag-chip").addEventListener("click", () => pushTag(tagInput.value));
  tagInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "," || e.key === "،") {
      e.preventDefault();
      pushTag(tagInput.value);
    }
  });

  /* ---------- الغلاف الخلفي والملف الرقمي ---------- */
  $("bk-back-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const wrap = $("bk-back-prog-wrap");
    const fill = $("bk-back-prog");
    const txt = $("bk-back-prog-txt");
    wrap.classList.remove("hidden");
    try {
      const res = await uploadToBridge(file, "public/covers", {
        oldKey: backCoverKey && backCoverKey !== (book?.backCoverKey || "") ? backCoverKey : "",
        onProgress: (p) => { fill.style.width = `${p}%`; txt.textContent = `${p}%`; }
      });
      if (backCoverKey && backCoverKey !== book?.backCoverKey && backCoverKey !== res.key) deleteFromBridge(backCoverKey).catch(() => {});
      backCoverUrl = safeUrl(res.url);
      backCoverKey = res.key;
      const prev = $("bk-back-prev");
      prev.src = safeUrl(backCoverUrl);
      prev.classList.remove("hidden");
      txt.textContent = "تم رفع الغلاف الخلفي (لتدوير 360°).";
    } catch (err) {
      txt.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  $("bk-ebook-file").addEventListener("change", async (e) => {
    if (!can("books.ebook_file")) {
      e.target.value = "";
      return showToast("رفع أو استبدال الملف الرقمي يتطلب صلاحية books.ebook_file.", "warning");
    }
    const file = e.target.files?.[0];
    if (!file) return;
    const wrap = $("bk-ebook-prog-wrap");
    const fill = $("bk-ebook-prog");
    const txt = $("bk-ebook-prog-txt");
    wrap.classList.remove("hidden");
    try {
      const res = await uploadToBridge(file, "books", {
        bookId: book?.id || `bk_${Date.now()}`,
        oldKey: ebookKey && ebookKey !== originalEbookKey ? ebookKey : "",
        onProgress: (p) => { fill.style.width = `${p}%`; txt.textContent = `جاري رفع الكتاب... ${p}%`; }
      });
      if (ebookKey && ebookKey !== originalEbookKey && ebookKey !== res.key) deleteFromBridge(ebookKey).catch(() => {});
      ebookKey = res.key;
      $("bk-ebook-txt").textContent = `تم الرفع بنجاح: ${res.key}`;
      txt.textContent = "اكتمل الرفع في الخزنة المحمية.";
      renderPreview();
    } catch (err) {
      txt.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  // خاص الكتاب من الجسر (مفتاح الملف + بريد المؤلف الرئيسي)
  const privateLoad = isEdit
    ? fetchBookPrivateViaBridge(book.id)
        .then((priv) => {
          const fetchedKey = priv?.ebookKey || "";
          if (fetchedKey) originalEbookKey = fetchedKey;
          if (ebookKey === legacyEbookKey) ebookKey = fetchedKey || legacyEbookKey;
          if (selectedAuthors[0] && !selectedAuthors[0].email && priv?.authorEmail) {
            selectedAuthors[0].email = priv.authorEmail;
          }
          const txt = $("bk-ebook-txt");
          if (txt && ebookKey === (fetchedKey || legacyEbookKey)) {
            txt.textContent = ebookKey ? `الملف الحالي: ${ebookKey}` : "لم يتم رفع ملف رقمي بعد.";
          }
          renderPreview();
        })
        .catch((err) => {
          if (err?.status === 404) {
            const txt = $("bk-ebook-txt");
            if (txt && ebookKey === legacyEbookKey) {
              txt.textContent = ebookKey ? `الملف الحالي: ${ebookKey}` : "لم يتم رفع ملف رقمي بعد.";
            }
            return;
          }
          privateLoadFailed = true;
          const txt = $("bk-ebook-txt");
          if (txt && ebookKey === legacyEbookKey) {
            txt.textContent = legacyEbookKey
              ? `الملف الحالي: ${legacyEbookKey} (تعذّر التحقق من الجسر)`
              : "تعذّر جلب حالة الملف الرقمي من الجسر؛ أعد فتح التحرير قبل الحفظ.";
          }
        })
    : Promise.resolve();

  $("btn-bp-preview-toggle").addEventListener("click", () => {
    const preview = $("bp-preview");
    const open = preview.classList.toggle("is-open");
    $("btn-bp-preview-toggle").setAttribute("aria-expanded", String(open));
  });
  container.querySelector("#book-publish-form").addEventListener("input", renderPreview);
  container.querySelector("#book-publish-form").addEventListener("change", renderPreview);

  syncAuthorMode();

  /* ---------- الحفظ ---------- */
  const save = async (targetState) => {
    if (isEdit ? !can("books.edit") : !can("books.create")) {
      return showToast(isEdit ? "لا صلاحية تعديل الكتب." : "لا صلاحية إنشاء الكتب.", "warning");
    }
    const title = titleInput.value.trim();
    const visible = targetState !== "draft";
    if (!title) {
      titleInput.focus();
      return showToast("ينقص اسم الكتاب — أدخله أولًا.", "warning");
    }
    if (!selectedAuthors.length) {
      $("bk-author-search").focus();
      return showToast("ينقص مؤلف واحد على الأقل — ابحث وأضفه.", "warning");
    }
    if (visible && !safeUrl(coverUrl)) {
      coverDrop.scrollIntoView({ behavior: "smooth", block: "center" });
      return showToast("ينقص غلاف الكتاب — ارفعه، أو احفظه مسودة حتى تجهّزه.", "warning");
    }
    if (targetState === "published" && !canPublish && !stateLocked) {
      return showToast("النشر النهائي يحتاج صلاحية النشر؛ احفظه مسودة أو «قريبًا».", "warning");
    }

    const availability = $("bk-availability").value;
    if (!Object.prototype.hasOwnProperty.call(AVAILABILITY_MODES, availability)) {
      return showToast("حالة توفر غير صالحة.", "warning");
    }
    const noPriceState = targetState === "coming_soon" || targetState === "preview_only";
    const priceRaw = $("bk-price").value.trim();
    const paperPrice = (isEdit && !can("books.price"))
      ? safeNumber(book?.paperPrice, 0)
      : (priceRaw === "" ? 0 : safeNumber(priceRaw, NaN));
    const oldRaw = $("bk-old-price").value.trim();
    const oldPaperPrice = (isEdit && !can("books.price"))
      ? (book?.oldPaperPrice ?? null)
      : (oldRaw === "" ? null : safeNumber(oldRaw, NaN));
    const stockRaw = $("bk-stock").value.trim();
    const paperStock = stockRaw === "" ? 0 : safeNumber(stockRaw, NaN);
    const previewPercent = safeNumber($("bk-preview-pct").value, NaN);
    const pagesRaw = $("bk-pages").value.trim();
    const pagesCount = pagesRaw === "" ? null : safeNumber(pagesRaw, NaN);
    const publishYear = safeNumber($("bk-year").value, NaN);
    const sellsPaper = availability === "both" || availability === "paper_only";
    const openSettings = () => { $("bp-layer-settings").open = true; };
    if (!Number.isFinite(paperPrice) || paperPrice < 0 ||
        (targetState === "published" && sellsPaper && paperPrice <= 0)) {
      openSettings();
      return showToast("سعر النسخة الورقية يجب أن يكون موجباً عند نشر كتاب متوفر ورقياً — أو اجعله «قريبًا / للاطلاع فقط» بلا سعر.", "warning");
    }
    if (!noPriceState && oldPaperPrice !== null &&
        (!Number.isFinite(oldPaperPrice) || oldPaperPrice <= paperPrice)) {
      openSettings();
      return showToast("السعر قبل الخصم يجب أن يكون أكبر من السعر الحالي، أو اتركه فارغاً.", "warning");
    }
    if (!Number.isInteger(paperStock) || paperStock < 0) {
      openSettings();
      return showToast("المخزون الورقي يجب أن يكون عدداً صحيحاً غير سالب.", "warning");
    }
    if (!Number.isFinite(previewPercent) || previewPercent < 0 || previewPercent > 100) {
      $("bp-layer-advanced").open = true;
      return showToast("نسبة المعاينة يجب أن تكون بين 0 و100%.", "warning");
    }
    if (pagesCount !== null && (!Number.isInteger(pagesCount) || pagesCount <= 0)) {
      openSettings();
      return showToast("عدد الصفحات يجب أن يكون عدداً صحيحاً موجباً، أو اتركه فارغاً.", "warning");
    }
    if (!Number.isInteger(publishYear) || publishYear < 1000 || publishYear > new Date().getFullYear() + 5) {
      openSettings();
      return showToast("سنة الإصدار غير صالحة.", "warning");
    }

    await privateLoad;
    if (privateLoadFailed && !legacyEbookKey && !legacyAuthorEmail &&
        !(ebookKey && selectedAuthors[0]?.email)) {
      return showToast("تعذّر جلب بيانات الكتاب الخاصة من الجسر، فأُوقف الحفظ حتى لا تُمسح. تحقق من الاتصال وأعد فتح التحرير.", "danger");
    }

    const catObj = AppStore.categories.find((c) => c.id === catSelect.value);
    const branchObj = (catObj?.branches || []).find((br) => br.id === branchSelect.value);
    const primary = selectedAuthors[0];
    const actor = getAccessState?.() || {};
    const payload = {
      title,
      authors: selectedAuthors.map((a) => ({ id: a.id, name: a.name })),
      multiAuthor: multiAuthor || selectedAuthors.length > 1,
      authorId: primary.id,
      authorName: primary.name,
      categoryId: catObj?.id || "",
      category: catObj?.name || "",
      branchId: branchObj?.id || "",
      branchName: branchObj?.name || "",
      tags: selectedTags,
      description: $("bk-desc").value.trim(),
      availability,
      paperPrice: noPriceState ? 0 : paperPrice,
      oldPaperPrice: noPriceState ? null : oldPaperPrice,
      paperStock,
      previewPercent,
      pagesCount,
      publishYear,
      isbn: $("bk-isbn").value.trim(),
      coverUrl: safeUrl(coverUrl),
      coverKey,
      backCoverUrl: safeUrl(backCoverUrl),
      backCoverKey,
      publishState: targetState,
      published: visible,
      isFeatured: $("bk-featured").checked,
      isKids: $("bk-kids").checked,
      isFree: $("bk-free").checked,
      updatedBy: actor.email || "",
      updatedAt: serverTimestamp()
    };

    const btnSave = $("btn-bk-save");
    const btnDraft = $("btn-bk-draft");
    btnSave.disabled = true;
    btnDraft.disabled = true;
    try {
      const wasPublished = isEdit ? bookPublishState(book) === "published" : false;
      if (persistedBookId) {
        await updateDoc(doc(db, "books", persistedBookId), {
          ...payload,
          ebookKey: deleteField(),
          authorEmail: deleteField(),
          ebookUrl: deleteField()
        }); refreshCatalogViaBridge();
      } else {
        const ref = await addDoc(collection(db, "books"), {
          ...payload,
          createdBy: actor.email || "",
          viewsCount: 0,
          readsCount: 0,
          favoritesCount: 0,
          ratingSum: 0,
          ratingCount: 0,
          ratingAvg: 0,
          createdAt: serverTimestamp()
        }); refreshCatalogViaBridge();
        state.selectedId = ref.id;
        persistedBookId = ref.id;
      }
      const savedBookId = persistedBookId;
      try {
        await saveBookPrivateViaBridge({
          bookId: savedBookId,
          ebookKey,
          authorEmail: (primary.email || "").toLowerCase()
        });
      } catch (privErr) {
        btnSave.disabled = false;
        btnDraft.disabled = false;
        showToast(`حُفظت بيانات الكتاب العامة، لكن فشل حفظ بياناته الخاصة (ملف النسخة الرقمية وبريد المؤلف) في الجسر: ${privErr.message || privErr} — لم يكتمل الحفظ، أعد الضغط على الحفظ للمحاولة مجدداً.`, "danger");
        return;
      }
      refreshCatalogViaBridge();
      if (isEdit) {
        for (const [oldKey, newKey] of [[book.coverKey, coverKey], [book.backCoverKey, backCoverKey], [originalEbookKey, ebookKey]]) {
          if (oldKey && oldKey !== newKey) await deleteFromBridge(oldKey).catch(() => {});
        }
        await logAudit("update_book", "book", book.id,
          `تعديل كتاب ${title} (${PUBLISH_STATES[targetState].label})`);
      } else {
        await logAudit("create_book", "book", savedBookId,
          `إنشاء كتاب ${title} (${PUBLISH_STATES[targetState].label})`);
      }
      // إشعار SAAD عند النشر الفعلي فقط، لا «قريبًا/للاطلاع/مسودة»
      await autoNotifyNewBook(
        { id: savedBookId, title, authorName: primary.name, coverUrl: payload.coverUrl, published: targetState === "published" },
        { isNew: !isEdit, wasPublished }
      );
      await registerTagsToIndex(selectedTags);
      clearFormDraft(draftKey);
      const gentle = visible && (!payload.description || !payload.category)
        ? " يمكنك إكمال النبذة والقسم لاحقًا من تعديل الكتاب."
        : "";
      showToast(`تم حفظ الكتاب «${title}» بحالة ${PUBLISH_STATES[targetState].label}.${gentle}`, "success");
      await loadInitialData(true);
      renderCurrent(container, ctx);
    } catch (err) {
      btnSave.disabled = false;
      btnDraft.disabled = false;
      showToast(err.message || "فشل حفظ الكتاب.", "danger");
    }
  };

  $("btn-bk-save").addEventListener("click", () => {
    const missing = missingItems();
    if (publishState !== "draft" && missing.length) {
      return showToast(`ينقص قبل النشر: ${missing.join("، ")}.`, "warning");
    }
    save(publishState);
  });
  $("btn-bk-draft").addEventListener("click", () => save("draft"));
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
      const res = await uploadToBridge(file, "public/avatars", { oldKey: avatarKey });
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
      hasLinkedEmail: false,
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
  if (!can("books.publish")) return showToast("نشر أو إخفاء الكتب يتطلب صلاحية books.publish.", "warning");
  const books = state.books.filter((b) => state.selectedIds.has(b.id));
  if (!books.length) return;
  const ok = await confirmAction({
    title: publish ? "نشر الكتب المحددة" : "إخفاء الكتب المحددة",
    message: `هل تريد ${publish ? "نشر" : "إخفاء"} ${books.length} كتاب محدد؟`
  });
  if (!ok) return;
  const results = await Promise.allSettled(books.map(async (book) => {
    await updateDoc(doc(db, "books", book.id), { published: publish, publishState: publish ? "published" : "draft", updatedAt: serverTimestamp() }); refreshCatalogViaBridge();
    await logAudit("toggle_book", "book", book.id, `${publish ? "نشر" : "إخفاء"} جماعي ${book.title}`);
    return book;
  }));
  const failed = results.filter((r) => r.status === "rejected").length;
  if (publish) {
    // إشعار SAAD لمن كان مخفياً فقط؛ المنشور أصلاً لا يُعاد إشعاره
    const converted = results
      .filter((r) => r.status === "fulfilled" && bookPublishState(r.value) !== "published")
      .map((r) => r.value);
    for (const book of converted) {
      await autoNotifyNewBook({ ...book, published: true }, { isNew: false, wasPublished: false });
    }
  }
  state.selectedIds.clear();
  showToast(failed ? `تم مع فشل ${failed} من ${books.length}.` : `تم ${publish ? "نشر" : "إخفاء"} ${books.length} كتاب.`, failed ? "warning" : "success");
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

async function handleBulkDeleteBooks(container, ctx) {
  if (!can("books.delete")) return showToast("حذف الكتب يتطلب صلاحية books.delete.", "warning");
  const books = state.books.filter((b) => state.selectedIds.has(b.id));
  if (!books.length) return;
  const ok = await confirmAction({
    title: "حذف الكتب المحددة نهائياً",
    message: `سيتم حذف ${books.length} كتاب محدد وجميع ملفاتها السحابية. هل أنت متأكد؟`,
    danger: true
  });
  if (!ok) return;
  // لا حذف من R2 قبل نجاح deleteDoc حتى لا تتكسر الكتب الحية عند فشل الحذف
  const results = await Promise.allSettled(books.map(async (book) => {
    await deleteDoc(doc(db, "books", book.id)); refreshCatalogViaBridge();
    await deleteBookVaultAndPrivate(book).catch(() => {});
    if (book.coverKey) await deleteFromBridge(book.coverKey).catch(() => {});
    if (book.backCoverKey) await deleteFromBridge(book.backCoverKey).catch(() => {});
    await logAudit("delete_book", "book", book.id, `حذف جماعي كتاب ${book.title}`);
  }));
  const failed = results.filter((r) => r.status === "rejected").length;
  state.selectedIds.clear();
  showToast(failed ? `تم مع فشل ${failed} من ${books.length}.` : `تم حذف ${books.length} كتاب.`, failed ? "warning" : "success");
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

async function handleToggleBook(book, container, ctx) {
  if (!can("books.publish")) return showToast("نشر أو إخفاء الكتاب يتطلب صلاحية books.publish.", "warning");
  const next = bookPublishState(book) !== "published";
  const ok = await confirmAction({
    title: next ? "نشر الكتاب" : "إخفاء الكتاب",
    message: `هل تريد ${next ? "نشر" : "إخفاء"} كتاب «${book.title}»؟`
  });
  if (!ok) return;
  await updateDoc(doc(db, "books", book.id), { published: next, publishState: next ? "published" : "draft", updatedAt: serverTimestamp() }); refreshCatalogViaBridge();
  await logAudit("toggle_book", "book", book.id, `${next ? "إظهار" : "إخفاء"} ${book.title}`);
  showToast("تم تحديث حالة الكتاب.", "success");
  if (next) {
    await autoNotifyNewBook({ ...book, published: true }, { isNew: false, wasPublished: false });
  }
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

async function handleDeleteBook(book, container, ctx) {
  if (!can("books.delete")) return showToast("حذف الكتاب يتطلب صلاحية books.delete.", "warning");
  const ok = await confirmAction({
    title: "حذف الكتاب نهائياً",
    message: `سيتم حذف كتاب «${book.title}» وجميع ملفاته السحابية. هل أنت متأكد؟`,
    danger: true
  });
  if (!ok) return;
  try {
    // حذف المستند أولاً ثم ملفات الخزنة وR2 حتى لا يُحذف أصل حي عند فشل الحذف
    await deleteDoc(doc(db, "books", book.id)); refreshCatalogViaBridge();
  } catch (err) {
    showToast(`لم يكتمل حذف الكتاب: ${err.message || err}`, "danger");
    return;
  }
  await deleteBookVaultAndPrivate(book).catch((err) => {
    console.warn("Private cleanup skipped:", err?.message);
    showToast(`حُذف الكتاب، لكن تعذر تنظيف ملفه الخاص: ${err?.message || ""}`, "warning");
  });
  if (book.coverKey) await deleteFromBridge(book.coverKey).catch(() => {});
  if (book.backCoverKey) await deleteFromBridge(book.backCoverKey).catch(() => {});
  await logAudit("delete_book", "book", book.id, `حذف كتاب ${book.title}`);
  state.selectedId = null;
  showToast("تم حذف الكتاب.", "success");
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

/* ============================================================================
 * 4. الإكسسوارات الأدبية (بطاقة نحيفة ← صفحة مستقلة)
 * بحث/فلترة حالة/فرز/تحديد جماعي/تبديل إظهار من القائمة، ومعاينة حية
 * في النموذج، وسعر قبل الخصم وتصنيف وهاشتاج وتمييز — المنطق النقي في
 * core/accessory-rules.js (مختبَر بالمحاكاة دون بيانات حية).
 * ========================================================================== */

function accessoryBadges(item, currency) {
  const st = accessoryStatus(item);
  const pct = discountPercent(item);
  return `
    <span class="badge ${st.cls}">${st.label}</span>
    ${item.isFeatured ? `<span class="badge badge-brand">مميز</span>` : ""}
    <span class="badge badge-neutral">${formatCurrency(item.price || 0, currency)}</span>
    ${pct ? `<span class="badge badge-gold">خصم ${pct}%</span>` : ""}
  `;
}

function renderAccessoriesList(container, ctx) {
  const currency = AppStore.publicSettings.currency || "ج.م";
  ctx.setHeadingActions?.(`
    <button type="button" class="btn btn-primary btn-sm" id="btn-add-acc-top">
      <i data-lucide="plus-circle"></i>
      <span>إكسسوار جديد</span>
    </button>
  `);

  const stats = accessoryStats(state.accessories);
  const filtered = filterAccessories(state.accessories, {
    query: state.accSearchQuery,
    filter: state.accFilter,
    sort: state.accSort
  });
  const countFor = (key) => key === "all" ? stats.total : (stats[key] ?? 0);

  container.innerHTML = `
    <div class="glass-card section-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
      <div class="input-action-row is-wrap">
        <select id="acc-sort" class="form-control" style="flex:0 0 auto;width:auto;max-width:100%;" aria-label="فرز الإكسسوارات">
          ${ACCESSORY_SORTS.map((s) => `<option value="${s.key}" ${state.accSort === s.key ? "selected" : ""}>${s.label}</option>`).join("")}
        </select>
      </div>
      <div class="filter-pills-row">
        ${ACCESSORY_FILTERS.map((f) => `
          <button type="button" class="filter-pill ${state.accFilter === f.key ? "active" : ""}" data-acc-pill="${f.key}">
            ${f.label} (${countFor(f.key)})
          </button>
        `).join("")}
      </div>
      <small class="form-hint">إجمالي قيمة المخزون: ${formatCurrency(stats.inventoryValue, currency)} • الظاهر: ${stats.active} • المخفي: ${stats.hidden}</small>
    </div>

    <div class="glass-card bulk-bar">
      <strong>المحدد: ${state.accSelectedIds.size}</strong>
      <button type="button" class="btn btn-ghost btn-sm" id="btn-select-all-acc">تحديد الظاهر</button>
      <button type="button" class="btn btn-ghost btn-sm" id="btn-clear-acc-selection" ${state.accSelectedIds.size ? "" : "disabled"}>إلغاء التحديد</button>
      <button type="button" class="btn btn-primary btn-sm" id="btn-bulk-show-acc" ${state.accSelectedIds.size ? "" : "disabled"}>إظهار المحدد</button>
      <button type="button" class="btn btn-ghost btn-sm" id="btn-bulk-hide-acc" ${state.accSelectedIds.size ? "" : "disabled"}>إخفاء المحدد</button>
      <button type="button" class="btn btn-danger btn-sm" id="btn-bulk-delete-acc" ${state.accSelectedIds.size ? "" : "disabled"}>حذف المحدد</button>
    </div>

    ${filtered.length === 0 ? `
      <div class="glass-card empty-state">
        <i data-lucide="sparkles"></i>
        <p>${state.accessories.length === 0
          ? "لا توجد إكسسوارات أدبية مضافة حالياً. اضغط «إكسسوار جديد» لإضافة أول منتج."
          : "لا توجد إكسسوارات مطابقة للبحث أو الفلترة الحالية."}</p>
        ${state.accessories.length > 0 ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-clear-acc-filters">مسح البحث والفلترة</button>` : ""}
      </div>
    ` : `
      <div class="entity-cards-list">
        ${filtered.map((item) => `
          <article class="glass-card slim-card${state.accSelectedIds.has(item.id) ? " is-selected" : ""}" data-open-acc="${escapeHtml(item.id)}">
            <input type="checkbox" data-select-acc="${escapeHtml(item.id)}" ${state.accSelectedIds.has(item.id) ? "checked" : ""} aria-label="تحديد الإكسسوار" class="book-select-box" />
            ${safeUrl(item.imageUrl) ? `<img class="slim-thumb square" src="${escapeHtml(safeUrl(item.imageUrl))}" alt="" width="50" height="50" loading="lazy" decoding="async" />`
              : `<div class="slim-thumb square"><i data-lucide="sparkles"></i></div>`
            }
            <div class="slim-body">
              <div class="slim-title">${escapeHtml(item.title)}</div>
              <div class="slim-sub">${escapeHtml(item.category || "بدون تصنيف")} • المخزون: ${safeNumber(item.stock)}</div>
              <div class="slim-meta">${accessoryBadges(item, currency)}</div>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-toggle-acc="${escapeHtml(item.id)}" title="${item.active !== false ? "إخفاء من المتجر" : "إظهار بالمتجر"}" aria-label="${item.active !== false ? "إخفاء" : "إظهار"}">
              <i data-lucide="${item.active !== false ? "eye-off" : "eye"}"></i>
            </button>
            <button type="button" class="btn btn-ghost btn-sm" data-edit-acc="${escapeHtml(item.id)}" title="تعديل" aria-label="تعديل">
              <i data-lucide="pencil"></i>
            </button>
            <i data-lucide="chevron-left" class="slim-chevron"></i>
          </article>
        `).join("")}
      </div>
    `}
  `;

  document.getElementById("btn-add-acc-top")?.addEventListener("click", () => openAccessoryModal(null, container, ctx));

  const searchInput = container.querySelector("#acc-smart-filter");
  searchInput?.addEventListener("input", (e) => {
    state.accSearchQuery = e.target.value;
    renderAccessoriesList(container, ctx);
    const next = container.querySelector("#acc-smart-filter");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });
  container.querySelector("#acc-sort")?.addEventListener("change", (e) => {
    state.accSort = e.target.value;
    renderAccessoriesList(container, ctx);
  });
  container.querySelectorAll("[data-acc-pill]").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.accFilter = pill.getAttribute("data-acc-pill");
      renderAccessoriesList(container, ctx);
    });
  });
  container.querySelector("#btn-clear-acc-filters")?.addEventListener("click", () => {
    state.accSearchQuery = "";
    state.accFilter = "all";
    renderAccessoriesList(container, ctx);
  });

  container.querySelectorAll("[data-open-acc]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-acc");
      renderCurrent(container, ctx);
    });
  });
  container.querySelectorAll("[data-select-acc]").forEach((box) => {
    box.addEventListener("click", (e) => e.stopPropagation());
    box.addEventListener("change", () => {
      const id = box.getAttribute("data-select-acc");
      if (box.checked) state.accSelectedIds.add(id); else state.accSelectedIds.delete(id);
      renderAccessoriesList(container, ctx);
    });
  });
  container.querySelectorAll("[data-toggle-acc]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = state.accessories.find((a) => a.id === btn.getAttribute("data-toggle-acc"));
      if (item) handleToggleAccessory(item, container, ctx);
    });
  });
  container.querySelectorAll("[data-edit-acc]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = state.accessories.find((a) => a.id === btn.getAttribute("data-edit-acc"));
      if (item) openAccessoryModal(item, container, ctx);
    });
  });

  container.querySelector("#btn-select-all-acc")?.addEventListener("click", () => {
    filtered.forEach((item) => state.accSelectedIds.add(item.id));
    renderAccessoriesList(container, ctx);
  });
  container.querySelector("#btn-clear-acc-selection")?.addEventListener("click", () => {
    state.accSelectedIds.clear();
    renderAccessoriesList(container, ctx);
  });
  container.querySelector("#btn-bulk-show-acc")?.addEventListener("click", () => handleBulkAccessories(true, container, ctx));
  container.querySelector("#btn-bulk-hide-acc")?.addEventListener("click", () => handleBulkAccessories(false, container, ctx));
  container.querySelector("#btn-bulk-delete-acc")?.addEventListener("click", () => handleBulkDeleteAccessories(container, ctx));

  refreshIcons(container);
}

async function handleToggleAccessory(item, container, ctx) {
  if (!can("books.publish")) return showToast("إظهار أو إخفاء الإكسسوار يتطلب صلاحية books.publish.", "warning");
  const next = item.active === false;
  if (next && !safeUrl(item.imageUrl)) {
    return showToast("لا يمكن إظهار إكسسوار بلا صورة منتج. عدّله وارفع صورة أولاً.", "warning");
  }
  const ok = await confirmAction({
    title: next ? "إظهار الإكسسوار" : "إخفاء الإكسسوار",
    message: `هل تريد ${next ? "إظهار" : "إخفاء"} «${item.title}» ${next ? "بالمتجر" : "من المتجر"}؟`
  });
  if (!ok) return;
  try {
    await updateDoc(doc(db, "accessories", item.id), { active: next, updatedAt: serverTimestamp() });
    await logAudit("toggle_accessory", "accessory", item.id, `${next ? "إظهار" : "إخفاء"} إكسسوار ${item.title}`);
    showToast("تم تحديث حالة الإكسسوار.", "success");
    await loadInitialData(true);
    renderCurrent(container, ctx);
  } catch (err) {
    showToast(err.message || "فشل تحديث حالة الإكسسوار.", "danger");
  }
}

async function handleDeleteAccessory(item, container, ctx) {
  if (!can("books.delete")) return showToast("حذف الإكسسوار يتطلب صلاحية books.delete.", "warning");
  const ok = await confirmAction({
    title: "حذف الإكسسوار نهائياً",
    message: `سيتم حذف «${item.title}» وصورته السحابية نهائياً. هل أنت متأكد؟`,
    danger: true
  });
  if (!ok) return;
  try {
    await deleteDoc(doc(db, "accessories", item.id));
    if (item.imageKey) await deleteFromBridge(item.imageKey).catch(() => {});
    await logAudit("delete_accessory", "accessory", item.id, `حذف إكسسوار ${item.title}`);
    state.selectedId = null;
    state.accSelectedIds.delete(item.id);
    showToast("تم حذف الإكسسوار.", "success");
    await loadInitialData(true);
    renderCurrent(container, ctx);
  } catch (err) {
    showToast(err.message || "فشل حذف الإكسسوار.", "danger");
  }
}

async function handleBulkAccessories(show, container, ctx) {
  if (!can("books.publish")) return showToast("تحديث إظهار الإكسسوارات يتطلب صلاحية books.publish.", "warning");
  const items = state.accessories.filter((a) => state.accSelectedIds.has(a.id));
  if (!items.length) return;
  const noImage = show ? items.filter((a) => !safeUrl(a.imageUrl)) : [];
  const ok = await confirmAction({
    title: show ? "إظهار الإكسسوارات المحددة" : "إخفاء الإكسسوارات المحددة",
    message: `هل تريد ${show ? "إظهار" : "إخفاء"} ${items.length} إكسسوار محدد؟`
      + (noImage.length ? ` تنبيه: ${noImage.length} منها بلا صورة وسيُتخطى عند الإظهار.` : "")
  });
  if (!ok) return;
  const targets = items.filter((a) => !noImage.includes(a));
  const results = await Promise.allSettled(targets.map(async (item) => {
    await updateDoc(doc(db, "accessories", item.id), { active: show, updatedAt: serverTimestamp() });
    await logAudit("toggle_accessory", "accessory", item.id, `${show ? "إظهار" : "إخفاء"} جماعي ${item.title}`);
  }));
  const failed = results.filter((r) => r.status === "rejected").length + noImage.length;
  state.accSelectedIds.clear();
  showToast(
    failed ? `تم مع تخطي/فشل ${failed} من ${items.length}.` : `تم ${show ? "إظهار" : "إخفاء"} ${items.length} إكسسوار.`,
    failed ? "warning" : "success"
  );
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

async function handleBulkDeleteAccessories(container, ctx) {
  if (!can("books.delete")) return showToast("حذف الإكسسوارات يتطلب صلاحية books.delete.", "warning");
  const items = state.accessories.filter((a) => state.accSelectedIds.has(a.id));
  if (!items.length) return;
  const ok = await confirmAction({
    title: "حذف الإكسسوارات المحددة نهائياً",
    message: `سيتم حذف ${items.length} إكسسوار محدد وصورها السحابية نهائياً. هل أنت متأكد؟`,
    danger: true
  });
  if (!ok) return;
  const results = await Promise.allSettled(items.map(async (item) => {
    await deleteDoc(doc(db, "accessories", item.id));
    if (item.imageKey) await deleteFromBridge(item.imageKey).catch(() => {});
    await logAudit("delete_accessory", "accessory", item.id, `حذف جماعي إكسسوار ${item.title}`);
  }));
  const failed = results.filter((r) => r.status === "rejected").length;
  state.accSelectedIds.clear();
  showToast(failed ? `تم مع فشل ${failed} من ${items.length}.` : `تم حذف ${items.length} إكسسوار.`, failed ? "warning" : "success");
  await loadInitialData(true);
  renderCurrent(container, ctx);
}

function renderAccessoryDetailPage(container, item, ctx) {
  const currency = AppStore.publicSettings.currency || "ج.م";
  const st = accessoryStatus(item);
  const pct = discountPercent(item);
  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } },
    { id: "edit", label: "تعديل", icon: "pencil", variant: "primary", onClick: () => openAccessoryModal(item, container, ctx) },
    {
      id: "toggle",
      label: item.active !== false ? "إخفاء" : "إظهار",
      icon: item.active !== false ? "eye-off" : "eye",
      onClick: () => handleToggleAccessory(item, container, ctx)
    },
    { id: "del", label: "حذف", icon: "trash-2", variant: "danger", onClick: () => handleDeleteAccessory(item, container, ctx) }
  ]);

  container.innerHTML = `
    <section class="glass-card detail-hero-card">
      ${safeUrl(item.imageUrl) ? `<img class="detail-cover-lg" style="height:120px;" src="${escapeHtml(safeUrl(item.imageUrl))}" alt="${escapeHtml(item.title)}" />`
        : `<div class="slim-thumb square" style="width:96px;height:96px;"><i data-lucide="sparkles"></i></div>`
      }
      <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">${accessoryBadges(item, currency)}</div>
        <h3 style="font-size:1.4rem;">${escapeHtml(item.title)}</h3>
        <div class="text-muted">التصنيف: <strong>${escapeHtml(item.category || "بدون تصنيف")}</strong></div>
        <div class="text-brand" style="font-size:1.25rem;font-weight:800;">
          ${formatCurrency(item.price || 0, currency)}
          ${pct ? `<small class="text-muted" style="text-decoration:line-through;font-weight:400;">${formatCurrency(item.oldPrice, currency)}</small>` : ""}
        </div>
      </div>
    </section>

    <div class="detail-info-grid">
      <div class="info-tile">
        <small>الحالة</small>
        <strong>${st.label}</strong>
      </div>
      <div class="info-tile">
        <small>المخزون</small>
        <strong>${safeNumber(item.stock)} قطعة</strong>
      </div>
      <div class="info-tile">
        <small>قيمة المخزون</small>
        <strong>${formatCurrency(safeNumber(item.price) * safeNumber(item.stock), currency)}</strong>
      </div>
      <div class="info-tile">
        <small>أُضيف في</small>
        <strong>${escapeHtml(formatDateArabic(item.createdAt))}</strong>
      </div>
    </div>

    <section class="glass-card section-card">
      <h4 class="section-title" style="margin-bottom:8px;"><i data-lucide="align-right"></i><span>وصف المنتج والهاشتاجات</span></h4>
      <p style="white-space:pre-line;color:var(--text-secondary);">${escapeHtml(item.description || "لا يوجد وصف.")}</p>
      ${(item.tags || []).length > 0 ? `
        <div class="tags-chips-box" style="margin-top:12px;">
          ${item.tags.map((t) => `<span class="tag-chip"># ${escapeHtml(t)}</span>`).join("")}
        </div>
      ` : ""}
    </section>
  `;
  refreshIcons(container);
}

function openAccessoryModal(item, container, ctx) {
  const isEdit = Boolean(item);
  const currency = AppStore.publicSettings.currency || "ج.م";
  const draftKey = isEdit ? `accessory_edit_${item.id}` : "accessory_new";
  let imageUrl = item?.imageUrl || "";
  let imageKey = item?.imageKey || "";
  const knownCategories = [...new Set(state.accessories.map((a) => a.category).filter(Boolean))];

  openModal({
    title: isEdit ? `تعديل: ${item.title}` : "إضافة إكسسوار أدبي",
    icon: "sparkles",
    bodyHtml: `
      <div id="acc-form" class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">الاسم *</label>
          <input type="text" id="acc-title" class="form-control" value="${escapeHtml(item?.title || "")}" placeholder="مثال: فاصل كتاب معدني" />
        </div>
        <div class="form-group">
          <label class="form-label">التصنيف</label>
          <input type="text" id="acc-category" class="form-control" list="acc-category-list" value="${escapeHtml(item?.category || "")}" placeholder="مثال: فواصل كتب" />
          <datalist id="acc-category-list">
            ${knownCategories.map((c) => `<option value="${escapeHtml(c)}"></option>`).join("")}
          </datalist>
        </div>
        <div class="form-group">
          <label class="form-label">السعر *</label>
          <input type="number" step="0.01" min="0" id="acc-price" class="form-control" value="${item?.price == null ? "" : safeNumber(item.price)}" placeholder="0.00" />
        </div>
        <div class="form-group">
          <label class="form-label">السعر قبل الخصم (اختياري)</label>
          <input type="number" step="0.01" min="0" id="acc-old-price" class="form-control" value="${item?.oldPrice == null ? "" : safeNumber(item.oldPrice)}" placeholder="اتركه فارغاً بلا خصم" />
        </div>
        <div class="form-group">
          <label class="form-label">المخزون الفعلي *</label>
          <input type="number" step="1" min="0" id="acc-stock" class="form-control" value="${item?.stock == null ? "" : safeNumber(item.stock)}" placeholder="العدد المتاح للبيع" />
          <small class="form-hint">لا قيمة افتراضية؛ 0 يعني نفد المخزون.</small>
        </div>
        <div class="form-group full-span">
          <label class="form-label">الوصف</label>
          <textarea id="acc-desc" class="form-control" placeholder="وصف يظهر في صفحة المنتج بالمتجر...">${escapeHtml(item?.description || "")}</textarea>
        </div>
        <div class="form-group full-span">
          <label class="form-label">الهاشتاجات (مفصولة بفاصلة)</label>
          <input type="text" id="acc-tags" class="form-control" value="${escapeHtml((item?.tags || []).join("، "))}" placeholder="مثال: فاصل، هدية، قراءة" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">صورة المنتج ${item?.active !== false ? "*" : ""}</label>
          <div class="upload-box">
            <div class="upload-preview-row">
              <img id="acc-img-prev" class="upload-thumb ${safeUrl(imageUrl) ? "" : "hidden"}" src="${escapeHtml(safeUrl(imageUrl))}" alt="" />
              <input type="file" id="acc-img-file" accept="image/*" class="form-control" style="flex:1;" />
              <button type="button" class="btn btn-ghost btn-sm ${safeUrl(imageUrl) ? "" : "hidden"}" id="btn-acc-img-remove">إزالة الصورة</button>
            </div>
            <div id="acc-img-prog-wrap" class="hidden">
              <div class="progress-track"><div id="acc-img-prog" class="progress-fill"></div></div>
              <small id="acc-img-prog-txt" class="form-hint"></small>
            </div>
            <small id="acc-img-st" class="form-hint">${safeUrl(imageUrl) ? "الصورة الحالية مرفوعة؛ اختيار ملف جديد يستبدلها." : "الإظهار بالمتجر يشترط صورة واضحة."}</small>
          </div>
        </div>
        <div class="form-group full-span">
          <div class="check-grid">
            <label class="check-pill"><input type="checkbox" id="acc-active" ${item?.active !== false ? "checked" : ""} /><span>إظهار بالمتجر</span></label>
            <label class="check-pill"><input type="checkbox" id="acc-featured" ${item?.isFeatured ? "checked" : ""} /><span>منتج مميز</span></label>
          </div>
        </div>
        <div class="form-group full-span">
          <label class="form-label">معاينة حية كما تظهر بالمتجر</label>
          <article class="glass-card slim-card" style="cursor:default;" aria-live="polite">
            <img id="acc-preview-img" class="slim-thumb square ${safeUrl(imageUrl) ? "" : "hidden"}" src="${escapeHtml(safeUrl(imageUrl))}" alt="" />
            <div id="acc-preview-icon" class="slim-thumb square ${safeUrl(imageUrl) ? "hidden" : ""}"><i data-lucide="sparkles"></i></div>
            <div class="slim-body">
              <div class="slim-title" id="acc-preview-title">${escapeHtml(item?.title || "اسم الإكسسوار")}</div>
              <div class="slim-sub" id="acc-preview-sub"></div>
              <div class="slim-meta" id="acc-preview-badges"></div>
            </div>
          </article>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-acc-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-acc-save">
        <i data-lucide="save"></i>
        <span>${isEdit ? "حفظ التعديلات" : "إضافة الإكسسوار"}</span>
      </button>
    `
  });

  const formEl = document.getElementById("acc-form");
  bindFormDraft(draftKey, formEl);

  const readForm = () => ({
    title: document.getElementById("acc-title").value,
    category: document.getElementById("acc-category").value,
    price: document.getElementById("acc-price").value,
    oldPrice: document.getElementById("acc-old-price").value,
    stock: document.getElementById("acc-stock").value,
    description: document.getElementById("acc-desc").value,
    tags: document.getElementById("acc-tags").value,
    imageUrl: safeUrl(imageUrl),
    imageKey,
    active: document.getElementById("acc-active").checked,
    isFeatured: document.getElementById("acc-featured").checked
  });

  const renderPreview = () => {
    const raw = readForm();
    const draft = {
      title: raw.title.trim() || "اسم الإكسسوار",
      category: raw.category.trim(),
      price: safeNumber(raw.price),
      oldPrice: raw.oldPrice === "" ? null : safeNumber(raw.oldPrice),
      stock: safeNumber(raw.stock),
      active: raw.active,
      isFeatured: raw.isFeatured
    };
    document.getElementById("acc-preview-title").textContent = draft.title;
    document.getElementById("acc-preview-sub").textContent =
      `${draft.category || "بدون تصنيف"} • المخزون: ${draft.stock}`;
    document.getElementById("acc-preview-badges").innerHTML = accessoryBadges(draft, currency);
    const prevImg = document.getElementById("acc-preview-img");
    prevImg.src = safeUrl(imageUrl);
    prevImg.classList.toggle("hidden", !safeUrl(imageUrl));
    document.getElementById("acc-preview-icon").classList.toggle("hidden", Boolean(safeUrl(imageUrl)));
  };
  formEl.addEventListener("input", renderPreview);
  formEl.addEventListener("change", renderPreview);
  renderPreview();
  refreshIcons(formEl);

  document.getElementById("acc-img-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = document.getElementById("acc-img-st");
    const wrap = document.getElementById("acc-img-prog-wrap");
    const fill = document.getElementById("acc-img-prog");
    const txt = document.getElementById("acc-img-prog-txt");
    wrap.classList.remove("hidden");
    st.textContent = "جاري رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/accessories", {
        oldKey: imageKey && imageKey !== (item?.imageKey || "") ? imageKey : "",
        onProgress: (p) => { fill.style.width = `${p}%`; txt.textContent = `${p}%`; }
      });
      if (imageKey && imageKey !== item?.imageKey && imageKey !== res.key) deleteFromBridge(imageKey).catch(() => {});
      imageUrl = safeUrl(res.url);
      imageKey = res.key;
      const prev = document.getElementById("acc-img-prev");
      prev.src = safeUrl(imageUrl);
      prev.classList.remove("hidden");
      document.getElementById("btn-acc-img-remove").classList.remove("hidden");
      st.textContent = "تم رفع الصورة.";
      txt.textContent = "";
      renderPreview();
    } catch (err) {
      st.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("btn-acc-img-remove").onclick = () => {
    imageUrl = "";
    imageKey = "";
    document.getElementById("acc-img-prev").classList.add("hidden");
    document.getElementById("btn-acc-img-remove").classList.add("hidden");
    document.getElementById("acc-img-st").textContent = "ستُحذف الصورة عند الحفظ؛ الإظهار بالمتجر يحتاج صورة.";
    renderPreview();
  };

  document.getElementById("btn-acc-cancel").onclick = closeModal;
  document.getElementById("btn-acc-save").onclick = async () => {
    if (isEdit ? !can("books.edit") : !can("books.create")) {
      return showToast(isEdit ? "لا صلاحية تعديل الإكسسوارات." : "لا صلاحية إضافة الإكسسوارات.", "warning");
    }
    const checked = sanitizeAccessoryInput(readForm());
    if (!checked.ok) return showToast(checked.error, "warning");

    const duplicate = findDuplicateAccessory(state.accessories, checked.value.title, item?.id || "");
    if (duplicate) {
      const proceed = await confirmAction({
        title: "اسم مكرر",
        message: `يوجد إكسسوار آخر بالاسم نفسه «${duplicate.title}». هل تريد الحفظ رغم التكرار؟`
      });
      if (!proceed) return;
    }

    const btnSave = document.getElementById("btn-acc-save");
    btnSave.disabled = true;
    try {
      if (isEdit) {
        await updateDoc(doc(db, "accessories", item.id), { ...checked.value, updatedAt: serverTimestamp() });
        // بعد نجاح الحفظ فقط: احذف الصورة السابقة إن استُبدلت أو أُزيلت.
        if (item.imageKey && item.imageKey !== checked.value.imageKey) {
          await deleteFromBridge(item.imageKey).catch(() => {});
        }
        await logAudit("update_accessory", "accessory", item.id, `تعديل إكسسوار ${checked.value.title}`);
      } else {
        const ref = await addDoc(collection(db, "accessories"), {
          ...checked.value,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        state.selectedId = ref.id;
        await logAudit("create_accessory", "accessory", ref.id, `إضافة إكسسوار ${checked.value.title}`);
      }
      clearFormDraft(draftKey);
      closeModal();
      showToast("تم حفظ الإكسسوار.", "success");
      await loadInitialData(true);
      renderCurrent(container, ctx);
    } catch (err) {
      btnSave.disabled = false;
      showToast(err.message || "فشل حفظ الإكسسوار.", "danger");
    }
  };
}
