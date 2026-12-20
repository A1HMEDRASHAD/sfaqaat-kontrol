/**
 * عقل مساعد الكنترول (أمر أحمد 2026-12-16): يفهم السؤال بأي صيغة
 * (فصحى/عامية/اسم مختلف عن المكتوب) ويدلّ على الإعداد الصحيح،
 * وينفّذ التنقل وتبديل الميزات ضمن صلاحية السائل فقط.
 * ملف نقي بلا DOM/Firebase ليُختبر بـ node.
 *
 * قاعدة عدم التسريب: المداخل خارج صلاحية السائل لا تظهر في أي سياق
 * يُرسل للنموذج، ولا تُسمّى في الرد؛ الرد واحد عام.
 */

export function normalizeAr(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[إأآا]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, " ")
    .replace(/\s+/g, " ").trim();
}

const STOP = new Set("كيف وين اين من ما هو هي في على الى عن ان او و يا لو ابغى ابي اريد عايز عاوز ممكن اقدر اسوي اعمل افعل اغير اضبط اعدل اشوف اشاهد افتح روح ودني خذني دلني علمني شرح اشرح ليه ليش متى هل عندي يوجد فيه".split(" "));
export function tokens(s) {
  return normalizeAr(s).split(" ").filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => t.replace(/^(ال|و|ب|ل|ف)/, ""));
}

