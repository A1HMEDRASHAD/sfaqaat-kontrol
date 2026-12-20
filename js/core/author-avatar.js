/**
 * صورة المؤلف وبانره الافتراضيان بهوية الدار (أحمر/كريمي/ذهبي):
 * مشهد مكتبة طبيعي مرسوم SVG — رفوف كتب ونافذة مقوسة وضوء دافئ —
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

const SPINES = ["#A3243A", "#C4324B", "#2E5E4E", "#1F3A5F", "#B8860B", "#5F2E7A", "#7A4A21", "#33691E"];
function seedOf(s) { let h = 0; for (const c of String(s || "م")) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; }
const uri = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

function shelfRow(x, y, w, seed, bookH = 34, minW = 8) {
  let out = "", cx = x, i = 0;
  while (cx < x + w - 10) {
    const bw = minW + ((seed >> (i % 12)) % 7);
    const bh = bookH - ((seed >> ((i + 3) % 12)) % 9);
    const c = SPINES[(seed + i * 3) % SPINES.length];
    out += `<rect x="${cx}" y="${y - bh}" width="${bw}" height="${bh}" rx="2" fill="${c}"/>` +
      `<rect x="${cx + 2}" y="${y - bh + 5}" width="${Math.max(3, bw - 4)}" height="3" rx="1.5" fill="rgba(255,240,200,.75)"/>`;
    cx += bw + 2; i++;
  }
  return out + `<rect x="${x - 4}" y="${y}" width="${w + 8}" height="6" rx="3" fill="#5D3A1F"/>`;
}

/** أفاتار افتراضي أنيق: قارئ/قارئة بلا ملامح أمام رف مكتبة، إطار ذهبي وريشة الدار. */
export function defaultAuthorAvatar(name, gender) {
  const g = ["male", "female"].includes(gender) ? gender : inferGenderFromName(name);
  const seed = seedOf(name);
  const figure = g === "female"
    ? `<path d="M100 62c-17 0-27 13-27 30 0 20 6 34 10 44l34 0c4-10 10-24 10-44 0-17-10-30-27-30Z" fill="#4A2C2A"/>
       <circle cx="100" cy="92" r="17" fill="#EFC39B"/>
       <path d="M58 200c4-38 22-56 42-56s38 18 42 56Z" fill="#8E2A3C"/>
       <path d="M84 152h32l-16 20Z" fill="#F7EFE3"/>`
    : `<circle cx="100" cy="90" r="19" fill="#EFC39B"/>
       <path d="M81 88c0-13 8-21 19-21s19 8 19 21c-6-7-12-10-19-10s-13 3-19 10Z" fill="#2B2323"/>
       <path d="M56 200c4-40 23-58 44-58s40 18 44 58Z" fill="#37474F"/>
       <path d="M86 150h28l-14 22Z" fill="#F7EFE3"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FBF3E4"/><stop offset="1" stop-color="#F3DFC2"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".38" r=".55">
      <stop offset="0" stop-color="rgba(255,214,140,.85)"/><stop offset="1" stop-color="rgba(255,214,140,0)"/></radialGradient></defs>
    <rect width="200" height="200" fill="url(#bg)"/>
    ${shelfRow(10, 62, 180, seed, 40)}${shelfRow(10, 112, 62, seed >> 2, 36)}${shelfRow(128, 112, 62, seed >> 4, 36)}
    <rect width="200" height="200" fill="url(#glow)"/>
    ${figure}
    <path d="M128 168c14-16 26-24 40-27-3 15-12 28-27 38l-9 5 4-10Z" fill="#C4324B" opacity=".92"/>
    <circle cx="100" cy="100" r="97" fill="none" stroke="#D4A017" stroke-width="5"/>
    <circle cx="100" cy="100" r="90" fill="none" stroke="rgba(196,50,75,.35)" stroke-width="2"/>
  </svg>`;
  return uri(svg);
}

/** بانر افتراضي لكل المؤلفين: مكتبة دافئة بنافذة مقوسة ورفوف ومصابيح بهوية الدار. */
export function defaultAuthorBanner(name) {
  const seed = seedOf(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 360" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7A2A24"/><stop offset=".62" stop-color="#5C1F1F"/><stop offset="1" stop-color="#3B2323"/></linearGradient>
      <linearGradient id="win" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#FFE9B8"/><stop offset="1" stop-color="#F2C14E"/></linearGradient>
      <radialGradient id="lamp" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="rgba(255,220,150,.9)"/><stop offset="1" stop-color="rgba(255,220,150,0)"/></radialGradient>
    </defs>
    <rect width="1200" height="360" fill="url(#wall)"/>
    <path d="M470 330V150a130 130 0 0 1 260 0v180Z" fill="url(#win)" opacity=".95"/>
    <path d="M470 330V150a130 130 0 0 1 260 0v180" fill="none" stroke="#D4A017" stroke-width="10"/>
    <path d="M600 24v306M470 190h260" stroke="rgba(93,58,31,.55)" stroke-width="7"/>
    <circle cx="600" cy="118" r="34" fill="#FFF7E0" opacity=".9"/>
    ${shelfRow(36, 118, 380, seed, 74, 20)}${shelfRow(36, 216, 380, seed >> 3, 74, 20)}${shelfRow(36, 314, 380, seed >> 5, 74, 20)}
    ${shelfRow(784, 118, 380, seed >> 2, 74, 20)}${shelfRow(784, 216, 380, seed >> 4, 74, 20)}${shelfRow(784, 314, 380, seed >> 6, 74, 20)}
    <g stroke="#2B1B12" stroke-width="4"><path d="M250 0v54M950 0v54"/></g>
    <circle cx="250" cy="86" r="72" fill="url(#lamp)"/><circle cx="950" cy="86" r="72" fill="url(#lamp)"/>
    <path d="M222 58h56l-10 34h-36Z" fill="#A3243A"/><path d="M922 58h56l-10 34h-36Z" fill="#A3243A"/>
    <ellipse cx="600" cy="346" rx="330" ry="26" fill="#A3243A" opacity=".55"/>
    <g><circle cx="600" cy="262" r="40" fill="#C4324B" stroke="#F2C14E" stroke-width="5"/>
    <text x="600" y="280" text-anchor="middle" font-family="serif" font-size="52" font-weight="bold" fill="#FFF7E0">ص</text></g>
    <rect y="330" width="1200" height="30" fill="#2B1B12"/>
  </svg>`;
  return uri(svg);
}

const safeImg = (v) => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  if (/^https:\/\//i.test(s)) return s;
  if (s.startsWith("data:image/svg+xml;charset=utf-8,") && !/%3Cscript|<script|on[a-z]+\s*=/i.test(s)) return s;
  return "";
};

/** صورة المؤلف الحقيقية من وثيقته، وإلا الافتراضية الأنيقة. */
export function authorAvatarSrc(author) {
  return safeImg(author?.avatarUrl) || defaultAuthorAvatar(author?.name, author?.gender);
}

/** بانر المؤلف الحقيقي من وثيقته، وإلا بانر المكتبة الافتراضي. */
export function authorBannerSrc(author) {
  return safeImg(author?.bannerUrl) || defaultAuthorBanner(author?.name);
}
