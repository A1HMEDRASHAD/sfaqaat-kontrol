/* ==========================================================================
   دار صفقات كتابية — محرك لوحة الإدارة السيادية (safaqat-admin)
   Firebase v10 (Auth + Firestore) + Cloudflare Worker Bridge (R2 + Sitemap)
   يشمل: عزل استوديو المطور، مفاتيح التشغيل التدريجي، استوديو الألوان والزجاجية،
   محرر المصطلحات، سلة المحذوفات (30 يوماً) والتنظيف التلقائي، اقتراحات الدعم الفني،
   رقابة وتقييد التقييمات، وإحداثيات الشحن وواتساب.
   ========================================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

/* ==========================================================================
   1. الإعدادات التأسيسية والربط السحابي
   ========================================================================== */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAI6_5EC1Z5dRZ0TKAhOv038KrvmjQyogI",
  authDomain: "safaqat-kitabiya.firebaseapp.com",
  projectId: "safaqat-kitabiya",
  storageBucket: "safaqat-kitabiya.firebasestorage.app"
};

const SYSTEM_ADMINS = [
  "rawialshamal@gmail.com",
  "a1hmedrashad@gmail.com"
];

const DEFAULT_OWNER_EMAIL = "safaqatkitabiya@gmail.com";
const DEFAULT_BRIDGE_URL = "https://safaqat-bridge.a1hmedrashad.workers.dev";
const TRASH_RETENTION_DAYS = 30;
const PROTECTED_PAGE_SLUGS = ["about", "terms", "privacy", "shipping"];

const DEFAULT_FEATURES = {
  whatsappCheckout: true,
  directPayment: false,
  cod: false,
  digitalBooks: false
};

const DEFAULT_THEME = {
  brand: "#144a3f",
  accent: "#b88435",
  ink: "#1d1914",
  inkSec: "#574e42",
  bg: "#f6f1e7",
  bgAlt: "#eae1d1",
  orb1: "#c8923e",
  orb2: "#176152",
  orb3: "#e4bf84",
  glassAlpha: 62,
  animatedBg: true
};

const THEME_PRESETS = {
  emerald: { ...DEFAULT_THEME },
  violet: {
    brand: "#4c2c69",
    accent: "#b76e79",
    ink: "#1f1826",
    inkSec: "#5b4f66",
    bg: "#f5f1f8",
    bgAlt: "#e8dff0",
    orb1: "#c98bb9",
    orb2: "#5f3b86",
    orb3: "#e5c3d1",
    glassAlpha: 60,
    animatedBg: true
  },
  rose: {
    brand: "#7c2d4b",
    accent: "#c48a47",
    ink: "#24181d",
    inkSec: "#634c54",
    bg: "#faf2f4",
    bgAlt: "#efe0e5",
    orb1: "#d68aa3",
    orb2: "#994262",
    orb3: "#eccaa5",
    glassAlpha: 60,
    animatedBg: true
  },
  royal: {
    brand: "#1a3c6b",
    accent: "#b8873c",
    ink: "#161d29",
    inkSec: "#4d596b",
    bg: "#f0f4f9",
    bgAlt: "#dfe7f2",
    orb1: "#5c8cc7",
    orb2: "#1e4d8c",
    orb3: "#d9bc86",
    glassAlpha: 60,
    animatedBg: true
  },
  sand: {
    brand: "#6b4423",
    accent: "#a86b2d",
    ink: "#231a13",
    inkSec: "#614f40",
    bg: "#f8f2e8",
    bgAlt: "#e9dcc8",
    orb1: "#d49c5d",
    orb2: "#8a5a32",
    orb3: "#e6c79c",
    glassAlpha: 62,
    animatedBg: true
  }
};

const DEFAULT_TERMS = {
  navStore: "الإصدارات والكتب",
  navAuthors: "مؤلفو الدار",
  navDigital: "المكتبة الرقمية",
  navEvents: "الفعاليات والمعارض",
  btnAddCart: "أضف إلى السلة",
  btnWhatsappOrder: "تأكيد الطلب والمتابعة عبر واتساب",
  sectionFeatured: "مختارات الدار",
  sectionLatest: "أحدث الإصدارات",
  whatsappNotice: "تأكيد طلبك عبر واتساب يسرّع من اعتماد الفاتورة وتجهيز طلبك وإيصاله إليك، وتبقى فاتورتك محفوظة في حسابك بالموقع لمتابعة حالتها.",
  reviewPolicy: "نرحب برأيك الأدبي البناء؛ يُرجى الالتزام بلغة محترمة وموضوعية. تحتفظ الإدارة بحق إخفاء التقييمات المسيئة أو تقييد الحساب المخالف.",
  locationHint: "مطلوب لإيصال طلبك بدقة: اضغط «تحديد موقعي الحالي» أو الصق رابط موقع التوصيل من خرائط جوجل (Google Maps)."
};

const STAFF_ROLE_PRESETS = {
  support: {
    title: "موظف دعم فني وخدمة قراء",
    perms: ["tickets", "orders", "reviews"],
    recTitle: "توصية النظام لدور «الدعم الفني وخدمة القراء»",
    recText: "يحتاج موظف الدعم الفني إلى الرد على تذاكر القراء، والاطلاع على حالة الطلبات للتحقق من الشحن أو تفاصيل الفاتورة عند استفسار العميل، ومتابعة التقييمات وإخفاء المخالف منها — مع بقاء الإعدادات السيادية وحذف الطلبات والكتالوج محمية للإدارة."
  },
  editor: {
    title: "محرر محتوى وكتالوج",
    perms: ["catalog", "authors", "events"],
    recTitle: "توصية النظام لدور «محرر المحتوى والكتالوج»",
    recText: "مناسب لمن يتولى إضافة الكتب والمنتجات ورفع الأغلفة وتحديث صفحات المؤلفين ونشر أخبار المعارض والفعاليات دون الوصول للطلبات أو بيانات العملاء."
  },
  shipping: {
    title: "منسق طلبات وشحن",
    perms: ["orders", "tickets"],
    recTitle: "توصية النظام لدور «منسق الطلبات والشحن»",
    recText: "مناسب لمسؤول تجهيز الشحنات الورقية ونسخ إحداثيات خرائط جوجل للمندوب وتحديث حالات الشحن وأرقام التتبع ومتابعة استفسارات التوصيل."
  },
  supervisor: {
    title: "مشرف تشغيل شامل",
    perms: ["catalog", "authors", "orders", "tickets", "reviews", "events"],
    recTitle: "توصية النظام لدور «مشرف التشغيل الشامل»",
    recText: "يمنح كافة الصلاحيات التشغيلية اليومية لإدارة الكتالوج والطلبات والدعم والتقييمات، مع إبقاء الهوية والصفحات وفريق العمل والاشتراكات محصورة بالمديرة."
  }
};

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/* ==========================================================================
   2. الحالة المركزية للتطبيق (State)
   ========================================================================== */

const state = {
  user: null,
  email: "",
  role: null, // 'sysadmin' | 'owner' | 'staff'
  staffDoc: null,
  ownerEmail: DEFAULT_OWNER_EMAIL,
  bridgeUrl: DEFAULT_BRIDGE_URL,
  store: {},
  developer: {},
  sections: [],
  products: [],
  authors: [],
  plans: [],
  subscriptions: [],
  coupons: [],
  orders: [],
  tickets: [],
  reviews: [],
  events: [],
  pages: [],
  users: [],
  staff: [],
  activeView: "overview",
  activeOrderId: null,
  confirmResolver: null
};

/* ==========================================================================
   3. أدوات مساعدة عامة
   ========================================================================== */

const $ = (id) => document.getElementById(id);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function normalizeBridgeUrl(url) {
  return String(url || DEFAULT_BRIDGE_URL).trim().replace(/\/+$/, "");
}

function toDateObj(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val.toDate === "function") return val.toDate();
  if (typeof val.seconds === "number") return new Date(val.seconds * 1000);
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateAr(val, includeTime = false) {
  const d = toDateObj(val);
  if (!d) return "—";
  try {
    return new Intl.DateTimeFormat("ar-SA", {
      year: "numeric",
      month: "short",
      day: "numeric",
      ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {})
    }).format(d);
  } catch {
    return d.toISOString().split("T")[0];
  }
}

function toInputDateValue(val) {
  const d = toDateObj(val);
  if (!d) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getCurrency() {
  return state.store?.currency || "ر.س";
}

function formatPrice(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n <= 0) return "مجاني";
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${getCurrency()}`;
}

function getFeatures() {
  return { ...DEFAULT_FEATURES, ...(state.store?.features || {}) };
}

function isDigitalEnabled() {
  return Boolean(getFeatures().digitalBooks);
}

const ARABIC_TRANSLIT_MAP = {
  "ا": "a", "أ": "a", "إ": "i", "آ": "a", "ب": "b", "ت": "t", "ث": "th",
  "ج": "j", "ح": "h", "خ": "kh", "د": "d", "ذ": "dh", "ر": "r", "ز": "z",
  "س": "s", "ش": "sh", "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "ع": "a",
  "غ": "gh", "ف": "f", "ق": "q", "ك": "k", "ل": "l", "م": "m", "ن": "n",
  "ه": "h", "ة": "a", "و": "w", "ؤ": "w", "ي": "y", "ى": "a", "ئ": "y", "ء": ""
};

function slugify(text, fallbackPrefix = "item") {
  const raw = String(text || "").trim().toLowerCase();
  if (!raw) return `${fallbackPrefix}-${Date.now().toString(36)}`;
  let transliterated = "";
  for (const ch of raw) {
    transliterated += ARABIC_TRANSLIT_MAP[ch] ?? ch;
  }
  const cleaned = transliterated
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || `${fallbackPrefix}-${Date.now().toString(36)}`;
}

function randomCouponCode(prefix = "SAFAQAT") {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${code}`;
}

function getOrderMapUrl(order) {
  if (!order) return "";
  const direct = String(order.locationUrl || order.mapsUrl || order.location?.mapsUrl || "").trim();
  if (direct) return direct;
  const lat = order.location?.lat ?? order.lat;
  const lng = order.location?.lng ?? order.lng;
  if (lat !== undefined && lng !== undefined && lat !== null && lng !== null && lat !== "" && lng !== "") {
    return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  return "";
}

function cleanPhoneForWhatsapp(phone) {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  return digits.startsWith("00") ? digits.slice(2) : digits;
}

function showToast(title, message = "", type = "info", duration = 4200) {
  const container = $("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <div>
      <div class="toast-title">${escapeHtml(title)}</div>
      ${message ? `<div class="toast-msg">${escapeHtml(message)}</div>` : ""}
    </div>
    <button type="button" class="toast-close" aria-label="إغلاق">✕</button>
  `;

  const close = () => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-8px)";
    toast.style.transition = "all 0.2s ease";
    setTimeout(() => toast.remove(), 200);
  };

  toast.querySelector(".toast-close").addEventListener("click", close);
  container.appendChild(toast);
  if (duration > 0) setTimeout(close, duration);
}

function setBtnLoading(btn, loading, loadingText = "جاري الحفظ...") {
  if (!btn) return;
  if (loading) {
    btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="width:15px;height:15px;border-width:2px;"></span><span>${escapeHtml(loadingText)}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
  }
}

/* ==========================================================================
   4. النوافذ المنبثقة ونظام التأكيد الأمني
   ========================================================================== */

function openModal(modalId) {
  const backdrop = $("modal-backdrop");
  if (!backdrop) return;
  $$(".modal-dialog", backdrop).forEach((d) => d.classList.add("hidden"));
  const target = $(modalId);
  if (!target) return;
  backdrop.classList.remove("hidden");
  backdrop.setAttribute("aria-hidden", "false");
  target.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeAllModals() {
  const backdrop = $("modal-backdrop");
  if (!backdrop) return;
  $$(".modal-dialog", backdrop).forEach((d) => d.classList.add("hidden"));
  backdrop.classList.add("hidden");
  backdrop.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  if (state.confirmResolver) {
    const resolve = state.confirmResolver;
    state.confirmResolver = null;
    resolve(false);
  }
}

function confirmAction(title, message, confirmLabel = "تأكيد التنفيذ") {
  return new Promise((resolve) => {
    $("confirm-title").textContent = title;
    $("confirm-message").textContent = message;
    $("btn-confirm-ok").textContent = confirmLabel;
    state.confirmResolver = resolve;
    openModal("modal-confirm");
  });
}

/* ==========================================================================
   5. الجسر السحابي (Cloudflare Worker — فحص / رفع / حذف نظيف)
   ========================================================================== */

async function checkBridgeHealth(silent = true) {
  const dot = $("bridge-dot");
  const label = $("bridge-label");
  const diagStatus = $("diag-bridge-status");
  const diagR2 = $("diag-r2-status");
  const diagSitemap = $("diag-sitemap-link");

  const baseUrl = normalizeBridgeUrl(state.bridgeUrl);
  if (diagSitemap) {
    diagSitemap.href = `${baseUrl}/sitemap.xml`;
  }

  if (dot) dot.className = "status-dot dot-busy";
  if (label) label.textContent = "جاري الفحص...";

  try {
    const res = await fetch(`${baseUrl}/health`, { method: "GET", cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const ok = Boolean(data?.ok);
    const r2Ok = Boolean(data?.r2Bound);

    if (ok && r2Ok) {
      if (dot) dot.className = "status-dot dot-ok";
      if (label) label.textContent = "الجسر متصل";
      if (diagStatus) diagStatus.textContent = "متصل ويعمل بكفاءة";
      if (diagR2) diagR2.textContent = "مربوط (safaqat-files)";
      if (!silent) showToast("الاتصال سليم", "الجسر السحابي وحاوية التخزين R2 يعملان بنجاح.", "success");
      return true;
    }

    if (dot) dot.className = "status-dot dot-err";
    if (label) label.textContent = "R2 غير مربوط";
    if (diagStatus) diagStatus.textContent = ok ? "يعمل (ينقص ربط R2)" : "استجابة غير متوقعة";
    if (diagR2) diagR2.textContent = r2Ok ? "مربوط" : "غير مربوط (SAFAQAT_BUCKET)";
    if (!silent) showToast("تنبيه الربط", "الجسر يعمل لكن حاوية SAFAQAT_BUCKET غير مربوطة بعد.", "warning");
    return false;
  } catch (err) {
    if (dot) dot.className = "status-dot dot-err";
    if (label) label.textContent = "تعذّر الاتصال";
    if (diagStatus) diagStatus.textContent = `غير متصل (${err.message})`;
    if (diagR2) diagR2.textContent = "غير معروف";
    if (!silent) showToast("تعذّر الوصول للجسر", "تأكد من صحة رابط Cloudflare Worker واتصال الإنترنت.", "error");
    return false;
  }
}

async function uploadToBridge(file, folder) {
  if (!state.user) throw new Error("يجب تسجيل الدخول أولاً.");
  if (!file) throw new Error("لم يتم اختيار ملف.");

  const token = await state.user.getIdToken();
  const baseUrl = normalizeBridgeUrl(state.bridgeUrl);
  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);

  const res = await fetch(`${baseUrl}/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `فشل رفع الملف (رمز ${res.status})`);
  }
  return data;
}

async function deleteFromBridge(key) {
  if (!key || !state.user) return;
  try {
    const token = await state.user.getIdToken();
    const baseUrl = normalizeBridgeUrl(state.bridgeUrl);
    await fetch(`${baseUrl}/delete`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ key })
    });
  } catch {
    // لا نُوقف التدفق إذا كان الملف محذوفاً مسبقاً
  }
}

/* ==========================================================================
   6. نظام الصلاحيات والعزل التام للمطور + مفاتيح التشغيل التدريجي
   ========================================================================== */

function isSysAdmin() {
  return state.role === "sysadmin";
}

function isOwnerOrAbove() {
  return state.role === "sysadmin" || state.role === "owner";
}

function hasPerm(permKey) {
  if (permKey === "sysadmin_only") return isSysAdmin();
  if (isOwnerOrAbove()) return true;
  if (state.role !== "staff" || !state.staffDoc?.active) return false;
  const perms = Array.isArray(state.staffDoc.permissions) ? state.staffDoc.permissions : [];
  if (permKey === "owner_only") return false;
  if (permKey === "catalog") return perms.includes("catalog") || perms.includes("authors");
  if (permKey === "operations") {
    return perms.includes("orders") || perms.includes("tickets") || perms.includes("reviews") || perms.includes("events");
  }
  return perms.includes(permKey);
}

async function resolveUserRole(email) {
  const lower = normalizeEmail(email);

  if (SYSTEM_ADMINS.includes(lower)) {
    try {
      const accessSnap = await getDoc(doc(db, "system", "access"));
      if (accessSnap.exists() && accessSnap.data().ownerEmail) {
        state.ownerEmail = normalizeEmail(accessSnap.data().ownerEmail);
      }
    } catch {
      state.ownerEmail = DEFAULT_OWNER_EMAIL;
    }
    return { role: "sysadmin", staffDoc: null };
  }

  let ownerEmail = DEFAULT_OWNER_EMAIL;
  try {
    const accessSnap = await getDoc(doc(db, "system", "access"));
    if (accessSnap.exists() && accessSnap.data().ownerEmail) {
      ownerEmail = normalizeEmail(accessSnap.data().ownerEmail);
    }
  } catch {
    ownerEmail = DEFAULT_OWNER_EMAIL;
  }
  state.ownerEmail = ownerEmail;

  if (lower === ownerEmail) {
    return { role: "owner", staffDoc: null };
  }

  try {
    const staffSnap = await getDoc(doc(db, "staff", lower));
    if (staffSnap.exists() && staffSnap.data().active === true) {
      return { role: "staff", staffDoc: { id: staffSnap.id, ...staffSnap.data() } };
    }
  } catch {
    // غير مخوّل
  }

  return { role: null, staffDoc: null };
}

