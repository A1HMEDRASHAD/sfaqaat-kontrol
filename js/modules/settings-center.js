/* تبويبة الإعدادات والعبارات: المظهر والأمان والعبارات والاقتباسات
   + صورة معاينة الرابط للمطور وحده. */
import { db, auth, doc, setDoc, serverTimestamp } from "../core/firebase-client.js";
import { uploadToBridge, deleteFromBridge, saveLinkPreviewViaBridge } from "../core/bridge-client.js";
import { isDeveloper, isAdminOrDev, logAudit } from "../core/permissions.js";
import { currencyManagerHtml, bindCurrencyManager } from "./currency-manager.js";
import { AppStore, applyDynamicThemeAndChrome, savePublicSettings } from "../core/store.js";
import { escapeHtml, safeUrl, refreshIcons, showToast } from "../core/ui.js";
import { quotesSettingsHtml, bindQuotesSettings } from "../quotes-settings.js";

export async function render(container, ctx = {}) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.("");
  const og = safeUrl(AppStore.branding?.ogImageUrl || "");
  const curTheme = document.documentElement.getAttribute("data-sfq-theme") === "dark" ? "dark" : "light";
  container.innerHTML = `
    <div class="two-col-grid">
      <section class="glass-card section-card" id="kontrol-theme-settings">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="palette"></i><span>المظهر والألوان</span></h3>
        <p style="line-height:1.8">اختر المظهر المريح لعينيك: الوضع الفاتح الورقي الافتراضي أو الوضع الداكن الدافئ بهوية Garnet. يُحفظ اختيارك على هذا الجهاز بلا وميض عند الفتح.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px" role="radiogroup" aria-label="اختيار مظهر لوحة التحكم">
          <button type="button" class="btn ${curTheme === "light" ? "btn-primary" : "btn-ghost"}" data-set-kontrol-theme="light" role="radio" aria-checked="${curTheme === "light"}">
            <i data-lucide="sun"></i><span>فاتح ورقي (افتراضي)</span>
          </button>
          <button type="button" class="btn ${curTheme === "dark" ? "btn-primary" : "btn-ghost"}" data-set-kontrol-theme="dark" role="radio" aria-checked="${curTheme === "dark"}">
            <i data-lucide="moon"></i><span>داكن دافئ</span>
          </button>
        </div>
      </section>

      <section class="glass-card section-card" id="kontrol-security-settings"><h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="shield-check"></i><span>الإعدادات والأمان</span></h3><p style="line-height:1.8">تطبيق المصادقة ومفتاح المرور والبريد وكلمة المرور وأكواد الاستعادة لحسابك.</p><button type="button" class="btn btn-primary" data-open-security style="margin-top:12px"><i data-lucide="key-round"></i><span>فتح الإعدادات والأمان</span></button></section>

      ${isDeveloper() ? `
      <section class="glass-card section-card" id="link-preview-settings">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="image"></i><span>صورة معاينة الرابط (للمطور)</span></h3>
        <p style="line-height:1.8">الصورة التي تظهر عند مشاركة رابط المتجر. تُرفع عبر الجسر ثم تُحفظ عند الجسر، وعند تعذره تُحفظ في إعدادات الهوية.</p>
        <div class="upload-preview-row">
          <img id="link-preview-img" class="upload-thumb ${og ? "" : "hidden"}" style="height:96px;width:172px;object-fit:cover;border-radius:16px" src="${escapeHtml(og)}" alt="معاينة صورة مشاركة الرابط" />
          <input type="file" id="link-preview-file" accept="image/*" class="form-control" style="flex:1" />
        </div>
        <small id="link-preview-status" class="form-hint">${og ? "الصورة الحالية معروضة أعلاه." : "لا صورة معاينة محفوظة بعد."}</small>
      </section>` : ""}
    </div>
    ${isAdminOrDev() ? signatureServiceHtml() : ""}
    ${currencyManagerHtml()}
    ${isDeveloper() ? quotesSettingsHtml() : ""}
  `;
  refreshIcons(container);

  container.querySelectorAll("[data-set-kontrol-theme]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("data-set-kontrol-theme") === "dark" ? "dark" : "light";
      document.documentElement.setAttribute("data-sfq-theme", next);
      try { localStorage.setItem("safaqat_kontrol_theme_v1", next); } catch (_) {}
      applyDynamicThemeAndChrome();
      window.dispatchEvent(new CustomEvent("kontrol-theme-change", { detail: { theme: next } }));
      container.querySelectorAll("[data-set-kontrol-theme]").forEach((b) => {
        const on = b.getAttribute("data-set-kontrol-theme") === next;
        b.classList.toggle("btn-primary", on);
        b.classList.toggle("btn-ghost", !on);
        b.setAttribute("aria-checked", String(on));
      });
      showToast(next === "dark" ? "تم تفعيل الوضع الداكن الدافئ." : "تم تفعيل الوضع الفاتح الورقي.", "info");
    });
  });


  if (isAdminOrDev()) bindSignatureService(container);
  bindCurrencyManager(container, () => render(container, ctx));
  if (isDeveloper()) bindQuotesSettings(container);

  if (isDeveloper()) {
    let pendingOgKey = "";
    container.querySelector("#link-preview-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const st = container.querySelector("#link-preview-status");
      const img = container.querySelector("#link-preview-img");
      const prevLiveOgKey = AppStore.branding.ogImageKey || "";
      // معاينة فورية قبل اكتمال الرفع
      try { img.src = URL.createObjectURL(file); img.classList.remove("hidden"); } catch (_) {}
      st.textContent = "جاري رفع صورة معاينة الرابط...";
      try {
        // لا نحذف الصورة الحية قبل نجاح الحفظ: نحذف فقط أي رفع مؤقت غير محفوظ
        const res = await uploadToBridge(file, "public/brand", { oldKey: pendingOgKey && pendingOgKey !== prevLiveOgKey ? pendingOgKey : "" });
        const ogImageUrl = safeUrl(res.url);
        const ogImageKey = res.key || "";
        if (!ogImageUrl) throw new Error("لم يرجع الجسر رابط الصورة.");
        pendingOgKey = ogImageKey;
        let savedVia = "bridge";
        try {
          await saveLinkPreviewViaBridge({ ogImageUrl, ogImageKey });
        } catch (_) {
          // بديل Firestore عند غياب/تعذر نقطة الجسر
          await setDoc(doc(db, "settings", "branding"),
            { ogImageUrl, ogImageKey, updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.email || "" },
            { merge: true });
          savedVia = "firestore";
        }
        AppStore.branding.ogImageUrl = ogImageUrl;
        AppStore.branding.ogImageKey = ogImageKey;
        pendingOgKey = "";
        if (prevLiveOgKey && prevLiveOgKey !== ogImageKey) {
          await deleteFromBridge(prevLiveOgKey).catch(() => {});
        }
        img.src = ogImageUrl;
        img.classList.remove("hidden");
        st.textContent = savedVia === "bridge"
          ? "تم رفع وحفظ صورة معاينة الرابط عند الجسر."
          : "تم رفع الصورة وحفظها في إعدادات الهوية (بديل Firestore).";
        await logAudit("update_link_preview", "settings", "preview", "تحديث صورة معاينة الرابط").catch(() => {});
        showToast("تم حفظ صورة معاينة الرابط.", "success");
      } catch (err) {
        st.textContent = err.message || "تعذر رفع صورة معاينة الرابط.";
        showToast(st.textContent, "danger");
      }
    });
  }
}


