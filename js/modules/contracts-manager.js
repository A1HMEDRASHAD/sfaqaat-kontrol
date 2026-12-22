import {
  db, collection, doc, getDocs, addDoc, updateDoc, deleteDoc,
  query, limit, serverTimestamp
} from "../core/firebase-client.js";
import { authorAvatarSrc } from "../core/author-avatar.js";
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { CONTRACT_TYPES, CONTRACT_STATUSES, validateContract } from "../core/catalog.js";
import { flag, kontrolFeatureVisible, hiddenFeatureBanner } from "../core/features.js";
import { can, getAccessState, logAudit } from "../core/permissions.js";
import {
  refreshIcons, escapeHtml, safeUrl, showToast, confirmAction,
  openModal, closeModal, attachSmartSearch, formatDateArabic,
  bindFormDraft, clearFormDraft,
  warnLoadFailure
} from "../core/ui.js";

/**
 * التعاقدات: محتوى جديد يُنشأ يدوياً من هنا فقط (source:"manual")،
 * لا استيراد ولا تعاقدات قديمة من المدونة. كل تعاقد مرتبط بكتابه وكاتبه
 * ويظهر في المتجر كبطاقة فاخرة داخل الفعاليات متى فُعّلت مفاتيحه.
 * خلف مفتاح kontrol.contracts (مطفأ افتراضياً) وصلاحيات contracts.*.
 */
let state = { contracts: [], books: [], authors: [], filter: "all", search: "" };

const STATUS_BADGE = { draft: "badge-warning", published: "badge-success", archived: "badge-neutral" };

