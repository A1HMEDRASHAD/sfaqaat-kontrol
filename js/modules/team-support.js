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
  orderBy,
  limit,
  startAfter,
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
  safeNumber,
  showToast,
  confirmAction,
  formatDateArabic,
  warnLoadFailure
} from "../core/ui.js";

let state = {
  tab: "staff", // staff | support | reviews | audit
  selectedId: null,
  staff: [],
  tickets: [],
  reviews: [],
  comments: [],
  logs: [],
  logsLastDoc: null,
  logsHasMore: false
};

function getAllowedTabs() {
  const tabs = [];
  if (isAdminOrDev()) tabs.push("staff");
  if (can("support")) tabs.push("support");
  if (can("reviews")) tabs.push("reviews");
  if (isDeveloper() || can("audit.view")) tabs.push("audit");
  return tabs;
}

export async function render(container, ctx = {}) {
  const allowed = getAllowedTabs();
  if (!allowed.length) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>لا توجد صلاحية لعرض أقسام الفريق والدعم.</p></div>`;
    refreshIcons(container);
    return;
  }
  if (ctx.initialTab && allowed.includes(ctx.initialTab)) state.tab = ctx.initialTab;
  if (!allowed.includes(state.tab)) state.tab = allowed[0];
  await loadTab();
  renderCurrent(container, ctx);
}

async function loadTab() {
  if (state.tab === "staff" && isAdminOrDev()) {
    const snap = await getDocs(query(collection(db, "staff_accounts"), limit(200))).catch((e) => warnLoadFailure(e));
    state.staff = snap.docs.map((d) => ({ email: d.id, ...d.data() }));
  } else if (state.tab === "support" && can("support")) {
    const snap = await getDocs(query(collection(db, "support_tickets"), orderBy("updatedAt", "desc"), limit(150)))
      .catch(() => getDocs(query(collection(db, "support_tickets"), limit(150))).catch((e) => warnLoadFailure(e)));
    state.tickets = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.seconds || b.createdAt?.seconds || 0) - (a.updatedAt?.seconds || a.createdAt?.seconds || 0));
  } else if (state.tab === "reviews" && can("reviews")) {
    const [rSnap, cSnap] = await Promise.all([
      getDocs(query(collection(db, "reviews"), orderBy("createdAt", "desc"), limit(150)))
        .catch(() => getDocs(query(collection(db, "reviews"), limit(150))).catch((e) => warnLoadFailure(e))),
      getDocs(query(collection(db, "comments"), orderBy("createdAt", "desc"), limit(150)))
        .catch(() => getDocs(query(collection(db, "comments"), limit(150))).catch((e) => warnLoadFailure(e)))
    ]);
    state.reviews = rSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    state.comments = cSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } else if (state.tab === "audit" && (isDeveloper() || can("audit.view"))) {
    const AUDIT_PAGE = 80;
    const qLogs = isDeveloper()
      ? query(collection(db, "audit_logs"), orderBy("createdAt", "desc"), limit(AUDIT_PAGE))
      : query(collection(db, "audit_logs"), where("visibility", "==", "admin"), orderBy("createdAt", "desc"), limit(AUDIT_PAGE));
    const fallbackQ = isDeveloper()
      ? query(collection(db, "audit_logs"), limit(AUDIT_PAGE))
      : query(collection(db, "audit_logs"), where("visibility", "==", "admin"), limit(AUDIT_PAGE));
    const snap = await getDocs(qLogs).catch(() => getDocs(fallbackQ).catch((e) => warnLoadFailure(e)));
    state.logs = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    state.logsLastDoc = snap.docs[snap.docs.length - 1] || null;
    state.logsHasMore = snap.docs.length === AUDIT_PAGE;
  }
}

async function loadMoreAuditLogs(container, ctx) {
  if (!state.logsLastDoc || !(isDeveloper() || can("audit.view"))) return;
  const AUDIT_PAGE = 80;
  const qLogs = isDeveloper()
    ? query(collection(db, "audit_logs"), orderBy("createdAt", "desc"), startAfter(state.logsLastDoc), limit(AUDIT_PAGE))
    : query(collection(db, "audit_logs"), where("visibility", "==", "admin"), orderBy("createdAt", "desc"), startAfter(state.logsLastDoc), limit(AUDIT_PAGE));
  const snap = await getDocs(qLogs).catch((e) => warnLoadFailure(e));
  const more = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.logs = [...state.logs, ...more];
  state.logsLastDoc = snap.docs[snap.docs.length - 1] || null;
  state.logsHasMore = snap.docs.length === AUDIT_PAGE;
  renderCurrent(container, ctx);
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
  ctx.setHeadingActions?.("");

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


  container.querySelectorAll("[data-open-ts]").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.getAttribute("data-open-ts");
      renderCurrent(container, ctx);
    });
  });

  if (state.tab === "reviews") bindReviewsActions(container, ctx);
  if (state.tab === "audit") {
    container.querySelector("#btn-audit-load-more")?.addEventListener("click", () => loadMoreAuditLogs(container, ctx));
  }
  refreshIcons(container);
}

function renderStaffCards() {
  if (state.staff.length === 0) {
    return `<div class="glass-card empty-state"><i data-lucide="users"></i><p>لا حسابات ممنوحة بعد. الدخول لأحمد ونازلي فقط، والمنح بالبريد من شاشة «الصلاحيات» في النظام (للمطور وحده).</p></div>`;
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
  const staffDock = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } }
  ];
  // حذف حسابات staff_accounts للمطور وحده (يُمنع المدير/المديرة من الحذف أو السحب)
  if (isDeveloper()) {
    staffDock.push({
      id: "del",
      label: "حذف",
      icon: "trash-2",
      variant: "danger",
      onClick: async () => {
        if (!isDeveloper()) return showToast("حذف حسابات الموظفين وصلاحياتهم للمطور وحده.", "warning");
        const ok = await confirmAction({ title: "حذف حساب موظف", message: `سحب صلاحيات (${st.email}) وحذفه؟`, danger: true });
        if (!ok) return;
        await deleteDoc(doc(db, "staff_accounts", st.email));
        await logAudit("delete_staff", "staff", st.email, `حذف موظف ${st.email}`);
        state.selectedId = null;
        showToast("تم حذف الموظف.", "success");
        await loadTab();
        renderCurrent(container, ctx);
      }
    });
  }
  ctx.setContextualDock?.(staffDock);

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
      <p class="form-hint" style="margin-bottom:8px;">المنح والتعديل والإيقاف الفوري من شاشة «الصلاحيات» في النظام (للمطور وحده).</p>
      <strong style="display:block;margin-bottom:8px;">الوحدات المسجلة بالمفاتيح القديمة (${granted.length}):</strong>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${granted.length > 0 ? granted.map((p) => `<span class="badge badge-brand">${p.label}</span>`).join("") : `<span class="text-muted">بدون صلاحيات مفعّلة.</span>`}
      </div>
    </section>
  `;
  refreshIcons(container);
}

