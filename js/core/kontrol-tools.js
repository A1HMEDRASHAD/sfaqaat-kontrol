import { normalizeSearchText } from "./search-logic.js";

/* بحث الكنترول العميق على نظام بحث SAAD الموحد: فهم قصد من كلام
 * المستخدم («كتب تاريخ»، «طلبات معلقة»، «اشتراكات نشطة اليوم»،
 * «نقطة توزيع الرياض») — يستخرج النوع والحالة ويترك باقي الكلام بحثًا. */
const TYPE_WORDS = [
  ["distribution", ["نقطة توزيع", "نقاط التوزيع", "مكتبة معتمدة", "موزع"]],
  ["book", ["كتب", "كتاب", "روايات", "رواية", "اصدارات", "إصدارات"]],
  ["author", ["مؤلفين", "مؤلفون", "مؤلف", "كاتب", "كتاب الدار"]],
  ["order", ["طلبات", "طلب", "فواتير", "فاتورة"]],
  ["suborder", ["اشتراكات", "اشتراك", "باقات", "باقة", "مشتركين", "مشترك"]],
  ["customer", ["عملاء", "عميل", "زبائن", "مستخدمين", "مستخدم"]],
  ["section", ["قسم", "اقسام", "أقسام", "اعدادات", "إعدادات", "ادوات", "أدوات"]]
];
const STATUS_WORDS = [
  ["pending", ["معلقة", "معلق", "بانتظار", "قيد الانتظار", "جديدة", "جديد"]],
  ["active", ["نشطة", "نشط", "فعالة", "فعال"]],
  ["today", ["اليوم"]],
  ["expired", ["منتهية", "منتهي", "انتهت"]]
];

export function parseKontrolIntent(rawQuery = "") {
  const original = String(rawQuery || "").trim();
  let rest = ` ${normalizeSearchText(original)} `;
  const intent = { query: original, type: null, status: null, understood: [] };
  const consume = (phrase, apply, label) => {
    const p = normalizeSearchText(phrase);
    if (!p || !rest.includes(` ${p} `)) return false;
    rest = rest.replace(` ${p} `, " ");
    apply();
    intent.understood.push(label);
    return true;
  };
  for (const [type, words] of TYPE_WORDS) {
    if (words.some((w) => consume(w, () => { intent.type = type; }, type))) break;
  }
  for (const [status, words] of STATUS_WORDS) {
    if (words.some((w) => consume(w, () => { intent.status = status; }, status))) break;
  }
  intent.query = rest.trim().replace(/\s+/g, " ");
  intent.understood = [...new Set(intent.understood)];
  return intent;
}

/* حالة السجل تطابق قصد الحالة؟ اليوم = أُنشئ/حُدّث اليوم. */
export function matchesIntentStatus(item, status, now = new Date()) {
  if (!status) return true;
  const s = String(item?.status || "").toLowerCase();
  if (status === "pending") return s.includes("pending") || s === "new" || s === "";
  if (status === "active") return s === "active";
  if (status === "expired") return s === "expired" || s === "cancelled";
  if (status === "today") {
    const sec = item?.createdAt?.seconds || item?.updatedAt?.seconds || 0;
    if (!sec) return false;
    const d = new Date(sec * 1000);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  }
  return true;
}

/* تثبيت الأدوات: تثبيت المستخدم + ما ثبّته له المطوّر، مقيدًا بالمسموح له فقط. */
export function mergePinnedTools(ownPins, devPins, allowedIds) {
  const allowed = new Set(allowedIds || []);
  const out = [];
  for (const id of [...(devPins || []), ...(ownPins || [])]) {
    const clean = String(id || "").trim();
    if (clean && allowed.has(clean) && !out.includes(clean)) out.push(clean);
  }
  return out.slice(0, 12);
}

export function sanitizePinIds(ids, validIds) {
  const valid = new Set(validIds || []);
  const out = [];
  for (const id of ids || []) {
    const clean = String(id || "").trim();
    if (clean && valid.has(clean) && !out.includes(clean)) out.push(clean);
  }
  return out.slice(0, 12);
}

/* كلمات مفتاحية هائلة ومرادفات وعامية لكل قسم وأداة وإعداد:
 * يفهم القصد من كلمة تقريبية أو عامية (مصري/يمني/سعودي/شامي). */
