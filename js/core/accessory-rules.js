/* قواعد الإكسسوارات الأدبية النقية — تحقق/حالة/بحث/فلترة/فرز/إحصاء.
 * بلا DOM ولا Firebase حتى تُختبر بالمحاكاة (tests/accessories.test.mjs).
 * الحقول القديمة محفوظة كما هي (title/price/stock/description/imageUrl/
 * imageKey/active) والجديدة إضافية فقط (oldPrice/category/tags/isFeatured)
 * فلا ينكسر أي مستهلك قائم للمجموعة. */

export const LOW_STOCK_THRESHOLD = 5;

export const ACCESSORY_FILTERS = [
  { key: "all", label: "الكل" },
  { key: "active", label: "ظاهر بالمتجر" },
  { key: "hidden", label: "مخفي" },
  { key: "out", label: "نفد مخزونه" },
  { key: "low", label: "قارب على النفاد" },
  { key: "featured", label: "مميز" }
];

export const ACCESSORY_SORTS = [
  { key: "newest", label: "الأحدث" },
  { key: "title", label: "الاسم أ–ي" },
  { key: "price_asc", label: "السعر: من الأقل" },
  { key: "price_desc", label: "السعر: من الأعلى" },
  { key: "stock_asc", label: "المخزون: من الأقل" }
];

const num = (v) => {
  if (v === null || v === undefined || v === "") return NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

const cleanTags = (raw) => [...new Set(
  (Array.isArray(raw) ? raw : String(raw || "").split(/[,،]/))
    .map((t) => String(t || "").replace(/^#+/, "").trim())
    .filter(Boolean)
)].slice(0, 20);

/**
 * تنقية/تحقق مدخلات نموذج الإكسسوار قبل الحفظ.
 * يعيد {ok:true, value} أو {ok:false, error} برسالة عربية واضحة.
 * الإظهار بالمتجر يشترط صورة واضحة (كقاعدة الكتب: لا نشر بلا غلاف)؛
 * الحفظ مخفياً بلا صورة مسموح لاستكماله لاحقاً. لا مخزون افتراضي مختلق.
 */
export function sanitizeAccessoryInput(raw = {}) {
  const title = String(raw.title || "").trim();
  if (!title) return { ok: false, error: "أدخل اسم الإكسسوار." };
  const price = num(raw.price);
  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, error: "سعر الإكسسوار يجب أن يكون موجباً." };
  }
  const oldPrice = raw.oldPrice === null || raw.oldPrice === undefined || raw.oldPrice === ""
    ? null : num(raw.oldPrice);
  if (oldPrice !== null && (!Number.isFinite(oldPrice) || oldPrice <= price)) {
    return { ok: false, error: "السعر قبل الخصم يجب أن يكون أكبر من السعر الحالي، أو اتركه فارغاً." };
  }
  const stock = num(raw.stock);
  if (!Number.isInteger(stock) || stock < 0) {
    return { ok: false, error: "مخزون الإكسسوار يجب أن يكون عدداً صحيحاً غير سالب (أدخل العدد الفعلي)." };
  }
  const imageUrl = String(raw.imageUrl || "").trim();
  const active = raw.active !== false;
  if (active && !imageUrl) {
    return { ok: false, error: "لا يمكن إظهار إكسسوار بالمتجر بلا صورة منتج واضحة. ارفع الصورة أولاً أو ألغِ «إظهار بالمتجر»." };
  }
  return {
    ok: true,
    value: {
      title,
      price,
      oldPrice,
      stock,
      description: String(raw.description || "").trim(),
      category: String(raw.category || "").trim(),
      tags: cleanTags(raw.tags),
      imageUrl,
      imageKey: String(raw.imageKey || "").trim(),
      active,
      isFeatured: raw.isFeatured === true
    }
  };
}

/** حالة العرض والمخزون معاً: مخفي ← نفد ← قارب النفاد ← متاح. */
export function accessoryStatus(item = {}) {
  const stock = Number.isFinite(Number(item.stock)) ? Number(item.stock) : 0;
  if (item.active === false) return { key: "hidden", label: "مخفي", cls: "badge-danger" };
  if (stock <= 0) return { key: "out", label: "نفد المخزون", cls: "badge-warning" };
  if (stock <= LOW_STOCK_THRESHOLD) return { key: "low", label: `قارب النفاد (${stock})`, cls: "badge-warning" };
  return { key: "available", label: "ظاهر ومتاح", cls: "badge-success" };
}

export function discountPercent(item = {}) {
  const price = num(item.price);
  const oldPrice = num(item.oldPrice);
  if (!Number.isFinite(price) || !Number.isFinite(oldPrice) || oldPrice <= price || price <= 0) return 0;
  return Math.round(((oldPrice - price) / oldPrice) * 100);
}

const matchesFilter = (item, filter) => {
  const stock = Number.isFinite(Number(item.stock)) ? Number(item.stock) : 0;
  switch (filter) {
    case "active": return item.active !== false;
    case "hidden": return item.active === false;
    case "out": return stock <= 0;
    case "low": return stock > 0 && stock <= LOW_STOCK_THRESHOLD;
    case "featured": return item.isFeatured === true;
    default: return true;
  }
};

/** بحث (اسم/وصف/تصنيف/هاشتاج) + فلترة حالة + فرز. لا يعدّل المصفوفة الأصلية. */
export function filterAccessories(items = [], { query = "", filter = "all", sort = "newest" } = {}) {
  const q = String(query || "").trim().toLowerCase();
  const out = (Array.isArray(items) ? items : []).filter((item) => {
    if (!matchesFilter(item, filter)) return false;
    if (!q) return true;
    const hay = `${item.title || ""} ${item.description || ""} ${item.category || ""} ${(item.tags || []).join(" ")}`.toLowerCase();
    return hay.includes(q);
  });
  const by = {
    title: (a, b) => String(a.title || "").localeCompare(String(b.title || ""), "ar"),
    price_asc: (a, b) => (num(a.price) || 0) - (num(b.price) || 0),
    price_desc: (a, b) => (num(b.price) || 0) - (num(a.price) || 0),
    stock_asc: (a, b) => (num(a.stock) || 0) - (num(b.stock) || 0),
    newest: (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
  };
  return out.sort(by[sort] || by.newest);
}

export function accessoryStats(items = []) {
  const list = Array.isArray(items) ? items : [];
  const stats = { total: list.length, active: 0, hidden: 0, out: 0, low: 0, featured: 0, inventoryValue: 0 };
  for (const item of list) {
    const stock = Number.isFinite(Number(item.stock)) ? Number(item.stock) : 0;
    if (item.active === false) stats.hidden += 1; else stats.active += 1;
    if (stock <= 0) stats.out += 1;
    else if (stock <= LOW_STOCK_THRESHOLD) stats.low += 1;
    if (item.isFeatured === true) stats.featured += 1;
    const price = num(item.price);
    if (Number.isFinite(price) && stock > 0) stats.inventoryValue += price * stock;
  }
  stats.inventoryValue = Math.round(stats.inventoryValue * 100) / 100;
  return stats;
}

/** عنوان مكرر (لتنبيه قبل الحفظ لا للمنع): نفس الاسم لعنصر آخر. */
export function findDuplicateAccessory(items = [], title = "", excludeId = "") {
  const wanted = String(title || "").trim().toLowerCase();
  if (!wanted) return null;
  return (Array.isArray(items) ? items : []).find(
    (item) => item.id !== excludeId && String(item.title || "").trim().toLowerCase() === wanted
  ) || null;
}