// منح الصلاحيات في access-manager.js (للمطور وحده، بالبريد، لكل فعل).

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
  const snap = await getDocs(query(collection(db, "support_tickets", ticket.id, "messages"), limit(200))).catch((e) => warnLoadFailure(e));
  const messages = snap.docs.map((d) => d.data()).sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));

  ctx.setHeadingActions?.("");
  const ticketDock = [
    { id: "back", label: "رجوع", icon: "arrow-right", onClick: () => { state.selectedId = null; renderCurrent(container, ctx); } }
  ];
  if (can("support.reply")) {
    ticketDock.push({ id: "send", label: "إرسال الرد", icon: "send", variant: "primary", onClick: () => document.getElementById("btn-tk-send-inline")?.click() });
  }
  if (can("support.close")) {
    ticketDock.push({
      id: "toggle",
      label: ticket.status === "closed" ? "إعادة فتح" : "إغلاق",
      icon: ticket.status === "closed" ? "rotate-ccw" : "check-circle",
      onClick: async () => {
        if (!can("support.close")) return showToast("لا صلاحية إغلاق أو فتح التذاكر.", "warning");
        const next = ticket.status === "closed" ? "open" : "closed";
        const ok = await confirmAction({
          title: next === "closed" ? "إغلاق التذكرة" : "إعادة فتح التذكرة",
          message: `هل أنت متأكد من ${next === "closed" ? "إغلاق" : "إعادة فتح"} تذكرة «${ticket.subject || ""}»؟`,
          confirmText: next === "closed" ? "نعم، إغلاق" : "نعم، إعادة فتح",
          cancelText: "تراجع",
          danger: next === "closed"
        });
        if (!ok) return;
        try {
          await updateDoc(doc(db, "support_tickets", ticket.id), { status: next, updatedAt: serverTimestamp() });
          showToast("تم تحديث حالة التذكرة.", "success");
          await loadTab();
          renderCurrent(container, ctx);
        } catch (err) {
          showToast(err?.message || "تعذر تحديث حالة التذكرة.", "danger");
        }
      }
    });
  }
  ctx.setContextualDock?.(ticketDock);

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
          <div class="info-tile" style="background:${m.senderRole === "staff" ? "var(--brand-soft)" : "var(--surface-subtle)"};">
            <div style="display:flex;justify-content:space-between;font-size:0.78rem;">
              <strong>${escapeHtml(m.senderName || "رد")}</strong>
              <span class="text-muted">${formatDateArabic(m.createdAt)}</span>
            </div>
            <p style="margin-top:4px;">${escapeHtml(m.text || "")}</p>
          </div>
        `).join("")}
      </div>

      ${can("support.reply") ? `
      <div class="form-group">
        <textarea id="tk-inline-reply" class="form-control" placeholder="اكتب ردك هنا..."></textarea>
        <button type="button" id="btn-tk-send-inline" class="btn btn-primary btn-sm" style="width:fit-content;">
          <i data-lucide="send"></i><span>إرسال الرد</span>
        </button>
      </div>` : `<p class="form-hint">عرض فقط: الرد على التذاكر يحتاج صلاحية support.reply.</p>`}
    </section>
  `;

  container.querySelector("#btn-tk-send-inline")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (!can("support.reply")) return showToast("لا صلاحية الرد على التذاكر.", "warning");
    const text = container.querySelector("#tk-inline-reply").value.trim();
    if (!text) return showToast("اكتب الرد أولاً.", "warning");
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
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
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      showToast(err?.message || "تعذر إرسال الرد حالياً.", "danger");
    }
  });

  refreshIcons(container);
}

