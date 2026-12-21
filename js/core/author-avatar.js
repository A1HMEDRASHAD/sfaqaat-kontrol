/**
 * صورة المؤلف وبانره الافتراضيان بهوية الدار (أحمر/كريمي/ذهبي):
 * صورة المكتبة والريشة المعتمدة من أحمد (2026-12-21) مستخرجة من صورته المدمجة —
 * بلا صورة مختلقة منسوبة لأحد. الحقيقي دائماً يكسب: avatarUrl/bannerUrl
 * من وثيقة المؤلف نفسها (مصدر واحد متزامن للمتجر والكنترول والتطبيق)،
 * والاستبدال من المؤلف/الإدارة يحذف القديم عبر مسار الرفع القائم.
 */
const FEMALE = new Set("فاطمة مريم خديجة عائشة زينب نور هدى سارة منى رنا دينا هبة آية آيات إسراء أسماء أمل إيمان بسمة تالا جنى حنين دانا ريم سلمى سمية شيماء صفاء عبير غادة فرح لمى لينا مايا مرام مروة ندى نسرين هالة هيا وفاء ياسمين منة ورد أيسل أروى أسمهان إلهام انتصار بشرى تغريد ثريا جميلة حصة خولة دلال رباب رشا رقية زهرة سحر سعاد سلوى سهى شذا شيرين صباح عزة عفاف علياء غيداء فدوى فريدة قمر كريمة لبنى لطيفة ليلى ماجدة محاسن مديحة ملك منال منيرة مهى ميساء نادية ناهد نجوى نرجس نسمة نهى هاجر هالة هيفاء وداد وردة وسام يسرى".split(" "));
const MALE = new Set("محمد أحمد علي عمر خالد حسن حسين إبراهيم يوسف كريم طارق سامي وليد رامي هاني ماجد ناصر فهد سعيد عبدالله عبد الرحمن مصطفى محمود عمرو عادل هشام وائل زياد باسم جمال رشاد مروان أيمن أشرف حاتم حسام حمزة خليل رائد زكريا سالم سفيان سليم شريف صالح صلاح طاهر عاصم عباس عبدالحليم عبدالعزيز عبدالقادر عبدالكريم عبداللطيف عبدالناصر عثمان عدنان عزت عصام عطية علاء عماد غسان فاروق فتحي فؤاد قاسم كمال مأمون مجدي محسن مختار مراد مسعد معتز معتصم ممدوح منذر منير مهدي موسى نادر نايف نبيل نجيب نزار نعمان هاشم هيثم وسام ياسر ياسين يحيى يزيد يعقوب يونس".split(" "));

export function inferGenderFromName(name) {
  const first = String(name || "").trim().split(/\s+/)[0]?.replace(/^ال/, "") || "";
  if (FEMALE.has(first)) return "female";
  if (MALE.has(first)) return "male";
  if (/(ة|اء|ى)$/.test(first) && first.length > 3) return "female";
  return "";
}

export const DEFAULT_AUTHOR_AVATAR = "./assets/author-default-avatar.svg";
export const DEFAULT_AUTHOR_BANNER = "./assets/author-default-banner.svg";

/** صورة البروفايل الافتراضية المعتمدة: ريشة ومحبرة وكتب. */
export function defaultAuthorAvatar() { return DEFAULT_AUTHOR_AVATAR; }

/** بانر المؤلف الافتراضي المعتمد: مكتبة الدار الدافئة. */
export function defaultAuthorBanner() { return DEFAULT_AUTHOR_BANNER; }

const safeImg = (v) => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  if (s.startsWith("https://")) {
    try { return new URL(s).protocol === "https:" ? s : ""; } catch { return ""; }
  }
  if (s.startsWith("data:image/svg+xml;charset=utf-8,") && !/%3Cscript/i.test(s)) return s;
  return "";
};

/** صورة المؤلف الحقيقية من وثيقته، وإلا الافتراضية المعتمدة. */
export function authorAvatarSrc(author) {
  return safeImg(author?.avatarUrl) || defaultAuthorAvatar();
}

/** بانر المؤلف الحقيقي من وثيقته، وإلا الافتراضي المعتمد. */
export function authorBannerSrc(author) {
  return safeImg(author?.bannerUrl) || defaultAuthorBanner();
}
