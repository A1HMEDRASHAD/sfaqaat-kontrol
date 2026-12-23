const pendingIconRoots = new Set();
let pendingIconTimer = null;

export function refreshIcons(root = document) {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons({ root });
    return;
  }
  // مؤقت واحد مشترك لمنع عاصفة المؤقتات ووميض إعادة الرسم عند تأخر Lucide
  pendingIconRoots.add(root || document);
  if (pendingIconTimer) return;
  let tries = 0;
  pendingIconTimer = setInterval(() => {
    tries += 1;
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      clearInterval(pendingIconTimer);
      pendingIconTimer = null;
      const roots = Array.from(pendingIconRoots);
      pendingIconRoots.clear();
      for (const r of roots) {
        if (r === document || r?.isConnected) window.lucide.createIcons({ root: r });
      }
    } else if (tries >= 50) {
      clearInterval(pendingIconTimer);
      pendingIconTimer = null;
      pendingIconRoots.clear();
    }
  }, 100);
}

/**
 * رابط آمن للعرض والحفظ: https فقط. أي بروتوكول آخر
 * (javascript: / data: / http:) أو قيمة غير صالحة تعود فارغة.
 */
export function safeUrl(value, fallback = "") {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  if (raw === "./assets/author-default-avatar.svg" || raw === "./assets/author-default-banner.svg") return raw;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:") return url.href;
    if (raw.startsWith("data:image/svg+xml;charset=utf-8,") && !/%3Cscript/i.test(raw)) return raw;
    return fallback;
  } catch (_) {
    return fallback;
  }
}

/**
 * رقم آمن للعرض والحفظ: القيم النصية/الفاسدة من قاعدة البيانات
 * لا تُطبع خاماً أبداً (منع XSS عبر الحقول الرقمية).
 */
export function safeNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === "") return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/** لون سداسي آمن للأنماط المضمّنة؛ غيره يعود للون الهوية Garnet الأخف. */
export function safeColor(value, fallback = "#C4324B") {
  const raw = String(value ?? "").trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(raw)) return fallback;
  const up = raw.toUpperCase();
  if (up === "#C62828" || up === "#9B1C1C" || up === "#B71C1C" || up === "#9E1B32") return "#C4324B";
  if (up === "#A51D24" || up === "#8E1414" || up === "#8E161C" || up === "#7E1428") return "#A3243A";
  return raw;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* ============================================================================
 * 1. الشريط السفلي العائم الذكي مع التظليل المنسحب السلس (Liquid Sliding Pill)
 * ========================================================================== */

let activeDockMode = "main";
let lastDockItems = [];

export function renderMorphingDock(items, { activeId = null, mode = "main" } = {}) {
  activeDockMode = mode;
  lastDockItems = items;

  const wrap = document.getElementById("dock-items-wrap");
  const indicator = document.getElementById("dock-pill-indicator");
  if (!wrap || !indicator) return;

  wrap.innerHTML = items.map((item, idx) => `
    <button
      type="button"
      class="dock-item ${item.id === activeId ? "active" : ""} ${item.variant ? `ctx-${item.variant}` : ""}"
      data-dock-idx="${idx}"
      data-dock-id="${escapeHtml(item.id)}"
    >
      <i data-lucide="${escapeHtml(item.icon)}"></i>
      <span>${escapeHtml(item.label)}</span>
    </button>
  `).join("");

  refreshIcons(wrap);

  wrap.querySelectorAll(".dock-item").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled || btn.dataset.busy === "1") return;
      const idx = Number(btn.getAttribute("data-dock-idx"));
      const chosen = items[idx];
      if (!chosen) return;

      if (mode === "main") {
        wrap.querySelectorAll(".dock-item").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        moveDockIndicatorTo(btn);
      }

      if (typeof chosen.onClick === "function") {
        if (mode === "main") {
          chosen.onClick();
        } else {
          btn.dataset.busy = "1";
          btn.disabled = true;
          btn.setAttribute("aria-busy", "true");
          try {
            await chosen.onClick(btn);
          } finally {
            if (btn.isConnected) {
              delete btn.dataset.busy;
              btn.disabled = false;
              btn.removeAttribute("aria-busy");
            }
          }
        }
      }
    });
  });

  // تحريك التظليل المنسحب فقط إن كان ظاهراً (بلا قراءات layout مهدرة)
  requestAnimationFrame(() => {
    const activeBtn = wrap.querySelector(".dock-item.active") || (mode === "contextual" ? wrap.querySelector(".dock-item.ctx-primary") : null);
    if (activeBtn && mode === "main" && getComputedStyle(indicator).opacity !== "0") {
      moveDockIndicatorTo(activeBtn);
    } else {
      indicator.classList.remove("visible");
    }
  });
}

