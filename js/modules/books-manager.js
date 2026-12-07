import {
  db,
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from "../core/firebase-client.js";
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { logAudit } from "../core/permissions.js";
import { AppStore, refreshQuickSearchIndex } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  showToast,
  openModal,
  closeModal,
  openSubModal,
  closeSubModal,
  confirmAction,
  attachSmartSearch,
  formatCurrency
} from "../core/ui.js";

const AVAILABILITY_MODES = {
  both: { label: "ورقي وإلكتروني", cls: "badge-success" },
  paper_only: { label: "ورقي فقط", cls: "badge-info" },
  ebook_only: { label: "إلكتروني فقط (تطبيق)", cls: "badge-gold" },
  paper_out_of_stock: { label: "نفد الورقي (متاح بالتطبيق)", cls: "badge-warning" }
};

const BOOK_CATEGORIES = [
  "روايات فانتازيا",
  "روايات ديستوبيا وخيال علمي",
  "روايات غموض وتشويق",
  "روايات اجتماعية وأدبية",
  "قصص قصيرة",
  "تاريخ وفكر",
  "تطوير ذات",
  "كتب أطفال وناشئة",
  "شعر وخواطر",
  "عام"
];

let state = {
  activeTab: "books", // books | accessories
  books: [],
  authors: [],
  accessories: [],
  searchQuery: "",
  categoryFilter: "all",
  availabilityFilter: "all"
};

export async function render(container, ctx = {}) {
  await loadData();
  renderView(container);

  if (ctx.focusId) {
    const foundBook = state.books.find((b) => b.id === ctx.focusId);
    if (foundBook) openBookModal(foundBook, container);
  }
}

async function loadData() {
  const [booksSnap, authorsSnap, accSnap] = await Promise.all([
    getDocs(collection(db, "books")),
    getDocs(collection(db, "authors")),
    getDocs(collection(db, "accessories"))
  ]);

  state.books = booksSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  state.authors = authorsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  state.accessories = accSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

function renderView(container) {
  const currency = AppStore.publicSettings.currency || "ر.س";

  container.innerHTML = `
    <div class="toolbar-row">
      <div class="tabs-bar">
        <button class="tab-btn ${state.activeTab === "books" ? "active" : ""}" data-tab="books">
          <i data-lucide="book-open"></i>
          <span>الكتب والإصدارات (${state.books.length})</span>
        </button>
        <button class="tab-btn ${state.activeTab === "accessories" ? "active" : ""}" data-tab="accessories">
          <i data-lucide="sparkles"></i>
          <span>الإكسسوارات الأدبية (${state.accessories.length})</span>
        </button>
      </div>

      <div class="actions-inline">
        ${state.activeTab === "books" ? `
          <button id="btn-add-book" class="btn btn-primary">
            <i data-lucide="book-plus"></i>
            <span>إضافة كتاب جديد</span>
          </button>
        ` : `
          <button id="btn-add-accessory" class="btn btn-primary">
            <i data-lucide="plus-circle"></i>
            <span>إضافة إكسسوار جديد</span>
          </button>
        `}
      </div>
    </div>

    ${state.activeTab === "books" ? renderBooksSection(currency) : renderAccessoriesSection(currency)}
  `;

  container.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = btn.getAttribute("data-tab");
      renderView(container);
    });
  });

  if (state.activeTab === "books") {
    bindBooksEvents(container);
  } else {
    bindAccessoriesEvents(container);
  }

  refreshIcons(container);
}

