import { PAYMENT_PROVIDERS, PAYPAL_CURRENCIES, paymentMethodsState, paymentToggleError, onlinePaymentMissing, summarizeBridgePaymentsConfig } from "../core/catalog.js";
import { fetchBridgePaymentsConfig } from "../core/bridge-client.js";
import { setFeatureFlag } from "../core/features.js";
import { logAudit } from "../core/permissions.js";
import { AppStore, savePaymentSettings } from "../core/store.js";
import { escapeHtml, showToast, confirmAction } from "../core/ui.js";
import { currencyManagerHtml, bindCurrencyManager } from "./currency-manager.js";

/**
 * قسم «الدفع» في إعدادات المطور (استوديو المطور): الدفع عند الاستلام
 * والدفع الإلكتروني PayPal جنباً لجنب، لكلٍّ مفتاحه بضغطة زر.
 * الإطفاء فوري ومدقّق (setFeatureFlag) — زر إيقاف أحمد. التهيئة هنا
 * عامة فقط (settings/payments)؛ سرّ PayPal لا يدخل الكنترول أبداً،
 * مكانه بيئة الجسر، والتحصيل والتحقق خادميان هناك.
 */

function statusBadge(on, ready) {
  if (on && ready) return `<span class="badge badge-success">مفعّلة وتظهر للعميل</span>`;
  if (on) return `<span class="badge badge-warning">مفعّلة لكن غير مهيأة — لا تظهر للعميل</span>`;
  return `<span class="badge badge-neutral">مطفأة</span>`;
}

function lastToggle(key) {
  const saved = AppStore.features?.[key] || {};
  return saved.updatedBy
    ? `<span class="feature-desc">آخر تبديل: ${escapeHtml(saved.updatedBy)}</span>` : "";
}