/* بند «خدمة توقيع الدار» في الفاتورة: تفعيل/إيقاف والاسم والقيمة.
   يُحفظ في settings/public ويقرأه الجسر عند إنشاء طلب ورقي جديد فيحفظه
   لقطةً داخل الطلب ويضيف قيمته للإجمالي؛ الطلبات القديمة لا تتغير. */
function signatureServiceHtml() {
  const svc = AppStore.publicSettings.invoiceSignatureService || {};
  const cur = AppStore.publicSettings.currency || "ج.م";
  return `
    <section class="glass-card section-card" id="invoice-signature-service" style="margin-bottom:14px;">
      <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="stamp"></i><span>خدمة توقيع الدار في الفاتورة</span></h3>
      <p style="line-height:1.8">بند يظهر في ملخص فاتورة الطلبات الورقية الجديدة وتُضاف قيمته إلى الإجمالي. غيّر اسمه أو قيمته متى شئت، أو أوقفه فيختفي من الفواتير الجديدة. الفواتير والطلبات القديمة تبقى كما صدرت.</p>
      <div class="form-grid" style="margin-top:12px">
        <div class="form-group">
          <label class="form-label" for="sig-svc-enabled">الحالة</label>
          <select id="sig-svc-enabled" class="form-control">
            <option value="off" ${svc.enabled ? "" : "selected"}>موقوف — لا يظهر في الفاتورة</option>
            <option value="on" ${svc.enabled ? "selected" : ""}>مفعّل — يظهر في الفاتورة</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="sig-svc-name">اسم البند في الفاتورة</label>
          <input type="text" id="sig-svc-name" class="form-control" maxlength="60" value="${escapeHtml(svc.name || "خدمة توقيع الدار")}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="sig-svc-amount">القيمة (${escapeHtml(cur)})</label>
          <input type="number" id="sig-svc-amount" class="form-control" min="0" step="0.01" value="${Number(svc.amount) || 0}" />
        </div>
      </div>
      <button type="button" class="btn btn-primary" id="sig-svc-save" style="margin-top:12px"><i data-lucide="save"></i><span>حفظ بند التوقيع</span></button>
    </section>`;
}

function bindSignatureService(container) {
  container.querySelector("#sig-svc-save")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const enabled = container.querySelector("#sig-svc-enabled")?.value === "on";
    const name = String(container.querySelector("#sig-svc-name")?.value || "").trim().slice(0, 60) || "خدمة توقيع الدار";
    const amount = Math.max(0, Math.round((Number(container.querySelector("#sig-svc-amount")?.value) || 0) * 100) / 100);
    if (enabled && !(amount > 0)) { showToast("فعّلت البند بلا قيمة: أدخل قيمة أكبر من صفر أو أوقفه.", "warning"); return; }
    btn.disabled = true;
    try {
      await savePublicSettings({ invoiceSignatureService: { enabled, name, amount } });
      await logAudit("update_invoice_signature_service", "settings", "public", `${name}: ${enabled ? amount : "موقوف"}`).catch(() => {});
      showToast(enabled ? `تم: «${name}» بقيمة ${amount} في فواتير الطلبات الجديدة.` : "تم إيقاف بند التوقيع من الفواتير الجديدة.", "success");
    } catch (err) {
      showToast(err.message || "تعذر حفظ بند التوقيع.", "danger");
    } finally { btn.disabled = false; }
  });
}