/** مداخل المعرفة: route = تبويبة الكنترول، perm = صلاحية لازمة (null=للكل)، devOnly للمطور. */
export const KB = [
  { route: "home", title: "نظرة عامة", perm: null, syn: "الرئيسيه لوحه المؤشرات الاداء ملخص اليوم احصائيات البدايه", how: "من «الرئيسية ← نظرة عامة» ترى مؤشرات الأداء وآخر العمليات." },
  { route: "books", title: "الكتب", perm: "books", syn: "كتاب اصدار غلاف سعر مخزون ورقي رقمي ملف pdf epub نشر اخفاء حذف اضافه كتاب تعديل كتاب", how: "من «المحتوى ← الكتب»: إضافة/تعديل كتاب وغلافه وسعره وملفه الرقمي، ونشره أو إخفاؤه، وتحديد جماعي للنشر والحذف." },
  { route: "categories", title: "الأقسام والفروع", perm: "books", syn: "قسم فرع تصنيف فئه روايات شعر ترتيب المكتبة تصنيف الكتب", how: "من «المحتوى ← الأقسام والفروع» تنشئ الأقسام وفروعها، وزر «تصنيف كل الكتب» يعيد تصنيف الكتالوج." },
  { route: "authors", title: "المؤلفون", perm: "authors", syn: "مؤلف كاتب شاعر ربط حساب توثيق شاره مقتطف اقتباس كاتب", how: "من «المحتوى ← المؤلفون»: ملفات الكتّاب وربط حساباتهم وتوثيقهم ومقتطفاتهم، وزر إصلاح ربط المؤلفين." },
  { route: "accessories", title: "الإكسسوارات", perm: "books", syn: "فاصل فواصل منتجات ادبيه اكسسوار", how: "من «المحتوى ← الإكسسوارات» تدير فواصل الكتب والمنتجات الأدبية كالكتب تماماً." },
  { route: "contracts", title: "التعاقدات", perm: "contracts.view", syn: "عقد تعاقد توقيع كاتب جديد نشر تعاقد", how: "من «المحتوى ← التعاقدات» تنشر تعاقداً ببطاقة فاخرة مرتبطة بالكتاب والكاتب مع معاينة حية." },
  { route: "orders", title: "الطلبات والفواتير", perm: "orders", syn: "طلب فاتوره شحن توصيل حاله الطلب ايصال تحويل استرداد الغاء عميل اشترى", how: "من «المبيعات ← الطلبات»: حالات الطلبات وفواتير PDF وإيصالات التحويل وتغيير الحالة." },
  { route: "subscriptions", title: "الاشتراكات والباقات", perm: "subscriptions", syn: "اشتراك vip باقه saad اعتماد رفض ايصال مشترك تجديد بنك دفع", how: "من «المبيعات ← الاشتراكات»: اعتماد/رفض طلبات الاشتراك وتعديل الباقات ووسائل الدفع." },
  { route: "customer-updates", title: "مركز تحديثات العملاء", perm: "notifications.view", syn: "رساله عميل بريد واتساب اشعار قالب تحديث حاله ارسال للزبون", how: "من «المبيعات ← تحديثات العملاء»: قوالب مؤسسية وإرسال بريد وواتساب معاً وسجل إرسال." },
  { route: "coupons", title: "العروض والكوبونات", perm: "coupons", syn: "كوبون خصم عرض باكج باقه كتب تخفيض كود", how: "من «المبيعات ← العروض والكوبونات» تنشئ كوبونات الخصم وباكجات الكتب." },
  { route: "events", title: "الفعاليات", perm: "events", syn: "معرض ندوه مسابقه فعاليه حدث", how: "من «المبيعات ← الفعاليات» تنشر المعارض والندوات والمسابقات." },
  { route: "distribution", title: "نقاط التوزيع", perm: "events", syn: "مكتبه موزع نقطه بيع خريطه مدينه", how: "من «المبيعات ← نقاط التوزيع» تدير المكتبات المعتمدة ومواقعها." },
  { route: "settings", title: "الإعدادات", perm: null, admin: true, syn: "واتساب رقم تواصل صفحات رسميه اقسام المتجر اظهار قسم اخفاء قسم هويه", how: "من «النظام ← الإعدادات»: رقم الواتساب والأقسام الظاهرة في المتجر والصفحات الرسمية." },
  { route: "team", title: "الفريق والدعم", perm: "support", syn: "تذكره دعم رد عميل تقييم تعليق رقابه سجل نشاط", how: "من «النظام ← الفريق والدعم»: تذاكر الدعم والتقييمات وسجل الرقابة." },
  { route: "internal", title: "النظام الداخلي", perm: "employees.view", syn: "مخزون محاسبه موظف راتب رواتب جرد قيود دخل مصروف توظيف تعيين حضور غياب اجازه مهام تقارير", how: "من «النظام ← النظام الداخلي»: المخزون والمحاسبة والموظفون، كل وحدة بمفتاحها وصلاحيتها." },
  { route: "app-notifications", title: "إشعارات تطبيق SAAD", perm: "app.notify", syn: "اشعار تطبيق saad fcm ارسال عام مستخدمين صوره رابط سجل كتاب جديد", how: "من «النظام ← إشعارات SAAD»: إرسال عام لكل مستخدمي التطبيق بصورة ورابط، وحالة FCM وسجل الإرسال. لمن مُنح app.notify صراحةً أو المطور فقط، وليست من افتراضي إدارة الدار." },
  { route: "features", title: "مفاتيح الميزات", perm: null, devOnly: true, syn: "ميزه مفتاح اخفاء اظهار تشغيل ايقاف وحده", how: "من «النظام ← الميزات» تبدّل أي ميزة كبيرة بضغطة زر، للمطور وحده." },
  { route: "access", title: "الصلاحيات", perm: null, devOnly: true, syn: "صلاحيه منح موظف دخول بريد ايقاف سحب دور مدير", how: "من «النظام ← الصلاحيات» تمنح الدخول بالبريد بصلاحية لكل فعل مع إيقاف فوري، للمطور وحده." },
  { route: "dev-studio", title: "استوديو المطور", perm: null, devOnly: true, syn: "هويه الوان شعار زجاجي فهرسه خزنه ملفات r2 apk تطبيق نشر نسخه", how: "من «النظام ← استوديو المطور»: الهوية والألوان والفهرسة وخزنة الملفات ونشر APK." },
  { route: "settings-center", title: "الإعدادات والمساعد", perm: null, syn: "مساعد عبارات اقتباسات مي راوي شخصيه معاينه رابط صوره مشاركه og assistant", how: "من «النظام ← الإعدادات والمساعد»: المساعد والعبارات، واختيار مساعدك مي أو راوي، وصورة معاينة الرابط للمطور وحده." }
];

/** معرفة المتجر العام مدمجة مع معرفة الكنترول، ومفلترة بالصلاحية نفسها.
 * قاعدة صارمة: الزائر العام يُوجَّه إلى المتجر فقط، ولا يُوجَّه أبداً إلى الكنترول. */