export function paymentsTabHtml() {
  const s = AppStore.paymentSettings;
  const [cod, online] = paymentMethodsState(AppStore.features, s);
  const missing = onlinePaymentMissing(s);
  const applies = [
    s.appliesTo.subscriptions ? "الاشتراكات" : "",
    s.appliesTo.paperBooks ? "الكتب الورقية" : ""
  ].filter(Boolean).join(" و") || "لا شيء بعد";

  return `
    <div class="alert-box alert-info">
      وسيلتا الدفع جنباً لجنب: إطفاء أيٍّ منهما يوقفها فوراً بضغطة زر دون حذف أي طلب،
      وكل تبديل مدقّق باسمك ووقته. الدفع الإلكتروني مطفأ افتراضياً ولا يظهر للعميل
      إلا بمفتاحه مفعّلاً وتهيئته مكتملة هنا وفي الجسر معاً.
    </div>

    <div class="two-col-grid" style="margin-bottom:14px;">
      <section class="glass-card section-card payment-card ${cod.on ? "is-on" : ""}">
        <div class="switch-row feature-row">
          <span>
            <strong><i data-lucide="banknote"></i> الدفع عند الاستلام</strong>
            ${statusBadge(cod.on, cod.ready)}
            <span class="feature-desc">الوسيلة القائمة: طلب الورقي وتأكيده، والدفع نقداً عند التسليم.
            إطفاؤها يزيلها من خيارات الدفع فوراً، ولا تُطفأ إن لم توجد وسيلة فعّالة أخرى.</span>
            ${lastToggle("payments.cod")}
          </span>
          <label class="switch-control" aria-label="الدفع عند الاستلام">
            <input type="checkbox" data-payment-key="payments.cod" ${cod.on ? "checked" : ""} />
            <span class="switch-slider"></span>
          </label>
        </div>
      </section>

      <section class="glass-card section-card payment-card ${online.effective ? "is-on" : ""}">
        <div class="switch-row feature-row">
          <span>
            <strong><i data-lucide="credit-card"></i> الدفع الإلكتروني — PayPal</strong>
            ${statusBadge(online.on, online.ready)}
            <span class="badge ${s.environment === "live" ? "badge-danger" : "badge-info"}">${s.environment === "live" ? "بيئة حية" : "بيئة تجربة Sandbox"}</span>
            <span class="feature-desc">وسيط عالمي بلا رسوم اشتراك (رسوم على العملية فقط) ل${escapeHtml(applies)}،
            بعملة تحصيل <span class="ltr-text">${escapeHtml(s.currency)}</span>. زر الإطفاء يوقفه فوراً متى شئت.</span>
            ${online.ready ? "" : `<span class="feature-desc">ينقصه: ${missing.map(escapeHtml).join("؛ ")}.</span>`}
            ${lastToggle("payments.online")}
          </span>
          <label class="switch-control" aria-label="الدفع الإلكتروني PayPal">
            <input type="checkbox" data-payment-key="payments.online" ${online.on ? "checked" : ""} />
            <span class="switch-slider"></span>
          </label>
        </div>
      </section>
    </div>

    <section class="glass-card section-card" style="margin-bottom:14px;">
      <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="settings-2"></i><span>تهيئة PayPal العامة (بلا أسرار)</span></h3>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">الوسيط</label>
          <select id="pay-provider" class="form-control">
            ${Object.entries(PAYMENT_PROVIDERS).map(([id, label]) =>
              `<option value="${id}" ${s.provider === id ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">البيئة</label>
          <select id="pay-env" class="form-control">
            <option value="sandbox" ${s.environment === "sandbox" ? "selected" : ""}>تجربة Sandbox (أولاً دائماً)</option>
            <option value="live" ${s.environment === "live" ? "selected" : ""}>حية Live (تحصيل فعلي)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">عملة التحصيل</label>
          <select id="pay-currency" class="form-control ltr-text">
            ${PAYPAL_CURRENCIES.map((c) =>
              `<option value="${c}" ${s.currency === c ? "selected" : ""}>${c}</option>`).join("")}
          </select>
          <span class="form-hint">عملة التحصيل وسعر التحويل يُداران من «إدارة عملة المتجر» أسفل هذه الصفحة (مصدر الحقيقة خادمي في الجسر)؛ هذا الاختيار تهيئة عامة مرافقة فقط.</span>
        </div>
        <div class="form-group">
          <label class="form-label">نطاق التطبيق</label>
          <label class="perm-check"><input type="checkbox" id="pay-applies-subs" ${s.appliesTo.subscriptions ? "checked" : ""} /> الاشتراكات</label>
          <label class="perm-check"><input type="checkbox" id="pay-applies-paper" ${s.appliesTo.paperBooks ? "checked" : ""} /> الكتب الورقية</label>
        </div>
        <div class="form-group full-span">
          <label class="form-label">PayPal Client ID (العام — يظهر في صفحة الدفع)</label>
          <input type="text" id="pay-client-id" class="form-control ltr-text" autocomplete="off"
            value="${escapeHtml(s.paypal.clientId)}" placeholder="يُملأ من لوحة مطور PayPal عند التهيئة" />
        </div>
        <div class="form-group">
          <label class="form-label">Merchant ID (اختياري)</label>
          <input type="text" id="pay-merchant-id" class="form-control ltr-text" autocomplete="off"
            value="${escapeHtml(s.paypal.merchantId)}" placeholder="اختياري" />
        </div>
        <div class="form-group">
          <label class="form-label">Webhook ID (معرّف عام)</label>
          <input type="text" id="pay-webhook-id" class="form-control ltr-text" autocomplete="off"
            value="${escapeHtml(s.paypal.webhookId)}" placeholder="من إعداد Webhook في PayPal" />
        </div>
      </div>
      <div class="alert-box alert-warning" style="margin-top:12px;">
        المفتاح السرّي (Secret) لا يُكتب هنا ولا في أي وثيقة: مكانه بيئة الجسر وحده
        (<span class="ltr-text">PAYPAL_CLIENT_SECRET</span> مع <span class="ltr-text">PAYPAL_CLIENT_ID</span>
        و<span class="ltr-text">PAYPAL_WEBHOOK_ID</span>)، وإنشاء عملية الدفع والتحقق منها وتفعيل الاشتراك
        تتم خادمياً هناك — لا يُفعَّل اشتراك ولا يُعدّ طلب مدفوعاً من المتصفح أبداً.
      </div>
      <div style="display:flex;justify-content:flex-end;">
        <button type="button" id="btn-save-payments" class="btn btn-primary">حفظ تهيئة الدفع</button>
      </div>
    </section>

    <section class="glass-card section-card" style="margin-bottom:14px;">
      <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="server-cog"></i><span>إعدادات الجسر للمطور (سعر التحويل والشحن)</span></h3>
      <div id="bridge-payments-config">
        <p class="form-hint">جارٍ قراءة حالة الجسر…</p>
      </div>
    </section>

    ${currencyManagerHtml()}

    <section class="glass-card section-card">
      <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="list-checks"></i><span>خطوات التفعيل عند قرار أحمد</span></h3>
      <ol class="payment-steps">
        <li>حساب PayPal أعمال باسم الدار/أحمد، والتأكد أن بلد الحساب يقبل الاستلام والسحب فعلاً (يختلف ببلد الحساب).</li>
        <li>إنشاء تطبيق في لوحة مطور PayPal: تجربة Sandbox أولاً، واختبار اشتراك وطلب ورقي كاملين.</li>
        <li>لصق Client ID العام هنا، ووضع السرّ وWebhook في بيئة الجسر فقط.</li>
        <li>حسم عملة التحصيل وسعر تحويل أسعار المتجر إليها، ومن يتحمل رسم العملية.</li>
        <li>التبديل إلى Live هنا وفي الجسر معاً، ثم إظهار مفتاح الدفع الإلكتروني من الأعلى — وإطفاؤه بضغطة متى شئت.</li>
      </ol>
      <p class="form-hint">تنفيذ ظهور الوسيلتين في صفحة دفع المتجر وتنفيذ التحصيل في الجسر عند فريقيهما؛ هذا القسم هو مفتاح التحكم والتهيئة العامة اللذان يقرآن منهما.</p>
    </section>
  `;
}

export function bindPaymentsTab(container, ctx, rerender) {
  bindCurrencyManager(container, rerender);
  // حالة الجسر الحقيقية للمطور: سعر التحويل والشحن قيمتان صريحتان
  // وطريقة تغييرهما، بلا أي سر. فشل القراءة يُعرض بصدق ولا يخفي شيئاً.
  const bridgeBox = container.querySelector("#bridge-payments-config");
  if (bridgeBox) {
    fetchBridgePaymentsConfig().then((data) => {
      const rows = summarizeBridgePaymentsConfig(data);
      bridgeBox.innerHTML = `
        <div class="detail-info-grid">
          ${rows.map((r) => `
            <div class="info-tile"><small>${escapeHtml(r.label)}</small><strong>${escapeHtml(r.value)}</strong></div>
          `).join("")}
        </div>
        <div class="alert-box alert-info" style="margin-top:12px;">${escapeHtml(data.howToChange || "")}</div>
      `;
    }).catch((err) => {
      bridgeBox.innerHTML = `<div class="alert-box alert-warning">تعذرت قراءة إعدادات الجسر: ${escapeHtml(err?.message || "خطأ غير معروف")} — هذه البطاقة للمطور فقط، وسعر التحويل والشحن يبقيان في بيئة الجسر.</div>`;
    });
  }

  container.querySelectorAll("[data-payment-key]").forEach((input) => {
    input.addEventListener("change", async () => {
      const key = input.getAttribute("data-payment-key");
      const on = input.checked;
      const label = key === "payments.online" ? "الدفع الإلكتروني (PayPal)" : "الدفع عند الاستلام";

      if (!on) {
        const err = paymentToggleError(AppStore.features, AppStore.paymentSettings, key, false);
        if (err) { input.checked = true; return showToast(err, "warning"); }
        // الإطفاء فوري بلا تأكيد: هذا زر إيقاف أحمد
      } else if (key === "payments.online") {
        const missing = onlinePaymentMissing(AppStore.paymentSettings);
        const ok = await confirmAction({
          title: "إظهار الدفع الإلكتروني",
          message: `إظهار «${label}» بجانب الدفع عند الاستلام؟ ` +
            `لا يظهر للعميل فعلياً إلا بتهيئة مكتملة؛ ينقصه الآن: ${missing.join("؛ ")}.`
        });
        if (!ok) { input.checked = false; return; }
      }

      input.disabled = true;
      try {
        await setFeatureFlag(key, on);
        showToast(`${on ? "فُعّل" : "أُوقف فوراً"} «${label}».`, "success");
        rerender();
      } catch (err) {
        input.checked = !on;
        input.disabled = false;
        showToast(err?.message || "تعذر تبديل مفتاح الدفع.", "danger");
      }
    });
  });

  container.querySelector("#btn-save-payments")?.addEventListener("click", async (ev) => {
    const subscriptions = container.querySelector("#pay-applies-subs").checked;
    const paperBooks = container.querySelector("#pay-applies-paper").checked;
    if (!subscriptions && !paperBooks) {
      return showToast("اختر نطاق تطبيق واحداً على الأقل: الاشتراكات و/أو الكتب الورقية.", "warning");
    }
    const environment = container.querySelector("#pay-env").value;
    const clientId = container.querySelector("#pay-client-id").value.trim();
    if (environment === "live" && !clientId) {
      return showToast("البيئة الحية تحتاج Client ID الحي أولاً؛ ابقَ على Sandbox حتى تكتمل التهيئة.", "warning");
    }
    if (environment === "live" && AppStore.paymentSettings.environment !== "live") {
      const ok = await confirmAction({
        title: "التبديل إلى البيئة الحية",
        message: "التحصيل يصبح فعلياً بأموال حقيقية متى فُعّل المفتاح واكتمل الجسر. متابعة؟",
        danger: true
      });
      if (!ok) return;
    }
    ev.currentTarget.disabled = true;
    try {
      const saved = await savePaymentSettings({
        provider: container.querySelector("#pay-provider").value,
        environment,
        currency: container.querySelector("#pay-currency").value,
        appliesTo: { subscriptions, paperBooks },
        paypal: {
          clientId,
          merchantId: container.querySelector("#pay-merchant-id").value.trim(),
          webhookId: container.querySelector("#pay-webhook-id").value.trim()
        }
      });
      await logAudit("update_payment_settings", "settings", "payments",
        `تهيئة الدفع: ${saved.provider}، بيئة ${saved.environment}، عملة ${saved.currency}، ` +
        `نطاق ${saved.appliesTo.subscriptions ? "اشتراكات " : ""}${saved.appliesTo.paperBooks ? "ورقي" : ""}، ` +
        `Client ID ${saved.paypal.clientId ? "مُدخل" : "فارغ"}`);
      showToast("حُفظت تهيئة الدفع العامة.", "success");
      rerender();
    } catch (err) {
      ev.currentTarget.disabled = false;
      showToast(err?.message || "تعذر حفظ تهيئة الدفع.", "danger");
    }
  });
}
