import { FEATURE_CATALOG } from "../core/catalog.js";
import { flag, setFeatureFlag } from "../core/features.js";
import { isDeveloper } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import { refreshIcons, escapeHtml, showToast, confirmAction, formatDateArabic } from "../core/ui.js";
import { isBridgeAllowedOrigin } from "../core/bridge-client.js";

/**
 * شاشة «الميزات» — للمطور وحده.
 * كل ميزة كبيرة/مصيرية تُخفى وتُظهر من هنا بضغطة زر (عبر الجسر)
 * دون حذف بياناتها، حتى لا تنزعج المديرة من أي ميزة تعترض عليها.
 */
const SCOPE_GROUPS = [
  { scope: "kontrol", title: "وحدات الكنترول الداخلية", icon: "layout-dashboard" },
  { scope: "public", title: "المتجر والواجهات العامة", icon: "store" },
  { scope: "design", title: "التصميم والهوية", icon: "palette" }
];

export async function render(container, ctx = {}) {
  if (!isDeveloper()) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>مفاتيح الميزات للمطور وحده.</p></div>`;
    refreshIcons(container);
    return;
  }
  renderMain(container, ctx);
}

function renderMain(container, ctx) {
  ctx.setHeadingActions?.("");
  ctx.restoreMainDock?.();
  const meta = AppStore.featuresMeta || {};
  container.innerHTML = `
    <div class="alert-box alert-info" style="margin-bottom:14px;">
      كل ميزة كبيرة لها مفتاح هنا: الإخفاء يزيلها من واجهة غيرك فوراً دون حذف بياناتها،
      والإظهار يعيدها بضغطة. الميزات الجديدة مطفأة افتراضياً.
      ${meta.updatedBy ? `<br><small>آخر تبديل: ${escapeHtml(meta.updatedBy)} • ${formatDateArabic(meta.updatedAt)}</small>` : ""}
      <br><small>الحفظ عبر الجسر بعد التحقق من حساب المطور؛ لا يحتاج سر حساب خدمة ولا تعديل قواعد Firestore.</small>
    </div>
    ${isBridgeAllowedOrigin() ? "" : `<div class="alert-box alert-warning" style="margin-bottom:14px;">
      أنت على رابط معاينة: المفاتيح تُعرض هنا لكن الحفظ لا يعمل من المعاينة.
      <a href="https://kontrol.safaqatkitabiya.com" target="_blank" rel="noopener"><strong>افتح الكنترول الحي وبدّل من هناك</strong></a>
    </div>`}
    <div class="alert-box alert-danger" data-features-error style="display:none;margin-bottom:14px;"></div>
    ${SCOPE_GROUPS.map((g) => `
      <section class="glass-card section-card" style="margin-bottom:14px;">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="${g.icon}"></i><span>${g.title}</span></h3>
        <div class="form-group" style="gap:10px;">
          ${FEATURE_CATALOG.filter((f) => f.scope === g.scope).map((f) => {
            const saved = AppStore.features?.[f.key] || {};
            return `
            <div class="switch-row feature-row">
              <span>
                <strong>${escapeHtml(f.label)}</strong>
                ${f.critical ? `<span class="badge badge-warning">مصيرية</span>` : ""}
                <span class="feature-desc">${escapeHtml(f.desc)}</span>
                ${saved.updatedBy ? `<span class="feature-desc">آخر تبديل: ${escapeHtml(saved.updatedBy)}</span>` : ""}
              </span>
              <label class="switch-control" aria-label="${escapeHtml(f.label)}">
                <input type="checkbox" data-feature-key="${escapeHtml(f.key)}" ${flag(f.key) ? "checked" : ""} ${f.key === "store.guest_checkout" ? "disabled title=\"ملغي بقرار الإدارة\"" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>`;
          }).join("")}
        </div>
      </section>
    `).join("")}
  `;

  container.querySelectorAll("[data-feature-key]").forEach((input) => {
    input.addEventListener("change", async () => {
      const key = input.getAttribute("data-feature-key");
      const metaF = FEATURE_CATALOG.find((f) => f.key === key);
      const on = input.checked;
      if (metaF?.critical) {
        const ok = await confirmAction({
          title: on ? "إظهار ميزة مصيرية" : "إخفاء ميزة مصيرية",
          message: `${on ? "إظهار" : "إخفاء"} «${metaF.label}» فوراً؟ ${metaF.desc}`,
          danger: !on
        });
        if (!ok) { input.checked = !on; return; }
      }
      input.disabled = true;
      try {
        await setFeatureFlag(key, on);
        showToast(`${on ? "أُظهرت" : "أُخفيت"} «${metaF?.label || key}».`, "success");
        renderMain(container, ctx);
      } catch (err) {
        input.checked = !on;
        input.disabled = false;
        const msg = err?.message || "تعذر تبديل المفتاح ولم يتغير شيء.";
        showToast(msg, "danger");
        const box = container.querySelector("[data-features-error]");
        if (box) { box.textContent = msg; box.style.display = ""; }
      }
    });
  });

  refreshIcons(container);
}
