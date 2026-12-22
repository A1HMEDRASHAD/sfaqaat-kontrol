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
  query,
  limit,
  serverTimestamp
} from "../core/firebase-client.js";
import { uploadToBridge, deleteFromBridge } from "../core/bridge-client.js";
import { can, isDeveloper, logAudit } from "../core/permissions.js";
import { AppStore, savePublicSettings } from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  normalizeWhatsAppNumber,
  warnLoadFailure
} from "../core/ui.js";

const EVENT_TYPES = {
  exhibition: { label: "معرض كتاب", cls: "badge-brand" },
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
  tab: "events", // events | distribution | settings | pages
  selectedId: null,
  events: [],
  distributors: [],
  pages: {}
};

export async function render(container, ctx = {}) {
  if (ctx.initialTab) state.tab = ctx.initialTab;
  if (ctx.focusId) state.selectedId = ctx.focusId;
  if (!isDeveloper() && (state.tab === "settings" || state.tab === "pages")) {
    state.tab = "events";
  }
  await loadData();
  renderCurrent(container, ctx);
}

async function loadData() {
  const [evSnap, distSnap] = await Promise.all([
    getDocs(query(collection(db, "events"), limit(200))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "distribution_points"), limit(200))).catch((e) => warnLoadFailure(e))
  ]);

  state.events = evSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  state.distributors = distSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.country || "").localeCompare(b.country || "", "ar"));

  if (isDeveloper()) {
    const entries = await Promise.all(
      OFFICIAL_PAGES.map(async (p) => {
        const snap = await getDoc(doc(db, "pages", p.id)).catch(() => null);
        return [p.id, snap?.exists() ? snap.data() : { title: p.title, content: "" }];
      })
    );
    state.pages = Object.fromEntries(entries);
  }
}

function renderCurrent(container, ctx) {
  if (state.selectedId) {
    if (state.tab === "events") {
      const ev = state.events.find((e) => e.id === state.selectedId);
      if (ev) return renderEventDetail(container, ev, ctx);
    } else if (state.tab === "distribution") {
      const dp = state.distributors.find((d) => d.id === state.selectedId);
      if (dp) return renderDistributorDetail(container, dp, ctx);
    }
    state.selectedId = null;
  }

  ctx.restoreMainDock?.();
  renderMain(container, ctx);
}

function renderMain(container, ctx) {
  const admin = isDeveloper();
  const topBtn =
    state.tab === "events" && can("events.create")
      ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-ev-top"><i data-lucide="calendar-plus"></i><span>فعالية جديدة</span></button>`
      : state.tab === "distribution" && can("events.create")
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-dp-top"><i data-lucide="map-pin-plus"></i><span>نقطة توزيع</span></button>`
        : "";
  ctx.setHeadingActions?.(topBtn);

  container.innerHTML = `
    <div class="filter-pills-row">
      <button type="button" class="filter-pill ${state.tab === "events" ? "active" : ""}" data-ed-tab="events">
        المعارض والفعاليات (${state.events.length})
      </button>
      <button type="button" class="filter-pill ${state.tab === "distribution" ? "active" : ""}" data-ed-tab="distribution">
        نقاط التوزيع والمكتبات (${state.distributors.length})
      </button>
      ${admin ? `
        <button type="button" class="filter-pill ${state.tab === "settings" ? "active" : ""}" data-ed-tab="settings">
          إعدادات التشغيل والواتساب
        </button>
        <button type="button" class="filter-pill ${state.tab === "pages" ? "active" : ""}" data-ed-tab="pages">
          الصفحات الرسمية
        </button>
      ` : ""}
    </div>

    ${state.tab === "events" ? renderEventsCards() : ""}
    ${state.tab === "distribution" ? renderDistributorsCards() : ""}
    ${state.tab === "settings" && admin ? renderAdminSettings() : ""}
    ${state.tab === "pages" && admin ? renderPagesEditor() : ""}
  `;

  container.querySelectorAll("[data-ed-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.getAttribute("data-ed-tab");
      state.selectedId = null;
      renderCurrent(container, ctx);
    });
  });

  document.getElementById("btn-add-ev-top")?.addEventListener("click", () => openEventModal(null, container, ctx));
  document.getElementById("btn-add-dp-top")?.addEventListener("click", () => openDistributorModal(null, container, ctx));

  container.querySelectorAll("[data-open-ed]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-ed");
      renderCurrent(container, ctx);
    });
  });

  if (state.tab === "settings" && admin) bindAdminSettings(container, ctx);
  if (state.tab === "pages" && admin) bindPagesEditor(container);

  refreshIcons(container);
}

