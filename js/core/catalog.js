/**
 * سجلّا الميزات والصلاحيات المركزيان (المرحلة الثانية، 2026-12-16).
 * ملف نقي: بلا Firebase وبلا DOM، حتى يُختبر منطقياً بـ node مباشرة.
 *
 * قاعدة أحمد الملزمة: كل ميزة كبيرة/مصيرية/قابلة للاعتراض لها مفتاح
 * إخفاء/إظهار بضغطة زر في الكنترول (settings/features)، وتُشحن مطفأة
 * افتراضياً حتى لا تنزعج المديرة. الميزات القائمة أصلاً في الإنتاج
 * (أقسام المتجر الحالية) تبقى مفعّلة افتراضياً حتى لا ينكسر شيء.
 * تبديل المفاتيح ومنح الصلاحيات للمطور وحده.
 */

/* ============================================================================
 * 1. مفاتيح الميزات
 * scope: public (المتجر/الواجهات العامة) | kontrol | design
 * critical: تبديله يحتاج تأكيداً في الواجهة
 * ========================================================================== */
export const FEATURE_CATALOG = [
  // --- وحدات الكنترول الجديدة: مطفأة افتراضياً ---
  { key: "kontrol.contracts", scope: "kontrol", critical: false, defaultOn: false,
    label: "إدارة التعاقدات في الكنترول",
    desc: "نافذة نشر التعاقدات بمعاينة حية وربط بالكتاب والكاتب. إطفاؤها يخفي التبويبة عن غير المطور دون حذف أي تعاقد." },
  { key: "kontrol.inventory", scope: "kontrol", critical: false, defaultOn: false,
    label: "وحدة المخزون",
    desc: "مخزون الكتب الورقية وحركات الاستلام والجرد والتنبيه بالنفاد. إطفاؤها يخفي الوحدة عن غير المطور." },
  { key: "kontrol.accounting", scope: "kontrol", critical: true, defaultOn: false,
    label: "وحدة المحاسبة",
    desc: "قيود الدخل والمصروف والتقارير ومستحقات المؤلفين. حساسة: لا تظهر إلا بمفتاح وصلاحية معاً، والمطور وحده يبدّلها." },
  { key: "kontrol.employees", scope: "kontrol", critical: false, defaultOn: false,
    label: "وحدة الموظفين",
    desc: "بيانات الموظفين والرواتب (منفصلة عن صلاحيات الدخول). إطفاؤها يخفي الوحدة عن غير المطور." },
  { key: "kontrol.shipping", scope: "kontrol", critical: false, defaultOn: true,
    label: "إعدادات مناطق الشحن",
    desc: "تبويب مناطق الشحن في المبيعات: مصر بمحافظاتها ومدنها والدول العربية بمناطقها مزروعة بأسعار غير مضبوطة حتى تدخلها الإدارة. إطفاؤها يخفي التبويب عن غير المطور دون حذف أي منطقة." },
  { key: "kontrol.customer_updates", scope: "kontrol", critical: false, defaultOn: true,
    label: "مركز تحديثات العملاء",
    desc: "إرسال تحديثات الطلب والفاتورة والاشتراك للعميل بريداً وواتساب معاً افتراضياً من الكنترول، بقوالب مؤسسية وسجل تدقيق. أمر أحمد 2026-12-16؛ إطفاؤها يخفي المركز عن غير المطور دون حذف السجل." },
  { key: "kontrol.app_notifications", scope: "kontrol", critical: false, defaultOn: true,
    label: "إشعارات تطبيق SAAD",
    desc: "إرسال إشعارات FCM العامة وإشعارات الكتب الجديدة لتطبيق SAAD. محمية بصلاحية app.notify الصريحة." },
  { key: "notifications.auto", scope: "kontrol", critical: false, defaultOn: true,
    label: "تحديثات تلقائية عند تغير الحالة",
    desc: "إرسال تلقائي عند تغير حالة الطلب/الدفع/الاشتراك بحسب مصفوفة الأحداث والقنوات في المركز. بلا مزود بريد/واتساب تُحفظ الرسائل في طابور واضح ولا تُدّعى مرسلة." },
  { key: "notifications.auto_email", scope: "kontrol", critical: false, defaultOn: true,
    label: "إشعارات بريد تلقائية عند تغير الحالة",
    desc: "قناة البريد في الإرسال التلقائي؛ يفرضها الجسر خادمياً فوق مصفوفة الأحداث." },
  { key: "notifications.auto_whatsapp", scope: "kontrol", critical: false, defaultOn: true,
    label: "إشعارات واتساب تلقائية عند تغير الحالة",
    desc: "قناة واتساب في الإرسال التلقائي؛ يفرضها الجسر خادمياً فوق مصفوفة الأحداث." },
  { key: "kontrol.internal_alerts", scope: "kontrol", critical: false, defaultOn: true,
    label: "التنبيهات الداخلية للموظفين",
    desc: "تنبيه فوري للموظفين المسؤولين عند طلب جديد أو دفع مؤكد أو اشتراك جديد، بالبريد وإشعار داخل الكنترول فقط (لا واتساب). إطفاؤها توقف التنبيهات دون حذف المستلمين أو السجل." },
  { key: "notifications.bulk", scope: "kontrol", critical: true, defaultOn: false,
    label: "إرسال جماعي للعملاء",
    desc: "إرسال قالب واحد لعدة عملاء دفعة واحدة. مطفأ افتراضياً؛ يحتاج صلاحية notifications.bulk فوق المفتاح." },
  { key: "kontrol.attendance", scope: "kontrol", critical: false, defaultOn: true,
    label: "الحضور والإجازات",
    desc: "تسجيل حضور/انصراف وغياب وطلبات إجازة واعتمادها داخل النظام الداخلي." },
  { key: "kontrol.tasks", scope: "kontrol", critical: false, defaultOn: true,
    label: "المهام والإشعارات الداخلية",
    desc: "مهام مسندة للفريق بأولويات ومواعيد، وإشعارات داخلية بالمهام والإجازات ونقص المخزون." },
  { key: "kontrol.reports", scope: "kontrol", critical: false, defaultOn: true,
    label: "تقارير المؤسسة",
    desc: "تقارير مبيعات وطلبات واشتراكات ومخزون ومالية مجمعة مع تصدير CSV، كل قسم بصلاحيته." },
  { key: "kontrol.assistant", scope: "kontrol", critical: false, defaultOn: true,
    label: "مساعد الكنترول الذكي",
    desc: "يدل الموظفين والإدارة على أي إعداد بأي صيغة وينفذ ضمن صلاحية كل مستخدم فقط." },

  // --- الواجهات العامة: الجديد مطفأ، والقائم مفعّل ---
  { key: "contracts.tab", scope: "public", critical: false, defaultOn: true,
    label: "تبويبة تعاقدات الدار في المتجر",
    desc: "قسم التعاقدات داخل الفعاليات بالمتجر؛ حي في الإنتاج، وإطفاؤه يخفيه فوراً دون حذف تعاقد." },
  { key: "contracts.home_strip", scope: "public", critical: false, defaultOn: false,
    label: "شريط أحدث التعاقدات بالرئيسية",
    desc: "أحدث 3 تعاقدات منشورة في صفحة المتجر الرئيسية." },
  { key: "app.landing", scope: "public", critical: false, defaultOn: true,
    label: "صفحة تطبيق SAAD التعريفية (app.)",
    desc: "صفحة التحميل التعريفية على app.safaqatkitabiya.com وروابط «اقرأ في SAAD» إليها؛ حية في الإنتاج." },
  { key: "store.checkout", scope: "public", critical: true, defaultOn: true,
    label: "شراء الكتب بحساب موثّق",
    desc: "قائم في الإنتاج؛ إطفاؤه يرفض إنشاء طلبات الكتب خادمياً في الجسر فوراً." },
  { key: "seo.sitemap", scope: "public", critical: false, defaultOn: true,
    label: "خريطة الموقع الديناميكية",
    desc: "sitemap.xml من الجسر؛ إطفاؤها يوقف خدمتها (يضر الفهرسة، للصيانة فقط)." },
  { key: "store.subscriptions", scope: "public", critical: true, defaultOn: true,
    label: "بيع الاشتراكات في المتجر",
    desc: "قائم في الإنتاج؛ إطفاؤه يوقف بيع اشتراكات SAAD من المتجر فوراً." },
  { key: "store.guest_checkout", scope: "public", critical: true, defaultOn: false,
    label: "الشراء كضيف",
    desc: "ملغي بقرار الإدارة (2026-12-16): الشراء والاشتراك بحساب وبريد موثّق فقط. يبقى مطفأً ولا يُفعَّل إلا بقرار جديد من أحمد." },
  { key: "store.invoice_email", scope: "public", critical: false, defaultOn: true,
    label: "فاتورة PDF آلية إلى بريد العميل",
    desc: "الفاتورة تُحفظ في حساب العميل بالموقع وتُرسل بريداً في الوقت نفسه بعد الطلب/الدفع؛ عند غياب مزود البريد أو نفاد حصته تبقى في الطابور ومحفوظة عند العميل. إطفاؤها يوقف البريد فقط لا الحفظ في الحساب." },
  { key: "payments.cod", scope: "public", critical: true, defaultOn: true,
    label: "الدفع عند الاستلام",
    desc: "قائم في الإنتاج (واتساب/عند الاستلام للورقي). إطفاؤه يزيله من خيارات الدفع فوراً؛ لا يُطفأ إن لم توجد وسيلة دفع فعّالة أخرى." },
  { key: "payments.online", scope: "public", critical: true, defaultOn: false,
    label: "الدفع الإلكتروني (PayPal)",
    desc: "دفع إلكتروني عالمي للاشتراكات والكتب الورقية بجانب الدفع عند الاستلام، والمقترح الأساسي PayPal. مطفأ افتراضياً؛ إطفاؤه يوقفه فوراً بضغطة زر، ولا يظهر للعميل إلا إن اكتملت تهيئته في إعدادات المطور والجسر." },

  // حيان أصلاً في الموقع والتطبيق: مفتاحا إيقاف صيانة فوري، مفعّلان افتراضياً
  { key: "assistant.mai", scope: "public", critical: false, defaultOn: true,
    label: "المساعدة مي (إيقاف صيانة فوري)",
    desc: "المساعدة الذكية «مي» الحية أصلاً في الموقع والتطبيق. إطفاؤها يخفيها من الموقع والتطبيق مباشرة ويوقف نقطة /ai/chat في الجسر، دون حذف أي إعداد؛ وإعادة تشغيلها تعيدها فوراً." },
  { key: "assistant.quotes", scope: "public", critical: false, defaultOn: true,
    label: "الاقتباسات المتداولة (إيقاف صيانة فوري)",
    desc: "شريط الاقتباسات/مقتطفات الكتّاب الموثقين الحي أصلاً في الموقع والتطبيق. إطفاؤها يخفيها من الموقع والتطبيق مباشرة ويفرّغ /catalog/quotes.json في الجسر، دون حذف أي مقتطف؛ وإعادة تشغيلها تعيدها فوراً." },
  // جمهور المساعد وسطحه: إطفاء فئة يخفيه عنها كلياً (شريط/إعدادات/محادثة/API)
  { key: "assistant.audience.public", scope: "public", critical: false, defaultOn: true,
    label: "المساعد للعامة (بلا حساب)", desc: "إطفاؤه يخفي مي/راوي تماماً عمّن لا حساب له." },
  { key: "assistant.audience.accounts", scope: "public", critical: false, defaultOn: true,
    label: "المساعد لأصحاب الحسابات", desc: "إطفاؤه يخفيه عن الحسابات العادية؛ المؤلف/الموظف يبقى بمفتاح فئته." },
  { key: "assistant.audience.authors", scope: "public", critical: false, defaultOn: true,
    label: "المساعد للمؤلفين فقط/أيضاً", desc: "المؤلف المرتبط بريده بحسابه. للمؤلفين وحدهم: أطفئ العامة والحسابات والموظفين." },
  { key: "assistant.audience.employees", scope: "public", critical: false, defaultOn: true,
    label: "المساعد للموظفين والإدارة", desc: "فريق الدار في المتجر والتطبيق والكنترول." },
  { key: "assistant.surface.store", scope: "public", critical: false, defaultOn: true,
    label: "المساعد في المتجر/الموقع", desc: "إطفاؤه يخفيه من الموقع وحده." },
  { key: "assistant.surface.app", scope: "public", critical: false, defaultOn: true,
    label: "المساعد في تطبيق SAAD", desc: "إطفاؤه يخفيه من التطبيق وحده (يصل مع النسخة القادمة)." },
  { key: "assistant.surface.landing", scope: "public", critical: false, defaultOn: true,
    label: "المساعد في صفحة الهبوط", desc: "إطفاؤه يخفيه من صفحة التطبيق التعريفية وحدها." },
  { key: "assistant.surface.kontrol", scope: "kontrol", critical: false, defaultOn: true,
    label: "المساعد في الكنترول وحده", desc: "مع مفتاح مساعد الكنترول؛ إطفاء أيهما يخفيه عن الفريق." },

  // أقسام المتجر القائمة (تهاجر من settings/public.visibility تدريجياً)
  { key: "store.section.paperBooks", scope: "public", critical: false, defaultOn: true, label: "قسم الكتب الورقية", desc: "قائم في الإنتاج." },
  { key: "store.section.ebooks", scope: "public", critical: false, defaultOn: true, label: "قسم الكتب الإلكترونية", desc: "قائم في الإنتاج." },
  { key: "store.section.accessories", scope: "public", critical: false, defaultOn: true, label: "قسم الإكسسوارات", desc: "قائم في الإنتاج." },
  { key: "store.section.authors", scope: "public", critical: false, defaultOn: true, label: "دليل المؤلفين", desc: "قائم في الإنتاج." },
  { key: "store.section.authorSnippets", scope: "public", critical: false, defaultOn: true, label: "مقتطفات المؤلفين", desc: "قائم في الإنتاج." },
  { key: "store.section.offers", scope: "public", critical: false, defaultOn: true, label: "العروض والباكجات", desc: "قائم في الإنتاج." },
  { key: "store.section.events", scope: "public", critical: false, defaultOn: true, label: "المعارض والفعاليات", desc: "قائم في الإنتاج." },
  { key: "store.section.distribution", scope: "public", critical: false, defaultOn: true, label: "نقاط التوزيع", desc: "قائم في الإنتاج." },
  { key: "store.section.reviews", scope: "public", critical: false, defaultOn: true, label: "التقييمات", desc: "قائم في الإنتاج." },
  { key: "store.section.podcast", scope: "public", critical: false, defaultOn: true, label: "البودكاست", desc: "قائم في الإنتاج." },

  // --- التصميم ---
  { key: "design.glass_v2", scope: "design", critical: false, defaultOn: false,
    label: "اللوك الزجاجي الجديد",
    desc: "بطاقات وإطارات زجاجية حول الأغلفة والصور في كل الواجهات. إطفاؤه يعيد اللوك الحالي فوراً دون نشر." }
];