function renderBooksSection(currency) {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.books.filter((b) => {
    if (state.categoryFilter !== "all" && b.category !== state.categoryFilter) return false;
    if (state.availabilityFilter !== "all" && b.availability !== state.availabilityFilter) return false;
    if (!q) return true;
    return `${b.title || ""} ${b.authorName || ""} ${b.category || ""} ${b.isbn || ""}`.toLowerCase().includes(q);
  });

  return `
    <section class="glass-card section-card">
      <div class="toolbar-row">
        <div class="form-grid" style="flex:1;">
          <input
            type="text"
            id="books-search-input"
            class="form-control"
            placeholder="بحث ذكي بعنوان الكتاب، المؤلف، أو ISBN..."
            value="${escapeHtml(state.searchQuery)}"
          />
          <select id="books-category-filter" class="form-control">
            <option value="all">جميع التصنيفات</option>
            ${BOOK_CATEGORIES.map((c) => `
              <option value="${escapeHtml(c)}" ${state.categoryFilter === c ? "selected" : ""}>${escapeHtml(c)}</option>
            `).join("")}
          </select>
          <select id="books-avail-filter" class="form-control">
            <option value="all">جميع حالات التوفر</option>
            ${Object.entries(AVAILABILITY_MODES).map(([k, v]) => `
              <option value="${k}" ${state.availabilityFilter === k ? "selected" : ""}>${v.label}</option>
            `).join("")}
          </select>
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="book-x"></i>
          <p>لا توجد كتب مطابقة لمعايير البحث الحالية.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>الكتاب</th>
                <th>المؤلف</th>
                <th>التصنيف</th>
                <th>السعر الورقي</th>
                <th>التوفر</th>
                <th>الحالة والملف</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((b) => {
                const av = AVAILABILITY_MODES[b.availability] || AVAILABILITY_MODES.both;
                return `
                  <tr>
                    <td>
                      <div class="item-cell">
                        ${b.coverUrl
                          ? `<img class="item-thumb" src="${escapeHtml(b.coverUrl)}" alt="" />`
                          : `<div class="item-thumb"><i data-lucide="book"></i></div>`
                        }
                        <div>
                          <strong>${escapeHtml(b.title)}</strong>
                          <div style="display:flex;gap:5px;margin-top:4px;flex-wrap:wrap;">
                            ${b.isFeatured ? `<span class="badge badge-gold">مقترح الإدارة</span>` : ""}
                            ${b.isKids ? `<span class="badge badge-info">أطفال</span>` : ""}
                            ${b.isFree ? `<span class="badge badge-success">مجاني بالتطبيق</span>` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>${escapeHtml(b.authorName || "غير محدد")}</td>
                    <td><span class="badge badge-neutral">${escapeHtml(b.category || "عام")}</span></td>
                    <td>
                      <strong>${formatCurrency(b.paperPrice || 0, currency)}</strong>
                      ${b.oldPaperPrice && Number(b.oldPaperPrice) > Number(b.paperPrice)
                        ? `<div class="text-muted" style="font-size:0.78rem;text-decoration:line-through;">${formatCurrency(b.oldPaperPrice, currency)}</div>`
                        : ""
                      }
                    </td>
                    <td><span class="badge ${av.cls}">${av.label}</span></td>
                    <td>
                      <div style="display:flex;flex-direction:column;gap:4px;">
                        <span class="badge ${b.published !== false ? "badge-success" : "badge-danger"}">
                          ${b.published !== false ? "منشور" : "مخفي"}
                        </span>
                        <span class="badge ${b.ebookKey ? "badge-info" : "badge-neutral"}">
                          ${b.ebookKey ? "ملف رقمي مرفوع" : "بدون ملف رقمي"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div class="actions-inline">
                        <button class="btn btn-ghost btn-sm" data-edit-book="${b.id}">
                          <i data-lucide="pencil"></i>
                          <span>تعديل</span>
                        </button>
                        <button class="btn btn-ghost btn-sm" data-toggle-book="${b.id}">
                          <i data-lucide="${b.published !== false ? "eye-off" : "eye"}"></i>
                          <span>${b.published !== false ? "إخفاء" : "إظهار"}</span>
                        </button>
                        <button class="btn btn-danger btn-sm" data-delete-book="${b.id}">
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

function bindBooksEvents(container) {
  const btnAdd = container.querySelector("#btn-add-book");
  if (btnAdd) btnAdd.onclick = () => openBookModal(null, container);

  const searchInput = container.querySelector("#books-search-input");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderView(container);
      const nextInput = container.querySelector("#books-search-input");
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
      }
    });
  }

  const catFilter = container.querySelector("#books-category-filter");
  if (catFilter) {
    catFilter.addEventListener("change", (e) => {
      state.categoryFilter = e.target.value;
      renderView(container);
    });
  }

  const availFilter = container.querySelector("#books-avail-filter");
  if (availFilter) {
    availFilter.addEventListener("change", (e) => {
      state.availabilityFilter = e.target.value;
      renderView(container);
    });
  }

  container.querySelectorAll("[data-edit-book]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const book = state.books.find((b) => b.id === btn.getAttribute("data-edit-book"));
      if (book) openBookModal(book, container);
    });
  });

  container.querySelectorAll("[data-toggle-book]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const book = state.books.find((b) => b.id === btn.getAttribute("data-toggle-book"));
      if (!book) return;
      const nextPublished = book.published === false;
      const ok = await confirmAction({
        title: nextPublished ? "إظهار الكتاب" : "إخفاء الكتاب",
        message: `هل تريد ${nextPublished ? "نشر وإظهار" : "إخفاء"} كتاب «${book.title}» من الموقع والتطبيق؟`
      });
      if (!ok) return;

      await updateDoc(doc(db, "books", book.id), {
        published: nextPublished,
        updatedAt: serverTimestamp()
      });
      await logAudit("toggle_book", "book", book.id, `${nextPublished ? "إظهار" : "إخفاء"} كتاب ${book.title}`);
      showToast("تم تحديث حالة ظهور الكتاب.", "success");
      await loadData();
      await refreshQuickSearchIndex();
      renderView(container);
    });
  });

  container.querySelectorAll("[data-delete-book]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const book = state.books.find((b) => b.id === btn.getAttribute("data-delete-book"));
      if (!book) return;
      const ok = await confirmAction({
        title: "حذف الكتاب نهائياً",
        message: `سيتم حذف كتاب «${book.title}» مع ملفاته السحابية المرفوعة. هل أنت متأكد؟`,
        confirmText: "نعم، احذف الكتاب",
        danger: true
      });
      if (!ok) return;

      try {
        if (book.coverKey) await deleteFromBridge(book.coverKey).catch(() => {});
        if (book.ebookKey) await deleteFromBridge(book.ebookKey).catch(() => {});
        await deleteDoc(doc(db, "books", book.id));
        await logAudit("delete_book", "book", book.id, `حذف كتاب ${book.title}`);
        showToast("تم حذف الكتاب وملفاته بنجاح.", "success");
        await loadData();
        await refreshQuickSearchIndex();
        renderView(container);
      } catch (err) {
        showToast(err.message || "فشل حذف الكتاب.", "danger");
      }
    });
  });
}