function applyRoleAndFeatureVisibility() {
  const digitalOn = isDigitalEnabled();

  // 1. عزل العناصر حسب الصلاحية + حالة الميزة
  $$("[data-perm], [data-feature]").forEach((el) => {
    const reqPerm = el.dataset.perm;
    const reqFeature = el.dataset.feature;
    let visible = true;

    if (reqPerm && !hasPerm(reqPerm)) visible = false;
    if (reqFeature === "digital" && !digitalOn) visible = false;

    el.classList.toggle("hidden", !visible);
  });

  // 2. التبويبات الفرعية للموظفين
  const subtabPermMap = {
    products: "catalog",
    authors: "authors",
    sections: "owner_only",
    trash: "catalog",
    orders: "orders",
    tickets: "tickets",
    reviews: "reviews",
    events: "events",
    users: "owner_only"
  };

  Object.entries(subtabPermMap).forEach(([subtabName, perm]) => {
    const btn = document.querySelector(`.subtab[data-subtab="${subtabName}"]`);
    if (btn) {
      btn.classList.toggle("hidden", !hasPerm(perm));
    }
  });

  // 3. تحديث اسم تبويب العروض والاشتراكات حسب وضع الكتب الرقمية
  const subsNavLabel = $("nav-label-subs");
  if (subsNavLabel) {
    subsNavLabel.textContent = digitalOn ? "العروض والاشتراكات" : "الكوبونات والعروض";
  }

  // 4. زر الذهاب إلى المتجر العام — متاح للجميع متى ما وُجد رابط معتمد
  const visitBtn = $("btn-visit-store");
  const liveStoreUrl = String(state.store?.storeUrl || state.store?.siteUrl || "").trim();
  if (visitBtn) {
    if (liveStoreUrl) {
      visitBtn.href = liveStoreUrl;
      visitBtn.classList.remove("hidden");
    } else {
      visitBtn.classList.add("hidden");
    }
  }

  // 5. شارة الدور في الشريط العلوي
  const roleBadge = $("current-user-role");
  if (roleBadge) {
    if (state.role === "sysadmin") {
      roleBadge.textContent = "مطور النظام";
      roleBadge.className = "role-badge role-sys";
    } else if (state.role === "owner") {
      roleBadge.textContent = "إدارة الدار";
      roleBadge.className = "role-badge";
    } else {
      roleBadge.textContent = state.staffDoc?.title || "موظف";
      roleBadge.className = "role-badge";
    }
  }

  // 6. عرض وضع التشغيل الحالي في بطاقة تشخيص المطور
  const diagModes = $("diag-active-modes");
  if (diagModes) {
    const f = getFeatures();
    const activeLabels = [];
    if (f.whatsappCheckout) activeLabels.push("واتساب");
    if (f.directPayment) activeLabels.push("دفع مباشر");
    if (f.cod) activeLabels.push("عند الاستلام");
    activeLabels.push(f.digitalBooks ? "ورقي + رقمي" : "ورقي فقط");
    diagModes.textContent = activeLabels.join(" · ");
  }

  // تأكد من عدم بقاء قسم مخفي نشطاً
  const activeSec = $(`view-${state.activeView}`);
  if (activeSec && activeSec.classList.contains("hidden")) {
    switchView("overview");
  }
}

/* ==========================================================================
   7. الهوية والشعار المفرغ + استوديو الألوان والزجاجية الحية
   ========================================================================== */

function applyThemeUI(themeObj = {}) {
  const t = { ...DEFAULT_THEME, ...(themeObj || {}) };
  const root = document.documentElement;
  const alphaNum = Math.min(88, Math.max(35, Number(t.glassAlpha) || 62));

  root.style.setProperty("--brand", t.brand);
  root.style.setProperty("--accent", t.accent);
  root.style.setProperty("--ink-primary", t.ink);
  root.style.setProperty("--ink-secondary", t.inkSec);
  root.style.setProperty("--bg-ivory", t.bg);
  root.style.setProperty("--bg-parchment", t.bgAlt);
  root.style.setProperty("--orb-1", t.orb1);
  root.style.setProperty("--orb-2", t.orb2);
  root.style.setProperty("--orb-3", t.orb3);
  root.style.setProperty("--glass-alpha", (alphaNum / 100).toFixed(2));

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", t.bg);

  document.body.classList.toggle("no-animated-bg", t.animatedBg === false);
}

function applyBrandingUI(store = {}) {
  const name = store.storeName || "دار صفقات كتابية";
  const heroTitle = store.heroTitle || name;
  const tagline = store.tagline || "إدارة هادئة ومنظمة لإصدارات الدار، الطلبات، والمؤلفين.";
  const logoUrl = String(store.logoUrl || "").trim();

  document.title = `لوحة إدارة ${name}`;
  if ($("topbar-store-name")) $("topbar-store-name").textContent = name;
  if ($("hero-store-title")) $("hero-store-title").textContent = heroTitle;
  if ($("hero-store-tagline")) $("hero-store-tagline").textContent = tagline;

  const slots = [
    { img: $("auth-logo-img"), fallback: $("auth-brand-text") },
    { img: $("topbar-logo-img"), fallback: $("topbar-brand-text") },
    { img: $("hero-logo-img"), fallback: $("hero-brand-fallback") }
  ];

  slots.forEach(({ img, fallback }) => {
    if (!img || !fallback) return;
    if (logoUrl) {
      img.src = logoUrl;
      img.classList.remove("hidden");
      fallback.classList.add("hidden");
    } else {
      img.removeAttribute("src");
      img.classList.add("hidden");
      fallback.classList.remove("hidden");
    }
  });

  applyThemeUI({
    ...(store.theme || {}),
    animatedBg: store.theme?.animatedBg ?? store.animatedBg ?? true
  });
}

async function preloadPublicBranding() {
  try {
    const snap = await getDoc(doc(db, "settings", "store"));
    if (snap.exists()) {
      state.store = snap.data();
      applyBrandingUI(state.store);
    }
  } catch {
    applyThemeUI(DEFAULT_THEME);
  }
}

/* ==========================================================================
   8. التنظيف التلقائي لسلة المحذوفات (مهلة 30 يوماً)
   ========================================================================== */

async function permanentlyDeleteProductRecord(prod) {
  if (!prod?.id) return;
  if (prod.coverKey) await deleteFromBridge(prod.coverKey);
  if (prod.previewKey) await deleteFromBridge(prod.previewKey);
  const assetSnap = await getDoc(doc(db, "digital_assets", prod.id)).catch(() => null);
  if (assetSnap?.exists()) {
    if (assetSnap.data().fileKey) await deleteFromBridge(assetSnap.data().fileKey);
    await deleteDoc(doc(db, "digital_assets", prod.id)).catch(() => {});
  }
  await deleteDoc(doc(db, "products", prod.id));
}

async function purgeExpiredTrash(silent = true) {
  const now = Date.now();
  const expired = state.products.filter((p) => {
    if (!p.trashed) return false;
    const purgeDate = toDateObj(p.purgeAt);
    if (purgeDate) return purgeDate.getTime() <= now;
    const trashedDate = toDateObj(p.trashedAt);
    if (trashedDate) return trashedDate.getTime() + TRASH_RETENTION_DAYS * 86400000 <= now;
    return false;
  });

  if (!expired.length) {
    if (!silent) showToast("سلة المحذوفات نظيفة", "لا توجد أعمال انتهت مهلة الـ 30 يوماً الخاصة بها.", "info");
    return 0;
  }

  let purged = 0;
  for (const prod of expired) {
    try {
      await permanentlyDeleteProductRecord(prod);
      purged++;
    } catch (err) {
      console.warn("تعذر حذف عنصر منتهي:", prod.id, err.message);
    }
  }

  if (purged > 0) {
    state.products = state.products.filter((p) => !expired.some((e) => e.id === p.id));
    if (!silent) {
      showToast("تم التنظيف النهائي", `تم حذف ${purged} أعمال منتهية المهلة نهائياً من القاعدة ومخزن الملفات.`, "success");
    }
  }
  return purged;
}

/* ==========================================================================
   9. تحميل كافة بيانات قاعدة البيانات (Firestore)
   ========================================================================== */

async function safeGetCollection(name) {
  try {
    const snap = await getDocs(collection(db, name));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn(`تعذر جلب مجموعة ${name}:`, err.message);
    return [];
  }
}

async function loadAllData(showNotify = false) {
  const tasks = [
    getDoc(doc(db, "settings", "store")).catch(() => null),
    getDoc(doc(db, "settings", "internal")).catch(() => null),
    isSysAdmin() ? getDoc(doc(db, "settings", "developer")).catch(() => null) : Promise.resolve(null),
    safeGetCollection("sections"),
    safeGetCollection("products"),
    safeGetCollection("authors"),
    safeGetCollection("plans"),
    safeGetCollection("orders"),
    safeGetCollection("tickets"),
    safeGetCollection("reviews"),
    safeGetCollection("events"),
    safeGetCollection("pages")
  ];

  if (isOwnerOrAbove()) {
    tasks.push(
      safeGetCollection("subscriptions"),
      safeGetCollection("coupons"),
      safeGetCollection("users"),
      safeGetCollection("staff")
    );
  }

  const results = await Promise.all(tasks);

  const storeSnap = results[0];
  const internalSnap = results[1];
  const devSnap = results[2];

  state.store = storeSnap && storeSnap.exists() ? storeSnap.data() : state.store || {};
  state.bridgeUrl =
    internalSnap && internalSnap.exists() && internalSnap.data().bridgeUrl
      ? normalizeBridgeUrl(internalSnap.data().bridgeUrl)
      : DEFAULT_BRIDGE_URL;
  state.developer = devSnap && devSnap.exists() ? devSnap.data() : {};

  state.sections = results[3].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  state.products = results[4].sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.authors = results[5].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));
  state.plans = results[6].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  state.orders = results[7].sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.tickets = results[8].sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.reviews = results[9].sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.events = results[10].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  state.pages = results[11].sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "ar"));

  if (isOwnerOrAbove()) {
    const rawSubs = results[12] || [];
    const rawCoupons = results[13] || [];
    const rawUsers = results[14] || [];
    const rawStaff = results[15] || [];

    state.subscriptions = rawSubs
      .filter((s) => isSysAdmin() || !SYSTEM_ADMINS.includes(normalizeEmail(s.id)))
      .sort((a, b) => (toDateObj(b.updatedAt)?.getTime() || 0) - (toDateObj(a.updatedAt)?.getTime() || 0));

    state.coupons = rawCoupons.sort(
      (a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0)
    );

    state.users = rawUsers
      .filter((u) => isSysAdmin() || !SYSTEM_ADMINS.includes(normalizeEmail(u.email)))
      .sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));

    state.staff = rawStaff.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));
  }

  // تنظيف تلقائي لأي كتاب تجاوز 30 يوماً في سلة المحذوفات
  await purgeExpiredTrash(true);

  applyBrandingUI(state.store);
  applyRoleAndFeatureVisibility();
  renderAll();
  if (isSysAdmin()) checkBridgeHealth(true);

  if (showNotify) {
    showToast("تم التحديث", "جُلبت أحدث بيانات الدار من السحابة بنجاح.", "success");
  }
}

/* ==========================================================================
   10. دوال العرض الشاملة (Renderers)
   ========================================================================== */

function renderAll() {
  renderStats();
  populateProductSectionFilter();
  renderProducts();
  renderTrash();
  renderAuthors();
  renderSections();
  renderSubscriptions();
  renderCoupons();
  renderPlans();
  renderOrders();
  renderTickets();
  renderReviews();
  renderEvents();
  renderUsers();
  renderPages();
  renderStaff();
  fillBrandingForm();
  if (isSysAdmin()) {
    fillDevFlagsForm();
    fillDevThemeForm();
    fillDevTermsForm();
    fillSeoForm();
    fillSystemForms();
  }
}

function isSubCurrentlyActive(sub) {
  if (!sub || sub.active !== true) return false;
  if (sub.lifetime === true) return true;
  const exp = toDateObj(sub.expiresAt);
  return exp ? exp.getTime() > Date.now() : false;
}

function renderStats() {
  const activeProducts = state.products.filter((p) => !p.trashed);
  const publishedProducts = activeProducts.filter((p) => p.published !== false).length;
  const activeSubs = state.subscriptions.filter(isSubCurrentlyActive).length;
  const pendingOrders = state.orders.filter((o) => o.status === "pending").length;
  const openTickets = state.tickets.filter((t) => t.status === "open").length;

  $("stat-products").textContent = activeProducts.length;
  $("stat-products-sub").textContent = `${publishedProducts} منشور في المتجر`;
  $("stat-authors").textContent = state.authors.length;
  $("stat-authors-sub").textContent = `${state.authors.filter((a) => a.visible !== false).length} صفحة ظاهرة`;
  $("stat-subs").textContent = isOwnerOrAbove() ? activeSubs : "—";
  $("stat-subs-sub").textContent = isOwnerOrAbove()
    ? `من أصل ${state.subscriptions.length} سجل`
    : "لصلاحية الإدارة فقط";
  $("stat-orders").textContent = pendingOrders;
  $("stat-tickets-sub").textContent = `${openTickets} تذكرة دعم مفتوحة`;

  const opsTotal = pendingOrders + openTickets;
  const badge = $("nav-badge-ops");
  if (badge) {
    badge.textContent = opsTotal;
    badge.classList.toggle("hidden", opsTotal <= 0);
  }
}

/* --- 10.1 الكتب والمنتجات النشطة --- */

function populateProductSectionFilter() {
  const select = $("filter-product-section");
  if (!select) return;
  const current = select.value;
  select.innerHTML = `<option value="">كل الأقسام</option>` +
    state.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("");
  select.value = current;
}

function getProductModeInfo(p) {
  const paper = p.paperAvailable !== false;
  const digital = Boolean(p.digitalAvailable) && isDigitalEnabled();
  if (paper && digital) return { code: "hybrid", label: "ورقي + رقمي", cls: "pill-accent" };
  if (digital && !paper) return { code: "digital_only", label: "رقمي فقط", cls: "pill-info" };
  return { code: "paper_only", label: "ورقي فقط", cls: "pill-neutral" };
}