export const TOOL_KEYWORDS = {
  home: "الرئيسية لوحة القيادة نظرة عامة اليوم يحتاجك ملخص مؤشرات احصائيات إحصائيات dashboard home البداية اول صفحة",
  books: "كتاب كتب رواية روايات مؤلفات اصدارات إصدارات نسخة ورقي الكتروني إلكتروني pdf سعر اسعار غلاف صورة اضافة إضافة تعديل حذف نشر متاح قراءة مكتبة منتجات بضاعة عنوان isbn ترقيم دولي وصف نبذة",
  categories: "اقسام أقسام فروع تصنيفات تصنيف فئات فئة نوع انواع ترتيب تنظيم رفوف shelves category",
  authors: "مؤلف مؤلفون مؤلفين كاتب كتاب شاعر روائي اديب أديب ملف مؤلف صورة مؤلف نبذة شارة موثق توثيق ربط حساب",
  accessories: "اكسسوارات إكسسوارات فواصل فاصل كتاب منتجات ادبية هدايا ملحقات بوك مارك bookmark",
  contracts: "تعاقدات تعاقد عقد عقود اتفاقية نشر حقوق مؤلف نسبة ارباح أرباح توقيع",
  analytics: "تحليلات تحليل استوديو تقارير تقرير رسوم بيانية إحصاءات أداء مبيعات نمو تصدير",
  orders: "طلبات طلب فواتير فاتورة مبيعات بيع شراء زبون عميل توصيل شحن دفع كاش عند الاستلام واتساب تأكيد تجهيز خرج وصل استلم ملغي مرتجع استرجاع فلوس مبلغ حساب",
  subscriptions: "اشتراكات اشتراك باقات باقة مشترك مشتركين عضوية premium بريميوم تجديد انتهاء منتهي نشط ايصال إيصال تحويل بنكي دفع تفعيل تمديد ايام أيام سعر باقة بنوك حساب بنكي",
  "customer-updates": "تحديثات عملاء رسائل بريد ايميل إيميل واتساب اشعار إشعار تنبيه حالة طلب فاتورة اشتراك مراسلة تواصل",
  shipping: "شحن توصيل مناطق منطقة اسعار أسعار الشحن دول محافظات مدن رسوم توصيل مجاني ممنوع متاح zones delivery",
  coupons: "كوبونات كوبون عروض عرض خصم خصومات تخفيض برومو كود promo باكجات حزم bundle هدية مجاني",
  events: "فعاليات فعالية معرض معارض ندوة ندوات مسابقة مسابقات حدث احداث توقيع حفل اطلاق إطلاق",
  distribution: "نقاط توزيع نقطة مكتبات مكتبة معتمدة موزع موزعين وكلاء وكيل بيع اماكن أماكن خريطة عنوان دولة مدينة",
  settings: "اعدادات إعدادات واتساب رقم تواصل صفحات رسمية روابط سوشيال فيسبوك انستقرام تويتر تيليجرام يوتيوب",
  "settings-center": "اعدادات إعدادات عبارات اقتباسات مقولات مظهر وضع ليلي داكن فاتح امان أمان تحقق بخطوتين كلمة مرور حسابي صورة معاينة رابط مشاركة",
  team: "فريق موظفين موظف دعم تذاكر تذكرة شكوى شكاوى تقييمات تقييم تعليقات رقابة حسابات وهمية مزيفة حظر",
  internal: "نظام داخلي مخزون محاسبة حسابات رواتب راتب حضور غياب اجازات إجازات مهام مهمة تقارير تقرير مصروفات ايرادات إيرادات ارباح أرباح موظفين",
  "app-notifications": "اشعارات إشعارات تطبيق saad صعد تنبيه push بث رسالة جماعية صورة رابط ارسال إرسال",
  features: "ميزات مفاتيح تفعيل تعطيل اخفاء إخفاء اظهار إظهار تشغيل ايقاف إيقاف flags",
  access: "صلاحيات صلاحية منح موظف بريد اذن إذن سماح منع ايقاف إيقاف سحب دور ادارة إدارة",
  "dev-studio": "استوديو مطور هوية شعار الوان ألوان زجاجية فهرسة سيو seo خزنة ملفات r2 تخزين نسخ احتياطي"
};

