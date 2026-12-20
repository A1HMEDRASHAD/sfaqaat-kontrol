import {
  db,
  collection,
  getDocs,
  doc,
  getDoc,
  setDoc,
  query,
  orderBy,
  limit,
  serverTimestamp,
  getFreshIdToken
} from "../core/firebase-client.js";
import { BRIDGE_BASE_URL } from "../core/bridge-client.js";
import { can, isDeveloper, getAccessState, logAudit } from "../core/permissions.js";
import { flag, hiddenFeatureBanner } from "../core/features.js";
import { AppStore } from "../core/store.js";
import {
  escapeHtml,
  safeUrl,
  showToast,
  confirmAction,
  refreshIcons,
  formatDateArabic,
  formatCurrency,
  normalizeWhatsAppNumber
} from "../core/ui.js";

/**
 * مركز تحديثات عملاء دار صفقات كتابية.
 *
 * عقد الجسر (ثابت، لا يُخترع غيره هنا إلا تنزيل PDF الاختياري):
 *   GET  /notifications/status | /notifications/templates | /notifications/log?limit=100
 *   PUT  /notifications/templates {templates} | /notifications/settings {settings}
 *   GET/PUT /notifications/provider-config | POST /notifications/provider-config/test (للمطور فقط)
 *   POST /notifications/send | /notifications/retry | /notifications/test
 *   POST /notifications/event (notifyOrderEvent) | /invoices/email
 *   GET /notifications/internal-alerts | PUT .../recipients | POST .../test|retry|ack
 *   POST /notifications/manual-log (تسجيل واتساب يدوي اختياري)
 *
 * صدق النتائج: sent تعني أُرسل، وqueued_provider تعني محفوظ في طابور
 * المزود ولم يُرسل بعد، وfailed تعني فشل. لا تُعرض أي حالة بغير معناها.
 * واتساب يدوي بالكامل بقرار أحمد: زر لكل تحديث/حالة يفتح wa.me برقم
 * العميل والنص المؤسسي جاهزاً والموظف يضغط إرسال؛ لا API ولا ربط،
 * والتسجيل اليدوي اختياري بحالة manual_sent/manual_opened بصدق.
 * الفاتورة والتحديثات محفوظة في حساب العميل وتُرسل بريداً في الوقت نفسه؛
 * عند نفاد حصة البريد تبقى في الطابور ومحفوظة عنده.
 */

const TEMPLATE_KEYS = [
  "order_confirmed", "payment_received", "invoice_issued", "preparing",
  "shipped", "delivered", "delayed", "cancelled", "refunded",
  "subscription_activated", "subscription_renewed", "subscription_expiring",
  "general"
];

const TEMPLATE_LABELS = {
  order_confirmed: "تأكيد الطلب",
  payment_received: "استلام الدفع",
  invoice_issued: "إصدار الفاتورة",
  preparing: "قيد التجهيز",
  shipped: "تم الشحن",
  delivered: "تم التسليم",
  delayed: "تأخر الطلب",
  cancelled: "إلغاء الطلب",
  refunded: "استرداد المبلغ",
  subscription_activated: "تفعيل الاشتراك",
  subscription_renewed: "تجديد الاشتراك",
  subscription_expiring: "اقتراب انتهاء الاشتراك",
  general: "رسالة عامة"
};

/** قوالب احتياطية محلية تظهر إن تعذر جلب قوالب الجسر، وتُستبدل بها فور وصولها. */
const FALLBACK_TEMPLATES = {
  order_confirmed: { label: TEMPLATE_LABELS.order_confirmed, subject: "تأكيد طلبكم {{orderNumber}} — {{storeName}}", body: "أهلاً {{name}}،\n\nيسرّ {{storeName}} تأكيد استلام طلبكم رقم {{orderNumber}} بقيمة {{total}}، وحالته الآن: {{status}}.\n\nسنوافيكم بكل تحديث على طلبكم أولاً بأول. شكراً لثقتكم بنا." },
  payment_received: { label: TEMPLATE_LABELS.payment_received, subject: "تم استلام دفعتكم — {{orderNumber}}", body: "أهلاً {{name}}،\n\nنؤكد استلام دفعتكم عن الطلب رقم {{orderNumber}} بقيمة {{total}}.\n\nشكراً لتعاملكم مع {{storeName}}." },
  invoice_issued: { label: TEMPLATE_LABELS.invoice_issued, subject: "فاتورتكم {{invoiceNumber}} — {{storeName}}", body: "أهلاً {{name}}،\n\nصدرت فاتورتكم رقم {{invoiceNumber}} عن الطلب {{orderNumber}} بقيمة {{total}}، وتجدون نسختها مرفقة بهذه الرسالة إن وُجدت.\n\n{{storeName}}" },
  preparing: { label: TEMPLATE_LABELS.preparing, subject: "طلبكم {{orderNumber}} قيد التجهيز", body: "أهلاً {{name}}،\n\nطلبكم رقم {{orderNumber}} قيد التجهيز والتغليف الآن، وسنعلمكم فور خروجه للتوصيل.\n\n{{storeName}}" },
  shipped: { label: TEMPLATE_LABELS.shipped, subject: "طلبكم {{orderNumber}} خرج للتوصيل", body: "أهلاً {{name}}،\n\nخرج طلبكم رقم {{orderNumber}} للتوصيل. رقم التتبع: {{trackingNumber}}\nرابط المتابعة: {{trackingUrl}}\n\n{{storeName}}" },
  delivered: { label: TEMPLATE_LABELS.delivered, subject: "تم تسليم طلبكم {{orderNumber}}", body: "أهلاً {{name}}،\n\nتم تسليم طلبكم رقم {{orderNumber}} بنجاح. نتمنى أن تنال إصداراتنا إعجابكم، ويسعدنا خدمتكم دائماً.\n\n{{storeName}}" },
  delayed: { label: TEMPLATE_LABELS.delayed, subject: "اعتذار عن تأخر طلبكم {{orderNumber}}", body: "أهلاً {{name}}،\n\nنعتذر عن تأخر طلبكم رقم {{orderNumber}} عن الموعد المعتاد، ونعمل على إيصاله إليكم في أقرب وقت. سنوافيكم بالتحديث فور توفره.\n\n{{storeName}}" },
  cancelled: { label: TEMPLATE_LABELS.cancelled, subject: "إلغاء الطلب {{orderNumber}}", body: "أهلاً {{name}}،\n\nتم إلغاء طلبكم رقم {{orderNumber}}. إن كنتم قد دفعتم قيمته فسيُعالج الاسترداد وفق سياسة الدار، وسنعلمكم عند اكتماله.\n\n{{storeName}}" },
  refunded: { label: TEMPLATE_LABELS.refunded, subject: "تم استرداد مبلغ الطلب {{orderNumber}}", body: "أهلاً {{name}}،\n\nتم استرداد مبلغ {{total}} عن الطلب رقم {{orderNumber}} إلى وسيلة الدفع الأصلية. قد يستغرق ظهوره في حسابكم بضعة أيام عمل بحسب جهتكم المصرفية.\n\n{{storeName}}" },
  subscription_activated: { label: TEMPLATE_LABELS.subscription_activated, subject: "تم تفعيل اشتراككم — {{storeName}}", body: "أهلاً {{name}}،\n\nتم تفعيل اشتراككم في باقة {{packageName}} على البريد {{email}}، وينتهي في {{expiresAt}}.\n\nقراءة ممتعة مع {{storeName}}." },
  subscription_renewed: { label: TEMPLATE_LABELS.subscription_renewed, subject: "تم تجديد اشتراككم — {{storeName}}", body: "أهلاً {{name}}،\n\nتم تجديد اشتراككم في باقة {{packageName}}، وموعد انتهائه الجديد {{expiresAt}}.\n\nشكراً لاستمراركم مع {{storeName}}." },
  subscription_expiring: { label: TEMPLATE_LABELS.subscription_expiring, subject: "اشتراككم يقترب من الانتهاء — {{storeName}}", body: "أهلاً {{name}}،\n\nنذكّركم بأن اشتراككم في باقة {{packageName}} ينتهي في {{expiresAt}}. يمكنكم التجديد من حسابكم في أي وقت لمواصلة القراءة دون انقطاع.\n\n{{storeName}}" },
  general: { label: TEMPLATE_LABELS.general, subject: "رسالة من {{storeName}}", body: "أهلاً {{name}}،\n\n" }
};

const ORDER_STATUS = {
  pending_whatsapp: { label: "بانتظار تأكيد واتساب", cls: "badge-warning" },
  pending_verification: { label: "بانتظار مراجعة الإيصال", cls: "badge-warning" },
  pending: { label: "جديد", cls: "badge-warning" },
  confirmed: { label: "تم التأكيد", cls: "badge-info" },
  preparing: { label: "قيد التجهيز والتغليف", cls: "badge-brand" },
  shipped: { label: "خرج للتوصيل", cls: "badge-info" },
  delivered: { label: "تم التسليم", cls: "badge-success" },
  activated: { label: "تم التفعيل", cls: "badge-success" },
  active: { label: "نشط", cls: "badge-success" },
  expired: { label: "منتهي", cls: "badge-warning" },
  delayed: { label: "متأخر", cls: "badge-warning" },
  cancelled: { label: "ملغي", cls: "badge-danger" },
  rejected: { label: "مرفوض", cls: "badge-danger" },
  refunded: { label: "مسترد", cls: "badge-neutral" }
};

const PAYMENT_STATUS = {
  paid: { label: "مدفوع", cls: "badge-success" },
  unpaid: { label: "غير مدفوع", cls: "badge-warning" },
  pending: { label: "الدفع قيد المعالجة", cls: "badge-warning" },
  cod: { label: "الدفع عند الاستلام", cls: "badge-info" },
  refunded: { label: "مسترد", cls: "badge-neutral" },
  failed: { label: "فشل الدفع", cls: "badge-danger" }
};

const SEND_STATUS = {
  sent: { label: "أُرسل", cls: "badge-success", icon: "check-circle-2" },
  queued_provider: { label: "في طابور المزود — لم يُرسل بعد", cls: "badge-warning", icon: "clock" },
  queued: { label: "في الطابور — لم يُرسل بعد", cls: "badge-warning", icon: "clock" },
  saved: { label: "محفوظ في حساب العميل", cls: "badge-info", icon: "save" },
  manual_sent: { label: "أُرسل يدوياً بواتساب (أكّد الموظف)", cls: "badge-success", icon: "message-circle" },
  manual_opened: { label: "فُتح واتساب يدوياً — لم يُؤكَّد الإرسال", cls: "badge-warning", icon: "message-circle" },
  skipped: { label: "تُخطي", cls: "badge-neutral", icon: "skip-forward" },
  failed: { label: "فشل الإرسال", cls: "badge-danger", icon: "alert-octagon" }
};

