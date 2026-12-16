/* قواعد كوبون نقية للكنترول — مرآة ما يفرضه الجسر خادمياً عند الشراء.
 * كوبون واحد لكل طلب (لا جمع)؛ الحسم النهائي دائماً في الجسر. */

export const COUPON_SCOPES = {
  all: "خصم عام على سلة المتجر",
  specific_books: "خصم على كتاب / كتب محددة",
  categories: "خصم على فئات محددة",
  branches: "خصم على فروع محددة",
  packages: "خصم على باقات الاشتراك"
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

const idList = (raw) => [...new Set(
  (Array.isArray(raw) ? raw : []).map((x) => String(x || "").trim()).filter(Boolean)
)].slice(0, 200);

/**
 * تنقية/تحقق مدخلات نموذج الكوبون قبل الحفظ.
 * يعيد {ok:true, value} أو {ok:false, error} برسالة عربية واضحة.
 * perCustomerLimit: 1 افتراضياً، 0 = بلا حد لكل عميل (الحد الإجمالي يبقى).
 * maxDiscount: 0 = بلا سقف. startsAt/expiresAt: ISO أو null.
 */
export function sanitizeCouponInput(raw = {}) {
  const code = String(raw.code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!code || code.length < 3) return { ok: false, error: "أدخل رمز كوبون صحيحاً (3 أحرف على الأقل)." };
  const type = raw.type === "fixed" ? "fixed" : raw.type === "percent" ? "percent" : "";
  if (!type) return { ok: false, error: "نوع خصم غير صالح." };
  const value = num(raw.value);
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: "قيمة الخصم يجب أن تكون موجبة." };
  if (type === "percent" && value > 100) return { ok: false, error: "خصم النسبة المئوية لا يتجاوز 100%." };
  const scope = Object.prototype.hasOwnProperty.call(COUPON_SCOPES, raw.scope) ? raw.scope : "";
  if (!scope) return { ok: false, error: "نطاق كوبون غير صالح." };
  const minOrder = num(raw.minOrder ?? 0);
  if (!Number.isFinite(minOrder) || minOrder < 0) return { ok: false, error: "الحد الأدنى للطلب لا يكون سالباً." };
  const maxUses = num(raw.maxUses ?? 0);
  if (!Number.isInteger(maxUses) || maxUses < 0) {
    return { ok: false, error: "الحد الأقصى للاستخدام عدد صحيح غير سالب (0 = مفتوح)." };
  }
  const maxDiscount = num(raw.maxDiscount ?? 0);
  if (!Number.isFinite(maxDiscount) || maxDiscount < 0) {
    return { ok: false, error: "سقف الخصم لا يكون سالباً (0 = بلا سقف)." };
  }
  const perCustomerLimit = raw.perCustomerLimit === undefined || raw.perCustomerLimit === ""
    ? 1 : num(raw.perCustomerLimit);
  if (!Number.isInteger(perCustomerLimit) || perCustomerLimit < 0 || perCustomerLimit > 100) {
    return { ok: false, error: "حد الاستخدام لكل عميل عدد صحيح بين 0 و100 (0 = بلا حد لكل عميل)." };
  }
  const startsAt = raw.startsAt ? String(raw.startsAt) : null;
  const expiresAt = raw.expiresAt ? String(raw.expiresAt) : null;
  if (startsAt && !Number.isFinite(Date.parse(startsAt))) return { ok: false, error: "تاريخ بداية الصلاحية غير صالح." };
  if (expiresAt && !Number.isFinite(Date.parse(expiresAt))) return { ok: false, error: "تاريخ الانتهاء غير صالح." };
  if (startsAt && expiresAt && Date.parse(startsAt) >= Date.parse(expiresAt)) {
    return { ok: false, error: "بداية الصلاحية يجب أن تكون قبل تاريخ الانتهاء." };
  }
  const targetBookIds = scope === "specific_books" ? idList(raw.targetBookIds) : [];
  const categoryIds = scope === "categories" ? idList(raw.categoryIds) : [];
  const branchIds = scope === "branches" ? idList(raw.branchIds) : [];
  if (scope === "specific_books" && !targetBookIds.length) return { ok: false, error: "اختر كتاباً واحداً على الأقل." };
  if (scope === "categories" && !categoryIds.length) return { ok: false, error: "اختر فئة واحدة على الأقل." };
  if (scope === "branches" && !branchIds.length) return { ok: false, error: "اختر فرعاً واحداً على الأقل." };
  return {
    ok: true,
    value: {
      code, type, value, scope,
      targetBookIds, categoryIds, branchIds,
      minOrder, maxUses, maxDiscount, perCustomerLimit,
      startsAt, expiresAt,
      active: raw.active !== false,
      autoApply: raw.autoApply === true,
      autoMessage: String(raw.autoMessage || "").trim().slice(0, 200),
      // وسم عملة المبالغ: كوبون بعملة أخرى يحجبه الجسر عن طلبات عملة المتجر
      currency: String(raw.currency || "").trim().toUpperCase().slice(0, 3),
      stackable: false // كوبون واحد لكل طلب؛ الجمع غير مفعّل
    }
  };
}