/* ============================================================================
 * 1. المعارض والفعاليات والمسابقات
 * ========================================================================== */

function renderEventsCards() {
  if (state.events.length === 0) {
    return `<div class="glass-card empty-state"><i data-lucide="calendar-days"></i><p>لا توجد فعاليات أو معارض منشورة بعد.</p></div>`;
  }
  return `
    <div class="entity-cards-list">
      ${state.events.map((ev) => {
        const meta = EVENT_TYPES[ev.type] || EVENT_TYPES.event;
        return `
          <article class="glass-card slim-card" data-open-ed="${escapeHtml(ev.id)}">
            ${safeUrl(ev.imageUrl) ? `<img class="slim-thumb square" src="${escapeHtml(safeUrl(ev.imageUrl))}" alt="" width="50" height="50" loading="lazy" decoding="async" />` : `<div class="slim-thumb square"><i data-lucide="calendar-days"></i></div>`}
            <div class="slim-body">
              <div class="slim-title">${escapeHtml(ev.title)}</div>
              <div class="slim-sub">${escapeHtml(ev.location || ev.dateLabel || "فعالية الدار")}</div>
              <div class="slim-meta">
                <span class="badge ${meta.cls}">${meta.label}</span>
                <span class="badge ${ev.active !== false ? "badge-success" : "badge-danger"}">${ev.active !== false ? "منشور" : "مخفي"}</span>
              </div>
            </div>
            <i data-lucide="chevron-left" class="slim-chevron"></i>
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function renderEventDetail(container, ev, ctx) {
  ctx.setHeadingActions?.("");
  const evDock = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } }
  ];
  if (can("events.edit")) {
    evDock.push({ id: "edit", label: "تعديل", icon: "pencil", variant: "primary", onClick: () => openEventModal(ev, container, ctx) });
  }
  if (can("events.delete")) {
    evDock.push({
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        if (!can("events.delete")) return showToast("لا صلاحية حذف الفعاليات.", "warning");
        const ok = await confirmAction({ title: "حذف الفعالية", message: `حذف «${ev.title}» نهائياً؟`, danger: true });
        if (!ok) return;
        await deleteDoc(doc(db, "events", ev.id));
        if (ev.imageKey) await deleteFromBridge(ev.imageKey).catch(() => {});
        state.selectedId = null;
        showToast("تم حذف الفعالية.", "success");
        await loadData();
        renderCurrent(container, ctx);
      }
    });
  }
  ctx.setContextualDock?.(evDock);

  container.innerHTML = `
    <section class="glass-card section-card">
      ${safeUrl(ev.imageUrl) ? `<img src="${escapeHtml(safeUrl(ev.imageUrl))}" style="width:100%;aspect-ratio:16/9;max-height:220px;object-fit:cover;border-radius:var(--r-media,12px);margin-bottom:14px;" alt="" />` : ""}
      <h3>${escapeHtml(ev.title)}</h3>
      <div class="detail-info-grid" style="margin:12px 0;">
        <div class="info-tile"><small>التاريخ</small><strong>${escapeHtml(ev.dateLabel || "—")}</strong></div>
        <div class="info-tile"><small>المكان</small><strong>${escapeHtml(ev.location || "—")}</strong></div>
        <div class="info-tile"><small>رقم الجناح</small><strong>${escapeHtml(ev.boothNumber || "—")}</strong></div>
      </div>
      <p class="text-muted" style="white-space:pre-line;">${escapeHtml(ev.description || "")}</p>
    </section>
  `;
  refreshIcons(container);
}