export function moveDockIndicatorTo(btnEl) {
  const indicator = document.getElementById("dock-pill-indicator");
  const dock = document.getElementById("bottom-dock");
  if (!indicator || !dock || !btnEl) return;
  if (getComputedStyle(indicator).opacity === "0") return;

  const dockRect = dock.getBoundingClientRect();
  const btnRect = btnEl.getBoundingClientRect();
  const offsetLeft = btnRect.left - dockRect.left;

  indicator.style.width = `${btnRect.width}px`;
  indicator.style.transform = `translateX(${offsetLeft}px)`;
  indicator.classList.add("visible");
}

globalThis.window?.addEventListener("resize", () => {
  if (activeDockMode === "main") {
    const activeBtn = document.querySelector("#dock-items-wrap .dock-item.active");
    if (activeBtn) moveDockIndicatorTo(activeBtn);
  }
});

/* ============================================================================
 * 2. الحفظ المؤقت التلقائي للنماذج (كي لا تضيع أي بيانات عند التنقل بين التطبيقات)
 * ========================================================================== */

export function bindFormDraft(draftKey, rootEl) {
  if (!draftKey || !rootEl) return;
  const storageKey = `safaqat_draft_${draftKey}`;

  // استعادة المسودة إن وُجدت
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (saved && typeof saved === "object") {
      for (const [id, val] of Object.entries(saved)) {
        const el = rootEl.querySelector(`#${CSS.escape(id)}`);
        if (!el || el.type === "file" || el.readOnly) continue;
        if (el.type === "checkbox") el.checked = Boolean(val);
        else el.value = val;
      }
    }
  } catch (_) {}

  const saveNow = () => {
    const data = {};
    rootEl.querySelectorAll("input[id], textarea[id], select[id]").forEach((el) => {
      if (el.type === "file" || el.readOnly) return;
      data[el.id] = el.type === "checkbox" ? el.checked : el.value;
    });
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch (_) {}
  };

  rootEl.addEventListener("input", saveNow);
  rootEl.addEventListener("change", saveNow);
}

export function clearFormDraft(draftKey) {
  if (!draftKey) return;
  try {
    localStorage.removeItem(`safaqat_draft_${draftKey}`);
  } catch (_) {}
}

/* ============================================================================
 * 3. الإشعارات والنوافذ الزجاجية المخصصة (بديل كامل لنوافذ المتصفح)
 * ========================================================================== */

/**
 * قفل ذكي موحد لكل زر إجرائي في الكنترول:
 * يمنع الضغط المزدوج، يعرض حالة تحميل واضحة مع aria-busy، ويعيد الزر لحالته بأمان.
 */