const CHANNEL_LABELS = { email: "البريد الإلكتروني", whatsapp: "واتساب", whatsapp_manual: "واتساب يدوي" };
const CHANNEL_ICONS = { email: "mail", whatsapp: "message-circle", whatsapp_manual: "message-circle" };
const KIND_LABELS = { order: "طلب", subscription: "اشتراك", customer: "عميل", invoice: "فاتورة", internal_alert: "تنبيه داخلي" };
const INTERNAL_EVENT_LABELS = {
  new_order: "طلب جديد", payment_confirmed: "دفع مؤكد",
  new_subscription: "اشتراك جديد", test: "اختبار تنبيه داخلي"
};
const EMAIL_PROVIDER_NAMES = { resend: "Resend", brevo: "Brevo", mailjet: "Mailjet", mail_webhook: "Webhook", none: "لا مزود" };
const OFFICIAL_SUPPORT_EMAIL = "info@safaqatkitabiya.com";
const EMAIL_LOGO_URL = "https://api.safaqatkitabiya.com/email/safaqat-logo.jpg";
const EMAIL_BRAND_NAME = "دار صفقات كتابية للنشر والتوزيع";
/* معاينة البريد بهوية الدار كما ستصل: ترويسة كريمية بالشعار الرسمي + تذييل رسمي */
function brandedEmailPreview(subjectId, bodyId, subject, body) {
  return `<div class="cu-email-preview">
    <div class="cu-email-head">
      <img src="${EMAIL_LOGO_URL}" alt="${EMAIL_BRAND_NAME}" loading="lazy" />
      <strong>${EMAIL_BRAND_NAME}</strong>
      <small>من: ${EMAIL_BRAND_NAME} &lt;${OFFICIAL_SUPPORT_EMAIL}&gt;</small>
    </div>
    <div class="cu-email-rule"></div>
    <div class="cu-preview-subject" id="${subjectId}">${escapeHtml(subject)}</div>
    <div class="cu-preview-body" id="${bodyId}">${escapeHtml(body)}</div>
    <div class="cu-email-foot">${EMAIL_BRAND_NAME} · <span class="ltr-text">${OFFICIAL_SUPPORT_EMAIL}</span> · safaqatkitabiya.com</div>
  </div>`;
}
const CURRENCY_LABELS = { EGP: "جنيه مصري", SAR: "ر.س", USD: "دولار أمريكي", YER: "ريال يمني", AED: "درهم إماراتي" };
function currencyCodeOf(raw) {
  const c = String(raw?.currency || raw?.currencyCode || "").trim().toUpperCase();
  if (CURRENCY_LABELS[c]) return c;
  if (/جنيه|EGP/i.test(c)) return "EGP";
  if (/ر\.س|ريال سعودي|SAR/i.test(c)) return "SAR";
  return "EGP"; // عملة طلبات الدار الفعلية في الجسر
}
function currencyLabel(code) { return CURRENCY_LABELS[code] || code || CURRENCY_LABELS.EGP; }
function invoiceNumberOf(raw, code, id) {
  const stored = String(raw?.invoiceNumber || "").replace(/^#/, "").trim();
  if (stored && stored !== code) return stored;
  const date = String(raw?.createdAt || "").slice(0, 10).replace(/-/g, "") || "00000000";
  let h = 2166136261;
  for (const ch of String(id || code)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return `INV-${date}-${h.toString(16).toUpperCase().padStart(8, "0")}`;
}
function subscriptionEndOf(o) {
  const direct = pick(o.expiresAt, o.subscriptionExpiresAt, o.subscriptionEnd, o.endDate, o.subscription?.expiresAt, o.subscription?.endDate);
  if (direct) return direct;
  let days = Math.floor(Number(o.durationDays || o.package?.durationDays || 0));
  if (!(days > 0)) {
    const name = String(o.packageName || o.package?.name || "");
    if (/سنو|سنة|عام/.test(name)) days = 365;
    else if (/شهر/.test(name)) days = 30;
    else if (/أسبوع|اسبوع/.test(name)) days = 7;
    else { const m = name.match(/(\d+)\s*يوم/); if (m) days = Number(m[1]); }
  }
  const base = tsMillis(pick(o.subscriptionActivatedAt, o.activatedAt, o.approvedAt, o.paidAt, o.createdAt));
  return days > 0 && base ? new Date(base + days * 864e5).toISOString() : "";
}
const KIND_ICONS = { order: "receipt", subscription: "crown", customer: "user-round" };

const PREF_FIELDS = [
  { key: "email", label: "تحديثات بالبريد الإلكتروني" },
  { key: "whatsapp", label: "تحديثات بواتساب" },
  { key: "orderUpdates", label: "تحديثات الطلبات والشحن" },
  { key: "subscriptionUpdates", label: "تحديثات الاشتراك والتجديد" },
  { key: "offers", label: "العروض والإصدارات الجديدة" }
];

const state = {
  tab: "send", // send | templates | settings | log
  entries: [],
  usersByUid: new Map(),
  usersByEmail: new Map(),
  loaded: false,
  loadError: "",
  search: "",
  kindFilter: "all",
  statusFilter: "all",
  selectedKey: "",
  bulkKeys: new Set(),
  templateKey: "general",
  templates: null,
  templatesError: "",
  composer: { subject: "", body: "", channels: { email: true, whatsapp: false }, attachInvoice: true, dirty: false },
  lastResults: null,
  sending: false,
  status: null,
  statusError: "",
  settingsDraft: null,
  tplEditKey: "order_confirmed",
  tplDraft: null,
  log: null,
  logError: "",
  logSearch: "",
  internalAlerts: null,
  internalAlertsError: "",
  iaDraft: null
};

/* ==========================================================================
 * أدوات الجسر (bridge-client لا يصدّر authorizedFetch، فنبنيها هنا بالتوكن)
 * ======================================================================== */

async function bridgeFetch(path, { method = "GET", body = null } = {}) {
  const token = await getFreshIdToken();
  if (!token) throw new Error("انتهت جلسة الدخول، يرجى إعادة تسجيل الدخول.");
  const response = await fetch(`${BRIDGE_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    throw new Error(data.message || data.error || `فشل الاتصال بالجسر (${response.status}).`);
  }
  return data;
}

/**
 * إشعار تلقائي عند تغيير حالة طلب/اشتراك. صامت تماماً: لا يرمي ولا يعطّل
 * حفظ الحالة، ويحترم مفتاح «التحديثات التلقائية» إن كان مطفأً.
 */
export async function notifyOrderEvent(kind, orderId, event) {
  try {
    if (!kind || !orderId || !event) return false;
    if (!flag("notifications.auto")) return false;
    await bridgeFetch("/notifications/event", {
      method: "POST",
      // بريد فقط: واتساب يدوي من أزرار المركز، لا إرسال API تلقائي
      body: { kind, orderId: String(orderId), event: String(event), channels: ["email"] }
    });
    return true;
  } catch (_) {
    return false;
  }
}

/* ==========================================================================
 * تطبيع البيانات: orders / subscription_orders / users إلى مدخل موحّد
 * ======================================================================== */

function pick(...values) {
  for (const v of values) {
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return "";
}

function tsMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  const t = Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
}

function normalizeOrder(o) {
  const code = String(pick(o.orderNumber, o.invoiceNumber, `SFQ-${String(o.id).slice(0, 10)}`)).replace(/^#/, "");
  return {
    key: `order:${o.id}`,
    kind: "order",
    id: o.id,
    code,
    name: pick(o.customer?.name, o.customerName, o.name, "عميل"),
    email: pick(o.userEmail, o.customer?.email, o.email),
    phone: pick(o.customer?.phone, o.customerPhone, o.phone),
    address: pick(o.location?.address, o.customer?.address, o.address),
    uid: pick(o.userId, o.uid, o.customer?.uid, o.customerUid),
    status: pick(o.status, "pending"),
    paymentStatus: pick(o.paymentStatus, o.payment?.status, o.paymentState),
    paymentMethod: pick(o.paymentMethodName, o.paymentMethod, o.payment?.method, o.paymentMode), paymentMode: pick(o.paymentMode), paypalTxn: pick(o.paypalCaptureId, o.paymentId, o.paypalOrderId),
    invoiceNumber: invoiceNumberOf(o, code, o.id),
    currency: currencyCodeOf(o),
    invoiceStatus: pick(o.invoiceStatus, o.invoice?.status),
    total: o.total ?? o.grandTotal ?? 0,
    itemsCount: (o.items || []).reduce((s, i) => s + (Number(i.qty) || 1), 0),
    trackingNumber: pick(o.trackingNumber, o.tracking?.number, o.adminNote),
    trackingUrl: safeUrl(pick(o.trackingUrl, o.tracking?.url, o.orderUrl)),
    createdAt: o.createdAt,
    raw: o
  };
}

function normalizeSubscription(o) {
  const code = String(pick(o.ticketCode, o.orderNumber, o.invoiceNumber, `SFQ-SUB-${String(o.id).slice(0, 8)}`)).replace(/^#/, "");
  return {
    key: `subscription:${o.id}`,
    kind: "subscription",
    id: o.id,
    code,
    name: pick(o.customerName, o.customer?.name, o.name, "عميل"),
    email: pick(o.targetEmail, o.userEmail, o.customer?.email, o.email),
    phone: pick(o.customerPhone, o.customer?.phone, o.phone),
    address: pick(o.customer?.address, o.address),
    uid: pick(o.userId, o.uid, o.customer?.uid),
    status: pick(o.status, "pending_verification"),
    paymentStatus: pick(o.paymentStatus, o.payment?.status),
    paymentMethod: pick(o.paymentMethodName, o.paymentMethod, o.paymentMode), paymentMode: pick(o.paymentMode), paypalTxn: pick(o.paypalCaptureId, o.paymentId, o.paypalOrderId),
    invoiceNumber: invoiceNumberOf(o, code, o.id),
    currency: currencyCodeOf(o),
    invoiceStatus: pick(o.invoiceStatus),
    total: o.total ?? o.amount ?? 0,
    packageName: pick(o.packageName, o.package?.name),
    durationDays: o.durationDays,
    expiresAt: subscriptionEndOf(o),
    trackingNumber: "",
    trackingUrl: safeUrl(pick(o.orderUrl)),
    createdAt: o.createdAt,
    raw: o
  };
}

function normalizeUser(u) {
  const email = pick(u.email, u.userEmail);
  return {
    key: `customer:${u.id}`,
    kind: "customer",
    id: u.id,
    code: email || u.id,
    name: pick(u.displayName, u.name, u.fullName, email, "عميل"),
    email,
    phone: pick(u.phone, u.phoneNumber, u.whatsapp),
    address: pick(u.address, u.location?.address),
    uid: u.id,
    status: pick(u.status, "active"),
    paymentStatus: "",
    paymentMethod: "",
    invoiceNumber: "",
    invoiceStatus: "",
    total: 0,
    createdAt: pick(u.createdAt, u.registeredAt),
    raw: u
  };
}

async function loadEntries(force = false) {
  if (state.loaded && !force) return;
  const [ordersSnap, subsSnap, usersSnap] = await Promise.all([
    getDocs(query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(200)))
      .catch(() => getDocs(query(collection(db, "orders"), limit(200)))).catch(() => null),
    getDocs(query(collection(db, "subscription_orders"), orderBy("createdAt", "desc"), limit(200)))
      .catch(() => getDocs(query(collection(db, "subscription_orders"), limit(200)))).catch(() => null),
    getDocs(query(collection(db, "users"), limit(200))).catch(() => null)
  ]);

  state.usersByUid = new Map();
  state.usersByEmail = new Map();
  const users = (usersSnap?.docs || []).map((d) => ({ id: d.id, ...d.data() }));
  for (const u of users) {
    state.usersByUid.set(u.id, u);
    const email = String(pick(u.email, u.userEmail)).toLowerCase().trim();
    if (email) state.usersByEmail.set(email, u);
  }

  const orders = (ordersSnap?.docs || []).map((d) => normalizeOrder({ id: d.id, ...d.data() }));
  const subs = (subsSnap?.docs || []).map((d) => normalizeSubscription({ id: d.id, ...d.data() }));

  // إثراء الطلب/الاشتراك ببيانات التسجيل وتفضيلات العميل إن وُجد حسابه
  for (const e of [...orders, ...subs]) {
    const user = (e.uid && state.usersByUid.get(e.uid)) ||
      state.usersByEmail.get(String(e.email || "").toLowerCase().trim());
    if (user) {
      e.uid = e.uid || user.id;
      e.name = e.name === "عميل" ? pick(user.displayName, user.name, e.name) : e.name;
      e.phone = e.phone || pick(user.phone, user.phoneNumber, user.whatsapp);
      e.address = e.address || pick(user.address, user.location?.address);
      e.userDoc = user;
    }
  }

  const linkedUids = new Set([...orders, ...subs].map((e) => e.uid).filter(Boolean));
  const linkedEmails = new Set([...orders, ...subs].map((e) => String(e.email || "").toLowerCase().trim()).filter(Boolean));
  const standaloneUsers = users
    .filter((u) => !linkedUids.has(u.id) && !linkedEmails.has(String(pick(u.email, u.userEmail)).toLowerCase().trim()))
    .map(normalizeUser);
  for (const e of standaloneUsers) e.userDoc = e.raw;

  state.entries = [...orders, ...subs, ...standaloneUsers]
    .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  state.loadError = (!ordersSnap && !subsSnap)
    ? "تعذر تحميل الطلبات والاشتراكات؛ تحقق من الصلاحيات أو الاتصال ثم حدّث."
    : "";
  state.loaded = true;
}

async function loadTemplates(force = false) {
  if (state.templates && !force) return;
  try {
    const data = await bridgeFetch("/notifications/templates");
    const remote = data.templates || {};
    state.templates = {};
    for (const key of TEMPLATE_KEYS) {
      const t = remote[key] || {};
      state.templates[key] = {
        label: pick(t.label, TEMPLATE_LABELS[key]),
        subject: pick(t.subject, FALLBACK_TEMPLATES[key].subject).replaceAll("support@safaqatkitabiya.com", OFFICIAL_SUPPORT_EMAIL),
        body: pick(t.body, FALLBACK_TEMPLATES[key].body).replaceAll("support@safaqatkitabiya.com", OFFICIAL_SUPPORT_EMAIL)
      };
    }
    // قوالب إضافية من الجسر غير المعروفة محلياً تُحفظ كما هي عند الحفظ
    for (const [key, t] of Object.entries(remote)) {
      if (!state.templates[key]) state.templates[key] = { label: pick(t.label, key), subject: String(t.subject || "").replaceAll("support@safaqatkitabiya.com", OFFICIAL_SUPPORT_EMAIL), body: String(t.body || "").replaceAll("support@safaqatkitabiya.com", OFFICIAL_SUPPORT_EMAIL) };
    }
    state.templatesError = "";
  } catch (err) {
    state.templates = structuredClone(FALLBACK_TEMPLATES);
    state.templatesError = `تعذر جلب قوالب الجسر (${err.message})؛ تُعرض القوالب الاحتياطية المحلية، والإرسال يستخدم النص المحرر أدناه كما هو.`;
  }
}

async function loadStatus(force = false) {
  if (state.status && !force) return;
  try {
    const rawStatus = await bridgeFetch("/notifications/status");
    state.status = { ...rawStatus, email: rawStatus.email || rawStatus.providers?.email || {}, whatsapp: rawStatus.whatsapp || rawStatus.providers?.whatsapp || {} };
    state.statusError = "";
  } catch (err) {
    state.status = null;
    state.statusError = `تعذر جلب حالة مزودي الإشعارات من الجسر (${err.message}).`;
  }
}

/* ==========================================================================
 * متغيرات القوالب والمعاينة المحلية
 * ======================================================================== */

function storeBaseUrl() {
  const fromSettings = safeUrl(AppStore.publicSettings?.appLinks?.webBaseUrl);
  return (fromSettings || "https://safaqatkitabiya.com").replace(/\/$/, "");
}

function orderLink(entry) {
  if (entry.trackingUrl) return entry.trackingUrl;
  if (entry.kind === "customer") return storeBaseUrl();
  return `${storeBaseUrl()}/?order=${encodeURIComponent(entry.code)}`;
}

function templateVars(entry) {
  const currency = entry?.currency || currencyCodeOf(entry?.raw || {});
  const st = ORDER_STATUS[entry?.status] || { label: entry?.status || "" };
  const trackingUrl = entry ? orderLink(entry) : "";
  const subscriptionEnd = entry?.expiresAt ? formatDateArabic(entry.expiresAt) : "";
  return {
    name: entry?.name || "",
    customerName: entry?.name || "",
    customerEmail: entry?.email || "",
    supportEmail: OFFICIAL_SUPPORT_EMAIL,
    subscriptionEnd,
    email: entry?.email || "",
    phone: entry?.phone || "",
    orderNumber: entry?.code || "",
    invoiceNumber: entry?.invoiceNumber || entry?.code || "",
    total: entry ? formatCurrency(entry.total || 0, currencyLabel(currency)) : "",
    currency,
    status: st.label,
    packageName: entry?.packageName || "",
    expiresAt: subscriptionEnd,
    subscriptionEndLine: subscriptionEnd ? `ينتهي اشتراككم بتاريخ: ${subscriptionEnd}.` : "",
    paymentStatus: PAYMENT_STATUS[entry?.paymentStatus]?.label || entry?.paymentStatus || "",
    orderId: entry?.id || "",
    storeUrl: storeBaseUrl(),
    trackingNumber: entry?.trackingNumber || "",
    trackingUrl,
    trackingLine: entry?.trackingUrl ? `رابط تتبع الشحنة: ${entry.trackingUrl}` : "",
    orderUrl: trackingUrl,
    date: entry?.createdAt ? formatDateArabic(entry.createdAt) : "",
    storeName: AppStore.labels?.siteName || "دار صفقات كتابية للنشر والتوزيع"
  };
}

/** يستبدل {{var}} و{var}؛ المجهول يُحذف فلا يصل العميل حرفياً أبداً. */
function substitute(text, vars) {
  return String(text || "")
    .replaceAll("support@safaqatkitabiya.com", OFFICIAL_SUPPORT_EMAIL)
    .replace(/\{\{?\s*([a-zA-Z]+)\s*\}?\}\}?/g, (whole, key) =>
      Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key] ?? "") : "")
    .replace(/\n{3,}/g, "\n\n").trim();
}

function unknownVars(text, vars) {
  const found = new Set();
  String(text || "").replace(/\{\{?\s*([a-zA-Z]+)\s*\}?\}\}?/g, (whole, key) => {
    if (!Object.prototype.hasOwnProperty.call(vars, key)) found.add(key);
    return whole;
  });
  return [...found];
}

/* واتساب يدوي محسّن: نص مؤسسي جاهز ببيانات الطلب والفاتورة لكل حالة */
const MANUAL_WA_KEYS = {
  order: ["order_confirmed", "payment_received", "invoice_issued", "preparing",
    "shipped", "delivered", "delayed", "cancelled", "refunded", "general"],
  subscription: ["subscription_activated", "subscription_renewed", "subscription_expiring",
    "payment_received", "invoice_issued", "cancelled", "refunded", "general"],
  customer: ["general"]
};

function manualWaText(entry, templateKey) {
  const tpl = state.templates?.[templateKey] || FALLBACK_TEMPLATES[templateKey] || FALLBACK_TEMPLATES.general;
  const vars = templateVars(entry);
  let text = substitute(tpl.body, vars);
  const extra = [];
  if (entry.kind !== "customer") {
    if (vars.invoiceNumber && !text.includes(vars.invoiceNumber)) {
      extra.push(`رقم الفاتورة: ${vars.invoiceNumber}`);
    }
    if (vars.orderNumber && !text.includes(vars.orderNumber)) {
      extra.push(`رقم الطلب: ${vars.orderNumber}`);
    }
    if (vars.total && !text.includes(vars.total)) extra.push(`الإجمالي: ${vars.total}`);
  }
  if (!text.includes(OFFICIAL_SUPPORT_EMAIL)) {
    extra.push(`لأي استفسار: ${OFFICIAL_SUPPORT_EMAIL} — ${vars.storeName}`);
  }
  if (extra.length) text = `${text}\n\n${extra.join("\n")}`;
  return text.slice(0, 4000);
}

async function openManualWhatsApp(entry, templateKey, customText = "") {
  const waDigits = normalizeWhatsAppNumber(entry.phone || "");
  if (!waDigits) return showToast("لا رقم جوال صالح للعميل لفتح واتساب.", "warning");
  const text = (customText || manualWaText(entry, templateKey)).slice(0, 4000);
  // الفتح مباشرة من نقرة الموظف؛ هو من يضغط إرسال داخل واتساب بنفسه
  window.open(`https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  if (entry.kind === "customer") {
    showToast("فُتح واتساب بالنص الجاهز؛ أرسله بنفسك من رقمك.", "info", 6000);
    return;
  }
  const recordSent = await confirmAction({
    title: "تسجيل واتساب اليدوي (اختياري)",
    message: `فُتح واتساب ${entry.name} بنص «${TEMPLATE_LABELS[templateKey] || templateKey}» جاهزاً. بعد أن تضغط إرسال داخل واتساب، هل نسجّل ذلك في سجل المركز وحساب العميل كإرسال يدوي مؤكد منك؟`
  });
  let confirmedSent = null;
  if (recordSent) confirmedSent = true;
  else {
    const recordOpened = await confirmAction({
      title: "تسجيل الفتح فقط؟",
      message: "نسجّل أنك فتحت واتساب فقط دون تأكيد إرسال؟ (إلغاء = لا تسجيل إطلاقاً)"
    });
    if (recordOpened) confirmedSent = false;
  }
  if (confirmedSent === null) {
    showToast("لم يُسجَّل شيء؛ الإرسال اليدوي بيدك داخل واتساب.", "info", 6000);
    return;
  }
  try {
    const data = await bridgeFetch("/notifications/manual-log", {
      method: "POST",
      body: {
        kind: entry.kind, orderId: entry.id, templateKey,
        customBody: text, confirmedSent, idempotencyKey: idempotencyKey()
      }
    });
    state.log = null;
    await logAudit("manual_whatsapp", entry.kind, entry.id,
      `واتساب يدوي ${templateKey} لطلب ${entry.code}: ${data.status}`);
    showToast(data.message || "سُجّل واتساب اليدوي في السجل.", "success", 6000);
  } catch (err) {
    showToast(`فُتح واتساب لكن تعذر التسجيل: ${err.message || err}`, "warning", 8000);
  }
}

function selectedEntry() {
  return state.entries.find((e) => e.key === state.selectedKey) || null;
}

function resetComposerFromTemplate() {
  const entry = selectedEntry();
  const tpl = state.templates?.[state.templateKey] || FALLBACK_TEMPLATES[state.templateKey];
  const vars = templateVars(entry);
  state.composer.subject = substitute(tpl.subject, vars);
  state.composer.body = substitute(tpl.body, vars);
  state.composer.dirty = false;
  state.lastResults = null;
}

function statusBadge(status) {
  const meta = ORDER_STATUS[status] || { label: status || "جديد", cls: "badge-neutral" };
  return `<span class="badge ${meta.cls}">${escapeHtml(meta.label)}</span>`;
}

function sendStatusBadge(status) {
  const meta = SEND_STATUS[status] || { label: status || "غير معروف", cls: "badge-neutral", icon: "help-circle" };
  return `<span class="badge ${meta.cls}"><i data-lucide="${meta.icon}"></i>${escapeHtml(meta.label)}</span>`;
}

function providerNote(channel) {
  if (!state.status) return "";
  const configured = channel === "email" ? state.status.email?.configured : state.status.whatsapp?.configured;
  if (configured === true) return "";
  if (configured === false) return "المزود غير مهيأ بعد؛ ستُحفظ الرسالة في الطابور ولن تُرسل حتى تكتمل التهيئة.";
  return "";
}

function canSendChannel(channel) {
  return can(channel === "email" ? "notifications.send_email" : "notifications.send_whatsapp");
}

function bulkFlagOn() {
  // مصدر واحد: حالة الجسر إن وصلت، وإلا مفتاح الكنترول (افتراضيه مطفأ)
  const remote = state.status?.flags?.["notifications.bulk"];
  return typeof remote === "boolean" ? remote : flag("notifications.bulk");
}
function bulkAllowed() {
  return can("notifications.bulk") && bulkFlagOn();
}

function idempotencyKey() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `cu-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg, "success");
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    ta.remove();
    showToast(ok ? successMsg : "تعذر النسخ التلقائي؛ انسخ الرابط يدوياً من المعاينة.", ok ? "success" : "warning");
  }
}

/* ==========================================================================
 * الهيكل والتبويبات
 * ======================================================================== */

export async function render(container, ctx = {}) {
  ctx.restoreMainDock?.();
  if (!can("notifications.view")) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>مركز تحديثات العملاء يحتاج صلاحية «عرض المركز والعملاء».</p></div>`;
    refreshIcons(container);
    return;
  }
  if (!flag("kontrol.customer_updates") && !isDeveloper()) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="bell-off"></i><p>مركز تحديثات العملاء مخفي حالياً بمفتاح الميزة.</p></div>`;
    refreshIcons(container);
    return;
  }

  container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="loader-circle"></i><p>جارٍ تحميل العملاء والطلبات والاشتراكات...</p></div>`;
  refreshIcons(container);

  await Promise.all([loadEntries(Boolean(ctx.forceReload)), loadTemplates(), loadStatus()]);

  if (ctx.focusId) {
    const found = state.entries.find((e) => e.id === ctx.focusId);
    if (found) state.selectedKey = found.key;
  }
  if (!selectedEntry() && state.entries.length) {
    state.selectedKey = (state.entries.find((e) => e.kind !== "customer") || state.entries[0]).key;
  }
  // القنوات الافتراضية من إعدادات الجسر (بريد+واتساب معاً ما لم تُغيَّر)
  const defaults = state.status?.settings?.defaultChannels;
  if (Array.isArray(defaults) && defaults.length && !state.defaultsApplied) {
    state.composer.channels = { email: defaults.includes("email"), whatsapp: false }; // واتساب يدوي فقط
    state.defaultsApplied = true;
  }
  // قالب افتراضي يناسب نوع المحدد، ما لم يحرر المستخدم النص
  if (!state.composer.dirty) {
    const entry = selectedEntry();
    if (entry?.kind === "subscription" && !state.templateKey.startsWith("subscription")) state.templateKey = "subscription_activated";
    if (entry?.kind === "order" && state.templateKey.startsWith("subscription")) state.templateKey = "order_confirmed";
    resetComposerFromTemplate();
  }
  renderShell(container, ctx);
}

function visibleTabs() {
  const tabs = [{ key: "send", label: "الإرسال", icon: "send" }];
  if (can("notifications.alerts_view")) {
    const unresolved = Number(state.status?.internalAlerts?.unresolved || 0);
    tabs.push({ key: "alerts", label: unresolved ? `التنبيهات الداخلية (${unresolved})` : "التنبيهات الداخلية", icon: "bell-ring" });
  }
  if (can("notifications.templates")) tabs.push({ key: "templates", label: "القوالب", icon: "layout-template" });
  if (can("notifications.settings")) tabs.push({ key: "settings", label: "الإعدادات التلقائية", icon: "settings-2" });
  if (can("notifications.log")) tabs.push({ key: "log", label: "السجل والإحصاءات", icon: "scroll-text" });
  return tabs;
}

function renderShell(container, ctx) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.(`
    <button type="button" class="btn btn-ghost btn-sm" id="cu-btn-refresh">
      <i data-lucide="refresh-cw"></i><span>تحديث</span>
    </button>
  `);
  document.getElementById("cu-btn-refresh")?.addEventListener("click", async () => {
    state.loaded = false;
    state.templates = null;
    state.status = null;
    state.log = null;
    state.internalAlerts = null;
    state.iaDraft = null;
    await render(container, { ...ctx, forceReload: true });
    showToast("تم تحديث بيانات مركز التحديثات.", "info");
  });

  const tabs = visibleTabs();
  if (!tabs.some((t) => t.key === state.tab)) state.tab = "send";

  container.innerHTML = `
    ${hiddenFeatureBanner("kontrol.customer_updates")}
    ${state.loadError ? `<div class="alert-box alert-warning">${escapeHtml(state.loadError)}</div>` : ""}
    <div class="filter-pills-row cu-tabs" role="tablist">
      ${tabs.map((t) => `
        <button type="button" role="tab" class="filter-pill ${state.tab === t.key ? "active" : ""}" data-cu-tab="${t.key}">
          <i data-lucide="${t.icon}"></i> ${escapeHtml(t.label)}
        </button>`).join("")}
    </div>
    <div id="cu-tab-body"></div>
  `;

  container.querySelectorAll("[data-cu-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.getAttribute("data-cu-tab");
      renderShell(container, ctx);
    });
  });

  const body = container.querySelector("#cu-tab-body");
  if (state.tab === "alerts") renderInternalAlertsTab(body, container, ctx);
  else if (state.tab === "templates") renderTemplatesTab(body, container, ctx);
  else if (state.tab === "settings") renderSettingsTab(body, container, ctx);
  else if (state.tab === "log") renderLogTab(body, container, ctx);
  else renderSendTab(body, container, ctx);
  refreshIcons(container);
}

