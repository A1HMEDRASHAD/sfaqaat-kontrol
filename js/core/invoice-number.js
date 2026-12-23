/* رقم الفاتورة الموحد على مستوى المشروع كاملًا — أمر أحمد 2026-12-23.
 * مصدر واحد: الرقم المخزّن invoiceNumber الذي يولّده الجسر عند إنشاء
 * الطلب (INV-YYYYMMDD-XXXXXXXXXX) ويظهر في فاتورة البريد. كل سطح
 * (متجر/كنترول/واتساب/PDF) يعرض هذا الرقم نفسه لا رقم الطلب/التذكرة.
 * الطلبات القديمة بلا رقم مخزّن: اشتقاق حتمي مطابق لاشتقاق الجسر
 * حرفيًا حتى لا يظهر رقمان مختلفان لنفس الفاتورة حسب المسار. */

function createdDatePart(v) {
  if (!v) return "00000000";
  if (typeof v === "string") {
    const d = v.slice(0, 10).replace(/-/g, "");
    return /^\d{8}$/.test(d) ? d : "00000000";
  }
  let ms = NaN;
  if (v instanceof Date) ms = v.getTime();
  else if (typeof v.toDate === "function") ms = v.toDate().getTime();
  else if (typeof v.toMillis === "function") ms = v.toMillis();
  else if (typeof v.seconds === "number") ms = v.seconds * 1000;
  else if (typeof v === "number" && v > 0) ms = v < 1e12 ? v * 1000 : v;
  if (!Number.isFinite(ms)) return "00000000";
  return new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
}

export function invoiceNumberOf(order, id) {
  const code = String(order?.orderNumber || order?.ticketCode || id || "").replace(/^#/, "");
  const stored = String(order?.invoiceNumber || "").replace(/^#/, "").trim();
  if (stored && stored !== code) return stored;
  const date = createdDatePart(order?.createdAt);
  let h = 2166136261;
  for (const ch of String(id || code)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return `INV-${date}-${h.toString(16).toUpperCase().padStart(8, "0")}`;
}

/* كل الأكواد التي يجب أن يجد البحث/اللصق بها السجل نفسه:
 * رقم الفاتورة الموحد أولًا، ثم رقم الطلب/التذكرة القديم، ثم المعرّف. */
export function invoiceCodesOf(order, id) {
  return [...new Set([
    invoiceNumberOf(order, id),
    String(order?.orderNumber || "").replace(/^#/, ""),
    String(order?.ticketCode || "").replace(/^#/, ""),
    String(id || "")
  ].filter(Boolean))];
}