export const FEATURE_KEYS = FEATURE_CATALOG.map((f) => f.key);

export function featureMeta(key) {
  return FEATURE_CATALOG.find((f) => f.key === key) || null;
}

/** الحالة الافتراضية الكاملة كما تُكتب في settings/features أول مرة. */
export function defaultFeatureFlags() {
  const flags = {};
  for (const f of FEATURE_CATALOG) {
    flags[f.key] = { on: f.defaultOn, scope: f.scope, label: f.label };
  }
  return flags;
}

/**
 * حسم حالة مفتاح: القيمة المحفوظة إن وجدت، وإلا الافتراضي من السجل.
 * مفتاح مجهول = مطفأ (لا ميزة بلا سجل).
 * يدعم أيضاً الشكل المختصر {key: true/false}.
 */
export function resolveFlag(flags, key) {
  const meta = featureMeta(key);
  if (!meta) return false;
  const saved = flags && typeof flags === "object" ? flags[key] : undefined;
  if (typeof saved === "boolean") return saved;
  if (saved && typeof saved === "object" && typeof saved.on === "boolean") return saved.on;
  return meta.defaultOn;
}

/** دمج المحفوظ فوق الافتراضي مع إسقاط المفاتيح المجهولة من العرض. */
export function normalizeFeatureFlags(savedFlags) {
  const out = defaultFeatureFlags();
  if (savedFlags && typeof savedFlags === "object") {
    for (const key of FEATURE_KEYS) {
      const saved = savedFlags[key];
      if (typeof saved === "boolean") out[key] = { ...out[key], on: saved };
      else if (saved && typeof saved === "object") {
        out[key] = {
          ...out[key],
          on: typeof saved.on === "boolean" ? saved.on : out[key].on,
          ...(saved.updatedBy ? { updatedBy: String(saved.updatedBy) } : {}),
          ...(saved.updatedAt ? { updatedAt: saved.updatedAt } : {})
        };
      }
    }
  }
  return out;
}

