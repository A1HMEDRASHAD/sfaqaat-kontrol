export function refreshIcons(root = document) {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons({ root });
    return;
  }
  // Lucide يُحمَّل بـ defer: إن لم يجهز بعد، أعد المحاولة حتى يصل (لا أيقونات مكسورة صامتاً)
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      clearInterval(timer);
      window.lucide.createIcons({ root });
    } else if (tries >= 50) {
      clearInterval(timer);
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

/** لون سداسي آمن للأنماط المضمّنة؛ غيره يعود للون الهوية. */
export function safeColor(value, fallback = "#C62828") {
  const raw = String(value ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback;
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
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-dock-idx"));
      const chosen = items[idx];
      if (!chosen) return;

      if (mode === "main") {
        wrap.querySelectorAll(".dock-item").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        moveDockIndicatorTo(btn);
      }

      if (typeof chosen.onClick === "function") {
        chosen.onClick();
      }
    });
  });

  // تحريك التظليل المنسحب إلى الزر النشط بسلاسة
  requestAnimationFrame(() => {
    const activeBtn = wrap.querySelector(".dock-item.active") || (mode === "contextual" ? wrap.querySelector(".dock-item.ctx-primary") : null);
    if (activeBtn && mode === "main") {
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

  const dockRect = dock.getBoundingClientRect();
  const btnRect = btnEl.getBoundingClientRect();
  const offsetLeft = btnRect.left - dockRect.left;

  indicator.style.width = `${btnRect.width}px`;
  indicator.style.transform = `translateX(${offsetLeft}px)`;
  indicator.classList.add("visible");
}

window.addEventListener("resize", () => {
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

export function showToast(message, type = "info", duration = 3600) {
  const container = document.getElementById("toast-container");
  if (!container) return;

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

export function openModal({ title, icon = "layers", bodyHtml = "", footerHtml = "", size = "md" }) {
  const backdrop = document.getElementById("modal-backdrop");
  const dialog = document.getElementById("modal-dialog");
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
}

export function closeModal() {
  document.getElementById("modal-backdrop").classList.add("hidden");
  document.getElementById("modal-body").innerHTML = "";
  document.getElementById("modal-footer").innerHTML = "";
}

export function openSubModal({ title, icon = "plus-circle", bodyHtml = "", footerHtml = "" }) {
  const backdrop = document.getElementById("submodal-backdrop");
  const dialog = document.getElementById("submodal-dialog");
  document.getElementById("submodal-title").textContent = title;
  document.getElementById("submodal-icon").setAttribute("data-lucide", icon);
  document.getElementById("submodal-body").innerHTML = bodyHtml;

  const footer = document.getElementById("submodal-footer");
  footer.innerHTML = footerHtml;
  footer.classList.toggle("hidden", !footerHtml);

  backdrop.classList.remove("hidden");
  refreshIcons(dialog);
}

export function closeSubModal() {
  document.getElementById("submodal-backdrop").classList.add("hidden");
  document.getElementById("submodal-body").innerHTML = "";
  document.getElementById("submodal-footer").innerHTML = "";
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

    document.getElementById("confirm-title").textContent = title;
    document.getElementById("confirm-message").textContent = message;
    btnAccept.textContent = confirmText;
    btnCancel.textContent = cancelText;
    btnAccept.className = danger ? "btn btn-danger" : "btn btn-primary";
    iconWrap.classList.toggle("danger", danger);
    iconEl.setAttribute("data-lucide", danger ? "alert-triangle" : "help-circle");

    backdrop.classList.remove("hidden");
    refreshIcons(backdrop);

    const cleanup = (val) => {
      backdrop.classList.add("hidden");
      btnAccept.onclick = null;
      btnCancel.onclick = null;
      resolve(val);
    };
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
  document.addEventListener("click", (e) => {
    if (!inputEl.contains(e.target) && !dropdownEl.contains(e.target)) {
      dropdownEl.classList.add("hidden");
    }
  });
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

export function formatCurrency(amount, currency = "ر.س") {
  return `${safeNumber(amount, 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
}

export function printInvoiceDocument(html) {
  const area = document.getElementById("print-invoice-area");
  if (!area) return;
  area.innerHTML = html;
  setTimeout(() => window.print(), 120);
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btn-modal-close")?.addEventListener("click", closeModal);
  document.getElementById("modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.getElementById("btn-submodal-close")?.addEventListener("click", closeSubModal);
  document.getElementById("submodal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeSubModal();
  });
});