function renderReviewsList() {
  const canMod = can("reviews.moderate");
  return `
    <div class="two-col-grid">
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="star"></i><span>تقييمات القراء (${state.reviews.length})</span></h3>
        ${state.reviews.length === 0 ? `<p class="text-muted">لا توجد تقييمات.</p>` : `
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${state.reviews.slice(0, 30).map((r) => `
              <div class="switch-row" style="align-items:flex-start;">
                <div>
                  <strong>${escapeHtml(r.userName || "قارئ")}</strong> <span class="badge badge-brand">${safeNumber(r.rating, 5)}/5</span>
                  <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(r.bookTitle || "")}</div>
                  <p style="font-size:0.86rem;margin-top:4px;">${escapeHtml(r.text || "")}</p>
                </div>
                ${canMod ? `<button type="button" class="icon-only-btn" style="color:var(--danger);" data-del-rv="${escapeHtml(r.id)}" aria-label="حذف التقييم"><i data-lucide="trash-2"></i></button>` : ""}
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
                ${canMod ? `<button type="button" class="icon-only-btn" style="color:var(--danger);" data-del-cm="${escapeHtml(c.id)}" aria-label="حذف التعليق"><i data-lucide="trash-2"></i></button>` : ""}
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
      if (!can("reviews.moderate")) return showToast("لا صلاحية حذف التقييمات.", "warning");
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
      if (!can("reviews.moderate")) return showToast("لا صلاحية حذف التعليقات.", "warning");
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
    ${state.logsHasMore ? `<div style="text-align:center;margin-top:12px;"><button type="button" id="btn-audit-load-more" class="btn btn-ghost btn-sm">تحميل المزيد من السجل</button></div>` : ""}
  `;
}
