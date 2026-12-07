export function refreshIcons(root = document) {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons({ root });
  }
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * إشعار عائم أنيق (بديل كامل لنوافذ alert)
 */
export function showToast(message, type = "info", duration = 3800) {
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
  toast.innerHTML = `
    <i data-lucide="${iconMap[type] || "info"}"></i>
    <span>${escapeHtml(message)}</span>
  `;

  container.appendChild(toast);
  refreshIcons(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(8px)";
    toast.style.transition = "all 0.25s ease";
    setTimeout(() => toast.remove(), 260);
  }, duration);
}

/**
 * فتح النافذة الزجاجية الأساسية
 */
export function openModal({ title, icon = "layers", bodyHtml = "", footerHtml = "", size = "md" }) {
  const backdrop = document.getElementById("modal-backdrop");
  const dialog = document.getElementById("modal-dialog");
  const titleEl = document.getElementById("modal-title");
  const iconEl = document.getElementById("modal-icon");
  const bodyEl = document.getElementById("modal-body");
  const footerEl = document.getElementById("modal-footer");

  dialog.classList.remove("modal-sm", "modal-lg");
  if (size === "sm") dialog.classList.add("modal-sm");
  if (size === "lg") dialog.classList.add("modal-lg");

  titleEl.textContent = title;
  iconEl.setAttribute("data-lucide", icon);
  bodyEl.innerHTML = bodyHtml;
  footerEl.innerHTML = footerHtml;
  footerEl.classList.toggle("hidden", !footerHtml);

  backdrop.classList.remove("hidden");
  refreshIcons(dialog);
}

export function closeModal() {
  const backdrop = document.getElementById("modal-backdrop");
  document.getElementById("modal-body").innerHTML = "";
  document.getElementById("modal-footer").innerHTML = "";
  backdrop.classList.add("hidden");
}

/**
 * فتح النافذة الزجاجية المتداخلة (فوق النافذة الأساسية دون فقدان محتواها)
 */
export function openSubModal({ title, icon = "plus-circle", bodyHtml = "", footerHtml = "" }) {
  const backdrop = document.getElementById("submodal-backdrop");
  const dialog = document.getElementById("submodal-dialog");
  document.getElementById("submodal-title").textContent = title;
  document.getElementById("submodal-icon").setAttribute("data-lucide", icon);
  document.getElementById("submodal-body").innerHTML = bodyHtml;

  const footerEl = document.getElementById("submodal-footer");
  footerEl.innerHTML = footerHtml;
  footerEl.classList.toggle("hidden", !footerHtml);

  backdrop.classList.remove("hidden");
  refreshIcons(dialog);
}

export function closeSubModal() {
  const backdrop = document.getElementById("submodal-backdrop");
  document.getElementById("submodal-body").innerHTML = "";
  document.getElementById("submodal-footer").innerHTML = "";
  backdrop.classList.add("hidden");
}

/**
 * نافذة تأكيد زجاجية إلزامية للإجراءات المصيرية
 */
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
    const titleEl = document.getElementById("confirm-title");
    const msgEl = document.getElementById("confirm-message");
    const btnAccept = document.getElementById("btn-confirm-accept");
    const btnCancel = document.getElementById("btn-confirm-cancel");

    titleEl.textContent = title;
    msgEl.textContent = message;
    btnAccept.querySelector("span").textContent = confirmText;
    btnCancel.querySelector("span").textContent = cancelText;

    iconWrap.classList.toggle("danger", danger);
    iconEl.setAttribute("data-lucide", danger ? "alert-triangle" : "help-circle");
    btnAccept.className = danger ? "btn btn-danger" : "btn btn-primary";

    backdrop.classList.remove("hidden");
    refreshIcons(backdrop);

    const onKeyDown = (e) => {
      if (e.key === "Escape") cleanup(false);
    };

    const cleanup = (result) => {
      backdrop.classList.add("hidden");
      btnAccept.onclick = null;
      btnCancel.onclick = null;
      backdrop.onclick = null;
      document.removeEventListener("keydown", onKeyDown);
      resolve(result);
    };

    btnAccept.onclick = () => cleanup(true);
    btnCancel.onclick = () => cleanup(false);
    backdrop.onclick = (e) => { if (e.target === backdrop) cleanup(false); };
    document.addEventListener("keydown", onKeyDown);
  });
}

