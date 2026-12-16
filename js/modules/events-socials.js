import {
  db,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from "../core/firebase-client.js";
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { isAdminOrDev, logAudit } from "../core/permissions.js";
import { AppStore, savePublicSettings } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  normalizeWhatsAppNumber
} from "../core/ui.js";

const EVENT_TYPES = {
  exhibition: { label: "معرض كتاب", cls: "badge-gold" },
  event: { label: "فعالية / ندوة", cls: "badge-info" },
  competition: { label: "مسابقة أدبية", cls: "badge-success" },
  offer: { label: "عرض موسمي", cls: "badge-warning" }
};

const OFFICIAL_PAGES = [
  { id: "about", title: "عن الدار والمنصة" },
  { id: "privacy", title: "سياسة الخصوصية" },
  { id: "terms", title: "شروط الاستخدام" },
  { id: "shipping", title: "سياسة الشحن والاستبدال" }
];

let state = {
  tab: "events", // events | settings | pages
  events: [],
  pages: {}
};

export async function render(container) {
  await loadData();
  if (!isAdminOrDev() && state.tab !== "events") {
    state.tab = "events";
  }
  renderView(container);
}

async function loadData() {
  const eventsSnap = await getDocs(collection(db, "events")).catch(() => ({ docs: [] }));
  state.events = eventsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  if (isAdminOrDev()) {
    const pageEntries = await Promise.all(
      OFFICIAL_PAGES.map(async (p) => {
        const snap = await getDoc(doc(db, "pages", p.id)).catch(() => null);
        return [p.id, snap?.exists() ? snap.data() : { title: p.title, content: "" }];
      })
    );
    state.pages = Object.fromEntries(pageEntries);
  }
}

function renderView(container) {
  const adminAccess = isAdminOrDev();

  container.innerHTML = `
    <div class="toolbar-row">
      <div class="tabs-bar">
        <button class="tab-btn ${state.tab === "events" ? "active" : ""}" data-es-tab="events">
          <i data-lucide="calendar-days"></i>
          <span>المعارض والفعاليات والمسابقات (${state.events.length})</span>
        </button>
        ${adminAccess ? `
          <button class="tab-btn ${state.tab === "settings" ? "active" : ""}" data-es-tab="settings">
            <i data-lucide="settings-2"></i>
            <span>الهوية والأقسام والواتساب والتطبيق</span>
          </button>
          <button class="tab-btn ${state.tab === "pages" ? "active" : ""}" data-es-tab="pages">
            <i data-lucide="file-text"></i>
            <span>الصفحات الرسمية والسياسات</span>
          </button>
        ` : ""}
      </div>

      ${state.tab === "events" ? `
        <button id="btn-add-event" class="btn btn-primary">
          <i data-lucide="calendar-plus"></i>
          <span>إضافة معرض / فعالية / مسابقة</span>
        </button>
      ` : ""}
    </div>

    ${state.tab === "events" ? renderEventsSection() : ""}
    ${state.tab === "settings" && adminAccess ? renderSettingsSection() : ""}
    ${state.tab === "pages" && adminAccess ? renderPagesSection() : ""}
  `;

  container.querySelectorAll("[data-es-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.getAttribute("data-es-tab");
      renderView(container);
    });
  });

  if (state.tab === "events") bindEventsSection(container);
  if (state.tab === "settings" && adminAccess) bindSettingsSection(container);
  if (state.tab === "pages" && adminAccess) bindPagesSection(container);

  refreshIcons(container);
}

/* ============================================================================
 * 1. المعارض والفعاليات والمسابقات والعروض الموسمية
 * ========================================================================== */

