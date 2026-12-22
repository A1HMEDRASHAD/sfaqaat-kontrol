import {
  fetchCurrencyConfig, previewCurrency, applyCurrency, rollbackCurrency
} from "../core/bridge-client.js";
import { buildCurrencyRequest, previewSummaryRows, applyConfirmText, ROUNDING_LABELS, SCOPE_LABELS } from "../core/currency.js";
import { can, logAudit } from "../core/permissions.js";
import { AppStore } from "../core/store.js";
import { escapeHtml, safeNumber, showToast, confirmAction, refreshIcons } from "../core/ui.js";

/**
 * إدارة عملة المتجر الكاملة (أحمد 2026-12-16) بأصناف الكنترول الموجودة فقط.
 * مصدر الحقيقة خادمي في الجسر؛ هذه الواجهة تعاين أولاً (بلا كتابة) ثم
 * تطبّق بتأكيد صريح وهاش معاينة، مع نسخة احتياطية وتراجع بضغطة وسجل تدقيق.
 * الصلاحية يفرضها الجسر: مطور/إدارة أو settings.currency، والتطبيق
 * الجماعي والتراجع settings.currency_apply.
 */

export function canSeeCurrencyManager() {
  return can("settings.currency");
}

export function currencyManagerHtml() {
  if (!canSeeCurrencyManager()) return "";
  return `
    <section class="glass-card section-card" id="currency-manager" style="margin-bottom:14px;">
      <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="coins"></i><span>إدارة عملة المتجر</span></h3>
      <div class="alert-box alert-info">
        عملة المتجر الأساسية وعملة كل وسيلة دفع وسعر التحويل (بمصدره وتاريخه) تُدار من هنا مباشرة،
        وتنعكس فوراً في المتجر والفواتير الجديدة وPayPal والخلاصات والمعاينات.
        عند الاستلام والتحويل البنكي بعملة المتجر دائماً؛ PayPal بعملة مدعومة عنده (USD افتراضياً،
        لأن EGP ليست عملة معاملة لديه). الطلبات والفواتير القديمة لا تتغير أبداً؛ تبقى بعملتها المحفوظة.
      </div>
      <div id="currency-current"><p class="form-hint">جارٍ قراءة إعداد العملة من الجسر…</p></div>
      <div id="currency-form"></div>
      <div id="currency-preview"></div>
    </section>`;
}

