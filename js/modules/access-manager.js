import { db, collection, getDocs, query, limit } from "../core/firebase-client.js";
import {
  PERMISSION_CATALOG, PERMISSION_TEMPLATES, templatePermissions,
  expandLegacyPermissions, normalizeEmail, adminDefaultPermissions
} from "../core/catalog.js";
import {
  isDeveloper, grantAccess, setAccessActive, revokeAccess, PRIMARY_DEV_EMAIL, savePinnedTools
} from "../core/permissions.js";
import {
  refreshIcons, escapeHtml, showToast, confirmAction, openModal, closeModal,
  warnLoadFailure
} from "../core/ui.js";
import { fetchFakeUsers, cleanupFakeUsers } from "../core/bridge-client.js";

/**
 * شاشة «الصلاحيات» — للمطور وحده.
 * لا وصول للكنترول إلا لأحمد ونازلي ومن يمنحه أحمد هنا ببريد:
 * قوالب جاهزة بضغطة + تعديل كل فعل منفرداً + إيقاف فوري + سحب كامل.
 * منح الصلاحيات ومفاتيح الميزات لا تظهر أصلاً في قائمة المنح.
 */
let state = { accounts: [] };

export async function render(container, ctx = {}) {
  if (!isDeveloper()) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>منح الصلاحيات للمطور وحده.</p></div>`;
    refreshIcons(container);
    return;
  }
  const snap = await getDocs(query(collection(db, "staff_accounts"), limit(200))).catch((e) => warnLoadFailure(e));
  state.accounts = snap.docs
    .map((d) => ({ email: d.id, ...d.data() }))
    .filter((a) => a.email !== PRIMARY_DEV_EMAIL)
    .sort((a, b) => (a.email || "").localeCompare(b.email || ""));
  renderMain(container, ctx);
}

function permCount(account) {
  return Object.keys(expandLegacyPermissions(account.permissions || {})).length;
}

function renderMain(container, ctx) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.(
    `<button type="button" class="btn btn-primary btn-sm" id="btn-grant-top"><i data-lucide="user-plus"></i><span>منح ببريد</span></button>`
  );

  container.innerHTML = `
    <div class="alert-box alert-info" style="margin-bottom:14px;">
      الدخول مقصور عليك وعلى نازلي عبر حسابك، ومن تمنحه هنا ببريد موثّق.
      الإيقاف فوري، وكل منح أو سحب يُسجَّل في سجل الرقابة.
      منح الصلاحيات ومفاتيح الميزات لا تُمنح لأي بريد أبداً.
    </div>
    ${state.accounts.length === 0
      ? `<div class="glass-card empty-state"><i data-lucide="shield-check"></i><p>لا حسابات ممنوحة بعد. أنت ونازلي فقط.</p></div>`
      : `<div class="entity-cards-list">
          ${state.accounts.map((a) => `
            <article class="glass-card slim-card" data-open-access="${escapeHtml(a.email)}">
              <div class="slim-thumb circle">${escapeHtml((a.name || a.email || "م").charAt(0))}</div>
              <div class="slim-body">
                <div class="slim-title">${escapeHtml(a.name || a.email)}</div>
                <div class="slim-sub ltr-text" style="text-align:right;">${escapeHtml(a.email)}</div>
                <div class="slim-meta">
                  <span class="badge ${a.active !== false ? "badge-success" : "badge-danger"}">${a.active !== false ? "نشط" : "موقوف فوراً"}</span>
                  <span class="badge badge-brand">${a.role === "admin" ? "إدارة الدار" : "موظف"}</span>
                  <span class="badge badge-neutral">${escapeHtml(a.jobTitle || "بدون مسمى")} • ${permCount(a)} فعلاً ممنوحاً</span>
                </div>
              </div>
              <i data-lucide="chevron-left" class="slim-chevron"></i>
            </article>`).join("")}
        </div>`}
    <section class="glass-card" style="margin-top:16px;padding:16px;">
      <h3 style="margin:0 0 6px;">الحسابات الوهمية وغير الموثّقة</h3>
      <p style="margin:0 0 10px;">غير الموثّق يتصفح فقط؛ الشراء والاشتراك والتعليق لبريد حقيقي موثّق. التنظيف يحذف فقط غير موثّق منذ 7 أيام ومُعلَّماً أو مؤقت النطاق، بعد تأكيدك.</p>
      <div id="fake-users-box">جارٍ التحميل…</div>
    </section>
  `;

  loadFakeUsers(container);
  document.getElementById("btn-grant-top")?.addEventListener("click", () => openGrantModal(null, container, ctx));
  container.querySelectorAll("[data-open-access]").forEach((card) => {
    card.addEventListener("click", () => {
      const account = state.accounts.find((a) => a.email === card.getAttribute("data-open-access"));
      if (account) openGrantModal(account, container, ctx);
    });
  });
  refreshIcons(container);
}

function permissionGroupsHtml(current) {
  return PERMISSION_CATALOG
    .map((group) => {
      const grantable = group.actions.filter((a) => !a.devOnly);
      if (grantable.length === 0) return "";
      return `
        <div class="perm-group">
          <div class="perm-group-title">${escapeHtml(group.label)}</div>
          <div class="perm-actions">
            ${grantable.map((a) => {
              const key = `${group.module}.${a.action}`;
              return `<label class="perm-check">
                <input type="checkbox" data-perm-key="${key}" ${current[key] ? "checked" : ""} />
                <span>${escapeHtml(a.label)}</span>
              </label>`;
            }).join("")}
          </div>
        </div>`;
    })
    .join("");
}

function openGrantModal(account, container, ctx) {
  let current = account ? expandLegacyPermissions(account.permissions || {}) : {};
  if (account?.role === "admin") {
    current = { ...adminDefaultPermissions(), ...current };
    for (const [k, v] of Object.entries(account.permissions || {})) {
      if (v === false) delete current[k];
    }
  }
  openModal({
    title: account ? `صلاحيات ${account.email}` : "منح صلاحيات ببريد",
    icon: "shield-check",
    size: "lg",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">البريد (حساب Google موثّق)</label>
          <input type="email" id="acc-email" class="form-control ltr-text" dir="ltr"
            value="${escapeHtml(account?.email || "")}" ${account ? "readonly" : ""} placeholder="name@example.com" />
        </div>
        <div class="form-group">
          <label class="form-label">الاسم</label>
          <input type="text" id="acc-name" class="form-control" value="${escapeHtml(account?.name || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">المسمى الوظيفي</label>
          <input type="text" id="acc-job" class="form-control" value="${escapeHtml(account?.jobTitle || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label">الجنس</label>
          <select id="acc-gender" class="form-control">
            <option value="" ${!account?.gender ? "selected" : ""}>— اختر —</option>
            <option value="male" ${account?.gender === "male" ? "selected" : ""}>ذكر</option>
            <option value="female" ${account?.gender === "female" ? "selected" : ""}>أنثى</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">الدور</label>
          <select id="acc-role" class="form-control">
            <option value="staff" ${account?.role !== "admin" ? "selected" : ""}>موظف — فقط ما يُمنح فعلاً بفعل</option>
            <option value="admin" ${account?.role === "admin" ? "selected" : ""}>إدارة الدار — وحدات العمل عدا المحاسبة وإشعارات SAAD والمنح والمفاتيح</option>
          </select>
        </div>
      </div>
      <p class="form-hint" style="margin:10px 0 8px;">قالب جاهز بضغطة، ثم عدّل أي فعل منفرداً:</p>
      <div class="template-row">
        ${PERMISSION_TEMPLATES.map((t) => `
          <button type="button" class="btn btn-ghost btn-sm" data-template="${t.id}">${escapeHtml(t.label)}</button>
        `).join("")}
        <button type="button" class="btn btn-ghost btn-sm" data-template="__none">تصفير الكل</button>
      </div>
      <div id="acc-perms">${permissionGroupsHtml(current)}</div>
      <p class="form-hint" style="margin:14px 0 8px;">أدوات تثبّتها أنت في رئيسية هذا الموظف (تظهر له ضمن صلاحيته فقط):</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        ${(ctx.pinnableToolsAll || []).map((t) => `
          <label class="btn btn-ghost btn-sm" style="cursor:pointer;">
            <input type="checkbox" data-pin-tool="${escapeHtml(t.id)}" ${(account?.pinnedToolsByDev || []).includes(t.id) ? "checked" : ""} />
            <span>${escapeHtml(t.label)}</span>
          </label>`).join("")}
      </div>
      ${account ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
          <button type="button" class="btn ${account.active !== false ? "btn-danger" : "btn-primary"} btn-sm" id="btn-acc-toggle-active">
            <i data-lucide="${account.active !== false ? "octagon-x" : "play"}"></i>
            <span>${account.active !== false ? "إيقاف فوري" : "إعادة تفعيل"}</span>
          </button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-acc-revoke">
            <i data-lucide="trash-2"></i><span>سحب كامل وحذف</span>
          </button>
        </div>` : ""}
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" id="btn-acc-cancel">تراجع</button>
      <button type="button" class="btn btn-primary" id="btn-acc-save">
        <i data-lucide="save"></i><span>${account ? "حفظ الصلاحيات" : "منح الصلاحيات"}</span>
      </button>
    `
  });

  const body = document.getElementById("modal-body");
  body.querySelectorAll("[data-template]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-template");
      const perms = id === "__none" ? {} : templatePermissions(id);
      body.querySelectorAll("[data-perm-key]").forEach((cb) => {
        cb.checked = perms[cb.getAttribute("data-perm-key")] === true;
      });
      showToast(id === "__none" ? "صُفّرت كل الأفعال." : "طُبّق القالب؛ عدّل أي فعل قبل الحفظ.", "info");
    });
  });

  document.getElementById("btn-acc-cancel")?.addEventListener("click", closeModal);
  document.getElementById("btn-acc-save")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const email = normalizeEmail(document.getElementById("acc-email").value);
    if (!email) return showToast("اكتب بريداً صالحاً.", "warning");
    const permissions = {};
    const role = document.getElementById("acc-role").value;
    const defaults = role === "admin" ? adminDefaultPermissions() : {};
    body.querySelectorAll("[data-perm-key]").forEach((cb) => {
      const key = cb.getAttribute("data-perm-key");
      if (cb.checked) permissions[key] = true;
      else if (defaults[key]) permissions[key] = false; // سحب صريح من افتراضي الإدارة
    });
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      const diff = await grantAccess(email, {
        name: document.getElementById("acc-name").value,
        jobTitle: document.getElementById("acc-job").value,
        role,
        gender: document.getElementById("acc-gender").value,
        permissions // خاماً: grantAccess تنقّي وتحفظ false سحباً صريحاً من افتراضي الإدارة
      });
      const devPins = [...body.querySelectorAll("[data-pin-tool]:checked")].map((cb) => cb.getAttribute("data-pin-tool"));
      await savePinnedTools(email, devPins, { byDev: true }).catch(() => {});
      closeModal();
      showToast(`حُفظت صلاحيات ${email} (+${diff.added.length} / -${diff.removed.length}).`, "success");
      await render(container, ctx);
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      showToast(err?.message || "تعذر حفظ الصلاحيات.", "danger");
    }
  });

  document.getElementById("btn-acc-toggle-active")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const suspend = account.active !== false;
    const ok = await confirmAction({
      title: suspend ? "إيقاف فوري" : "إعادة تفعيل",
      message: suspend
        ? `سيُقطع دخول ${account.email} عند أول تحقق تالٍ. متابعة؟`
        : `إعادة تفعيل دخول ${account.email} بصلاحياته المحفوظة؟`,
      danger: suspend
    });
    if (!ok) return;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      await setAccessActive(account.email, !suspend);
      closeModal();
      showToast(suspend ? "أُوقف فوراً." : "أُعيد تفعيله.", "success");
      await render(container, ctx);
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      showToast(err?.message || "تعذر تنفيذ الإيقاف.", "danger");
    }
  });

  document.getElementById("btn-acc-revoke")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const ok = await confirmAction({
      title: "سحب كامل",
      message: `حذف صلاحيات ${account.email} نهائياً؟ لا يمس هذا بياناته كموظف إن وجدت.`,
      danger: true
    });
    if (!ok) return;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      await revokeAccess(account.email);
      closeModal();
      showToast("سُحبت الصلاحيات نهائياً.", "success");
      await render(container, ctx);
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      showToast(err?.message || "تعذر السحب.", "danger");
    }
  });
}


async function loadFakeUsers(container) {
  const box = container.querySelector("#fake-users-box");
  if (!box) return;
  try {
    const data = await fetchFakeUsers();
    const users = data.users || [];
    if (!users.length) { box.innerHTML = `<p>لا حسابات مُعلَّمة أو غير موثّقة مسجلة بعد.</p>`; return; }
    box.innerHTML = users.map((u) => `
      <label style="display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--border,#ddd);">
        <input type="checkbox" data-fake-uid="${escapeHtml(u.uid)}" ${u.cleanupEligible ? "" : "disabled"} />
        <span style="flex:1;min-width:0;"><b class="ltr-text">${escapeHtml(u.email || "")}</b><br>
        <small>${u.verified ? "موثّق" : "غير موثّق"}${u.disposable ? " • نطاق مؤقت" : ""} • ${(u.reasons || []).map(escapeHtml).join("، ") || "بلا إشارات"} • أول ظهور ${escapeHtml(String(u.firstSeen || "").slice(0, 10))}</small></span>
        <span class="badge ${u.cleanupEligible ? "badge-danger" : "badge-neutral"}" style="flex:0 0 auto;">${u.cleanupEligible ? "مؤهل للتنظيف" : "مراقبة"}</span>
      </label>`).join("") +
      `<button type="button" class="btn btn-danger btn-sm" id="btn-cleanup-fake" style="margin-top:10px;">حذف المحدد المؤهل</button>`;
    box.querySelector("#btn-cleanup-fake")?.addEventListener("click", async () => {
      const uids = [...box.querySelectorAll("[data-fake-uid]:checked")].map((i) => i.getAttribute("data-fake-uid"));
      if (!uids.length) { showToast("اختر حساباً مؤهلاً أولاً.", "warning"); return; }
      const ok = await confirmAction({ title: "تنظيف حسابات وهمية", message: `حذف ${uids.length} حساباً غير موثّق نهائياً؟`, confirmText: "حذف نهائي", danger: true }).catch(() => false);
      if (!ok) return;
      try {
        const r = await cleanupFakeUsers(uids);
        showToast(`حُذف ${r.deleted} حساباً.`, "success");
        loadFakeUsers(container);
      } catch (e) { showToast(e.message || "تعذر التنظيف.", "error"); }
    });
  } catch (e) {
    box.innerHTML = `<p>${escapeHtml(e.message || "تعذر تحميل الحسابات المُعلَّمة.")}</p>`;
  }
  refreshIcons(container);
}