function renderEventsSection() {
  return `
    <section class="glass-card section-card">
      ${state.events.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="calendar-days"></i>
          <p>لا توجد فعاليات أو معارض منشورة حالياً.</p>
        </div>
      ` : `
        <div class="cards-grid">
          ${state.events.map((ev) => {
            const meta = EVENT_TYPES[ev.type] || EVENT_TYPES.event;
            return `
              <div class="glass-card section-card" style="display:flex;flex-direction:column;gap:10px;">
                ${safeUrl(ev.imageUrl) ? `<img src="${escapeHtml(safeUrl(ev.imageUrl))}" style="width:100%;height:150px;object-fit:cover;border-radius:12px;" alt="" />` : ""}
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <span class="badge ${meta.cls}">${meta.label}</span>
                  <span class="badge ${ev.active !== false ? "badge-success" : "badge-danger"}">
                    ${ev.active !== false ? "منشور" : "مخفي"}
                  </span>
                </div>
                <strong>${escapeHtml(ev.title)}</strong>
                <div class="text-muted" style="font-size:0.84rem;">
                  ${ev.dateLabel ? `<div>التاريخ: ${escapeHtml(ev.dateLabel)}</div>` : ""}
                  ${ev.location ? `<div>المكان: ${escapeHtml(ev.location)}</div>` : ""}
                  ${ev.boothNumber ? `<div>رقم الجناح: <strong>${escapeHtml(ev.boothNumber)}</strong></div>` : ""}
                </div>
                <div class="actions-inline" style="margin-top:auto;padding-top:8px;">
                  <button class="btn btn-ghost btn-sm" data-edit-event="${escapeHtml(ev.id)}">
                    <i data-lucide="pencil"></i>
                    <span>تعديل</span>
                  </button>
                  <button class="btn btn-danger btn-sm" data-delete-event="${escapeHtml(ev.id)}">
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

function bindEventsSection(container) {
  container.querySelector("#btn-add-event").onclick = () => openEventModal(null, container);

  container.querySelectorAll("[data-edit-event]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ev = state.events.find((x) => x.id === btn.getAttribute("data-edit-event"));
      if (ev) openEventModal(ev, container);
    });
  });

  container.querySelectorAll("[data-delete-event]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ev = state.events.find((x) => x.id === btn.getAttribute("data-delete-event"));
      if (!ev) return;
      const ok = await confirmAction({
        title: "حذف الفعالية",
        message: `هل تريد حذف «${ev.title}» نهائياً؟`,
        danger: true
      });
      if (!ok) return;

      if (ev.imageKey) await deleteFromBridge(ev.imageKey).catch(() => {});
      await deleteDoc(doc(db, "events", ev.id));
      await logAudit("delete_event", "event", ev.id, `حذف فعالية ${ev.title}`);
      showToast("تم حذف الفعالية.", "success");
      await loadData();
      renderView(container);
    });
  });
}