/* ==========================================================================
 * تبويب الإرسال: قائمة + تفاصيل + محرر
 * ======================================================================== */

function filteredEntries() {
  const q = state.search.trim().toLowerCase();
  return state.entries.filter((e) => {
    if (state.kindFilter !== "all" && e.kind !== state.kindFilter) return false;
    if (state.statusFilter !== "all" && e.status !== state.statusFilter) return false;
    if (!q) return true;
    return `${e.code} ${e.name} ${e.email} ${e.phone} ${e.invoiceNumber} ${e.packageName || ""}`
      .toLowerCase().includes(q);
  });
}

function renderSendTab(body, container, ctx) {
  const currency = currencyLabel(currencyCodeOf({}));
  const list = filteredEntries();
  const statuses = [...new Set(state.entries.map((e) => e.status).filter(Boolean))];
  const counts = {
    all: state.entries.length,
    order: state.entries.filter((e) => e.kind === "order").length,
    subscription: state.entries.filter((e) => e.kind === "subscription").length,
    customer: state.entries.filter((e) => e.kind === "customer").length
  };
  const bulkCount = [...state.bulkKeys].filter((k) => state.entries.some((e) => e.key === k && e.kind !== "customer")).length;

  body.innerHTML = `
    ${state.templatesError ? `<div class="alert-box alert-warning">${escapeHtml(state.templatesError)}</div>` : ""}
    ${state.statusError ? `<div class="alert-box alert-warning">${escapeHtml(state.statusError)} الإرسال قد يُحفظ في الطابور حتى يعود الجسر.</div>` : ""}
    <div class="cu-layout">
      <section class="cu-list-col">
        <div class="glass-card section-card cu-filters">
          <input type="search" id="cu-search" class="form-control"
            placeholder="بحث بالاسم أو البريد أو الجوال أو رقم الطلب/الفاتورة..."
            value="${escapeHtml(state.search)}" />
          <div class="filter-pills-row">
            ${[["all", `الكل (${counts.all})`], ["order", `طلبات (${counts.order})`], ["subscription", `اشتراكات (${counts.subscription})`], ["customer", `عملاء (${counts.customer})`]]
              .map(([k, label]) => `<button type="button" class="filter-pill ${state.kindFilter === k ? "active" : ""}" data-cu-kind="${k}">${label}</button>`).join("")}
          </div>
          <select id="cu-status-filter" class="form-control" aria-label="تصفية بالحالة">
            <option value="all" ${state.statusFilter === "all" ? "selected" : ""}>كل الحالات</option>
            ${statuses.map((s) => `<option value="${escapeHtml(s)}" ${state.statusFilter === s ? "selected" : ""}>${escapeHtml(ORDER_STATUS[s]?.label || s)}</option>`).join("")}
          </select>
          ${`<p class="form-hint">الإرسال الجماعي: <strong>${bulkFlagOn() ? "مفعّل بمفتاحه" : "مطفأ (وهو الافتراضي)"}</strong>${bulkFlagOn() && !can("notifications.bulk") ? " — لكن حسابك بلا صلاحيته" : bulkAllowed() ? " — حدّد طلبات/اشتراكات بمربعات الاختيار ثم أرسل من لوحة التحرير" : ""}.</p>`}
        </div>
        ${list.length === 0 ? `
          <div class="glass-card empty-state"><i data-lucide="inbox"></i><p>لا نتائج مطابقة للبحث والتصفية الحالية.</p></div>
        ` : `
          <div class="entity-cards-list cu-cards">
            ${list.map((e) => `
              <article class="glass-card slim-card ${e.key === state.selectedKey ? "is-selected" : ""}" data-cu-entry="${escapeHtml(e.key)}" tabindex="0">
                ${bulkAllowed() && e.kind !== "customer" ? `<input type="checkbox" class="book-select-box" data-cu-bulk="${escapeHtml(e.key)}" ${state.bulkKeys.has(e.key) ? "checked" : ""} aria-label="تحديد للإرسال الجماعي" />` : ""}
                <div class="slim-thumb square"><i data-lucide="${KIND_ICONS[e.kind]}"></i></div>
                <div class="slim-body">
                  <div class="slim-title">${escapeHtml(e.name)} <small class="text-muted">• ${KIND_LABELS[e.kind]}</small></div>
                  <div class="slim-sub"><span class="ltr-text">${escapeHtml(e.code)}</span>${e.email ? ` • <span class="ltr-text">${escapeHtml(e.email)}</span>` : ""}</div>
                  <div class="slim-meta">
                    ${statusBadge(e.status)}
                    ${e.kind !== "customer" ? `<span class="badge badge-neutral">${formatCurrency(e.total || 0, currencyLabel(e.currency || currencyCodeOf(e.raw || {})))}</span>` : ""}
                    <span class="badge badge-neutral">${formatDateArabic(e.createdAt)}</span>
                  </div>
                </div>
                <i data-lucide="chevron-left" class="slim-chevron"></i>
              </article>`).join("")}
          </div>
        `}
        ${bulkAllowed() && bulkCount > 0 ? `
          <div class="glass-card cu-bulk-bar">
            <span><i data-lucide="users"></i> محدد للإرسال الجماعي: <strong>${bulkCount}</strong></span>
            <button type="button" class="btn btn-ghost btn-sm" id="cu-bulk-clear">إلغاء التحديد</button>
          </div>` : ""}
      </section>
      <section class="cu-detail-col" id="cu-detail"></section>
    </div>
  `;

  const searchEl = body.querySelector("#cu-search");
  searchEl?.addEventListener("input", (ev) => {
    state.search = ev.target.value;
    renderSendTab(body, container, ctx);
    const next = body.querySelector("#cu-search");
    if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
  });
  body.querySelectorAll("[data-cu-kind]").forEach((btn) => btn.addEventListener("click", () => {
    state.kindFilter = btn.getAttribute("data-cu-kind");
    renderSendTab(body, container, ctx);
  }));
  body.querySelector("#cu-status-filter")?.addEventListener("change", (ev) => {
    state.statusFilter = ev.target.value;
    renderSendTab(body, container, ctx);
  });
  body.querySelectorAll("[data-cu-bulk]").forEach((box) => {
    box.addEventListener("click", (ev) => ev.stopPropagation());
    box.addEventListener("change", () => {
      const key = box.getAttribute("data-cu-bulk");
      if (box.checked) state.bulkKeys.add(key); else state.bulkKeys.delete(key);
      renderSendTab(body, container, ctx);
    });
  });
  body.querySelector("#cu-bulk-clear")?.addEventListener("click", () => {
    state.bulkKeys.clear();
    renderSendTab(body, container, ctx);
  });
  body.querySelectorAll("[data-cu-entry]").forEach((card) => {
    const choose = () => {
      state.selectedKey = card.getAttribute("data-cu-entry");
      const entry = selectedEntry();
      if (entry?.kind === "subscription") state.templateKey = "subscription_activated";
      else if (entry?.kind === "order" && state.templateKey.startsWith("subscription")) state.templateKey = "order_confirmed";
      else if (entry?.kind === "customer") state.templateKey = "general";
      resetComposerFromTemplate();
      renderSendTab(body, container, ctx);
      if (window.innerWidth < 900) body.querySelector("#cu-detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    card.addEventListener("click", choose);
    card.addEventListener("keydown", (ev) => { if (ev.key === "Enter") choose(); });
  });

  renderDetail(body.querySelector("#cu-detail"), body, container, ctx);
  refreshIcons(body);
}

function prefsOf(entry) {
  const saved = entry?.userDoc?.notificationPrefs || {};
  const out = {};
  for (const f of PREF_FIELDS) out[f.key] = saved[f.key] !== false;
  return out;
}

function renderDetail(detailEl, body, container, ctx) {
  const entry = selectedEntry();
  if (!detailEl) return;
  if (!entry) {
    detailEl.innerHTML = `<div class="glass-card empty-state"><i data-lucide="mouse-pointer-click"></i><p>اختر عميلاً أو طلباً أو اشتراكاً من القائمة لعرض تفاصيله وإرسال تحديث له.</p></div>`;
    refreshIcons(detailEl);
    return;
  }
  const currency = currencyLabel(currencyCodeOf({}));
  const payMeta = PAYMENT_STATUS[entry.paymentStatus] || null;
  const waDigits = normalizeWhatsAppNumber(entry.phone || "");
  const prefs = prefsOf(entry);
  const canEditPrefs = Boolean(entry.uid) &&
    (can("notifications.settings") || canSendChannel("email") || canSendChannel("whatsapp"));
  const vars = templateVars(entry);
  const unknown = unknownVars(`${state.composer.subject}\n${state.composer.body}`, vars);
  const bulkTargets = [...state.bulkKeys]
    .map((k) => state.entries.find((e) => e.key === k))
    .filter((e) => e && e.kind !== "customer");
  const anySendPerm = canSendChannel("email") || canSendChannel("whatsapp");

  const channelRow = (channel) => {
    const permitted = canSendChannel(channel);
    const contact = channel === "email" ? entry.email : waDigits;
    const contactLabel = channel === "email" ? (entry.email || "لا بريد مسجل") : (entry.phone || "لا جوال مسجل");
    const prefOff = prefs[channel] === false;
    const disabled = !permitted || !contact || entry.kind === "customer";
    const note = !permitted ? "لا صلاحية إرسال بهذه القناة لحسابك."
      : !contact ? "بيانات التواصل ناقصة لهذه القناة."
      : prefOff ? "العميل أوقف هذه القناة في تفضيلاته؛ الإرسال اليدوي يبقى بقرارك وتأكيدك."
      : providerNote(channel);
    return `
      <label class="cu-channel ${disabled ? "is-disabled" : ""}">
        <input type="checkbox" data-cu-channel="${channel}"
          ${state.composer.channels[channel] && !disabled ? "checked" : ""} ${disabled ? "disabled" : ""} />
        <span class="cu-channel-main">
          <strong><i data-lucide="${CHANNEL_ICONS[channel]}"></i> ${CHANNEL_LABELS[channel]}</strong>
          <small class="ltr-text">${escapeHtml(contactLabel)}</small>
          ${note ? `<small class="cu-channel-note">${escapeHtml(note)}</small>` : ""}
        </span>
      </label>`;
  };

  detailEl.innerHTML = `
    <section class="glass-card section-card">
      <div class="section-header">
        <div>
          <h3>${escapeHtml(entry.name)}</h3>
          <small class="text-muted">${KIND_LABELS[entry.kind]} • <span class="ltr-text">${escapeHtml(entry.code)}</span> • ${formatDateArabic(entry.createdAt)}</small>
        </div>
        ${statusBadge(entry.status)}
      </div>
      <div class="detail-info-grid">
        <div class="info-tile"><small>البريد المسجل</small><strong class="ltr-text">${escapeHtml(entry.email || "—")}</strong></div>
        <div class="info-tile"><small>الجوال</small><strong class="ltr-text">${escapeHtml(entry.phone || "—")}</strong></div>
        <div class="info-tile"><small>العنوان</small><strong>${escapeHtml(entry.address || "—")}</strong></div>
        ${entry.kind !== "customer" ? `
          <div class="info-tile"><small>الإجمالي</small><strong class="text-brand">${formatCurrency(entry.total || 0, currencyLabel(entry.currency || currencyCodeOf(entry.raw || {})))}</strong></div>
          <div class="info-tile"><small>طريقة الدفع</small><strong>${escapeHtml(String(entry.paymentMode || entry.paymentMethod || "").toLowerCase().includes("paypal") ? "PayPal" : String(entry.paymentMode || "").toLowerCase().includes("cod") || String(entry.paymentMode || "").toLowerCase().includes("whatsapp") ? "الدفع عند الاستلام" : entry.paymentMethod || "غير مسجلة")}</strong>${entry.paypalTxn ? `<small class="ltr-text">رقم عملية PayPal: ${escapeHtml(entry.paypalTxn)}</small>` : ""}</div>
          <div class="info-tile"><small>حالة الدفع</small><strong>${payMeta ? `<span class="badge ${payMeta.cls}">${payMeta.label}</span>` : escapeHtml(entry.paymentStatus || "قيد الانتظار")}</strong></div>
          <div class="info-tile"><small>الفاتورة</small><strong class="ltr-text">${escapeHtml(entry.invoiceNumber || "—")}</strong>${entry.invoiceStatus ? `<small>${escapeHtml(entry.invoiceStatus)}</small>` : ""}</div>
        ` : ""}
        ${entry.kind === "order" ? `<div class="info-tile"><small>عدد المنتجات</small><strong>${entry.itemsCount || 0}</strong></div>` : ""}
        ${entry.kind === "subscription" ? `
          <div class="info-tile"><small>الباقة</small><strong>${escapeHtml(entry.packageName || "—")}${entry.durationDays ? ` (${escapeHtml(entry.durationDays)} يوم)` : ""}</strong></div>
          <div class="info-tile"><small>انتهاء الاشتراك</small><strong>${entry.expiresAt ? formatDateArabic(entry.expiresAt) : "غير مسجل"}</strong></div>
        ` : ""}
        ${entry.trackingNumber ? `<div class="info-tile"><small>رقم التتبع/ملاحظة</small><strong>${escapeHtml(entry.trackingNumber)}</strong></div>` : ""}
      </div>

      <div class="cu-actions-row">
        ${entry.kind !== "customer" && canSendChannel("email") ? `
          <button type="button" class="btn btn-ghost btn-sm" id="cu-resend-invoice">
            <i data-lucide="receipt-text"></i><span>إعادة إصدار/إرسال الفاتورة بالبريد</span>
          </button>
          <button type="button" class="btn btn-ghost btn-sm" id="cu-download-pdf">
            <i data-lucide="file-down"></i><span>تنزيل PDF الفاتورة</span>
          </button>` : ""}
        <button type="button" class="btn btn-ghost btn-sm" id="cu-copy-link">
          <i data-lucide="link"></i><span>نسخ رابط الطلب/التتبع</span>
        </button>
      </div>
    </section>

    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="message-circle"></i><span>واتساب يدوي — زر لكل تحديث/حالة</span></h4>
      ${waDigits && canSendChannel("whatsapp") ? `
        <p class="form-hint">واتساب يدوي بالكامل: كل زر يفتح محادثة العميل (<span class="ltr-text">${escapeHtml(entry.phone || "")}</span>) والنص المؤسسي جاهز ببيانات الطلب والفاتورة، وأنت تضغط إرسال داخل واتساب. لا API ولا ربط. التسجيل في السجل وحساب العميل اختياري بعد الإرسال.</p>
        <div class="cu-manual-wa-grid">
          ${(MANUAL_WA_KEYS[entry.kind] || MANUAL_WA_KEYS.order).map((key) => `
            <button type="button" class="btn btn-ghost btn-sm" data-cu-manual-wa="${key}">
              <i data-lucide="message-circle"></i><span>${escapeHtml(TEMPLATE_LABELS[key] || key)}</span>
            </button>`).join("")}
          <button type="button" class="btn btn-dark btn-sm" id="cu-manual-wa-current">
            <i data-lucide="pen-line"></i><span>النص الحالي في المحرر</span>
          </button>
        </div>
        ${prefs.whatsapp === false ? `<p class="form-hint">تنبيه: العميل أوقف واتساب في تفضيلاته؛ الإرسال اليدوي يبقى بقرارك وتأكيدك.</p>` : ""}
      ` : `<p class="form-hint">${waDigits
        ? "لا صلاحية واتساب يدوي لحسابك (notifications.send_whatsapp)."
        : "لا رقم جوال صالح مسجل للعميل؛ أضف رقمه في الطلب/حسابه لتظهر أزرار واتساب اليدوي."}</p>`}
    </section>

    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="bell-ring"></i><span>تفضيلات إشعارات العميل</span></h4>
      ${entry.uid ? `
        <div class="cu-prefs-grid">
          ${PREF_FIELDS.map((f) => `
            <label class="perm-check">
              <input type="checkbox" data-cu-pref="${f.key}" ${prefs[f.key] ? "checked" : ""} ${canEditPrefs ? "" : "disabled"} />
              <span>${f.label}</span>
            </label>`).join("")}
        </div>
        ${canEditPrefs
          ? `<button type="button" class="btn btn-primary btn-sm" id="cu-save-prefs"><i data-lucide="save"></i><span>حفظ التفضيلات</span></button>`
          : `<p class="form-hint">عرض فقط؛ حفظ التفضيلات يحتاج صلاحية إرسال أو إعدادات.</p>`}
      ` : `<p class="form-hint">لا حساب مسجل مرتبط بهذا المدخل (لا uid)، فلا تُحفظ تفضيلات له. اربط الطلب بحساب العميل أولاً.</p>`}
    </section>

    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="send"></i><span>إرسال تحديث</span></h4>
      ${entry.kind === "customer" ? `
        <div class="alert-box alert-info">هذا عميل بلا طلب أو اشتراك مرتبط في القائمة الحالية؛ الإرسال الرسمي عبر الجسر يرتبط بطلب أو اشتراك. اختر طلبه/اشتراكه، أو استخدم واتساب اليدوي الاحتياطي أعلاه.</div>
      ` : ""}
      ${!anySendPerm ? `<div class="alert-box alert-warning">لا صلاحية إرسال بالبريد أو واتساب لحسابك؛ العرض والمعاينة فقط.</div>` : ""}
      <div class="form-group">
        <label class="form-label" for="cu-template">القالب</label>
        <select id="cu-template" class="form-control">
          ${TEMPLATE_KEYS.map((k) => `<option value="${k}" ${state.templateKey === k ? "selected" : ""}>${escapeHtml(state.templates?.[k]?.label || TEMPLATE_LABELS[k])}</option>`).join("")}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="cu-subject">موضوع البريد (قابل للتحرير)</label>
        <input type="text" id="cu-subject" class="form-control" value="${escapeHtml(state.composer.subject)}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="cu-body">نص الرسالة (قابل للتحرير قبل الإرسال)</label>
        <textarea id="cu-body" class="form-control cu-body-input" rows="7">${escapeHtml(state.composer.body)}</textarea>
        <span class="form-hint">المتغيرات المتاحة في القوالب: <span class="ltr-text">{{customerName}} {{orderNumber}} {{invoiceNumber}} {{total}} {{currency}} {{status}} {{paymentStatus}} {{packageName}} {{subscriptionEnd}} {{subscriptionEndLine}} {{trackingNumber}} {{trackingUrl}} {{trackingLine}} {{supportEmail}} {{storeName}}</span></span>
      </div>
      <div class="cu-preview" aria-label="معاينة حية">
        <div class="cu-preview-head"><i data-lucide="eye"></i><span>معاينة حية كما ستصل العميل</span></div>
        ${brandedEmailPreview("cu-preview-subject", "cu-preview-body", state.composer.subject, state.composer.body)}
        ${unknown.length ? `<p class="cu-channel-note">متغيرات غير معروفة ستُحذف من المعاينة والإرسال ولن تصل العميل: <span class="ltr-text">${unknown.map((u) => `{{${escapeHtml(u)}}}`).join(" ")}</span></p>` : ""}
      </div>
      <div class="cu-channels">
        ${channelRow("email")}
        <label class="cu-channel ${entry.kind === "customer" ? "is-disabled" : ""}">
          <input type="checkbox" id="cu-attach" ${state.composer.attachInvoice ? "checked" : ""} ${entry.kind === "customer" ? "disabled" : ""} />
          <span class="cu-channel-main">
            <strong><i data-lucide="paperclip"></i> إرفاق فاتورة PDF</strong>
            <small>يُرفق بالبريد متى توفرت الفاتورة في الجسر.</small>
          </span>
        </label>
      </div>
      <div class="cu-actions-row">
        <button type="button" class="btn btn-primary" id="cu-send" ${entry.kind === "customer" || !anySendPerm || state.sending ? "disabled" : ""}>
          <i data-lucide="send-horizontal"></i><span>${state.sending ? "جارٍ الإرسال..." : "إرسال التحديث"}</span>
        </button>
        <button type="button" class="btn btn-ghost" id="cu-reset-composer">
          <i data-lucide="rotate-ccw"></i><span>إعادة تعيين من القالب</span>
        </button>
        ${bulkAllowed() && bulkTargets.length > 1 ? `
          <button type="button" class="btn btn-dark" id="cu-send-bulk" ${state.sending ? "disabled" : ""}>
            <i data-lucide="users"></i><span>إرسال جماعي للمحدد (${bulkTargets.length})</span>
          </button>` : ""}
      </div>
      <div id="cu-results">${state.lastResults ? resultsHtml(state.lastResults) : ""}</div>
    </section>
  `;

  bindDetailActions(detailEl, body, container, ctx, entry);
  refreshIcons(detailEl);
}

function resultsHtml(results) {
  if (!Array.isArray(results) || !results.length) {
    return `<div class="alert-box alert-warning">لم يُرجع الجسر نتيجة لأي قناة؛ لا يُعدّ التحديث مرسلاً. راجع السجل.</div>`;
  }
  return `
    <div class="cu-results">
      <strong>نتيجة الإرسال لكل قناة:</strong>
      ${results.map((r) => `
        <div class="cu-result-row">
          <span><i data-lucide="${CHANNEL_ICONS[r.channel] || "send"}"></i> ${escapeHtml(CHANNEL_LABELS[r.channel] || r.channel || "")}${r.target ? ` — <span class="ltr-text">${escapeHtml(r.target)}</span>` : ""}</span>
          ${sendStatusBadge(r.status)}
          ${r.message ? `<small class="text-muted">${escapeHtml(r.message)}</small>` : ""}
        </div>`).join("")}
    </div>`;
}

function chosenChannels(entry) {
  // عبر الجسر: بريد فقط. واتساب يدوي بأزرار wa.me أدناه، لا API.
  return ["email"].filter((ch) =>
    state.composer.channels[ch] && canSendChannel(ch) && entry.email
  );
}

async function sendToEntry(entry, { subject, bodyText, channels, attachInvoice }) {
  const data = await bridgeFetch("/notifications/send", {
    method: "POST",
    body: {
      kind: entry.kind,
      orderId: entry.id,
      templateKey: state.templateKey,
      channels,
      customSubject: subject,
      customBody: bodyText,
      attachInvoice: Boolean(attachInvoice),
      idempotencyKey: idempotencyKey()
    }
  });
  return Array.isArray(data.results) ? data.results : [];
}

function bindDetailActions(detailEl, body, container, ctx, entry) {
  const subjectEl = detailEl.querySelector("#cu-subject");
  const bodyEl = detailEl.querySelector("#cu-body");
  const syncPreview = () => {
    state.composer.subject = subjectEl.value;
    state.composer.body = bodyEl.value;
    state.composer.dirty = true;
    detailEl.querySelector("#cu-preview-subject").textContent = subjectEl.value;
    detailEl.querySelector("#cu-preview-body").textContent = bodyEl.value;
  };
  subjectEl?.addEventListener("input", syncPreview);
  bodyEl?.addEventListener("input", syncPreview);

  detailEl.querySelector("#cu-template")?.addEventListener("change", (ev) => {
    state.templateKey = ev.target.value;
    resetComposerFromTemplate();
    renderDetail(detailEl, body, container, ctx);
  });
  detailEl.querySelectorAll("[data-cu-channel]").forEach((box) => box.addEventListener("change", () => {
    state.composer.channels[box.getAttribute("data-cu-channel")] = box.checked;
  }));
  detailEl.querySelector("#cu-attach")?.addEventListener("change", (ev) => {
    state.composer.attachInvoice = ev.target.checked;
  });
  detailEl.querySelector("#cu-reset-composer")?.addEventListener("click", async () => {
    if (state.composer?.dirty) {
      const ok = await confirmAction({
        title: "إعادة تعيين الرسالة",
        message: "هل أنت متأكد من مسح تعديلاتك وإرجاع نص القالب الافتراضي؟",
        confirmText: "نعم، إعادة التعيين",
        cancelText: "تراجع",
        danger: true
      });
      if (!ok) return;
    }
    resetComposerFromTemplate();
    showToast("تمت إعادة تعيين نص الرسالة.", "info", 2200);
    renderDetail(detailEl, body, container, ctx);
  });

  detailEl.querySelector("#cu-copy-link")?.addEventListener("click", () =>
    copyText(orderLink(entry), "تم نسخ رابط الطلب/التتبع."));

  detailEl.querySelectorAll("[data-cu-manual-wa]").forEach((btn) => {
    btn.addEventListener("click", () =>
      openManualWhatsApp(entry, btn.getAttribute("data-cu-manual-wa")));
  });
  detailEl.querySelector("#cu-manual-wa-current")?.addEventListener("click", () =>
    openManualWhatsApp(entry, state.templateKey, state.composer.body));

  detailEl.querySelector("#cu-resend-invoice")?.addEventListener("click", async (ev) => {
    const ok = await confirmAction({
      title: "إعادة إصدار/إرسال الفاتورة",
      message: `إرسال فاتورة ${entry.invoiceNumber || entry.code} إلى بريد العميل ${entry.email || ""} عبر الجسر؟`
    });
    if (!ok) return;
    ev.currentTarget.disabled = true;
    try {
      const data = await bridgeFetch("/invoices/email", {
        method: "POST",
        body: { kind: entry.kind, orderId: entry.id }
      });
      const results = Array.isArray(data.results) ? data.results
        : data.invoice ? [{ channel: "email", status: data.invoice.status, error: data.invoice.message || "" }] : null;
      if (results) {
        state.lastResults = results;
        detailEl.querySelector("#cu-results").innerHTML = resultsHtml(results);
        refreshIcons(detailEl);
      }
      await logAudit("resend_invoice_email", entry.kind, entry.id, `إعادة إرسال فاتورة ${entry.invoiceNumber || entry.code}`);
      showToast(results ? "اكتمل طلب إعادة إرسال الفاتورة؛ راجع نتيجة كل قناة أدناه." : "قبل الجسر طلب إعادة إرسال الفاتورة؛ تحقق من السجل.", "info");
    } catch (err) {
      showToast(err.message || "تعذر إعادة إرسال الفاتورة.", "danger");
    } finally {
      ev.currentTarget.disabled = false;
    }
  });

  detailEl.querySelector("#cu-download-pdf")?.addEventListener("click", async (ev) => {
    ev.currentTarget.disabled = true;
    try {
      const token = await getFreshIdToken();
      if (!token) throw new Error("انتهت جلسة الدخول، يرجى إعادة تسجيل الدخول.");
      const response = await fetch(`${BRIDGE_BASE_URL}/invoices/${encodeURIComponent(entry.id)}.pdf?kind=${encodeURIComponent(entry.kind)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const type = response.headers.get("content-type") || "";
      if (response.ok && type.includes("application/pdf")) {
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${entry.invoiceNumber || entry.code}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast("بدأ تنزيل فاتورة PDF.", "success");
      } else if (response.ok && type.includes("application/json")) {
        const data = await response.json().catch(() => ({}));
        const link = safeUrl(data.url || data.pdfUrl);
        if (link) window.open(link, "_blank", "noopener");
        else throw new Error(data.message || "لم يُرجع الجسر رابط PDF.");
      } else {
        throw new Error("تنزيل PDF غير متاح من الجسر بعد؛ استخدم إعادة إرسال الفاتورة بالبريد.");
      }
    } catch (err) {
      showToast(err.message || "تعذر تنزيل PDF.", "warning");
    } finally {
      ev.currentTarget.disabled = false;
    }
  });

  detailEl.querySelector("#cu-save-prefs")?.addEventListener("click", async (ev) => {
    if (!entry.uid) return;
    const prefs = {};
    detailEl.querySelectorAll("[data-cu-pref]").forEach((box) => {
      prefs[box.getAttribute("data-cu-pref")] = box.checked;
    });
    ev.currentTarget.disabled = true;
    try {
      await setDoc(doc(db, "users", entry.uid), {
        notificationPrefs: prefs,
        notificationPrefsUpdatedAt: serverTimestamp(),
        notificationPrefsUpdatedBy: getAccessState().email || ""
      }, { merge: true });
      const userDoc = state.usersByUid.get(entry.uid);
      if (userDoc) userDoc.notificationPrefs = prefs;
      if (entry.userDoc) entry.userDoc.notificationPrefs = prefs;
      await logAudit("update_notification_prefs", "customer", entry.uid, `تحديث تفضيلات إشعارات عميل (${entry.code})`);
      showToast("حُفظت تفضيلات إشعارات العميل.", "success");
      renderDetail(detailEl, body, container, ctx);
    } catch (err) {
      ev.currentTarget.disabled = false;
      showToast(err.message || "تعذر حفظ التفضيلات.", "danger");
    }
  });

  detailEl.querySelector("#cu-send")?.addEventListener("click", async () => {
    const channels = chosenChannels(entry);
    if (!channels.length) {
      return showToast("اختر قناة واحدة على الأقل تملك صلاحيتها وتتوفر بياناتها لدى العميل.", "warning");
    }
    if (!state.composer.body.trim()) return showToast("نص الرسالة فارغ.", "warning");
    const prefOff = channels.filter((ch) => prefsOf(entry)[ch] === false);
    const ok = await confirmAction({
      title: "تأكيد إرسال التحديث",
      message: `إرسال «${state.templates?.[state.templateKey]?.label || TEMPLATE_LABELS[state.templateKey]}» إلى ${entry.name} عبر ${channels.map((c) => CHANNEL_LABELS[c]).join(" و")}` +
        `${state.composer.attachInvoice ? " مع إرفاق فاتورة PDF" : " دون إرفاق فاتورة"}` +
        `${prefOff.length ? `. تنبيه: العميل أوقف ${prefOff.map((c) => CHANNEL_LABELS[c]).join(" و")} في تفضيلاته` : ""}. متابعة؟`
    });
    if (!ok) return;
    state.sending = true;
    renderDetail(detailEl, body, container, ctx);
    try {
      const results = await sendToEntry(entry, {
        subject: state.composer.subject,
        bodyText: state.composer.body,
        channels,
        attachInvoice: state.composer.attachInvoice
      });
      state.lastResults = results;
      state.log = null;
      await logAudit("send_customer_update", entry.kind, entry.id,
        `إرسال ${state.templateKey} إلى ${entry.code} عبر ${channels.join("+")}: ${results.map((r) => `${r.channel}=${r.status}`).join(", ") || "بلا نتيجة"}`);
      const allSent = results.length && results.every((r) => r.status === "sent");
      showToast(allSent ? "أُرسل التحديث عبر كل القنوات المختارة." : "اكتمل الطلب؛ راجع نتيجة كل قناة أدناه بصدق قبل اعتبارها مرسلة.", allSent ? "success" : "warning");
    } catch (err) {
      state.lastResults = channels.map((ch) => ({ channel: ch, status: "failed", message: err.message }));
      showToast(err.message || "تعذر إرسال التحديث.", "danger");
    } finally {
      state.sending = false;
      renderDetail(detailEl, body, container, ctx);
    }
  });

  detailEl.querySelector("#cu-send-bulk")?.addEventListener("click", async () => {
    if (!bulkAllowed()) return showToast("الإرسال الجماعي يحتاج صلاحيته ومفتاحه مفعّلاً معاً.", "warning");
    const targets = [...state.bulkKeys]
      .map((k) => state.entries.find((e) => e.key === k))
      .filter((e) => e && e.kind !== "customer");
    if (targets.length < 2) return;
    const tpl = state.templates?.[state.templateKey] || FALLBACK_TEMPLATES[state.templateKey];
    const ok = await confirmAction({
      title: "تأكيد الإرسال الجماعي",
      message: `إرسال قالب «${tpl.label}» إلى ${targets.length} عميلاً، كلٌّ ببياناته ومتغيراته، عبر القنوات المختارة حالياً${state.composer.attachInvoice ? " مع إرفاق الفاتورة" : ""}. متابعة؟`,
      danger: true
    });
    if (!ok) return;
    state.sending = true;
    renderDetail(detailEl, body, container, ctx);
    const all = [];
    for (const target of targets) {
      const channels = chosenChannels(target);
      if (!channels.length) {
        all.push({ channel: "email", status: "failed", target: target.code, message: "لا قناة متاحة بصلاحية وبيانات تواصل." });
        continue;
      }
      try {
        const vars = templateVars(target);
        const results = await sendToEntry(target, {
          subject: substitute(tpl.subject, vars),
          bodyText: substitute(tpl.body, vars),
          channels,
          attachInvoice: state.composer.attachInvoice
        });
        for (const r of results) all.push({ ...r, target: target.code });
        if (!results.length) all.push({ channel: channels[0], status: "failed", target: target.code, message: "لم يُرجع الجسر نتيجة." });
      } catch (err) {
        all.push({ channel: channels[0], status: "failed", target: target.code, message: err.message });
      }
    }
    state.lastResults = all;
    state.log = null;
    state.sending = false;
    await logAudit("send_customer_update_bulk", "notifications", state.templateKey,
      `إرسال جماعي ${state.templateKey} إلى ${targets.length}: ${all.filter((r) => r.status === "sent").length} أُرسل، ${all.filter((r) => r.status !== "sent").length} لم يُرسل`);
    showToast("اكتمل الإرسال الجماعي؛ راجع نتيجة كل عميل وقناة أدناه.", "info");
    renderDetail(detailEl, body, container, ctx);
  });
}

/* ==========================================================================
 * تبويب القوالب
 * ======================================================================== */

function renderTemplatesTab(body, container, ctx) {
  const editable = can("notifications.templates");
  if (!state.tplDraft || state.tplDraft.key !== state.tplEditKey) {
    const t = state.templates?.[state.tplEditKey] || FALLBACK_TEMPLATES[state.tplEditKey];
    state.tplDraft = { key: state.tplEditKey, label: t.label, subject: t.subject, body: t.body };
  }
  const d = state.tplDraft;
  const sample = selectedEntry();
  const vars = templateVars(sample);

  body.innerHTML = `
    ${state.templatesError ? `<div class="alert-box alert-warning">${escapeHtml(state.templatesError)}</div>` : ""}
    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="layout-template"></i><span>قوالب رسائل العملاء</span></h4>
      <p class="form-hint">القوالب مؤسسية بصوت الدار. المتغيرات بين قوسين مزدوجين تُستبدل ببيانات كل عميل عند الإرسال: <span class="ltr-text">{{customerName}} {{orderNumber}} {{invoiceNumber}} {{total}} {{currency}} {{status}} {{paymentStatus}} {{packageName}} {{subscriptionEnd}} {{subscriptionEndLine}} {{trackingNumber}} {{trackingUrl}} {{trackingLine}} {{supportEmail}} {{email}} {{storeName}}</span></p>
      <div class="filter-pills-row cu-template-pills">
        ${TEMPLATE_KEYS.map((k) => `<button type="button" class="filter-pill ${state.tplEditKey === k ? "active" : ""}" data-cu-tpl="${k}">${escapeHtml(state.templates?.[k]?.label || TEMPLATE_LABELS[k])}</button>`).join("")}
      </div>
      <div class="form-group">
        <label class="form-label" for="cu-tpl-label">اسم القالب</label>
        <input type="text" id="cu-tpl-label" class="form-control" value="${escapeHtml(d.label)}" ${editable ? "" : "disabled"} />
      </div>
      <div class="form-group">
        <label class="form-label" for="cu-tpl-subject">موضوع البريد</label>
        <input type="text" id="cu-tpl-subject" class="form-control" value="${escapeHtml(d.subject)}" ${editable ? "" : "disabled"} />
      </div>
      <div class="form-group">
        <label class="form-label" for="cu-tpl-body">نص الرسالة</label>
        <textarea id="cu-tpl-body" class="form-control cu-body-input" rows="8" ${editable ? "" : "disabled"}>${escapeHtml(d.body)}</textarea>
      </div>
      <div class="cu-preview">
        <div class="cu-preview-head"><i data-lucide="eye"></i><span>معاينة ببيانات ${sample ? escapeHtml(sample.name) : "عميل تجريبي"}</span></div>
        ${brandedEmailPreview("cu-tpl-preview-subject", "cu-tpl-preview-body", substitute(d.subject, vars), substitute(d.body, vars))}
      </div>
      ${editable ? `
        <div class="cu-actions-row">
          <button type="button" class="btn btn-primary" id="cu-tpl-save"><i data-lucide="save"></i><span>حفظ القالب في الجسر</span></button>
          <button type="button" class="btn btn-ghost" id="cu-tpl-reset"><i data-lucide="rotate-ccw"></i><span>استعادة النص الاحتياطي</span></button>
        </div>` : `<p class="form-hint">عرض فقط؛ تحرير القوالب يحتاج صلاحية «تحرير القوالب».</p>`}
    </section>
  `;

  body.querySelectorAll("[data-cu-tpl]").forEach((btn) => btn.addEventListener("click", () => {
    state.tplEditKey = btn.getAttribute("data-cu-tpl");
    state.tplDraft = null;
    renderTemplatesTab(body, container, ctx);
    refreshIcons(body);
  }));

  const sync = () => {
    d.label = body.querySelector("#cu-tpl-label").value;
    d.subject = body.querySelector("#cu-tpl-subject").value;
    d.body = body.querySelector("#cu-tpl-body").value;
    body.querySelector("#cu-tpl-preview-subject").textContent = substitute(d.subject, vars);
    body.querySelector("#cu-tpl-preview-body").textContent = substitute(d.body, vars);
  };
  ["#cu-tpl-label", "#cu-tpl-subject", "#cu-tpl-body"].forEach((sel) =>
    body.querySelector(sel)?.addEventListener("input", sync));

  body.querySelector("#cu-tpl-reset")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "استعادة القالب الافتراضي",
      message: "هل أنت متأكد من تجاهل التعديلات الحالية واستعادة نص القالب الافتراضي؟",
      confirmText: "نعم، استعادة",
      cancelText: "تراجع",
      danger: true
    });
    if (!ok) return;
    const t = FALLBACK_TEMPLATES[state.tplEditKey];
    state.tplDraft = { key: state.tplEditKey, label: t.label, subject: t.subject, body: t.body };
    showToast("تمت استعادة نص القالب الافتراضي.", "info", 2200);
    renderTemplatesTab(body, container, ctx);
    refreshIcons(body);
  });

  body.querySelector("#cu-tpl-save")?.addEventListener("click", async (ev) => {
    sync();
    if (!d.subject.trim() || !d.body.trim()) return showToast("موضوع القالب ونصه لا يكونان فارغين.", "warning");
    const ok = await confirmAction({
      title: "حفظ القالب",
      message: `حفظ قالب «${d.label}» في الجسر ليُستخدم في الإرسال اليدوي والتلقائي؟`
    });
    if (!ok) return;
    ev.currentTarget.disabled = true;
    try {
      const templates = { ...(state.templates || {}), [d.key]: { label: d.label.trim(), subject: d.subject, body: d.body } };
      await bridgeFetch("/notifications/templates", { method: "PUT", body: { templates } });
      state.templates = templates;
      state.templatesError = "";
      if (state.templateKey === d.key) resetComposerFromTemplate();
      await logAudit("update_notification_template", "notifications", d.key, `تحديث قالب ${d.label}`);
      showToast("حُفظ القالب في الجسر.", "success");
      renderTemplatesTab(body, container, ctx);
      refreshIcons(body);
    } catch (err) {
      ev.currentTarget.disabled = false;
      showToast(err.message || "تعذر حفظ القالب.", "danger");
    }
  });
  refreshIcons(body);
}

/* ==========================================================================
 * بطاقة إعداد مزود البريد — للمطور فقط
 * الأسرار تُرسل للجسر مرة واحدة عند الحفظ وتُحفظ مشفرة في خادمه؛
 * لا تعود للواجهة أبداً (فقط حالة ومصدر وآخر 4 مقنّعة)، ولا تُحفظ في
 * المتصفح ولا تُكتب في سجل التدقيق (أسماء الحقول فقط).
 * ======================================================================== */

const PROVIDER_SECRET_LABELS = {
  resendApiKey: "مفتاح Resend API",
  brevoApiKey: "مفتاح Brevo API",
  mailjetApiKey: "مفتاح Mailjet API Key",
  mailjetSecretKey: "Mailjet Secret Key",
  mailWebhookToken: "توكن Webhook البريد"
};
const EMAIL_PROVIDER_LABELS = {
  auto: "تلقائي (أول مزود متاح، وتجاوز المستنفد)",
  resend: "Resend", brevo: "Brevo", mailjet: "Mailjet", webhook: "Webhook بريد عام"
};

function providerSecretField(pc, field, hint) {
  const st = pc?.secrets?.[field] || {};
  const stateText = st.configured
    ? `محفوظ ${st.source === "env" ? "من بيئة Worker" : "مشفراً في الجسر"} (${escapeHtml(st.masked || "••••")}) — اتركه فارغاً للإبقاء عليه`
    : "غير محفوظ بعد";
  return `
    <div class="form-group">
      <label class="form-label" for="cu-pc-secret-${field}">${escapeHtml(PROVIDER_SECRET_LABELS[field])}</label>
      <input type="password" id="cu-pc-secret-${field}" class="form-control ltr-text"
        autocomplete="off" autocapitalize="off" spellcheck="false"
        placeholder="${escapeHtml(stateText)}" />
      ${hint ? `<p class="form-hint">${escapeHtml(hint)}</p>` : ""}
      ${st.configured && st.source === "saved" ? `
        <label class="perm-check">
          <input type="checkbox" id="cu-pc-clear-${field}" />
          <span>مسح المحفوظ عند الحفظ</span>
        </label>` : ""}
    </div>`;
}

function renderProviderConfigCard() {
  if (!isDeveloper()) return "";
  const pc = state.status?.providerConfig || null;
  if (!pc) {
    return `
    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="key-round"></i><span>إعداد مزود البريد (للمطور فقط)</span></h4>
      <p class="form-hint">تعذر جلب إعداد المزودين من الجسر الآن؛ حدّث الصفحة بعد التأكد من نشر أحدث جسر. لا تُدخل أي مفتاح قبل ظهور البطاقة كاملة.</p>
    </section>`;
  }
  const e = pc.config?.email || {};
  const enc = pc.encryption || {};
  const switchField = (id, label, checked) => `
    <div class="form-group">
      <label class="perm-check">
        <input type="checkbox" id="${id}" ${checked ? "checked" : ""} />
        <span>${escapeHtml(label)}</span>
      </label>
    </div>`;
  const textField = (id, label, value, hint = "", ltr = true) => `
    <div class="form-group">
      <label class="form-label" for="${id}">${escapeHtml(label)}</label>
      <input type="text" id="${id}" class="form-control ${ltr ? "ltr-text" : ""}"
        autocomplete="off" autocapitalize="off" spellcheck="false"
        value="${escapeHtml(value || "")}" />
      ${hint ? `<p class="form-hint">${escapeHtml(hint)}</p>` : ""}
    </div>`;

  return `
    <section class="glass-card section-card" id="cu-provider-card">
      <h4 class="section-title"><i data-lucide="key-round"></i><span>إعداد مزود البريد (للمطور فقط)</span></h4>
      <p class="form-hint">الأسرار في بيئة Worker فقط أو هنا مرة واحدة مشفرة في خادم الجسر ولا تعود للواجهة أبداً. اختيار البيئة EMAIL_PROVIDER يلزم وحده ويتقدم على هذه البطاقة، وEMAIL_ENABLED=false مفتاح إيقاف فوري. عند نفاد الحصة تبقى الرسائل في الطابور وتُعاد محاولتها من السجل، ونسختها محفوظة في حساب العميل.</p>
      ${enc.configured
        ? `<div class="alert-box alert-success">تشفير الأسرار مهيأ في بيئة Worker${enc.secretsStored ? " وهناك أسرار محفوظة مشفرة" : ""}${enc.decryptOk === false ? " — لكن فك التشفير فشل: تغيّر سر التشفير غالباً، أعد لصق المفاتيح" : ""}.</div>`
        : `<div class="alert-box alert-warning">قبل لصق أي مفتاح: أضف سر التشفير <span class="ltr-text">${escapeHtml(enc.envName || "PROVIDER_CONFIG_ENCRYPTION_KEY")}</span> (قيمة عشوائية 32 حرفاً فأكثر) في بيئة Worker في Cloudflare. بدونه يرفض الجسر حفظ الأسرار رفضاً صريحاً، ولا تُحفظ مكشوفة أبداً. الإعداد غير السري والمفاتيح التشغيلية يمكن حفظها الآن.</div>`}
      ${pc.storage?.r2 === false ? `<div class="alert-box alert-warning">خزنة R2 الخاصة بالجسر غير مربوطة؛ لن يُحفظ الإعداد حتى تُربط.</div>` : ""}

      <h5 class="cu-pc-subtitle"><i data-lucide="message-circle"></i> واتساب يدوي بالكامل</h5>
      <div class="alert-box alert-info">بقرار أحمد: واتساب يدوي كما كان لكن مطوراً ومحسناً — زر لكل تحديث/حالة في تبويب الإرسال يفتح محادثة العميل والنص المؤسسي جاهز ببيانات الطلب والفاتورة والموظف يضغط إرسال، مع تسجيل يدوي اختياري في السجل. لا API ولا ربط ولا خانة مفتاح واتساب هنا، وأي إعداد قديم محفوظ يبقى مطفأً ولا يُنفَّذ.</div>

      <h5 class="cu-pc-subtitle"><i data-lucide="mail"></i> مزود البريد القابل للتبديل</h5>
      <div class="cu-pc-grid">
        ${switchField("cu-pc-email-enabled", "تفعيل إرسال البريد (مفتاح إيقاف)", e.enabled !== false)}
        <div class="form-group">
          <label class="form-label" for="cu-pc-email-provider">المزود المستخدم</label>
          <select id="cu-pc-email-provider" class="form-control">
            ${Object.entries(EMAIL_PROVIDER_LABELS).map(([id, label]) =>
              `<option value="${id}" ${e.provider === id ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}
          </select>
          <p class="form-hint">المتاح الآن: ${escapeHtml((pc.effective?.email?.available || []).join("، ") || "لا مزود بعد")}. عند نفاد الحصة أو 429 تُحفظ الرسالة في الطابور لإعادة المحاولة، وفي وضع «تلقائي» يُجرَّب المزود التالي.</p>
        </div>
        ${textField("cu-pc-email-from", "بريد المرسل", e.fromEmail, `الفارغ يعني ${OFFICIAL_SUPPORT_EMAIL} بقالب شعار الدار. يلزم توثيق النطاق عند المزود (SPF/DKIM).`)}
        <div class="form-group">
          <label class="form-label" for="cu-pc-email-daily">حد يومي (0 = افتراضي خطة المزود المجانية)</label>
          <input type="number" id="cu-pc-email-daily" class="form-control ltr-text" min="0" step="1" value="${Number(e.dailyLimit || 0)}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="cu-pc-email-monthly">حد شهري (0 = افتراضي خطة المزود المجانية)</label>
          <input type="number" id="cu-pc-email-monthly" class="form-control ltr-text" min="0" step="1" value="${Number(e.monthlyLimit || 0)}" />
        </div>
        ${providerSecretField(pc, "resendApiKey", "الخطة المجانية: 100 يومياً / 3000 شهرياً تقريباً.")}
        ${providerSecretField(pc, "brevoApiKey", "الخطة المجانية: 300 يومياً تقريباً.")}
        ${providerSecretField(pc, "mailjetApiKey", "الخطة المجانية: 200 يومياً / 6000 شهرياً تقريباً، مع Secret Key.")}
        ${providerSecretField(pc, "mailjetSecretKey", "")}
        ${textField("cu-pc-email-webhook-url", "رابط Webhook بريد عام (https، اختياري)", e.mailWebhookUrl)}
        ${providerSecretField(pc, "mailWebhookToken", "")}
      </div>
      ${Array.isArray(pc.effective?.email?.providers) ? `<p class="form-hint">استهلاك كل مزود: ${pc.effective.email.providers.map((pr) =>
        `${EMAIL_PROVIDER_NAMES[pr.id] || pr.id}: اليوم ${pr.usage?.dayCount ?? 0}${pr.usage?.dailyLimit ? `/${pr.usage.dailyLimit}` : ""}، الشهر ${pr.usage?.monthCount ?? 0}${pr.usage?.monthlyLimit ? `/${pr.usage.monthlyLimit}` : ""}${pr.usage?.exhausted ? " (مستنفد)" : ""}${pr.available ? "" : " (غير مهيأ)"}`).join(" · ")}.</p>` : ""}
      ${pc.effective?.email?.envOverride?.provider ? `<p class="form-hint">اختيار البيئة EMAIL_PROVIDER=${escapeHtml(pc.effective.email.envOverride.provider)} يلزم وحده ويتقدم على اختيار البطاقة.</p>` : ""}
      <div class="cu-actions-row">
        <button type="button" class="btn btn-ghost" data-cu-pc-test="email">
          <i data-lucide="plug-zap"></i><span>اختبار اتصال البريد (بلا إرسال)</span>
        </button>
      </div>
      ${state.pcTest?.email ? `<div class="alert-box ${state.pcTest.email.ok ? "alert-success" : "alert-warning"}">${escapeHtml(state.pcTest.email.text)}</div>` : ""}

      <div class="cu-actions-row">
        <button type="button" class="btn btn-primary" id="cu-pc-save">
          <i data-lucide="lock"></i><span>حفظ إعداد المزودين مشفراً في الجسر</span>
        </button>
      </div>
      ${pc.updatedAt ? `<p class="form-hint">آخر حفظ: ${escapeHtml(formatDateArabic(pc.updatedAt))}${pc.updatedBy ? ` بواسطة <span class="ltr-text">${escapeHtml(pc.updatedBy)}</span>` : ""}.</p>` : ""}
    </section>`;
}

function bindProviderConfigCard(body, container, ctx) {
  if (!isDeveloper()) return;
  const val = (id) => body.querySelector(`#${id}`)?.value?.trim() || "";
  const checked = (id) => body.querySelector(`#${id}`)?.checked === true;

  body.querySelector("#cu-pc-save")?.addEventListener("click", async (ev) => {
    const prevWa = state.status?.providerConfig?.config?.whatsapp || {};
    const config = {
      // واتساب يدوي فقط: يُحفظ أي إعداد قديم كما هو لكن مطفأً ولا يُنفَّذ
      whatsapp: { ...prevWa, enabled: false },
      email: {
        enabled: checked("cu-pc-email-enabled"),
        provider: val("cu-pc-email-provider") || "auto",
        fromEmail: val("cu-pc-email-from"),
        dailyLimit: Math.max(0, Math.floor(Number(val("cu-pc-email-daily")) || 0)),
        monthlyLimit: Math.max(0, Math.floor(Number(val("cu-pc-email-monthly")) || 0)),
        mailWebhookUrl: val("cu-pc-email-webhook-url")
      }
    };
    const secrets = {};
    const changedNames = [];
    for (const field of Object.keys(PROVIDER_SECRET_LABELS)) {
      const value = val(`cu-pc-secret-${field}`);
      if (value) { secrets[field] = value; changedNames.push(field); }
      else if (checked(`cu-pc-clear-${field}`)) { secrets[field] = null; changedNames.push(`${field}:clear`); }
    }
    const ok = await confirmAction({
      title: "حفظ إعداد المزودين",
      message: changedNames.length
        ? `سيُحفظ الإعداد في خادم الجسر، والأسرار المُدخلة (${changedNames.join("، ")}) مشفرة ولا تعود للواجهة. متابعة؟`
        : "سيُحفظ الإعداد غير السري ومفاتيح التشغيل في خادم الجسر. متابعة؟"
    });
    if (!ok) return;
    ev.currentTarget.disabled = true;
    try {
      const data = await bridgeFetch("/notifications/provider-config", {
        method: "PUT", body: { config, secrets }
      });
      if (state.status) {
        state.status.providerConfig = data;
        state.status.email = { ...(state.status.email || {}), configured: data.effective?.email?.configured, provider: data.effective?.email?.provider };
        state.status.whatsapp = { ...(state.status.whatsapp || {}), configured: data.effective?.whatsapp?.configured };
      }
      // أسماء الحقول فقط في سجل التدقيق، بلا أي قيمة سرية أبداً
      await logAudit("update_provider_config", "notifications", "provider-config",
        `إعداد مزود بريد: ${config.email.enabled ? "مفعّل" : "موقوف"} (${config.email.provider})، واتساب يدوي فقط، حقول سرية: ${changedNames.join("، ") || "لا تغيير"}`);
      showToast(data.message || "حُفظ إعداد المزودين مشفراً في الجسر.", "success", 6000);
      renderSettingsTab(body, container, ctx); // إعادة رسم تمسح خانات الأسرار من الشاشة
    } catch (err) {
      showToast(err.message || "تعذر حفظ إعداد المزودين.", "danger", 8000);
      ev.currentTarget.disabled = false;
    }
  });

  body.querySelectorAll("[data-cu-pc-test]").forEach((btn) => btn.addEventListener("click", async () => {
    const channel = btn.getAttribute("data-cu-pc-test");
    btn.disabled = true;
    try {
      const data = await bridgeFetch("/notifications/provider-config/test", {
        method: "POST", body: { channel }
      });
      const extra = [
        data.displayPhoneNumber ? `الرقم: ${data.displayPhoneNumber}` : "",
        data.verifiedName ? `الاسم الموثّق: ${data.verifiedName}` : "",
        data.qualityRating ? `الجودة: ${data.qualityRating}` : "",
        data.template ? `القالب ${data.template.name}: ${data.template.status}` : "",
        data.provider ? `المزود: ${data.provider}` : ""
      ].filter(Boolean).join(" — ");
      state.pcTest = { ...(state.pcTest || {}), [channel]: { ok: true, text: `${data.message || "الاتصال سليم."}${extra ? ` (${extra})` : ""}` } };
      await logAudit("test_provider_connection", "notifications", channel, `اختبار اتصال ${channel}: سليم`);
    } catch (err) {
      state.pcTest = { ...(state.pcTest || {}), [channel]: { ok: false, text: err.message || "فشل اختبار الاتصال." } };
    } finally {
      renderSettingsTab(body, container, ctx);
    }
  }));
}

/* ==========================================================================
 * تبويب التنبيهات الداخلية للموظفين — بريد + إشعار كنترول فقط
 * طلب جديد/دفع مؤكد/اشتراك جديد. لا واتساب في هذا المسار إطلاقاً.
 * ======================================================================== */

async function loadInternalAlerts() {
  try {
    state.internalAlerts = await bridgeFetch("/notifications/internal-alerts");
    state.internalAlertsError = "";
    if (!state.iaDraft) {
      state.iaDraft = (state.internalAlerts.recipients || []).map((r) => ({
        ...r, events: { ...(r.events || {}) }
      }));
    }
  } catch (err) {
    state.internalAlerts = null;
    state.internalAlertsError = `تعذر جلب التنبيهات الداخلية من الجسر (${err.message}).`;
  }
}

function iaCan(perm) {
  const permKey = perm === "edit"
    ? "notifications.alerts_edit"
    : perm === "test"
      ? "notifications.alerts_test"
      : "notifications.alerts_view";
  if (!can(permKey)) return false;
  if (state.internalAlerts?.permissions && typeof state.internalAlerts.permissions[perm] === "boolean") {
    return state.internalAlerts.permissions[perm];
  }
  return true;
}

function renderInternalAlertsTab(body, container, ctx) {
  if (!state.internalAlerts && !state.internalAlertsError) {
    body.innerHTML = `<div class="glass-card empty-state"><i data-lucide="loader-circle"></i><p>جارٍ جلب التنبيهات الداخلية...</p></div>`;
    refreshIcons(body);
    loadInternalAlerts().then(() => { if (state.tab === "alerts") renderInternalAlertsTab(body, container, ctx); });
    return;
  }
  const data = state.internalAlerts || {};
  const events = Array.isArray(data.events) && data.events.length
    ? data.events
    : Object.entries(INTERNAL_EVENT_LABELS).filter(([id]) => id !== "test")
      .map(([id, label]) => ({ id, label }));
  const canEdit = iaCan("edit");
  const canTest = iaCan("test");
  const draft = state.iaDraft || [];
  const alerts = Array.isArray(data.alerts) ? data.alerts : [];
  const log = Array.isArray(data.log) ? data.log : [];
  const email = data.email || {};
  const providers = Array.isArray(email.providers) ? email.providers : [];

  body.innerHTML = `
    ${state.internalAlertsError ? `<div class="alert-box alert-warning">${escapeHtml(state.internalAlertsError)} حدّث بعد التأكد من نشر أحدث جسر.</div>` : ""}
    ${data.enabled === false ? `<div class="alert-box alert-warning">التنبيهات الداخلية مطفأة بمفتاح ميزتها (kontrol.internal_alerts)؛ المستلمون والسجل محفوظان ولا يُرسل تنبيه جديد حتى تُفعَّل.</div>` : ""}
    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="bell-ring"></i><span>تنبيهات الموظفين الداخلية</span></h4>
      <p class="form-hint">عند طلب جديد أو دفع مؤكد أو اشتراك جديد يصل تنبيه فوري للموظفين المسؤولين <strong>بالبريد وإشعار داخل الكنترول فقط</strong> (لا واتساب). إشعار الكنترول يظهر هنا حتى بلا مزود بريد؛ وبلا مزود أو عند نفاد الحصة يبقى البريد في الطابور بلا ادعاء إرسال ويُعاد من السجل أدناه.</p>
      <div class="detail-info-grid">
        <div class="info-tile"><small>مزود البريد</small><strong>${email.configured
          ? `<span class="badge badge-success">مهيأ: ${escapeHtml(EMAIL_PROVIDER_NAMES[email.provider] || email.provider || "")}</span>`
          : `<span class="badge badge-warning">غير مهيأ — التنبيهات في الطابور وإشعار الكنترول يعمل</span>`}</strong>
          ${email.enabled === false ? `<small>إرسال البريد موقوف بمفتاح الإيقاف.</small>` : ""}
          ${email.envOverride?.provider ? `<small>اختيار البيئة EMAIL_PROVIDER=${escapeHtml(email.envOverride.provider)} يلزم وحده.</small>` : ""}
        </div>
        <div class="info-tile"><small>إشعارات كنترول غير مغلقة</small><strong>${Number(data.unresolved || 0)}</strong></div>
        <div class="info-tile"><small>مستلمون مفعّلون</small><strong>${draft.filter((r) => r.enabled).length}</strong>
          ${data.recipientsSource === "default" ? `<small>افتراضياً إدارة الدار والمطور حتى تحفظ قائمتك.</small>` : ""}</div>
      </div>
      ${providers.length ? `
        <div class="data-table-wrap"><table class="data-table data-table-responsive cu-log-table">
          <thead><tr><th>مزود البريد المجاني</th><th>اليوم</th><th>هذا الشهر</th><th>الحالة</th></tr></thead>
          <tbody>${providers.map((pr) => `
            <tr>
              <td class="cell-primary" data-label="مزود البريد المجاني"><strong>${escapeHtml(EMAIL_PROVIDER_NAMES[pr.id] || pr.id)}</strong></td>
              <td data-label="اليوم">${pr.usage ? `${pr.usage.dayCount}${pr.usage.dailyLimit ? ` / ${pr.usage.dailyLimit}` : ""}` : "—"}</td>
              <td data-label="هذا الشهر">${pr.usage ? `${pr.usage.monthCount}${pr.usage.monthlyLimit ? ` / ${pr.usage.monthlyLimit}` : ""}` : "—"}</td>
              <td class="cell-wide" data-label="الحالة">${pr.available
                ? (pr.usage?.exhausted
                  ? `<span class="badge badge-warning">الحصة مستنفدة — طابور</span>`
                  : `<span class="badge badge-success">متاح</span>`)
                : `<span class="badge badge-neutral">غير مهيأ</span>`}</td>
            </tr>`).join("")}
          </tbody></table></div>
        <p class="form-hint">الحصص الافتراضية للخطط المجانية: Resend ‏100 يومياً/3000 شهرياً، Brevo ‏300 يومياً/9000 شهرياً، Mailjet ‏200 يومياً/6000 شهرياً. الأسرار في بيئة Worker فقط أو بطاقة المطور القائمة؛ لا خانة مفتاح جديدة هنا.</p>` : ""}
    </section>

    <section class="glass-card section-card">
      <div class="section-header">
        <h4 class="section-title"><i data-lucide="users"></i><span>مستلمو التنبيهات</span></h4>
        <div class="cu-actions-row" style="margin:0;">
          <button type="button" class="btn btn-ghost btn-sm" id="cu-ia-refresh"><i data-lucide="refresh-cw"></i><span>تحديث</span></button>
          ${canEdit ? `<button type="button" class="btn btn-ghost btn-sm" id="cu-ia-add"><i data-lucide="user-plus"></i><span>إضافة مستلم</span></button>
          <button type="button" class="btn btn-primary btn-sm" id="cu-ia-save"><i data-lucide="save"></i><span>حفظ المستلمين</span></button>` : ""}
        </div>
      </div>
      ${canEdit ? "" : `<p class="form-hint">عرض فقط؛ التحرير يحتاج صلاحية «تحرير مستلمي التنبيهات الداخلية» وإرسال الاختبار يحتاج صلاحيته.</p>`}
      ${draft.length === 0 ? `<div class="empty-state"><i data-lucide="inbox"></i><p>لا مستلمين؛ إشعارات الكنترول تظهر أدناه على أي حال. أضف بريد الموظف المسؤول.</p></div>` : `
      <div class="data-table-wrap"><table class="data-table data-table-responsive cu-ia-table">
        <thead><tr><th>الاسم</th><th>البريد</th>${events.map((e) => `<th>${escapeHtml(e.label)}</th>`).join("")}<th>مفعّل</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${draft.map((r, i) => {
            const hasIaActions = (canTest && Boolean(r.email)) || canEdit;
            return `
            <tr data-cu-ia-row="${i}">
              <td class="cell-wide" data-label="الاسم"><input type="text" class="form-control" data-cu-ia-field="name" value="${escapeHtml(r.name || "")}" ${canEdit ? "" : "disabled"} placeholder="اسم الموظف" /></td>
              <td class="cell-wide" data-label="البريد"><input type="email" class="form-control ltr-text" data-cu-ia-field="email" value="${escapeHtml(r.email || "")}" ${canEdit ? "" : "disabled"} placeholder="staff@example.com" /></td>
              ${events.map((e) => `
                <td class="cell-switch" data-label="${escapeHtml(e.label)}"><label class="switch-control" aria-label="${escapeHtml(e.label)}">
                  <input type="checkbox" data-cu-ia-event="${e.id}" ${r.events?.[e.id] ? "checked" : ""} ${canEdit ? "" : "disabled"} />
                  <span class="switch-slider"></span></label></td>`).join("")}
              <td class="cell-switch" data-label="مفعّل"><label class="switch-control" aria-label="مفعّل">
                <input type="checkbox" data-cu-ia-field="enabled" ${r.enabled ? "checked" : ""} ${canEdit ? "" : "disabled"} />
                <span class="switch-slider"></span></label></td>
              <td class="cell-actions${hasIaActions ? "" : " is-empty"}" data-label="إجراءات"><div class="table-actions is-wrap">
                ${canTest && r.email ? `<button type="button" class="btn btn-ghost btn-sm" data-cu-ia-test="${i}"><i data-lucide="flask-conical"></i><span>اختبار</span></button>` : ""}
                ${canEdit ? `<button type="button" class="btn btn-ghost btn-sm" data-cu-ia-del="${i}"><i data-lucide="trash-2"></i><span>حذف</span></button>` : ""}
              </div></td>
            </tr>`;
          }).join("")}
        </tbody></table></div>`}
      ${data.recipientsUpdatedAt ? `<p class="form-hint">آخر حفظ: ${escapeHtml(formatDateArabic(data.recipientsUpdatedAt))}${data.recipientsUpdatedBy ? ` بواسطة <span class="ltr-text">${escapeHtml(data.recipientsUpdatedBy)}</span>` : ""}.</p>` : ""}
    </section>

    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="bell"></i><span>إشعارات الكنترول</span></h4>
      ${alerts.length === 0 ? `<div class="empty-state"><i data-lucide="inbox"></i><p>لا تنبيهات داخلية بعد؛ أول طلب/دفع/اشتراك سيظهر هنا فوراً حتى بلا بريد.</p></div>` : `
      <div class="data-table-wrap"><table class="data-table data-table-responsive cu-log-table">
        <thead><tr><th>الوقت</th><th>الحدث</th><th>الطلب</th><th>الإجمالي</th><th>البريد</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${alerts.map((a) => `
            <tr>
              <td data-label="الوقت">${formatDateArabic(a.createdAt)}</td>
              <td class="cell-primary" data-label="الحدث"><strong>${escapeHtml(INTERNAL_EVENT_LABELS[a.event] || a.event || "")}</strong>${a.packageName ? `<br /><small class="text-muted">${escapeHtml(a.packageName)}</small>` : ""}</td>
              <td data-label="الطلب"><span class="ltr-text">${escapeHtml(a.orderNumber || a.orderId || "")}</span></td>
              <td data-label="الإجمالي">${a.total !== null && a.total !== undefined ? escapeHtml(formatCurrency(a.total, currencyLabel(a.currency || "EGP"))) : "—"}</td>
              <td class="cell-wide" data-label="البريد"><small>أُرسل ${Number(a.emailSummary?.sent || 0)} · طابور ${Number(a.emailSummary?.queued_provider || 0)} · فشل ${Number(a.emailSummary?.failed || 0)}</small></td>
              <td data-label="الحالة">${a.resolved
                ? `<span class="badge badge-neutral">مغلق${a.resolvedBy ? ` — ${escapeHtml(a.resolvedBy)}` : ""}</span>`
                : `<span class="badge badge-warning">جديد</span>`}</td>
              <td class="cell-actions" data-label="إجراءات"><div class="table-actions is-wrap">
                <button type="button" class="btn btn-ghost btn-sm" data-cu-ia-open="${escapeHtml(a.orderId || "")}" data-cu-ia-kind="${escapeHtml(a.kind || "order")}"><i data-lucide="external-link"></i><span>فتح الطلب</span></button>
                ${canEdit && !a.resolved ? `<button type="button" class="btn btn-ghost btn-sm" data-cu-ia-ack="${escapeHtml(a.id)}"><i data-lucide="check"></i><span>إغلاق</span></button>` : ""}
              </div></td>
            </tr>`).join("")}
        </tbody></table></div>`}
    </section>

    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="scroll-text"></i><span>سجل بريد التنبيهات</span></h4>
      ${log.length === 0 ? `<div class="empty-state"><i data-lucide="inbox"></i><p>لا إدخالات بعد.</p></div>` : `
      <div class="data-table-wrap"><table class="data-table data-table-responsive cu-log-table">
        <thead><tr><th>الوقت</th><th>الحدث</th><th>الطلب</th><th>المستلم</th><th>الحالة</th><th>المزود/الخطأ</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${log.map((l) => {
            const canRetryLog = (l.status === "queued_provider" || l.status === "failed") && (canEdit || can("notifications.log"));
            return `
            <tr>
              <td data-label="الوقت">${formatDateArabic(l.createdAt)}</td>
              <td class="cell-primary" data-label="الحدث"><strong>${escapeHtml(INTERNAL_EVENT_LABELS[l.event] || l.event || "")}</strong></td>
              <td data-label="الطلب"><span class="ltr-text">${escapeHtml(l.orderNumber || l.orderId || "")}</span></td>
              <td data-label="المستلم"><small class="ltr-text">${escapeHtml(l.recipientMasked || "—")}</small></td>
              <td data-label="الحالة">${sendStatusBadge(l.status)}</td>
              <td class="cell-wide" data-label="المزود/الخطأ"><small class="text-muted">${escapeHtml(EMAIL_PROVIDER_NAMES[l.provider] || l.provider || "")}${l.error ? ` — ${escapeHtml(l.error)}` : ""} · محاولات ${Number(l.attempts || 0)}</small></td>
              <td class="cell-actions${canRetryLog ? "" : " is-empty"}" data-label="إجراءات">${canRetryLog
                ? `<div class="table-actions"><button type="button" class="btn btn-ghost btn-sm" data-cu-ia-retry="${escapeHtml(l.id)}"><i data-lucide="rotate-ccw"></i><span>إعادة محاولة</span></button></div>` : ""}</td>
            </tr>`;
          }).join("")}
        </tbody></table></div>`}
    </section>
  `;

  const syncDraft = () => {
    body.querySelectorAll("[data-cu-ia-row]").forEach((row) => {
      const i = Number(row.getAttribute("data-cu-ia-row"));
      if (!state.iaDraft[i]) return;
      state.iaDraft[i].name = row.querySelector('[data-cu-ia-field="name"]')?.value || "";
      state.iaDraft[i].email = row.querySelector('[data-cu-ia-field="email"]')?.value || "";
      state.iaDraft[i].enabled = row.querySelector('[data-cu-ia-field="enabled"]')?.checked === true;
      row.querySelectorAll("[data-cu-ia-event]").forEach((box) => {
        state.iaDraft[i].events[box.getAttribute("data-cu-ia-event")] = box.checked;
      });
    });
  };
  body.querySelectorAll("[data-cu-ia-row] input").forEach((input) =>
    input.addEventListener("change", syncDraft));

  body.querySelector("#cu-ia-refresh")?.addEventListener("click", async () => {
    syncDraft();
    state.internalAlerts = null;
    state.internalAlertsError = "";
    const keepDraft = state.iaDraft;
    await loadInternalAlerts();
    state.iaDraft = keepDraft;
    renderInternalAlertsTab(body, container, ctx);
  });
  body.querySelector("#cu-ia-add")?.addEventListener("click", () => {
    syncDraft();
    state.iaDraft.push({
      id: "", name: "", email: "", enabled: true,
      events: { new_order: true, payment_confirmed: true, new_subscription: true }
    });
    renderInternalAlertsTab(body, container, ctx);
  });
  body.querySelectorAll("[data-cu-ia-del]").forEach((btn) => btn.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "حذف مستلم التنبيه",
      message: "هل أنت متأكد من إزالة هذا المستلم من قائمة التنبيهات الداخلية؟",
      confirmText: "نعم، إزالة",
      cancelText: "تراجع",
      danger: true
    });
    if (!ok) return;
    syncDraft();
    state.iaDraft.splice(Number(btn.getAttribute("data-cu-ia-del")), 1);
    showToast("أُزيل المستلم من المسودة. اضغط حفظ لاعتماد التغيير.", "info", 2800);
    renderInternalAlertsTab(body, container, ctx);
  }));
  body.querySelector("#cu-ia-save")?.addEventListener("click", async (ev) => {
    syncDraft();
    const ok = await confirmAction({
      title: "حفظ مستلمي التنبيهات الداخلية",
      message: "تُحفظ القائمة في الجسر وتسري على الطلبات/المدفوعات/الاشتراكات القادمة. متابعة؟"
    });
    if (!ok) return;
    ev.currentTarget.disabled = true;
    try {
      const saved = await bridgeFetch("/notifications/internal-alerts/recipients", {
        method: "PUT", body: { recipients: state.iaDraft }
      });
      state.iaDraft = (saved.recipients || []).map((r) => ({ ...r, events: { ...(r.events || {}) } }));
      await logAudit("update_internal_alert_recipients", "notifications", "internal-alerts",
        `مستلمو تنبيهات داخلية: ${state.iaDraft.length}${saved.dropped ? ` (رُفض ${saved.dropped} غير صالح/مكرر)` : ""}`);
      showToast(saved.message || "حُفظ المستلمون.", "success", 6000);
      state.internalAlerts = null;
      await loadInternalAlerts();
      renderInternalAlertsTab(body, container, ctx);
    } catch (err) {
      showToast(err.message || "تعذر حفظ المستلمين.", "danger", 8000);
      ev.currentTarget.disabled = false;
    }
  });
  body.querySelectorAll("[data-cu-ia-test]").forEach((btn) => btn.addEventListener("click", async () => {
    syncDraft();
    const recipient = state.iaDraft[Number(btn.getAttribute("data-cu-ia-test"))];
    if (!recipient?.email) return;
    const ok = await confirmAction({
      title: "اختبار تنبيه داخلي",
      message: `إرسال بريد اختبار تنبيه داخلي إلى ${recipient.email} فقط؟ إن لم يُهيأ مزود البريد سيُحفظ في الطابور ولن يُدّعى مرسلاً.`
    });
    if (!ok) return;
    btn.disabled = true;
    try {
      const result = await bridgeFetch("/notifications/internal-alerts/test", {
        method: "POST", body: { recipientId: recipient.id, email: recipient.email }
      });
      await logAudit("test_internal_alert", "notifications", "internal-alerts",
        `اختبار تنبيه داخلي: ${result.summary?.sent ? "sent" : "queued_provider"}`);
      showToast(result.message || "اكتمل الاختبار.", result.summary?.sent ? "success" : "warning", 7000);
      state.internalAlerts = null;
      await loadInternalAlerts();
      renderInternalAlertsTab(body, container, ctx);
    } catch (err) {
      showToast(err.message || "تعذر الاختبار. احفظ المستلمين أولاً إن كان المستلم جديداً.", "danger", 8000);
      btn.disabled = false;
    }
  }));
  body.querySelectorAll("[data-cu-ia-open]").forEach((btn) => btn.addEventListener("click", () => {
    const orderId = btn.getAttribute("data-cu-ia-open");
    const kind = btn.getAttribute("data-cu-ia-kind");
    if (ctx.navigateTo && orderId) {
      ctx.navigateTo(kind === "subscription" ? "subscriptions" : "orders", { focusId: orderId });
    }
  }));
  body.querySelectorAll("[data-cu-ia-ack]").forEach((btn) => btn.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "إغلاق التنبيه الداخلي",
      message: "هل أنت متأكد من إغلاق هذا التنبيه كمراجع؟",
      confirmText: "نعم، إغلاق",
      cancelText: "تراجع"
    });
    if (!ok) return;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      await bridgeFetch("/notifications/internal-alerts/ack", {
        method: "POST", body: { alertId: btn.getAttribute("data-cu-ia-ack") }
      });
      state.internalAlerts = null;
      await loadInternalAlerts();
      if (state.status?.internalAlerts) {
        state.status.internalAlerts.unresolved = state.internalAlerts?.unresolved || 0;
      }
      showToast("تم إغلاق التنبيه.", "success");
      renderInternalAlertsTab(body, container, ctx);
    } catch (err) {
      showToast(err.message || "تعذر إغلاق الإشعار.", "danger");
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
    }
  }));
  body.querySelectorAll("[data-cu-ia-retry]").forEach((btn) => btn.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "إعادة إرسال التنبيه",
      message: "هل أنت متأكد من إعادة محاولة إرسال بريد التنبيه الداخلي؟",
      confirmText: "نعم، إعادة الإرسال",
      cancelText: "تراجع"
    });
    if (!ok) return;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      const result = await bridgeFetch("/notifications/internal-alerts/retry", {
        method: "POST", body: { logId: btn.getAttribute("data-cu-ia-retry") }
      });
      showToast(`إعادة المحاولة: ${SEND_STATUS[result.status]?.label || result.status}`,
        result.status === "sent" ? "success" : "warning", 6000);
      state.internalAlerts = null;
      await loadInternalAlerts();
      renderInternalAlertsTab(body, container, ctx);
    } catch (err) {
      showToast(err.message || "تعذرت إعادة المحاولة.", "danger");
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
    }
  }));
  refreshIcons(body);
}

