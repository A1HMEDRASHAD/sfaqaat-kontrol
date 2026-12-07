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
  writeBatch,
  serverTimestamp
} from "../core/firebase-client.js";
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { logAudit } from "../core/permissions.js";
import { refreshQuickSearchIndex } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  showToast,
  openModal,
  closeModal,
  confirmAction
} from "../core/ui.js";

let authorsList = [];
let booksList = [];
let searchText = "";

export async function render(container, ctx = {}) {
  await loadAuthorsData();
  renderView(container);

  if (ctx.focusId) {
    const target = authorsList.find((a) => a.id === ctx.focusId);
    if (target) openAuthorModal(target, container);
  }
}

async function loadAuthorsData() {
  const [authorsSnap, booksSnap] = await Promise.all([
    getDocs(collection(db, "authors")),
    getDocs(collection(db, "books"))
  ]);
  authorsList = authorsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  booksList = booksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function renderView(container) {
  const q = searchText.trim().toLowerCase();
  const filtered = authorsList.filter((a) =>
    !q || `${a.name || ""} ${a.linkedEmail || ""} ${a.bio || ""}`.toLowerCase().includes(q)
  );

  container.innerHTML = `
    <div class="toolbar-row">
      <div style="flex:1;max-width:420px;">
        <input
          type="text"
          id="authors-search-input"
          class="form-control"
          placeholder="بحث ذكي باسم المؤلف أو البريد المرتبط..."
          value="${escapeHtml(searchText)}"
        />
      </div>
      <button id="btn-new-author" class="btn btn-primary">
        <i data-lucide="user-plus"></i>
        <span>إضافة مؤلف جديد</span>
      </button>
    </div>

    <section class="glass-card section-card">
      ${filtered.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="feather"></i>
          <p>لا يوجد مؤلفون مسجلون مطابقون للبحث.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>المؤلف</th>
                <th>الحساب المرتبط (للقراءة المجانية)</th>
                <th>الأعمال المنشورة</th>
                <th>المتابعون / القراءات</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((a) => {
                const authorBooks = booksList.filter((b) => b.authorId === a.id);
                const totalReads = authorBooks.reduce((sum, b) => sum + Number(b.readsCount || 0), 0);
                return `
                  <tr>
                    <td>
                      <div class="item-cell">
                        ${a.avatarUrl
                          ? `<img class="item-thumb circle" src="${escapeHtml(a.avatarUrl)}" alt="" />`
                          : `<div class="item-thumb circle">${escapeHtml((a.name || "م").charAt(0))}</div>`
                        }
                        <div>
                          <strong>${escapeHtml(a.name)}</strong>
                          <div class="text-muted" style="font-size:0.8rem;">${escapeHtml((a.bio || "لا توجد نبذة بعد").slice(0, 65))}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      ${a.linkedEmail
                        ? `<span class="badge badge-success ltr-text">${escapeHtml(a.linkedEmail)}</span>`
                        : `<span class="badge badge-neutral">غير مرتبط بحساب</span>`
                      }
                    </td>
                    <td><strong>${authorBooks.length}</strong> كتاب</td>
                    <td>
                      <span class="badge badge-gold">${a.followersCount || 0} متابع</span>
                      <span class="badge badge-info">${totalReads} قراءة</span>
                    </td>
                    <td>
                      <div class="actions-inline">
                        <button class="btn btn-ghost btn-sm" data-edit-author="${a.id}">
                          <i data-lucide="pencil"></i>
                          <span>تعديل وربط الحساب</span>
                        </button>
                        <button class="btn btn-danger btn-sm" data-delete-author="${a.id}">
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

  const searchInput = container.querySelector("#authors-search-input");
  searchInput.addEventListener("input", (e) => {
    searchText = e.target.value;
    renderView(container);
    const next = container.querySelector("#authors-search-input");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelector("#btn-new-author").onclick = () => openAuthorModal(null, container);

  container.querySelectorAll("[data-edit-author]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const a = authorsList.find((x) => x.id === btn.getAttribute("data-edit-author"));
      if (a) openAuthorModal(a, container);
    });
  });

  container.querySelectorAll("[data-delete-author]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const a = authorsList.find((x) => x.id === btn.getAttribute("data-delete-author"));
      if (!a) return;
      const ok = await confirmAction({
        title: "حذف ملف المؤلف",
        message: `هل أنت متأكد من حذف المؤلف «${a.name}»؟ لن تُحذف كتبه لكنها ستفقد الربط بصفحته.`,
        danger: true
      });
      if (!ok) return;

      if (a.avatarKey) await deleteFromBridge(a.avatarKey).catch(() => {});
      await deleteDoc(doc(db, "authors", a.id));
      await logAudit("delete_author", "author", a.id, `حذف المؤلف ${a.name}`);
      showToast("تم حذف ملف المؤلف.", "success");
      await loadAuthorsData();
      await refreshQuickSearchIndex();
      renderView(container);
    });
  });

  refreshIcons(container);
}