export const STORE_KB = [
  { scope: "store", route: null, storePath: "/", title: "المتجر العام وتصفح الكتب", perm: null, syn: "زائر متجر موقع عام تصفح كتب ورقي رقمي مكتبة شراء سلة", how: "الزائر يتصفح ويشتري من المتجر العام https://safaqatkitabiya.com فقط؛ لا يُوجَّه الزائر أبداً إلى الكنترول." },
  { scope: "store", route: null, storePath: "/", title: "حساب العميل وتسجيل الدخول بالمتجر", perm: null, syn: "حساب عميل تسجيل دخول زائر بريد موثق شراء حسابي", how: "الشراء في المتجر يتطلب حساباً موثقاً؛ الزائر يسجل ويدخل من المتجر العام https://safaqatkitabiya.com ، ولا علاقة له بالكنترول." },
  { scope: "store", route: null, storePath: "/", title: "طلبات العميل والفاتورة بالمتجر", perm: "orders", syn: "عميل طلب فاتوره تتبع شحن توصيل زائر اشترى", how: "العميل يتابع طلبه وفاتورته من حسابه في المتجر العام، وتصله التحديثات بالبريد والواتساب؛ إدارة الطلب داخلياً من «المبيعات ← الطلبات» للموظف المصرح فقط." },
  { scope: "store", route: null, storePath: "/", title: "اشتراك SAAD وتطبيق القراءة", perm: "subscriptions", syn: "saad تطبيق قراءه اشتراك vip زائر عميل رقمي", how: "الزائر يشترك ويقرأ عبر المتجر العام وتطبيق SAAD؛ اعتماد الاشتراك داخلياً من «المبيعات ← الاشتراكات» للموظف المصرح فقط، ولا يُوجَّه الزائر إلى الكنترول." },
  { scope: "store", route: null, storePath: "/", title: "المؤلفون والعبارات بالمتجر", perm: "authors", syn: "مؤلف كاتب عبارات اقتباسات مقتطف زائر متجر", how: "الزائر يرى المؤلفين والعبارات المتداولة في المتجر العام؛ نشر مقتطف موثق داخلياً من «النظام ← الإعدادات والمساعد» للمصرح فقط." },
  { scope: "store", route: null, storePath: "/", title: "الدعم والتواصل للزائر", perm: "support", syn: "دعم تواصل واتساب زائر عميل مساعده متجر", how: "الزائر يتواصل عبر قنوات المتجر العام الرسمية وواتساب الدعم المنشور فيه؛ لا يُعطى الزائر رابط الكنترول أبداً." }
];
export const ALL_KB = [...KB, ...STORE_KB];
export const PUBLIC_GUARD_REPLY = "الزائر العام يُوجَّه إلى المتجر العام https://safaqatkitabiya.com فقط، ولا يُوجَّه أبداً إلى الكنترول أو لوحة الإدارة.";
export function directsPublicToKontrol(question) {
  const q = normalizeAr(question);
  return /(زاير|زائر|عميل|جمهور|الناس|العام)/.test(q) && /(كنترول|لوحه التحكم|الاداره)/.test(q);
}

export function entryAllowed(e, access, can) {
  if (!access || access.role === "denied" || access.role === "guest") return false;
  if (access.role === "developer") return true;
  if (e.devOnly) return false;
  if (e.admin) return access.role === "admin";
  if (!e.perm) return true;
  return typeof can === "function" && can(e.perm);
}

function score(qTokens, e) {
  const hay = new Set(tokens(`${e.title} ${e.syn}`));
  let s = 0;
  for (const t of qTokens) {
    if (hay.has(t)) s += 3;
    else for (const h of hay) if (h.length > 3 && (h.startsWith(t) || t.startsWith(h))) { s += 1; break; }
  }
  return s;
}

