import {
  db,
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  writeBatch,
  serverTimestamp
} from "../core/firebase-client.js";
import {
  uploadToBridge,
  deleteFromBridge,
  saveBookPrivateViaBridge,
  fetchBookPrivateViaBridge, fetchAuthorsPrivateViaBridge, saveAuthorPrivateViaBridge
} from "../core/bridge-client.js";
import { can, logAudit } from "../core/permissions.js";
import { planAuthorLinkFix } from "../core/author-link-fix.js";
import { inferGenderFromName, authorAvatarSrc, authorBannerSrc } from "../core/author-avatar.js";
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
  warnLoadFailure
} from "../core/ui.js";

// شارة التوثيق الصارمة: isVerified===true وبريد مرتبط معاً؛ أي شرط ناقص = لا شارة
function isStrictlyVerifiedAuthor(author) {
  return Boolean(
    author &&
    author.isVerified === true &&
    (String(author.linkedEmail || "").trim() !== "" || author.hasLinkedEmail === true)
  );
}
function verifiedBadgeHtml() {
  return `<span class="verified-crimson" title="مؤلف موثّق لدى الدار"><i data-lucide="badge-check"></i></span>`;
}

let authorsList = [];
let booksList = [];
let bookCountByAuthorId = new Map();
let selectedAuthorId = null;
let searchText = "";