function renderProducts() {
  const container = $("list-products");
  if (!container) return;

  const q = String($("search-products")?.value || "").trim().toLowerCase();
  const secFilter = $("filter-product-section")?.value || "";
  const statusFilter = $("filter-product-status")?.value || "";

  const filtered = state.products.filter((p) => {
    if (p.trashed) return false;
    if (secFilter && p.sectionId !== secFilter) return false;
    const mode = getProductModeInfo(p).code;
    if (statusFilter === "published" && p.published === false) return false;
    if (statusFilter === "draft" && p.published !== false) return false;
    if (statusFilter === "paper_only" && mode !== "paper_only") return false;
    if (statusFilter === "digital_only" && mode !== "digital_only") return false;
    if (statusFilter === "hybrid" && mode !== "hybrid") return false;
    if (q) {
      const hay = `${p.title || ""} ${p.authorName || ""} ${p.sectionName || ""} ${p.subsection || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد أعمال مطابقة حالياً</p>
        <p class="empty-state-desc">ابدأ بإضافة كتاب أو منتج جديد، أو غيّر معايير البحث والتصفية.</p>
      </div>`;
    return;
  }

  const digitalOn = isDigitalEnabled();

  container.innerHTML = filtered.map((p) => {
    const coverHtml = p.coverUrl
      ? `<img src="${escapeHtml(p.coverUrl)}" class="item-cover" alt="${escapeHtml(p.title)}" loading="lazy">`
      : `<div class="item-cover-placeholder">${escapeHtml((p.title || "ص").slice(0, 1))}</div>`;

    const mode = getProductModeInfo(p);
    let priceDisplay = "";
    if (mode.code === "digital_only") {
      priceDisplay = `<strong>${p.freeRead ? "قراءة مجانية" : "ضمن الاشتراك الرقمي"}</strong>`;
    } else if (p.salePrice && Number(p.salePrice) > 0) {
      priceDisplay = `<strong>${escapeHtml(formatPrice(p.salePrice))}</strong> <span style="text-decoration:line-through;opacity:.6;font-size:.8em;">${escapeHtml(formatPrice(p.price))}</span>`;
    } else {
      priceDisplay = `<strong>${escapeHtml(formatPrice(p.price))}</strong>`;
    }

    const tags = [
      p.published !== false
        ? `<span class="pill-tag pill-ok">منشور</span>`
        : `<span class="pill-tag pill-neutral">مسودة</span>`,
      `<span class="pill-tag ${mode.cls}">${mode.label}</span>`
    ];
    if (p.featured) tags.push(`<span class="pill-tag pill-accent">مميز</span>`);
    if (digitalOn && p.freeRead) tags.push(`<span class="pill-tag pill-ok">قراءة مجانية</span>`);
    if (digitalOn && p.hasDigitalFile) tags.push(`<span class="pill-tag pill-info">ملف مرفوع</span>`);

    return `
      <article class="item-card">
        <div class="item-head">
          ${coverHtml}
          <div class="item-body">
            <h4 class="item-title">${escapeHtml(p.title)}</h4>
            <p class="item-subtitle">${escapeHtml(p.authorName || p.sectionName || "عمل بدون تصنيف")}</p>
            <div class="item-meta">
              ${escapeHtml(p.sectionName || "—")}${p.subsection ? ` · ${escapeHtml(p.subsection)}` : ""}
            </div>
            <div class="item-tags">${tags.join("")}</div>
          </div>
        </div>
        <div class="item-footer">
          <div class="item-meta" style="margin:0;">${priceDisplay}</div>
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-product="${escapeHtml(p.id)}">تعديل</button>
            <button type="button" class="btn btn-danger btn-xs" data-trash-product="${escapeHtml(p.id)}">حذف</button>
          </div>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.2 سلة المحذوفات المؤجلة (30 يوماً) --- */

function renderTrash() {
  const container = $("list-trash");
  const badge = $("badge-trash-count");
  const trashed = state.products.filter((p) => p.trashed === true);

  if (badge) {
    badge.textContent = trashed.length;
    badge.classList.toggle("hidden", trashed.length === 0);
  }

  if (!container) return;
  if (!trashed.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">سلة المحذوفات فارغة</p>
        <p class="empty-state-desc">عند حذف أي كتاب أو منتج سيُنقل هنا بمهلة 30 يوماً قبل الحذف النهائي.</p>
      </div>`;
    return;
  }

  const now = Date.now();
  container.innerHTML = trashed.map((p) => {
    const purgeDate = toDateObj(p.purgeAt) || new Date((toDateObj(p.trashedAt)?.getTime() || now) + TRASH_RETENTION_DAYS * 86400000);
    const daysLeft = Math.max(0, Math.ceil((purgeDate.getTime() - now) / 86400000));

    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(p.title)}</h4>
            <span class="pill-tag pill-warn">الحذف النهائي بعد ${daysLeft} ${daysLeft === 1 ? "يوم" : "يوماً"}</span>
          </div>
          <p class="row-sub">${escapeHtml(p.authorName || p.sectionName || "—")} · نُقل للسلة في ${escapeHtml(formatDateAr(p.trashedAt))}</p>
          <div class="row-meta">موعد التنظيف التلقائي من قاعدة البيانات ومخزن الملفات: ${escapeHtml(formatDateAr(purgeDate))}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-success btn-xs" data-restore-product="${escapeHtml(p.id)}">استعادة للمتجر</button>
          <button type="button" class="btn btn-danger btn-xs" data-purge-product="${escapeHtml(p.id)}">حذف نهائي الآن</button>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.3 المؤلفون --- */

function renderAuthors() {
  const container = $("list-authors");
  if (!container) return;

  const q = String($("search-authors")?.value || "").trim().toLowerCase();
  const filtered = state.authors.filter((a) => {
    if (!q) return true;
    return `${a.name || ""} ${a.email || ""} ${a.bio || ""}`.toLowerCase().includes(q);
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا يوجد مؤلفون مسجلون بعد</p>
        <p class="empty-state-desc">أضف مؤلفي الدار لإنشاء صفحاتهم المستقلة وربط أعمالهم تلقائياً.</p>
      </div>`;
    return;
  }

  const digitalOn = isDigitalEnabled();

  container.innerHTML = filtered.map((a) => {
    const booksCount = state.products.filter((p) => !p.trashed && p.authorId === a.id).length;
    const avatarHtml = a.photoUrl
      ? `<img src="${escapeHtml(a.photoUrl)}" class="item-avatar" alt="${escapeHtml(a.name)}" loading="lazy">`
      : `<div class="item-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:700;color:var(--brand);">${escapeHtml((a.name || "م").slice(0, 1))}</div>`;

    const tags = [
      a.visible !== false
        ? `<span class="pill-tag pill-ok">ظاهر</span>`
        : `<span class="pill-tag pill-neutral">مخفي</span>`,
      `<span class="pill-tag pill-info">${booksCount} أعمال</span>`
    ];
    if (digitalOn && a.freeOwnBooks !== false) {
      tags.push(`<span class="pill-tag pill-accent">يقرأ كتبه مجاناً</span>`);
    }

    return `
      <article class="item-card">
        <div class="item-head">
          ${avatarHtml}
          <div class="item-body">
            <h4 class="item-title">${escapeHtml(a.name)}</h4>
            ${a.email ? `<p class="item-subtitle" dir="ltr" style="text-align:right;">${escapeHtml(a.email)}</p>` : ""}
            <div class="item-tags">${tags.join("")}</div>
          </div>
        </div>
        <div class="item-footer">
          <span class="item-meta" style="margin:0;">${isSysAdmin() ? `/${escapeHtml(a.slug || a.id)}` : `${booksCount} إصدارات`}</span>
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-author="${escapeHtml(a.id)}">تعديل</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-author="${escapeHtml(a.id)}">حذف</button>
          </div>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.4 الأقسام الديناميكية --- */

function renderSections() {
  const container = $("list-sections");
  if (!container) return;

  if (!state.sections.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد أقسام بعد</p>
        <p class="empty-state-desc">أضف أول قسم (مثل: الروايات، الفكر والأدب، إكسسوارات القراءة) ليظهر في المتجر.</p>
      </div>`;
    return;
  }

  const typeLabel = {
    book: "كتب وإصدارات",
    accessory: "إكسسوارات ومنتجات",
    mixed: "مختلط"
  };

  container.innerHTML = state.sections.map((s) => {
    const subs = Array.isArray(s.subsections) ? s.subsections : [];
    const count = state.products.filter((p) => !p.trashed && p.sectionId === s.id).length;
    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(s.name)}</h4>
            <span class="pill-tag pill-info">${escapeHtml(typeLabel[s.type] || "كتب")}</span>
            ${s.visible !== false
              ? `<span class="pill-tag pill-ok">ظاهر</span>`
              : `<span class="pill-tag pill-neutral">مخفي</span>`}
            <span class="pill-tag pill-neutral">الترتيب: ${escapeHtml(s.order ?? 1)}</span>
            <span class="pill-tag pill-accent">${count} أعمال</span>
          </div>
          <p class="row-sub">
            ${subs.length ? `التصنيفات الفرعية: ${escapeHtml(subs.join(" · "))}` : "بدون تصنيفات فرعية"}
          </p>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-soft btn-xs" data-edit-section="${escapeHtml(s.id)}">تعديل</button>
          <button type="button" class="btn btn-danger btn-xs" data-del-section="${escapeHtml(s.id)}">حذف</button>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.5 الاشتراكات --- */

function renderSubscriptions() {
  const container = $("list-subs");
  if (!container) return;

  const q = String($("search-subs")?.value || "").trim().toLowerCase();
  const statusFilter = $("filter-subs-status")?.value || "";

  const filtered = state.subscriptions.filter((s) => {
    const activeNow = isSubCurrentlyActive(s);
    if (statusFilter === "active" && !activeNow) return false;
    if (statusFilter === "expired" && activeNow) return false;
    if (q) {
      const hay = `${s.id || ""} ${s.email || ""} ${s.note || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد اشتراكات مطابقة</p>
        <p class="empty-state-desc">يمكنك تفعيل اشتراك لأي قارئ أو كاتب فوراً عبر زر «تفعيل اشتراك بالبريد».</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered.map((s) => {
    const activeNow = isSubCurrentlyActive(s);
    const expiryLabel = s.lifetime ? "مفتوح مدى الحياة" : `ينتهي في: ${formatDateAr(s.expiresAt)}`;

    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title" dir="ltr">${escapeHtml(s.email || s.id)}</h4>
            ${activeNow
              ? `<span class="pill-tag pill-ok">نشط</span>`
              : `<span class="pill-tag pill-danger">منتهي / متوقف</span>`}
            ${s.lifetime ? `<span class="pill-tag pill-accent">مدى الحياة</span>` : ""}
          </div>
          <p class="row-sub">${escapeHtml(expiryLabel)}${s.note ? ` · ${escapeHtml(s.note)}` : ""}</p>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-soft btn-xs" data-edit-sub="${escapeHtml(s.id)}">تعديل / تمديد</button>
          <button type="button" class="btn btn-danger btn-xs" data-del-sub="${escapeHtml(s.id)}">إلغاء</button>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.6 الكوبونات مع عرض سجل من استخدمها --- */

function renderCoupons() {
  const container = $("list-coupons");
  if (!container) return;

  if (!state.coupons.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد كوبونات بعد</p>
        <p class="empty-state-desc">أنشئ كوبونات خصم مرنة للكتب والمنتجات أو كوبونات هدية.</p>
      </div>`;
    return;
  }

  const scopeLabels = {
    all: "الكل",
    subscriptions: "الاشتراكات فقط",
    products: "الكتب والمنتجات فقط"
  };

  container.innerHTML = state.coupons.map((c) => {
    let desc = "";
    if (c.type === "free_sub") {
      desc = `اشتراك مجاني 100% لمدة ${c.subDays || 30} يوماً`;
    } else if (c.type === "percent") {
      desc = `خصم ${c.value || 0}%`;
    } else {
      desc = `خصم ثابت ${formatPrice(c.value)}`;
    }

    const used = Number(c.usedCount) || 0;
    const max = Number(c.maxUses) || 1;
    const exhausted = used >= max;
    const expDate = toDateObj(c.expiresAt);
    const expired = expDate && expDate.getTime() < Date.now();
    const isWorking = c.active !== false && !exhausted && !expired;
    const usedBy = Array.isArray(c.usedBy) ? c.usedBy : [];

    return `
      <article class="item-card">
        <div class="item-body">
          <div class="row-head">
            <h4 class="item-title" dir="ltr" style="letter-spacing:0.04em;">${escapeHtml(c.code || c.id)}</h4>
            ${isWorking
              ? `<span class="pill-tag pill-ok">فعّال</span>`
              : `<span class="pill-tag pill-danger">${exhausted ? "مستنفد" : expired ? "منتهي" : "متوقف"}</span>`}
          </div>
          <p class="item-subtitle">${escapeHtml(desc)}</p>
          <div class="item-meta">
            الاستخدام: ${used} / ${max} · النطاق: ${escapeHtml(scopeLabels[c.scope] || "الكل")}
            ${expDate ? ` · ينتهي ${formatDateAr(expDate)}` : ""}
          </div>
          ${c.note ? `<div class="item-meta">${escapeHtml(c.note)}</div>` : ""}
          ${usedBy.length
            ? `<div class="item-meta" style="margin-top:8px;"><strong>استخدمه:</strong> <span dir="ltr">${escapeHtml(usedBy.slice(0, 4).join("، "))}${usedBy.length > 4 ? ` (+${usedBy.length - 4})` : ""}</span></div>`
            : ""}
        </div>
        <div class="item-footer">
          <button type="button" class="btn btn-ghost btn-xs" data-copy-coupon="${escapeHtml(c.code || c.id)}">نسخ الرمز</button>
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-coupon="${escapeHtml(c.id)}">تعديل</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-coupon="${escapeHtml(c.id)}">حذف</button>
          </div>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.7 باقات الاشتراك --- */

function renderPlans() {
  const container = $("list-plans");
  if (!container) return;

  if (!state.plans.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد باقات اشتراك بعد</p>
        <p class="empty-state-desc">أضف باقات الاشتراك الشهرية أو السنوية لعرضها للقراء في الموقع.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.plans.map((p) => {
    const features = Array.isArray(p.features) ? p.features : [];
    return `
      <article class="item-card">
        <div class="item-body">
          <div class="row-head">
            <h4 class="item-title">${escapeHtml(p.title)}</h4>
            ${p.badge ? `<span class="pill-tag pill-accent">${escapeHtml(p.badge)}</span>` : ""}
            ${p.active !== false
              ? `<span class="pill-tag pill-ok">مفعّلة</span>`
              : `<span class="pill-tag pill-neutral">مخفية</span>`}
          </div>
          <p class="item-subtitle"><strong>${escapeHtml(formatPrice(p.price))}</strong> · لمدة ${escapeHtml(p.days || 30)} يوماً</p>
          ${features.length
            ? `<div class="item-meta">${features.slice(0, 3).map((f) => `• ${escapeHtml(f)}`).join("<br>")}</div>`
            : ""}
        </div>
        <div class="item-footer">
          <span class="item-meta" style="margin:0;">الترتيب: ${escapeHtml(p.order ?? 1)}</span>
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-plan="${escapeHtml(p.id)}">تعديل</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-plan="${escapeHtml(p.id)}">حذف</button>
          </div>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.8 الطلبات والشحن --- */

const ORDER_STATUS_META = {
  pending: { label: "بانتظار المراجعة", cls: "pill-warn" },
  processing: { label: "قيد التجهيز / الشحن", cls: "pill-info" },
  completed: { label: "مكتمل / معتمد", cls: "pill-ok" },
  rejected: { label: "مرفوض / ملغي", cls: "pill-danger" }
};

const PAYMENT_METHOD_LABEL = {
  whatsapp: "تأكيد عبر واتساب",
  direct: "دفع مباشر / تحويل",
  cod: "الدفع عند الاستلام"
};

function renderOrders() {
  const container = $("list-orders");
  if (!container) return;

  const q = String($("search-orders")?.value || "").trim().toLowerCase();
  const statusFilter = $("filter-orders-status")?.value || "";

  const filtered = state.orders.filter((o) => {
    if (statusFilter && o.status !== statusFilter) return false;
    if (q) {
      const hay = `${o.id} ${o.invoiceNo || ""} ${o.userName || ""} ${o.userEmail || ""} ${o.phone || ""} ${o.planTitle || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد طلبات مطابقة</p>
        <p class="empty-state-desc">ستظهر هنا فواتير طلبات واتساب والدفع المباشر وإحداثيات التوصيل فور إرسالها من المتجر.</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered.map((o) => {
    const st = ORDER_STATUS_META[o.status] || ORDER_STATUS_META.pending;
    const isSub = o.type === "subscription" || Boolean(o.planId);
    const mapUrl = getOrderMapUrl(o);
    const payLabel = PAYMENT_METHOD_LABEL[o.paymentMethod] || (o.receiptUrl ? "تحويل بنكي" : "طلب متجر");

    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(o.userName || o.userEmail || "عميل")}</h4>
            <span class="pill-tag ${st.cls}">${st.label}</span>
            <span class="pill-tag ${isSub ? "pill-accent" : "pill-neutral"}">${isSub ? "اشتراك رقمي" : escapeHtml(payLabel)}</span>
            ${mapUrl ? `<span class="pill-tag pill-ok">موقع GPS مرفق</span>` : ""}
            ${o.receiptUrl ? `<span class="pill-tag pill-info">إيصال مرفق</span>` : ""}
          </div>
          <p class="row-sub">
            الإجمالي: <strong>${escapeHtml(formatPrice(o.total))}</strong>
            ${o.planTitle ? ` · الباقة: ${escapeHtml(o.planTitle)}` : ""}
            ${Array.isArray(o.items) && o.items.length ? ` · ${o.items.length} عناصر` : ""}
            ${o.phone ? ` · <span dir="ltr">${escapeHtml(o.phone)}</span>` : ""}
          </p>
          <div class="row-meta">فاتورة #${escapeHtml(o.invoiceNo || o.id.slice(0, 8))} · ${escapeHtml(formatDateAr(o.createdAt, true))}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-primary btn-xs" data-view-order="${escapeHtml(o.id)}">مراجعة الفاتورة</button>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.9 تذاكر الدعم الفني --- */

const TICKET_STATUS_META = {
  open: { label: "مفتوحة", cls: "pill-warn" },
  replied: { label: "تم الرد", cls: "pill-ok" },
  closed: { label: "مغلقة", cls: "pill-neutral" }
};

function renderTickets() {
  const container = $("list-tickets");
  if (!container) return;

  const q = String($("search-tickets")?.value || "").trim().toLowerCase();
  const statusFilter = $("filter-tickets-status")?.value || "";

  const filtered = state.tickets.filter((t) => {
    if (statusFilter && t.status !== statusFilter) return false;
    if (q) {
      const hay = `${t.subject || ""} ${t.message || ""} ${t.userEmail || ""} ${t.userName || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد تذاكر دعم مطابقة</p>
        <p class="empty-state-desc">رسائل القراء واستفساراتهم ستصل هنا للرد عليها بسهولة.</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered.map((t) => {
    const st = TICKET_STATUS_META[t.status] || TICKET_STATUS_META.open;
    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(t.subject || "استفسار عام")}</h4>
            <span class="pill-tag ${st.cls}">${st.label}</span>
          </div>
          <p class="row-sub">${escapeHtml((t.message || "").slice(0, 140))}</p>
          <div class="row-meta">${escapeHtml(t.userName || "")} (${escapeHtml(t.userEmail || "—")}) · ${escapeHtml(formatDateAr(t.createdAt, true))}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-soft btn-xs" data-view-ticket="${escapeHtml(t.id)}">فتح والرد</button>
          ${isOwnerOrAbove() ? `<button type="button" class="btn btn-danger btn-xs" data-del-ticket="${escapeHtml(t.id)}">حذف</button>` : ""}
        </div>
      </article>`;
  }).join("");
}

/* --- 10.10 التقييمات والرقابة (إخفاء / حذف / تقييد حساب القارئ من التقييم) --- */

function findUserForReview(review) {
  if (!review) return null;
  if (review.userId) {
    const byId = state.users.find((u) => u.id === review.userId);
    if (byId) return byId;
  }
  const mail = normalizeEmail(review.userEmail);
  if (mail) {
    return state.users.find((u) => normalizeEmail(u.email) === mail) || null;
  }
  return null;
}

function renderReviews() {
  const container = $("list-reviews");
  if (!container) return;

  const filter = $("filter-reviews-status")?.value || "";
  const filtered = state.reviews.filter((r) => {
    if (filter === "visible" && r.hidden) return false;
    if (filter === "hidden" && !r.hidden) return false;
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد تقييمات مطابقة</p>
        <p class="empty-state-desc">تقييمات وآراء القراء على الكتب ستظهر هنا للمراجعة والرقابة.</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered.map((r) => {
    const stars = "★".repeat(Math.min(5, Math.max(1, Number(r.rating) || 5)));
    const userObj = findUserForReview(r);
    const isRestricted = Boolean(userObj?.reviewRestricted);
    const targetUserId = userObj?.id || r.userId || "";

    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(r.productTitle || "عمل أدبي")}</h4>
            <span class="pill-tag pill-accent">${stars}</span>
            ${r.hidden ? `<span class="pill-tag pill-neutral">مخفي</span>` : `<span class="pill-tag pill-ok">ظاهر</span>`}
            ${isRestricted ? `<span class="pill-tag pill-danger">القارئ مقيّد من التقييم</span>` : ""}
          </div>
          <p class="row-sub">${escapeHtml(r.comment || "بدون تعليق نصي")}</p>
          <div class="row-meta">بواسطة: ${escapeHtml(r.userName || r.userEmail || "قارئ")} · ${escapeHtml(formatDateAr(r.createdAt, true))}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-ghost btn-xs" data-toggle-review="${escapeHtml(r.id)}">${r.hidden ? "إظهار" : "إخفاء"}</button>
          ${targetUserId
            ? `<button type="button" class="btn ${isRestricted ? "btn-success" : "btn-soft"} btn-xs" data-toggle-review-restrict="${escapeHtml(targetUserId)}">
                ${isRestricted ? "فك تقييد التقييم" : "تقييد القارئ من التقييم"}
               </button>`
            : ""}
          <button type="button" class="btn btn-danger btn-xs" data-del-review="${escapeHtml(r.id)}">حذف نهائي</button>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.11 الفعاليات والأخبار --- */

function renderEvents() {
  const container = $("list-events");
  if (!container) return;

  if (!state.events.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد فعاليات أو أخبار بعد</p>
        <p class="empty-state-desc">أضف مشاركات الدار في معارض الكتب وحفلات التوقيع.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.events.map((ev) => `
    <article class="item-card">
      <div class="item-head">
        ${ev.imageUrl ? `<img src="${escapeHtml(ev.imageUrl)}" class="item-cover" style="height:76px;width:96px;" alt="" loading="lazy">` : ""}
        <div class="item-body">
          <h4 class="item-title">${escapeHtml(ev.title)}</h4>
          <p class="item-subtitle">${escapeHtml(ev.location || "دار صفقات كتابية")}</p>
          <div class="item-tags">
            ${ev.published !== false ? `<span class="pill-tag pill-ok">منشور</span>` : `<span class="pill-tag pill-neutral">مسودة</span>`}
            ${ev.date ? `<span class="pill-tag pill-info">${escapeHtml(ev.date)}</span>` : ""}
          </div>
        </div>
      </div>
      <div class="item-footer">
        <span class="item-meta" style="margin:0;">${escapeHtml((ev.content || "").slice(0, 50))}</span>
        <div class="item-actions">
          <button type="button" class="btn btn-soft btn-xs" data-edit-event="${escapeHtml(ev.id)}">تعديل</button>
          <button type="button" class="btn btn-danger btn-xs" data-del-event="${escapeHtml(ev.id)}">حذف</button>
        </div>
      </div>
    </article>`).join("");
}

/* --- 10.12 القراء المسجلون --- */

function renderUsers() {
  const container = $("list-users");
  if (!container) return;

  const q = String($("search-users")?.value || "").trim().toLowerCase();
  const filtered = state.users.filter((u) => {
    if (!q) return true;
    return `${u.name || ""} ${u.email || ""}`.toLowerCase().includes(q);
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا يوجد قراء مسجلون مطابقون</p>
        <p class="empty-state-desc">عندما يسجل القراء دخولهم في المتجر ستظهر حساباتهم هنا.</p>
      </div>`;
    return;
  }

  const digitalOn = isDigitalEnabled();

  container.innerHTML = filtered.map((u) => {
    const emailLower = normalizeEmail(u.email);
    const sub = state.subscriptions.find((s) => normalizeEmail(s.id) === emailLower);
    const hasSub = digitalOn && isSubCurrentlyActive(sub);

    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(u.name || "قارئ")}</h4>
            ${u.banned ? `<span class="pill-tag pill-danger">محظور</span>` : `<span class="pill-tag pill-ok">نشط</span>`}
            ${u.reviewRestricted ? `<span class="pill-tag pill-warn">مقيّد من التقييم</span>` : ""}
            ${hasSub ? `<span class="pill-tag pill-accent">مشترك</span>` : ""}
          </div>
          <p class="row-sub" dir="ltr" style="text-align:right;">${escapeHtml(u.email || "—")}</p>
          <div class="row-meta">انضم في: ${escapeHtml(formatDateAr(u.createdAt))}</div>
        </div>
        <div class="row-actions">
          ${digitalOn ? `<button type="button" class="btn btn-soft btn-xs" data-quick-sub-email="${escapeHtml(emailLower)}">الاشتراك</button>` : ""}
          <button type="button" class="btn btn-ghost btn-xs" data-toggle-review-restrict="${escapeHtml(u.id)}">
            ${u.reviewRestricted ? "فك تقييد التقييم" : "تقييد التقييم"}
          </button>
          <button type="button" class="btn ${u.banned ? "btn-success" : "btn-danger"} btn-xs" data-toggle-ban="${escapeHtml(u.id)}">
            ${u.banned ? "فك الحظر" : "حظر"}
          </button>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.13 الصفحات التعريفية والقانونية --- */

function renderPages() {
  const container = $("list-pages");
  if (!container) return;

  if (!state.pages.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد صفحات تعريفية بعد</p>
        <p class="empty-state-desc">اضغط «إنشاء الصفحات الأساسية تلقائياً» لتجهيز صفحات من نحن، الخصوصية، الاستخدام، والشحن.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.pages.map((pg) => {
    const isProtected = PROTECTED_PAGE_SLUGS.includes(pg.id);
    const canDelete = isSysAdmin() || !isProtected;
    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(pg.title)}</h4>
            ${isSysAdmin() ? `<span class="pill-tag pill-info" dir="ltr">/page/${escapeHtml(pg.id)}</span>` : ""}
            ${pg.published !== false ? `<span class="pill-tag pill-ok">منشورة</span>` : `<span class="pill-tag pill-neutral">مسودة</span>`}
            ${pg.showInFooter !== false ? `<span class="pill-tag pill-neutral">في التذييل</span>` : ""}
            ${isProtected ? `<span class="pill-tag pill-accent">صفحة أساسية</span>` : ""}
          </div>
          <p class="row-sub">${escapeHtml((pg.content || "").slice(0, 120))}...</p>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-soft btn-xs" data-edit-page="${escapeHtml(pg.id)}">تعديل النص</button>
          ${canDelete ? `<button type="button" class="btn btn-danger btn-xs" data-del-page="${escapeHtml(pg.id)}">حذف</button>` : ""}
        </div>
      </article>`;
  }).join("");
}

/* --- 10.14 فريق العمل (الموظفون) --- */

const PERM_LABELS = {
  catalog: "الكتب والمنتجات",
  authors: "المؤلفون",
  orders: "الطلبات والشحن",
  tickets: "الدعم الفني",
  reviews: "رقابة التقييمات",
  events: "الفعاليات"
};

function renderStaff() {
  const container = $("list-staff");
  if (!container) return;

  if (!state.staff.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا يوجد موظفون مضافون حالياً</p>
        <p class="empty-state-desc">أضف بريد أي موظف واختر دوره الوظيفي ليقترح النظام الصلاحيات المناسبة له تلقائياً.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.staff.map((stf) => {
    const perms = Array.isArray(stf.permissions) ? stf.permissions : [];
    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(stf.name || stf.id)}</h4>
            ${stf.title ? `<span class="pill-tag pill-info">${escapeHtml(stf.title)}</span>` : ""}
            ${stf.active !== false ? `<span class="pill-tag pill-ok">نشط</span>` : `<span class="pill-tag pill-danger">موقوف</span>`}
          </div>
          <p class="row-sub" dir="ltr" style="text-align:right;">${escapeHtml(stf.email || stf.id)}</p>
          <div class="item-tags">
            ${perms.map((p) => `<span class="pill-tag pill-neutral">${escapeHtml(PERM_LABELS[p] || p)}</span>`).join("")}
          </div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-soft btn-xs" data-edit-staff="${escapeHtml(stf.id)}">تعديل</button>
          <button type="button" class="btn btn-danger btn-xs" data-del-staff="${escapeHtml(stf.id)}">حذف</button>
        </div>
      </article>`;
  }).join("");
}

/* --- 10.15 تعبئة نماذج الإعدادات واستوديو المطور --- */

function updateImagePreview(imgEl, emptyEl, url) {
  if (!imgEl || !emptyEl) return;
  if (url) {
    imgEl.src = url;
    imgEl.classList.remove("hidden");
    emptyEl.classList.add("hidden");
  } else {
    imgEl.removeAttribute("src");
    imgEl.classList.add("hidden");
    emptyEl.classList.remove("hidden");
  }
}

function fillBrandingForm() {
  const s = state.store || {};
  $("set-store-name").value = s.storeName || "";
  $("set-store-tagline").value = s.tagline || "";
  $("set-logo-url").value = s.logoUrl || "";
  $("set-logo-key").value = s.logoKey || "";
  updateImagePreview($("preview-store-logo"), $("preview-store-logo-empty"), s.logoUrl || "");
  $("set-hero-title").value = s.heroTitle || "";
  $("set-currency").value = s.currency || "ر.س";
  $("set-whatsapp").value = s.whatsapp || "";
  $("set-contact-email").value = s.contactEmail || DEFAULT_OWNER_EMAIL;
  $("set-shipping-fee").value = s.shippingFee ?? "";
  $("set-free-shipping-min").value = s.freeShippingMin ?? "";
  $("set-social-instagram").value = s.social?.instagram || "";
  $("set-social-x").value = s.social?.x || "";
  $("set-social-facebook").value = s.social?.facebook || "";
  $("set-app-download-url").value = s.appDownloadUrl || "";
}

function fillDevFlagsForm() {
  const s = state.store || {};
  const d = state.developer || {};
  const f = getFeatures();
  const terms = { ...DEFAULT_TERMS, ...(s.terms || {}) };

  $("dev-store-url").value = s.storeUrl || s.siteUrl || "";
  $("flag-whatsapp-checkout").checked = Boolean(f.whatsappCheckout);
  $("flag-direct-payment").checked = Boolean(f.directPayment);
  $("flag-cod").checked = Boolean(f.cod);
  $("flag-digital-books").checked = Boolean(f.digitalBooks);
  $("dev-wa-notice").value = terms.whatsappNotice || DEFAULT_TERMS.whatsappNotice;

  $("dev-gateway-name").value = d.gatewayName || "";
  $("dev-gateway-public-key").value = d.gatewayPublicKey || "";
  $("dev-gateway-checkout-url").value = d.gatewayCheckoutUrl || "";
  $("dev-payment-instructions").value = s.paymentInstructions || "";
}

function syncThemeCodeLabels(t) {
  $("thm-brand").value = t.brand;
  $("thm-brand-val").textContent = t.brand;
  $("thm-accent").value = t.accent;
  $("thm-accent-val").textContent = t.accent;
  $("thm-ink").value = t.ink;
  $("thm-ink-val").textContent = t.ink;
  $("thm-ink-sec").value = t.inkSec;
  $("thm-ink-sec-val").textContent = t.inkSec;
  $("thm-bg").value = t.bg;
  $("thm-bg-val").textContent = t.bg;
  $("thm-bg-alt").value = t.bgAlt;
  $("thm-bg-alt-val").textContent = t.bgAlt;
  $("thm-orb1").value = t.orb1;
  $("thm-orb1-val").textContent = t.orb1;
  $("thm-orb2").value = t.orb2;
  $("thm-orb2-val").textContent = t.orb2;
  $("thm-orb3").value = t.orb3;
  $("thm-orb3-val").textContent = t.orb3;
  $("thm-glass-alpha").value = t.glassAlpha;
  $("thm-glass-alpha-val").textContent = `${t.glassAlpha}%`;
  $("thm-animated-bg").checked = t.animatedBg !== false;
}

function fillDevThemeForm() {
  const t = { ...DEFAULT_THEME, ...(state.store?.theme || {}) };
  syncThemeCodeLabels(t);
}

function readThemeFromForm() {
  return {
    brand: $("thm-brand").value,
    accent: $("thm-accent").value,
    ink: $("thm-ink").value,
    inkSec: $("thm-ink-sec").value,
    bg: $("thm-bg").value,
    bgAlt: $("thm-bg-alt").value,
    orb1: $("thm-orb1").value,
    orb2: $("thm-orb2").value,
    orb3: $("thm-orb3").value,
    glassAlpha: Number($("thm-glass-alpha").value) || 62,
    animatedBg: $("thm-animated-bg").checked
  };
}

function fillDevTermsForm() {
  const t = { ...DEFAULT_TERMS, ...(state.store?.terms || {}) };
  $("term-nav-store").value = t.navStore;
  $("term-nav-authors").value = t.navAuthors;
  $("term-nav-digital").value = t.navDigital;
  $("term-nav-events").value = t.navEvents;
  $("term-btn-add-cart").value = t.btnAddCart;
  $("term-btn-whatsapp-order").value = t.btnWhatsappOrder;
  $("term-section-featured").value = t.sectionFeatured;
  $("term-section-latest").value = t.sectionLatest;
  $("term-review-policy").value = t.reviewPolicy;
  $("term-location-hint").value = t.locationHint;
}

function fillSeoForm() {
  const s = state.store || {};
  $("seo-site-url").value = s.siteUrl || s.storeUrl || "https://safaqatkitabiya.com";
  $("seo-gsc-code").value = s.gscCode || "";
  $("seo-meta-title").value = s.metaTitle || "";
  $("seo-meta-desc").value = s.metaDesc || "";
  $("seo-keywords").value = s.keywords || "";
  $("seo-og-url").value = s.ogImageUrl || "";
  $("seo-og-key").value = s.ogImageKey || "";
  updateImagePreview($("preview-og-image"), $("preview-og-empty"), s.ogImageUrl || "");
}

function fillSystemForms() {
  $("int-bridge-url").value = state.bridgeUrl || DEFAULT_BRIDGE_URL;
  $("sys-owner-email").value = state.ownerEmail || DEFAULT_OWNER_EMAIL;
}

/* ==========================================================================
   11. فتح وتعبئة النوافذ المنبثقة (CRUD Modals)
   ========================================================================== */

/* --- 11.1 نافذة العمل (كتاب / منتج) والتمييز بين الورقي والرقمي --- */

function syncProductAvailabilityUI() {
  const paperOn = $("prod-paper-available").checked;
  const digitalOn = isDigitalEnabled() && $("prod-digital-available").checked;
  const paperFields = $("prod-paper-fields");
  const digitalGroup = $("prod-digital-group");
  const hint = $("prod-availability-hint");

  if (paperFields) paperFields.classList.toggle("hidden", !paperOn);
  if (digitalGroup && isDigitalEnabled()) {
    digitalGroup.classList.toggle("hidden", !digitalOn);
  }

  if (hint) {
    if (paperOn && digitalOn) {
      hint.textContent = "الحالة: عمل هجين (متاح للشراء الورقي + قراءة رقمية في المكتبة).";
    } else if (paperOn && !digitalOn) {
      hint.textContent = "الحالة: متاح للشراء الورقي فقط (لن يظهر ككتاب إلكتروني).";
    } else if (!paperOn && digitalOn) {
      hint.textContent = "الحالة: كتاب رقمي فقط (بدون شحن ورقي أو مخزون).";
    } else {
      hint.textContent = "تنبيه: يرجى تفعيل التوفر الورقي أو الرقمي ليتمكن القراء من الحصول على العمل.";
    }
  }
}

function populateProductFormSelects(selectedSectionId = "", selectedSub = "", selectedAuthorId = "") {
  const secSel = $("prod-section");
  const authSel = $("prod-author");

  if (!state.sections.length) {
    secSel.innerHTML = `<option value="">أضف قسماً أولاً من تبويب الأقسام</option>`;
  } else {
    secSel.innerHTML = `<option value="">اختر القسم الرئيسي</option>` +
      state.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("");
    secSel.value = selectedSectionId || state.sections[0].id;
  }

  updateProductSubsections(secSel.value, selectedSub);

  authSel.innerHTML = `<option value="">بدون مؤلف (منتج / إكسسوار)</option>` +
    state.authors.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join("");
  authSel.value = selectedAuthorId || "";
}

function updateProductSubsections(sectionId, selectedSub = "") {
  const subSel = $("prod-subsection");
  const sec = state.sections.find((s) => s.id === sectionId);
  const subs = Array.isArray(sec?.subsections) ? sec.subsections : [];
  subSel.innerHTML = `<option value="">بدون تصنيف فرعي</option>` +
    subs.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("");
  subSel.value = selectedSub || "";
}

async function openProductModal(productId = null) {
  const form = $("form-product");
  form.reset();
  $("prod-id").value = "";
  $("prod-cover-key").value = "";
  $("prod-preview-key").value = "";
  $("prod-epub-key").value = "";
  $("prod-preview-url").value = "";
  $("label-prod-epub").textContent = "لم يتم رفع ملف";
  $("label-prod-preview").textContent = "لا توجد عينة";
  updateImagePreview($("preview-prod-cover"), $("preview-prod-cover-empty"), "");

  const prod = productId ? state.products.find((p) => p.id === productId) : null;
  $("modal-product-title").textContent = prod ? "تعديل العمل" : "إضافة عمل جديد";

  if (prod) {
    $("prod-id").value = prod.id;
    $("prod-title").value = prod.title || "";
    $("prod-slug").value = prod.slug || "";
    populateProductFormSelects(prod.sectionId, prod.subsection, prod.authorId);
    $("prod-cover-url").value = prod.coverUrl || "";
    $("prod-cover-key").value = prod.coverKey || "";
    updateImagePreview($("preview-prod-cover"), $("preview-prod-cover-empty"), prod.coverUrl || "");
    $("prod-price").value = prod.price ?? "";
    $("prod-sale-price").value = prod.salePrice ?? "";
    $("prod-stock").value = prod.stock ?? "";
    $("prod-summary").value = prod.summary || "";
    $("prod-published").checked = prod.published !== false;
    $("prod-featured").checked = Boolean(prod.featured);
    $("prod-paper-available").checked = prod.paperAvailable !== false;
    $("prod-digital-available").checked = Boolean(prod.digitalAvailable);
    $("prod-free-read").checked = Boolean(prod.freeRead);
    $("prod-author-free").checked = prod.authorFreeRead !== false;
    $("prod-preview-url").value = prod.previewUrl || "";
    $("prod-preview-key").value = prod.previewKey || "";
    $("label-prod-preview").textContent = prod.previewUrl ? "تم رفع عينة مجانية" : "لا توجد عينة";
    $("prod-isbn").value = prod.isbn || "";
    $("prod-pages").value = prod.pages ?? "";
    $("prod-year").value = prod.year ?? "";
    $("prod-details").value = prod.details || "";
    $("prod-seo-title").value = prod.seoTitle || "";
    $("prod-seo-desc").value = prod.seoDesc || "";
    $("prod-tags").value = Array.isArray(prod.tags) ? prod.tags.join("، ") : "";

    if (prod.hasDigitalFile && isDigitalEnabled()) {
      $("label-prod-epub").textContent = "جاري التحقق من الملف المحمي...";
      try {
        const assetSnap = await getDoc(doc(db, "digital_assets", prod.id));
        if (assetSnap.exists() && assetSnap.data().fileKey) {
          $("prod-epub-key").value = assetSnap.data().fileKey;
          $("label-prod-epub").textContent = `ملف محفوظ: ${assetSnap.data().fileName || "كتاب رقمي محمي"}`;
        } else {
          $("label-prod-epub").textContent = "لم يتم رفع ملف";
        }
      } catch {
        $("label-prod-epub").textContent = "ملف محمي موجود";
      }
    }
  } else {
    populateProductFormSelects();
    $("prod-published").checked = true;
    $("prod-paper-available").checked = true;
    $("prod-digital-available").checked = false;
    $("prod-author-free").checked = true;
  }

  syncProductAvailabilityUI();
  openModal("modal-product");
}

/* --- 11.2 نافذة القسم --- */

function openSectionModal(sectionId = null) {
  const form = $("form-section");
  form.reset();
  const sec = sectionId ? state.sections.find((s) => s.id === sectionId) : null;
  $("modal-section-title").textContent = sec ? "تعديل القسم" : "قسم جديد";
  $("sec-id").value = sec ? sec.id : "";
  $("sec-name").value = sec?.name || "";
  $("sec-slug").value = sec?.slug || "";
  $("sec-type").value = sec?.type || "book";
  $("sec-order").value = sec?.order ?? (state.sections.length + 1);
  $("sec-subs").value = Array.isArray(sec?.subsections) ? sec.subsections.join("، ") : "";
  $("sec-visible").checked = sec ? sec.visible !== false : true;
  openModal("modal-section");
}

/* --- 11.3 نافذة المؤلف مع عرض حالة اشتراكه --- */

function updateAuthorSubStatusDisplay(email) {
  const statusEl = $("auth-sub-status-text");
  if (!statusEl) return;
  const clean = normalizeEmail(email);
  if (!clean) {
    statusEl.textContent = "لم يُربط بريد إلكتروني بعد";
    return;
  }
  const sub = state.subscriptions.find((s) => normalizeEmail(s.id) === clean);
  if (isSubCurrentlyActive(sub)) {
    statusEl.textContent = sub.lifetime
      ? "نشط (مدى الحياة)"
      : `نشط حتى ${formatDateAr(sub.expiresAt)}`;
  } else {
    statusEl.textContent = "غير مشترك حالياً في المكتبة الكاملة";
  }
}

function openAuthorModal(authorId = null) {
  const form = $("form-author");
  form.reset();
  const authObj = authorId ? state.authors.find((a) => a.id === authorId) : null;
  $("modal-author-title").textContent = authObj ? "تعديل المؤلف وامتيازاته" : "إضافة مؤلف جديد";
  $("auth-id").value = authObj ? authObj.id : "";
  $("auth-name").value = authObj?.name || "";
  $("auth-slug").value = authObj?.slug || "";
  $("auth-photo-url").value = authObj?.photoUrl || "";
  $("auth-photo-key").value = authObj?.photoKey || "";
  updateImagePreview($("preview-auth-photo"), $("preview-auth-photo-empty"), authObj?.photoUrl || "");
  $("auth-email").value = authObj?.email || "";
  $("auth-bio").value = authObj?.bio || "";
  $("auth-visible").checked = authObj ? authObj.visible !== false : true;
  $("auth-free-own-books").checked = authObj ? authObj.freeOwnBooks !== false : true;
  $("auth-reward-days").value = "none";
  updateAuthorSubStatusDisplay(authObj?.email || "");
  openModal("modal-author");
}

/* --- 11.4 نافذة الاشتراك اليدوي --- */

function toggleSubDateField() {
  const preset = $("sub-preset").value;
  $("sub-custom-date-wrap").classList.toggle("hidden", preset !== "custom");
}

function openSubModal(emailOrId = null) {
  const form = $("form-sub-manual");
  form.reset();
  const sub = emailOrId ? state.subscriptions.find((s) => s.id === emailOrId) : null;

  $("modal-sub-title").textContent = sub ? "تعديل أو تمديد الاشتراك" : "تفعيل اشتراك بالبريد الإلكتروني";
  $("sub-email").value = sub ? (sub.email || sub.id) : (emailOrId || "");
  $("sub-email").disabled = Boolean(sub);

  if (sub) {
    if (sub.lifetime) {
      $("sub-preset").value = "lifetime";
    } else {
      $("sub-preset").value = "custom";
      $("sub-expires-at").value = toInputDateValue(sub.expiresAt);
    }
    $("sub-note").value = sub.note || "";
    $("sub-active").checked = sub.active !== false;
  } else {
    $("sub-preset").value = "30";
    $("sub-active").checked = true;
    const defaultDate = new Date(Date.now() + 30 * 86400000);
    $("sub-expires-at").value = toInputDateValue(defaultDate);
  }

  toggleSubDateField();
  openModal("modal-sub-manual");
}

/* --- 11.5 نافذة الكوبون --- */

function toggleCouponTypeFields() {
  const type = $("coup-type").value;
  const isFreeSub = type === "free_sub";
  $("coup-value-wrap").classList.toggle("hidden", isFreeSub);
  $("coup-days-wrap").classList.toggle("hidden", !isFreeSub);
  if (isFreeSub) {
    $("coup-scope").value = "subscriptions";
  }
}

function openCouponModal(couponId = null) {
  const form = $("form-coupon");
  form.reset();
  const c = couponId ? state.coupons.find((x) => x.id === couponId) : null;
  $("modal-coupon-title").textContent = c ? "تعديل الكوبون" : "إنشاء كوبون جديد";
  $("coup-editing").value = c ? c.id : "";
  $("coup-code").value = c ? (c.code || c.id) : "";
  $("coup-code").disabled = Boolean(c);
  $("coup-type").value = c?.type || "percent";
  $("coup-value").value = c?.value ?? 15;
  $("coup-sub-days").value = c?.subDays ?? 30;
  $("coup-max-uses").value = c?.maxUses ?? 1;
  $("coup-expires").value = toInputDateValue(c?.expiresAt);
  $("coup-scope").value = c?.scope || (isDigitalEnabled() ? "all" : "products");
  $("coup-note").value = c?.note || "";
  $("coup-active").checked = c ? c.active !== false : true;
  toggleCouponTypeFields();
  openModal("modal-coupon");
}

/* --- 11.6 نافذة باقة الاشتراك --- */

function openPlanModal(planId = null) {
  const form = $("form-plan");
  form.reset();
  const p = planId ? state.plans.find((x) => x.id === planId) : null;
  $("modal-plan-title").textContent = p ? "تعديل باقة الاشتراك" : "باقة اشتراك جديدة";
  $("plan-id").value = p ? p.id : "";
  $("plan-title").value = p?.title || "";
  $("plan-badge").value = p?.badge || "";
  $("plan-price").value = p?.price ?? "";
  $("plan-days").value = p?.days ?? 30;
  $("plan-order").value = p?.order ?? (state.plans.length + 1);
  $("plan-features").value = Array.isArray(p?.features) ? p.features.join("\n") : "";
  $("plan-active").checked = p ? p.active !== false : true;
  openModal("modal-plan");
}

/* --- 11.7 نافذة تفاصيل الطلب والموقع الجغرافي وأدوات المندوب --- */

function buildOrderShippingText(o) {
  const invoiceId = o.invoiceNo || o.id.slice(0, 8);
  const mapUrl = getOrderMapUrl(o);
  const itemsLines = Array.isArray(o.items) && o.items.length
    ? o.items.map((it) => `- ${it.title || it.name} (الكمية: ${it.qty || 1}) — ${formatPrice(it.price)}`).join("\n")
    : (o.planTitle ? `- باقة اشتراك: ${o.planTitle}` : "—");

  return [
    `فاتورة طلب #${invoiceId} — ${state.store?.storeName || "دار صفقات كتابية"}`,
    `العميل: ${o.userName || "—"}`,
    `الجوال: ${o.phone || "—"}`,
    `البريد: ${o.userEmail || "—"}`,
    `العنوان: ${o.address || "—"}`,
    `موقع خرائط جوجل: ${mapUrl || "غير مرفق"}`,
    `طريقة الطلب: ${PAYMENT_METHOD_LABEL[o.paymentMethod] || o.paymentMethod || "طلب متجر"}`,
    `العناصر:\n${itemsLines}`,
    `الإجمالي: ${formatPrice(o.total)}`
  ].join("\n");
}

function openOrderModal(orderId) {
  const o = state.orders.find((x) => x.id === orderId);
  if (!o) return;
  state.activeOrderId = o.id;

  $("ord-id").value = o.id;
  $("ord-status").value = o.status || "pending";
  $("ord-admin-note").value = o.adminNote || "";

  const isSub = o.type === "subscription" || Boolean(o.planId);
  const mapUrl = getOrderMapUrl(o);
  const payLabel = PAYMENT_METHOD_LABEL[o.paymentMethod] || (o.receiptUrl ? "تحويل بنكي" : "طلب متجر");

  const itemsHtml = Array.isArray(o.items) && o.items.length
    ? `<div class="detail-block">
        <strong>العناصر المطلوبة:</strong>
        <ul style="margin:6px 0 0;padding-inline-start:18px;">
          ${o.items.map((it) => `<li>${escapeHtml(it.title || it.name)} × ${escapeHtml(it.qty || 1)} (${escapeHtml(formatPrice(it.price))})</li>`).join("")}
        </ul>
      </div>`
    : "";

  $("order-detail-content").innerHTML = `
    <div class="detail-block detail-grid">
      <div class="detail-item"><span>رقم الفاتورة</span><strong>#${escapeHtml(o.invoiceNo || o.id.slice(0, 10))}</strong></div>
      <div class="detail-item"><span>التاريخ</span><strong>${escapeHtml(formatDateAr(o.createdAt, true))}</strong></div>
      <div class="detail-item"><span>العميل</span><strong>${escapeHtml(o.userName || "—")}</strong></div>
      <div class="detail-item"><span>البريد الإلكتروني</span><strong dir="ltr">${escapeHtml(o.userEmail || "—")}</strong></div>
      <div class="detail-item"><span>رقم الجوال</span><strong dir="ltr">${escapeHtml(o.phone || "—")}</strong></div>
      <div class="detail-item"><span>طريقة الطلب</span><strong>${escapeHtml(payLabel)}</strong></div>
      <div class="detail-item"><span>الإجمالي</span><strong>${escapeHtml(formatPrice(o.total))}</strong></div>
      ${o.couponCode ? `<div class="detail-item"><span>كوبون الخصم</span><strong dir="ltr">${escapeHtml(o.couponCode)}</strong></div>` : ""}
      ${o.planTitle ? `<div class="detail-item"><span>الباقة المطلوبة</span><strong>${escapeHtml(o.planTitle)} (${escapeHtml(o.planDays || 30)} يوم)</strong></div>` : ""}
    </div>
    ${o.address ? `<div class="detail-block"><strong>عنوان التوصيل:</strong><br>${escapeHtml(o.address)}</div>` : ""}
    ${mapUrl ? `<div class="detail-block"><strong>رابط الموقع الجغرافي (Google Maps):</strong><br><a href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer" class="text-link" dir="ltr">${escapeHtml(mapUrl)}</a></div>` : ""}
    ${itemsHtml}
  `;

  // زر الخريطة
  const mapBtn = $("btn-order-map");
  if (mapUrl) {
    mapBtn.href = mapUrl;
    mapBtn.classList.remove("hidden");
  } else {
    mapBtn.classList.add("hidden");
  }

  // زر واتساب العميل
  const waBtn = $("btn-order-whatsapp");
  const waPhone = cleanPhoneForWhatsapp(o.phone);
  if (waPhone) {
    const waText = `مرحباً ${o.userName || ""}، نتواصل معك من ${state.store?.storeName || "دار صفقات كتابية"} بخصوص طلبك رقم #${o.invoiceNo || o.id.slice(0, 8)}.`;
    waBtn.href = `https://wa.me/${waPhone}?text=${encodeURIComponent(waText)}`;
    waBtn.classList.remove("hidden");
  } else {
    waBtn.classList.add("hidden");
  }

  // زر إرسال نسخة لبريد الدار
  const mailBtn = $("btn-order-mailto");
  const targetEmail = state.store?.contactEmail || state.ownerEmail || DEFAULT_OWNER_EMAIL;
  if (targetEmail) {
    const subject = `فاتورة طلب #${o.invoiceNo || o.id.slice(0, 8)} — ${o.userName || "عميل"}`;
    const body = buildOrderShippingText(o);
    mailBtn.href = `mailto:${encodeURIComponent(targetEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    mailBtn.classList.remove("hidden");
  } else {
    mailBtn.classList.add("hidden");
  }

  // الإيصال إن وُجد
  const receiptWrap = $("order-receipt-wrap");
  if (o.receiptUrl) {
    $("order-receipt-img").src = o.receiptUrl;
    $("order-receipt-link").href = o.receiptUrl;
    receiptWrap.classList.remove("hidden");
  } else {
    receiptWrap.classList.add("hidden");
  }

  const approveSubBtn = $("btn-approve-sub-order");
  approveSubBtn.classList.toggle("hidden", !(isSub && isDigitalEnabled() && isOwnerOrAbove() && o.userEmail));

  const delOrderBtn = $("btn-del-order");
  if (delOrderBtn) delOrderBtn.classList.toggle("hidden", !isOwnerOrAbove());

  openModal("modal-order");
}

/* --- 11.8 نافذة التذكرة --- */

function openTicketModal(ticketId) {
  const t = state.tickets.find((x) => x.id === ticketId);
  if (!t) return;

  $("tkt-id").value = t.id;
  $("tkt-reply").value = t.reply || "";
  $("tkt-status").value = t.status === "open" ? "replied" : (t.status || "replied");

  $("ticket-detail-content").innerHTML = `
    <div class="detail-block detail-grid">
      <div class="detail-item"><span>المرسل</span><strong>${escapeHtml(t.userName || "قارئ")}</strong></div>
      <div class="detail-item"><span>البريد</span><strong dir="ltr">${escapeHtml(t.userEmail || "—")}</strong></div>
      <div class="detail-item"><span>الموضوع</span><strong>${escapeHtml(t.subject || "استفسار")}</strong></div>
      <div class="detail-item"><span>التاريخ</span><strong>${escapeHtml(formatDateAr(t.createdAt, true))}</strong></div>
    </div>
    <div class="detail-block">
      <strong>نص الرسالة:</strong>
      <p style="margin:6px 0 0;white-space:pre-wrap;">${escapeHtml(t.message || "")}</p>
    </div>
  `;

  openModal("modal-ticket");
}

/* --- 11.9 نافذة الفعالية --- */

function openEventModal(eventId = null) {
  const form = $("form-event");
  form.reset();
  const ev = eventId ? state.events.find((x) => x.id === eventId) : null;
  $("modal-event-title").textContent = ev ? "تعديل الفعالية" : "فعالية أو خبر جديد";
  $("ev-id").value = ev ? ev.id : "";
  $("ev-image-key").value = ev?.imageKey || "";
  $("ev-title").value = ev?.title || "";
  $("ev-date").value = ev?.date || "";
  $("ev-location").value = ev?.location || "";
  $("ev-image-url").value = ev?.imageUrl || "";
  updateImagePreview($("preview-ev-img"), $("preview-ev-empty"), ev?.imageUrl || "");
  $("ev-content").value = ev?.content || "";
  $("ev-link").value = ev?.link || "";
  $("ev-published").checked = ev ? ev.published !== false : true;
  openModal("modal-event");
}

/* --- 11.10 نافذة الصفحة --- */

function openPageModal(pageId = null) {
  const form = $("form-page");
  form.reset();
  const pg = pageId ? state.pages.find((x) => x.id === pageId) : null;
  $("modal-page-title").textContent = pg ? `تحرير: ${pg.title}` : "إنشاء صفحة جديدة";
  $("page-editing").value = pg ? pg.id : "";
  $("page-title").value = pg?.title || "";
  $("page-slug").value = pg ? pg.id : "";
  $("page-slug").disabled = Boolean(pg);
  $("page-content").value = pg?.content || "";
  $("page-published").checked = pg ? pg.published !== false : true;
  $("page-footer").checked = pg ? pg.showInFooter !== false : true;
  openModal("modal-page");
}

/* --- 11.11 نافذة الموظف ونظام اقتراح الصلاحيات الذكي --- */

function applyStaffRolePreset(presetKey, overwritePerms = true) {
  const box = $("stf-recommendation-box");
  const preset = STAFF_ROLE_PRESETS[presetKey];
  if (!preset) {
    box.classList.add("hidden");
    return;
  }

  $("stf-rec-title").textContent = preset.recTitle;
  $("stf-rec-text").textContent = preset.recText;
  box.classList.remove("hidden");

  if (overwritePerms) {
    if (!$("stf-title").value.trim() || Object.values(STAFF_ROLE_PRESETS).some((p) => p.title === $("stf-title").value.trim())) {
      $("stf-title").value = preset.title;
    }
    $$('input[name="stf-perm"]').forEach((cb) => {
      cb.checked = preset.perms.includes(cb.value);
    });
  }
}

function openStaffModal(staffId = null) {
  const form = $("form-staff");
  form.reset();
  const stf = staffId ? state.staff.find((x) => x.id === staffId) : null;
  $("modal-staff-title").textContent = stf ? "تعديل صلاحيات الموظف" : "إضافة موظف جديد";
  $("stf-editing").value = stf ? stf.id : "";
  $("stf-email").value = stf ? (stf.email || stf.id) : "";
  $("stf-email").disabled = Boolean(stf);
  $("stf-name").value = stf?.name || "";
  $("stf-title").value = stf?.title || "";
  $("stf-role-preset").value = stf?.rolePreset || "custom";
  $("stf-active").checked = stf ? stf.active !== false : true;

  const perms = Array.isArray(stf?.permissions) ? stf.permissions : ["catalog"];
  $$('input[name="stf-perm"]').forEach((cb) => {
    cb.checked = perms.includes(cb.value);
  });

  applyStaffRolePreset($("stf-role-preset").value, false);
  openModal("modal-staff");
}

/* ==========================================================================
   12. عمليات الحفظ والتحديث والحذف النظيف (Firestore + R2)
   ========================================================================== */

async function grantOrUpdateSubscription(email, { preset, customDate, note, active = true }) {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) throw new Error("البريد الإلكتروني مطلوب.");

  const payload = {
    email: cleanEmail,
    active: Boolean(active),
    lifetime: preset === "lifetime",
    note: String(note || "").trim(),
    updatedAt: serverTimestamp()
  };

  if (preset === "lifetime") {
    payload.expiresAt = null;
  } else if (preset === "custom") {
    if (!customDate) throw new Error("يرجى تحديد تاريخ انتهاء الاشتراك.");
    const d = new Date(`${customDate}T23:59:59`);
    payload.expiresAt = Timestamp.fromDate(d);
  } else {
    const days = Math.max(1, Number(preset) || 30);
    const existing = state.subscriptions.find((s) => normalizeEmail(s.id) === cleanEmail);
    const existingExp = existing && isSubCurrentlyActive(existing) && !existing.lifetime
      ? toDateObj(existing.expiresAt)
      : null;
    const baseMs = existingExp && existingExp.getTime() > Date.now() ? existingExp.getTime() : Date.now();
    payload.expiresAt = Timestamp.fromDate(new Date(baseMs + days * 86400000));
  }

  await setDoc(doc(db, "subscriptions", cleanEmail), payload, { merge: true });
}

/* --- حفظ عمل (كتاب / منتج) --- */
async function handleProductSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const title = $("prod-title").value.trim();
  const sectionId = $("prod-section").value;
  if (!title) return showToast("بيانات ناقصة", "يرجى كتابة عنوان العمل.", "warning");
  if (!sectionId) return showToast("بيانات ناقصة", "يرجى اختيار القسم الرئيسي (أو إنشاء قسم أولاً).", "warning");

  const paperAvailable = $("prod-paper-available").checked;
  const digitalAvailable = isDigitalEnabled() && $("prod-digital-available").checked;
  if (!paperAvailable && !digitalAvailable) {
    return showToast("حدد طريقة التوفر", "يرجى تفعيل خيار «متاح ورقياً» أو «متاح رقمياً» على الأقل.", "warning");
  }

  setBtnLoading(submitBtn, true);
  try {
    const existingId = $("prod-id").value.trim();
    const sec = state.sections.find((s) => s.id === sectionId);
    const authorId = $("prod-author").value || "";
    const author = state.authors.find((a) => a.id === authorId);

    const rawPrice = $("prod-price").value;
    const rawSale = $("prod-sale-price").value;
    const rawStock = $("prod-stock").value;
    const epubKey = $("prod-epub-key").value.trim();
    const tags = $("prod-tags").value
      .split(/[،,]/)
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      title,
      slug: $("prod-slug").value.trim() || slugify(title, "book"),
      sectionId,
      sectionName: sec?.name || "",
      sectionType: sec?.type || "book",
      subsection: $("prod-subsection").value || "",
      authorId,
      authorName: author?.name || "",
      authorEmail: author?.email ? normalizeEmail(author.email) : "",
      coverUrl: $("prod-cover-url").value.trim(),
      coverKey: $("prod-cover-key").value.trim(),
      price: paperAvailable ? (rawPrice === "" ? 0 : Number(rawPrice)) : 0,
      salePrice: paperAvailable && rawSale !== "" ? Number(rawSale) : null,
      stock: paperAvailable && rawStock !== "" ? Number(rawStock) : null,
      summary: $("prod-summary").value.trim(),
      published: $("prod-published").checked,
      featured: $("prod-featured").checked,
      paperAvailable,
      digitalAvailable,
      freeRead: digitalAvailable && $("prod-free-read").checked,
      authorFreeRead: $("prod-author-free").checked && (author ? author.freeOwnBooks !== false : true),
      hasDigitalFile: Boolean(epubKey),
      previewUrl: $("prod-preview-url").value.trim(),
      previewKey: $("prod-preview-key").value.trim(),
      isbn: $("prod-isbn").value.trim(),
      pages: $("prod-pages").value ? Number($("prod-pages").value) : null,
      year: $("prod-year").value ? Number($("prod-year").value) : null,
      details: $("prod-details").value.trim(),
      seoTitle: $("prod-seo-title").value.trim(),
      seoDesc: $("prod-seo-desc").value.trim(),
      tags,
      trashed: false,
      updatedAt: serverTimestamp()
    };

    let productId = existingId;
    if (existingId) {
      await updateDoc(doc(db, "products", existingId), payload);
    } else {
      payload.ratingAvg = 0;
      payload.ratingCount = 0;
      payload.createdAt = serverTimestamp();
      const ref = await addDoc(collection(db, "products"), payload);
      productId = ref.id;
    }

    if (epubKey) {
      await setDoc(doc(db, "digital_assets", productId), {
        fileKey: epubKey,
        fileName: $("label-prod-epub").dataset.fileName || "كتاب رقمي",
        authorEmail: payload.authorEmail || "",
        authorFreeRead: payload.authorFreeRead,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    closeAllModals();
    showToast("تم الحفظ", `تم حفظ «${title}» بنجاح.`, "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ قسم --- */
async function handleSectionSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const name = $("sec-name").value.trim();
  if (!name) return;

  setBtnLoading(submitBtn, true);
  try {
    const id = $("sec-id").value.trim();
    const subsections = $("sec-subs").value
      .split(/[،,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      name,
      slug: $("sec-slug").value.trim() || slugify(name, "sec"),
      type: $("sec-type").value,
      order: Number($("sec-order").value) || 1,
      subsections,
      visible: $("sec-visible").checked,
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(doc(db, "sections", id), payload);
    } else {
      payload.createdAt = serverTimestamp();
      await addDoc(collection(db, "sections"), payload);
    }

    closeAllModals();
    showToast("تم حفظ القسم", `تم اعتماد قسم «${name}».`, "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ مؤلف --- */
async function handleAuthorSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const name = $("auth-name").value.trim();
  if (!name) return;

  setBtnLoading(submitBtn, true);
  try {
    const id = $("auth-id").value.trim();
    const email = normalizeEmail($("auth-email").value);
    const freeOwnBooks = $("auth-free-own-books").checked;
    const rewardChoice = $("auth-reward-days").value;

    const payload = {
      name,
      slug: $("auth-slug").value.trim() || slugify(name, "author"),
      photoUrl: $("auth-photo-url").value.trim(),
      photoKey: $("auth-photo-key").value.trim(),
      email,
      bio: $("auth-bio").value.trim(),
      visible: $("auth-visible").checked,
      freeOwnBooks,
      updatedAt: serverTimestamp()
    };

    let authorId = id;
    if (id) {
      await updateDoc(doc(db, "authors", id), payload);
    } else {
      payload.createdAt = serverTimestamp();
      const ref = await addDoc(collection(db, "authors"), payload);
      authorId = ref.id;
    }

    const linkedProducts = state.products.filter((p) => p.authorId === authorId);
    for (const prod of linkedProducts) {
      await updateDoc(doc(db, "products", prod.id), {
        authorName: name,
        authorEmail: email,
        authorFreeRead: freeOwnBooks
      }).catch(() => {});
      if (prod.hasDigitalFile) {
        await setDoc(doc(db, "digital_assets", prod.id), {
          authorEmail: email,
          authorFreeRead: freeOwnBooks
        }, { merge: true }).catch(() => {});
      }
    }

    if (isDigitalEnabled() && rewardChoice !== "none" && isOwnerOrAbove()) {
      if (!email) {
        showToast("تنبيه", "تم حفظ المؤلف لكن لم يُفعّل الاشتراك لعدم إدخال بريده الإلكتروني.", "warning");
      } else if (rewardChoice === "revoke") {
        await setDoc(doc(db, "subscriptions", email), {
          email,
          active: false,
          lifetime: false,
          note: `تم إيقاف مكافأة الكاتب (${name})`,
          updatedAt: serverTimestamp()
        }, { merge: true });
      } else {
        await grantOrUpdateSubscription(email, {
          preset: rewardChoice,
          note: `مكافأة اشتراك للكاتب: ${name}`,
          active: true
        });
      }
    }

    closeAllModals();
    showToast("تم الحفظ", `تم حفظ بيانات المؤلف «${name}» بنجاح.`, "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ الاشتراك اليدوي --- */
async function handleSubManualSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);
  try {
    const email = normalizeEmail($("sub-email").value);
    await grantOrUpdateSubscription(email, {
      preset: $("sub-preset").value,
      customDate: $("sub-expires-at").value,
      note: $("sub-note").value.trim() || "تفعيل يدوي من الإدارة",
      active: $("sub-active").checked
    });
    closeAllModals();
    showToast("تم التفعيل", `تم تحديث اشتراك ${email} بنجاح.`, "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ الكوبون --- */
async function handleCouponSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const code = $("coup-code").value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!code) return showToast("رمز غير صالح", "يرجى كتابة رمز كوبون بحروف إنجليزية وأرقام.", "warning");

  setBtnLoading(submitBtn, true);
  try {
    const isEditing = Boolean($("coup-editing").value);
    const type = $("coup-type").value;
    const expiresVal = $("coup-expires").value;

    const payload = {
      code,
      type,
      value: type === "free_sub" ? 100 : Number($("coup-value").value) || 0,
      subDays: type === "free_sub" ? Math.max(1, Number($("coup-sub-days").value) || 30) : null,
      maxUses: Math.max(1, Number($("coup-max-uses").value) || 1),
      expiresAt: expiresVal ? Timestamp.fromDate(new Date(`${expiresVal}T23:59:59`)) : null,
      scope: type === "free_sub" ? "subscriptions" : $("coup-scope").value,
      note: $("coup-note").value.trim(),
      active: $("coup-active").checked,
      updatedAt: serverTimestamp()
    };

    if (!isEditing) {
      payload.usedCount = 0;
      payload.usedBy = [];
      payload.createdAt = serverTimestamp();
    }

    await setDoc(doc(db, "coupons", code), payload, { merge: true });
    closeAllModals();
    showToast("تم حفظ الكوبون", `رمز الكوبون: ${code}`, "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ باقة اشتراك --- */
async function handlePlanSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);
  try {
    const id = $("plan-id").value.trim();
    const features = $("plan-features").value
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const payload = {
      title: $("plan-title").value.trim(),
      badge: $("plan-badge").value.trim(),
      price: Number($("plan-price").value) || 0,
      days: Math.max(1, Number($("plan-days").value) || 30),
      order: Number($("plan-order").value) || 1,
      features,
      active: $("plan-active").checked,
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(doc(db, "plans", id), payload);
    } else {
      payload.createdAt = serverTimestamp();
      await addDoc(collection(db, "plans"), payload);
    }

    closeAllModals();
    showToast("تم حفظ الباقة", "تم تحديث باقات الاشتراك بنجاح.", "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- تحديث حالة الطلب / حذف الطلب / اعتماد الاشتراك --- */
async function handleOrderStatusSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const id = $("ord-id").value;
  if (!id) return;

  setBtnLoading(submitBtn, true);
  try {
    await updateDoc(doc(db, "orders", id), {
      status: $("ord-status").value,
      adminNote: $("ord-admin-note").value.trim(),
      updatedAt: serverTimestamp()
    });
    closeAllModals();
    showToast("تم التحديث", "تم حفظ حالة الطلب بنجاح.", "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

async function handleDeleteOrder() {
  const id = $("ord-id").value;
  const order = state.orders.find((o) => o.id === id);
  if (!order) return;

  const ok = await confirmAction(
    "حذف الطلب نهائياً",
    `هل أنت متأكد من حذف الطلب #${order.invoiceNo || order.id.slice(0, 8)} وإيصاله المرفق نهائياً من قاعدة البيانات؟`,
    "حذف نهائي"
  );
  if (!ok) return;

  try {
    if (order.receiptKey) await deleteFromBridge(order.receiptKey);
    await deleteDoc(doc(db, "orders", order.id));
    closeAllModals();
    showToast("تم الحذف", "تم حذف الطلب وملفاته نهائياً.", "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ في الحذف", err.message, "error");
  }
}

async function handleApproveSubOrder() {
  const id = $("ord-id").value;
  const order = state.orders.find((o) => o.id === id);
  if (!order || !order.userEmail) return;

  const days = Math.max(1, Number(order.planDays) || 30);
  const ok = await confirmAction(
    "اعتماد وتفعيل الاشتراك",
    `سيتم اعتماد الطلب #${order.invoiceNo || order.id.slice(0, 8)} وتفعيل اشتراك ${order.userEmail} فوراً لمدة ${days} يوماً.`,
    "اعتماد وتفعيل الآن"
  );
  if (!ok) return;

  try {
    await grantOrUpdateSubscription(order.userEmail, {
      preset: String(days),
      note: `تفعيل عبر طلب اشتراك #${order.invoiceNo || order.id.slice(0, 8)}`,
      active: true
    });
    await updateDoc(doc(db, "orders", order.id), {
      status: "completed",
      adminNote: $("ord-admin-note").value.trim() || `تم تفعيل الاشتراك لمدة ${days} يوماً`,
      updatedAt: serverTimestamp()
    });
    closeAllModals();
    showToast("تم التفعيل بنجاح", `أصبح اشتراك ${order.userEmail} نشطاً الآن.`, "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ", err.message, "error");
  }
}

/* --- الرد على تذكرة دعم --- */
async function handleTicketReplySubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const id = $("tkt-id").value;
  if (!id) return;

  setBtnLoading(submitBtn, true);
  try {
    await updateDoc(doc(db, "tickets", id), {
      reply: $("tkt-reply").value.trim(),
      status: $("tkt-status").value,
      repliedBy: state.email,
      updatedAt: serverTimestamp()
    });
    closeAllModals();
    showToast("تم إرسال الرد", "تم تحديث التذكرة وحفظ رد الإدارة.", "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ فعالية --- */
async function handleEventSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);
  try {
    const id = $("ev-id").value.trim();
    const payload = {
      title: $("ev-title").value.trim(),
      date: $("ev-date").value,
      location: $("ev-location").value.trim(),
      imageUrl: $("ev-image-url").value.trim(),
      imageKey: $("ev-image-key").value.trim(),
      content: $("ev-content").value.trim(),
      link: $("ev-link").value.trim(),
      published: $("ev-published").checked,
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(doc(db, "events", id), payload);
    } else {
      payload.createdAt = serverTimestamp();
      await addDoc(collection(db, "events"), payload);
    }
    closeAllModals();
    showToast("تم الحفظ", "تم حفظ الفعالية بنجاح.", "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ صفحة --- */
async function handlePageSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const editingSlug = $("page-editing").value.trim();
  const rawSlug = $("page-slug").value.trim();
  const slug = editingSlug || slugify(rawSlug || $("page-title").value, "page");

  setBtnLoading(submitBtn, true);
  try {
    await setDoc(doc(db, "pages", slug), {
      slug,
      title: $("page-title").value.trim(),
      content: $("page-content").value.trim(),
      published: $("page-published").checked,
      showInFooter: $("page-footer").checked,
      updatedAt: serverTimestamp()
    }, { merge: true });
    closeAllModals();
    showToast("تم حفظ الصفحة", "أصبحت الصفحة جاهزة للعرض في المتجر.", "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

async function seedDefaultPages() {
  const defaults = [
    {
      slug: "about",
      title: "من نحن",
      content: "دار صفقات كتابية دار نشر عربية متخصصة في صناعة الكتاب الورقي والرقمي، تسعى لاحتضان الأقلام المبدعة وتقديم تجربة قراءة عربية راقية تواكب العصر."
    },
    {
      slug: "terms",
      title: "سياسة الاستخدام",
      content: "باستخدامك لمتجر دار صفقات كتابية، فإنك توافق على احترام حقوق الملكية الفكرية لجميع الإصدارات المنشورة، والالتزام بالاحترام والموضوعية عند كتابة التقييمات."
    },
    {
      slug: "privacy",
      title: "سياسة الخصوصية",
      content: "تلتزم دار صفقات كتابية بحماية بيانات القراء والعملاء، وتُستخدم بيانات الحساب والموقع الجغرافي فقط لإتمام طلبات الشحن ومتابعة الفواتير بأمان."
    },
    {
      slug: "shipping",
      title: "الشحن والاسترجاع",
      content: "تُشحن الطلبات الورقية خلال 2 إلى 5 أيام عمل بعد تأكيد الطلب. في حال وصول نسخة متضررة، يُرجى التواصل معنا عبر الدعم الفني أو واتساب الدار خلال 48 ساعة لاستبدالها."
    }
  ];

  let added = 0;
  for (const pg of defaults) {
    const exists = state.pages.some((p) => p.id === pg.slug);
    if (!exists) {
      await setDoc(doc(db, "pages", pg.slug), {
        ...pg,
        published: true,
        showInFooter: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      added++;
    }
  }
  if (added > 0) {
    showToast("تم الإنشاء", `تم إنشاء ${added} صفحات أساسية بنجاح، ويمكنك تعديل نصوصها في أي وقت.`, "success");
    await loadAllData();
  } else {
    showToast("الصفحات موجودة", "جميع الصفحات الأساسية الأربع موجودة بالفعل.", "info");
  }
}

/* --- حفظ موظف --- */
async function handleStaffSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const email = normalizeEmail($("stf-email").value);
  if (!email) return;

  setBtnLoading(submitBtn, true);
  try {
    const permissions = $$('input[name="stf-perm"]:checked').map((cb) => cb.value);
    await setDoc(doc(db, "staff", email), {
      email,
      name: $("stf-name").value.trim(),
      title: $("stf-title").value.trim(),
      rolePreset: $("stf-role-preset").value,
      permissions,
      active: $("stf-active").checked,
      updatedAt: serverTimestamp()
    }, { merge: true });

    closeAllModals();
    showToast("تم الحفظ", `تم حفظ صلاحيات الموظف (${email}).`, "success");
    await loadAllData();
  } catch (err) {
    showToast("خطأ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ إعدادات الهوية والتواصل (للمديرة والمطور) --- */
async function handleBrandingSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);
  try {
    const payload = {
      storeName: $("set-store-name").value.trim() || "دار صفقات كتابية",
      tagline: $("set-store-tagline").value.trim(),
      logoUrl: $("set-logo-url").value.trim(),
      logoKey: $("set-logo-key").value.trim(),
      heroTitle: $("set-hero-title").value.trim(),
      currency: $("set-currency").value.trim() || "ر.س",
      whatsapp: $("set-whatsapp").value.trim(),
      contactEmail: normalizeEmail($("set-contact-email").value),
      shippingFee: $("set-shipping-fee").value === "" ? 0 : Number($("set-shipping-fee").value),
      freeShippingMin: $("set-free-shipping-min").value === "" ? 0 : Number($("set-free-shipping-min").value),
      social: {
        instagram: $("set-social-instagram").value.trim(),
        x: $("set-social-x").value.trim(),
        facebook: $("set-social-facebook").value.trim()
      },
      appDownloadUrl: $("set-app-download-url").value.trim(),
      updatedAt: serverTimestamp()
    };

    await setDoc(doc(db, "settings", "store"), payload, { merge: true });
    state.store = { ...state.store, ...payload };
    applyBrandingUI(state.store);
    showToast("تم الحفظ", "تم تحديث هوية الدار وبيانات التواصل والشحن بنجاح.", "success");
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ مفاتيح التشغيل التدريجي وبوابات الدفع (للمطور فقط) --- */
async function handleDevFlagsSubmit(e) {
  e.preventDefault();
  if (!isSysAdmin()) return;
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);

  try {
    const storeUrl = $("dev-store-url").value.trim().replace(/\/+$/, "");
    const features = {
      whatsappCheckout: $("flag-whatsapp-checkout").checked,
      directPayment: $("flag-direct-payment").checked,
      cod: $("flag-cod").checked,
      digitalBooks: $("flag-digital-books").checked
    };
    const mergedTerms = {
      ...DEFAULT_TERMS,
      ...(state.store?.terms || {}),
      whatsappNotice: $("dev-wa-notice").value.trim() || DEFAULT_TERMS.whatsappNotice
    };

    const storePayload = {
      storeUrl,
      features,
      terms: mergedTerms,
      paymentInstructions: $("dev-payment-instructions").value.trim(),
      gatewayLabel: $("dev-gateway-name").value.trim(),
      updatedAt: serverTimestamp()
    };

    const devPayload = {
      gatewayName: $("dev-gateway-name").value.trim(),
      gatewayPublicKey: $("dev-gateway-public-key").value.trim(),
      gatewayCheckoutUrl: $("dev-gateway-checkout-url").value.trim(),
      updatedAt: serverTimestamp(),
      updatedBy: state.email
    };

    await Promise.all([
      setDoc(doc(db, "settings", "store"), storePayload, { merge: true }),
      setDoc(doc(db, "settings", "developer"), devPayload, { merge: true })
    ]);

    state.store = { ...state.store, ...storePayload };
    state.developer = { ...state.developer, ...devPayload };
    applyRoleAndFeatureVisibility();
    renderAll();
    showToast("تم التحديث الفوري", "تم اعتماد مفاتيح التشغيل ورابط المتجر وإعدادات الدفع بنجاح.", "success");
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ استوديو الألوان والزجاجية (للمطور فقط) --- */
async function handleDevThemeSubmit(e) {
  e.preventDefault();
  if (!isSysAdmin()) return;
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);
  try {
    const theme = readThemeFromForm();
    await setDoc(doc(db, "settings", "store"), {
      theme,
      animatedBg: theme.animatedBg,
      updatedAt: serverTimestamp()
    }, { merge: true });

    state.store = { ...state.store, theme, animatedBg: theme.animatedBg };
    applyThemeUI(theme);
    showToast("تم تطبيق الهوية", "تم حفظ الألوان وكثافة الزجاجية وتطبيقها على اللوحة والمتجر.", "success");
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ محرر المصطلحات الحية (للمطور فقط) --- */
async function handleDevTermsSubmit(e) {
  e.preventDefault();
  if (!isSysAdmin()) return;
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);
  try {
    const terms = {
      ...DEFAULT_TERMS,
      ...(state.store?.terms || {}),
      navStore: $("term-nav-store").value.trim() || DEFAULT_TERMS.navStore,
      navAuthors: $("term-nav-authors").value.trim() || DEFAULT_TERMS.navAuthors,
      navDigital: $("term-nav-digital").value.trim() || DEFAULT_TERMS.navDigital,
      navEvents: $("term-nav-events").value.trim() || DEFAULT_TERMS.navEvents,
      btnAddCart: $("term-btn-add-cart").value.trim() || DEFAULT_TERMS.btnAddCart,
      btnWhatsappOrder: $("term-btn-whatsapp-order").value.trim() || DEFAULT_TERMS.btnWhatsappOrder,
      sectionFeatured: $("term-section-featured").value.trim() || DEFAULT_TERMS.sectionFeatured,
      sectionLatest: $("term-section-latest").value.trim() || DEFAULT_TERMS.sectionLatest,
      reviewPolicy: $("term-review-policy").value.trim() || DEFAULT_TERMS.reviewPolicy,
      locationHint: $("term-location-hint").value.trim() || DEFAULT_TERMS.locationHint
    };

    await setDoc(doc(db, "settings", "store"), {
      terms,
      updatedAt: serverTimestamp()
    }, { merge: true });

    state.store = { ...state.store, terms };
    showToast("تم الحفظ", "تم تحديث المصطلحات والنصوص الحية للمتجر العام.", "success");
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ إعدادات SEO (للمطور فقط) --- */
async function handleSeoSubmit(e) {
  e.preventDefault();
  if (!isSysAdmin()) return;
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);
  try {
    const payload = {
      siteUrl: $("seo-site-url").value.trim().replace(/\/+$/, ""),
      gscCode: $("seo-gsc-code").value.trim(),
      metaTitle: $("seo-meta-title").value.trim(),
      metaDesc: $("seo-meta-desc").value.trim(),
      keywords: $("seo-keywords").value.trim(),
      ogImageUrl: $("seo-og-url").value.trim(),
      ogImageKey: $("seo-og-key").value.trim(),
      updatedAt: serverTimestamp()
    };

    await setDoc(doc(db, "settings", "store"), payload, { merge: true });
    state.store = { ...state.store, ...payload };
    applyRoleAndFeatureVisibility();
    showToast("تم الحفظ", "تم تحديث إعدادات محركات البحث وعناكب جوجل.", "success");
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ رابط الجسر السحابي (للمطور فقط) --- */
async function handleInternalSubmit(e) {
  e.preventDefault();
  if (!isSysAdmin()) return;
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(submitBtn, true);
  try {
    const url = normalizeBridgeUrl($("int-bridge-url").value);
    await setDoc(doc(db, "settings", "internal"), {
      bridgeUrl: url,
      updatedAt: serverTimestamp()
    }, { merge: true });
    state.bridgeUrl = url;
    showToast("تم الحفظ", "تم تحديث رابط الجسر السحابي.", "success");
    await checkBridgeHealth(false);
  } catch (err) {
    showToast("خطأ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- تحديث بريد المالك الرسمي (للمطور فقط) --- */
async function handleSysAdminAccessSubmit(e) {
  e.preventDefault();
  if (!isSysAdmin()) return;
  const newOwner = normalizeEmail($("sys-owner-email").value);
  if (!newOwner) return;

  const ok = await confirmAction(
    "نقل ملكية الدار",
    `هل أنت متأكد من تعيين (${newOwner}) كمالك رسمي جديد لدار صفقات كتابية؟ سيفقد المالك السابق صلاحياته الإدارية فوراً.`,
    "نعم، نقل الملكية"
  );
  if (!ok) return;

  try {
    await setDoc(doc(db, "system", "access"), {
      ownerEmail: newOwner,
      updatedAt: serverTimestamp(),
      updatedBy: state.email
    }, { merge: true });
    state.ownerEmail = newOwner;
    showToast("تم التحديث", `تم اعتماد ${newOwner} كمالك رسمي للدار.`, "success");
  } catch (err) {
    showToast("خطأ", err.message, "error");
  }
}

/* ==========================================================================
   13. ربط رفع الملفات والحذف النظيف للنسخ المستبدلة في Cloudflare R2
   ========================================================================== */

function bindFileUploads() {
  // 1. شعار الدار
  $("file-store-logo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const oldKey = $("set-logo-key").value;
    showToast("جاري الرفع", "يتم رفع شعار الدار إلى السحابة...", "info", 2200);
    try {
      const res = await uploadToBridge(file, "branding");
      $("set-logo-url").value = res.url;
      $("set-logo-key").value = res.key;
      updateImagePreview($("preview-store-logo"), $("preview-store-logo-empty"), res.url);
      if (oldKey) deleteFromBridge(oldKey);
      showToast("تم الرفع", "اضغط «حفظ إعدادات الهوية» لاعتماد الشعار الجديد.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  $("btn-remove-logo")?.addEventListener("click", async () => {
    const oldKey = $("set-logo-key").value;
    if (!oldKey && !$("set-logo-url").value) return;
    const ok = await confirmAction("إزالة الشعار", "هل تريد إزالة الشعار والعودة لعرض اسم الدار نصياً؟", "إزالة الشعار");
    if (!ok) return;
    if (oldKey) deleteFromBridge(oldKey);
    $("set-logo-url").value = "";
    $("set-logo-key").value = "";
    updateImagePreview($("preview-store-logo"), $("preview-store-logo-empty"), "");
    showToast("تمت الإزالة", "اضغط «حفظ إعدادات الهوية» لتثبيت التغيير.", "info");
  });

  // 2. صورة المشاركة (SEO OG)
  $("file-seo-og")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const oldKey = $("seo-og-key").value;
    showToast("جاري الرفع", "يتم رفع صورة المشاركة...", "info", 2200);
    try {
      const res = await uploadToBridge(file, "branding");
      $("seo-og-url").value = res.url;
      $("seo-og-key").value = res.key;
      updateImagePreview($("preview-og-image"), $("preview-og-empty"), res.url);
      if (oldKey) deleteFromBridge(oldKey);
      showToast("تم الرفع", "اضغط «حفظ إعدادات الفهرسة» لاعتماد الصورة.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  $("btn-remove-og")?.addEventListener("click", () => {
    const oldKey = $("seo-og-key").value;
    if (oldKey) deleteFromBridge(oldKey);
    $("seo-og-url").value = "";
    $("seo-og-key").value = "";
    updateImagePreview($("preview-og-image"), $("preview-og-empty"), "");
  });

  // 3. غلاف الكتاب / صورة المنتج
  $("file-prod-cover")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const oldKey = $("prod-cover-key").value;
    showToast("جاري الرفع", "يتم رفع صورة الغلاف...", "info", 2200);
    try {
      const sec = state.sections.find((s) => s.id === $("prod-section").value);
      const folder = sec?.type === "accessory" ? "accessories" : "covers";
      const res = await uploadToBridge(file, folder);
      $("prod-cover-url").value = res.url;
      $("prod-cover-key").value = res.key;
      updateImagePreview($("preview-prod-cover"), $("preview-prod-cover-empty"), res.url);
      if (oldKey) deleteFromBridge(oldKey);
      showToast("تم رفع الغلاف", "جاهز للحفظ مع بيانات العمل.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  $("prod-cover-url")?.addEventListener("input", (e) => {
    updateImagePreview($("preview-prod-cover"), $("preview-prod-cover-empty"), e.target.value.trim());
  });

  // 4. ملف الكتاب الرقمي المحمي
  $("file-prod-epub")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const oldKey = $("prod-epub-key").value;
    $("label-prod-epub").textContent = "جاري الرفع المشفر...";
    try {
      const res = await uploadToBridge(file, "books");
      $("prod-epub-key").value = res.key;
      $("label-prod-epub").dataset.fileName = file.name;
      $("label-prod-epub").textContent = `تم الرفع بنجاح: ${file.name}`;
      $("prod-digital-available").checked = true;
      syncProductAvailabilityUI();
      if (oldKey) deleteFromBridge(oldKey);
      showToast("تم رفع الكتاب المحمي", "سيُحفظ الملف فور الضغط على «حفظ العمل».", "success");
    } catch (err) {
      $("label-prod-epub").textContent = "فشل الرفع";
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  // 5. عينة القراءة المجانية
  $("file-prod-preview")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const oldKey = $("prod-preview-key").value;
    $("label-prod-preview").textContent = "جاري رفع العينة...";
    try {
      const res = await uploadToBridge(file, "previews");
      $("prod-preview-url").value = res.url;
      $("prod-preview-key").value = res.key;
      $("label-prod-preview").textContent = `تم رفع العينة: ${file.name}`;
      if (oldKey) deleteFromBridge(oldKey);
      showToast("تم رفع العينة", "أصبحت العينة المجانية جاهزة.", "success");
    } catch (err) {
      $("label-prod-preview").textContent = "فشل الرفع";
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  // 6. صورة المؤلف
  $("file-auth-photo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const oldKey = $("auth-photo-key").value;
    showToast("جاري الرفع", "يتم رفع صورة المؤلف...", "info", 2200);
    try {
      const res = await uploadToBridge(file, "authors");
      $("auth-photo-url").value = res.url;
      $("auth-photo-key").value = res.key;
      updateImagePreview($("preview-auth-photo"), $("preview-auth-photo-empty"), res.url);
      if (oldKey) deleteFromBridge(oldKey);
      showToast("تم الرفع", "صورة المؤلف جاهزة للحفظ.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  $("auth-photo-url")?.addEventListener("input", (e) => {
    updateImagePreview($("preview-auth-photo"), $("preview-auth-photo-empty"), e.target.value.trim());
  });

  // 7. صورة الفعالية
  $("file-ev-image")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const oldKey = $("ev-image-key").value;
    showToast("جاري الرفع", "يتم رفع صورة الفعالية...", "info", 2200);
    try {
      const res = await uploadToBridge(file, "events");
      $("ev-image-url").value = res.url;
      $("ev-image-key").value = res.key;
      updateImagePreview($("preview-ev-img"), $("preview-ev-empty"), res.url);
      if (oldKey) deleteFromBridge(oldKey);
      showToast("تم الرفع", "صورة الفعالية جاهزة للحفظ.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  $("ev-image-url")?.addEventListener("input", (e) => {
    updateImagePreview($("preview-ev-img"), $("preview-ev-empty"), e.target.value.trim());
  });
}

/* ==========================================================================
   14. التنقل وتفويض الأحداث (Event Delegation)
   ========================================================================== */

function switchView(viewName) {
  state.activeView = viewName;
  $$(".nav-pill").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  $$(".view-section").forEach((sec) => sec.classList.toggle("active", sec.id === `view-${viewName}`));

  const activeSection = $(`view-${viewName}`);
  if (activeSection) {
    const visibleTabs = $$(".subtab:not(.hidden)", activeSection);
    const activeTab = visibleTabs.find((t) => t.classList.contains("active"));
    if (visibleTabs.length && !activeTab) {
      activateSubtab(activeSection, visibleTabs[0].dataset.subtab);
    }
  }
}

function activateSubtab(sectionEl, subtabName) {
  $$(".subtab", sectionEl).forEach((t) => t.classList.toggle("active", t.dataset.subtab === subtabName));
  $$(".subview", sectionEl).forEach((v) => v.classList.toggle("active", v.id === `subview-${subtabName}`));
}

function bindEvents() {
  // تسجيل الدخول والخروج
  $("btn-google-login")?.addEventListener("click", async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      if (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(auth, googleProvider);
      } else if (err.code === "auth/unauthorized-domain") {
        showToast(
          "النطاق غير مضاف في Firebase",
          "أضف هذا النطاق في Firebase Console ← Authentication ← Settings ← Authorized domains.",
          "error",
          8000
        );
      } else if (err.code !== "auth/popup-closed-by-user") {
        showToast("تعذّر تسجيل الدخول", err.message, "error");
      }
    }
  });

  $("btn-auth-switch")?.addEventListener("click", () => signOut(auth));
  $("btn-logout")?.addEventListener("click", async () => {
    const ok = await confirmAction("تسجيل الخروج", "هل تريد تسجيل الخروج من لوحة إدارة الدار؟", "تسجيل الخروج");
    if (ok) await signOut(auth);
  });

  // التنقل الرئيسي والفرعي
  $$(".nav-pill").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  $$(".subtab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const parentSection = btn.closest(".view-section");
      if (parentSection) activateSubtab(parentSection, btn.dataset.subtab);
    });
  });

  // الإجراءات السريعة والتحديث
  $$("[data-quick-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.quickAction;
      if (action === "new-product") openProductModal();
      if (action === "manual-sub") openSubModal();
      if (action === "new-coupon") openCouponModal();
    });
  });

  $("btn-refresh-overview")?.addEventListener("click", () => loadAllData(true));
  $("btn-refresh-all")?.addEventListener("click", () => loadAllData(true));
  $("btn-bridge-health")?.addEventListener("click", () => checkBridgeHealth(false));
  $("btn-test-bridge-diag")?.addEventListener("click", () => checkBridgeHealth(false));
  $("btn-test-bridge-settings")?.addEventListener("click", () => {
    state.bridgeUrl = normalizeBridgeUrl($("int-bridge-url").value);
    checkBridgeHealth(false);
  });

  // أزرار الإضافة والتنظيف
  $("btn-add-product")?.addEventListener("click", () => openProductModal());
  $("btn-add-author")?.addEventListener("click", () => openAuthorModal());
  $("btn-add-section")?.addEventListener("click", () => openSectionModal());
  $("btn-purge-expired-trash")?.addEventListener("click", async () => {
    const count = await purgeExpiredTrash(false);
    if (count > 0) renderAll();
  });
  $("btn-add-manual-sub")?.addEventListener("click", () => openSubModal());
  $("btn-add-coupon")?.addEventListener("click", () => openCouponModal());
  $("btn-add-plan")?.addEventListener("click", () => openPlanModal());
  $("btn-add-event")?.addEventListener("click", () => openEventModal());
  $("btn-add-page")?.addEventListener("click", () => openPageModal());
  $("btn-seed-default-pages")?.addEventListener("click", seedDefaultPages);
  $("btn-add-staff")?.addEventListener("click", () => openStaffModal());

  // نسخ بيانات الشحن للمندوب من نافذة الطلب
  $("btn-copy-shipping")?.addEventListener("click", async () => {
    const o = state.orders.find((x) => x.id === state.activeOrderId);
    if (!o) return;
    const text = buildOrderShippingText(o);
    try {
      await navigator.clipboard.writeText(text);
      showToast("تم النسخ للمندوب", "نُسخت بيانات الشحن ورابط موقع خرائط جوجل بنجاح.", "success");
    } catch {
      showToast("تعذّر النسخ التلقائي", "يمكنك نسخ التفاصيل يدوياً من البطاقة.", "warning");
    }
  });

  // توليد Slug تلقائي
  $("prod-title")?.addEventListener("blur", () => {
    if (!$("prod-slug").value.trim() && $("prod-title").value.trim()) {
      $("prod-slug").value = slugify($("prod-title").value, "book");
    }
  });
  $("sec-name")?.addEventListener("blur", () => {
    if (!$("sec-slug").value.trim() && $("sec-name").value.trim()) {
      $("sec-slug").value = slugify($("sec-name").value, "sec");
    }
  });
  $("auth-name")?.addEventListener("blur", () => {
    if (!$("auth-slug").value.trim() && $("auth-name").value.trim()) {
      $("auth-slug").value = slugify($("auth-name").value, "author");
    }
  });
  $("auth-email")?.addEventListener("input", (e) => {
    updateAuthorSubStatusDisplay(e.target.value);
  });
  $("page-title")?.addEventListener("blur", () => {
    if (!$("page-slug").disabled && !$("page-slug").value.trim() && $("page-title").value.trim()) {
      $("page-slug").value = slugify($("page-title").value, "page");
    }
  });

  // تفاعلات حقول المنتج، الاشتراك، الكوبون، والموظف
  $("prod-section")?.addEventListener("change", (e) => updateProductSubsections(e.target.value, ""));
  $("prod-paper-available")?.addEventListener("change", syncProductAvailabilityUI);
  $("prod-digital-available")?.addEventListener("change", syncProductAvailabilityUI);
  $("sub-preset")?.addEventListener("change", toggleSubDateField);
  $("coup-type")?.addEventListener("change", toggleCouponTypeFields);
  $("btn-gen-coupon-code")?.addEventListener("click", () => {
    $("coup-code").value = randomCouponCode("SAFAQAT");
  });
  $("stf-role-preset")?.addEventListener("change", (e) => {
    applyStaffRolePreset(e.target.value, true);
  });

  // معاينة حية لاستوديو الألوان والزجاجية
  const themeInputs = [
    "thm-brand", "thm-accent", "thm-ink", "thm-ink-sec",
    "thm-bg", "thm-bg-alt", "thm-orb1", "thm-orb2", "thm-orb3",
    "thm-glass-alpha", "thm-animated-bg"
  ];
  themeInputs.forEach((id) => {
    $(id)?.addEventListener("input", () => {
      const liveTheme = readThemeFromForm();
      syncThemeCodeLabels(liveTheme);
      applyThemeUI(liveTheme);
    });
  });

  $$("[data-theme-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = THEME_PRESETS[btn.dataset.themePreset];
      if (!preset) return;
      syncThemeCodeLabels(preset);
      applyThemeUI(preset);
      showToast("معاينة فورية", "اضغط «حفظ وتطبيق الألوان» لتثبيت القالب على المتجر واللوحة.", "info", 2800);
    });
  });

  $("btn-reset-theme")?.addEventListener("click", async () => {
    const ok = await confirmAction("استعادة الألوان الافتراضية", "هل تريد إعادة كافة الألوان وشفافية الزجاج إلى القيم الافتراضية وحفظها؟", "استعادة الافتراضي");
    if (!ok) return;
    syncThemeCodeLabels(DEFAULT_THEME);
    applyThemeUI(DEFAULT_THEME);
    try {
      await setDoc(doc(db, "settings", "store"), {
        theme: DEFAULT_THEME,
        animatedBg: true,
        updatedAt: serverTimestamp()
      }, { merge: true });
      state.store = { ...state.store, theme: DEFAULT_THEME, animatedBg: true };
      showToast("تمت الاستعادة", "عادت الهوية إلى ألوانها الافتراضية بنجاح.", "success");
    } catch (err) {
      showToast("خطأ", err.message, "error");
    }
  });

  // البحث والتصفية الفورية
  $("search-products")?.addEventListener("input", renderProducts);
  $("filter-product-section")?.addEventListener("change", renderProducts);
  $("filter-product-status")?.addEventListener("change", renderProducts);
  $("search-authors")?.addEventListener("input", renderAuthors);
  $("search-subs")?.addEventListener("input", renderSubscriptions);
  $("filter-subs-status")?.addEventListener("change", renderSubscriptions);
  $("search-orders")?.addEventListener("input", renderOrders);
  $("filter-orders-status")?.addEventListener("change", renderOrders);
  $("search-tickets")?.addEventListener("input", renderTickets);
  $("filter-tickets-status")?.addEventListener("change", renderTickets);
  $("filter-reviews-status")?.addEventListener("change", renderReviews);
  $("search-users")?.addEventListener("input", renderUsers);

  // ربط النماذج
  $("form-product")?.addEventListener("submit", handleProductSubmit);
  $("form-section")?.addEventListener("submit", handleSectionSubmit);
  $("form-author")?.addEventListener("submit", handleAuthorSubmit);
  $("form-sub-manual")?.addEventListener("submit", handleSubManualSubmit);
  $("form-coupon")?.addEventListener("submit", handleCouponSubmit);
  $("form-plan")?.addEventListener("submit", handlePlanSubmit);
  $("form-order-status")?.addEventListener("submit", handleOrderStatusSubmit);
  $("btn-del-order")?.addEventListener("click", handleDeleteOrder);
  $("btn-approve-sub-order")?.addEventListener("click", handleApproveSubOrder);
  $("form-ticket-reply")?.addEventListener("submit", handleTicketReplySubmit);
  $("form-event")?.addEventListener("submit", handleEventSubmit);
  $("form-page")?.addEventListener("submit", handlePageSubmit);
  $("form-staff")?.addEventListener("submit", handleStaffSubmit);
  $("form-branding")?.addEventListener("submit", handleBrandingSubmit);
  $("form-dev-flags")?.addEventListener("submit", handleDevFlagsSubmit);
  $("form-dev-theme")?.addEventListener("submit", handleDevThemeSubmit);
  $("form-dev-terms")?.addEventListener("submit", handleDevTermsSubmit);
  $("form-seo")?.addEventListener("submit", handleSeoSubmit);
  $("form-internal")?.addEventListener("submit", handleInternalSubmit);
  $("form-sysadmin-access")?.addEventListener("submit", handleSysAdminAccessSubmit);

  // إغلاق النوافذ المنبثقة
  $$(".modal-close").forEach((btn) => btn.addEventListener("click", closeAllModals));
  $("modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === $("modal-backdrop")) closeAllModals();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllModals();
  });
  $("btn-confirm-ok")?.addEventListener("click", () => {
    if (state.confirmResolver) {
      const resolve = state.confirmResolver;
      state.confirmResolver = null;
      closeAllModals();
      resolve(true);
    }
  });

  // تفويض النقرات لجميع أزرار البطاقات والقوائم
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;

    // تعديل / نقل للسلة / استعادة / حذف نهائي لمنتج
    if (btn.dataset.editProduct) return openProductModal(btn.dataset.editProduct);

    if (btn.dataset.trashProduct) {
      const prod = state.products.find((p) => p.id === btn.dataset.trashProduct);
      if (!prod) return;
      const ok = await confirmAction(
        "نقل إلى سلة المحذوفات (مهلة 30 يوماً)",
        `سيتم إخفاء «${prod.title}» من المتجر ونقله إلى سلة المحذوفات، وسيُحذف نهائياً من قاعدة البيانات ومخزن الملفات بعد 30 يوماً. يمكنك التراجع واستعادته في أي وقت قبل انتهاء المدة.`,
        "نقل لسلة المحذوفات"
      );
      if (!ok) return;
      try {
        const now = Date.now();
        await updateDoc(doc(db, "products", prod.id), {
          trashed: true,
          published: false,
          trashedAt: Timestamp.fromDate(new Date(now)),
          purgeAt: Timestamp.fromDate(new Date(now + TRASH_RETENTION_DAYS * 86400000)),
          updatedAt: serverTimestamp()
        });
        showToast("نُقل لسلة المحذوفات", `سيتم الحذف النهائي لـ «${prod.title}» بعد 30 يوماً، ويمكنك استعادته قبل ذلك.`, "warning", 5200);
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    if (btn.dataset.restoreProduct) {
      const prod = state.products.find((p) => p.id === btn.dataset.restoreProduct);
      if (!prod) return;
      const ok = await confirmAction("استعادة العمل", `هل تريد استعادة «${prod.title}» من سلة المحذوفات وإعادته للكتالوج؟`, "استعادة الآن");
      if (!ok) return;
      try {
        await updateDoc(doc(db, "products", prod.id), {
          trashed: false,
          published: true,
          trashedAt: null,
          purgeAt: null,
          updatedAt: serverTimestamp()
        });
        showToast("تمت الاستعادة", `عاد «${prod.title}» إلى الكتالوج والمتجر بنجاح.`, "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    if (btn.dataset.purgeProduct) {
      const prod = state.products.find((p) => p.id === btn.dataset.purgeProduct);
      if (!prod) return;
      const ok = await confirmAction(
        "حذف نهائي لا يمكن التراجع عنه",
        `سيتم مسح «${prod.title}» وغلافه وملفاته نهائياً من Firestore ومن Cloudflare R2 الآن. هل أنت متأكد تماماً؟`,
        "مسح نهائي الآن"
      );
      if (!ok) return;
      try {
        await permanentlyDeleteProductRecord(prod);
        showToast("تم المسح النهائي", `تم تنظيف «${prod.title}» وجميع ملفاته من السحابة.`, "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ في الحذف", err.message, "error");
      }
      return;
    }

    // تعديل / حذف مؤلف
    if (btn.dataset.editAuthor) return openAuthorModal(btn.dataset.editAuthor);
    if (btn.dataset.delAuthor) {
      const a = state.authors.find((x) => x.id === btn.dataset.delAuthor);
      if (!a) return;
      const ok = await confirmAction("حذف المؤلف نهائياً", `هل أنت متأكد من حذف «${a.name}» وصورته نهائياً من قاعدة البيانات؟`, "تأكيد الحذف");
      if (!ok) return;
      try {
        if (a.photoKey) await deleteFromBridge(a.photoKey);
        await deleteDoc(doc(db, "authors", a.id));
        showToast("تم الحذف", "تم حذف المؤلف وملفاته نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // تعديل / حذف قسم
    if (btn.dataset.editSection) return openSectionModal(btn.dataset.editSection);
    if (btn.dataset.delSection) {
      const s = state.sections.find((x) => x.id === btn.dataset.delSection);
      if (!s) return;
      const ok = await confirmAction("حذف القسم نهائياً", `هل أنت متأكد من حذف قسم «${s.name}» من قاعدة البيانات؟`, "تأكيد الحذف");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "sections", s.id));
        showToast("تم الحذف", "تم حذف القسم نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // تعديل / حذف اشتراك
    if (btn.dataset.editSub) return openSubModal(btn.dataset.editSub);
    if (btn.dataset.quickSubEmail) return openSubModal(btn.dataset.quickSubEmail);
    if (btn.dataset.delSub) {
      const ok = await confirmAction("إلغاء وحذف الاشتراك", `هل أنت متأكد من حذف سجل اشتراك (${btn.dataset.delSub}) نهائياً؟`, "إلغاء وحذف");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "subscriptions", btn.dataset.delSub));
        showToast("تم الإلغاء", "تم حذف سجل الاشتراك نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // نسخ / تعديل / حذف كوبون
    if (btn.dataset.copyCoupon) {
      try {
        await navigator.clipboard.writeText(btn.dataset.copyCoupon);
        showToast("تم النسخ", `تم نسخ الرمز: ${btn.dataset.copyCoupon}`, "success", 2400);
      } catch {
        showToast("الرمز", btn.dataset.copyCoupon, "info");
      }
      return;
    }
    if (btn.dataset.editCoupon) return openCouponModal(btn.dataset.editCoupon);
    if (btn.dataset.delCoupon) {
      const ok = await confirmAction("حذف الكوبون نهائياً", `هل أنت متأكد من حذف الكوبون (${btn.dataset.delCoupon})؟`, "حذف نهائي");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "coupons", btn.dataset.delCoupon));
        showToast("تم الحذف", "تم حذف الكوبون نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // تعديل / حذف باقة
    if (btn.dataset.editPlan) return openPlanModal(btn.dataset.editPlan);
    if (btn.dataset.delPlan) {
      const ok = await confirmAction("حذف الباقة نهائياً", "هل أنت متأكد من حذف باقة الاشتراك هذه؟", "حذف نهائي");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "plans", btn.dataset.delPlan));
        showToast("تم الحذف", "تم حذف الباقة نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // عرض طلب / تذكرة
    if (btn.dataset.viewOrder) return openOrderModal(btn.dataset.viewOrder);
    if (btn.dataset.viewTicket) return openTicketModal(btn.dataset.viewTicket);
    if (btn.dataset.delTicket) {
      const ok = await confirmAction("حذف التذكرة نهائياً", "هل أنت متأكد من حذف تذكرة الدعم الفني هذه نهائياً؟", "حذف نهائي");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "tickets", btn.dataset.delTicket));
        showToast("تم الحذف", "تم حذف التذكرة نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // رقابة التقييمات: إخفاء / حذف / تقييد القارئ من التقييم
    if (btn.dataset.toggleReview) {
      const r = state.reviews.find((x) => x.id === btn.dataset.toggleReview);
      if (!r) return;
      try {
        await updateDoc(doc(db, "reviews", r.id), { hidden: !r.hidden, updatedAt: serverTimestamp() });
        showToast("تم التحديث", r.hidden ? "تم إظهار التقييم في المتجر." : "تم إخفاء التقييم عن الزوار.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    if (btn.dataset.toggleReviewRestrict) {
      const targetId = btn.dataset.toggleReviewRestrict;
      const u = state.users.find((x) => x.id === targetId);
      const nextRestrict = !Boolean(u?.reviewRestricted);
      const ok = await confirmAction(
        nextRestrict ? "تقييد الحساب من التقييم" : "فك تقييد التقييم",
        nextRestrict
          ? `سيتم منع هذا القارئ من كتابة أو تعديل التقييمات مستقبلاً، مع استمرار قدرته على التصفح والشراء بشكل طبيعي.`
          : `هل تريد السماح لهذا القارئ بإضافة التقييمات مجدداً؟`,
        nextRestrict ? "تقييد من التقييم" : "فك التقييد"
      );
      if (!ok) return;
      try {
        await setDoc(doc(db, "users", targetId), {
          reviewRestricted: nextRestrict,
          updatedAt: serverTimestamp()
        }, { merge: true });
        showToast("تم التحديث", nextRestrict ? "تم تقييد القارئ من كتابة التقييمات." : "تم فك التقييد عن القارئ.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    if (btn.dataset.delReview) {
      const ok = await confirmAction("حذف التقييم نهائياً", "هل أنت متأكد من حذف هذا التقييم نهائياً من قاعدة البيانات؟", "حذف نهائي");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "reviews", btn.dataset.delReview));
        showToast("تم الحذف", "تم حذف التقييم نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // تعديل / حذف فعالية
    if (btn.dataset.editEvent) return openEventModal(btn.dataset.editEvent);
    if (btn.dataset.delEvent) {
      const ev = state.events.find((x) => x.id === btn.dataset.delEvent);
      if (!ev) return;
      const ok = await confirmAction("حذف الفعالية نهائياً", `هل أنت متأكد من حذف فعالية «${ev.title}» وصورتها نهائياً؟`, "حذف نهائي");
      if (!ok) return;
      try {
        if (ev.imageKey) await deleteFromBridge(ev.imageKey);
        await deleteDoc(doc(db, "events", ev.id));
        showToast("تم الحذف", "تم حذف الفعالية وملفاتها نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // حظر / فك حظر قارئ
    if (btn.dataset.toggleBan) {
      const u = state.users.find((x) => x.id === btn.dataset.toggleBan);
      if (!u) return;
      const nextBan = !u.banned;
      const ok = await confirmAction(
        nextBan ? "حظر الحساب" : "فك الحظر",
        nextBan ? `هل أنت متأكد من حظر حساب (${u.email || u.name})؟` : `هل تريد إعادة تفعيل حساب (${u.email || u.name})؟`,
        nextBan ? "تأكيد الحظر" : "فك الحظر"
      );
      if (!ok) return;
      try {
        await updateDoc(doc(db, "users", u.id), { banned: nextBan, updatedAt: serverTimestamp() });
        showToast("تم التحديث", nextBan ? "تم حظر الحساب." : "تم فك الحظر.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // تعديل / حذف صفحة
    if (btn.dataset.editPage) return openPageModal(btn.dataset.editPage);
    if (btn.dataset.delPage) {
      const ok = await confirmAction("حذف الصفحة نهائياً", "هل أنت متأكد من حذف هذه الصفحة من الموقع نهائياً؟", "حذف نهائي");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "pages", btn.dataset.delPage));
        showToast("تم الحذف", "تم حذف الصفحة نهائياً.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // تعديل / حذف موظف
    if (btn.dataset.editStaff) return openStaffModal(btn.dataset.editStaff);
    if (btn.dataset.delStaff) {
      const ok = await confirmAction("حذف الموظف نهائياً", `سيتم سحب صلاحيات (${btn.dataset.delStaff}) وحذفه من الفريق نهائياً.`, "حذف نهائي");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "staff", btn.dataset.delStaff));
        showToast("تم الحذف", "تمت إزالة الموظف بنجاح.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
    }
  });

  bindFileUploads();
}

/* ==========================================================================
   15. دورة حياة المصادقة وتشغيل لوحة التحكم
   ========================================================================== */

async function initAuthLifecycle() {
  preloadPublicBranding();
  getRedirectResult(auth).catch(() => {});

  onAuthStateChanged(auth, async (user) => {
    const authGate = $("auth-gate");
    const adminShell = $("admin-shell");
    const authLoading = $("auth-loading");
    const authActions = $("auth-actions");
    const authDenied = $("auth-denied");

    if (!user) {
      state.user = null;
      state.email = "";
      state.role = null;
      state.staffDoc = null;
      adminShell.classList.add("hidden");
      authGate.classList.remove("hidden");
      authLoading.classList.add("hidden");
      authDenied.classList.add("hidden");
      authActions.classList.remove("hidden");
      return;
    }

    authLoading.classList.remove("hidden");
    authActions.classList.add("hidden");
    authDenied.classList.add("hidden");

    const email = normalizeEmail(user.email);
    const { role, staffDoc } = await resolveUserRole(email);

    if (!role) {
      authLoading.classList.add("hidden");
      authDenied.classList.remove("hidden");
      $("auth-denied-msg").textContent = `الحساب (${email}) لا يملك صلاحيات إدارية في دار صفقات كتابية.`;
      return;
    }

    state.user = user;
    state.email = email;
    state.role = role;
    state.staffDoc = staffDoc;

    $("current-user-name").textContent = user.displayName || staffDoc?.name || email.split("@")[0];
    const avatar = $("current-user-avatar");
    if (user.photoURL && avatar) {
      avatar.src = user.photoURL;
      avatar.classList.remove("hidden");
    } else if (avatar) {
      avatar.classList.add("hidden");
    }

    applyRoleAndFeatureVisibility();
    authGate.classList.add("hidden");
    adminShell.classList.remove("hidden");
    switchView("overview");

    await loadAllData(false);
  });
}

/* الانطلاق */
bindEvents();
initAuthLifecycle();