function openEventModal(ev, container, ctx) {
  const isEdit = Boolean(ev);
  let imageUrl = ev?.imageUrl || "";
  let imageKey = ev?.imageKey || "";

  openModal({
    title: isEdit ? `تعديل: ${ev.title}` : "إضافة معرض أو فعالية أو مسابقة",
    icon: "calendar-days",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span"><label class="form-label">العنوان *</label><input type="text" id="ev-title" class="form-control" value="${escapeHtml(ev?.title || "")}" /></div>
        <div class="form-group">
          <label class="form-label">النوع</label>
          <select id="ev-type" class="form-control">
            ${Object.entries(EVENT_TYPES).map(([k, v]) => `<option value="${k}" ${(ev?.type || "exhibition") === k ? "selected" : ""}>${v.label}</option>`).join("")}
          </select>
        </div>
        <div class="form-group"><label class="form-label">التاريخ أو الفترة</label><input type="text" id="ev-date" class="form-control" value="${escapeHtml(ev?.dateLabel || "")}" /></div>
        <div class="form-group"><label class="form-label">المدينة / المكان</label><input type="text" id="ev-loc" class="form-control" value="${escapeHtml(ev?.location || "")}" /></div>
        <div class="form-group"><label class="form-label">رقم الجناح</label><input type="text" id="ev-booth" class="form-control" value="${escapeHtml(ev?.boothNumber || "")}" /></div>
        <div class="form-group full-span"><label class="form-label">التفاصيل</label><textarea id="ev-desc" class="form-control">${escapeHtml(ev?.description || "")}</textarea></div>
        <div class="form-group"><label class="form-label">نص الزر (اختياري)</label><input type="text" id="ev-ctat" class="form-control" value="${escapeHtml(ev?.ctaText || "")}" /></div>
        <div class="form-group"><label class="form-label">رابط الزر (اختياري)</label><input type="url" id="ev-ctau" class="form-control ltr-text" value="${escapeHtml(ev?.ctaUrl || "")}" /></div>
        <div class="form-group full-span"><label class="form-label">صورة الفعالية</label><input type="file" id="ev-file" accept="image/*" class="form-control" /><small id="ev-st" class="form-hint">${safeUrl(imageUrl) ? "مرفوعة." : ""}</small></div>
        <div class="form-group full-span"><label class="check-pill"><input type="checkbox" id="ev-act" ${ev?.active !== false ? "checked" : ""} /><span>نشر بالموقع</span></label></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-ev-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-ev-save">حفظ</button>
    `
  });

  document.getElementById("ev-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = document.getElementById("ev-st");
    st.textContent = "جاري الرفع...";
    try {
      const res = await uploadToBridge(file, "public/events", { oldKey: imageKey !== (ev?.imageKey || "") ? imageKey : "" });
      imageUrl = safeUrl(res.url);
      imageKey = res.key;
      st.textContent = "تم الرفع.";
    } catch (err) { st.textContent = err.message; }
  });

  document.getElementById("btn-ev-cancel").onclick = closeModal;
  document.getElementById("btn-ev-save").onclick = async () => {
    if (isEdit ? !can("events.edit") : !can("events.create")) {
      return showToast(isEdit ? "لا صلاحية تعديل الفعاليات." : "لا صلاحية إنشاء الفعاليات.", "warning");
    }
    const title = document.getElementById("ev-title").value.trim();
    if (!title) return showToast("أدخل العنوان.", "warning");
    const payload = {
      title,
      type: document.getElementById("ev-type").value,
      dateLabel: document.getElementById("ev-date").value.trim(),
      location: document.getElementById("ev-loc").value.trim(),
      boothNumber: document.getElementById("ev-booth").value.trim(),
      description: document.getElementById("ev-desc").value.trim(),
      ctaText: document.getElementById("ev-ctat").value.trim(),
      ctaUrl: safeUrl(document.getElementById("ev-ctau").value.trim()),
      imageUrl: safeUrl(imageUrl),
      imageKey,
      active: document.getElementById("ev-act").checked,
      updatedAt: serverTimestamp()
    };
    if (isEdit) {
      await updateDoc(doc(db, "events", ev.id), payload);
      if (ev.imageKey && ev.imageKey !== imageKey) await deleteFromBridge(ev.imageKey).catch(() => {});
    } else {
      const ref = await addDoc(collection(db, "events"), { ...payload, createdAt: serverTimestamp() });
      state.selectedId = ref.id;
    }
    closeModal();
    showToast("تم حفظ الفعالية.", "success");
    await loadData();
    renderCurrent(container, ctx);
  };
}

/* ============================================================================
 * 2. نقاط التوزيع والمكتبات المعتمدة (الدول، المناطق، خرائط جوجل GPS)
 * ========================================================================== */

function renderDistributorsCards() {
  if (state.distributors.length === 0) {
    return `
      <div class="glass-card empty-state">
        <i data-lucide="map-pin"></i>
        <p>لم تقم بإضافة مكتبات أو نقاط توزيع بعد. أضف أماكن توفر كتبك في الدول والمدن مع روابط خرائط جوجل.</p>
      </div>
    `;
  }
  return `
    <div class="entity-cards-list">
      ${state.distributors.map((d) => `
        <article class="glass-card slim-card" data-open-ed="${escapeHtml(d.id)}">
          <div class="slim-thumb square"><i data-lucide="store"></i></div>
          <div class="slim-body">
            <div class="slim-title">${escapeHtml(d.name)}</div>
            <div class="slim-sub">${escapeHtml(d.country || "")} • ${escapeHtml(d.region || "")}</div>
            <div class="slim-meta">
              <span class="badge ${d.active !== false ? "badge-success" : "badge-danger"}">${d.active !== false ? "ظاهر" : "مخفي"}</span>
              ${safeUrl(d.mapsUrl) ? `<span class="badge badge-info">موقع GPS مضاف</span>` : ""}
            </div>
          </div>
          <i data-lucide="chevron-left" class="slim-chevron"></i>
        </article>
      `).join("")}
    </div>
  `;
}

function renderDistributorDetail(container, dp, ctx) {
  ctx.setHeadingActions?.("");
  const dpDock = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } }
  ];
  if (can("events.edit")) {
    dpDock.push({ id: "edit", label: "تعديل", icon: "pencil", variant: "primary", onClick: () => openDistributorModal(dp, container, ctx) });
  }
  if (can("events.delete")) {
    dpDock.push({
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        if (!can("events.delete")) return showToast("لا صلاحية حذف نقاط التوزيع.", "warning");
        const ok = await confirmAction({ title: "حذف نقطة التوزيع", message: `حذف مكتبة «${dp.name}» نهائياً؟`, danger: true });
        if (!ok) return;
        await deleteDoc(doc(db, "distribution_points", dp.id));
        state.selectedId = null;
        showToast("تم حذف نقطة التوزيع.", "success");
        await loadData();
        renderCurrent(container, ctx);
      }
    });
  }
  ctx.setContextualDock?.(dpDock);

  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <h3>${escapeHtml(dp.name)}</h3>
        <span class="badge ${dp.active !== false ? "badge-success" : "badge-danger"}">${dp.active !== false ? "ظاهر للقراء" : "مخفي"}</span>
      </div>
      <div class="detail-info-grid">
        <div class="info-tile"><small>الدولة</small><strong>${escapeHtml(dp.country || "—")}</strong></div>
        <div class="info-tile"><small>المنطقة / المدينة</small><strong>${escapeHtml(dp.region || "—")}</strong></div>
        <div class="info-tile"><small>الهاتف / واتساب</small><strong class="ltr-text">${escapeHtml(dp.phone || "—")}</strong></div>
        <div class="info-tile"><small>العنوان التفصيلي</small><strong>${escapeHtml(dp.address || "—")}</strong></div>
      </div>
      ${safeUrl(dp.mapsUrl) ? `
        <div style="margin-top:14px;">
          <a href="${escapeHtml(safeUrl(dp.mapsUrl))}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">
            <i data-lucide="map-pin"></i>
            <span>فتح موقع المكتبة على Google Maps</span>
          </a>
        </div>
      ` : ""}
    </section>
  `;
  refreshIcons(container);
}

function openDistributorModal(dp, container, ctx) {
  const isEdit = Boolean(dp);
  openModal({
    title: isEdit ? `تعديل: ${dp.name}` : "إضافة مكتبة / نقطة توزيع معتمدة",
    icon: "store",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span"><label class="form-label">اسم المكتبة أو الموزّع *</label><input type="text" id="dp-name" class="form-control" value="${escapeHtml(dp?.name || "")}" placeholder="مثال: مكتبة جرير / مكتبة الشروق" /></div>
        <div class="form-group"><label class="form-label">الدولة *</label><input type="text" id="dp-country" class="form-control" value="${escapeHtml(dp?.country || "")}" placeholder="مثال: السعودية، مصر، اليمن..." /></div>
        <div class="form-group"><label class="form-label">المنطقة / المدينة *</label><input type="text" id="dp-region" class="form-control" value="${escapeHtml(dp?.region || "")}" placeholder="مثال: الرياض، جدة، القاهرة..." /></div>
        <div class="form-group"><label class="form-label">رقم التواصل (اختياري)</label><input type="tel" id="dp-phone" class="form-control ltr-text" value="${escapeHtml(dp?.phone || "")}" /></div>
        <div class="form-group"><label class="form-label">موقع نقطة التوزيع على الخريطة</label><div class="input-action-row is-wrap"><input type="url" id="dp-maps" class="form-control ltr-text" value="${escapeHtml(dp?.mapsUrl || "")}" placeholder="الصق الرابط أو اضغط تحديد موقعي..." /><button type="button" id="btn-dp-gps" class="btn btn-ghost"><i data-lucide="locate-fixed"></i><span>تحديد موقعي الحالي</span></button></div><small id="dp-gps-st" class="text-muted">${dp?.lat != null && dp?.lng != null ? `الإحداثيات المحفوظة: <span class="ltr-text">${dp.lat}, ${dp.lng}</span>` : "بضغطة واحدة نلتقط الإحداثيات الحالية."}</small></div>
        <div class="form-group full-span"><label class="form-label">العنوان التفصيلي وساعات العمل</label><textarea id="dp-addr" class="form-control">${escapeHtml(dp?.address || "")}</textarea></div>
        <div class="form-group full-span"><label class="check-pill"><input type="checkbox" id="dp-active" ${dp?.active !== false ? "checked" : ""} /><span>إظهار نقطة التوزيع في الموقع العام</span></label></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-dp-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-dp-save">حفظ</button>
    `
  });

  document.getElementById("btn-dp-cancel").onclick = closeModal;
  let dpCoords = { lat: dp?.lat ?? null, lng: dp?.lng ?? null };
  document.getElementById("btn-dp-gps").onclick = async (e) => {
    const btn = e.currentTarget, st = document.getElementById("dp-gps-st");
    btn.disabled = true; btn.setAttribute("aria-busy", "true");
    st.textContent = "جاري التقاط الموقع الحالي... اسمح بإذن الموقع إن طلبه الجهاز.";
    try {
      if (!navigator.geolocation) throw new Error("المتصفح لا يدعم تحديد الموقع؛ الصق رابط الخريطة يدوياً.");
      const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }));
      dpCoords = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) };
      document.getElementById("dp-maps").value = `https://maps.google.com/?q=${dpCoords.lat},${dpCoords.lng}`;
      st.innerHTML = `<span style="color:var(--success);font-weight:700;">تم تحديد الموقع: <span class="ltr-text">${dpCoords.lat}, ${dpCoords.lng}</span></span>`;
    } catch (err) {
      st.textContent = err?.code === 1 ? "رفضت إذن الموقع؛ اسمح به من إعدادات المتصفح أو الصق الرابط يدوياً."
        : err?.code === 3 ? "انتهت مهلة تحديد الموقع؛ تأكد من GPS وحاول مجدداً أو الصق الرابط يدوياً."
        : (err?.message || "تعذر تحديد الموقع؛ الصق رابط الخريطة يدوياً.");
    } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
  };
  document.getElementById("btn-dp-save").onclick = async () => {
    if (isEdit ? !can("events.edit") : !can("events.create")) {
      return showToast(isEdit ? "لا صلاحية تعديل نقاط التوزيع." : "لا صلاحية إضافة نقاط التوزيع.", "warning");
    }
    const name = document.getElementById("dp-name").value.trim();
    const country = document.getElementById("dp-country").value.trim();
    const region = document.getElementById("dp-region").value.trim();
    if (!name || !country || !region) return showToast("أدخل اسم المكتبة والدولة والمدينة.", "warning");

    const payload = {
      name,
      country,
      region,
      phone: document.getElementById("dp-phone").value.trim(),
      mapsUrl: safeUrl(document.getElementById("dp-maps").value.trim()), lat: dpCoords.lat, lng: dpCoords.lng,
      address: document.getElementById("dp-addr").value.trim(),
      active: document.getElementById("dp-active").checked,
      updatedAt: serverTimestamp()
    };

    if (isEdit) await updateDoc(doc(db, "distribution_points", dp.id), payload);
    else {
      const ref = await addDoc(collection(db, "distribution_points"), { ...payload, createdAt: serverTimestamp() });
      state.selectedId = ref.id;
    }

    await logAudit("save_distributor", "distribution_point", dp?.id || state.selectedId, `حفظ نقطة توزيع ${name}`);
    closeModal();
    showToast("تم حفظ نقطة التوزيع.", "success");
    await loadData();
    renderCurrent(container, ctx);
  };
}

/* ============================================================================
 * 3. إعدادات الإدارة التشغيلية (الواتساب، الأقسام، الاشتراكات، والتواصل)
 *    — الهوية والألوان والزجاجية محصورة باستوديو المطور فقط
 * ========================================================================== */

function renderAdminSettings() {
  const s = AppStore.publicSettings;
  const vis = s.visibility || {};
  const links = s.appLinks || {};
  const soc = s.socialLinks || {};
  const ann = s.announcementBar || {};

  const visList = [
    { key: "paperBooks", label: "الكتب الورقية بالموقع" },
    { key: "ebooks", label: "الكتب الإلكترونية (بالموقع والتطبيق)" },
    { key: "accessories", label: "الإكسسوارات الأدبية" },
    { key: "authors", label: "دليل المؤلفين" },
    { key: "authorSnippets", label: "تبويبة مقتطفات وتحديثات المؤلفين" },
    { key: "offers", label: "العروض والباكجات" },
    { key: "events", label: "المعارض والفعاليات والمسابقات" },
    { key: "distribution", label: "دليل نقاط التوزيع والمكتبات" },
    { key: "reviews", label: "التقييمات والتعليقات" }
  ];

  return `
    <div class="two-col-grid">
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="message-circle"></i><span>المبيعات والواتساب والاشتراكات</span></h3>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">العملة المعتمدة (من إدارة العملة)</label>
            <input type="text" id="set-curr" class="form-control" value="${escapeHtml(s.currency || "ج.م")}" readonly />
            <span class="form-hint">تُغيَّر من الإعدادات ← إدارة عملة المتجر.</span>
          </div>
          <div class="form-group">
            <label class="form-label">واتساب المبيعات والطلبات</label>
            <input type="text" id="set-wa-sales" class="form-control ltr-text" value="${escapeHtml(s.salesWhatsapp || "")}" placeholder="9665XXXXXXXX" />
          </div>
          <div class="form-group full-span">
            <label class="form-label">واتساب الدعم الفني</label>
            <input type="text" id="set-wa-sup" class="form-control ltr-text" value="${escapeHtml(s.supportWhatsapp || "")}" placeholder="9665XXXXXXXX" />
          </div>
          <div class="form-group full-span">
            <div class="switch-row">
              <span>تفعيل نظام بيع الاشتراكات والتحويل البنكي عبر الموقع</span>
              <label class="switch-control">
                <input type="checkbox" id="set-sub-sales" ${s.siteSubscriptionSalesEnabled !== false ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>
          <div class="form-group full-span">
            <div class="switch-row">
              <span>تفعيل شريط الإعلانات العلوي</span>
              <label class="switch-control">
                <input type="checkbox" id="set-ann-on" ${ann.enabled ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>
          <div class="form-group"><label class="form-label">نص الإعلان</label><input type="text" id="set-ann-txt" class="form-control" value="${escapeHtml(ann.text || "")}" /></div>
          <div class="form-group"><label class="form-label">رابط الإعلان</label><input type="url" id="set-ann-url" class="form-control ltr-text" value="${escapeHtml(ann.linkUrl || "")}" /></div>
        </div>
      </section>

      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="toggle-right"></i><span>إظهار وإخفاء الأقسام بضغطة زر</span></h3>
        <div class="form-group" style="gap:8px;">
          ${visList.map((v) => `
            <div class="switch-row">
              <span>${v.label}</span>
              <label class="switch-control">
                <input type="checkbox" data-vis-k="${v.key}" ${vis[v.key] !== false ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          `).join("")}
        </div>
      </section>

      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="smartphone"></i><span>روابط تحميل تطبيق SAAD والموقع</span></h3>
        <div class="form-grid">
          <div class="form-group full-span"><label class="form-label">رابط الموقع العام الرئيسي (للمشاركة والفهرسة)</label><input type="url" id="set-web-url" class="form-control ltr-text" value="${escapeHtml(links.webBaseUrl || "")}" placeholder="https://safaqatkitabiya.com" /></div>
          <div class="form-group full-span">
            <div class="switch-row"><span>زر Google Play</span><label class="switch-control"><input type="checkbox" id="set-gp-on" ${links.googlePlayEnabled ? "checked" : ""} /><span class="switch-slider"></span></label></div>
            <input type="url" id="set-gp-url" class="form-control ltr-text" value="${escapeHtml(links.googlePlayUrl || "")}" placeholder="https://play.google.com/store/apps/details?id=com.safaqatkitabiya.saad" />
          </div>
          <div class="form-group full-span">
            <div class="switch-row"><span>زر Galaxy Store</span><label class="switch-control"><input type="checkbox" id="set-galaxy-on" ${links.galaxyStoreEnabled ? "checked" : ""} /><span class="switch-slider"></span></label></div>
            <input type="url" id="set-galaxy-url" class="form-control ltr-text" value="${escapeHtml(links.galaxyStoreUrl || "")}" placeholder="https://galaxystore.samsung.com/detail/com.safaqatkitabiya.saad" />
          </div>
          <div class="form-group full-span">
            <div class="switch-row"><span>زر التحميل المباشر APK</span><label class="switch-control"><input type="checkbox" id="set-apk-on" ${links.directApkEnabled !== false ? "checked" : ""} /><span class="switch-slider"></span></label></div>
            <input type="url" id="set-apk-url" class="form-control ltr-text" value="${escapeHtml(links.directApkUrl || "")}" />
          </div>
        </div>
      </section>

      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="share-2"></i><span>حسابات التواصل الاجتماعي للدار</span></h3>
        <div class="form-grid">
          <div class="form-group"><label class="form-label">فيسبوك</label><input type="url" id="soc-fb" class="form-control ltr-text" value="${escapeHtml(soc.facebook || "")}" /></div>
          <div class="form-group"><label class="form-label">إنستغرام</label><input type="url" id="soc-ig" class="form-control ltr-text" value="${escapeHtml(soc.instagram || "")}" /></div>
          <div class="form-group"><label class="form-label">إكس (X)</label><input type="url" id="soc-x" class="form-control ltr-text" value="${escapeHtml(soc.x || "")}" /></div>
          <div class="form-group"><label class="form-label">تيك توك</label><input type="url" id="soc-tt" class="form-control ltr-text" value="${escapeHtml(soc.tiktok || "")}" /></div>
          <div class="form-group"><label class="form-label">يوتيوب</label><input type="url" id="soc-yt" class="form-control ltr-text" value="${escapeHtml(soc.youtube || "")}" /></div>
          <div class="form-group"><label class="form-label">تيليغرام</label><input type="url" id="soc-tg" class="form-control ltr-text" value="${escapeHtml(soc.telegram || "")}" /></div>
        </div>
      </section>
    </div>

    <div style="display:flex;justify-content:flex-end;">
      <button type="button" id="btn-save-admin-settings" class="btn btn-primary btn-lg">
        <i data-lucide="save"></i>
        <span>حفظ إعدادات التشغيل</span>
      </button>
    </div>
  `;
}

function bindAdminSettings(container, ctx) {
  container.querySelector("#btn-save-admin-settings")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "حفظ الإعدادات",
      message: "ستنعكس هذه التعديلات مباشرة في الموقع العام. متابعة؟"
    });
    if (!ok) return;

    const visibility = {};
    container.querySelectorAll("[data-vis-k]").forEach((el) => {
      visibility[el.getAttribute("data-vis-k")] = el.checked;
    });

    const waSales = container.querySelector("#set-wa-sales").value.trim();
    const waSup = container.querySelector("#set-wa-sup").value.trim();

    await savePublicSettings({
      currency: AppStore.publicSettings.currency || "ج.م", // مصدر الحقيقة إعداد عملة الجسر
      salesWhatsapp: waSales ? normalizeWhatsAppNumber(waSales) : "",
      supportWhatsapp: waSup ? normalizeWhatsAppNumber(waSup) : "",
      siteSubscriptionSalesEnabled: container.querySelector("#set-sub-sales").checked,
      announcementBar: {
        enabled: container.querySelector("#set-ann-on").checked,
        text: container.querySelector("#set-ann-txt").value.trim(),
        linkUrl: safeUrl(container.querySelector("#set-ann-url").value.trim())
      },
      visibility,
      appLinks: {
        webBaseUrl: safeUrl(container.querySelector("#set-web-url").value.trim().replace(/\/+$/, "")).replace(/\/+$/, ""),
        googlePlayEnabled: container.querySelector("#set-gp-on").checked,
        googlePlayUrl: safeUrl(container.querySelector("#set-gp-url").value.trim()),
        galaxyStoreEnabled: container.querySelector("#set-galaxy-on").checked,
        galaxyStoreUrl: safeUrl(container.querySelector("#set-galaxy-url").value.trim()),
        directApkEnabled: container.querySelector("#set-apk-on").checked,
        directApkUrl: safeUrl(container.querySelector("#set-apk-url").value.trim())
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

    await logAudit("update_public_settings", "settings", "public", "تحديث إعدادات التشغيل والواتساب");
    showToast("تم حفظ الإعدادات وتطبيقها.", "success");
    renderCurrent(container, ctx);
  });
}

/* ============================================================================
 * 4. الصفحات الرسمية
 * ========================================================================== */

function renderPagesEditor() {
  return `
    <div class="two-col-grid">
      ${OFFICIAL_PAGES.map((p) => {
        const d = state.pages[p.id] || { title: p.title, content: "" };
        return `
          <section class="glass-card section-card">
            <h3 class="section-title" style="margin-bottom:10px;"><i data-lucide="file-text"></i><span>${escapeHtml(p.title)}</span></h3>
            <div class="form-group" style="margin-bottom:8px;">
              <input type="text" class="form-control" id="pg-t-${p.id}" value="${escapeHtml(d.title || p.title)}" />
            </div>
            <div class="form-group" style="margin-bottom:10px;">
              <textarea class="form-control" style="min-height:130px;" id="pg-c-${escapeHtml(p.id)}">${escapeHtml(d.content || "")}</textarea>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-save-pg="${escapeHtml(p.id)}">حفظ الصفحة</button>
          </section>
        `;
      }).join("")}
    </div>
  `;
}

function bindPagesEditor(container) {
  container.querySelectorAll("[data-save-pg]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-save-pg");
      const title = container.querySelector(`#pg-t-${id}`).value.trim();
      const content = container.querySelector(`#pg-c-${id}`).value.trim();
      await setDoc(doc(db, "pages", id), { title, content, updatedAt: serverTimestamp() }, { merge: true });
      await logAudit("update_page", "page", id, `تحديث صفحة ${title}`);
      showToast(`تم حفظ «${title}».`, "success");
    });
  });
}
