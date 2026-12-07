import {
  db,
  collection,
  doc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp
} from "../core/firebase-client.js";
import {
  STAFF_PERMISSION_KEYS,
  can,
  isAdminOrDev,
  isDeveloper,
  getAccessState,
  logAudit
} from "../core/permissions.js";
import {
  refreshIcons,
  escapeHtml,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  formatDateArabic
} from "../core/ui.js";

let state = {
  tab: "staff", // staff | support | reviews | audit
  selectedId: null,
  staff: [],
  tickets: [],
  reviews: [],
  comments: [],
  logs: []
};

function getAllowedTabs() {
  const tabs = [];
  if (isAdminOrDev()) tabs.push("staff");
  if (can("support")) tabs.push("support");
  if (can("reviews")) tabs.push("reviews");
  if (isAdminOrDev()) tabs.push("audit");
  return tabs;
}

export async function render(container, ctx = {}) {
  const allowed = getAllowedTabs();
  if (!allowed.includes(state.tab)) state.tab = allowed[0] || "support";
  await loadTab();
  renderCurrent(container, ctx);
}

async function loadTab() {
  if (state.tab === "staff" && isAdminOrDev()) {
    const snap = await getDocs(collection(db, "staff_accounts")).catch(() => ({ docs: [] }));
    state.staff = snap.docs.map((d) => ({ email: d.id, ...d.data() }));
  } else if (state.tab === "support" && can("support")) {
    const snap = await getDocs(collection(db, "support_tickets")).catch(() => ({ docs: [] }));
    state.tickets = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.seconds || b.createdAt?.seconds || 0) - (a.updatedAt?.seconds || a.createdAt?.seconds || 0));
  } else if (state.tab === "reviews" && can("reviews")) {
    const [rSnap, cSnap] = await Promise.all([
      getDocs(collection(db, "reviews")).catch(() => ({ docs: [] })),
      getDocs(collection(db, "comments")).catch(() => ({ docs: [] }))
    ]);
    state.reviews = rSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    state.comments = cSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } else if (state.tab === "audit" && isAdminOrDev()) {
    const qLogs = isDeveloper()
      ? collection(db, "audit_logs")
      : query(collection(db, "audit_logs"), where("visibility", "==", "admin"));
    const snap = await getDocs(qLogs).catch(() => ({ docs: [] }));
    state.logs = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
      .slice(0, 120);
  }
}

async function renderCurrent(container, ctx) {
  if (state.selectedId) {
    if (state.tab === "staff") {
      const st = state.staff.find((x) => x.email === state.selectedId);
      if (st) return renderStaffDetail(container, st, ctx);
    } else if (state.tab === "support") {
      const tk = state.tickets.find((x) => x.id === state.selectedId);
      if (tk) return await renderTicketDetail(container, tk, ctx);
    }
    state.selectedId = null;
  }

  ctx.restoreMainDock?.();
  renderList(container, ctx);
}

function renderList(container, ctx) {
  const tabs = getAllowedTabs();
  ctx.setHeadingActions?.(
    state.tab === "staff" && isAdminOrDev()
      ? `<button type="button" class="btn btn-primary btn-sm" id="btn-new-staff-top"><i data-lucide="user-plus"></i><span>موظف جديد</span></button>`
      : ""
  );

  container.innerHTML = `
    <div class="filter-pills-row">
      ${tabs.includes("staff") ? `<button type="button" class="filter-pill ${state.tab === "staff" ? "active" : ""}" data-ts-tab="staff">الموظفون</button>` : ""}
      ${tabs.includes("support") ? `<button type="button" class="filter-pill ${state.tab === "support" ? "active" : ""}" data-ts-tab="support">الدعم الفني</button>` : ""}
      ${tabs.includes("reviews") ? `<button type="button" class="filter-pill ${state.tab === "reviews" ? "active" : ""}" data-ts-tab="reviews">التقييمات والتعليقات</button>` : ""}
      ${tabs.includes("audit") ? `<button type="button" class="filter-pill ${state.tab === "audit" ? "active" : ""}" data-ts-tab="audit">سجل الرقابة</button>` : ""}
    </div>

    ${state.tab === "staff" ? renderStaffCards() : ""}
    ${state.tab === "support" ? renderTicketsCards() : ""}
    ${state.tab === "reviews" ? renderReviewsList() : ""}
    ${state.tab === "audit" ? renderAuditList() : ""}
  `;

  container.querySelectorAll("[data-ts-tab]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.tab = btn.getAttribute("data-ts-tab");
      state.selectedId = null;
      await loadTab();
      renderCurrent(container, ctx);
    });
  });

  document.getElementById("btn-new-staff-top")?.addEventListener("click", () => openStaffModal(null, container, ctx));

  container.querySelectorAll("[data-open-ts]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-ts");
      renderCurrent(container, ctx);
    });
  });

  if (state.tab === "reviews") bindReviewsActions(container, ctx);
  refreshIcons(container);
}