function openBookModal(book, container) {
  const isEdit = Boolean(book);
  let draftCoverUrl = book?.coverUrl || "";
  let draftCoverKey = book?.coverKey || "";
  let draftEbookKey = book?.ebookKey || "";
  let draftEbookUrl = book?.ebookUrl || "";
  let selectedAuthorId = book?.authorId || "";
  let selectedAuthorName = book?.authorName || "";
  let selectedAuthorEmail = book?.authorEmail || "";

  const bodyHtml = `
    <div class="form-grid">
      <div class="form-group full-span">
        <label class="form-label">عنوان الكتاب *</label>
        <input type="text" id="bk-title" class="form-control" value="${escapeHtml(book?.title || "")}" placeholder="مثال: رواية يمنستان" />
      </div>

      <!-- البحث الذكي عن المؤلف مع زر الإنشاء السريع + -->
      <div class="form-group full-span">
        <label class="form-label">المؤلف * (ابحث بالاسم أو اضغط + لإنشاء مؤلف جديد فوراً)</label>
        <div class="input-with-action">
          <div style="position:relative;flex:1;">
            <input
              type="text"
              id="bk-author-search"
              class="form-control"
              value="${escapeHtml(selectedAuthorName)}"
              placeholder="اكتب حرفين على الأقل للبحث في المؤلفين..."
              autocomplete="off"
            />
            <div id="bk-author-dropdown" class="smart-dropdown hidden"></div>
          </div>
          <button type="button" id="btn-quick-create-author" class="btn btn-gold" title="إنشاء مؤلف جديد وربطه فوراً">
            <i data-lucide="plus"></i>
            <span>مؤلف جديد</span>
          </button>
        </div>
        <small id="bk-author-linked-hint" class="form-hint">
          ${selectedAuthorId ? `مرتبط بالمؤلف: ${escapeHtml(selectedAuthorName)}` : "لم يتم اختيار مؤلف من القائمة بعد."}
        </small>
      </div>

      <div class="form-group">
        <label class="form-label">التصنيف *</label>
        <select id="bk-category" class="form-control">
          ${BOOK_CATEGORIES.map((c) => `
            <option value="${escapeHtml(c)}" ${(book?.category || "روايات فانتازيا") === c ? "selected" : ""}>${escapeHtml(c)}</option>
          `).join("")}
        </select>
      </div>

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
        <input type="number" step="0.01" min="0" id="bk-price" class="form-control" value="${book?.paperPrice ?? 0}" />
      </div>

      <div class="form-group">
        <label class="form-label">السعر قبل الخصم (اختياري)</label>
        <input type="number" step="0.01" min="0" id="bk-old-price" class="form-control" value="${book?.oldPaperPrice ?? ""}" placeholder="يظهر مشطوباً عند وجود عرض" />
      </div>

      <div class="form-group">
        <label class="form-label">الكمية الورقية بالمخزون</label>
        <input type="number" min="0" id="bk-stock" class="form-control" value="${book?.paperStock ?? 50}" />
      </div>

      <div class="form-group">
        <label class="form-label">عدد الصفحات</label>
        <input type="number" min="0" id="bk-pages" class="form-control" value="${book?.pagesCount ?? ""}" placeholder="مثال: 320" />
      </div>

      <div class="form-group">
        <label class="form-label">سنة الإصدار</label>
        <input type="number" id="bk-year" class="form-control" value="${book?.publishYear ?? new Date().getFullYear()}" />
      </div>

      <div class="form-group">
        <label class="form-label">الرقم المعياري ISBN (اختياري)</label>
        <input type="text" id="bk-isbn" class="form-control ltr-text" value="${escapeHtml(book?.isbn || "")}" />
      </div>

      <div class="form-group full-span">
        <label class="form-label">الوسوم والكلمات المفتاحية (افصل بينها بفاصلة لخوارزمية الاقتراحات)</label>
        <input type="text" id="bk-tags" class="form-control" value="${escapeHtml((book?.tags || []).join(", "))}" placeholder="خيال، تشويق، مغامرة، فصحى" />
      </div>

      <div class="form-group full-span">
        <label class="form-label">نبذة الكتاب</label>
        <textarea id="bk-desc" class="form-control" placeholder="اكتب وصفاً مشوقاً يظهر في صفحة الكتاب...">${escapeHtml(book?.description || "")}</textarea>
      </div>

      <!-- رفع غلاف الكتاب -->
      <div class="form-group full-span">
        <label class="form-label">غلاف الكتاب (يرفع مباشرة إلى خزنة safaqat-files)</label>
        <div class="upload-box">
          <div class="upload-preview-row">
            <img id="bk-cover-preview" class="upload-thumb ${draftCoverUrl ? "" : "hidden"}" src="${escapeHtml(draftCoverUrl)}" alt="" />
            <div style="flex:1;">
              <input type="file" id="bk-cover-file" accept="image/*" class="form-control" />
            </div>
          </div>
          <div id="bk-cover-progress-wrap" class="hidden">
            <div class="progress-track"><div id="bk-cover-progress" class="progress-fill"></div></div>
            <small id="bk-cover-progress-text" class="form-hint">0%</small>
          </div>
        </div>
      </div>

      <!-- رفع ملف الكتاب الرقمي PDF/EPUB -->
      <div class="form-group full-span">
        <label class="form-label">ملف النسخة الإلكترونية المحمية (PDF أو EPUB للتطبيق)</label>
        <div class="upload-box">
          <input type="file" id="bk-ebook-file" accept=".pdf,.epub,application/pdf,application/epub+zip" class="form-control" />
          <small id="bk-ebook-status" class="form-hint">
            ${draftEbookKey ? `الملف الحالي: ${escapeHtml(draftEbookKey)}` : "لم يتم رفع ملف رقمي لهذا الكتاب بعد."}
          </small>
          <div id="bk-ebook-progress-wrap" class="hidden">
            <div class="progress-track"><div id="bk-ebook-progress" class="progress-fill"></div></div>
            <small id="bk-ebook-progress-text" class="form-hint">0%</small>
          </div>
        </div>
      </div>

      <!-- خيارات التصنيف والنشر -->
      <div class="form-group full-span">
        <div class="check-grid">
          <label class="check-pill">
            <input type="checkbox" id="bk-published" ${book?.published !== false ? "checked" : ""} />
            <span>نشر الكتاب فوراً</span>
          </label>
          <label class="check-pill">
            <input type="checkbox" id="bk-featured" ${book?.isFeatured ? "checked" : ""} />
            <span>رفع ضمن اختيارات الإدارة</span>
          </label>
          <label class="check-pill">
            <input type="checkbox" id="bk-kids" ${book?.isKids ? "checked" : ""} />
            <span>مناسب لملف الأطفال (Kids)</span>
          </label>
          <label class="check-pill">
            <input type="checkbox" id="bk-free" ${book?.isFree ? "checked" : ""} />
            <span>متاح للقراءة المجانية بالتطبيق</span>
          </label>
        </div>
      </div>
    </div>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-ghost" id="btn-cancel-book">
      <i data-lucide="x"></i>
      <span>إلغاء</span>
    </button>
    <button type="button" class="btn btn-primary" id="btn-save-book">
      <i data-lucide="save"></i>
      <span>${isEdit ? "حفظ التعديلات" : "نشر الكتاب الآن"}</span>
    </button>
  `;

  openModal({
    title: isEdit ? `تعديل كتاب: ${book.title}` : "إضافة كتاب جديد",
    icon: "book-open",
    bodyHtml,
    footerHtml,
    size: "lg"
  });

  // تفعيل البحث الذكي عن المؤلف
  const authorInput = document.getElementById("bk-author-search");
  const authorDropdown = document.getElementById("bk-author-dropdown");
  const authorHint = document.getElementById("bk-author-linked-hint");

  attachSmartSearch({
    inputEl: authorInput,
    dropdownEl: authorDropdown,
    getItems: () => state.authors.map((a) => ({
      id: a.id,
      title: a.name,
      subtitle: a.linkedEmail ? `حساب مرتبط: ${a.linkedEmail}` : "مؤلف مسجل",
      image: a.avatarUrl || "",
      raw: a
    })),
    onSelect: (chosen) => {
      selectedAuthorId = chosen.raw.id;
      selectedAuthorName = chosen.raw.name;
      selectedAuthorEmail = chosen.raw.linkedEmail || "";
      authorInput.value = selectedAuthorName;
      authorHint.textContent = `تم ربط المؤلف: ${selectedAuthorName}`;
    },
    emptyText: "المؤلف غير موجود — اضغط زر «مؤلف جديد» لإضافته فوراً"
  });

  // زر الإنشاء السريع للمؤلف عبر النافذة المتداخلة
  document.getElementById("btn-quick-create-author").onclick = () => {
    openQuickAuthorSubModal(authorInput.value.trim(), (newAuthor) => {
      state.authors.unshift(newAuthor);
      selectedAuthorId = newAuthor.id;
      selectedAuthorName = newAuthor.name;
      selectedAuthorEmail = newAuthor.linkedEmail || "";
      authorInput.value = newAuthor.name;
      authorHint.textContent = `تم إنشاء وربط المؤلف الجديد: ${newAuthor.name}`;
    });
  };

  // رفع الغلاف عبر الجسر السحابي مع شريط التقدم
  document.getElementById("bk-cover-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const pWrap = document.getElementById("bk-cover-progress-wrap");
    const pFill = document.getElementById("bk-cover-progress");
    const pText = document.getElementById("bk-cover-progress-text");
    pWrap.classList.remove("hidden");
    try {
      const res = await uploadToBridge(file, "public/covers", {
        onProgress: (pct) => {
          pFill.style.width = `${pct}%`;
          pText.textContent = `جاري رفع الغلاف... ${pct}%`;
        }
      });
      if (draftCoverKey && draftCoverKey !== book?.coverKey) {
        deleteFromBridge(draftCoverKey).catch(() => {});
      }
      draftCoverUrl = res.url;
      draftCoverKey = res.key;
      const preview = document.getElementById("bk-cover-preview");
      preview.src = draftCoverUrl;
      preview.classList.remove("hidden");
      pText.textContent = "تم رفع الغلاف بنجاح.";
      showToast("تم رفع غلاف الكتاب بنجاح.", "success");
    } catch (err) {
      pText.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  // رفع ملف الكتاب PDF/EPUB مع شريط التقدم
  document.getElementById("bk-ebook-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const pWrap = document.getElementById("bk-ebook-progress-wrap");
    const pFill = document.getElementById("bk-ebook-progress");
    const pText = document.getElementById("bk-ebook-progress-text");
    const statusEl = document.getElementById("bk-ebook-status");
    pWrap.classList.remove("hidden");
    try {
      const res = await uploadToBridge(file, "books", {
        bookId: book?.id || `bk_${Date.now()}`,
        onProgress: (pct) => {
          pFill.style.width = `${pct}%`;
          pText.textContent = `جاري رفع ملف الكتاب المحمي... ${pct}%`;
        }
      });
      if (draftEbookKey && draftEbookKey !== book?.ebookKey) {
        deleteFromBridge(draftEbookKey).catch(() => {});
      }
      draftEbookKey = res.key;
      draftEbookUrl = res.url;
      statusEl.textContent = `تم الرفع بنجاح: ${res.key}`;
      pText.textContent = "اكتمل رفع الملف الرقمي.";
      showToast("تم رفع ملف الكتاب الرقمي في الخزنة المحمية.", "success");
    } catch (err) {
      pText.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("btn-cancel-book").onclick = closeModal;

  document.getElementById("btn-save-book").onclick = async () => {
    const title = document.getElementById("bk-title").value.trim();
    if (!title) {
      showToast("يرجى إدخال عنوان الكتاب.", "warning");
      return;
    }

    if (!selectedAuthorId) {
      const typed = authorInput.value.trim();
      const exact = state.authors.find((a) => a.name.toLowerCase() === typed.toLowerCase());
      if (exact) {
        selectedAuthorId = exact.id;
        selectedAuthorName = exact.name;
        selectedAuthorEmail = exact.linkedEmail || "";
      } else {
        showToast("يرجى اختيار مؤلف من القائمة أو إنشائه عبر زر «مؤلف جديد».", "warning");
        return;
      }
    }

    const tags = document.getElementById("bk-tags").value
      .split(/[,،]/)
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      title,
      authorId: selectedAuthorId,
      authorName: selectedAuthorName,
      authorEmail: selectedAuthorEmail.toLowerCase(),
      category: document.getElementById("bk-category").value,
      availability: document.getElementById("bk-availability").value,
      paperPrice: Number(document.getElementById("bk-price").value || 0),
      oldPaperPrice: Number(document.getElementById("bk-old-price").value || 0) || null,
      paperStock: Number(document.getElementById("bk-stock").value || 0),
      pagesCount: Number(document.getElementById("bk-pages").value || 0) || null,
      publishYear: Number(document.getElementById("bk-year").value || new Date().getFullYear()),
      isbn: document.getElementById("bk-isbn").value.trim(),
      tags,
      description: document.getElementById("bk-desc").value.trim(),
      coverUrl: draftCoverUrl,
      coverKey: draftCoverKey,
      ebookKey: draftEbookKey,
      ebookUrl: draftEbookUrl,
      published: document.getElementById("bk-published").checked,
      isFeatured: document.getElementById("bk-featured").checked,
      isKids: document.getElementById("bk-kids").checked,
      isFree: document.getElementById("bk-free").checked,
      updatedAt: serverTimestamp()
    };

    const btnSave = document.getElementById("btn-save-book");
    btnSave.disabled = true;

    try {
      if (isEdit) {
        await updateDoc(doc(db, "books", book.id), payload);
        await logAudit("update_book", "book", book.id, `تعديل بيانات كتاب ${title}`);
        showToast("تم تحديث بيانات الكتاب بنجاح.", "success");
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
        await logAudit("create_book", "book", ref.id, `إضافة كتاب جديد: ${title}`);
        showToast("تم نشر الكتاب بنجاح.", "success");
      }

      closeModal();
      await loadData();
      await refreshQuickSearchIndex();
      renderView(container);
    } catch (err) {
      btnSave.disabled = false;
      showToast(err.message || "فشل حفظ الكتاب.", "danger");
    }
  };
}

/**
 * نافذة الإنشاء السريع للمؤلف فوق نافذة إضافة الكتاب
 */
function openQuickAuthorSubModal(prefillName, onCreated) {
  let avatarUrl = "";
  let avatarKey = "";

  openSubModal({
    title: "إنشاء مؤلف جديد سريعاً",
    icon: "user-plus",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">اسم المؤلف *</label>
          <input type="text" id="qa-name" class="form-control" value="${escapeHtml(prefillName)}" placeholder="الاسم الأدبي أو الكامل للمؤلف" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">صورة المؤلف (اختياري — تظهر أيقونة افتراضية إذا تُركت فارغة)</label>
          <input type="file" id="qa-avatar-file" accept="image/*" class="form-control" />
          <small id="qa-avatar-status" class="form-hint"></small>
        </div>
        <div class="form-group full-span">
          <label class="form-label">نبذة مختصرة عن المؤلف</label>
          <textarea id="qa-bio" class="form-control" placeholder="تعريف موجز يظهر في صفحة المؤلف الافتراضية..."></textarea>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-qa-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-gold" id="btn-qa-save">
        <i data-lucide="check"></i>
        <span>إنشاء وربط بالكتاب</span>
      </button>
    `
  });

  document.getElementById("qa-avatar-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const status = document.getElementById("qa-avatar-status");
    status.textContent = "جاري رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/avatars");
      avatarUrl = res.url;
      avatarKey = res.key;
      status.textContent = "تم رفع صورة المؤلف.";
    } catch (err) {
      status.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("btn-qa-cancel").onclick = closeSubModal;
  document.getElementById("btn-qa-save").onclick = async () => {
    const name = document.getElementById("qa-name").value.trim();
    if (!name) {
      showToast("يرجى إدخال اسم المؤلف.", "warning");
      return;
    }

    const btn = document.getElementById("btn-qa-save");
    btn.disabled = true;
    try {
      const docData = {
        name,
        bio: document.getElementById("qa-bio").value.trim(),
        avatarUrl,
        avatarKey,
        linkedEmail: "",
        socialLinks: {},
        followersCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      const ref = await addDoc(collection(db, "authors"), docData);
      await logAudit("quick_create_author", "author", ref.id, `إنشاء سريع للمؤلف ${name}`);
      closeSubModal();
      showToast(`تم إنشاء المؤلف «${name}» وربطه بالكتاب.`, "success");
      onCreated({ id: ref.id, ...docData });
    } catch (err) {
      btn.disabled = false;
      showToast(err.message || "فشل إنشاء المؤلف.", "danger");
    }
  };
}

/* ============================================================================
 * قسم إدارة الإكسسوارات الأدبية
 * ========================================================================== */

function renderAccessoriesSection(currency) {
  return `
    <section class="glass-card section-card">
      ${state.accessories.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="package-open"></i>
          <p>لا توجد إكسسوارات مضافة بعد. يمكنك إضافة فواصل كتب، أكواب، أو هدايا أدبية.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>الإكسسوار</th>
                <th>السعر</th>
                <th>المخزون</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${state.accessories.map((item) => `
                <tr>
                  <td>
                    <div class="item-cell">
                      ${item.imageUrl
                        ? `<img class="item-thumb" src="${escapeHtml(item.imageUrl)}" alt="" />`
                        : `<div class="item-thumb"><i data-lucide="sparkles"></i></div>`
                      }
                      <div>
                        <strong>${escapeHtml(item.title)}</strong>
                        <div class="text-muted" style="font-size:0.8rem;">${escapeHtml((item.description || "").slice(0, 60))}</div>
                      </div>
                    </div>
                  </td>
                  <td><strong>${formatCurrency(item.price || 0, currency)}</strong></td>
                  <td>${item.stock ?? 0}</td>
                  <td>
                    <span class="badge ${item.active !== false ? "badge-success" : "badge-danger"}">
                      ${item.active !== false ? "ظاهر" : "مخفي"}
                    </span>
                  </td>
                  <td>
                    <div class="actions-inline">
                      <button class="btn btn-ghost btn-sm" data-edit-acc="${item.id}">
                        <i data-lucide="pencil"></i>
                        <span>تعديل</span>
                      </button>
                      <button class="btn btn-danger btn-sm" data-delete-acc="${item.id}">
                        <i data-lucide="trash-2"></i>
                        <span>حذف</span>
                      </button>
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    </section>
  `;
}

function bindAccessoriesEvents(container) {
  const btnAdd = container.querySelector("#btn-add-accessory");
  if (btnAdd) btnAdd.onclick = () => openAccessoryModal(null, container);

  container.querySelectorAll("[data-edit-acc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.accessories.find((a) => a.id === btn.getAttribute("data-edit-acc"));
      if (item) openAccessoryModal(item, container);
    });
  });

  container.querySelectorAll("[data-delete-acc]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const item = state.accessories.find((a) => a.id === btn.getAttribute("data-delete-acc"));
      if (!item) return;
      const ok = await confirmAction({
        title: "حذف الإكسسوار",
        message: `هل تريد حذف «${item.title}» نهائياً؟`,
        danger: true
      });
      if (!ok) return;

      if (item.imageKey) await deleteFromBridge(item.imageKey).catch(() => {});
      await deleteDoc(doc(db, "accessories", item.id));
      await logAudit("delete_accessory", "accessory", item.id, `حذف إكسسوار ${item.title}`);
      showToast("تم حذف الإكسسوار.", "success");
      await loadData();
      renderView(container);
    });
  });
}

function openAccessoryModal(item, container) {
  const isEdit = Boolean(item);
  let imageUrl = item?.imageUrl || "";
  let imageKey = item?.imageKey || "";

  openModal({
    title: isEdit ? `تعديل: ${item.title}` : "إضافة إكسسوار أدبي جديد",
    icon: "sparkles",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">اسم الإكسسوار *</label>
          <input type="text" id="acc-title" class="form-control" value="${escapeHtml(item?.title || "")}" placeholder="مثال: فاصل كتاب معدني مذهّب" />
        </div>
        <div class="form-group">
          <label class="form-label">السعر *</label>
          <input type="number" step="0.01" min="0" id="acc-price" class="form-control" value="${item?.price ?? 0}" />
        </div>
        <div class="form-group">
          <label class="form-label">الكمية المتوفرة</label>
          <input type="number" min="0" id="acc-stock" class="form-control" value="${item?.stock ?? 20}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">الوصف</label>
          <textarea id="acc-desc" class="form-control">${escapeHtml(item?.description || "")}</textarea>
        </div>
        <div class="form-group full-span">
          <label class="form-label">صورة المنتج</label>
          <input type="file" id="acc-image-file" accept="image/*" class="form-control" />
          <small id="acc-img-status" class="form-hint">${imageUrl ? "الصورة الحالية مرفوعة." : ""}</small>
        </div>
        <div class="form-group full-span">
          <label class="check-pill">
            <input type="checkbox" id="acc-active" ${item?.active !== false ? "checked" : ""} />
            <span>إظهار المنتج في المتجر</span>
          </label>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-acc-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-acc-save">
        <i data-lucide="save"></i>
        <span>حفظ الإكسسوار</span>
      </button>
    `
  });

  document.getElementById("acc-image-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const status = document.getElementById("acc-img-status");
    status.textContent = "جاري رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/accessories");
      imageUrl = res.url;
      imageKey = res.key;
      status.textContent = "تم رفع صورة المنتج بنجاح.";
    } catch (err) {
      status.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("btn-acc-cancel").onclick = closeModal;
  document.getElementById("btn-acc-save").onclick = async () => {
    const title = document.getElementById("acc-title").value.trim();
    if (!title) {
      showToast("يرجى إدخال اسم الإكسسوار.", "warning");
      return;
    }

    const payload = {
      title,
      price: Number(document.getElementById("acc-price").value || 0),
      stock: Number(document.getElementById("acc-stock").value || 0),
      description: document.getElementById("acc-desc").value.trim(),
      imageUrl,
      imageKey,
      active: document.getElementById("acc-active").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) {
      await updateDoc(doc(db, "accessories", item.id), payload);
      await logAudit("update_accessory", "accessory", item.id, `تعديل إكسسوار ${title}`);
    } else {
      const ref = await addDoc(collection(db, "accessories"), { ...payload, createdAt: serverTimestamp() });
      await logAudit("create_accessory", "accessory", ref.id, `إضافة إكسسوار ${title}`);
    }

    closeModal();
    showToast("تم حفظ الإكسسوار بنجاح.", "success");
    await loadData();
    renderView(container);
  };
}