/** أفضل مدخل مسموح + هل وُجد تطابق ممنوع (دون تسميته). */
export function matchKnowledge(question, access, can) {
  const qt = tokens(question);
  const ranked = ALL_KB.map((e) => ({ e, s: score(qt, e) })).filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  const allowed = ranked.find((x) => entryAllowed(x.e, access, can));
  return { best: allowed?.e || null, bestScore: allowed?.s || 0,
           forbiddenHit: Boolean(!allowed && ranked[0] && !entryAllowed(ranked[0].e, access, can) && ranked[0].s >= 1) };
}

const ON_WORDS = "شغل فعل اظهر افتح ولع شغلي فعلي اظهري";
const OFF_WORDS = "طفي عطل اخفي اوقف اقفل اطفي عطلي اخفي اوقفي";
/** نية تبديل ميزة: يعيد {key,on} أو null. المطابقة على عنوان الميزة ومرادفات بسيطة. */
export function featureIntent(question, catalog) {
  const q = normalizeAr(question);
  const qt = new Set(tokens(question));
  const on = ON_WORDS.split(" ").some((w) => qt.has(w));
  const off = OFF_WORDS.split(" ").some((w) => qt.has(w));
  if (on === off) return null;
  let best = null, bestS = 0;
  for (const f of catalog || []) {
    const s = score([...qt], { title: f.label, syn: f.desc || "" });
    if (s > bestS) { bestS = s; best = f; }
  }
  return best && bestS >= 3 ? { key: best.key, label: best.label, on } : null;
}

export function wantsNavigation(question) {
  return /(ودني|خذني|روح|افتح|دلني|وين|اين|مكان|صفحه|قسم)/.test(normalizeAr(question));
}

/** تحية بحسب الدور والجنس من بيانات التوظيف/المنح. */
export function greeting(access, persona = "mai") {
  const f = access?.gender === "female";
  const name = String(access?.displayName || "").split(" ")[0];
  let title;
  if (access?.role === "developer") title = f ? "يا مطوّرة" : "يا مطوّر";
  else if (access?.role === "admin") title = access?.gender ? (f ? "يا مديرة" : "يا مدير") : "يا إدارة الدار";
  else title = access?.gender ? (f ? "يا موظفة" : "يا موظف") : "يا زميلنا في الدار";
  const who = persona === "rawi" ? "راوي" : "مي";
  return `كيف حالك ${title}${name ? ` ${name}` : ""}؟ أنا ${who}، مساعدك في الكنترول والمتجر، اسألني عن أي شيء: إعداد، كتاب، طلب، أو سؤال عام، وأساعدك مباشرة.`;
}

/** سياق النموذج: المسموح فقط، بلا أي ذكر لما خارج الصلاحية. */
export function aiContext(access, can, persona = "mai") {
  const allowed = ALL_KB.filter((e) => entryAllowed(e, access, can));
  const kontrol = allowed.filter((e) => e.scope !== "store").map((e) => `- ${e.title}: ${e.how}`);
  const store = allowed.filter((e) => e.scope === "store").map((e) => `- ${e.title}: ${e.how}`);
  const who = persona === "rawi" ? "راوي" : "مي";
  return [
    `أنت ${who}، وكيل ذكي داخل مشروع دار صفقات كتابية، ابتلعت المشروع كله: الكنترول والمتجر والكتب والطلبات. افهم بأي لهجة وتجاوب طبيعياً، وأجب عن العام والكتابة والتخطيط أيضاً. دلّ على مكان الإعداد وخطواته من السياق، ولا ترد «خارج صلاحيتك» على كل شيء.`,
    "قاعدة صارمة: لا توجّه الزائر العام أو العميل أبداً إلى الكنترول أو لوحة الإدارة؛ الزائر يُوجَّه إلى المتجر العام https://safaqatkitabiya.com فقط.",
    `دور السائل: ${access?.roleLabel || access?.role || ""}. لا تذكر ولا تؤكد وجود قسم غير مذكور في القائمتين، لكن إن سُئلت عنه فاشرح بلطف أن هذا الجزء يحتاج إدارة/صلاحية واعرض بديلاً مسموحاً أو خطوة تالية، ولا تكشف بيانات غيرك أو أسراراً.`,
    "أقسام الكنترول المتاحة للسائل:", ...kontrol,
    "معرفة المتجر العام المتاحة للسائل:", ...store
  ].join("\n").slice(0, 4500);
}