/* ============================================================================
 * 2. الصلاحيات الدقيقة لكل فعل
 * تُحفظ في staff_accounts/{email}.permissions كخريطة "module.action": true
 * devOnly: لا تُمنح لأي بريد أبداً؛ للمطور وحده بحكم دوره.
 * ========================================================================== */
const A = (action, label, extra = {}) => ({ action, label, ...extra });

export const PERMISSION_CATALOG = [
  { module: "books", label: "الكتب والإكسسوارات", actions: [
    A("view", "عرض"), A("create", "إنشاء"), A("edit", "تعديل"),
    A("publish", "نشر/إخفاء"), A("delete", "حذف نهائي"),
    A("price", "تعديل الأسعار"), A("ebook_file", "رفع/استبدال الملف الرقمي"),
    A("export", "تصدير")
  ]},
  { module: "authors", label: "المؤلفون", actions: [
    A("view", "عرض"), A("create", "إنشاء"), A("edit", "تعديل"),
    A("delete", "حذف"), A("link_account", "ربط حساب مؤلف ببريد")
  ]},
  { module: "categories", label: "الأقسام والفروع", actions: [
    A("view", "عرض"), A("create", "إنشاء"), A("edit", "تعديل"), A("delete", "حذف")
  ]},
  { module: "contracts", label: "التعاقدات", actions: [
    A("view", "عرض"), A("create", "إنشاء مسودة"), A("edit", "تعديل"),
    A("publish", "نشر/أرشفة"), A("delete", "حذف نهائي")
  ]},
  { module: "orders", label: "الطلبات والفواتير", actions: [
    A("view", "عرض"), A("edit_status", "تغيير الحالة"), A("cancel", "إلغاء"),
    A("refund", "استرداد"), A("view_receipts", "رؤية إيصالات التحويل"), A("export", "تصدير")
  ]},
  { module: "subscriptions", label: "الاشتراكات والباقات", actions: [
    A("view", "عرض"), A("approve", "اعتماد"), A("reject", "رفض"),
    A("edit_packages", "تعديل الباقات ووسائل الدفع"), A("view_receipts", "رؤية الإيصالات")
  ]},
  { module: "coupons", label: "الكوبونات والعروض", actions: [
    A("view", "عرض"), A("create", "إنشاء"), A("edit", "تعديل"), A("deactivate", "إيقاف")
  ]},
  { module: "events", label: "الفعاليات ونقاط التوزيع", actions: [
    A("view", "عرض"), A("create", "إنشاء"), A("edit", "تعديل"), A("delete", "حذف")
  ]},
  { module: "reviews", label: "التقييمات والتعليقات", actions: [
    A("view", "عرض"), A("moderate", "إشراف وحذف")
  ]},
  { module: "support", label: "الدعم الفني", actions: [
    A("view", "عرض التذاكر"), A("reply", "الرد"), A("close", "إغلاق/فتح")
  ]},
  { module: "inventory", label: "المخزون", actions: [
    A("view", "عرض"), A("receive", "استلام دفعة"), A("adjust", "تسوية/جرد"),
    A("transfer", "نقل"), A("count", "جرد فعلي"), A("export", "تصدير")
  ]},
  { module: "accounting", label: "المحاسبة", actions: [
    A("view", "عرض القيود"), A("create_entry", "إنشاء قيد"),
    A("edit_entry", "تعديل/حذف قيد"), A("view_reports", "التقارير ومستحقات المؤلفين"),
    A("close_period", "إقفال فترة"), A("manage_accounts", "إدارة الحسابات المالية"),
    A("export", "تصدير")
  ]},
  { module: "employees", label: "الموظفون", actions: [
    A("view", "عرض"), A("create", "إنشاء"), A("edit", "تعديل"),
    A("deactivate", "إنهاء/تعطيل"), A("pay_salary", "صرف راتب"),
    A("export", "تصدير")
  ]},
  { module: "attendance", label: "الحضور والإجازات", actions: [
    A("view", "عرض"), A("record", "تسجيل حضور/غياب"), A("request_leave", "طلب إجازة"),
    A("approve_leave", "اعتماد/رفض الإجازات"), A("export", "تصدير")
  ]},
  { module: "tasks", label: "المهام والإشعارات الداخلية", actions: [
    A("view", "عرض"), A("create", "إنشاء وإسناد"), A("edit", "تعديل/إكمال"), A("delete", "حذف")
  ]},
  { module: "reports", label: "تقارير المؤسسة", actions: [
    A("view", "عرض التقارير"), A("export", "تصدير CSV")
  ]},
  { module: "notifications", label: "مركز تحديثات العملاء", actions: [
    A("view", "عرض المركز والعملاء"), A("send_email", "إرسال تحديث بالبريد"),
    A("send_whatsapp", "إرسال تحديث بواتساب"), A("templates", "تحرير القوالب"),
    A("bulk", "إرسال جماعي"), A("log", "رؤية سجل الإرسال وتصديره"),
    A("settings", "إعدادات الأحداث والمزودين"),
    A("alerts_view", "عرض التنبيهات الداخلية ومستلميها"),
    A("alerts_edit", "تحرير مستلمي التنبيهات الداخلية وإغلاقها"),
    A("alerts_test", "إرسال اختبار تنبيه داخلي")
  ]},
  { module: "settings", label: "إعدادات التشغيل", actions: [
    A("view", "عرض"), A("edit", "تعديل الواتساب والأقسام والصفحات"),
    A("shipping_view", "عرض مناطق وأسعار الشحن"),
    A("shipping", "إدارة مناطق وأسعار الشحن والاختبار والحذف"),
    A("currency", "إدارة عملة المتجر وأسعار التحويل"),
    A("currency_apply", "تطبيق تحويل العملة جماعياً والتراجع")
  ]},
  { module: "files", label: "الملفات (R2)", actions: [
    A("upload_public", "رفع صور عامة"), A("delete", "حذف ملفات")
  ]},
  { module: "audit", label: "سجل الرقابة", actions: [
    A("view", "عرض نشاط غير المطور")
  ]},
  { module: "app", label: "تطبيق SAAD", actions: [
    A("notify", "إرسال إشعارات تطبيق SAAD (FCM)")
  ]},
  // للمطور وحده: لا تُمنح لبريد مهما حدث
  { module: "access", label: "منح الصلاحيات (مطور فقط)", actions: [
    A("view", "عرض", { devOnly: true }), A("grant", "منح/تعديل", { devOnly: true }),
    A("revoke", "سحب/إيقاف فوري", { devOnly: true })
  ]},
  { module: "features", label: "مفاتيح الميزات (مطور فقط)", actions: [
    A("toggle", "إخفاء/إظهار الميزات", { devOnly: true })
  ]}
];