export async function render(container, ctx = {}) {
  if (!can("authors.view") && !can("authors") && !can("books.view")) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>عرض المؤلفين يحتاج صلاحية authors.view.</p></div>`;
    refreshIcons(container);
    return;
  }
  await loadAuthorsData();
  if (ctx.focusId) selectedAuthorId = ctx.focusId;

  if (selectedAuthorId) {
    const au = authorsList.find((a) => a.id === selectedAuthorId);
    if (au) {
      await renderAuthorDetailPage(container, au, ctx);
      return;
    }
    selectedAuthorId = null;
  }

  renderAuthorsList(container, ctx);
}

async function loadAuthorsData() {
  const [aSnap, bSnap, privateEmails] = await Promise.all([
    getDocs(query(collection(db, "authors"), limit(300))),
    getDocs(query(collection(db, "books"), limit(500))),
    // قيمة البريد من authors_private عند الجسر؛ العام يحمل العلم فقط
    fetchAuthorsPrivateViaBridge().catch(() => ({}))
  ]);
  authorsList = aSnap.docs
    .map((d) => ({ id: d.id, ...d.data(),
      linkedEmail: privateEmails[d.id] || d.data().linkedEmail || "",
      hasLinkedEmail: Boolean(privateEmails[d.id] || d.data().linkedEmail) ||
        d.data().hasLinkedEmail === true }))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  booksList = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // حساب عدد الكتب لكل مؤلف بمرور واحد O(M) بدلاً من filter داخل حلقة العرض O(N*M)
  bookCountByAuthorId = new Map();
  for (const b of booksList) {
    if (!b.authorId) continue;
    bookCountByAuthorId.set(b.authorId, (bookCountByAuthorId.get(b.authorId) || 0) + 1);
  }
  AppStore.cache.authors = authorsList;
}

// يربط كل كتاب بمؤلفه المكتوب عليه، ينشئ ملفات المؤلفين الناقصين،
// ويحذف «غير معروف»/المكرر اليتيم ويخفي أي مؤلف بلا كتب. آمن للتكرار.
async function applyAuthorLinkFix(container, ctx) {
  if (!can("authors.edit") || !can("books.edit")) {
    return showToast("إصلاح ربط المؤلفين يتطلب صلاحيتي authors.edit وbooks.edit.", "warning");
  }
  await loadAuthorsData();
  const plan = planAuthorLinkFix(authorsList, booksList);
  const total = plan.createNames.length + plan.relink.length + plan.orphans.length;
  if (!total) {
    showToast("كل كاتب مرتبط بأعماله، لا شيء يحتاج إصلاحاً.", "success");
    return;
  }
  const ok = await confirmAction({
    title: "إصلاح ربط المؤلفين",
    message: `سيُنشأ ${plan.createNames.length} مؤلفاً ناقصاً، ويُعاد ربط ${plan.relink.length} كتاباً بمؤلفه الصحيح، ويُعالج ${plan.orphans.length} مؤلفاً يتيماً (حذف «غير معروف»/المكرر وإخفاء الباقي). لا تُحذف أي كتب.`,
    confirmText: "نعم، أصلح الربط"
  });
  if (!ok) return;
  try {
    showToast("جارٍ إصلاح ربط المؤلفين...", "info");
    const idByName = new Map(authorsList.map((a) => [a.name, a.id]));
    for (const name of plan.createNames) {
      const ref = await addDoc(collection(db, "authors"), {
        name, bio: "", avatarUrl: "", bannerUrl: "", avatarKey: "", bannerKey: "",
        hasLinkedEmail: false, isVerified: false, followersCount: 0, socialLinks: {},
        createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      idByName.set(name, ref.id);
      await logAudit("create_author", "author", ref.id, `إنشاء مؤلف ناقص أثناء إصلاح الربط: ${name}`);
    }
    let batch = writeBatch(db);
    let ops = 0;
    const flush = async () => { if (ops) { await batch.commit(); batch = writeBatch(db); ops = 0; } };
    for (const r of plan.relink) {
      const toId = r.toId || idByName.get(r.toName);
      if (!toId) continue;
      batch.update(doc(db, "books", r.bookId), { authorId: toId, authorName: r.toName, updatedAt: serverTimestamp() });
      if (++ops >= 400) await flush();
    }
    for (const o of plan.orphans) {
      if (o.action === "delete") batch.delete(doc(db, "authors", o.id));
      else batch.update(doc(db, "authors", o.id), { hidden: true, updatedAt: serverTimestamp() });
      if (++ops >= 400) await flush();
    }
    await flush();
    await logAudit("fix_author_links", "author", "", `إصلاح ربط المؤلفين: إنشاء ${plan.createNames.length}، إعادة ربط ${plan.relink.length} كتاباً، معالجة ${plan.orphans.length} يتيماً`);
    showToast(`تم: أُنشئ ${plan.createNames.length} مؤلفاً وأُعيد ربط ${plan.relink.length} كتاباً وعولج ${plan.orphans.length} يتيماً.`, "success");
    await loadAuthorsData();
    renderAuthorsList(container, ctx);
  } catch (err) {
    console.error(err);
    showToast("تعذر إصلاح الربط: " + (err?.message || err), "error");
  }
}

function renderAuthorsList(container, ctx) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.(`
    ${(can("authors.edit") && can("books.edit")) ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-fix-author-links">
      <i data-lucide="link-2"></i>
      <span>إصلاح ربط المؤلفين</span>
    </button>` : ""}
    ${can("authors.create") ? `<button type="button" class="btn btn-primary btn-sm" id="btn-new-author-top">
      <i data-lucide="user-plus"></i>
      <span>إضافة مؤلف</span>
    </button>` : ""}
  `);

  const q = searchText.trim().toLowerCase();
  const filtered = authorsList.filter((a) =>
    !q || `${a.name || ""} ${a.linkedEmail || ""}`.toLowerCase().includes(q)
  );

  container.innerHTML = `
    <div class="glass-card section-card" style="padding:12px 14px;">
      <input
        type="search"
        id="authors-smart-filter"
        class="form-control"
        placeholder="بحث ذكي باسم المؤلف أو بريده المرتبط..."
        value="${escapeHtml(searchText)}"
      />
    </div>

    ${filtered.length === 0 ? `
      <div class="glass-card empty-state">
        <i data-lucide="feather"></i>
        <p>لا يوجد مؤلفون مطابقون للبحث.</p>
      </div>
    ` : `
      <div class="entity-cards-list">
        ${filtered.map((a) => {
          const count = bookCountByAuthorId.get(a.id) || 0;
          const verified = isStrictlyVerifiedAuthor(a);
          return `
            <article class="glass-card slim-card" data-open-author="${escapeHtml(a.id)}">
              <img class="slim-thumb circle" src="${escapeHtml(authorAvatarSrc(a))}" alt="" width="50" height="50" loading="lazy" decoding="async" />
              <div class="slim-body">
                <div class="slim-title" style="display:flex;align-items:center;gap:6px;">
                  <span>${escapeHtml(a.name)}</span>
                  ${verified ? verifiedBadgeHtml() : ""}
                </div>
                <div class="slim-sub ltr-text" style="text-align:right;">
                  ${a.linkedEmail ? escapeHtml(a.linkedEmail) : "غير مرتبط بحساب قارئ"}
                </div>
                <div class="slim-meta">
                  <span class="badge badge-brand">${count} كتاب</span>
                  <span class="badge badge-neutral">${safeNumber(a.followersCount)} متابع</span>
                </div>
              </div>
              <i data-lucide="chevron-left" class="slim-chevron"></i>
            </article>
          `;
        }).join("")}
      </div>
    `}
  `;

  document.getElementById("btn-new-author-top")?.addEventListener("click", () => openAuthorModal(null, container, ctx));
  document.getElementById("btn-fix-author-links")?.addEventListener("click", () => applyAuthorLinkFix(container, ctx));

  const searchEl = container.querySelector("#authors-smart-filter");
  searchEl?.addEventListener("input", (e) => {
    searchText = e.target.value;
    renderAuthorsList(container, ctx);
    const next = container.querySelector("#authors-smart-filter");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll("[data-open-author]").forEach((card) => {
    card.addEventListener("click", () => {
      selectedAuthorId = card.getAttribute("data-open-author");
      const found = authorsList.find((x) => x.id === selectedAuthorId);
      if (found) renderAuthorDetailPage(container, found, ctx);
    });
  });

  refreshIcons(container);
}

async function renderAuthorDetailPage(container, au, ctx) {
  ctx.setHeadingActions?.("");
  const authorDock = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { selectedAuthorId = null; renderAuthorsList(container, ctx); } }
  ];
  if (can("authors.edit")) {
    authorDock.push({ id: "edit", label: "تعديل وربط", icon: "pencil", variant: "primary", onClick: () => openAuthorModal(au, container, ctx) });
  }
  if (can("authors.delete")) {
    authorDock.push({
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        if (!can("authors.delete")) return showToast("لا صلاحية حذف المؤلفين.", "warning");
        const ok = await confirmAction({
          title: "حذف ملف المؤلف",
          message: `هل تريد حذف المؤلف «${au.name}» نهائياً؟`,
          danger: true
        });
        if (!ok) return;
        await deleteDoc(doc(db, "authors", au.id));
        if (au.avatarKey) await deleteFromBridge(au.avatarKey).catch(() => {});
        if (au.bannerKey) await deleteFromBridge(au.bannerKey).catch(() => {});
        await logAudit("delete_author", "author", au.id, `حذف المؤلف ${au.name}`);
        selectedAuthorId = null;
        showToast("تم حذف المؤلف.", "success");
        await loadAuthorsData();
        renderAuthorsList(container, ctx);
      }
    });
  }
  ctx.setContextualDock?.(authorDock);

  const myBooks = booksList.filter((b) => b.authorId === au.id);
  const totalReads = myBooks.reduce((s, b) => s + safeNumber(b.readsCount), 0);
  const verified = isStrictlyVerifiedAuthor(au);

  // جلب مقتطفات الكاتب لإدارتها (إخفاء/إظهار/حذف) بسقف آمن
  const snipSnap = await getDocs(query(collection(db, "author_snippets"), where("authorId", "==", au.id), limit(100))).catch((e) => warnLoadFailure(e));
  const snippets = snipSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  container.innerHTML = `
    <section class="glass-card" style="overflow:hidden;">
      <img src="${escapeHtml(authorBannerSrc(au))}" style="width:100%;height:128px;object-fit:cover;display:block;" alt="" />
      <div style="padding:0 20px 20px;margin-top:-36px;display:flex;align-items:flex-end;gap:14px;flex-wrap:wrap;">
        <img src="${escapeHtml(authorAvatarSrc(au))}" style="width:82px;height:82px;border-radius:50%;object-fit:cover;border:4px solid var(--card-solid);background:var(--card-solid);" alt="" />
        <div style="flex:1;min-width:180px;padding-top:38px;">
          <h3 style="font-size:1.35rem;display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
            <span>${escapeHtml(au.name)}</span>
            ${verified ? verifiedBadgeHtml() : ""}
          </h3>
          <div class="text-muted ltr-text" style="text-align:right;font-size:0.86rem;">
            ${au.linkedEmail ? `الحساب المرتبط: ${escapeHtml(au.linkedEmail)}` : "غير مرتبط بحساب بعد"}
          </div>
        </div>
      </div>
      <div style="padding:0 20px 20px;">
        <p style="color:var(--text-secondary);font-size:0.92rem;">${escapeHtml(au.bio || "لا توجد نبذة مضافة.")}</p>
      </div>
    </section>

    <div class="detail-info-grid">
      <div class="info-tile"><small>الأعمال المنشورة</small><strong>${myBooks.length} كتاب</strong></div>
      <div class="info-tile"><small>المتابعون</small><strong>${safeNumber(au.followersCount)}</strong></div>
      <div class="info-tile"><small>إجمالي القراءات</small><strong>${totalReads}</strong></div>
      <div class="info-tile"><small>المقتطفات المنشورة</small><strong>${snippets.length}</strong></div>
    </div>

    <section class="glass-card section-card">
      <div class="section-header">
        <h4 class="section-title"><i data-lucide="quote"></i><span>إدارة مقتطفات وتحديثات الكاتب (${snippets.length})</span></h4>
      </div>
      ${snippets.length === 0 ? `<p class="text-muted">لم ينشر الكاتب أي مقتطفات بعد.</p>` : `
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${snippets.map((sn) => `
            <div class="switch-row" style="flex-direction:column;align-items:stretch;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span class="badge ${sn.hiddenByAdmin ? "badge-danger" : "badge-success"}">
                  ${sn.hiddenByAdmin ? "مخفي من الإدارة" : "ظاهر للجمهور"}
                </span>
                <small class="text-muted">${formatDateArabic(sn.createdAt)}</small>
              </div>
              <p style="font-size:0.9rem;">${escapeHtml(sn.text || "")}</p>
              <div style="display:flex;gap:8px;justify-content:flex-end;">
                <button type="button" class="btn btn-ghost btn-sm" data-toggle-snip="${escapeHtml(sn.id)}" data-hidden="${sn.hiddenByAdmin ? "1" : "0"}">
                  ${sn.hiddenByAdmin ? "إظهار المقتطف" : "إخفاء المقتطف"}
                </button>
                <button type="button" class="btn btn-danger btn-sm" data-del-snip="${escapeHtml(sn.id)}">حذف</button>
              </div>
            </div>
          `).join("")}
        </div>
      `}
    </section>
  `;

  container.querySelectorAll("[data-toggle-snip]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-toggle-snip");
      const currentlyHidden = btn.getAttribute("data-hidden") === "1";
      const ok = await confirmAction({
        title: currentlyHidden ? "إظهار المقتطف" : "إخفاء المقتطف",
        message: currentlyHidden
          ? "هل أنت متأكد من إعادة إظهار هذا المقتطف للجمهور؟"
          : "هل أنت متأكد من إخفاء هذا المقتطف عن الجمهور؟",
        confirmText: currentlyHidden ? "نعم، إظهار" : "نعم، إخفاء",
        cancelText: "تراجع",
        danger: !currentlyHidden
      });
      if (!ok) return;
      btn.disabled = true;
      btn.setAttribute("aria-busy", "true");
      try {
        await updateDoc(doc(db, "author_snippets", id), { hiddenByAdmin: !currentlyHidden });
        showToast("تم تحديث حالة المقتطف.", "success");
        renderAuthorDetailPage(container, au, ctx);
      } catch (err) {
        btn.disabled = false;
        btn.removeAttribute("aria-busy");
        showToast(err?.message || "تعذر تحديث حالة المقتطف.", "danger");
      }
    });
  });

  container.querySelectorAll("[data-del-snip]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ok = await confirmAction({ title: "حذف المقتطف", message: "هل أنت متأكد من حذف هذا المقتطف نهائياً؟", danger: true });
      if (!ok) return;
      btn.disabled = true;
      btn.setAttribute("aria-busy", "true");
      try {
        await deleteDoc(doc(db, "author_snippets", btn.getAttribute("data-del-snip")));
        showToast("تم حذف المقتطف.", "success");
        renderAuthorDetailPage(container, au, ctx);
      } catch (err) {
        btn.disabled = false;
        btn.removeAttribute("aria-busy");
        showToast(err?.message || "تعذر حذف المقتطف.", "danger");
      }
    });
  });

  refreshIcons(container);
}

