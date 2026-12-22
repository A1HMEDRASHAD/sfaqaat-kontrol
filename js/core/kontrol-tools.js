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
