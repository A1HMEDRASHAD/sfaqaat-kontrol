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
  staff: [],
  tickets: [],
  reviews: [],
  comments: [],
  logs: []
};

export async function render(container) {
  // تحديد التبويب الافتراضي المتاح لصلاحية المستخدم
  const availableTabs = getAvailableTabs();
  if (!availableTabs.includes(state.tab)) {
    state.tab = availableTabs[0] || "support";
  }
  await loadCurrentTabData();
  renderView(container);
}

function getAvailableTabs() {
  const tabs = [];
  if (isAdminOrDev()) tabs.push("staff");
  if (can("support")) tabs.push("support");
  if (can("reviews")) tabs.push("reviews");
  if (isAdminOrDev()) tabs.push("audit");
  return tabs;
}

async function loadCurrentTabData() {
  if (state.tab === "staff" && isAdminOrDev()) {
    const snap = await getDocs(collection(db, "staff_accounts"));
    state.staff = snap.docs.map((d) => ({ email: d.id, ...d.data() }));
  } else if (state.tab === "support" && can("support")) {
    const snap = await getDocs(collection(db, "support_tickets"));
    state.tickets = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.seconds || b.createdAt?.seconds || 0) - (a.updatedAt?.seconds || a.createdAt?.seconds || 0));
  } else if (state.tab === "reviews" && can("reviews")) {
    const [rSnap, cSnap] = await Promise.all([
      getDocs(collection(db, "reviews")),
      getDocs(collection(db, "comments"))
    ]);
    state.reviews = rSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    state.comments = cSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } else if (state.tab === "audit" && isAdminOrDev()) {
    // الإدارة تستعلم فقط عن السجلات المرئية لها؛ المطور يرى السجل الكامل
    const qLogs = isDeveloper()
      ? collection(db, "audit_logs")
      : query(collection(db, "audit_logs"), where("visibility", "==", "admin"));
    const snap = await getDocs(qLogs);
    state.logs = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
      .slice(0, 120);
  }
}

function renderView(container) {
  const tabs = getAvailableTabs();

  container.innerHTML = `
    <div class="toolbar-row">
      <div class="tabs-bar">
        ${tabs.includes("staff") ? `
          <button class="tab-btn ${state.tab === "staff" ? "active" : ""}" data-ts-tab="staff">
            <i data-lucide="users"></i>
            <span>الموظفون والصلاحيات</span>
          </button>` : ""}
        ${tabs.includes("support") ? `
          <button class="tab-btn ${state.tab === "support" ? "active" : ""}" data-ts-tab="support">
            <i data-lucide="life-buoy"></i>
            <span>تذاكر الدعم الفني</span>
          </button>` : ""}
        ${tabs.includes("reviews") ? `
          <button class="tab-btn ${state.tab === "reviews" ? "active" : ""}" data-ts-tab="reviews">
            <i data-lucide="message-square-text"></i>
            <span>التقييمات والتعليقات</span>
          </button>` : ""}
        ${tabs.includes("audit") ? `
          <button class="tab-btn ${state.tab === "audit" ? "active" : ""}" data-ts-tab="audit">
            <i data-lucide="history"></i>
            <span>سجل الرقابة والنشاط</span>
          </button>` : ""}
      </div>

      ${state.tab === "staff" && isAdminOrDev() ? `
        <button id="btn-add-staff" class="btn btn-primary">
          <i data-lucide="user-plus"></i>
          <span>إضافة موظف جديد</span>
        </button>
      ` : ""}
    </div>

    ${state.tab === "staff" ? renderStaffSection() : ""}
    ${state.tab === "support" ? renderSupportSection() : ""}
    ${state.tab === "reviews" ? renderReviewsSection() : ""}
    ${state.tab === "audit" ? renderAuditSection() : ""}
  `;

  container.querySelectorAll("[data-ts-tab]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.tab = btn.getAttribute("data-ts-tab");
      await loadCurrentTabData();
      renderView(container);
    });
  });

  if (state.tab === "staff") bindStaffEvents(container);
  if (state.tab === "support") bindSupportEvents(container);
  if (state.tab === "reviews") bindReviewsEvents(container);

  refreshIcons(container);
}

/* ============================================================================
 * 1. إدارة الموظفين وتفصيل صلاحياتهم
 * ========================================================================== */