/* ==========================================================================
 * تبويب الإعدادات التلقائية
 * ======================================================================== */

function settingsDraft() {
  if (state.settingsDraft) return state.settingsDraft;
  const remote = state.status?.settings || {};
  const events = {};
  for (const key of TEMPLATE_KEYS) {
    const e = remote.events?.[key] || {};
    events[key] = {
      enabled: e.enabled !== false,
      email: e.email !== false,
      whatsapp: e.whatsapp !== false
    };
  }
  const defaults = Array.isArray(remote.defaultChannels) && remote.defaultChannels.length
    ? remote.defaultChannels : ["email", "whatsapp"];
  state.settingsDraft = {
    events,
    defaultChannels: { email: defaults.includes("email"), whatsapp: defaults.includes("whatsapp") }
  };
  return state.settingsDraft;
}

function renderSettingsTab(body, container, ctx) {
  const editable = can("notifications.settings");
  const draft = settingsDraft();
  const emailCfg = state.status?.email || {};
  const waCfg = state.status?.whatsapp || {};
  const flags = state.status?.flags && typeof state.status.flags === "object"
    ? Object.entries(state.status.flags) : [];

  const providerCard = (channel, configured, extra) => `
    <div class="info-tile cu-provider">
      <small><i data-lucide="${CHANNEL_ICONS[channel]}"></i> مزود ${CHANNEL_LABELS[channel]}</small>
      <strong>${configured === true
        ? `<span class="badge badge-success">مهيأ</span>`
        : configured === false
          ? `<span class="badge badge-warning">غير مهيأ — الرسائل تُحفظ في الطابور</span>`
          : `<span class="badge badge-neutral">الحالة غير معروفة</span>`}</strong>
      ${extra ? `<small>${escapeHtml(extra)}</small>` : ""}
      ${isDeveloper() ? `
        <button type="button" class="btn btn-ghost btn-sm" data-cu-test="${channel}">
          <i data-lucide="flask-conical"></i><span>اختبار آمن (للمطور)</span>
        </button>` : ""}
    </div>`;

  body.innerHTML = `
    ${state.statusError ? `<div class="alert-box alert-warning">${escapeHtml(state.statusError)} تُعرض إعدادات افتراضية، والحفظ سيحاول الاتصال بالجسر من جديد.</div>` : ""}
    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="server-cog"></i><span>حالة المزودين</span></h4>
      <div class="detail-info-grid">
        ${providerCard("email", emailCfg.configured, emailCfg.provider ? `المزود: ${EMAIL_PROVIDER_NAMES[emailCfg.provider] || emailCfg.provider}` : "")}
        <div class="info-tile cu-provider">
          <small><i data-lucide="message-circle"></i> واتساب العملاء</small>
          <strong><span class="badge badge-info">يدوي بالكامل</span></strong>
          <small>زر لكل تحديث/حالة يفتح محادثة العميل بالنص الجاهز والموظف يرسل بنفسه؛ لا API ولا ربط.</small>
        </div>
      </div>
      ${flags.length ? `
        <div class="cu-flags">
          ${flags.map(([k, v]) => `<span class="badge ${v ? "badge-success" : "badge-neutral"}"><span class="ltr-text">${escapeHtml(k)}</span>: ${v ? "مفعّل" : "مطفأ"}</span>`).join("")}
        </div>` : ""}
      <p class="form-hint">بلا مزود مهيأ لا تُدّعى أي رسالة مرسلة؛ تُحفظ في طابور واضح بحالة «في طابور المزود» حتى تكتمل التهيئة في الجسر.</p>
      <p class="form-hint">بريد الدعم الرسمي الموحّد في القوالب واللوحة والفاتورة: <span class="ltr-text">${OFFICIAL_SUPPORT_EMAIL}</span> (إعداد واحد في الجسر).</p>
      ${state.status?.flags?.["kontrol.customer_updates"] === false ? `<div class="alert-box alert-warning">مفتاح المركز مطفأ: الوحدة مخفية عن غير المطور، وظهورها لك معاينة مطور فقط.</div>` : ""}
      ${state.status?.flags?.["notifications.auto_email"] === false ? `<div class="alert-box alert-warning">البريد التلقائي مطفأ بمفتاحه: مصفوفة الأحداث أدناه نية إعداد فقط، وبلا مزود تبقى الرسائل في الطابور ومحفوظة في حساب العميل دون ادعاء إرسال.</div>` : ""}
    </section>

    ${renderProviderConfigCard()}

    <section class="glass-card section-card">
      <h4 class="section-title"><i data-lucide="grid-3x3"></i><span>مصفوفة الأحداث التلقائية × القنوات</span></h4>
      <p class="form-hint">عند تغير حالة الطلب أو الدفع أو الاشتراك يُرسل الحدث المفعّل عبر قنواته المحددة متى كانت مفاتيح القنوات مفعّلة والمزود مهيأً، مع احترام تفضيلات العميل؛ غير ذلك يُحفظ في الطابور أو لا يُرسل تلقائياً. الإرسال اليدوي من تبويب الإرسال لا يتأثر بهذه المصفوفة.</p>
      <div class="data-table-wrap">
        <table class="data-table data-table-responsive cu-matrix">
          <thead><tr><th>الحدث</th><th>مفعّل تلقائياً</th><th>بريد</th><th>واتساب يدوي</th></tr></thead>
          <tbody>
            ${TEMPLATE_KEYS.map((key) => {
              const e = draft.events[key];
              const cell = (field) => `
                <label class="switch-control" aria-label="${escapeHtml(TEMPLATE_LABELS[key])} ${field}">
                  <input type="checkbox" data-cu-event="${key}" data-cu-field="${field}"
                    ${e[field] ? "checked" : ""} ${editable ? "" : "disabled"} />
                  <span class="switch-slider"></span>
                </label>`;
              return `<tr>
                <td class="cell-primary" data-label="الحدث"><strong>${escapeHtml(state.templates?.[key]?.label || TEMPLATE_LABELS[key])}</strong><br /><small class="text-muted ltr-text">${key}</small></td>
                <td class="cell-switch" data-label="مفعّل تلقائياً">${cell("enabled")}</td><td class="cell-switch" data-label="بريد">${cell("email")}</td><td class="cell-wide" data-label="واتساب يدوي"><small class="text-muted">زر يدوي في تبويب الإرسال</small></td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
      <div class="form-group" style="margin-top:14px;">
        <label class="form-label">القناة الافتراضية عبر الجسر (واتساب يدوي دائماً)</label>
        <div class="cu-prefs-grid">
          ${["email"].map((ch) => `
            <label class="perm-check">
              <input type="checkbox" data-cu-default-channel="${ch}"
                ${draft.defaultChannels[ch] ? "checked" : ""} ${editable ? "" : "disabled"} />
              <span>${CHANNEL_LABELS[ch]}</span>
            </label>`).join("")}
        </div>
      </div>
      ${editable ? `
        <div class="cu-actions-row">
          <button type="button" class="btn btn-primary" id="cu-settings-save"><i data-lucide="save"></i><span>حفظ الإعدادات التلقائية</span></button>
        </div>` : `<p class="form-hint">عرض فقط؛ تعديل الإعدادات يحتاج صلاحية «إعدادات الأحداث والمزودين».</p>`}
    </section>
  `;

  body.querySelectorAll("[data-cu-event]").forEach((box) => box.addEventListener("change", () => {
    draft.events[box.getAttribute("data-cu-event")][box.getAttribute("data-cu-field")] = box.checked;
  }));
  body.querySelectorAll("[data-cu-default-channel]").forEach((box) => box.addEventListener("change", () => {
    draft.defaultChannels[box.getAttribute("data-cu-default-channel")] = box.checked;
  }));

  body.querySelector("#cu-settings-save")?.addEventListener("click", async (ev) => {
      const defaultChannels = ["email"].filter((ch) => draft.defaultChannels[ch]);
    if (!defaultChannels.length) return showToast("اختر قناة افتراضية واحدة على الأقل.", "warning");
    const ok = await confirmAction({
      title: "حفظ الإعدادات التلقائية",
      message: "تُحفظ مصفوفة الأحداث والقنوات في الجسر وتسري على التحديثات التلقائية القادمة. متابعة؟"
    });
    if (!ok) return;
    ev.currentTarget.disabled = true;
    try {
      const settings = { events: draft.events, defaultChannels };
      await bridgeFetch("/notifications/settings", { method: "PUT", body: { settings } });
      if (state.status) state.status.settings = settings;
      state.composer.channels = { email: defaultChannels.includes("email"), whatsapp: false };
      await logAudit("update_notification_settings", "notifications", "settings",
        `إعدادات تلقائية: ${Object.entries(draft.events).filter(([, e]) => e.enabled).length} حدثاً مفعّلاً، افتراضي ${defaultChannels.join("+")}`);
      showToast("حُفظت الإعدادات التلقائية في الجسر.", "success");
    } catch (err) {
      showToast(err.message || "تعذر حفظ الإعدادات.", "danger");
    } finally {
      ev.currentTarget.disabled = false;
    }
  });

  bindProviderConfigCard(body, container, ctx);

  body.querySelectorAll("[data-cu-test]").forEach((btn) => btn.addEventListener("click", async () => {
    if (!isDeveloper()) return;
    const channel = btn.getAttribute("data-cu-test");
    const ok = await confirmAction({
      title: "اختبار آمن للمطور",
      message: `إرسال رسالة اختبار عبر ${CHANNEL_LABELS[channel]} إلى عنوان/رقم المطور المسجل في الجسر فقط، لا إلى أي عميل. متابعة؟`
    });
    if (!ok) return;
    btn.disabled = true;
    try {
      const data = await bridgeFetch("/notifications/test", { method: "POST", body: { channel } });
      const results = Array.isArray(data.results) ? data.results : [];
      const statusText = results.length
        ? results.map((r) => `${CHANNEL_LABELS[r.channel] || r.channel}: ${SEND_STATUS[r.status]?.label || r.status}`).join("؛ ")
        : (data.message || "قبل الجسر طلب الاختبار دون نتيجة مفصلة.");
      await logAudit("test_notification_provider", "notifications", channel, `اختبار مزود ${channel}: ${statusText}`);
      showToast(`نتيجة الاختبار: ${statusText}`, results.some((r) => r.status === "sent") ? "success" : "warning", 6000);
    } catch (err) {
      showToast(err.message || "تعذر تنفيذ الاختبار.", "danger");
    } finally {
      btn.disabled = false;
    }
  }));
  refreshIcons(body);
}

/* ==========================================================================
 * تبويب السجل والإحصاءات
 * ======================================================================== */

async function loadLog() {
  try {
    const data = await bridgeFetch("/notifications/log?limit=100");
    const rawLog = Array.isArray(data.items) ? data.items
      : Array.isArray(data.entries) ? data.entries : [];
    state.log = rawLog.map((e) => ({ ...e, sentBy: e.sentBy || e.actorEmail || "" }));
    state.logError = "";
  } catch (err) {
    state.log = [];
    state.logError = `تعذر جلب سجل الإرسال من الجسر (${err.message}).`;
  }
}

function csvCell(value) {
  let text = String(value ?? "");
  // منع حقن الصيغ في جداول البيانات
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function renderLogTab(body, container, ctx) {
  if (!state.log) {
    body.innerHTML = `<div class="glass-card empty-state"><i data-lucide="loader-circle"></i><p>جارٍ جلب سجل الإرسال...</p></div>`;
    refreshIcons(body);
    loadLog().then(() => { if (state.tab === "log") renderLogTab(body, container, ctx); });
    return;
  }
  const q = state.logSearch.trim().toLowerCase();
  const entries = state.log.filter((e) => !q ||
    `${e.invoiceNumber || ""} ${e.orderId || ""} ${e.templateKey || ""} ${e.channel || ""} ${e.status || ""} ${e.sentBy || ""} ${e.error || ""}`
      .toLowerCase().includes(q));
  const count = (fn) => state.log.filter(fn).length;
  const stats = [
    { label: "إجمالي السجل", value: state.log.length, icon: "scroll-text", cls: "" },
    { label: "أُرسل", value: count((e) => e.status === "sent"), icon: "check-circle-2", cls: "green" },
    { label: "في الطابور", value: count((e) => e.status === "queued_provider" || e.status === "queued"), icon: "clock", cls: "blue" },
    { label: "فشل", value: count((e) => e.status === "failed"), icon: "alert-octagon", cls: "" },
    { label: "بريد", value: count((e) => e.channel === "email"), icon: "mail", cls: "blue" },
    { label: "واتساب يدوي", value: count((e) => e.channel === "whatsapp_manual" || e.channel === "whatsapp"), icon: "message-circle", cls: "green" }
  ];

  body.innerHTML = `
    ${state.logError ? `<div class="alert-box alert-warning">${escapeHtml(state.logError)}</div>` : ""}
    <div class="stat-grid">
      ${stats.map((s) => `
        <div class="glass-card kpi-card">
          <div class="kpi-icon ${s.cls}"><i data-lucide="${s.icon}"></i></div>
          <div class="kpi-info"><span>${s.label}</span><strong>${s.value}</strong></div>
        </div>`).join("")}
    </div>
    <section class="glass-card section-card">
      <div class="section-header">
        <h4 class="section-title"><i data-lucide="scroll-text"></i><span>سجل الإرسال (آخر 100)</span></h4>
        <div class="cu-actions-row" style="margin:0;">
          <button type="button" class="btn btn-ghost btn-sm" id="cu-log-refresh"><i data-lucide="refresh-cw"></i><span>تحديث السجل</span></button>
          <button type="button" class="btn btn-ghost btn-sm" id="cu-log-csv"><i data-lucide="file-spreadsheet"></i><span>تصدير CSV</span></button>
        </div>
      </div>
      <input type="search" id="cu-log-search" class="form-control" style="margin-bottom:12px;"
        placeholder="بحث برقم الفاتورة أو القالب أو القناة أو الحالة أو المرسل..."
        value="${escapeHtml(state.logSearch)}" />
      ${entries.length === 0 ? `
        <div class="empty-state"><i data-lucide="inbox"></i><p>لا إدخالات مطابقة في السجل.</p></div>
      ` : `
        <div class="data-table-wrap">
          <table class="data-table data-table-responsive cu-log-table">
            <thead><tr><th>الوقت</th><th>النوع/الفاتورة</th><th>القناة</th><th>القالب</th><th>الحالة</th><th>أرسله</th><th>الخطأ</th><th>إجراءات</th></tr></thead>
            <tbody>
              ${entries.map((e) => {
                const retryable = (e.status === "failed" || e.status === "queued_provider" || e.status === "queued" || e.status === "saved") &&
                  e.channel === "email" && canSendChannel("email");
                return `<tr>
                  <td data-label="الوقت">${formatDateArabic(e.createdAt)}</td>
                  <td class="cell-primary" data-label="النوع/الفاتورة"><strong>${escapeHtml(KIND_LABELS[e.kind] || e.kind || "")}</strong><br /><small class="text-muted ltr-text">${escapeHtml(e.invoiceNumber || e.orderId || "")}</small></td>
                  <td data-label="القناة"><i data-lucide="${CHANNEL_ICONS[e.channel] || "send"}"></i> ${escapeHtml(CHANNEL_LABELS[e.channel] || e.channel || "")}</td>
                  <td data-label="القالب">${escapeHtml(state.templates?.[e.templateKey]?.label || TEMPLATE_LABELS[e.templateKey] || INTERNAL_EVENT_LABELS[e.templateKey] || e.templateKey || "")}</td>
                  <td data-label="الحالة">${sendStatusBadge(e.status)}</td>
                  <td data-label="أرسله"><small class="ltr-text">${escapeHtml(e.sentBy || "—")}</small></td>
                  <td class="cell-wide" data-label="الخطأ"><small class="text-muted">${escapeHtml(e.error || "—")}</small></td>
                  <td class="cell-actions${retryable ? "" : " is-empty"}" data-label="إجراءات">${retryable ? `<div class="table-actions"><button type="button" class="btn btn-ghost btn-sm" data-cu-retry="${escapeHtml(e.id)}"><i data-lucide="rotate-ccw"></i><span>إعادة محاولة</span></button></div>` : ""}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>`}
    </section>
  `;

  const searchEl = body.querySelector("#cu-log-search");
  searchEl?.addEventListener("input", (ev) => {
    state.logSearch = ev.target.value;
    renderLogTab(body, container, ctx);
    const next = body.querySelector("#cu-log-search");
    if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
  });

  body.querySelector("#cu-log-refresh")?.addEventListener("click", async () => {
    state.log = null;
    renderLogTab(body, container, ctx);
  });

  body.querySelector("#cu-log-csv")?.addEventListener("click", () => {
    const header = ["الوقت", "النوع", "رقم الطلب", "رقم الفاتورة", "القناة", "القالب", "الحالة", "أرسله", "الخطأ"];
    const rows = entries.map((e) => [
      e.createdAt ? new Date(tsMillis(e.createdAt) || e.createdAt).toISOString() : "",
      KIND_LABELS[e.kind] || e.kind || "",
      e.orderId || "",
      e.invoiceNumber || "",
      CHANNEL_LABELS[e.channel] || e.channel || "",
      TEMPLATE_LABELS[e.templateKey] || e.templateKey || "",
      SEND_STATUS[e.status]?.label || e.status || "",
      e.sentBy || "",
      e.error || ""
    ]);
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "customer-updates-log.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast("تم تصدير السجل المعروض إلى CSV.", "success");
  });

  body.querySelectorAll("[data-cu-retry]").forEach((btn) => btn.addEventListener("click", async () => {
    const logId = btn.getAttribute("data-cu-retry");
    const entry = state.log.find((e) => String(e.id) === logId);
    const ok = await confirmAction({
      title: "إعادة محاولة الإرسال",
      message: `إعادة محاولة إرسال ${CHANNEL_LABELS[entry?.channel] || ""} للفاتورة ${entry?.invoiceNumber || entry?.orderId || ""} عبر الجسر؟`
    });
    if (!ok) return;
    btn.disabled = true;
    try {
      const data = await bridgeFetch("/notifications/retry", { method: "POST", body: { logId } });
      const results = Array.isArray(data.results) ? data.results : [];
      const statusText = results.length
        ? results.map((r) => `${CHANNEL_LABELS[r.channel] || r.channel}: ${SEND_STATUS[r.status]?.label || r.status}`).join("؛ ")
        : (data.message || "قبل الجسر إعادة المحاولة؛ حدّث السجل للتحقق من النتيجة.");
      await logAudit("retry_customer_update", entry?.kind || "notifications", entry?.orderId || logId,
        `إعادة محاولة ${entry?.channel || ""} للفاتورة ${entry?.invoiceNumber || ""}: ${statusText}`);
      showToast(statusText, results.some((r) => r.status === "sent") ? "success" : "warning", 6000);
      state.log = null;
      renderLogTab(body, container, ctx);
    } catch (err) {
      btn.disabled = false;
      showToast(err.message || "تعذرت إعادة المحاولة.", "danger");
    }
  }));
  refreshIcons(body);
}