function openAuthorModal(author, container, ctx) {
  const isEdit = Boolean(author);
  let avatarUrl = author?.avatarUrl || "";
  let avatarKey = author?.avatarKey || "";
  let bannerUrl = author?.bannerUrl || "";
  let bannerKey = author?.bannerKey || "";
  const socials = author?.socialLinks || {};

  openModal({
    title: isEdit ? `تعديل المؤلف: ${author.name}` : "إضافة مؤلف جديد",
    icon: "feather",
    size: "md",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">الاسم الرسمي للمؤلف *</label>
          <input type="text" id="au-name" class="form-control" value="${escapeHtml(author?.name || "")}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">البريد المرتبط بحساب المؤلف (يفتح كتبه مجاناً؛ الشارة القرمزية تحتاجه مع تفعيل التوثيق معاً)</label>
          <input type="email" id="au-email" class="form-control ltr-text" value="${escapeHtml(author?.linkedEmail || "")}" placeholder="author@gmail.com" ${can("authors.link_account") ? "" : "readonly"} />
        </div>
        <div class="form-group full-span">
          <label class="check-pill">
            <input type="checkbox" id="au-verified" ${author?.isVerified === true ? "checked" : ""} />
            <span>توثيق المؤلف لدى الدار (الشارة تظهر فقط مع بريد مرتبط أيضاً)</span>
          </label>
        </div>
        <div class="form-group">
          <label class="form-label">الجنس (يُستنتج من الاسم تلقائياً)</label>
          <select id="au-gender" class="form-control">
            <option value="" ${!author?.gender ? "selected" : ""}>تلقائي من الاسم</option>
            <option value="male" ${author?.gender === "male" ? "selected" : ""}>ذكر</option>
            <option value="female" ${author?.gender === "female" ? "selected" : ""}>أنثى</option>
          </select>
          <small class="form-hint">بلا صورة تظهر رسمة افتراضية بلا ملامح وخلفية كتب.</small>
        </div>
        <div class="form-group">
          <label class="form-label">الصورة الشخصية (قابلة للتغيير بصلاحية المؤلفين)</label>
          <input type="file" id="au-avatar-file" accept="image/*" class="form-control" />
          <small id="au-avatar-st" class="form-hint">${safeUrl(avatarUrl) ? "صورة حقيقية مرفوعة؛ الاستبدال يحذف القديمة." : "تظهر الصورة الافتراضية الأنيقة بهوية الدار حتى ترفع صورة حقيقية."}</small>
        </div>
        <div class="form-group">
          <label class="form-label">خلفية البنر (أسلوب X)</label>
          <input type="file" id="au-banner-file" accept="image/*" class="form-control" />
          <small id="au-banner-st" class="form-hint">${safeUrl(bannerUrl) ? "بانر حقيقي مرفوع؛ الاستبدال يحذف القديم." : "يظهر بانر المكتبة الافتراضي بهوية الدار حتى ترفع بانراً حقيقياً."}</small>
        </div>
        <div class="form-group full-span">
          <label class="form-label">النبذة التعريفية</label>
          <textarea id="au-bio" class="form-control">${escapeHtml(author?.bio || "")}</textarea>
        </div>
        <div class="form-group"><label class="form-label">فيسبوك</label><input type="url" id="au-fb" class="form-control ltr-text" value="${escapeHtml(socials.facebook || "")}" /></div>
        <div class="form-group"><label class="form-label">إنستغرام</label><input type="url" id="au-ig" class="form-control ltr-text" value="${escapeHtml(socials.instagram || "")}" /></div>
        <div class="form-group"><label class="form-label">إكس (X)</label><input type="url" id="au-x" class="form-control ltr-text" value="${escapeHtml(socials.x || "")}" /></div>
        <div class="form-group"><label class="form-label">تيك توك</label><input type="url" id="au-tt" class="form-control ltr-text" value="${escapeHtml(socials.tiktok || "")}" /></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-au-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-au-save">حفظ المؤلف</button>
    `
  });

  document.getElementById("au-avatar-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = document.getElementById("au-avatar-st");
    st.textContent = "جاري الرفع...";
    try {
      const res = await uploadToBridge(file, "public/avatars", { oldKey: avatarKey !== (author?.avatarKey || "") ? avatarKey : "" });
      avatarUrl = safeUrl(res.url);
      avatarKey = res.key;
      st.textContent = "تم رفع الصورة.";
    } catch (err) { st.textContent = err.message; }
  });

  document.getElementById("au-banner-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = document.getElementById("au-banner-st");
    st.textContent = "جاري رفع البنر...";
    try {
      const res = await uploadToBridge(file, "public/avatars", { oldKey: bannerKey !== (author?.bannerKey || "") ? bannerKey : "" });
      bannerUrl = safeUrl(res.url);
      bannerKey = res.key;
      st.textContent = "تم رفع خلفية البنر.";
    } catch (err) { st.textContent = err.message; }
  });

  document.getElementById("btn-au-cancel").onclick = closeModal;
  document.getElementById("btn-au-save").onclick = async () => {
    if (isEdit ? !can("authors.edit") : !can("authors.create")) {
      return showToast(isEdit ? "لا صلاحية تعديل المؤلفين." : "لا صلاحية إضافة المؤلفين.", "warning");
    }
    const name = document.getElementById("au-name").value.trim();
    const prevLinkedEmail = (author?.linkedEmail || "").toLowerCase().trim();
    const linkedEmail = can("authors.link_account")
      ? document.getElementById("au-email").value.trim().toLowerCase()
      : prevLinkedEmail;
    if (!name) return showToast("أدخل اسم المؤلف.", "warning");

    const payload = {
      name,
      gender: document.getElementById("au-gender").value || inferGenderFromName(name),
      hasLinkedEmail: linkedEmail !== "",
      isVerified: document.getElementById("au-verified").checked === true,
      bio: document.getElementById("au-bio").value.trim(),
      avatarUrl: safeUrl(avatarUrl),
      avatarKey,
      bannerUrl: safeUrl(bannerUrl),
      bannerKey,
      socialLinks: {
        facebook: safeUrl(document.getElementById("au-fb").value.trim()),
        instagram: safeUrl(document.getElementById("au-ig").value.trim()),
        x: safeUrl(document.getElementById("au-x").value.trim()),
        tiktok: safeUrl(document.getElementById("au-tt").value.trim())
      },
      updatedAt: serverTimestamp()
    };

    let privateSyncFailed = 0;
    let privateSyncTotal = 0;
    if (isEdit) {
      await updateDoc(doc(db, "authors", author.id), payload);
      await saveAuthorPrivateViaBridge({ authorId: author.id, linkedEmail,
        isVerified: payload.isVerified });
      if (author.avatarKey && author.avatarKey !== avatarKey) await deleteFromBridge(author.avatarKey).catch(() => {});
      if (author.bannerKey && author.bannerKey !== bannerKey) await deleteFromBridge(author.bannerKey).catch(() => {});
      const nameChanged = (author.name || "") !== name;
      const emailChanged = prevLinkedEmail !== linkedEmail;
      // تجنّب N+1 تماماً إن لم يتغير الاسم أو البريد المرتبط
      if (nameChanged || emailChanged) {
        const authorBooks = booksList.filter((b) => b.authorId === author.id)
          .map((b) => ({ id: b.id, ref: doc(db, "books", b.id), ebookKey: b.ebookKey || "" }));
        if (authorBooks.length > 0) {
          if (nameChanged) {
            // وثائق books العامة: authorName فقط، لا authorEmail إطلاقاً
            const batch = writeBatch(db);
            authorBooks.forEach((bDoc) => batch.update(bDoc.ref, { authorName: name }));
            await batch.commit();
          }
          // البريد الجديد إلى خاص كل كتاب عند الجسر فقط عند تغيّر البريد فعلاً، مع حفظ ebookKey
          if (emailChanged) {
            privateSyncTotal = authorBooks.length;
            for (let i = 0; i < authorBooks.length; i += 5) {
              const results = await Promise.allSettled(authorBooks.slice(i, i + 5).map(async (bDoc) => {
                let currentKey = bDoc?.ebookKey || "";
                try {
                  const priv = await fetchBookPrivateViaBridge(bDoc.id);
                  if (priv?.ebookKey) currentKey = priv.ebookKey;
                } catch (err) {
                  if (err?.status !== 404) throw err;
                }
                await saveBookPrivateViaBridge({
                  bookId: bDoc.id,
                  ebookKey: currentKey,
                  authorEmail: linkedEmail
                });
              }));
              privateSyncFailed += results.filter((r) => r.status === "rejected").length;
            }
          }
        }
      }
      await logAudit("update_author", "author", author.id, `تحديث المؤلف ${name}`);
    } else {
      const ref = await addDoc(collection(db, "authors"), { ...payload, followersCount: 0, createdAt: serverTimestamp() });
      await saveAuthorPrivateViaBridge({ authorId: ref.id, linkedEmail,
        isVerified: payload.isVerified });
      selectedAuthorId = ref.id;
      await logAudit("create_author", "author", ref.id, `إضافة مؤلف ${name}`);
    }

    closeModal();
    if (privateSyncFailed) {
      showToast(`حُفظ المؤلف وحُدّث اسمه في كتبه، لكن فشل تحديث بريده الخاص في الجسر لـ ${privateSyncFailed} من ${privateSyncTotal} كتاب؛ لم تكتمل المزامنة، أعد حفظ المؤلف للمحاولة مجدداً.`, "danger");
    } else {
      showToast("تم حفظ بيانات المؤلف ومزامنتها.", "success");
    }
    await loadAuthorsData();
    const fresh = authorsList.find((a) => a.id === (author?.id || selectedAuthorId));
    if (fresh && selectedAuthorId) renderAuthorDetailPage(container, fresh, ctx);
    else renderAuthorsList(container, ctx);
  };
}