function renderStaffSection() {
  return `
    <section class="glass-card section-card">
      ${state.staff.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="users"></i>
          <p>لم يتم إضافة موظفين بعد. يمكنك إضافة موظف وتحديد الأقسام المسموح له بإدارتها بدقة.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>الموظف والبريد</th>
                <th>المسمى الوظيفي</th>
                <th>الصلاحيات الممنوحة</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${state.staff.map((st) => {
                const granted = STAFF_PERMISSION_KEYS
                  .filter((p) => st.permissions?.[p.key])
                  .map((p) => `<span class="badge badge-neutral">${p.label}</span>`)
                  .join(" ");
                return `
                  <tr>
                    <td>
                      <strong>${escapeHtml(st.name || "موظف")}</strong>
                      <div class="text-muted ltr-text" style="font-size:0.8rem;">${escapeHtml(st.email)}</div>
                    </td>
                    <td>${escapeHtml(st.jobTitle || "موظف")}</td>
                    <td style="max-width:340px;"><div style="display:flex;gap:4px;flex-wrap:wrap;">${granted || "—"}</div></td>
                    <td>
                      <span class="badge ${st.active !== false ? "badge-success" : "badge-danger"}">
                        ${st.active !== false ? "نشط" : "موقوف"}
                      </span>
                    </td>
                    <td>
                      <div class="actions-inline">
                        <button class="btn btn-ghost btn-sm" data-edit-staff="${escapeHtml(st.email)}">
                          <i data-lucide="sliders"></i>
                          <span>تعديل الصلاحيات</span>
                        </button>
                        <button class="btn btn-danger btn-sm" data-delete-staff="${escapeHtml(st.email)}">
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

function bindStaffEvents(container) {
  const btnAdd = container.querySelector("#btn-add-staff");
  if (btnAdd) btnAdd.onclick = () => openStaffModal(null, container);

  container.querySelectorAll("[data-edit-staff]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const st = state.staff.find((x) => x.email === btn.getAttribute("data-edit-staff"));
      if (st) openStaffModal(st, container);
    });
  });

  container.querySelectorAll("[data-delete-staff]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const email = btn.getAttribute("data-delete-staff");
      const ok = await confirmAction({
        title: "حذف حساب موظف",
        message: `سيتم سحب كافة صلاحيات لوحة التحكم من (${email}) فوراً. هل أنت متأكد؟`,
        danger: true
      });
      if (!ok) return;

      await deleteDoc(doc(db, "staff_accounts", email));
      await logAudit("delete_staff", "staff", email, `سحب صلاحيات وحذف الموظف ${email}`);
      showToast("تم حذف الموظف وسحب صلاحياته.", "success");
      await loadCurrentTabData();
      renderView(container);
    });
  });
}