export const ALL_PERMISSION_KEYS = PERMISSION_CATALOG.flatMap((m) =>
  m.actions.map((a) => `${m.module}.${a.action}`)
);
export const DEV_ONLY_PERMISSION_KEYS = PERMISSION_CATALOG.flatMap((m) =>
  m.actions.filter((a) => a.devOnly).map((a) => `${m.module}.${a.action}`)
);
export const GRANTABLE_PERMISSION_KEYS = ALL_PERMISSION_KEYS.filter(
  (k) => !DEV_ONLY_PERMISSION_KEYS.includes(k)
);

export function isDevOnlyPermission(key) {
  return DEV_ONLY_PERMISSION_KEYS.includes(key);
}

/** تنقية خريطة صلاحيات قبل الحفظ: مفاتيح معروفة قابلة للمنح وقيم true فقط. */
export function sanitizePermissions(perms) {
  const out = {};
  if (!perms || typeof perms !== "object") return out;
  for (const key of GRANTABLE_PERMISSION_KEYS) {
    if (perms[key] === true) out[key] = true;
  }
  return out;
}

/**
 * صلاحيات دور «إدارة الدار» الافتراضية: كل وحدات العمل عدا
 * منح الصلاحيات ومفاتيح الميزات (مطور فقط) والمحاسبة
 * (رؤية المديرة للمحاسبة قرار أحمد لم يُحسم؛ تُمنح صراحةً في وثيقتها إن قرر).
 */