export async function runButtonAction(btn, actionFn, options = {}) {
  if (!btn || btn.dataset.busy === "1") return undefined;
  const { loadingText = "", doneText = "", doneDuration = 900 } = options;
  btn.dataset.busy = "1";
  const originalHtml = btn.innerHTML;
  const originalDisabled = btn.disabled;
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  btn.classList.add("is-loading");
  if (loadingText) btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`;
  try {
    const result = await actionFn();
    if (result === false || !btn.isConnected) {
      if (btn.isConnected) {
        btn.classList.remove("is-loading");
        btn.removeAttribute("aria-busy");
        btn.innerHTML = originalHtml;
        btn.disabled = originalDisabled;
        delete btn.dataset.busy;
        refreshIcons(btn);
      }
      return result;
    }
    btn.classList.remove("is-loading");
    btn.removeAttribute("aria-busy");
    if (doneText) {
      btn.classList.add("is-done");
      btn.innerHTML = `<i data-lucide="check"></i><span>${escapeHtml(doneText)}</span>`;
      refreshIcons(btn);
      setTimeout(() => {
        if (!btn.isConnected) return;
        btn.classList.remove("is-done");
        btn.innerHTML = originalHtml;
        btn.disabled = originalDisabled;
        delete btn.dataset.busy;
        refreshIcons(btn);
      }, doneDuration);
    } else {
      btn.innerHTML = originalHtml;
      btn.disabled = originalDisabled;
      delete btn.dataset.busy;
      refreshIcons(btn);
    }
    return result;
  } catch (err) {
    if (btn.isConnected) {
      btn.classList.remove("is-loading", "is-done");
      btn.removeAttribute("aria-busy");
      btn.innerHTML = originalHtml;
      btn.disabled = originalDisabled;
      delete btn.dataset.busy;
      refreshIcons(btn);
    }
    throw err;
  }
}

export function showToast(message, type = "info", duration = 3600) {
  if (typeof document === "undefined") return;
  const container = document.getElementById("toast-container");
  if (!container) return;
  if (type === "error") type = "danger";

  const iconMap = {
    success: "check-circle-2",
    danger: "alert-octagon",
    warning: "alert-triangle",
    info: "info"
  };

  const toast = document.createElement("div");
  toast.className = `toast-item ${type}`;
  toast.innerHTML = `<i data-lucide="${iconMap[type] || "info"}"></i><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  refreshIcons(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.24s ease";
    setTimeout(() => toast.remove(), 250);
  }, duration);
}

/* فشل تحميل بيانات لا يمر صامتاً: قائمة فارغة بسبب خطأ لا تُقرأ «لا يوجد شيء».
   تنبيه واحد مجمّع كل 10 ثوانٍ حتى لا تغرق الواجهة عند فشل عدة مجموعات معاً،
   ويعيد لقطة فارغة بنفس هيئة Firestore ليكمل العرض بما وصل. */
let lastLoadWarnAt = 0;
export function warnLoadFailure(err) {
  /* رفض صلاحية ليس خطأً يراه الموظف (أمر أحمد): ما لا صلاحية له
   * لا يظهر ولا يُحمَّل ولا يُنبَّه عنه. */
  if (/permission|insufficient/i.test(String(err?.code || err?.message || ""))) {
    return { docs: [], __loadError: err?.message || String(err || "") };
  }
  const now = Date.now();
  if (now - lastLoadWarnAt > 10000) {
    lastLoadWarnAt = now;
    showToast("تعذر تحميل بعض بيانات هذا القسم؛ المعروض قد يكون ناقصاً، حدّث الصفحة أو أعد المحاولة.", "warning", 5200);
  }
  return { docs: [], __loadError: err?.message || String(err || "") };
}

let modalPrevFocus = null;
let submodalPrevFocus = null;
let confirmPrevFocus = null;

function focusablesIn(root) {
  if (!root) return [];
  return [...root.querySelectorAll(
    'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
  )].filter((el) => el.offsetParent !== null || el === document.activeElement);
}

function trapTabKey(e, container) {
  if (e.key !== "Tab" || !container) return;
  const list = focusablesIn(container);
  if (!list.length) return;
  const first = list[0];
  const last = list[list.length - 1];
  if (e.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
    e.preventDefault();
    first.focus();
  }
}

function restoreFocus(el) {
  if (el && typeof el.focus === "function" && el.isConnected) {
    try { el.focus(); } catch (_) {}
  }
}

export function openModal({ title, icon = "layers", bodyHtml = "", footerHtml = "", size = "md" }) {
  const backdrop = document.getElementById("modal-backdrop");
  const dialog = document.getElementById("modal-dialog");
  modalPrevFocus = document.activeElement;
  dialog.classList.remove("modal-sm", "modal-lg");
  if (size === "sm") dialog.classList.add("modal-sm");
  if (size === "lg") dialog.classList.add("modal-lg");

  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-icon").setAttribute("data-lucide", icon);
  document.getElementById("modal-body").innerHTML = bodyHtml;

  const footer = document.getElementById("modal-footer");
  footer.innerHTML = footerHtml;
  footer.classList.toggle("hidden", !footerHtml);

  backdrop.classList.remove("hidden");
  refreshIcons(dialog);
  requestAnimationFrame(() => {
    const first = focusablesIn(dialog)[0];
    if (first) first.focus();
  });
}