function openAuthorModal(author, container) {
  const isEdit = Boolean(author);
  let avatarUrl = author?.avatarUrl || "";
  let avatarKey = author?.avatarKey || "";
  const socials = author?.socialLinks || {};

  openModal({
    title: isEdit ? `تعديل المؤلف: ${author.name}` : "إضافة مؤلف جديد",
    icon: "feather",
    size: "md",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">الاسم الرسمي للمؤلف * (مقفل عن التعديل من حساب المؤلف)</label>
          <input type="text" id="au-name" class="form-control" value="${escapeHtml(author?.name || "")}" />
        </div>

        <div class="form-group full-span">
          <label class="form-label">ربط حساب المؤلف (البريد الإلكتروني المسجل في صفقات)</label>
          <input type="email" id="au-email" class="form-control ltr-text" value="${escapeHtml(author?.linkedEmail || "")}" placeholder="author@gmail.com" />
          <small class="form-hint">عند ربط البريد، تُفتح جميع كتب هذا المؤلف له مجاناً داخل التطبيق وتظهر كتبه وإحصائياته في حسابه، ويُسمح له بتعديل صورته ونبذته وحساباته فقط.</small>
        </div>

        <div class="form-group full-span">
          <label class="form-label">صورة المؤلف</label>
          <div class="upload-box">
            <div class="upload-preview-row">
              <img id="au-avatar-preview" class="item-thumb circle ${avatarUrl ? "" : "hidden"}" src="${escapeHtml(avatarUrl)}" alt="" />
              <input type="file" id="au-avatar-file" accept="image/*" class="form-control" style="flex:1;" />
            </div>
            <small id="au-avatar-status" class="form-hint"></small>
          </div>
        </div>

        <div class="form-group full-span">
          <label class="form-label">النبذة التعريفية</label>
          <textarea id="au-bio" class="form-control">${escapeHtml(author?.bio || "")}</textarea>
        </div>

        <div class="form-group">
          <label class="form-label">حساب فيسبوك</label>
          <input type="url" id="au-fb" class="form-control ltr-text" value="${escapeHtml(socials.facebook || "")}" placeholder="https://facebook.com/..." />
        </div>
        <div class="form-group">
          <label class="form-label">حساب إنستغرام</label>
          <input type="url" id="au-ig" class="form-control ltr-text" value="${escapeHtml(socials.instagram || "")}" placeholder="https://instagram.com/..." />
        </div>
        <div class="form-group">
          <label class="form-label">حساب إكس (X)</label>
          <input type="url" id="au-x" class="form-control ltr-text" value="${escapeHtml(socials.x || "")}" placeholder="https://x.com/..." />
        </div>
        <div class="form-group">
          <label class="form-label">حساب تيك توك</label>
          <input type="url" id="au-tt" class="form-control ltr-text" value="${escapeHtml(socials.tiktok || "")}" placeholder="https://tiktok.com/@..." />
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-au-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-au-save">
        <i data-lucide="save"></i>
        <span>حفظ بيانات المؤلف</span>
      </button>
    `
  });

  document.getElementById("au-avatar-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const status = document.getElementById("au-avatar-status");
    status.textContent = "جاري رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/avatars");
      avatarUrl = res.url;
      avatarKey = res.key;
      const preview = document.getElementById("au-avatar-preview");
      preview.src = avatarUrl;
      preview.classList.remove("hidden");
      status.textContent = "تم رفع الصورة بنجاح.";
    } catch (err) {
      status.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("btn-au-cancel").onclick = closeModal;
  document.getElementById("btn-au-save").onclick = async () => {
    const name = document.getElementById("au-name").value.trim();
    const linkedEmail = document.getElementById("au-email").value.trim().toLowerCase();
    if (!name) {
      showToast("يرجى إدخال اسم المؤلف.", "warning");
      return;
    }

    const payload = {
      name,
      linkedEmail,
      bio: document.getElementById("au-bio").value.trim(),
      avatarUrl,
      avatarKey,
      socialLinks: {
        facebook: document.getElementById("au-fb").value.trim(),
        instagram: document.getElementById("au-ig").value.trim(),
        x: document.getElementById("au-x").value.trim(),
        tiktok: document.getElementById("au-tt").value.trim()
      },
      updatedAt: serverTimestamp()
    };

    try {
      let authorId = author?.id;
      if (isEdit) {
        await updateDoc(doc(db, "authors", authorId), payload);
        // مزامنة اسم وبريد المؤلف على جميع كتبه المرتبطة ليتمكن من قراءتها مجاناً عبر الجسر السحابي
        const qBooks = query(collection(db, "books"), where("authorId", "==", authorId));
        const snap = await getDocs(qBooks);
        if (!snap.empty) {
          const batch = writeBatch(db);
          snap.docs.forEach((bDoc) => {
            batch.update(bDoc.ref, {
              authorName: name,
              authorEmail: linkedEmail
            });
          });
          await batch.commit();
        }
        await logAudit("update_author", "author", authorId, `تحديث المؤلف ${name} وربط البريد (${linkedEmail || "بدون"})`);
      } else {
        const ref = await addDoc(collection(db, "authors"), {
          ...payload,
          followersCount: 0,
          createdAt: serverTimestamp()
        });
        authorId = ref.id;
        await logAudit("create_author", "author", authorId, `إضافة مؤلف جديد ${name}`);
      }

      closeModal();
      showToast("تم حفظ بيانات المؤلف ومزامنة أعماله بنجاح.", "success");
      await loadAuthorsData();
      await refreshQuickSearchIndex();
      renderView(container);
    } catch (err) {
      showToast(err.message || "فشل حفظ بيانات المؤلف.", "danger");
    }
  };
}