function openStaffModal(staff, container) {
  const isEdit = Boolean(staff);

  openModal({
    title: isEdit ? `تعديل صلاحيات: ${staff.email}` : "إضافة موظف جديد",
    icon: "user-cog",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">البريد الإلكتروني (Google) *</label>
          <input type="email" id="st-email" class="form-control ltr-text" value="${escapeHtml(staff?.email || "")}" ${isEdit ? "readonly" : ""} placeholder="employee@gmail.com" />
        </div>
        <div class="form-group">
          <label class="form-label">اسم الموظف *</label>
          <input type="text" id="st-name" class="form-control" value="${escapeHtml(staff?.name || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">المسمى الوظيفي</label>
          <input type="text" id="st-title" class="form-control" value="${escapeHtml(staff?.jobTitle || "مندوب مبيعات ومتابعة")}" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">الصلاحيات التفصيلية:</label>
          <div class="check-grid">
            ${STAFF_PERMISSION_KEYS.map((p) => `
              <label class="check-pill">
                <input type="checkbox" class="st-perm-cb" value="${p.key}" ${staff?.permissions?.[p.key] ? "checked" : ""} />
                <span>${p.label}</span>
              </label>
            `).join("")}
          </div>
        </div>
        <div class="form-group full-span">
          <label class="check-pill">
            <input type="checkbox" id="st-active" ${staff?.active !== false ? "checked" : ""} />
            <span>الحساب نشط ومسموح له بالدخول</span>
          </label>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-st-cancel">
        <i data-lucide="x"></i>
        <span>إلغاء</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-st-save">
        <i data-lucide="save"></i>
        <span>اعتماد الصلاحيات</span>
      </button>
    `
  });

  document.getElementById("btn-st-cancel").onclick = closeModal;
  document.getElementById("btn-st-save").onclick = async () => {
    const email = document.getElementById("st-email").value.trim().toLowerCase();
    const name = document.getElementById("st-name").value.trim();
    if (!email || !email.includes("@") || !name) {
      showToast("يرجى إدخال بريد إلكتروني صحيح واسم الموظف.", "warning");
      return;
    }

    const permissions = {};
    document.querySelectorAll(".st-perm-cb").forEach((cb) => {
      permissions[cb.value] = cb.checked;
    });

    await setDoc(doc(db, "staff_accounts", email), {
      email,
      name,
      jobTitle: document.getElementById("st-title").value.trim() || "موظف",
      permissions,
      active: document.getElementById("st-active").checked,
      updatedAt: serverTimestamp(),
      ...(isEdit ? {} : { createdAt: serverTimestamp() })
    }, { merge: true });

    await logAudit("save_staff", "staff", email, `حفظ صلاحيات الموظف ${name} (${email})`);
    closeModal();
    showToast("تم حفظ بيانات وصلاحيات الموظف بنجاح.", "success");
    await loadCurrentTabData();
    renderView(container);
  };
}

/* ============================================================================
 * 2. تذاكر الدعم الفني
 * ========================================================================== */

function renderSupportSection() {
  return `
    <section class="glass-card section-card">
      ${state.tickets.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="life-buoy"></i>
          <p>لا توجد تذاكر دعم فني واردة حالياً.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>الموضوع</th>
                <th>المستخدم</th>
                <th>الحالة</th>
                <th>آخر تحديث</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${state.tickets.map((t) => `
                <tr>
                  <td><strong>${escapeHtml(t.subject || "استفسار فني")}</strong></td>
                  <td>
                    <div>${escapeHtml(t.userName || "مستخدم")}</div>
                    <small class="text-muted ltr-text">${escapeHtml(t.userEmail || "")}</small>
                  </td>
                  <td>
                    <span class="badge ${t.status === "closed" ? "badge-neutral" : t.status === "answered" ? "badge-success" : "badge-warning"}">
                      ${t.status === "closed" ? "مغلقة" : t.status === "answered" ? "تم الرد" : "بانتظار الرد"}
                    </span>
                  </td>
                  <td>${formatDateArabic(t.updatedAt || t.createdAt)}</td>
                  <td>
                    <button class="btn btn-primary btn-sm" data-open-ticket="${t.id}">
                      <i data-lucide="message-circle"></i>
                      <span>فتح المحادثة والرد</span>
                    </button>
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

function bindSupportEvents(container) {
  container.querySelectorAll("[data-open-ticket]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ticket = state.tickets.find((t) => t.id === btn.getAttribute("data-open-ticket"));
      if (ticket) openTicketModal(ticket, container);
    });
  });
}

async function openTicketModal(ticket, container) {
  const msgsSnap = await getDocs(collection(db, "support_tickets", ticket.id, "messages"));
  const messages = msgsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));

  openModal({
    title: `تذكرة دعم: ${ticket.subject || ""}`,
    icon: "life-buoy",
    size: "lg",
    bodyHtml: `
      <div class="upload-box">
        <strong>${escapeHtml(ticket.userName || "مستخدم")} (${escapeHtml(ticket.userEmail || "")})</strong>
        <p>${escapeHtml(ticket.message || "")}</p>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;max-height:260px;overflow-y:auto;">
        ${messages.map((m) => `
          <div class="switch-row" style="flex-direction:column;align-items:flex-start;background:${m.senderRole === "staff" ? "var(--gold-soft)" : "#fff"};">
            <div style="display:flex;justify-content:space-between;width:100%;font-size:0.8rem;">
              <strong>${escapeHtml(m.senderName || (m.senderRole === "staff" ? "فريق الدعم" : "المستخدم"))}</strong>
              <span class="text-muted">${formatDateArabic(m.createdAt)}</span>
            </div>
            <div>${escapeHtml(m.text)}</div>
          </div>
        `).join("")}
      </div>

      <div class="form-group">
        <label class="form-label">اكتب رد فريق الدعم الفني</label>
        <textarea id="tk-reply-text" class="form-control" placeholder="اكتب ردك هنا ليظهر للمستخدم في الموقع والتطبيق..."></textarea>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-tk-toggle-close" style="margin-left:auto;">
        <i data-lucide="${ticket.status === "closed" ? "rotate-ccw" : "check-circle"}"></i>
        <span>${ticket.status === "closed" ? "إعادة فتح التذكرة" : "إغلاق التذكرة"}</span>
      </button>
      <button type="button" class="btn btn-primary" id="btn-tk-send">
        <i data-lucide="send"></i>
        <span>إرسال الرد</span>
      </button>
    `
  });

  document.getElementById("btn-tk-send").onclick = async () => {
    const text = document.getElementById("tk-reply-text").value.trim();
    if (!text) {
      showToast("يرجى كتابة نص الرد أولاً.", "warning");
      return;
    }
    const actor = getAccessState();
    await addDoc(collection(db, "support_tickets", ticket.id, "messages"), {
      text,
      senderRole: "staff",
      senderName: actor.displayName || "فريق الدعم",
      senderEmail: actor.email,
      createdAt: serverTimestamp()
    });
    await updateDoc(doc(db, "support_tickets", ticket.id), {
      status: "answered",
      updatedAt: serverTimestamp()
    });
    await logAudit("reply_ticket", "ticket", ticket.id, `الرد على تذكرة دعم: ${ticket.subject}`);
    closeModal();
    showToast("تم إرسال الرد بنجاح.", "success");
    await loadCurrentTabData();
    renderView(container);
  };

  document.getElementById("btn-tk-toggle-close").onclick = async () => {
    const nextStatus = ticket.status === "closed" ? "open" : "closed";
    await updateDoc(doc(db, "support_tickets", ticket.id), {
      status: nextStatus,
      updatedAt: serverTimestamp()
    });
    await logAudit("status_ticket", "ticket", ticket.id, `تغيير حالة التذكرة إلى ${nextStatus}`);
    closeModal();
    showToast("تم تحديث حالة التذكرة.", "success");
    await loadCurrentTabData();
    renderView(container);
  };
}

/* ============================================================================
 * 3. إدارة التقييمات والتعليقات
 * ========================================================================== */

function renderReviewsSection() {
  return `
    <div class="two-col-grid">
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="star"></i><span>تقييمات الكتب (${state.reviews.length})</span></h3>
        </div>
        ${state.reviews.length === 0 ? `<div class="empty-state"><p>لا توجد تقييمات بعد.</p></div>` : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>القارئ</th><th>التقييم والنص</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                ${state.reviews.slice(0, 40).map((r) => `
                  <tr>
                    <td>
                      <strong>${escapeHtml(r.userName || "قارئ")}</strong>
                      <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(r.bookTitle || r.bookId || "")}</div>
                    </td>
                    <td>
                      <span class="badge badge-gold">${r.rating || 5} / 5</span>
                      <div style="margin-top:4px;font-size:0.86rem;">${escapeHtml(r.text || "")}</div>
                    </td>
                    <td>
                      <button class="btn btn-danger btn-sm" data-del-review="${r.id}">
                        <i data-lucide="trash-2"></i>
                        <span>حذف</span>
                      </button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `}
      </section>

      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="messages-square"></i><span>التعليقات والردود (${state.comments.length})</span></h3>
        </div>
        ${state.comments.length === 0 ? `<div class="empty-state"><p>لا توجد تعليقات بعد.</p></div>` : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>المعلّق</th><th>التعليق</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                ${state.comments.slice(0, 40).map((c) => `
                  <tr>
                    <td><strong>${escapeHtml(c.userName || "قارئ")}</strong></td>
                    <td style="font-size:0.86rem;">${escapeHtml(c.text || "")}</td>
                    <td>
                      <button class="btn btn-danger btn-sm" data-del-comment="${c.id}">
                        <i data-lucide="trash-2"></i>
                        <span>حذف</span>
                      </button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `}
      </section>
    </div>
  `;
}

function bindReviewsEvents(container) {
  container.querySelectorAll("[data-del-review]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-del-review");
      const ok = await confirmAction({
        title: "حذف التقييم",
        message: "هل تريد حذف هذا التقييم نهائياً؟",
        danger: true
      });
      if (!ok) return;
      await deleteDoc(doc(db, "reviews", id));
      await logAudit("delete_review", "review", id, "حذف تقييم مخالف");
      showToast("تم حذف التقييم.", "success");
      await loadCurrentTabData();
      renderView(container);
    });
  });

  container.querySelectorAll("[data-del-comment]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-del-comment");
      const ok = await confirmAction({
        title: "حذف التعليق",
        message: "هل تريد حذف هذا التعليق نهائياً؟",
        danger: true
      });
      if (!ok) return;
      await deleteDoc(doc(db, "comments", id));
      await logAudit("delete_comment", "comment", id, "حذف تعليق مخالف");
      showToast("تم حذف التعليق.", "success");
      await loadCurrentTabData();
      renderView(container);
    });
  });
}

/* ============================================================================
 * 4. سجل الرقابة والنشاط
 * ========================================================================== */

function renderAuditSection() {
  return `
    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="history"></i><span>سجل عمليات الفريق (آخر 120 عملية)</span></h3>
      </div>
      ${state.logs.length === 0 ? `
        <div class="empty-state"><p>لا توجد عمليات مسجلة في السجل بعد.</p></div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>المنفّذ</th>
                <th>الدور</th>
                <th>العملية</th>
                <th>التفاصيل</th>
                <th>التاريخ</th>
              </tr>
            </thead>
            <tbody>
              ${state.logs.map((l) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(l.actorName || "")}</strong>
                    <div class="text-muted ltr-text" style="font-size:0.78rem;">${escapeHtml(l.actorEmail || "")}</div>
                  </td>
                  <td><span class="badge badge-neutral">${escapeHtml(l.actorRole || "")}</span></td>
                  <td><span class="badge badge-info">${escapeHtml(l.action || "")}</span></td>
                  <td>${escapeHtml(l.summary || "")}</td>
                  <td>${formatDateArabic(l.createdAt)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    </section>
  `;
}