export function closeModal() {
  const backdrop = document.getElementById("modal-backdrop");
  if (!backdrop || backdrop.classList.contains("hidden")) return;
  backdrop.classList.add("hidden");
  document.getElementById("modal-body").innerHTML = "";
  document.getElementById("modal-footer").innerHTML = "";
  const prev = modalPrevFocus;
  modalPrevFocus = null;
  restoreFocus(prev);
}

export function openSubModal({ title, icon = "plus-circle", bodyHtml = "", footerHtml = "" }) {
  const backdrop = document.getElementById("submodal-backdrop");
  const dialog = document.getElementById("submodal-dialog");
  submodalPrevFocus = document.activeElement;
  document.getElementById("submodal-title").textContent = title;
  document.getElementById("submodal-icon").setAttribute("data-lucide", icon);
  document.getElementById("submodal-body").innerHTML = bodyHtml;

  const footer = document.getElementById("submodal-footer");
  footer.innerHTML = footerHtml;
  footer.classList.toggle("hidden", !footerHtml);

  backdrop.classList.remove("hidden");
  refreshIcons(dialog);
  requestAnimationFrame(() => {
    const first = focusablesIn(dialog)[0];
    if (first) first.focus();
  });
}

export function closeSubModal() {
  const backdrop = document.getElementById("submodal-backdrop");
  if (!backdrop || backdrop.classList.contains("hidden")) return;
  backdrop.classList.add("hidden");
  document.getElementById("submodal-body").innerHTML = "";
  document.getElementById("submodal-footer").innerHTML = "";
  const prev = submodalPrevFocus;
  submodalPrevFocus = null;
  restoreFocus(prev);
}

export function confirmAction({
  title = "تأكيد الإجراء",
  message = "هل أنت متأكد من تنفيذ هذا الإجراء؟",
  confirmText = "نعم، تأكيد",
  cancelText = "تراجع",
  danger = false
} = {}) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById("confirm-backdrop");
    const iconWrap = document.getElementById("confirm-icon-wrap");
    const iconEl = document.getElementById("confirm-icon");
    const btnAccept = document.getElementById("btn-confirm-accept");
    const btnCancel = document.getElementById("btn-confirm-cancel");
    confirmPrevFocus = document.activeElement;

    document.getElementById("confirm-title").textContent = title;
    document.getElementById("confirm-message").textContent = message;
    btnAccept.textContent = confirmText;
    btnCancel.textContent = cancelText;
    btnAccept.className = danger ? "btn btn-danger" : "btn btn-primary";
    iconWrap.classList.toggle("danger", danger);
    iconEl.setAttribute("data-lucide", danger ? "alert-triangle" : "help-circle");

    backdrop.classList.remove("hidden");
    refreshIcons(backdrop);
    requestAnimationFrame(() => (danger ? btnCancel : btnAccept)?.focus());

    const cleanup = (val) => {
      backdrop.classList.add("hidden");
      btnAccept.onclick = null;
      btnCancel.onclick = null;
      backdrop.onclick = null;
      document.removeEventListener("keydown", onKey, true);
      const prev = confirmPrevFocus;
      confirmPrevFocus = null;
      restoreFocus(prev);
      resolve(val);
    };
    const onKey = (e) => {
      if (backdrop.classList.contains("hidden")) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cleanup(false); }
      else if (e.key === "Tab") trapTabKey(e, backdrop.querySelector(".confirm-dialog"));
    };
    document.addEventListener("keydown", onKey, true);
    backdrop.onclick = (e) => { if (e.target === backdrop) cleanup(false); };
    btnAccept.onclick = () => cleanup(true);
    btnCancel.onclick = () => cleanup(false);
  });
}

/* ============================================================================
 * 4. البحث الذكي الفوري والأدوات المساعدة
 * ========================================================================== */