function formHtml(cfg, canApply) {
  const pp = cfg.methods?.paypal || {};
  const today = new Date().toISOString().slice(0, 10);
  const baseOptions = (cfg.supportedBaseCurrencies || []).map((c) =>
    `<option value="${c.code}" data-symbol="${escapeHtml(c.symbol)}" ${cfg.baseCurrency === c.code ? "selected" : ""}>${c.code} — ${escapeHtml(c.label)} (${escapeHtml(c.symbol)})</option>`).join("");
  const ppOptions = (cfg.supportedPaypalCurrencies || ["USD"]).map((c) =>
    `<option value="${c}" ${pp.currency === c ? "selected" : ""}>${c}</option>`).join("");
  return `
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label">عملة المتجر الأساسية</label>
        <select id="cur-base" class="form-control">${baseOptions}</select>
        <span class="form-hint">الحالية: <span class="ltr-text">${escapeHtml(cfg.baseCurrency)}</span> (${escapeHtml(cfg.baseSymbol)})</span>
      </div>
      <div class="form-group">
        <label class="form-label">رمز العرض</label>
        <input type="text" id="cur-symbol" class="form-control" value="${escapeHtml(cfg.baseSymbol)}" maxlength="12" />
      </div>
      <div class="form-group">
        <label class="form-label">عملة تحصيل PayPal</label>
        <select id="cur-paypal-currency" class="form-control ltr-text">${ppOptions}</select>
        <span class="form-hint">عند الاستلام والتحويل البنكي: بعملة المتجر (${escapeHtml(cfg.baseCurrency)}) دائماً.</span>
      </div>
      <div class="form-group">
        <label class="form-label">سعر تحويل PayPal (وحدات عملة المتجر مقابل وحدة تحصيل واحدة)</label>
        <input type="number" step="any" min="0" id="cur-paypal-rate" class="form-control ltr-text" value="${pp.rate == null ? "" : safeNumber(pp.rate)}" />
      </div>
      <div class="form-group">
        <label class="form-label">مصدر سعر التحويل</label>
        <input type="text" id="cur-rate-source" class="form-control" value="${escapeHtml(pp.rateSource || "")}" placeholder="مثال: سعر الإدارة اليدوي / بنك …" />
      </div>
      <div class="form-group">
        <label class="form-label">تاريخ سعر التحويل</label>
        <input type="date" id="cur-rate-date" class="form-control ltr-text" value="${escapeHtml(pp.rateDate || today)}" />
      </div>
      <div class="form-group">
        <label class="form-label">رسم الشحن الثابت (بعملة المتجر، 0 = بلا رسم)</label>
        <input type="number" step="any" min="0" id="cur-shipping" class="form-control ltr-text" value="${safeNumber(cfg.shippingFlat)}" />
      </div>
      <div class="form-group">
        <label class="form-label">التطبيق الجماعي على الأسعار</label>
        <label class="perm-check"><input type="checkbox" id="cur-apply-prices" ${canApply ? "" : "disabled"} />
          تحويل أسعار الكتب والاشتراكات والباكجات والإكسسوارات والكوبونات مع تغيير العملة</label>
        <span class="form-hint">${canApply
          ? "بدونه تتغير العملة فقط وتبقى الأرقام كما هي، والكوبونات تبقى بعملتها القديمة موسومة ومحجوبة عن طلبات العملة الجديدة."
          : "التطبيق الجماعي يحتاج صلاحية settings.currency_apply."}</span>
      </div>
    </div>
    <div id="cur-bulk-fields" class="hidden">
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">سعر تحويل الأسعار (وحدات العملة الحالية ${escapeHtml(cfg.baseCurrency)} مقابل وحدة من الجديدة)</label>
          <input type="number" step="any" min="0" id="cur-old-per-new" class="form-control ltr-text" placeholder="مثال: 13" />
        </div>
        <div class="form-group">
          <label class="form-label">مصدر سعر تحويل الأسعار</label>
          <input type="text" id="cur-conv-source" class="form-control" placeholder="مثال: سعر الإدارة اليدوي" />
        </div>
        <div class="form-group">
          <label class="form-label">تاريخ سعر تحويل الأسعار</label>
          <input type="date" id="cur-conv-date" class="form-control ltr-text" value="${today}" />
        </div>
        <div class="form-group">
          <label class="form-label">التقريب</label>
          <select id="cur-rounding" class="form-control">
            ${Object.entries(ROUNDING_LABELS).map(([k, label]) =>
              `<option value="${k}" ${k === "smart" ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}
          </select>
          <span class="form-hint">لا سعر موجب يصبح صفراً أو سالباً، وسعر قبل الخصم يبقى أكبر من السعر ومتناسباً معه.</span>
        </div>
        <div class="form-group full-span">
          <label class="form-label">النطاقات المشمولة</label>
          ${Object.entries(SCOPE_LABELS).map(([k, label]) =>
            `<label class="perm-check"><input type="checkbox" data-cur-scope="${k}" checked /> ${escapeHtml(label)}</label>`).join("")}
        </div>
      </div>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;margin-top:12px;">
      ${cfg.lastBackup?.id && !cfg.lastBackup.rolledBackAt && canApply ? `
        <button type="button" id="btn-currency-rollback" class="btn btn-ghost">
          تراجع عن آخر تطبيق (${escapeHtml(cfg.lastBackup.fromCurrency || "")} ← ${escapeHtml(cfg.lastBackup.toCurrency || "")})
        </button>` : ""}
      <button type="button" id="btn-currency-preview" class="btn btn-primary">معاينة قبل التطبيق</button>
    </div>`;
}

function previewHtml(preview) {
  const rows = previewSummaryRows(preview);
  const sampleRows = rows.flatMap((r) => r.sample.map((x) => ({ scope: r.label, ...x }))).slice(0, 20);
  const fmt = (o) => Object.entries(o || {}).map(([k, v]) => `${k}: ${v ?? "—"}`).join("، ");
  return `
    <div class="alert-box ${preview.ok ? "alert-info" : "alert-warning"}" style="margin-top:12px;">
      معاينة بلا أي كتابة: ${escapeHtml(preview.fromCurrency)} ← ${escapeHtml(preview.toCurrency)}،
      المتأثر ${preview.affected} عنصراً، إجمالي الأسعار الرئيسة ${preview.totalBefore} ← ${preview.totalAfter}
      ${preview.couponTags ? `، وكوبونات ستُوسم بعملتها القديمة: ${preview.couponTags}` : ""}.
      ${(preview.warnings || []).map((w) => `<br>${escapeHtml(w)}`).join("")}
      ${(preview.errors || []).map((e) => `<br>${escapeHtml(e)}`).join("")}
    </div>
    <div class="detail-info-grid" style="margin-top:12px;">
      ${rows.map((r) => `
        <div class="info-tile"><small>${escapeHtml(r.label)}</small>
          <strong>${r.affected} من ${r.scanned} — ${r.totalBefore} ← ${r.totalAfter}</strong></div>`).join("")}
    </div>
    ${sampleRows.length ? `
    <div class="table-wrap" style="margin-top:12px;"><table class="data-table data-table-responsive">
      <thead><tr><th>النطاق</th><th>العنصر</th><th>قبل</th><th>بعد</th></tr></thead>
      <tbody>${sampleRows.map((x) => `
        <tr><td data-label="النطاق">${escapeHtml(x.scope)}</td><td class="cell-primary" data-label="العنصر"><strong>${escapeHtml(x.title || x.id)}</strong></td>
        <td data-label="قبل">${escapeHtml(fmt(x.before))}</td><td data-label="بعد">${escapeHtml(fmt(x.after))}</td></tr>`).join("")}
      </tbody></table></div>` : ""}
    ${preview.ok ? `
    <div style="display:flex;justify-content:flex-end;margin-top:12px;">
      <button type="button" id="btn-currency-apply" class="btn btn-primary">تطبيق بعد التأكيد</button>
    </div>` : ""}`;
}

export function bindCurrencyManager(container, rerender) {
  const root = container.querySelector("#currency-manager");
  if (!root) return;
  const currentBox = root.querySelector("#currency-current");
  const formBox = root.querySelector("#currency-form");
  const previewBox = root.querySelector("#currency-preview");
  let lastRequest = null;
  let lastPreview = null;

  fetchCurrencyConfig().then((data) => {
    const cfg = data.currency;
    AppStore.currencyConfig = cfg;
    AppStore.publicSettings.currency = cfg.baseSymbol;
    AppStore.publicSettings.currencyCode = cfg.baseCurrency;
    const pp = cfg.methods?.paypal || {};
    currentBox.innerHTML = `
      <div class="detail-info-grid">
        <div class="info-tile"><small>عملة المتجر</small><strong>${escapeHtml(cfg.baseCurrency)} — ${escapeHtml(cfg.baseLabel)} (${escapeHtml(cfg.baseSymbol)})</strong></div>
        <div class="info-tile"><small>عند الاستلام / تحويل بنكي</small><strong>${escapeHtml(cfg.methods?.cod?.currency || cfg.baseCurrency)}</strong></div>
        <div class="info-tile"><small>PayPal</small><strong>${escapeHtml(pp.currency || "USD")}${pp.rate ? ` — 1 ${escapeHtml(pp.currency)} = ${pp.rate} ${escapeHtml(cfg.baseCurrency)}` : " — بلا سعر تحويل"}</strong></div>
        <div class="info-tile"><small>مصدر السعر وتاريخه</small><strong>${escapeHtml(pp.rateSource || "—")}${pp.rateDate ? ` (${escapeHtml(pp.rateDate)})` : ""}</strong></div>
        <div class="info-tile"><small>الشحن الثابت</small><strong>${cfg.shippingFlat} ${escapeHtml(cfg.baseSymbol)}</strong></div>
        <div class="info-tile"><small>آخر تحديث</small><strong>${escapeHtml(cfg.updatedBy || "قيمة ابتدائية من البيئة")}${cfg.updatedAt ? ` — ${escapeHtml(String(cfg.updatedAt).slice(0, 10))}` : ""}</strong></div>
      </div>`;
    formBox.innerHTML = formHtml(cfg, data.canApply === true);
    refreshIcons(root);

    const bulkToggle = formBox.querySelector("#cur-apply-prices");
    bulkToggle?.addEventListener("change", () => {
      formBox.querySelector("#cur-bulk-fields")?.classList.toggle("hidden", !bulkToggle.checked);
      previewBox.innerHTML = "";
      lastPreview = null;
    });
    formBox.querySelector("#cur-base")?.addEventListener("change", (e) => {
      const symbol = e.target.selectedOptions?.[0]?.getAttribute("data-symbol");
      if (symbol) formBox.querySelector("#cur-symbol").value = symbol;
      previewBox.innerHTML = "";
      lastPreview = null;
    });

    formBox.querySelector("#btn-currency-preview")?.addEventListener("click", async (ev) => {
      const scopes = {};
      formBox.querySelectorAll("[data-cur-scope]").forEach((el) => { scopes[el.getAttribute("data-cur-scope")] = el.checked; });
      const built = buildCurrencyRequest({
        baseCurrency: formBox.querySelector("#cur-base").value,
        baseSymbol: formBox.querySelector("#cur-symbol").value,
        paypalCurrency: formBox.querySelector("#cur-paypal-currency").value,
        paypalRate: formBox.querySelector("#cur-paypal-rate").value,
        rateSource: formBox.querySelector("#cur-rate-source").value,
        rateDate: formBox.querySelector("#cur-rate-date").value,
        shippingFlat: formBox.querySelector("#cur-shipping").value,
        applyPrices: bulkToggle?.checked === true,
        oldPerNew: formBox.querySelector("#cur-old-per-new")?.value,
        conversionSource: formBox.querySelector("#cur-conv-source")?.value,
        conversionDate: formBox.querySelector("#cur-conv-date")?.value,
        rounding: formBox.querySelector("#cur-rounding")?.value,
        scopes
      });
      if (!built.ok) return showToast(built.errors.join("؛ "), "warning");
      ev.currentTarget.disabled = true;
      try {
        lastRequest = built.request;
        lastPreview = await previewCurrency(lastRequest);
        previewBox.innerHTML = previewHtml(lastPreview);
        refreshIcons(previewBox);
        previewBox.querySelector("#btn-currency-apply")?.addEventListener("click", async (applyEv) => {
          const ok = await confirmAction({
            title: "تطبيق إعداد العملة",
            message: applyConfirmText(lastPreview),
            danger: lastPreview.applyPrices === true
          });
          if (!ok) return;
          applyEv.currentTarget.disabled = true;
          try {
            const result = await applyCurrency({
              ...lastRequest, confirm: true, previewHash: lastPreview.previewHash
            });
            await logAudit("currency_apply", "settings", "currency",
              `عملة المتجر ${result.preview?.fromCurrency || ""} ← ${result.config?.baseCurrency || ""}، ` +
              `متأثر ${result.affected || 0}، نسخة احتياطية ${result.backupId || ""}`).catch(() => {});
            showToast(`طُبّق إعداد العملة (${result.config?.baseCurrency || ""}). النسخة الاحتياطية: ${result.backupId || "—"}`, "success");
            rerender?.();
          } catch (err) {
            applyEv.currentTarget.disabled = false;
            showToast(err?.message || "تعذر تطبيق إعداد العملة.", "danger");
          }
        });
      } catch (err) {
        const errors = err?.data?.errors;
        showToast(errors?.length ? errors.join("؛ ") : (err?.message || "تعذرت المعاينة."), "danger");
      } finally {
        ev.currentTarget.disabled = false;
      }
    });

    formBox.querySelector("#btn-currency-rollback")?.addEventListener("click", async (ev) => {
      const ok = await confirmAction({
        title: "التراجع عن آخر تطبيق عملة",
        message: "ستعود الأسعار والعملة إلى ما قبل آخر تطبيق من النسخة الاحتياطية. الطلبات والفواتير لا تُمس. متابعة؟",
        danger: true
      });
      if (!ok) return;
      ev.currentTarget.disabled = true;
      try {
        const result = await rollbackCurrency(cfg.lastBackup.id);
        await logAudit("currency_rollback", "settings", "currency",
          `تراجع عن نسخة ${cfg.lastBackup.id}؛ العملة الآن ${result.config?.baseCurrency || ""}`).catch(() => {});
        showToast(`تُراجع بنجاح؛ عملة المتجر الآن ${result.config?.baseCurrency || ""}.`, "success");
        rerender?.();
      } catch (err) {
        ev.currentTarget.disabled = false;
        showToast(err?.message || "تعذر التراجع.", "danger");
      }
    });
  }).catch((err) => {
    currentBox.innerHTML = `<div class="alert-box alert-warning">تعذرت قراءة إعداد العملة من الجسر: ${escapeHtml(err?.message || "خطأ غير معروف")} — يلزم صلاحية settings.currency أو دور إدارة/مطور.</div>`;
  });
}