function renderStaffCards() {
  if (state.staff.length === 0) {
    return `<div class="glass-card empty-state"><i data-lucide="users"></i><p>لا يوجد موظفون مضافون حالياً.</p></div>`;
  }
  return `
    <div class="entity-cards-list">
      ${state.staff.map((st) => {
        const count = STAFF_PERMISSION_KEYS.filter((p) => st.permissions?.[p.key]).length;
        return `
          <article class="glass-card slim-card" data-open-ts="${escapeHtml(st.email)}">
            <div class="slim-thumb circle">${escapeHtml((st.name || "م").charAt(0))}</div>
            <div class="slim-body">
              <div class="slim-title">${escapeHtml(st.name || "موظف")}</div>
              <div class="slim-sub ltr-text" style="text-align:right;">${escapeHtml(st.email)}</div>
              <div class="slim-meta">
                <span class="badge ${st.active !== false ? "badge-success" : "badge-danger"}">${st.active !== false ? "نشط" : "موقوف"}</span>
                <span class="badge badge-neutral">${escapeHtml(st.jobTitle || "موظف")} • ${count} صلاحية</span>
              </div>
            </div>
            <i data-lucide="chevron-left" class="slim-chevron"></i>
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function renderStaffDetail(container, st, ctx) {
  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } },
    { id: "edit", label: "تعديل الصلاحيات", icon: "sliders", variant: "primary", onClick: () => openStaffModal(st, container, ctx) },
    {
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        const ok = await confirmAction({ title: "حذف حساب موظف", message: `سحب صلاحيات (${st.email}) وحذفه؟`, danger: true });
        if (!ok) return;
        await deleteDoc(doc(db, "staff_accounts", st.email));
        await logAudit("delete_staff", "staff", st.email, `حذف موظف ${st.email}`);
        state.selectedId = null;
        showToast("تم حذف الموظف.", "success");
        await loadTab();
        renderCurrent(container, ctx);
      }
    }
  ]);

  const granted = STAFF_PERMISSION_KEYS.filter((p) => st.permissions?.[p.key]);
  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <div>
          <h3>${escapeHtml(st.name || "موظف")}</h3>
          <small class="text-muted ltr-text">${escapeHtml(st.email)}</small>
        </div>
        <span class="badge ${st.active !== false ? "badge-success" : "badge-danger"}">${st.active !== false ? "نشط" : "موقوف"}</span>
      </div>
      <div class="info-tile" style="margin-bottom:12px;">
        <small>المسمى الوظيفي</small>
        <strong>${escapeHtml(st.jobTitle || "موظف")}</strong>
      </div>
      <strong style="display:block;margin-bottom:8px;">الصلاحيات الممنوحة (${granted.length}):</strong>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${granted.length > 0 ? granted.map((p) => `<span class="badge badge-brand">${p.label}</span>`).join("") : `<span class="text-muted">بدون صلاحيات مفعّلة.</span>`}
      </div>
    </section>
  `;
  refreshIcons(container);
}

function openStaffModal(staff, container, ctx) {
  const isEdit = Boolean(staff);
  openModal({
    title: isEdit ? `تعديل صلاحيات: ${staff.email}` : "إضافة موظف جديد",
    icon: "user-cog",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span"><label class="form-label">البريد الإلكتروني (Google) *</label><input type="email" id="st-em" class="form-control ltr-text" value="${escapeHtml(staff?.email || "")}" ${isEdit ? "readonly" : ""} /></div>
        <div class="form-group"><label class="form-label">الاسم *</label><input type="text" id="st-nm" class="form-control" value="${escapeHtml(staff?.name || "")}" /></div>
        <div class="form-group"><label class="form-label">المسمى الوظيفي</label><input type="text" id="st-jt" class="form-control" value="${escapeHtml(staff?.jobTitle || "موظف مبيعات ومتابعة")}" /></div>
        <div class="form-group full-span">
          <label class="form-label">اختر الصلاحيات:</label>
          <div class="check-grid">
            ${STAFF_PERMISSION_KEYS.map((p) => `
              <label class="check-pill">
                <input type="checkbox" class="st-p-cb" value="${p.key}" ${staff?.permissions?.[p.key] ? "checked" : ""} />
                <span>${p.label}</span>
              </label>
            `).join("")}
          </div>
        </div>
        <div class="form-group full-span"><label class="check-pill"><input type="checkbox" id="st-act" ${staff?.active !== false ? "checked" : ""} /><span>الحساب نشط</span></label></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-st-cancel">إلغاء</button>
      <button type="button" class="btn btn-primary" id="btn-st-save">حفظ الصلاحيات</button>
    `
  });

  document.getElementById("btn-st-cancel").onclick = closeModal;
  document.getElementById("btn-st-save").onclick = async () => {
    const email = document.getElementById("st-em").value.trim().toLowerCase();
    const name = document.getElementById("st-nm").value.trim();
    if (!email || !email.includes("@") || !name) return showToast("أدخل البريد والاسم.", "warning");

    const permissions = {};
    document.querySelectorAll(".st-p-cb").forEach((c) => { permissions[c.value] = c.checked; });

    await setDoc(doc(db, "staff_accounts", email), {
      email,
      name,
      jobTitle: document.getElementById("st-jt").value.trim() || "موظف",
      permissions,
      active: document.getElementById("st-act").checked,
      updatedAt: serverTimestamp(),
      ...(isEdit ? {} : { createdAt: serverTimestamp() })
    }, { merge: true });

    await logAudit("save_staff", "staff", email, `تحديث صلاحيات الموظف ${name}`);
    closeModal();
    showToast("تم حفظ بيانات الموظف.", "success");
    await loadTab();
    state.selectedId = email;
    renderCurrent(container, ctx);
  };
}