export function adminDefaultPermissions() {
  const out = {};
  for (const key of GRANTABLE_PERMISSION_KEYS) {
    if (key.startsWith("accounting.") || key === "app.notify") continue;
    out[key] = true;
  }
  return out;
}

/** قوالب جاهزة بضغطة زر، ثم يعدّل أحمد أي فعل منفرداً. */
export const PERMISSION_TEMPLATES = [
  { id: "support_only", label: "دعم فقط", permissions: [
    "support.view", "support.reply", "support.close", "reviews.view"
  ]},
  { id: "content", label: "محتوى ونشر", permissions: [
    "books.view", "books.create", "books.edit", "authors.view", "authors.create",
    "authors.edit", "categories.view", "contracts.view", "contracts.create",
    "contracts.edit", "events.view", "events.create", "events.edit", "files.upload_public"
  ]},
  { id: "orders_shipping", label: "طلبات وشحن", permissions: [
    "orders.view", "orders.edit_status", "orders.view_receipts",
    "subscriptions.view", "inventory.view", "books.view",
    "notifications.view", "notifications.send_email", "notifications.send_whatsapp", "notifications.log",
    "notifications.alerts_view", "settings.shipping_view", "settings.shipping"
  ]},
  { id: "accountant", label: "محاسب", permissions: [
    "accounting.view", "accounting.create_entry", "accounting.view_reports",
    "accounting.export", "orders.view", "orders.export", "inventory.view", "inventory.export"
  ]},
  { id: "operations_manager", label: "مدير تشغيل", permissions: [
    ...GRANTABLE_PERMISSION_KEYS.filter((k) => !k.startsWith("accounting.") && k !== "app.notify")
  ]}
];

export function templatePermissions(templateId) {
  const t = PERMISSION_TEMPLATES.find((x) => x.id === templateId);
  const out = {};
  if (t) for (const k of t.permissions) if (GRANTABLE_PERMISSION_KEYS.includes(k)) out[k] = true;
  return out;
}

/**
 * تحويل مفاتيح الموظفين القديمة الثمانية إلى صلاحيات دقيقة
 * حتى لا يُقطع موظف حالي عند التفعيل.
 */
export const LEGACY_PERMISSION_MAP = {
  books: ["books.view", "books.create", "books.edit", "books.publish", "books.price",
    "books.ebook_file", "categories.view", "categories.create", "categories.edit",
    "files.upload_public"],
  authors: ["authors.view", "authors.create", "authors.edit", "authors.link_account"],
  orders: ["orders.view", "orders.edit_status", "orders.view_receipts", "notifications.view", "settings.shipping_view"],
  subscriptions: ["subscriptions.view", "subscriptions.approve", "subscriptions.reject",
    "subscriptions.view_receipts", "notifications.view"],
  coupons: ["coupons.view", "coupons.create", "coupons.edit", "coupons.deactivate"],
  events: ["events.view", "events.create", "events.edit"],
  reviews: ["reviews.view", "reviews.moderate"],
  support: ["support.view", "support.reply", "support.close"]
};

export function expandLegacyPermissions(oldPerms) {
  const out = {};
  if (!oldPerms || typeof oldPerms !== "object") return out;
  for (const [legacy, granular] of Object.entries(LEGACY_PERMISSION_MAP)) {
    if (oldPerms[legacy] === true) for (const k of granular) out[k] = true;
  }
  // توافق خلفي مع مفاتيح shipping.* القديمة بعد التوحيد مع الجسر والقواعد (settings.shipping*)
  if (oldPerms["shipping.view"] === true) out["settings.shipping_view"] = true;
  if (oldPerms["shipping.edit"] === true || oldPerms["shipping.delete"] === true || oldPerms["shipping.test"] === true) {
    out["settings.shipping_view"] = true;
    out["settings.shipping"] = true;
  }
  // ما هو دقيق أصلاً يبقى كما هو
  return { ...out, ...sanitizePermissions(oldPerms) };
}

/** فرق صلاحيتين للتدقيق: ما أُضيف وما سُحب. */
export function permissionDiff(before, after) {
  const b = sanitizePermissions(before);
  const a = sanitizePermissions(after);
  return {
    added: Object.keys(a).filter((k) => !b[k]),
    removed: Object.keys(b).filter((k) => !a[k])
  };
}