function openEventModal(ev, container) {
  const isEdit = Boolean(ev);
  let imageUrl = ev?.imageUrl || "";
  let imageKey = ev?.imageKey || "";

  openModal({
    title: isEdit ? `تعديل: ${ev.title}` : "إضافة معرض أو فعالية أو مسابقة",
    icon: "calendar-days",
    size: "md",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">العنوان *</label>
          <input type="text" id="ev-title" class="form-control" value="${escapeHtml(ev?.title || "")}" placeholder="مثال: مشاركتنا في معرض الرياض الدولي للكتاب" />
        </div>
        <div class="form-group">
          <label class="form-label">النوع</label>
          <select id="ev-type" class="form-control">
            ${Object.entries(EVENT_TYPES).map(([k, v]) => `
              <option value="${k}" ${(ev?.type || "exhibition") === k ? "selected" : ""}>${v.label}</option>
            `).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">التاريخ أو الفترة</label>
          <input type="text" id="ev-date" class="form-control" value="${escapeHtml(ev?.dateLabel || "")}" placeholder="مثال: 10 - 20 أكتوبر 2026" />
        </div>
        <div class="form-group">
          <label class="form-label">المدينة / المكان</label>
          <input type="text" id="ev-location" class="form-control" value="${escapeHtml(ev?.location || "")}" placeholder="مثال: الرياض - واجهة روشن" />
        </div>
        <div class="form-group">
          <label class="form-label">رقم الجناح (للمعارض)</label>
          <input type="text" id="ev-booth" class="form-control" value="${escapeHtml(ev?.boothNumber || "")}" placeholder="مثال: جناح B-14" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">التفاصيل</label>
          <textarea id="ev-desc" class="form-control">${escapeHtml(ev?.description || "")}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">نص الزر (اختياري)</label>
          <input type="text" id="ev-cta-text" class="form-control" value="${escapeHtml(ev?.ctaText || "")}" placeholder="مثال: سجل في المسابقة" />
        </div>
        <div class="form-group">
          <label class="form-label">رابط الزر (اختياري)</label>
          <input type="url" id="ev-cta-url" class="form-control ltr-text" value="${escapeHtml(ev?.ctaUrl || "")}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">صورة الفعالية أو البنر</label>
          <input type="file" id="ev-image-file" accept="image/*" class="form-control" />
          <small id="ev-img-status" class="form-hint">${safeUrl(imageUrl) ? "الصورة الحالية مرفوعة." : ""}</small>
        </div>
        <div class="form-group full-span">
          <label class="check-pill">
            <input type="checkbox" id="ev-active" ${ev?.active !== false ? "checked" : ""} />
            <span>نشر وإظهار في الموقع العام</span>
          </label>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-ev-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-ev-save">
        <i data-lucide="save"></i>
        <span>حفظ</span>
      </button>
    `
  });

  document.getElementById("ev-image-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const status = document.getElementById("ev-img-status");
    status.textContent = "جاري رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/events", { oldKey: imageKey !== (ev?.imageKey || "") ? imageKey : "" });
      imageUrl = safeUrl(res.url);
      imageKey = res.key;
      status.textContent = "تم رفع الصورة بنجاح.";
    } catch (err) {
      status.textContent = err.message;
      showToast(err.message, "danger");
    }
  });

  document.getElementById("btn-ev-cancel").onclick = closeModal;
  document.getElementById("btn-ev-save").onclick = async () => {
    const title = document.getElementById("ev-title").value.trim();
    if (!title) {
      showToast("يرجى إدخال عنوان الفعالية.", "warning");
      return;
    }

    const payload = {
      title,
      type: document.getElementById("ev-type").value,
      dateLabel: document.getElementById("ev-date").value.trim(),
      location: document.getElementById("ev-location").value.trim(),
      boothNumber: document.getElementById("ev-booth").value.trim(),
      description: document.getElementById("ev-desc").value.trim(),
      ctaText: document.getElementById("ev-cta-text").value.trim(),
      ctaUrl: safeUrl(document.getElementById("ev-cta-url").value.trim()),
      imageUrl: safeUrl(imageUrl),
      imageKey,
      active: document.getElementById("ev-active").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) {
      await updateDoc(doc(db, "events", ev.id), payload);
      if (ev.imageKey && ev.imageKey !== imageKey) await deleteFromBridge(ev.imageKey).catch(() => {});
      await logAudit("update_event", "event", ev.id, `تعديل فعالية ${title}`);
    } else {
      const ref = await addDoc(collection(db, "events"), { ...payload, createdAt: serverTimestamp() });
      await logAudit("create_event", "event", ref.id, `إضافة فعالية ${title}`);
    }

    closeModal();
    showToast("تم حفظ الفعالية بنجاح.", "success");
    await loadData();
    renderView(container);
  };
}

/* ============================================================================
 * 2. إعدادات الموقع: الشعار اليدوي، الواتساب، الأقسام، روابط التطبيق، والتواصل
 * ========================================================================== */

function renderSettingsSection() {
  const s = AppStore.publicSettings;
  const vis = s.visibility || {};
  const links = s.appLinks || {};
  const soc = s.socialLinks || {};
  const ann = s.announcementBar || {};

  const visibilityItems = [
    { key: "paperBooks", label: "قسم الكتب الورقية" },
    { key: "ebooks", label: "الكتب الإلكترونية (بالموقع والتطبيق بضغطة زر)" },
    { key: "accessories", label: "قسم الإكسسوارات الأدبية" },
    { key: "authors", label: "قسم المؤلفين والكتّاب" },
    { key: "offers", label: "قسم العروض والباكجات" },
    { key: "events", label: "قسم المعارض والفعاليات والمسابقات" },
    { key: "reviews", label: "نظام التقييمات والتعليقات" },
    { key: "podcast", label: "قسم البودكاست في التطبيق" }
  ];

  return `
    <div class="two-col-grid">
      <!-- الهوية والواتساب والشريط الإعلاني -->
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="image"></i><span>الشعار والعملة وأرقام الواتساب</span></h3>
        </div>

        <div class="form-grid">
          <div class="form-group full-span">
            <label class="form-label">شعار المنصة (رفع يدوي من الجهاز)</label>
            <div class="upload-box">
              <div class="upload-preview-row">
                <img id="set-logo-preview" class="brand-logo-img ${safeUrl(s.logoUrl) ? "" : "hidden"}" src="${escapeHtml(safeUrl(s.logoUrl || ""))}" alt="" />
                <input type="file" id="set-logo-file" accept="image/*" class="form-control" style="flex:1;" />
                ${safeUrl(s.logoUrl) ? `
                  <button type="button" id="btn-remove-logo" class="btn btn-danger btn-sm">
                    <i data-lucide="trash-2"></i>
                    <span>إزالة</span>
                  </button>
                ` : ""}
              </div>
              <small id="set-logo-status" class="form-hint">يُستخدم الشعار تلقائياً في الموقع والتطبيق وترويسة فواتير PDF.</small>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">العملة المعتمدة (من إدارة العملة)</label>
            <input type="text" id="set-currency" class="form-control" value="${escapeHtml(s.currency || "ج.م")}" readonly />
            <span class="form-hint">تُغيَّر من الإعدادات ← إدارة عملة المتجر، وتنعكس فوراً في كل مكان.</span>
          </div>

          <div class="form-group">
            <label class="form-label">رقم واتساب المبيعات والطلبات (مع المفتاح الدولي)</label>
            <input type="text" id="set-wa-sales" class="form-control ltr-text" value="${escapeHtml(s.salesWhatsapp || "")}" placeholder="مثال: 9665XXXXXXXX" />
            <small class="form-hint">اتركه فارغاً لحذف الرقم. يتم تنظيف الصيغة الدولية تلقائياً.</small>
          </div>

          <div class="form-group full-span">
            <label class="form-label">رقم واتساب الدار والدعم الفني</label>
            <input type="text" id="set-wa-support" class="form-control ltr-text" value="${escapeHtml(s.supportWhatsapp || "")}" placeholder="مثال: 9665XXXXXXXX" />
          </div>

          <div class="form-group full-span">
            <div class="switch-row">
              <span>تفعيل شريط الإعلانات والمناسبات العلوي</span>
              <label class="switch-control">
                <input type="checkbox" id="set-ann-enabled" ${ann.enabled ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">نص شريط الإعلانات</label>
            <input type="text" id="set-ann-text" class="form-control" value="${escapeHtml(ann.text || "")}" placeholder="مثال: خصم 20% بمناسبة معرض الكتاب..." />
          </div>

          <div class="form-group">
            <label class="form-label">رابط شريط الإعلانات (اختياري)</label>
            <input type="url" id="set-ann-link" class="form-control ltr-text" value="${escapeHtml(ann.linkUrl || "")}" />
          </div>
        </div>
      </section>

      <!-- إخفاء وإظهار الأقسام بلمسة زر -->
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="toggle-right"></i><span>إظهار وإخفاء أقسام الموقع والتطبيق</span></h3>
        </div>
        <div class="form-group" style="gap:10px;">
          ${visibilityItems.map((item) => `
            <div class="switch-row">
              <span>${item.label}</span>
              <label class="switch-control">
                <input type="checkbox" data-vis-key="${item.key}" ${vis[item.key] !== false ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          `).join("")}
        </div>
      </section>

      <!-- روابط تحميل التطبيق والروابط العميقة -->
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="smartphone"></i><span>روابط تثبيت التطبيق والروابط العميقة</span></h3>
        </div>
        <div class="form-grid">
          <div class="form-group full-span">
            <label class="form-label">رابط الموقع العام الرئيسي (للروابط العميقة والمشاركة)</label>
            <input type="url" id="set-web-url" class="form-control ltr-text" value="${escapeHtml(links.webBaseUrl || "")}" placeholder="https://safaqatkitabiya.com" />
          </div>
          <div class="form-group full-span">
            <div class="switch-row">
              <span>إظهار زر Google Play</span>
              <label class="switch-control">
                <input type="checkbox" id="set-gp-on" ${links.googlePlayEnabled ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
            <input type="url" id="set-gp-url" class="form-control ltr-text" value="${escapeHtml(links.googlePlayUrl || "")}" placeholder="https://play.google.com/store/apps/details?id=..." />
          </div>
          <div class="form-group full-span">
            <div class="switch-row">
              <span>إظهار زر متجر بديل (AppGallery / غيره)</span>
              <label class="switch-control">
                <input type="checkbox" id="set-ag-on" ${links.appGalleryEnabled ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
            <input type="url" id="set-ag-url" class="form-control ltr-text" value="${escapeHtml(links.appGalleryUrl || "")}" placeholder="https://..." />
          </div>
          <div class="form-group full-span">
            <div class="switch-row">
              <span>إظهار زر التحميل المباشر (APK)</span>
              <label class="switch-control">
                <input type="checkbox" id="set-apk-on" ${links.directApkEnabled !== false ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
            <input type="url" id="set-apk-url" class="form-control ltr-text" value="${escapeHtml(links.directApkUrl || "")}" placeholder="رابط ملف APK من الجسر السحابي" />
          </div>
        </div>
      </section>

      <!-- حسابات التواصل الاجتماعي للدار -->
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="share-2"></i><span>حسابات التواصل الاجتماعي للدار</span></h3>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">فيسبوك</label>
            <input type="url" id="soc-fb" class="form-control ltr-text" value="${escapeHtml(soc.facebook || "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">إنستغرام</label>
            <input type="url" id="soc-ig" class="form-control ltr-text" value="${escapeHtml(soc.instagram || "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">إكس (X)</label>
            <input type="url" id="soc-x" class="form-control ltr-text" value="${escapeHtml(soc.x || "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">تيك توك</label>
            <input type="url" id="soc-tt" class="form-control ltr-text" value="${escapeHtml(soc.tiktok || "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">يوتيوب</label>
            <input type="url" id="soc-yt" class="form-control ltr-text" value="${escapeHtml(soc.youtube || "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">تيليغرام</label>
            <input type="url" id="soc-tg" class="form-control ltr-text" value="${escapeHtml(soc.telegram || "")}" />
          </div>
        </div>
      </section>
    </div>

    <div style="display:flex;justify-content:flex-end;">
      <button id="btn-save-public-settings" class="btn btn-primary btn-lg">
        <i data-lucide="save"></i>
        <span>حفظ جميع إعدادات المنصة الآن</span>
      </button>
    </div>
  `;
}

function bindSettingsSection(container) {
  let pendingLogoUrl = AppStore.publicSettings.logoUrl || "";
  let pendingLogoKey = AppStore.publicSettings.logoKey || "";

  const logoInput = container.querySelector("#set-logo-file");
  if (logoInput) {
    logoInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const status = container.querySelector("#set-logo-status");
      status.textContent = "جاري رفع الشعار...";
      try {
        const res = await uploadToBridge(file, "public/brand");
        if (pendingLogoKey) deleteFromBridge(pendingLogoKey).catch(() => {});
        pendingLogoUrl = safeUrl(res.url);
        pendingLogoKey = res.key;
        const preview = container.querySelector("#set-logo-preview");
        preview.src = safeUrl(pendingLogoUrl);
        preview.classList.remove("hidden");
        status.textContent = "تم رفع الشعار. اضغط «حفظ جميع إعدادات المنصة» لاعتماده.";
        showToast("تم رفع الشعار بنجاح.", "success");
      } catch (err) {
        status.textContent = err.message;
        showToast(err.message, "danger");
      }
    });
  }

  const btnRemoveLogo = container.querySelector("#btn-remove-logo");
  if (btnRemoveLogo) {
    btnRemoveLogo.onclick = async () => {
      const ok = await confirmAction({
        title: "إزالة الشعار",
        message: "هل تريد إزالة شعار المنصة والعودة إلى الحرف الافتراضي؟",
        danger: true
      });
      if (!ok) return;
      if (pendingLogoKey) await deleteFromBridge(pendingLogoKey).catch(() => {});
      pendingLogoUrl = "";
      pendingLogoKey = "";
      await savePublicSettings({ logoUrl: "", logoKey: "" });
      showToast("تمت إزالة الشعار.", "success");
      renderView(container);
    };
  }

  container.querySelector("#btn-save-public-settings").onclick = async () => {
    const ok = await confirmAction({
      title: "حفظ إعدادات المنصة",
      message: "ستنعكس هذه التعديلات فوراً على الموقع العام وتطبيق القراءة. هل أنت متأكد؟"
    });
    if (!ok) return;

    const visibility = {};
    container.querySelectorAll("[data-vis-key]").forEach((el) => {
      visibility[el.getAttribute("data-vis-key")] = el.checked;
    });

    const salesRaw = container.querySelector("#set-wa-sales").value.trim();
    const supportRaw = container.querySelector("#set-wa-support").value.trim();

    await savePublicSettings({
      logoUrl: safeUrl(pendingLogoUrl),
      logoKey: pendingLogoKey,
      currency: AppStore.publicSettings.currency || "ج.م", // مصدر الحقيقة إعداد عملة الجسر
      salesWhatsapp: salesRaw ? normalizeWhatsAppNumber(salesRaw) : "",
      supportWhatsapp: supportRaw ? normalizeWhatsAppNumber(supportRaw) : "",
      announcementBar: {
        enabled: container.querySelector("#set-ann-enabled").checked,
        text: container.querySelector("#set-ann-text").value.trim(),
        linkUrl: safeUrl(container.querySelector("#set-ann-link").value.trim())
      },
      visibility,
      appLinks: {
        webBaseUrl: safeUrl(container.querySelector("#set-web-url").value.trim().replace(/\/+$/, "")).replace(/\/+$/, ""),
        googlePlayEnabled: container.querySelector("#set-gp-on").checked,
        googlePlayUrl: safeUrl(container.querySelector("#set-gp-url").value.trim()),
        appGalleryEnabled: container.querySelector("#set-ag-on").checked,
        appGalleryUrl: safeUrl(container.querySelector("#set-ag-url").value.trim()),
        directApkEnabled: container.querySelector("#set-apk-on").checked,
        directApkUrl: safeUrl(container.querySelector("#set-apk-url").value.trim()),
        deepLinkScheme: AppStore.publicSettings.appLinks?.deepLinkScheme || "safaqat://"
      },
      socialLinks: {
        facebook: safeUrl(container.querySelector("#soc-fb").value.trim()),
        instagram: safeUrl(container.querySelector("#soc-ig").value.trim()),
        x: safeUrl(container.querySelector("#soc-x").value.trim()),
        tiktok: safeUrl(container.querySelector("#soc-tt").value.trim()),
        youtube: safeUrl(container.querySelector("#soc-yt").value.trim()),
        telegram: safeUrl(container.querySelector("#soc-tg").value.trim())
      }
    });

    await logAudit("update_public_settings", "settings", "public", "تحديث الإعدادات العامة والأقسام والواتساب");
    showToast("تم حفظ إعدادات المنصة وتطبيقها فوراً.", "success");
    renderView(container);
  };
}

/* ============================================================================
 * 3. الصفحات الرسمية (الخصوصية، الشروط، عن الدار، الشحن)
 * ========================================================================== */

function renderPagesSection() {
  return `
    <div class="two-col-grid">
      ${OFFICIAL_PAGES.map((p) => {
        const data = state.pages[p.id] || { title: p.title, content: "" };
        return `
          <section class="glass-card section-card">
            <div class="section-header">
              <h3 class="section-title"><i data-lucide="file-text"></i><span>${escapeHtml(p.title)}</span></h3>
            </div>
            <div class="form-group">
              <label class="form-label">عنوان الصفحة</label>
              <input type="text" class="form-control" id="pg-title-${p.id}" value="${escapeHtml(data.title || p.title)}" />
            </div>
            <div class="form-group" style="margin-top:10px;">
              <label class="form-label">المحتوى الرسمي</label>
              <textarea class="form-control" style="min-height:150px;" id="pg-content-${p.id}" placeholder="اكتب نص ${escapeHtml(p.title)} هنا...">${escapeHtml(data.content || "")}</textarea>
            </div>
            <div style="margin-top:12px;display:flex;justify-content:flex-end;">
              <button class="btn btn-primary btn-sm" data-save-page="${escapeHtml(p.id)}">
                <i data-lucide="save"></i>
                <span>حفظ الصفحة</span>
              </button>
            </div>
          </section>
        `;
      }).join("")}
    </div>
  `;
}

function bindPagesSection(container) {
  container.querySelectorAll("[data-save-page]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-save-page");
      const title = container.querySelector(`#pg-title-${id}`).value.trim();
      const content = container.querySelector(`#pg-content-${id}`).value.trim();

      await setDoc(doc(db, "pages", id), {
        title,
        content,
        updatedAt: serverTimestamp()
      }, { merge: true });

      await logAudit("update_page", "page", id, `تحديث الصفحة الرسمية: ${title}`);
      showToast(`تم حفظ صفحة «${title}».`, "success");
    });
  });
}
