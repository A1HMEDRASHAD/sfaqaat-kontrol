/* إدارة العملة في الكنترول — منطق نقي لبناء طلب الجسر وتلخيص المعاينة.
 * مصدر الحقيقة خادمي في الجسر (private/settings/currency.json)؛ هنا لا
 * حساب أسعار ولا حفظ محلي: المعاينة والتطبيق والتراجع كلها عند الجسر. */

export const ROUNDING_LABELS = {
  smart: "ذكي (خطوة تتناسب مع حجم السعر)",
  exact2: "دقيق بخانتين عشريتين",
  whole: "أقرب عدد صحيح",
  nearest5: "أقرب 5",
  nearest10: "أقرب 10"
};

export const SCOPE_LABELS = {
  books: "الكتب (السعر وقبل الخصم)",
  packages: "باقات الاشتراك (السعر وقبل الخصم)",
  bundles: "الباكجات (سعر الباكج والمجموع الأصلي)",
  accessories: "الإكسسوارات",
  coupons: "الكوبونات (الثابت والحد الأدنى والسقف؛ النسبة لا تُحوّل)"
};

/** بناء جسم طلب المعاينة/التطبيق من قيم النموذج؛ أخطاء عربية واضحة. */
export function buildCurrencyRequest(v = {}) {
  const errors = [];
  const baseCurrency = String(v.baseCurrency || "").trim().toUpperCase();
  const paypalCurrency = String(v.paypalCurrency || "USD").trim().toUpperCase();
  const rate = v.paypalRate === "" || v.paypalRate === null || v.paypalRate === undefined
    ? null : Number(v.paypalRate);
  const applyPrices = v.applyPrices === true;
  const oldPerNew = Number(v.oldPerNew);
  if (!baseCurrency) errors.push("اختر عملة المتجر الأساسية.");
  if (paypalCurrency !== baseCurrency) {
    if (!(rate > 0)) errors.push("سعر تحويل PayPal موجب إلزامي (وحدات عملة المتجر مقابل وحدة تحصيل واحدة).");
    if (!String(v.rateSource || "").trim()) errors.push("مصدر سعر تحويل PayPal إلزامي.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.rateDate || ""))) errors.push("تاريخ سعر تحويل PayPal إلزامي.");
  }
  if (applyPrices) {
    if (!(oldPerNew > 0)) errors.push("سعر تحويل الأسعار موجب إلزامي (وحدات العملة الحالية مقابل وحدة من الجديدة).");
    if (!String(v.conversionSource || "").trim()) errors.push("مصدر سعر تحويل الأسعار إلزامي.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.conversionDate || ""))) errors.push("تاريخ سعر تحويل الأسعار إلزامي.");
    if (!Object.values(v.scopes || {}).some(Boolean)) errors.push("اختر نطاق تطبيق واحداً على الأقل.");
  }
  const shippingFlat = Number(v.shippingFlat ?? 0);
  if (!Number.isFinite(shippingFlat) || shippingFlat < 0) errors.push("رسم الشحن صفر أو موجب بعملة المتجر.");
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    request: {
      config: {
        baseCurrency,
        baseSymbol: String(v.baseSymbol || "").trim().slice(0, 12),
        shippingFlat,
        methods: {
          cod: { currency: "STORE" },
          bank_transfer: { currency: "STORE" },
          paypal: {
            currency: paypalCurrency,
            rate: paypalCurrency === baseCurrency ? 1 : rate,
            rateSource: String(v.rateSource || "").trim().slice(0, 300),
            rateDate: String(v.rateDate || "").slice(0, 10)
          }
        }
      },
      applyPrices,
      scopes: {
        books: v.scopes?.books === true,
        packages: v.scopes?.packages === true,
        bundles: v.scopes?.bundles === true,
        accessories: v.scopes?.accessories === true,
        coupons: v.scopes?.coupons === true
      },
      rounding: ROUNDING_LABELS[v.rounding] ? v.rounding : "smart",
      conversion: {
        oldPerNew: applyPrices ? oldPerNew : null,
        source: String(v.conversionSource || "").trim().slice(0, 300),
        date: String(v.conversionDate || "").slice(0, 10)
      }
    }
  };
}

/** صفوف ملخص المعاينة للعرض: عدد متأثر وإجماليات قبل/بعد لكل نطاق. */
export function previewSummaryRows(preview) {
  const rows = [];
  for (const [scope, s] of Object.entries(preview?.summary || {})) {
    rows.push({
      scope,
      label: SCOPE_LABELS[scope] || s.label || scope,
      scanned: Number(s.scanned || 0),
      affected: Number(s.affected || 0),
      totalBefore: Number(s.totalBefore || 0),
      totalAfter: Number(s.totalAfter || 0),
      sample: Array.isArray(s.sample) ? s.sample : []
    });
  }
  return rows;
}

/** نص تأكيد صريح قبل التطبيق: ماذا سيتغير وماذا لن يُمس. */
export function applyConfirmText(preview) {
  const bulk = preview?.applyPrices
    ? `سيُحوَّل ${preview.affected} عنصراً من ${preview.fromCurrency} إلى ${preview.toCurrency} ` +
      `(إجمالي الأسعار الرئيسة ${preview.totalBefore} ← ${preview.totalAfter}) بعد نسخة احتياطية قابلة للتراجع بضغطة.`
    : `ستتغير عملة المتجر إلى ${preview?.toCurrency} دون تحويل أرقام الأسعار الحالية.`;
  return `${bulk} الطلبات والفواتير القديمة لن تُمس أبداً؛ تبقى بعملتها المحفوظة. متابعة؟`;
}

export const CURRENCY_SYMBOLS = {
  EGP: "ج.م", SAR: "ر.س", YER: "ر.ي", AED: "د.إ", KWD: "د.ك",
  QAR: "ر.ق", OMR: "ر.ع", BHD: "د.ب", USD: "$", EUR: "€", GBP: "£"
};

/** رمز عملة طلب محفوظ؛ الطلب القديم يُعرض بعملته لا بعملة المتجر الحالية. */
export function orderCurrencySymbol(order, fallbackSymbol = "ج.م") {
  const code = String(order?.currency || order?.currencyCode || "").trim().toUpperCase();
  if (code && CURRENCY_SYMBOLS[code]) return order.currencySymbol || CURRENCY_SYMBOLS[code];
  return fallbackSymbol;
}
