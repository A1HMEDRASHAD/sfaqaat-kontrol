/**
 * جنس المؤلف من الاسم + صورة افتراضية رسمة بلا ملامح (ذكر/أنثى)
 * وخلفية كتب متنوعة بحسب بذرة الاسم. قابلة للاستبدال بصورة حقيقية
 * من الكنترول/الإدارة، أو من المؤلف نفسه إن مُنح ملفه.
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

const PALETTES = [
  ["#7A1F1F", "#C62828", "#F2C14E", "#2E5E4E"], ["#1F3A5F", "#2E6EA6", "#E8B34B", "#7A1F1F"],
  ["#2E5E4E", "#4E9A51", "#F2C14E", "#5F2E7A"], ["#5F2E7A", "#8E44AD", "#F2C14E", "#1F3A5F"],
  ["#8A5A00", "#D4A017", "#7A1F1F", "#2E5E4E"], ["#263238", "#546E7A", "#E8B34B", "#C62828"]
];
function seedOf(s) { let h = 0; for (const c of String(s || "م")) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; }

/** رسمة بلا ملامح: ظل ذكر/أنثى أمام رف كتب ملونة، SVG كـ data URI. */
export function defaultAuthorAvatar(name, gender) {
  const g = ["male", "female"].includes(gender) ? gender : inferGenderFromName(name);
  const seed = seedOf(name);
  const pal = PALETTES[seed % PALETTES.length];
  let books = "";
  for (let i = 0; i < 9; i++) {
    const x = 6 + i * 22, h = 44 + ((seed >> i) % 26), c = pal[i % pal.length];
    books += `<rect x="${x}" y="${92 - h}" width="17" height="${h}" rx="3" fill="${c}"/><rect x="${x + 3}" y="${98 - h}" width="11" height="4" rx="2" fill="rgba(255,255,255,.55)"/>`;
  }
  const figure = g === "female"
    ? `<circle cx="100" cy="86" r="26" fill="#3B2A2A"/><path d="M74 86 a26 30 0 0 1 52 0 l6 44 q-32 12 -64 0 Z" fill="#3B2A2A"/><circle cx="100" cy="88" r="19" fill="#E8C39E"/><path d="M62 200 q6-52 38-52 q32 0 38 52 Z" fill="#8E2A3C"/>`
    : `<circle cx="100" cy="88" r="21" fill="#E8C39E"/><path d="M79 84 a21 21 0 0 1 42 0 l0-8 a21 14 0 0 0-42 0 Z" fill="#2B2323"/><path d="M58 200 q6-54 42-54 q36 0 42 54 Z" fill="#2E4A62"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#F7EFE3"/>${books}<rect y="92" width="200" height="7" fill="#6D4C2F"/>${figure}</svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
export function authorAvatarSrc(author) {
  return author?.avatarUrl || defaultAuthorAvatar(author?.name, author?.gender);
}