function renderTicketsCards() {
  if (state.tickets.length === 0) {
    return `<div class="glass-card empty-state"><i data-lucide="life-buoy"></i><p>لا توجد تذاكر دعم فني واردة.</p></div>`;
  }
  return `
    <div class="entity-cards-list">
      ${state.tickets.map((t) => `
        <article class="glass-card slim-card" data-open-ts="${escapeHtml(t.id)}">
          <div class="slim-thumb square"><i data-lucide="message-circle"></i></div>
          <div class="slim-body">
            <div class="slim-title">${escapeHtml(t.subject || "استفسار فني")}</div>
            <div class="slim-sub">${escapeHtml(t.userName || "عميل")} • ${formatDateArabic(t.updatedAt || t.createdAt)}</div>
            <div class="slim-meta">
              <span class="badge ${t.status === "closed" ? "badge-neutral" : t.status === "answered" ? "badge-success" : "badge-warning"}">
                ${t.status === "closed" ? "مغلقة" : t.status === "answered" ? "تم الرد" : "بانتظار الرد"}
              </span>
            </div>
          </div>
          <i data-lucide="chevron-left" class="slim-chevron"></i>
        </article>
      `).join("")}
    </div>
  `;
}

async function renderTicketDetail(container, ticket, ctx) {
  const snap = await getDocs(collection(db, "support_tickets", ticket.id, "messages")).catch(() => ({ docs: [] }));
  const messages = snap.docs.map((d) => d.data()).sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));

  ctx.setHeadingActions?.("");
  ctx.setContextualDock?.([
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } },
    { id: "send", label: "إرسال الرد", icon: "send", variant: "primary", onClick: () => document.getElementById("btn-tk-send-inline")?.click() },
    {
      id: "toggle",
      label: ticket.status === "closed" ? "إعادة فتح" : "إغلاق",
      icon: ticket.status === "closed" ? "rotate-ccw" : "check-circle",
      onClick: async () => {
        const next = ticket.status === "closed" ? "open" : "closed";
        await updateDoc(doc(db, "support_tickets", ticket.id), { status: next, updatedAt: serverTimestamp() });
        showToast("تم تحديث حالة التذكرة.", "success");
        await loadTab();
        renderCurrent(container, ctx);
      }
    }
  ]);

  container.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <div>
          <h3>${escapeHtml(ticket.subject || "")}</h3>
          <small class="text-muted">${escapeHtml(ticket.userName || "")} • <span class="ltr-text">${escapeHtml(ticket.userEmail || "")}</span></small>
        </div>
        <span class="badge ${ticket.status === "closed" ? "badge-neutral" : "badge-warning"}">${ticket.status === "closed" ? "مغلقة" : "مفتوحة"}</span>
      </div>
      <div class="info-tile" style="margin-bottom:14px;">
        <small>الرسالة الأصلية</small>
        <p style="margin-top:4px;">${escapeHtml(ticket.message || "")}</p>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
        ${messages.map((m) => `
          <div class="info-tile" style="background:${m.senderRole === "staff" ? "var(--brand-soft)" : "#fff"};">
            <div style="display:flex;justify-content:space-between;font-size:0.78rem;">
              <strong>${escapeHtml(m.senderName || "رد")}</strong>
              <span class="text-muted">${formatDateArabic(m.createdAt)}</span>
            </div>
            <p style="margin-top:4px;">${escapeHtml(m.text || "")}</p>
          </div>
        `).join("")}
      </div>

      <div class="form-group">
        <textarea id="tk-inline-reply" class="form-control" placeholder="اكتب ردك هنا..."></textarea>
        <button type="button" id="btn-tk-send-inline" class="btn btn-primary btn-sm" style="width:fit-content;">
          <i data-lucide="send"></i><span>إرسال الرد</span>
        </button>
      </div>
    </section>
  `;

  container.querySelector("#btn-tk-send-inline")?.addEventListener("click", async () => {
    const text = container.querySelector("#tk-inline-reply").value.trim();
    if (!text) return showToast("اكتب الرد أولاً.", "warning");
    const actor = getAccessState();
    await addDoc(collection(db, "support_tickets", ticket.id, "messages"), {
      text,
      senderRole: "staff",
      senderName: actor.displayName || "فريق الدعم",
      senderEmail: actor.email,
      createdAt: serverTimestamp()
    });
    await updateDoc(doc(db, "support_tickets", ticket.id), { status: "answered", updatedAt: serverTimestamp() });
    await logAudit("reply_ticket", "ticket", ticket.id, `الرد على تذكرة ${ticket.subject}`);
    showToast("تم إرسال الرد.", "success");
    await loadTab();
    renderCurrent(container, ctx);
  });

  refreshIcons(container);
}

function renderReviewsList() {
  return `
    <div class="two-col-grid">
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="star"></i><span>تقييمات القراء (${state.reviews.length})</span></h3>
        ${state.reviews.length === 0 ? `<p class="text-muted">لا توجد تقييمات.</p>` : `
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${state.reviews.slice(0, 30).map((r) => `
              <div class="switch-row" style="align-items:flex-start;">
                <div>
                  <strong>${escapeHtml(r.userName || "قارئ")}</strong> <span class="badge badge-brand">${r.rating || 5}/5</span>
                  <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(r.bookTitle || "")}</div>
                  <p style="font-size:0.86rem;margin-top:4px;">${escapeHtml(r.text || "")}</p>
                </div>
                <button type="button" class="icon-only-btn" style="color:var(--danger);" data-del-rv="${r.id}"><i data-lucide="trash-2"></i></button>
              </div>
            `).join("")}
          </div>
        `}
      </section>

      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="message-square"></i><span>التعليقات (${state.comments.length})</span></h3>
        ${state.comments.length === 0 ? `<p class="text-muted">لا توجد تعليقات.</p>` : `
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${state.comments.slice(0, 30).map((c) => `
              <div class="switch-row" style="align-items:flex-start;">
                <div>
                  <strong>${escapeHtml(c.userName || "قارئ")}</strong>
                  <p style="font-size:0.86rem;margin-top:4px;">${escapeHtml(c.text || "")}</p>
                </div>
                <button type="button" class="icon-only-btn" style="color:var(--danger);" data-del-cm="${c.id}"><i data-lucide="trash-2"></i></button>
              </div>
            `).join("")}
          </div>
        `}
      </section>
    </div>
  `;
}

function bindReviewsActions(container, ctx) {
  container.querySelectorAll("[data-del-rv]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ok = await confirmAction({ title: "حذف التقييم", message: "حذف هذا التقييم نهائياً؟", danger: true });
      if (!ok) return;
      await deleteDoc(doc(db, "reviews", btn.getAttribute("data-del-rv")));
      showToast("تم حذف التقييم.", "success");
      await loadTab();
      renderCurrent(container, ctx);
    });
  });
  container.querySelectorAll("[data-del-cm]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ok = await confirmAction({ title: "حذف التعليق", message: "حذف هذا التعليق نهائياً؟", danger: true });
      if (!ok) return;
      await deleteDoc(doc(db, "comments", btn.getAttribute("data-del-cm")));
      showToast("تم حذف التعليق.", "success");
      await loadTab();
      renderCurrent(container, ctx);
    });
  });
}

function renderAuditList() {
  if (state.logs.length === 0) {
    return `<div class="glass-card empty-state"><i data-lucide="history"></i><p>لا توجد عمليات مسجلة.</p></div>`;
  }
  return `
    <div class="entity-cards-list">
      ${state.logs.map((l) => `
        <div class="glass-card slim-card" style="cursor:default;">
          <div class="slim-thumb square"><i data-lucide="activity"></i></div>
          <div class="slim-body">
            <div class="slim-title">${escapeHtml(l.summary || l.action || "")}</div>
            <div class="slim-sub">${escapeHtml(l.actorName || "")} • ${formatDateArabic(l.createdAt)}</div>
            <div class="slim-meta">
              <span class="badge badge-info">${escapeHtml(l.action || "")}</span>
              <span class="badge badge-neutral">${escapeHtml(l.actorRole || "")}</span>
            </div>
          </div>
        </div>
      `).join("")}
    </div>
  `;
}