export function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

/* ============================================================================
 * 3. التعاقدات: تحقق النشر (تصميم التدقيق، قسم ثالثاً)
 * ========================================================================== */
export const CONTRACT_TYPES = {
  new_book: "كتاب جديد",
  new_author: "مؤلف ينضم للدار",
  series: "سلسلة",
  renewal: "تجديد تعاقد",
  other: "تعاقد"
};
export const CONTRACT_STATUSES = { draft: "مسودة", published: "منشور", archived: "مؤرشف" };

/**
 * يعيد قائمة أخطاء عربية؛ فارغة = صالح.
 * النشر يشترط: عنوان + ملخص + صورة + ارتباط واحد على الأقل
 * (مؤلف/كتاب/عنوان قادم). المسودة تشترط العنوان فقط.
 */
export function validateContract(data, { forPublish = false } = {}) {
  const errors = [];
  const d = data || {};
  if (!String(d.title || "").trim()) errors.push("عنوان التعاقد إلزامي.");
  if (d.type && !CONTRACT_TYPES[d.type]) errors.push("نوع التعاقد غير معروف.");
  if (d.status && !CONTRACT_STATUSES[d.status]) errors.push("حالة التعاقد غير معروفة.");
  if (d.ctaUrl && !/^https:\/\//i.test(String(d.ctaUrl).trim())) {
    errors.push("رابط زر التعاقد يجب أن يبدأ بـ https://");
  }
  if (forPublish) {
    if (!String(d.summary || "").trim()) errors.push("ملخص التعاقد إلزامي عند النشر.");
    if (!String(d.imageUrl || "").trim()) errors.push("صورة التعاقد إلزامية عند النشر.");
    const linked = String(d.authorId || "").trim() || String(d.bookId || "").trim() ||
      String(d.upcomingTitle || "").trim();
    if (!linked) errors.push("اربط التعاقد بمؤلف أو كتاب أو عنوان قادم قبل النشر.");
  }
  return errors;
}

/* ============================================================================
 * 4. المخزون والمحاسبة: منطق نقي
 * ========================================================================== */
export const STOCK_MOVEMENT_TYPES = {
  receive: "استلام", sale: "بيع", return: "مرتجع",
  adjust: "تسوية جرد", transfer: "نقل", damage: "تالف"
};

export function availableQty(item) {
  const onHand = Number(item?.onHand) || 0;
  const reserved = Number(item?.reserved) || 0;
  return Math.max(0, onHand - reserved);
}

export function isLowStock(item) {
  const level = Number(item?.reorderLevel) || 0;
  return level > 0 && (Number(item?.onHand) || 0) <= level;
}

/** حركة مخزون: qty موقعة؛ يعيد {onHand} الجديد أو خطأ إن صار سالباً. */
export function applyStockMovement(item, qtyDelta) {
  const delta = Number(qtyDelta);
  if (!Number.isInteger(delta) || delta === 0) return { error: "الكمية يجب أن تكون عدداً صحيحاً غير صفر." };
  const onHand = (Number(item?.onHand) || 0) + delta;
  if (onHand < 0) return { error: "الحركة تجعل المخزون سالباً؛ راجع الكمية." };
  return { onHand };
}

export const ACCOUNTING_ACCOUNT_TYPES = {
  income: "دخل", expense: "مصروف", asset: "أصل", liability: "التزام"
};

/** شجرة حسابات جاهزة لدار نشر صغيرة، قابلة للتعديل من الكنترول. */
export const DEFAULT_ACCOUNTING_ACCOUNTS = [
  { code: "cash", name: "نقدية", type: "asset" },
  { code: "bank", name: "بنك / محفظة", type: "asset" },
  { code: "sales_paper", name: "مبيعات كتب ورقية", type: "income" },
  { code: "sales_subscriptions", name: "مبيعات اشتراكات SAAD", type: "income" },
  { code: "sales_accessories", name: "مبيعات إكسسوارات", type: "income" },
  { code: "shipping_collected", name: "شحن محصّل من العملاء", type: "income" },
  { code: "discounts", name: "خصومات وكوبونات", type: "expense" },
  { code: "printing", name: "طباعة وإنتاج", type: "expense" },
  { code: "shipping_paid", name: "شحن مدفوع", type: "expense" },
  { code: "salaries", name: "رواتب", type: "expense" },
  { code: "rent", name: "إيجار", type: "expense" },
  { code: "marketing", name: "تسويق ومعارض", type: "expense" },
  { code: "author_royalties", name: "عمولات مؤلفين", type: "expense" },
  { code: "misc", name: "مصروفات متنوعة", type: "expense" }
];

export function periodOf(dateStr) {
  const m = String(dateStr || "").match(/^(\d{4})-(\d{2})-\d{2}/);
  return m ? `${m[1]}-${m[2]}` : "";
}