export function attachSmartSearch({
  inputEl,
  dropdownEl,
  getItems,
  onSelect,
  minChars = 2,
  emptyText = "لا توجد نتائج مطابقة"
}) {
  if (!inputEl || !dropdownEl) return;

  const render = () => {
    const q = inputEl.value.trim().toLowerCase();
    if (q.length < minChars) {
      dropdownEl.classList.add("hidden");
      dropdownEl.innerHTML = "";
      return;
    }

    const matches = (getItems() || [])
      .filter((it) => `${it.title || ""} ${it.subtitle || ""} ${it.keywords || ""}`.toLowerCase().includes(q))
      .slice(0, 8);

    if (matches.length === 0) {
      dropdownEl.innerHTML = `<div class="smart-item"><small>${escapeHtml(emptyText)}</small></div>`;
      dropdownEl.classList.remove("hidden");
      return;
    }

    dropdownEl.innerHTML = matches.map((m, idx) => `
      <div class="smart-item" data-idx="${idx}">
        ${safeUrl(m.image) ? `<img class="smart-item-thumb" src="${escapeHtml(safeUrl(m.image))}" alt="" />`
          : `<div class="smart-item-thumb">${escapeHtml((m.title || "ص").charAt(0))}</div>`
        }
        <div class="smart-item-info">
          <strong>${escapeHtml(m.title)}</strong>
          <small>${escapeHtml(m.subtitle || "")}</small>
        </div>
      </div>
    `).join("");

    dropdownEl.classList.remove("hidden");
    dropdownEl.querySelectorAll("[data-idx]").forEach((row) => {
      row.addEventListener("click", () => {
        const chosen = matches[Number(row.getAttribute("data-idx"))];
        dropdownEl.classList.add("hidden");
        if (chosen && onSelect) onSelect(chosen);
      });
    });
  };

  inputEl.addEventListener("input", render);
  inputEl.addEventListener("focus", render);
  const onOutsideSearchClick = (e) => {
    if (!inputEl.isConnected || !dropdownEl.isConnected) {
      document.removeEventListener("click", onOutsideSearchClick);
      return;
    }
    if (!inputEl.contains(e.target) && !dropdownEl.contains(e.target)) {
      dropdownEl.classList.add("hidden");
    }
  };
  document.addEventListener("click", onOutsideSearchClick);
}

/**
 * توليد رقم فاتورة طويل وفريد بدون علامة #
 * مثال: SFQ-20261207-48291735
 */
export function generateLongInvoiceCode(prefix = "SFQ") {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(10000000 + Math.random() * 90000000);
  return `${prefix}-${y}${m}${d}-${rand}`;
}

export function normalizeWhatsAppNumber(raw) {
  let digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("05") && digits.length === 10) digits = "966" + digits.slice(1);
  else if (digits.startsWith("01") && digits.length === 11) digits = "20" + digits.slice(1);
  else if (digits.startsWith("07") && digits.length === 10) digits = "967" + digits.slice(1);
  return digits;
}