/**
 * محرك البحث والاقتراح الفوري الذكي (يبدأ من أول حرفين)
 */
export function attachSmartSearch({
  inputEl,
  dropdownEl,
  getItems,
  onSelect,
  emptyText = "لا توجد نتائج مطابقة"
}) {
  if (!inputEl || !dropdownEl) return;

  const renderSuggestions = () => {
    const q = inputEl.value.trim().toLowerCase();
    if (q.length < 2) {
      dropdownEl.classList.add("hidden");
      dropdownEl.innerHTML = "";
      return;
    }

    const items = getItems() || [];
    const matches = items.filter((item) => {
      const hay = `${item.title || ""} ${item.subtitle || ""} ${item.keywords || ""}`.toLowerCase();
      return hay.includes(q);
    }).slice(0, 8);

    if (matches.length === 0) {
      dropdownEl.innerHTML = `<div class="smart-item"><small>${escapeHtml(emptyText)}</small></div>`;
      dropdownEl.classList.remove("hidden");
      return;
    }

    dropdownEl.innerHTML = matches.map((item, idx) => `
      <div class="smart-item" data-smart-idx="${idx}">
        ${
          item.image
            ? `<img class="smart-item-thumb" src="${escapeHtml(item.image)}" alt="" />`
            : `<div class="smart-item-thumb">${escapeHtml((item.title || "ص").charAt(0))}</div>`
        }
        <div class="smart-item-info">
          <strong>${escapeHtml(item.title)}</strong>
          <small>${escapeHtml(item.subtitle || "")}</small>
        </div>
      </div>
    `).join("");

    dropdownEl.classList.remove("hidden");

    dropdownEl.querySelectorAll(".smart-item[data-smart-idx]").forEach((row) => {
      row.addEventListener("click", () => {
        const idx = Number(row.getAttribute("data-smart-idx"));
        const chosen = matches[idx];
        dropdownEl.classList.add("hidden");
        if (chosen && typeof onSelect === "function") {
          onSelect(chosen);
        }
      });
    });
  };

  inputEl.addEventListener("input", renderSuggestions);
  inputEl.addEventListener("focus", renderSuggestions);

  document.addEventListener("click", (e) => {
    if (!inputEl.contains(e.target) && !dropdownEl.contains(e.target)) {
      dropdownEl.classList.add("hidden");
    }
  });
}

/**
 * محلل ذكي لأرقام الواتساب الدولية
 */
export function normalizeWhatsAppNumber(raw) {
  let digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  if (digits.startsWith("05") && digits.length === 10) {
    digits = "966" + digits.slice(1);
  } else if (digits.startsWith("01") && digits.length === 11) {
    digits = "20" + digits.slice(1);
  } else if (digits.startsWith("07") && digits.length === 10) {
    digits = "967" + digits.slice(1);
  }
  return digits;
}

export function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(num) / Math.log(1024)), units.length - 1);
  return `${(num / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export function formatDateArabic(ts) {
  if (!ts) return "—";
  const date = typeof ts?.toDate === "function" ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

export function formatCurrency(amount, currency = "ر.س") {
  const val = Number(amount || 0);
  return `${val.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
}

/**
 * تصدير وطباعة فاتورة احترافية بصيغة PDF
 */
export function printInvoiceDocument(invoiceHtml) {
  const area = document.getElementById("print-invoice-area");
  if (!area) return;
  area.innerHTML = invoiceHtml;
  setTimeout(() => {
    window.print();
  }, 120);
}

// تهيئة مستمعي إغلاق النوافذ والقائمة الجانبية
document.addEventListener("DOMContentLoaded", () => {
  const btnModalClose = document.getElementById("btn-modal-close");
  const modalBackdrop = document.getElementById("modal-backdrop");
  if (btnModalClose) btnModalClose.onclick = closeModal;
  if (modalBackdrop) {
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  }

  const btnSubClose = document.getElementById("btn-submodal-close");
  const subBackdrop = document.getElementById("submodal-backdrop");
  if (btnSubClose) btnSubClose.onclick = closeSubModal;
  if (subBackdrop) {
    subBackdrop.addEventListener("click", (e) => {
      if (e.target === subBackdrop) closeSubModal();
    });
  }
});