export function validateAccountingEntry(data) {
  const errors = [];
  const d = data || {};
  if (!["income", "expense", "transfer"].includes(d.type)) errors.push("نوع القيد غير معروف.");
  if (!String(d.accountCode || "").trim()) errors.push("اختر حساب القيد.");
  const amount = Number(d.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.push("مبلغ القيد يجب أن يكون أكبر من صفر.");
  if (!periodOf(d.date)) errors.push("تاريخ القيد بصيغة YYYY-MM-DD إلزامي.");
  return errors;
}

/** ملخص قيود فترة: دخل ومصروف وصافٍ، بعملة واحدة لكل ملخص. */
export function summarizeEntries(entries) {
  let income = 0, expense = 0, count = 0;
  for (const e of entries || []) {
    const amount = Number(e?.amount) || 0;
    if (e?.type === "income") { income += amount; count++; }
    else if (e?.type === "expense") { expense += amount; count++; }
  }
  return { income, expense, net: income - expense, count };
}

/** مستحق مؤلف من مبيعات كتبه: نسبة مئوية من قيمة البيع. */
export function royaltyDue(salesAmount, royaltyPercent) {
  const sales = Number(salesAmount) || 0;
  const pct = Number(royaltyPercent) || 0;
  if (sales <= 0 || pct <= 0) return 0;
  return Math.round(sales * pct) / 100;
}

/* ============================================================================
 * 5. تصدير CSV آمن
 * ========================================================================== */
export function csvCell(value) {
  let s = String(value ?? "");
  // منع حقن صيغ جداول البيانات
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(rows) {
  return "\uFEFF" + (rows || []).map((r) => r.map(csvCell).join(",")).join("\r\n");
}

/* ============================================================================
 * 6. الدفع: عند الاستلام + إلكتروني (PayPal مقترحاً أساسياً)
 * التهيئة العامة فقط في settings/payments (يقرأها المتجر)؛ لا سرّ هنا أبداً:
 * مفتاح PayPal السرّي يعيش في بيئة الجسر وحده، والكنترول لا يراه ولا يحفظه.
 * ========================================================================== */
export const PAYMENT_PROVIDERS = {
  paypal: "PayPal (المقترح الأساسي: عالمي، بلا رسوم اشتراك، رسوم على العملية فقط)"
};

/** عملات يقبلها PayPal للتحصيل (مجموعة عملية؛ الجنيه/الريال ليست منها). */
export const PAYPAL_CURRENCIES = ["USD", "EUR", "GBP", "AUD", "CAD", "JPY", "CHF", "SEK", "NOK", "DKK", "PLN", "ILS", "MXN", "SGD", "HKD", "NZD", "PHP", "THB", "TWD", "BRL", "CZK", "HUF"];

export const DEFAULT_PAYMENT_SETTINGS = {
  provider: "paypal",
  environment: "sandbox", // sandbox | live — التجربة أولاً دائماً
  currency: "USD",        // عملة تحصيل PayPal؛ تحويل سعر المتجر مسؤولية الجسر
  appliesTo: { subscriptions: true, paperBooks: true },
  paypal: { clientId: "", merchantId: "", webhookId: "" } // معرّفات عامة فقط، فارغة حتى يهيئها أحمد
};

const cleanId = (v) => String(v ?? "").trim().replace(/\s+/g, "").slice(0, 200);

/**
 * تنقية تهيئة الدفع قبل الحفظ/العرض: حقول معروفة فقط، وأي حقل يشبه سرّاً
 * (secret/private/token/password) يُسقط مهما كان موضعه — لا أسرار في الكنترول.
 */
export function sanitizePaymentSettings(input) {
  const d = input && typeof input === "object" ? input : {};
  const p = d.paypal && typeof d.paypal === "object" ? d.paypal : {};
  const applies = d.appliesTo && typeof d.appliesTo === "object" ? d.appliesTo : {};
  return {
    provider: PAYMENT_PROVIDERS[d.provider] ? d.provider : "paypal",
    environment: d.environment === "live" ? "live" : "sandbox",
    currency: PAYPAL_CURRENCIES.includes(String(d.currency || "").toUpperCase())
      ? String(d.currency).toUpperCase() : "USD",
    appliesTo: {
      subscriptions: applies.subscriptions !== false,
      paperBooks: applies.paperBooks !== false
    },
    paypal: {
      clientId: cleanId(p.clientId),
      merchantId: cleanId(p.merchantId),
      webhookId: cleanId(p.webhookId)
    }
  };
}

/** ما ينقص الدفع الإلكتروني ليظهر للعميل فعلاً؛ فارغة = جاهز من جهة الكنترول. */
export function onlinePaymentMissing(settings) {
  const s = sanitizePaymentSettings(settings);
  const missing = [];
  if (!s.paypal.clientId) missing.push("PayPal Client ID (العام) في إعدادات المطور");
  if (!s.appliesTo.subscriptions && !s.appliesTo.paperBooks) {
    missing.push("اختيار نطاق التطبيق (الاشتراكات و/أو الكتب الورقية)");
  }
  // سرّ الجسر والتحقق من الـwebhook خارج الكنترول؛ يُذكران كشرط تشغيل لا كحقل
  missing.push("سرّ PayPal وWebhook في بيئة الجسر (خارج الكنترول)");
  return missing;
}

/** جاهزية العرض للعميل من جهة الإعدادات العامة (الجسر يفرض الباقي خادمياً). */
export function onlinePaymentReady(settings) {
  const s = sanitizePaymentSettings(settings);
  return Boolean(s.paypal.clientId) && (s.appliesTo.subscriptions || s.appliesTo.paperBooks);
}

/**
 * حالة وسيلتي الدفع جنباً لجنب كما يراها المتجر:
 * فعّالة = مفتاحها مفعّل، والإلكترونية تحتاج جاهزية التهيئة فوق المفتاح.
 */
export function paymentMethodsState(flags, settings) {
  const onlineOn = resolveFlag(flags, "payments.online");
  const ready = onlinePaymentReady(settings);
  return [
    { id: "cod", key: "payments.cod", label: "الدفع عند الاستلام",
      on: resolveFlag(flags, "payments.cod"), ready: true,
      effective: resolveFlag(flags, "payments.cod") },
    { id: "online", key: "payments.online", label: "الدفع الإلكتروني (PayPal)",
      on: onlineOn, ready, effective: onlineOn && ready }
  ];
}

/**
 * حارس إطفاء وسيلة دفع: لا يبقى المتجر بلا وسيلة فعّالة واحدة على الأقل.
 * يعيد رسالة خطأ عربية أو "" إن كان التبديل مسموحاً. التفعيل دائماً مسموح.
 */
export function paymentToggleError(flags, settings, key, on) {
  if (on) return "";
  if (key !== "payments.cod" && key !== "payments.online") return "";
  const nextFlags = { ...(flags || {}), [key]: { on: false } };
  const anyEffective = paymentMethodsState(nextFlags, settings).some((m) => m.effective);
  return anyEffective ? "" :
    "لا يمكن إطفاء آخر وسيلة دفع فعّالة؛ فعّل الوسيلة الأخرى واكمل تهيئتها أولاً.";
}

/* ============================================================================
 * 7. نظام الباقات المؤسسي: تجربة/ترقية/تجديد/إلغاء/حدود
 * ========================================================================== */
export const PACKAGE_TIERS = { basic: "أساسية", plus: "بلس", premium: "مميزة", family: "عائلية" };
export function validatePackage(p) {
  const e = [], d = p || {};
  if (!String(d.name || "").trim()) e.push("اسم الباقة إلزامي.");
  if (!Number.isInteger(d.durationDays) || d.durationDays < 1) e.push("المدة أيام صحيحة موجبة.");
  if (!(Number(d.price) > 0)) e.push("السعر موجب.");
  if (d.trialDays && (!Number.isInteger(d.trialDays) || d.trialDays < 0 || d.trialDays > 90)) e.push("التجربة 0–90 يوماً.");
  if (d.maxDevices && (d.maxDevices < 1 || d.maxDevices > 20)) e.push("الأجهزة 1–20.");
  if (d.maxDownloads && d.maxDownloads < 0) e.push("حد التنزيل لا يكون سالباً.");
  return e;
}
/** تاريخ انتهاء التجديد: يتراكم فوق المتبقي لا يضيع. */
export function renewalExpiry(currentExpiresAt, days, now = Date.now()) {
  const cur = currentExpiresAt ? new Date(currentExpiresAt).getTime() : 0;
  return new Date(Math.max(now, cur || 0) + days * 864e5).toISOString();
}
/** رصيد الترقية النسبي من الباقة الحالية. */
export function upgradeCredit(current, target, now = Date.now()) {
  if (!current?.expiresAt || !current?.price || !current?.durationDays) return 0;
  const left = Math.max(0, (new Date(current.expiresAt).getTime() - now) / 864e5);
  return Math.min(Number(target?.price || 0), Math.round((Number(current.price) * left / current.durationDays) * 100) / 100);
}
export function trialEligible(subscription, pkg) {
  return Number(pkg?.trialDays) > 0 && !subscription?.trialUsedAt && subscription?.status !== "active";
}

/**
 * صفوف عرض إعدادات الدفع/الشحن كما يرجعها الجسر للمطور فقط
 * (GET /admin/payments/config): حالة وقيم غير سرية فقط، لا أسرار أبداً.
 * سعر التحويل والشحن قيمتان صريحتان لا رقمان مخفيان.
 */
export function summarizeBridgePaymentsConfig(data) {
  const d = data && typeof data === "object" ? data : {};
  const yesNo = (v) => (v ? "مهيأ" : "غير مهيأ");
  return [
    { label: "مفتاح الدفع الإلكتروني (payments.online)", value: d.online ? "مفعّل" : "مطفأ — لا دفع عام حتى قرار أحمد" },
    { label: "بيئة PayPal في الجسر", value: d.mode === "live" ? "حية Live" : "تجربة Sandbox" },
    { label: "تهيئة PayPal كاملة في الجسر", value: yesNo(d.configured) },
    { label: "PayPal Client ID في بيئة الجسر", value: yesNo(d.clientIdConfigured) },
    { label: "PayPal Secret في بيئة الجسر", value: yesNo(d.clientSecretConfigured) },
    { label: "سر حساب خدمة Firebase في الجسر", value: yesNo(d.serviceAccountConfigured) },
    { label: "عملة المتجر الأساسية (من إدارة العملة)",
      value: d.storeCurrency ? `${d.storeCurrency}` : "EGP" },
    { label: "عملة تحصيل PayPal",
      value: d.paypalCurrency || d.currency?.methods?.paypal?.currency || "USD" },
    {
      label: "سعر تحويل PayPal (إعداد الكنترول يغلب؛ البيئة ابتدائية فقط)",
      value: d.fxConfigured && Number(d.fxRate ?? d.egpPerUsd) > 0
        ? `${Number(d.fxRate ?? d.egpPerUsd)} ${d.storeCurrency || "EGP"} مقابل وحدة ${d.paypalCurrency || "USD"}` +
          `${d.fxSource ? ` — ${d.fxSource}` : ""}${d.fxDate ? ` (${d.fxDate})` : ""}`
        : "غير مضبوط — لا دفع إلكتروني بدونه ولا تخمين"
    },
    {
      label: "رسم الشحن الثابت (بعملة المتجر)",
      value: d.shippingConfigured
        ? `${Number(d.shippingFlat ?? d.shippingFlatEgp) || 0} ${d.shippingCurrency || d.storeCurrency || "EGP"} للطلب الورقي`
        : "غير مضبوط — الشحن 0 صراحة حتى يضبطه المطور"
    }
  ];
}

/* حد أجهزة SAAD — نفس منطق الجسر: تجاوز المشترك ← حد الاشتراك ←
   الباقة ← العام (settings/runtime.defaultMaxDevices) ← 5. */
export function validDeviceLimit(v) {
  if (typeof v === "boolean" || v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : null;
}
export function resolveDeviceLimit(sub, pkg, runtime) {
  return validDeviceLimit(sub?.maxDevicesOverride)
    ?? validDeviceLimit(pkg?.maxDevices)
    ?? validDeviceLimit(sub?.maxDevices)
    ?? validDeviceLimit(runtime?.defaultMaxDevices)
    ?? 5;
}
export function classifyDevices(devices, limit) {
  const lim = validDeviceLimit(limit) ?? 5;
  const sorted = [...(Array.isArray(devices) ? devices : [])].sort((a, b) =>
    String(a?.firstSeenAt || a?.registeredAt || "").localeCompare(
      String(b?.firstSeenAt || b?.registeredAt || "")));
  let used = 0;
  return sorted.map((d) => {
    if (d?.revoked) return { ...d, deviceStatus: "revoked" };
    used += 1;
    return { ...d, deviceStatus: used <= lim ? "allowed" : "over" };
  });
}