export async function render(container, ctx = {}) {
  if (!kontrolFeatureVisible("kontrol.contracts") || !can("contracts.view")) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="file-signature"></i><p>قسم التعاقدات غير مفعّل أو بلا صلاحية عرض.</p></div>`;
    refreshIcons(container);
    return;
  }
  const [cSnap, bSnap, aSnap] = await Promise.all([
    getDocs(query(collection(db, "contracts"), limit(200))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "books"), limit(300))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "authors"), limit(300))).catch((e) => warnLoadFailure(e))
  ]);
  state.contracts = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (Number(b.pinned) - Number(a.pinned)) ||
      ((b.announcedAt || "").localeCompare(a.announcedAt || "")) ||
      ((b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
  state.books = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.authors = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  renderMain(container, ctx);
}

function visibleContracts() {
  const q = state.search.trim().toLowerCase();
  return state.contracts.filter((c) => {
    if (state.filter !== "all" && (c.status || "draft") !== state.filter) return false;
    if (!q) return true;
    return `${c.title || ""} ${c.authorName || ""} ${c.bookTitle || ""} ${c.upcomingTitle || ""}`
      .toLowerCase().includes(q);
  });
}

function renderMain(container, ctx) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.(can("contracts.create")
    ? `<button type="button" class="btn btn-primary btn-sm" id="btn-contract-new"><i data-lucide="file-plus-2"></i><span>تعاقد جديد</span></button>`
    : "");

  const list = visibleContracts();
  container.innerHTML = `
    ${hiddenFeatureBanner("kontrol.contracts")}
    ${!flag("contracts.tab") ? `<div class="alert-box alert-info" style="margin-bottom:12px;">
      تبويبة التعاقدات في المتجر مطفأة حالياً (مفتاح «تبويبة تعاقدات الدار في المتجر»).
      النشر هنا يحفظ التعاقد منشوراً في البيانات، ولا يظهر للزوار حتى يُفعَّل المفتاح ويُنفَّذ عرض المتجر.
    </div>` : ""}
    <div class="filter-pills-row">
      ${[["all", "الكل"], ["published", "منشور"], ["draft", "مسودات"], ["archived", "مؤرشف"]]
        .map(([id, label]) => `<button type="button" class="filter-pill ${state.filter === id ? "active" : ""}" data-contract-filter="${id}">${label}</button>`).join("")}
    </div>
    <div class="form-group" style="margin-bottom:12px;">
      <input type="search" id="contract-search" class="form-control" placeholder="ابحث بعنوان التعاقد أو المؤلف أو الكتاب..."
        value="${escapeHtml(state.search)}" />
    </div>
    ${list.length === 0
      ? `<div class="glass-card empty-state"><i data-lucide="file-signature"></i><p>لا تعاقدات بعد. أنشئ أول تعاقد واربطه بكتابه وكاتبه.</p></div>`
      : `<div class="entity-cards-list">
          ${list.map((c) => `
            <article class="glass-card slim-card" data-open-contract="${escapeHtml(c.id)}">
              ${safeUrl(c.imageUrl)
                ? `<img class="slim-thumb square" src="${escapeHtml(safeUrl(c.imageUrl))}" alt="" width="50" height="50" loading="lazy" decoding="async" />`
                : `<div class="slim-thumb square"><i data-lucide="file-signature"></i></div>`}
              <div class="slim-body">
                <div class="slim-title">${escapeHtml(c.title || "تعاقد")}</div>
                <div class="slim-sub">${escapeHtml([c.authorName, c.bookTitle || c.upcomingTitle].filter(Boolean).join(" • ") || "بلا ارتباط بعد")}</div>
                <div class="slim-meta">
                  <span class="badge ${STATUS_BADGE[c.status] || "badge-neutral"}">${CONTRACT_STATUSES[c.status] || "مسودة"}</span>
                  <span class="badge badge-brand">${CONTRACT_TYPES[c.type] || CONTRACT_TYPES.other}</span>
                  ${c.pinned ? `<span class="badge badge-gold">مثبّت</span>` : ""}
                  ${c.announcedAt ? `<span class="badge badge-neutral">${escapeHtml(c.announcedAt)}</span>` : ""}
                </div>
              </div>
              <i data-lucide="chevron-left" class="slim-chevron"></i>
            </article>`).join("")}
        </div>`}
  `;

  document.getElementById("btn-contract-new")?.addEventListener("click", () => openContractModal(null, container, ctx));
  container.querySelectorAll("[data-contract-filter]").forEach((btn) => {
    btn.addEventListener("click", () => { state.filter = btn.getAttribute("data-contract-filter"); renderMain(container, ctx); });
  });
  container.querySelector("#contract-search")?.addEventListener("input", (e) => {
    state.search = e.target.value;
    const pos = e.target.selectionStart;
    renderMain(container, ctx);
    const input = container.querySelector("#contract-search");
    input?.focus();
    input?.setSelectionRange(pos, pos);
  });
  container.querySelectorAll("[data-open-contract]").forEach((card) => {
    card.addEventListener("click", () => {
      const c = state.contracts.find((x) => x.id === card.getAttribute("data-open-contract"));
      if (c) openContractModal(c, container, ctx);
    });
  });
  refreshIcons(container);
}

/** بطاقة المعاينة الحية: نفس لغة بطاقة التعاقد الفاخرة في المتجر. */
function previewHtml(d) {
  const img = safeUrl(d.imageUrl);
  return `
    <div class="contract-preview">
      ${img ? `<img class="contract-preview-img" src="${escapeHtml(img)}" alt="${escapeHtml(d.imageAlt || "")}" />`
        : `<div class="contract-preview-img" style="display:flex;align-items:center;justify-content:center;"><i data-lucide="image" style="width:40px;height:40px;opacity:.45;"></i></div>`}
      <div class="contract-preview-body">
        <span class="badge badge-brand">${CONTRACT_TYPES[d.type] || CONTRACT_TYPES.other}</span>
        ${d.pinned ? `<span class="badge badge-gold">مثبّت</span>` : ""}
        <h4>${escapeHtml(d.title || "عنوان التعاقد")}</h4>
        <p>${escapeHtml(d.summary || "ملخص التعاقد يظهر هنا كما سيراه الزائر في بطاقة المتجر.")}</p>
        <div class="chip-row">
          ${d.authorName ? `<span class="badge badge-neutral">${escapeHtml(d.authorName)}</span>` : ""}
          ${(d.bookTitle || d.upcomingTitle) ? `<span class="badge badge-neutral">${escapeHtml(d.bookTitle || d.upcomingTitle)}</span>` : ""}
          ${d.announcedAt ? `<span class="badge badge-neutral">${escapeHtml(d.announcedAt)}</span>` : ""}
        </div>
      </div>
    </div>`;
}

function openContractModal(contract, container, ctx) {
  const isNew = !contract;
  const draftKey = isNew ? "contract_new" : "";
  const linked = {
    authorId: contract?.authorId || "", authorName: contract?.authorName || "",
    bookId: contract?.bookId || "", bookTitle: contract?.bookTitle || "",
    imageUrl: contract?.imageUrl || "", imageKey: contract?.imageKey || ""
  };

  openModal({
    title: isNew ? "نشر تعاقد جديد" : "تعديل تعاقد",
    icon: "file-signature",
    size: "lg",
    bodyHtml: `
      <div class="two-col-grid">
        <div>
          <div class="form-grid">
            <div class="form-group full-span">
              <label class="form-label">عنوان التعاقد *</label>
              <input type="text" id="ct-title" class="form-control" value="${escapeHtml(contract?.title || "")}"
                placeholder="مثال: تعاقد الدار مع الكاتب... على رواية..." />
            </div>
            <div class="form-group">
              <label class="form-label">نوع التعاقد</label>
              <select id="ct-type" class="form-control">
                ${Object.entries(CONTRACT_TYPES).map(([id, label]) =>
                  `<option value="${id}" ${contract?.type === id ? "selected" : ""}>${label}</option>`).join("")}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">تاريخ الإعلان</label>
              <input type="date" id="ct-date" class="form-control"
                value="${escapeHtml(contract?.announcedAt || new Date().toISOString().slice(0, 10))}" />
            </div>
            <div class="form-group full-span">
              <label class="form-label">ملخص البطاقة * عند النشر</label>
              <textarea id="ct-summary" class="form-control" style="min-height:64px;"
                placeholder="سطران يلخصان التعاقد كما يظهران في البطاقة">${escapeHtml(contract?.summary || "")}</textarea>
            </div>
            <div class="form-group full-span">
              <label class="form-label">نص إعلان التعاقد الكامل</label>
              <textarea id="ct-body" class="form-control" style="min-height:110px;"
                placeholder="نص عادي، فقرات مفصولة بسطر فارغ">${escapeHtml(contract?.body || "")}</textarea>
            </div>
            <div class="form-group" style="position:relative;">
              <label class="form-label">الكاتب المرتبط (بحث ذكي)</label>
              <input type="text" id="ct-author" class="form-control" autocomplete="off"
                value="${escapeHtml(linked.authorName)}" placeholder="اكتب حرفين من اسم الكاتب" />
              <div id="ct-author-results" class="smart-dropdown hidden"></div>
            </div>
            <div class="form-group" style="position:relative;">
              <label class="form-label">الكتاب المرتبط (بحث ذكي)</label>
              <input type="text" id="ct-book" class="form-control" autocomplete="off"
                value="${escapeHtml(linked.bookTitle)}" placeholder="اكتب حرفين من عنوان الكتاب" />
              <div id="ct-book-results" class="smart-dropdown hidden"></div>
            </div>
            <div class="form-group full-span">
              <label class="form-label">أو عنوان قادم لم يُنشر بعد</label>
              <input type="text" id="ct-upcoming" class="form-control" value="${escapeHtml(contract?.upcomingTitle || "")}" />
            </div>
            <div class="form-group full-span">
              <label class="form-label">صورة التعاقد * عند النشر (16:9)</label>
              <input type="file" id="ct-image" class="form-control" accept="image/*" />
              <small class="form-hint" id="ct-image-state">${linked.imageUrl ? "توجد صورة محفوظة؛ اختيار ملف جديد يستبدلها." : "لم تُرفع صورة بعد."}</small>
            </div>
            <div class="form-group">
              <label class="form-label">نص زر الرابط (اختياري)</label>
              <input type="text" id="ct-cta-text" class="form-control" value="${escapeHtml(contract?.ctaText || "")}" />
            </div>
            <div class="form-group">
              <label class="form-label">رابط الزر https (اختياري)</label>
              <input type="url" id="ct-cta-url" class="form-control ltr-text" dir="ltr" value="${escapeHtml(contract?.ctaUrl || "")}" />
            </div>
            <div class="form-group full-span">
              <div class="switch-row">
                <span>تثبيت أعلى قائمة التعاقدات</span>
                <label class="switch-control">
                  <input type="checkbox" id="ct-pinned" ${contract?.pinned ? "checked" : ""} />
                  <span class="switch-slider"></span>
                </label>
              </div>
            </div>
          </div>
        </div>
        <div>
          <p class="form-hint" style="margin-bottom:8px;">معاينة حية لبطاقة المتجر:</p>
          <div id="ct-preview">${previewHtml(contract || {})}</div>
          ${!isNew && can("contracts.delete") ? `
            <button type="button" class="btn btn-ghost btn-sm" id="btn-ct-delete" style="margin-top:14px;color:var(--danger);">
              <i data-lucide="trash-2"></i><span>حذف التعاقد وصورته نهائياً</span>
            </button>` : ""}
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-ct-cancel">تراجع</button>
      ${can("contracts.edit") || can("contracts.create") ? `
        <button type="button" class="btn btn-ghost" id="btn-ct-draft"><i data-lucide="file-pen"></i><span>حفظ مسودة</span></button>` : ""}
      ${can("contracts.publish") ? `
        ${contract?.status === "published"
          ? `<button type="button" class="btn btn-ghost" id="btn-ct-archive"><i data-lucide="archive"></i><span>أرشفة</span></button>`
          : ""}
        <button type="button" class="btn btn-primary" id="btn-ct-publish"><i data-lucide="send"></i><span>نشر التعاقد</span></button>` : ""}
    `
  });

  const body = document.getElementById("modal-body");
  const val = (id) => body.querySelector(id)?.value.trim() || "";
  const collect = () => ({
    title: val("#ct-title"),
    type: val("#ct-type") || "other",
    summary: val("#ct-summary"),
    body: val("#ct-body"),
    authorId: linked.authorId,
    authorName: linked.authorId ? linked.authorName : "",
    bookId: linked.bookId,
    bookTitle: linked.bookId ? linked.bookTitle : "",
    upcomingTitle: val("#ct-upcoming"),
    imageUrl: linked.imageUrl,
    imageKey: linked.imageKey,
    imageAlt: val("#ct-title"),
    announcedAt: val("#ct-date"),
    pinned: body.querySelector("#ct-pinned")?.checked === true,
    ctaText: val("#ct-cta-text"),
    ctaUrl: val("#ct-cta-url")
  });
  const refreshPreview = () => {
    body.querySelector("#ct-preview").innerHTML = previewHtml(collect());
    refreshIcons(body.querySelector("#ct-preview"));
  };
  body.addEventListener("input", refreshPreview);
  body.addEventListener("change", refreshPreview);

  // ربط الكاتب والكتاب بالبحث الذكي؛ كتابة يدوية بلا اختيار تفك الربط
  const authorInput = body.querySelector("#ct-author");
  authorInput.addEventListener("input", () => { if (authorInput.value.trim() !== linked.authorName) { linked.authorId = ""; linked.authorName = ""; } });
  attachSmartSearch({
    inputEl: authorInput,
    dropdownEl: body.querySelector("#ct-author-results"),
    getItems: () => state.authors.map((a) => ({ id: a.id, title: a.name || "مؤلف", subtitle: "مؤلف بالدار", image: authorAvatarSrc(a) })),
    onSelect: (item) => { linked.authorId = item.id; linked.authorName = item.title; authorInput.value = item.title; refreshPreview(); }
  });
  const bookInput = body.querySelector("#ct-book");
  bookInput.addEventListener("input", () => { if (bookInput.value.trim() !== linked.bookTitle) { linked.bookId = ""; linked.bookTitle = ""; } });
  attachSmartSearch({
    inputEl: bookInput,
    dropdownEl: body.querySelector("#ct-book-results"),
    getItems: () => state.books.map((b) => ({ id: b.id, title: b.title || "كتاب", subtitle: b.authorName || "كتاب بالدار", image: b.coverUrl || "" })),
    onSelect: (item) => {
      linked.bookId = item.id; linked.bookTitle = item.title; bookInput.value = item.title;
      // ربط تلقائي بكاتب الكتاب إن لم يُختر كاتب بعد
      const book = state.books.find((b) => b.id === item.id);
      if (!linked.authorId && book?.authorId) {
        linked.authorId = book.authorId;
        linked.authorName = book.authorName || "";
        authorInput.value = linked.authorName;
      }
      refreshPreview();
    }
  });

  body.querySelector("#ct-image")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!can("files.upload_public") && !can("contracts.create") && !can("contracts.edit")) {
      return showToast("لا صلاحية رفع صور.", "warning");
    }
    const stateEl = body.querySelector("#ct-image-state");
    stateEl.textContent = "جارٍ رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/contracts", {
        oldKey: linked.imageKey !== (contract?.imageKey || "") ? linked.imageKey : "",
        onProgress: (pct) => { stateEl.textContent = `جارٍ رفع الصورة ${pct}%`; }
      });
      linked.imageUrl = safeUrl(res.url || res.publicUrl || "");
      linked.imageKey = res.key || "";
      stateEl.textContent = linked.imageUrl ? "رُفعت الصورة." : "رُفعت الصورة بلا رابط عرض؛ راجع الجسر.";
      refreshPreview();
    } catch (err) {
      stateEl.textContent = "تعذر رفع الصورة.";
      showToast(err?.message || "تعذر رفع صورة التعاقد.", "danger");
    }
  });

  if (draftKey) bindFormDraft(draftKey, body);

  const save = async (status) => {
    const data = collect();
    const errors = validateContract(data, { forPublish: status === "published" });
    if (errors.length) return showToast(errors[0], "warning");
    if (status === "published" && !can("contracts.publish")) return showToast("لا صلاحية نشر تعاقدات.", "warning");
    const actor = getAccessState();
    const payload = {
      ...data,
      ctaUrl: data.ctaUrl ? safeUrl(data.ctaUrl) : "",
      status,
      source: "manual",
      updatedBy: actor.email,
      updatedAt: serverTimestamp(),
      ...(status === "published" && contract?.status !== "published"
        ? { publishedAt: serverTimestamp() } : {})
    };
    try {
      let id = contract?.id;
      if (isNew) {
        const ref = await addDoc(collection(db, "contracts"), {
          ...payload, createdBy: actor.email, createdAt: serverTimestamp()
        });
        id = ref.id;
      } else {
        await updateDoc(doc(db, "contracts", id), payload);
        if (contract?.imageKey && contract.imageKey !== linked.imageKey) await deleteFromBridge(contract.imageKey).catch(() => {});
      }
      await logAudit(status === "published" ? "publish_contract" : "save_contract",
        "contract", id, `${status === "published" ? "نشر" : "حفظ"} تعاقد «${data.title}»`);
      if (draftKey) clearFormDraft(draftKey);
      closeModal();
      showToast(status === "published" ? "نُشر التعاقد." : "حُفظت المسودة.", "success");
      await render(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر حفظ التعاقد.", "danger");
    }
  };

  document.getElementById("btn-ct-cancel")?.addEventListener("click", closeModal);
  const runCtAction = async (btn, status, confirmOpts = null) => {
    if (!btn || btn.disabled) return;
    if (confirmOpts) {
      const ok = await confirmAction(confirmOpts);
      if (!ok) return;
    }
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    btn.textContent = status === "published" ? "جارٍ النشر..." : status === "archived" ? "جارٍ الأرشفة..." : "جارٍ الحفظ...";
    try {
      await save(status);
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.removeAttribute("aria-busy");
        btn.innerHTML = orig;
      }
    }
  };
  document.getElementById("btn-ct-draft")?.addEventListener("click", (e) => runCtAction(e.currentTarget, "draft"));
  document.getElementById("btn-ct-publish")?.addEventListener("click", (e) => runCtAction(e.currentTarget, "published", {
    title: "نشر التعاقد",
    message: "هل أنت متأكد من نشر هذا التعاقد مباشرةً للجمهور على المتجر؟",
    confirmText: "نعم، نشر الآن",
    cancelText: "تراجع"
  }));
  document.getElementById("btn-ct-archive")?.addEventListener("click", (e) => runCtAction(e.currentTarget, "archived", {
    title: "أرشفة التعاقد",
    message: "هل أنت متأكد من أرشفة هذا التعاقد وإخفائه من المتجر؟",
    confirmText: "نعم، أرشفة",
    cancelText: "تراجع",
    danger: true
  }));
  document.getElementById("btn-ct-delete")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const ok = await confirmAction({
      title: "حذف تعاقد",
      message: `هل أنت متأكد من حذف «${contract.title}» وصورته نهائياً؟ الأرشفة تحفظه مخفياً دون حذف.`,
      danger: true
    });
    if (!ok) return;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      await deleteDoc(doc(db, "contracts", contract.id));
      if (contract.imageKey) await deleteFromBridge(contract.imageKey).catch(() => {});
      await logAudit("delete_contract", "contract", contract.id, `حذف تعاقد «${contract.title}»`);
      closeModal();
      showToast("حُذف التعاقد.", "success");
      await render(container, ctx);
    } catch (err) {
      showToast(err?.message || "تعذر حذف التعاقد.", "danger");
    }
  });
}