export function formatBytes(bytes) {
  const num = Math.max(0, safeNumber(bytes, 0));
  if (num === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(num) / Math.log(1024)), units.length - 1);
  return `${(num / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export function formatDateArabic(ts) {
  if (!ts) return "—";
  const date = typeof ts?.toDate === "function" ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" });
}

export function formatCurrency(amount, currency = "ج.م") {
  return `${safeNumber(amount, 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
}


/* الختم الإلكتروني المعتمد من أحمد (2026-12-23) + حماية ضد التزوير:
 * يُطبع أسفل كل فاتورة تُصدَّر من أي مكان، وبدونه لا تُعتمد. رمز التحقق
 * بنفس بروتوكول الجسر (رقم|إجمالي|بريد|تاريخ إصدار)، وعلامة مائية شفافة. */
export const INVOICE_STAMP_URL = "https://api.safaqatkitabiya.com/email/safaqat-stamp.jpg";
export function invoiceVerifyCode(number, total, email, issuedAt) {
  let vh = 2166136261;
  for (const ch of `${number}|${total}|${email}|${issuedAt}`) {
    vh ^= ch.codePointAt(0); vh = Math.imul(vh, 16777619) >>> 0;
  }
  const v = vh.toString(16).toUpperCase().padStart(8, "0");
  return `${v.slice(0, 4)}-${v.slice(4)}`;
}
export function invoiceStampBlock(number, total, email, issuedAt) {
  return `<div style="min-width:210px;text-align:center;padding:4px 6px;">
    <img src="${INVOICE_STAMP_URL}" alt="ختم دار صفقات كتابية — معتمد إلكترونيًا" style="width:210px;max-width:100%;height:auto;display:block;margin:0 auto;opacity:0.94;transform:rotate(-4deg);" />
    <div style="font-size:10.5px;color:#C8102E;font-weight:700;margin-top:2px;">رمز التحقق: <span dir="ltr">${invoiceVerifyCode(number, total, email, issuedAt)}</span></div>
  </div>`;
}
export function invoiceWatermark() {
  return `<img src="${INVOICE_STAMP_URL}" alt="" aria-hidden="true" style="position:absolute;top:50%;left:50%;width:78%;max-width:560px;height:auto;transform:translate(-50%,-50%) rotate(-15deg);opacity:0.07;pointer-events:none;z-index:0;" />`;
}
export function invoiceIssuedIso(ts) {
  const d = typeof ts?.toDate === "function" ? ts.toDate() : new Date(ts);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

/* فاتورة PDF: داخل التطبيق window.print لا تعمل في WebView، فنجلب PDF الحقيقي
   من الجسر (بشعار وختم) ونحفظه/نشاركه أصليًا؛ وفي الويب ننزّله، والطباعة احتياط. */
export async function printInvoiceDocument(html, opts = {}) {
  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  if (opts.id) {
    try {
      const { getFreshIdToken } = await import("./firebase-client.js");
      const token = await getFreshIdToken();
      const r = await fetch(`https://api.safaqatkitabiya.com/invoices/${encodeURIComponent(opts.id)}.pdf?kind=${encodeURIComponent(opts.kind || "order")}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!r.ok || !(r.headers.get("content-type") || "").includes("application/pdf")) throw new Error("pdf");
      const blob = await r.blob();
      const filename = `${opts.filename || opts.id}.pdf`;
      if (isNative) {
        const fs = window.Capacitor?.Plugins?.Filesystem;
        const share = window.Capacitor?.Plugins?.Share;
        if (fs?.writeFile && share?.share) {
          const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
          const written = await fs.writeFile({ path: filename, data, directory: "CACHE" });
          await share.share({ title: filename, files: [written.uri] });
          showToast("فاتورة PDF جاهزة للعرض أو الحفظ أو المشاركة.", "success");
          return;
        }
        throw new Error("native-share");
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast("بدأ تنزيل فاتورة PDF.", "success");
      return;
    } catch {
      if (isNative) { showToast("تعذر جلب فاتورة PDF من الجسر، حاول مجددًا.", "warning"); return; }
    }
  }
  const area = document.getElementById("print-invoice-area");
  if (!area) return;
  area.innerHTML = html;
  const imgs = Array.from(area.querySelectorAll("img"));
  Promise.race([
    Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => { img.onload = res; img.onerror = res; }))),
    new Promise((res) => setTimeout(res, 1800))
  ]).then(() => setTimeout(() => window.print(), 120));
}

globalThis.document?.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btn-modal-close")?.addEventListener("click", closeModal);
  document.getElementById("modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.getElementById("btn-submodal-close")?.addEventListener("click", closeSubModal);
  document.getElementById("submodal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeSubModal();
  });
  document.addEventListener("keydown", (e) => {
    const confirmBd = document.getElementById("confirm-backdrop");
    if (confirmBd && !confirmBd.classList.contains("hidden")) return;
    const subBd = document.getElementById("submodal-backdrop");
    if (subBd && !subBd.classList.contains("hidden")) {
      if (e.key === "Escape") { e.preventDefault(); closeSubModal(); }
      else if (e.key === "Tab") trapTabKey(e, document.getElementById("submodal-dialog"));
      return;
    }
    const modBd = document.getElementById("modal-backdrop");
    if (modBd && !modBd.classList.contains("hidden")) {
      if (e.key === "Escape") { e.preventDefault(); closeModal(); }
      else if (e.key === "Tab") trapTabKey(e, document.getElementById("modal-dialog"));
    }
  });
});