/* إعدادات وأدوات منفردة داخل الأقسام، لكل واحدة كلماتها ومرادفاتها وعاميتها.
 * route = القسم صاحبها، ولا تظهر إلا لمن له صلاحية ذلك القسم. */
export const SETTING_ENTRIES = [
  { id: "add-book", perm: "books.create", label: "إضافة كتاب جديد", route: "books", ctx: { openAdd: true }, icon: "book-plus", keywords: "اضيف أضيف كتاب جديد انشر كتاب ارفع كتاب حط كتاب سجل كتاب add book" },
  { id: "book-price", label: "أسعار الكتب", route: "books", icon: "banknote", keywords: "سعر كتاب اسعار بكم ثمن تكلفة تعديل سعر غالي رخيص" },
  { id: "book-cover", label: "أغلفة وصور الكتب", route: "books", icon: "image", keywords: "غلاف صورة كتاب تغيير صورة استبدال غلاف cover" },
  { id: "add-author", perm: "authors.create", label: "إضافة مؤلف", route: "authors", icon: "feather", keywords: "اضيف مؤلف كاتب جديد سجل مؤلف انشئ ملف كاتب" },
  { id: "author-badge", perm: "authors.edit", label: "شارة المؤلف الموثق", route: "authors", icon: "badge-check", keywords: "شارة توثيق موثق علامة حمراء قرمزية verified" },
  { id: "pending-orders", label: "طلبات بانتظار التأكيد", route: "orders", ctx: { statusFilter: "pending_whatsapp" }, icon: "receipt", keywords: "طلبات جديدة معلقة واتساب تأكيد طلب زبون منتظر" },
  { id: "invoices", label: "الفواتير وPDF", route: "orders", icon: "file-text", keywords: "فاتورة فواتير pdf طباعة ايصال إيصال تحميل" },
  { id: "pending-subs", perm: "subscriptions.approve", label: "اشتراكات بانتظار الاعتماد", route: "subscriptions", ctx: { initialTab: "orders" }, icon: "crown", keywords: "اعتماد اشتراك ايصال تحويل تفعيل اشتراك معلق منتظر" },
  { id: "packages", perm: "subscriptions.edit_packages", label: "باقات الاشتراك وأسعارها", route: "subscriptions", ctx: { initialTab: "packages" }, icon: "package", keywords: "باقة باقات سعر اشتراك مدة ايام اجهزة أجهزة ملفات عائلية تجربة مجانية" },
  { id: "banks", perm: "subscriptions.edit_packages", label: "الحسابات البنكية وطرق الدفع", route: "subscriptions", ctx: { initialTab: "banks" }, icon: "landmark", keywords: "بنك بنوك حساب تحويل ايبان iban دفع وسيلة دفع محفظة" },
  { id: "active-subs", label: "المشتركون النشطون", route: "subscriptions", ctx: { initialTab: "active" }, icon: "users", keywords: "مشتركين نشطين عضويات من مشترك انتهاء تجديد" },
  { id: "shipping-zones", label: "مناطق وأسعار الشحن", route: "shipping", icon: "truck", keywords: "منطقة شحن سعر توصيل محافظة دولة رسوم مجاني ممنوع" },
  { id: "coupons-new", perm: "coupons.create", label: "إنشاء كوبون خصم", route: "coupons", icon: "ticket-percent", keywords: "كوبون خصم كود تخفيض عرض برومو انشئ كوبون" },
  { id: "send-notification", label: "إرسال إشعار لتطبيق SAAD", route: "app-notifications", icon: "bell-ring", keywords: "ابعت إشعار ارسل تنبيه بث رسالة للمستخدمين push" },
  { id: "quotes", perm: "__dev__", label: "العبارات والاقتباسات", route: "settings-center", icon: "quote", keywords: "عبارات اقتباسات مقولات حكم استيراد عبارات دوران" },
  { id: "appearance", label: "المظهر والوضع الليلي", route: "settings-center", icon: "moon", keywords: "مظهر ثيم وضع ليلي داكن فاتح الوان ألوان dark mode" },
  { id: "security", label: "الأمان والتحقق بخطوتين", route: "settings-center", icon: "shield-check", keywords: "امان أمان تحقق بخطوتين مصادقة كلمة مرور بصمة مفتاح مرور totp" },
  { id: "grant-access", label: "منح صلاحية لموظف", route: "access", icon: "user-plus", keywords: "امنح صلاحية موظف بريد اذن سماح دخول كنترول" },
  { id: "easy-mode", label: "الوضع السهل", route: "home", icon: "sparkles", keywords: "وضع سهل سهولة أزرار كبيرة أدواتي تبسيط كبار السن وصول سريع easy" },
  { id: "pin-tools", label: "تثبيت أدوات للموظفين", route: "access", icon: "pin", keywords: "ثبت ادوات موظف رئيسية مفضلة دبوس تثبيت" },
  { id: "support-tickets", perm: "support.view", label: "تذاكر الدعم والشكاوى", route: "team", ctx: { initialTab: "support" }, icon: "life-buoy", keywords: "دعم شكوى تذكرة مشكلة عميل رد مساعدة" },
  { id: "reviews", perm: "reviews.view", label: "التقييمات والتعليقات", route: "team", icon: "star", keywords: "تقييم نجوم تعليق مراجعة رقابة حذف تعليق" },
  { id: "inventory", perm: "inventory.view", label: "المخزون والكميات", route: "internal", icon: "boxes", keywords: "مخزون كمية كميات نفد خلص متوفر مستودع جرد" },
  { id: "accounting", perm: "accounting.view", label: "المحاسبة والمصروفات", route: "internal", icon: "calculator", keywords: "محاسبة مصروفات ايرادات ارباح خسائر فلوس حسابات" },
  { id: "payroll", perm: "employees.view", label: "الرواتب والحضور", route: "internal", icon: "wallet", keywords: "رواتب راتب حضور غياب اجازة إجازة دوام موظف" },
  { id: "tasks", perm: "tasks.view", label: "مهام الفريق", route: "internal", icon: "list-checks", keywords: "مهام مهمة تكليف متابعة شغل فريق" },
  { id: "reports", perm: "reports.view", label: "التقارير", route: "internal", icon: "chart-column", keywords: "تقارير تقرير مبيعات اداء أداء احصائيات إحصائيات" },
  { id: "distribution-new", perm: "events.create", label: "إضافة نقطة توزيع", route: "distribution", ctx: { initialTab: "distribution" }, icon: "store", keywords: "اضيف مكتبة نقطة توزيع موزع وكيل مكان بيع" },
  { id: "events-new", perm: "events.create", label: "إضافة فعالية أو معرض", route: "events", ctx: { initialTab: "events" }, icon: "calendar-days", keywords: "فعالية معرض ندوة مسابقة حدث توقيع" },
  { id: "contracts-new", perm: "contracts.create", label: "تعاقد نشر جديد", route: "contracts", icon: "file-signature", keywords: "عقد تعاقد اتفاقية نشر حقوق مؤلف" },
  { id: "features-toggle", label: "مفاتيح الميزات", route: "features", icon: "toggle-right", keywords: "ميزة تفعيل تعطيل اخفاء اظهار تشغيل ايقاف مفتاح" },
  { id: "identity", label: "الهوية والشعار والألوان", route: "dev-studio", icon: "palette", keywords: "هوية شعار لوغو الوان ألوان تصميم زجاجية" },
  { id: "seo", label: "الفهرسة ومحركات البحث", route: "dev-studio", icon: "search-check", keywords: "فهرسة سيو seo جوجل بحث ظهور موقع" },
  { id: "whatsapp-settings", label: "رقم الواتساب والصفحات الرسمية", route: "settings", icon: "message-circle", keywords: "واتساب رقم تواصل صفحات روابط سوشيال فيسبوك انستقرام" }
];

/* كلمات حشو عامية تُحذف من القصد: «عايز أشوف الطلبات» «اشتي الكتب» */
const FILLER_WORDS = ["عايز", "عاوز", "ابغى", "ابغي", "اشتي", "أشتي", "بدي", "اريد", "أريد", "اشوف", "أشوف", "شوف", "وريني", "هات", "جيب", "وين", "فين", "اين", "أين", "كيف", "ازاي", "شلون", "من فضلك", "لو سمحت", "يا نازلي", "نازلي"];
export function stripFillerWords(query = "") {
  let rest = ` ${normalizeSearchText(query)} `;
  for (const w of FILLER_WORDS) rest = rest.replaceAll(` ${normalizeSearchText(w)} `, " ");
  return rest.trim().replace(/\s+/g, " ");
}
