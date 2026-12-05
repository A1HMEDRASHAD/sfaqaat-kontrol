/* ==========================================================================
   دار صفقات كتابية — المحرك السيادي المحدّث للوحة التحكم (safaqat-admin)
   الجزء 1 من 2:
   - Firebase v10 + جسر Cloudflare R2 + محرك الربط المرن والمحصّن مع تطبيق «ص»
   - فحص تلقائي لملفات الكتب الرقمية وحالة الجسر قبل المزامنة مع «ص»
   - منظومة الكوبونات الذكية + صانع الباقات (Bundles) + الهدية التلقائية
   - أدوات الإكسسوارات المستقلة + الغلاف الخلفي (360°) + بوابة «انشر معنا» + تنبيهات التوفر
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
   1. الإعدادات التأسيسية والثوابت
   ========================================================================== */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAI6_5EC1Z5dRZ0TKAhOv038KrvmjQyogI",
  authDomain: "safaqat-kitabiya.firebaseapp.com",
  projectId: "safaqat-kitabiya",
  storageBucket: "safaqat-kitabiya.firebasestorage.app"
};

const SAAD_PROJECT_ID = "saad-app01";
const SAAD_FIREBASE_KEY = "AIzaSyDb6xRfUCCyU5fsV-_uKrZF6Xnxsaw7dSg";
const SAAD_COMMIT_URL = `https://firestore.googleapis.com/v1/projects/${SAAD_PROJECT_ID}/databases/(default)/documents:commit?key=${SAAD_FIREBASE_KEY}`;
const SAAD_DOC_BASE = `projects/${SAAD_PROJECT_ID}/databases/(default)/documents`;

const DEFAULT_BRIDGE_URL = "https://safaqat-bridge.a1hmedrashad.workers.dev";
const TRASH_RETENTION_DAYS = 30;

const FALLBACK_SYSADMINS = [
  "a1hmedrashad@gmail.com",
  "rawialshamal@gmail.com"
];
const FALLBACK_OWNER_EMAIL = "safaqatkitabiya@gmail.com";

const CURRENCY_CATALOG = {
  EGP: { code: "EGP", symbol: "ج.م", name: "الجنيه المصري" },
  SAR: { code: "SAR", symbol: "ر.س", name: "الريال السعودي" },
  USD: { code: "USD", symbol: "$", name: "الدولار الأمريكي" }
};

const DEFAULT_FEATURES = {
  whatsappCheckout: true,
  directPayment: false,
  cod: false,
  digitalBooks: false,
  publishPortal: true
};

const DEFAULT_THEME = {
  brand: "#8b1a2b",
  accent: "#b88435",
  ink: "#1c1617",
  inkSec: "#5c4f51",
  bg: "#f7f2ee",
  bgAlt: "#ece2dc",
  orb1: "#c98f46",
  orb2: "#8b1a2b",
  orb3: "#e3be9c",
  glassAlpha: 64,
  animatedBg: true
};

const THEME_PRESETS = {
  crimson: { ...DEFAULT_THEME },
  emerald: {
    brand: "#144a3f", accent: "#b88435", ink: "#1b1814", inkSec: "#585046",
    bg: "#f6f1e7", bgAlt: "#eae1d1", orb1: "#c8923e", orb2: "#176152", orb3: "#e4bf84",
    glassAlpha: 62, animatedBg: true
  },
  royal: {
    brand: "#1b3b6f", accent: "#c5933a", ink: "#151922", inkSec: "#4d5668",
    bg: "#f2f5fa", bgAlt: "#e3eaf4", orb1: "#3b6eb5", orb2: "#1b3b6f", orb3: "#d8b068",
    glassAlpha: 64, animatedBg: true
  },
  violet: {
    brand: "#4a2559", accent: "#c08552", ink: "#1d1621", inkSec: "#5a4d62",
    bg: "#f8f4fa", bgAlt: "#ece3f1", orb1: "#8d5ca3", orb2: "#4a2559", orb3: "#ddb084",
    glassAlpha: 64, animatedBg: true
  },
  sand: {
    brand: "#5c4028", accent: "#b97a2d", ink: "#1e1914", inkSec: "#5c5247",
    bg: "#f7f1e5", bgAlt: "#e9decb", orb1: "#cfa063", orb2: "#7d5836", orb3: "#e6c796",
    glassAlpha: 62, animatedBg: true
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

const HOME_BLOCK_CATALOG = [
  { key: "events3d", title: "بانر الفعاليات ثلاثي الأبعاد (3D Carousel)", desc: "عارض 3D تفاعلي في أعلى الصفحة الرئيسية يدور تلقائياً وباللمس للفعاليات المنشورة" },
  { key: "hero", title: "الافتتاحية والعمل البارز (Hero)", desc: "البانر الأدبي في أعلى الرئيسية — عطّله لتفتح الصفحة مباشرة على الرفوف" },
  { key: "sections", title: "شريط الأقسام السريع", desc: "أزرار التنقل السريع لأقسام الدار والإكسسوارات" },
  { key: "bundles", title: "عروض الباقات المجمّعة (Bundles)", desc: "بطاقات العروض المجمّعة التي تجمع عدة كتب بسعر موحد وتوفير واضح" },
  { key: "latest", title: "أحدث الإصدارات (رفوف المكتبة)", desc: "عرض أحدث الكتب والأعمال على رفوف المكتبة الفاخرة أو الشبكة" },
  { key: "featured", title: "مختارات الدار (المميزة)", desc: "الكتب المعلّمة بوسم «ضمن مختارات الدار»" },
  { key: "forYou", title: "مختارة لاهتماماتك", desc: "اقتراحات ذكية تتغير حسب ما يحفظه أو يتصفحه القارئ" },
  { key: "authors", title: "مؤلفو الدار (بطاقات أفقية)", desc: "شريط تعريفي بكتّاب ومؤلفي الدار" },
  { key: "events", title: "الفعاليات والمعارض (البطاقات الكلاسيكية)", desc: "بطاقات المعارض وحفلات التوقيع أسفل الرئيسية" },
  { key: "publishBanner", title: "بوابة «انشر معنا» للكتّاب", desc: "دعوة احترافية للمؤلفين لتقديم مخطوطاتهم عبر نموذج النشر المتكامل" },
  { key: "digitalPromo", title: "بانر المكتبة الرقمية وتطبيق «ص»", desc: "يظهر تلقائياً عند تفعيل إظهار النسخ الإلكترونية في المتجر" }
];

const DEFAULT_LAYOUT = {
  logoHeight: 48,
  colsDesktop: 5,
  colsMobile: 2,
  newBookDays: 14,
  defaultDisplayMode: "shelf",
  showRatings: true,
  showSaveBtn: true,
  showQuickCart: true,
  footerMode: "full",
  blockOrder: HOME_BLOCK_CATALOG.map((b) => b.key),
  blocks: {
    events3d: true,
    hero: true,
    sections: true,
    bundles: true,
    latest: true,
    featured: true,
    forYou: true,
    authors: true,
    events: true,
    publishBanner: true,
    digitalPromo: true
  }
};

const STAFF_PRESETS = {
  support: {
    title: "أخصائي دعم فني وخدمة قراء",
    perms: ["tickets", "reviews"],
    note: "مناسب للرد على تذاكر الدعم الفني ومراقبة التقييمات والاقتباسات دون الوصول لتعديل الكتب أو الأسعار."
  },
  editor: {
    title: "محرر محتوى وكتالوج ومخطوطات",
    perms: ["catalog", "authors", "events", "bookstores", "manuscripts"],
    note: "مناسب لرفع إصدارات الدار، مراجعة مخطوطات انشر معنا، إضافة المؤلفين، ونشر أخبار المعارض."
  },
  shipping: {
    title: "منسق طلبات وشحن",
    perms: ["orders", "tickets", "bookstores"],
    note: "مناسب لمراجعة الفواتير ومواقع التوصيل والتنسيق مع شركات الشحن ونقاط التوزيع."
  },
  supervisor: {
    title: "مشرف تشغيل شامل",
    perms: ["catalog", "authors", "orders", "manuscripts", "tickets", "reviews", "events", "bookstores"],
    note: "يمتلك جميع الصلاحيات التشغيلية اليومية دون تعديل الهوية أو الكوبونات أو إعدادات المطور."
  }
};

const ORDER_STATUS_META = {
  pending: { label: "بانتظار المراجعة", cls: "pill-warn" },
  processing: { label: "قيد التجهيز / الشحن", cls: "pill-info" },
  completed: { label: "مكتمل / معتمد", cls: "pill-ok" },
  rejected: { label: "مرفوض / ملغي", cls: "pill-danger" }
};

const MANUSCRIPT_STATUS_META = {
  new: { label: "جديد", cls: "pill-new" },
  reviewing: { label: "قيد القراءة والتقييم", cls: "pill-info" },
  approved: { label: "مقبول للنشر", cls: "pill-ok" },
  needs_edit: { label: "يحتاج تعديلات", cls: "pill-warn" },
  rejected: { label: "معتذر عنه", cls: "pill-danger" }
};

const COUPON_SCOPE_LABELS = {
  all_products: "شامل كل المتجر",
  products: "الكتب والمنتجات",
  books_only: "الكتب الورقية فقط",
  accessories_only: "الإكسسوارات فقط",
  bundles_only: "عروض الباقات فقط",
  specific_section: "قسم محدد",
  specific_products: "كتب / منتجات محددة",
  subscriptions: "الاشتراكات الرقمية فقط",
  all: "شامل"
};

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/* ==========================================================================
   2. الحالة المركزية للوحة التحكم (State)
   ========================================================================== */

const state = {
  user: null,
  role: null,
  perms: new Set(),
  ownerEmail: FALLBACK_OWNER_EMAIL,
  sysadminEmails: [...FALLBACK_SYSADMINS],
  bridgeUrl: DEFAULT_BRIDGE_URL,
  saadConfig: {
    enabled: false,
    partnerId: "",
    apiKey: "",
    autoSyncBooks: true,
    autoSyncSubs: true,
    lastSyncedAt: null
  },
  store: {},
  draftLayout: structuredClone(DEFAULT_LAYOUT),
  sections: [],
  products: [],
  authors: [],
  bookstores: [],
  bundles: [],
  subscriptions: [],
  coupons: [],
  plans: [],
  orders: [],
  manuscripts: [],
  stockAlerts: [],
  tickets: [],
  reviews: [],
  events: [],
  users: [],
  pages: [],
  staff: [],
  couponSelectedIds: [],
  bundleSelectedIds: [],
  activeView: "overview",
  confirmCallback: null
};

/* ==========================================================================
   3. أدوات مساعدة عامة
   ========================================================================== */

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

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

function getCleanBridgeUrl() {
  const raw = String(state.bridgeUrl || DEFAULT_BRIDGE_URL).trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(raw) ? raw : DEFAULT_BRIDGE_URL;
}

function cleanPhone(phone) {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  return digits.startsWith("00") ? digits.slice(2) : digits;
}

function slugify(text, fallbackPrefix = "item") {
  const clean = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[^\u0600-\u06FFa-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return clean || `${fallbackPrefix}-${Date.now().toString(36)}`;
}

function toDateObj(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val.toDate === "function") return val.toDate();
  if (typeof val.seconds === "number") return new Date(val.seconds * 1000);
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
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

function formatDateInput(val) {
  const d = toDateObj(val);
  if (!d) return "";
  return d.toISOString().split("T")[0];
}

function getCurrencyCode() {
  return state.store?.currencyCode || "EGP";
}

function getCurrency() {
  return state.store?.currency || CURRENCY_CATALOG[getCurrencyCode()]?.symbol || "ج.م";
}

function formatPrice(num, customSymbol = null) {
  const n = Number(num);
  if (!Number.isFinite(n) || n <= 0) return "0 " + (customSymbol || getCurrency());
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${customSymbol || getCurrency()}`;
}

function getProductEffectivePrice(p) {
  if (!p) return 0;
  const sale = Number(p.salePrice);
  if (Number.isFinite(sale) && sale > 0) return sale;
  const base = Number(p.price);
  return Number.isFinite(base) && base > 0 ? base : 0;
}

function isProductAccessory(p) {
  if (!p) return false;
  if (p.itemKind === "accessory") return true;
  const sec = state.sections.find((s) => s.id === p.sectionId);
  return sec?.type === "accessory";
}

function getFeatures() {
  const merged = { ...DEFAULT_FEATURES, ...(state.store?.features || {}) };
  if (!merged.whatsappCheckout && !merged.directPayment && !merged.cod) {
    merged.whatsappCheckout = true;
  }
  return merged;
}

function isDigitalEnabled() {
  return Boolean(getFeatures().digitalBooks);
}

function getNormalizedLayout(raw = {}) {
  const blocks = { ...DEFAULT_LAYOUT.blocks, ...(raw.blocks || {}) };
  const baseKeys = HOME_BLOCK_CATALOG.map((b) => b.key);
  const rawOrder = Array.isArray(raw.blockOrder) && raw.blockOrder.length ? raw.blockOrder : baseKeys;
  const seen = new Set();
  const blockOrder = [];
  rawOrder.forEach((k) => {
    if (baseKeys.includes(k) && !seen.has(k)) {
      seen.add(k);
      blockOrder.push(k);
    }
  });
  baseKeys.forEach((k) => {
    if (!seen.has(k)) {
      if (k === "events3d") blockOrder.unshift(k);
      else blockOrder.push(k);
    }
  });

  return {
    logoHeight: Math.min(96, Math.max(32, Number(raw.logoHeight ?? state.store?.logoHeight ?? 48) || 48)),
    colsDesktop: Math.min(6, Math.max(3, Number(raw.colsDesktop ?? 5) || 5)),
    colsMobile: Number(raw.colsMobile) === 3 ? 3 : 2,
    newBookDays: Math.max(0, Math.min(365, Number(raw.newBookDays ?? 14) || 0)),
    defaultDisplayMode: raw.defaultDisplayMode === "grid" ? "grid" : "shelf",
    showRatings: raw.showRatings !== false,
    showSaveBtn: raw.showSaveBtn !== false,
    showQuickCart: raw.showQuickCart !== false,
    footerMode: ["full", "compact", "hidden"].includes(raw.footerMode) ? raw.footerMode : "full",
    blockOrder,
    blocks
  };
}

function isBookNewAdmin(product) {
  const maxDays = getNormalizedLayout(state.store?.layout || {}).newBookDays;
  if (maxDays <= 0 || !product) return false;
  const created = toDateObj(product.createdAt);
  if (!created) return false;
  const ageDays = (Date.now() - created.getTime()) / 86400000;
  return ageDays >= 0 && ageDays <= maxDays;
}

function isSubActive(sub) {
  if (!sub || sub.active !== true) return false;
  if (sub.lifetime === true) return true;
  const exp = toDateObj(sub.expiresAt);
  return exp ? exp.getTime() > Date.now() : false;
}

function showToast(title, message = "", type = "info", duration = 4000) {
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
    toast.style.transform = "translateY(-10px) scale(0.96)";
    toast.style.transition = "all 0.22s ease";
    setTimeout(() => toast.remove(), 220);
  };
  toast.querySelector(".toast-close").addEventListener("click", close);
  container.appendChild(toast);
  if (duration > 0) setTimeout(close, duration);
}

function setBtnLoading(btn, loading, text = "جاري التنفيذ...") {
  if (!btn) return;
  if (loading) {
    btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="width:15px;height:15px;border-width:2px;"></span><span>${escapeHtml(text)}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
  }
}

function setPreviewImage(imgId, emptyId, url) {
  const img = $(imgId);
  const empty = $(emptyId);
  if (!img || !empty) return;
  const clean = String(url || "").trim();
  if (clean) {
    img.src = clean;
    img.classList.remove("hidden");
    empty.classList.add("hidden");
  } else {
    img.removeAttribute("src");
    img.classList.add("hidden");
    empty.classList.remove("hidden");
  }
}

/* ==========================================================================
   4. الصلاحيات، الهوية، الألوان، ومؤشر الربط مع تطبيق «ص»
   ========================================================================== */

function hasPerm(key) {
  if (state.role === "sysadmin") return true;
  if (key === "sysadmin_only") return false;
  if (state.role === "owner") return true;
  if (key === "owner_only") return false;
  if (key === "catalog") return state.perms.has("catalog") || state.perms.has("authors");
  if (key === "operations") {
    return (
      state.perms.has("orders") ||
      state.perms.has("manuscripts") ||
      state.perms.has("tickets") ||
      state.perms.has("reviews") ||
      state.perms.has("events") ||
      state.perms.has("bookstores")
    );
  }
  return state.perms.has(key);
}

function applyPermissionsUI() {
  $$("[data-perm]").forEach((el) => {
    const allowed = hasPerm(el.dataset.perm);
    el.classList.toggle("hidden", !allowed);
  });

  if (state.role === "staff") {
    const subPermMap = {
      products: "catalog",
      sections: "catalog",
      trash: "catalog",
      authors: "authors",
      orders: "orders",
      manuscripts: "manuscripts",
      "stock-alerts": "orders",
      tickets: "tickets",
      reviews: "reviews",
      events: "events",
      bookstores: "bookstores",
      users: "orders"
    };
    Object.entries(subPermMap).forEach(([tab, perm]) => {
      const btn = document.querySelector(`.subtab[data-subtab="${tab}"]`);
      if (btn) btn.classList.toggle("hidden", !state.perms.has(perm));
    });
  }
}

function updateSaadStatusUI() {
  const cfg = state.saadConfig || {};
  const isReady = Boolean(cfg.enabled && cfg.partnerId && cfg.apiKey);

  const dot = $("saad-dot");
  const label = $("saad-chip-label");
  if (dot) dot.className = `status-dot ${isReady ? "dot-ok" : "dot-err"}`;
  if (label) label.textContent = isReady ? "تطبيق ص: متصل ✓" : "تطبيق ص: مفصول";

  const banner = $("saad-sync-banner");
  const title = $("saad-sync-status-title");
  const desc = $("saad-sync-status-desc");
  if (banner && title && desc) {
    banner.className = `rec-box ${isReady ? "is-ok" : "is-warn"}`;
    if (isReady) {
      title.textContent = `مربوط بنجاح مع تطبيق «ص» (${cfg.partnerId})`;
      desc.textContent = cfg.lastSyncedAt
        ? `آخر مزامنة فورية: ${formatDateAr(cfg.lastSyncedAt, true)} — أي كتاب رقمي أو اشتراك جديد يُزامن لحظياً.`
        : "الربط مفعّل وجاهز للمزامنة الفورية مع تطبيق ص.";
    } else {
      title.textContent = "حالة الربط: مفصول حالياً";
      desc.textContent = "لن تُرسل أي بيانات لتطبيق ص حتى تُدخل معرّف الشريك ومفتاح API وتفعّل مفتاح الربط.";
    }
  }
}

function applyThemeUI(themeObj = {}) {
  const t = { ...DEFAULT_THEME, ...(themeObj || {}) };
  const root = document.documentElement;
  const alphaNum = Math.min(88, Math.max(35, Number(t.glassAlpha) || 64));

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
  document.body.classList.toggle("no-animated-bg", t.animatedBg === false);
}

function applyBrandingUI() {
  const s = state.store || {};
  const name = s.storeName || "دار صفقات كتابية";
  const tagline = s.tagline || "إدارة الكتب، الإكسسوارات، العروض الذكية، المخطوطات، والاشتراكات الفورية.";
  const logoUrl = String(s.logoUrl || "").trim();
  const faviconUrl = String(s.faviconUrl || s.siteIconUrl || logoUrl).trim();

  if (faviconUrl) $("admin-favicon")?.setAttribute("href", faviconUrl);
  if ($("topbar-store-name")) $("topbar-store-name").textContent = name;
  if ($("hero-store-title")) $("hero-store-title").textContent = name;
  if ($("hero-store-tagline")) $("hero-store-tagline").textContent = tagline;

  setPreviewImage("auth-logo-img", "auth-brand-text", logoUrl);
  setPreviewImage("topbar-logo-img", "topbar-brand-text", logoUrl);
  setPreviewImage("hero-logo-img", "hero-brand-fallback", logoUrl);

  const visitBtn = $("btn-visit-store");
  const storeUrl = String(s.storeUrl || s.siteUrl || "").trim();
  if (visitBtn) {
    if (storeUrl) {
      visitBtn.href = storeUrl;
      visitBtn.classList.remove("hidden");
    } else {
      visitBtn.classList.add("hidden");
    }
  }

  applyThemeUI({ ...(s.theme || {}), animatedBg: s.theme?.animatedBg ?? true });
  updateSaadStatusUI();
}

/* ==========================================================================
   5. النوافذ المنبثقة والتأكيد الأمني
   ========================================================================== */

function openModal(id) {
  const backdrop = $("modal-backdrop");
  if (!backdrop) return;
  $$(".modal-dialog", backdrop).forEach((d) => d.classList.add("hidden"));
  const target = $(id);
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
  state.confirmCallback = null;
}

function askConfirm(title, message, onConfirm, confirmLabel = "تأكيد التنفيذ") {
  $("confirm-title").textContent = title;
  $("confirm-message").textContent = message;
  $("btn-confirm-ok").textContent = confirmLabel;
  state.confirmCallback = onConfirm;
  openModal("modal-confirm");
}

/* ==========================================================================
   6. الجسر السحابي Cloudflare Worker + R2
   ========================================================================== */

async function uploadFileToBridge(file, folder = "general") {
  if (!state.user) throw new Error("يرجى تسجيل الدخول أولاً.");
  const token = await state.user.getIdToken();
  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);

  const res = await fetch(`${getCleanBridgeUrl()}/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `تعذر الرفع (HTTP ${res.status})`);
  }
  return data;
}

async function deleteFileFromBridge(key) {
  if (!key || !state.user) return;
  try {
    const token = await state.user.getIdToken();
    await fetch(`${getCleanBridgeUrl()}/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ key })
    });
  } catch {
    // حذف صامت
  }
}

async function checkBridgeHealth(showNotify = false) {
  const dot = $("bridge-dot");
  const label = $("bridge-label");
  const diagStatus = $("diag-bridge-status");
  const diagR2 = $("diag-r2-status");
  const baseUrl = getCleanBridgeUrl();

  if (dot) dot.className = "status-dot dot-busy";
  if (label) label.textContent = "جاري الفحص...";
  if ($("diag-sitemap-link")) $("diag-sitemap-link").href = `${baseUrl}/sitemap.xml`;

  try {
    const res = await fetch(`${baseUrl}/health`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    const ok = res.ok && data.ok !== false;
    const r2Ok = data.r2Connected !== false && data.bucketBound !== false;
    const saadReady = data.saadCompatible === true;

    if (ok) {
      if (dot) dot.className = "status-dot dot-ok";
      if (label) label.textContent = "الجسر متصل";
      if (diagStatus) {
        diagStatus.textContent = saadReady
          ? "متصل ومحدّث لبوابة «ص» ✓"
          : "متصل (ينقصه تحديث بوابة «ص» في Cloudflare)";
      }
      if (diagR2) diagR2.textContent = r2Ok ? "حاوية R2 مربوطة وجاهزة ✓" : "تحقق من ربط SAFAQAT_BUCKET";
      if (showNotify) {
        showToast(
          saadReady ? "الجسر السحابي متصل ومحدّث ✓" : "الجسر متصل لكنه على نسخة قديمة",
          saadReady ? "الاتصال بـ Cloudflare Worker وحاوية R2 وبوابة قراءة «ص» سليم." : "تحقق من نشر التحديث الأخير لمستودع safaqat-bridge على Cloudflare.",
          saadReady ? "success" : "warning",
          4800
        );
      }
      return { ok: true, r2Ok, saadReady };
    } else {
      throw new Error(data.error || "استجابة غير صالحة");
    }
  } catch (err) {
    if (dot) dot.className = "status-dot dot-err";
    if (label) label.textContent = "انقطاع الجسر";
    if (diagStatus) diagStatus.textContent = `تعذّر الاتصال (${err.message})`;
    if (diagR2) diagR2.textContent = "غير معروف";
    if (showNotify) showToast("خلل في الجسر السحابي", err.message, "error");
    return { ok: false, r2Ok: false, saadReady: false };
  }
}

/* ==========================================================================
   7. محرك الربط والمزامنة الفورية مع تطبيق «ص» (saad-app01)
   ========================================================================== */

function isSaadSyncActive(kind = "any") {
  const c = state.saadConfig;
  if (!c || !c.enabled || !c.partnerId || !c.apiKey) return false;
  if (kind === "books") return c.autoSyncBooks !== false;
  if (kind === "subs") return c.autoSyncSubs !== false;
  return true;
}

function buildSaadAuthWrite() {
  const pid = state.saadConfig.partnerId;
  return {
    update: {
      name: `${SAAD_DOC_BASE}/partnerAuth/${pid}`,
      fields: { key: { stringValue: state.saadConfig.apiKey } }
    },
    updateTransforms: [{ fieldPath: "ts", setToServerValue: "REQUEST_TIME" }]
  };
}

function buildSaadPartnerConnectedWrite() {
  const pid = state.saadConfig.partnerId;
  const bridge = getCleanBridgeUrl();
  return {
    update: {
      name: `${SAAD_DOC_BASE}/partners/${pid}`,
      fields: {
        connectionStatus: { stringValue: "connected" },
        bridgeUrl: { stringValue: bridge }
      }
    },
    updateMask: {
      fieldPaths: ["connectionStatus", "bridgeUrl", "lastSyncedAt", "updatedAt"]
    },
    updateTransforms: [
      { fieldPath: "lastSyncedAt", setToServerValue: "REQUEST_TIME" },
      { fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }
    ]
  };
}

async function commitToSaad(writes) {
  const res = await fetch(SAAD_COMMIT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ writes })
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`رفض تطبيق ص الطلب (${res.status}): ${txt.slice(0, 140)}`);
  }
  return res.json();
}

async function syncBookToSaad(bookId, bookData) {
  if (!isSaadSyncActive("books")) return { skipped: true };
  if (isProductAccessory(bookData)) return { skipped: true };

  if (!bookData.digitalAvailable || bookData.trashed === true || bookData.published === false) {
    return deleteBookFromSaad(bookId);
  }

  const pid = state.saadConfig.partnerId;
  const saadDocId = `${pid}_${bookId}`;
  const epubKey = String(bookData.epubKey || "").trim();
  const rawExternalUrl = String(bookData.epubUrl || "").trim();

  // عند وجود ملف مرفوع في R2 (epubKey) نترك fileUrl فارغاً لكي يقرأ تطبيق «ص» عبر بوابة /read المحمية دائماً
  const safeFileUrl = epubKey ? "" : rawExternalUrl;
  const keyOrUrl = (epubKey || rawExternalUrl).toLowerCase();
  const format = keyOrUrl.endsWith(".epub") ? "epub" : "pdf";

  const writes = [
    buildSaadAuthWrite(),
    buildSaadPartnerConnectedWrite(),
    {
      update: {
        name: `${SAAD_DOC_BASE}/books/${saadDocId}`,
        fields: {
          partnerId: { stringValue: pid },
          sourceBookId: { stringValue: String(bookId) },
          title: { stringValue: String(bookData.title || "") },
          authorName: { stringValue: String(bookData.authorName || "") },
          category: { stringValue: String(bookData.sectionName || bookData.subsection || "") },
          format: { stringValue: format },
          coverUrl: { stringValue: String(bookData.coverUrl || "") },
          summary: { stringValue: String(bookData.summary || "") },
          fileUrl: { stringValue: safeFileUrl },
          externalId: { stringValue: String(epubKey || bookId) },
          freeRead: { booleanValue: Boolean(bookData.freeRead) },
          kidsFriendly: { booleanValue: false },
          published: { booleanValue: bookData.published !== false },
          trashed: { booleanValue: false }
        }
      },
      updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }]
    }
  ];

  await commitToSaad(writes);
  return { synced: true, hasFile: Boolean(epubKey || safeFileUrl) };
}

async function deleteBookFromSaad(bookId) {
  if (!isSaadSyncActive("books")) return { skipped: true };
  const pid = state.saadConfig.partnerId;
  const writes = [
    buildSaadAuthWrite(),
    { delete: `${SAAD_DOC_BASE}/books/${pid}_${bookId}` }
  ];
  await commitToSaad(writes).catch(() => {});
  return { deleted: true };
}

async function syncSubscriptionToSaad(emailRaw, subData) {
  if (!isSaadSyncActive("subs")) return { skipped: true };
  const email = normalizeEmail(emailRaw);
  if (!email) return { skipped: true };

  const pid = state.saadConfig.partnerId;
  const subDocId = `${email}_${pid}`;
  const expDate = toDateObj(subData.expiresAt);
  const lifetime = Boolean(subData.lifetime);

  const fields = {
    email: { stringValue: email },
    scope: { stringValue: "partner" },
    partnerId: { stringValue: pid },
    active: { booleanValue: subData.active !== false },
    lifetime: { booleanValue: lifetime },
    note: { stringValue: String(subData.note || "مزامنة من دار صفقات كتابية") },
    expiresAt: !lifetime && expDate
      ? { timestampValue: expDate.toISOString() }
      : { nullValue: null }
  };

  const writes = [
    buildSaadAuthWrite(),
    buildSaadPartnerConnectedWrite(),
    {
      update: {
        name: `${SAAD_DOC_BASE}/subscriptions/${subDocId}`,
        fields
      },
      updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }]
    }
  ];

  await commitToSaad(writes);
  return { synced: true };
}

async function deleteSubscriptionFromSaad(emailRaw) {
  if (!isSaadSyncActive("subs")) return { skipped: true };
  const email = normalizeEmail(emailRaw);
  if (!email) return { skipped: true };
  const pid = state.saadConfig.partnerId;
  const writes = [
    buildSaadAuthWrite(),
    { delete: `${SAAD_DOC_BASE}/subscriptions/${email}_${pid}` }
  ];
  await commitToSaad(writes).catch(() => {});
  return { deleted: true };
}

async function syncAllToSaadNow() {
  if (!state.saadConfig.enabled || !state.saadConfig.partnerId || !state.saadConfig.apiKey) {
    return showToast("أكمل بيانات الربط أولاً", "أدخل معرّف الشريك ومفتاح API وفعّل مفتاح الربط ثم احفظ.", "warning");
  }

  const btn = $("btn-saad-sync-all");
  setBtnLoading(btn, true, "جاري الفحص والمزامنة...");

  try {
    const health = await checkBridgeHealth(false);

    await commitToSaad([buildSaadAuthWrite(), buildSaadPartnerConnectedWrite()]);

    let syncedBooks = 0;
    let missingFiles = 0;
    let syncedSubs = 0;

    if (state.saadConfig.autoSyncBooks !== false) {
      const digitalBooks = state.products.filter(
        (p) => p.trashed !== true && p.published !== false && p.digitalAvailable === true && !isProductAccessory(p)
      );
      for (const b of digitalBooks) {
        const res = await syncBookToSaad(b.id, b);
        syncedBooks += 1;
        if (res.synced && !res.hasFile) missingFiles += 1;
      }
    }

    if (state.saadConfig.autoSyncSubs !== false) {
      for (const s of state.subscriptions) {
        await syncSubscriptionToSaad(s.email || s.id, s);
        syncedSubs += 1;
      }
    }

    const nowIso = new Date().toISOString();
    state.saadConfig.lastSyncedAt = nowIso;
    await setDoc(doc(db, "settings", "internal"), {
      saadSync: { ...state.saadConfig, lastSyncedAt: nowIso },
      updatedAt: serverTimestamp()
    }, { merge: true });

    updateSaadStatusUI();

    const warnings = [];
    if (!health.saadReady) warnings.push("تأكد من نشر تحديث safaqat-bridge على Cloudflare");
    if (missingFiles > 0) warnings.push(`يوجد ${missingFiles} كتاب رقمي بدون ملف PDF/EPUB مرفوع`);

    showToast(
      "تمت المزامنة مع تطبيق «ص» ✓",
      `تمت مزامنة ${syncedBooks} كتاب رقمي و ${syncedSubs} اشتراك.${warnings.length ? ` تنبيه: ${warnings.join(" · ")}.` : ""}`,
      warnings.length ? "warning" : "success",
      6000
    );
  } catch (err) {
    showToast("فشل الاتصال بتطبيق ص", err.message, "error", 5500);
  } finally {
    setBtnLoading(btn, false);
  }
}

/* ==========================================================================
   8. المصادقة وجلب كامل البيانات
   ========================================================================== */

async function resolveUserRole(user) {
  const email = normalizeEmail(user.email);

  const [accessSnap, internalSnap] = await Promise.all([
    getDoc(doc(db, "settings", "access")).catch(() => null),
    getDoc(doc(db, "settings", "internal")).catch(() => null)
  ]);

  const access = accessSnap?.exists() ? accessSnap.data() : {};
  const internal = internalSnap?.exists() ? internalSnap.data() : {};

  if (internal.bridgeUrl) state.bridgeUrl = String(internal.bridgeUrl).trim();
  if (internal.saadSync) {
    state.saadConfig = {
      enabled: Boolean(internal.saadSync.enabled),
      partnerId: String(internal.saadSync.partnerId || "").trim(),
      apiKey: String(internal.saadSync.apiKey || "").trim(),
      autoSyncBooks: internal.saadSync.autoSyncBooks !== false,
      autoSyncSubs: internal.saadSync.autoSyncSubs !== false,
      lastSyncedAt: internal.saadSync.lastSyncedAt || null
    };
  }

  const dbOwner = normalizeEmail(access.ownerEmail || internal.ownerEmail || FALLBACK_OWNER_EMAIL);
  state.ownerEmail = dbOwner || FALLBACK_OWNER_EMAIL;

  const dbSysadmins = [
    ...(Array.isArray(access.sysadminEmails) ? access.sysadminEmails : []),
    ...(Array.isArray(access.sysadmins) ? access.sysadmins : []),
    ...(Array.isArray(internal.sysadminEmails) ? internal.sysadminEmails : []),
    ...FALLBACK_SYSADMINS
  ].map(normalizeEmail).filter(Boolean);

  state.sysadminEmails = Array.from(new Set(dbSysadmins));

  if (state.sysadminEmails.includes(email)) return { role: "sysadmin", perms: new Set(["all"]) };
  if (email === state.ownerEmail) return { role: "owner", perms: new Set(["owner"]) };

  const staffSnap = await getDoc(doc(db, "staff", email)).catch(() => null);
  if (staffSnap?.exists()) {
    const st = staffSnap.data();
    if (st.active !== false) {
      return { role: "staff", perms: new Set(Array.isArray(st.perms) ? st.perms : []), title: st.title || "موظف" };
    }
  }
  return null;
}

async function safeGetCollection(name) {
  try {
    const snap = await getDocs(collection(db, name));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn(`تعذر جلب ${name}:`, err.message);
    return [];
  }
}

async function loadAllAdminData() {
  const [
    storeSnap,
    sections,
    products,
    authors,
    bookstores,
    bundles,
    subscriptions,
    coupons,
    plans,
    orders,
    manuscripts,
    stockAlerts,
    tickets,
    reviews,
    events,
    users,
    pages,
    staff
  ] = await Promise.all([
    getDoc(doc(db, "settings", "store")).catch(() => null),
    safeGetCollection("sections"),
    safeGetCollection("products"),
    safeGetCollection("authors"),
    safeGetCollection("bookstores"),
    safeGetCollection("bundles"),
    safeGetCollection("subscriptions"),
    safeGetCollection("coupons"),
    safeGetCollection("plans"),
    safeGetCollection("orders"),
    safeGetCollection("manuscripts"),
    safeGetCollection("stockAlerts"),
    safeGetCollection("tickets"),
    safeGetCollection("reviews"),
    safeGetCollection("events"),
    safeGetCollection("users"),
    safeGetCollection("pages"),
    safeGetCollection("staff")
  ]);

  state.store = storeSnap?.exists() ? storeSnap.data() : {};
  state.draftLayout = getNormalizedLayout(state.store.layout || {});

  state.sections = sections.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  state.products = products.sort((a, b) => {
    const pinA = Number(a.sortOrder) > 0 ? Number(a.sortOrder) : 999999;
    const pinB = Number(b.sortOrder) > 0 ? Number(b.sortOrder) : 999999;
    if (pinA !== pinB) return pinA - pinB;
    return (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0);
  });
  state.authors = authors.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));
  state.bookstores = bookstores.sort(
    (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || String(a.name || "").localeCompare(String(b.name || ""), "ar")
  );
  state.bundles = bundles.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  state.subscriptions = subscriptions.sort((a, b) => (toDateObj(b.updatedAt)?.getTime() || 0) - (toDateObj(a.updatedAt)?.getTime() || 0));
  state.coupons = coupons.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.plans = plans.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  state.orders = orders.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.manuscripts = manuscripts.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.stockAlerts = stockAlerts.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.tickets = tickets.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.reviews = reviews.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.events = events.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  state.users = users.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.pages = pages.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "ar"));
  state.staff = staff.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));

  applyBrandingUI();
  renderAllViews();
  hydrateAllForms();
}

/* ==========================================================================
   9. العرض الشامل لكافة الأقسام (Renderers)
   ========================================================================== */

function renderAllViews() {
  renderOverview();
  populateProductSectionFilters();
  renderProducts();
  renderAuthors();
  renderSections();
  renderTrash();
  renderCoupons();
  renderBundles();
  renderSubscriptions();
  renderPlans();
  renderOrders();
  renderManuscripts();
  renderStockAlerts();
  renderTickets();
  renderReviews();
  renderEvents();
  renderBookstores();
  renderUsers();
  renderPages();
  renderStaff();
  renderLayoutBlocksEditor();
  updateDiagnosticsInfo();
}

function renderOverview() {
  const activeProds = state.products.filter((p) => p.trashed !== true);
  const pubProds = activeProds.filter((p) => p.published !== false);
  const activeBundles = state.bundles.filter((b) => b.active !== false);
  const activeCoupons = state.coupons.filter((c) => c.active !== false);
  const activeSubs = state.subscriptions.filter(isSubActive);
  const pendingOrders = state.orders.filter((o) => o.status === "pending");
  const openTickets = state.tickets.filter((t) => t.status === "open");
  const newMs = state.manuscripts.filter((m) => !m.status || m.status === "new");
  const visStores = state.bookstores.filter((b) => b.visible !== false);

  $("stat-products").textContent = activeProds.length;
  $("stat-products-sub").textContent = `${pubProds.length} منشور في المتجر`;
  $("stat-promos").textContent = activeBundles.length + activeCoupons.length;
  $("stat-promos-sub").textContent = `${activeBundles.length} باقة · ${activeCoupons.length} كوبون`;
  $("stat-subs").textContent = activeSubs.length;
  $("stat-subs-sub").textContent = isSaadSyncActive("subs") ? "متزامنة لحظياً مع ص ✓" : `من أصل ${state.subscriptions.length} سجل`;
  $("stat-orders").textContent = pendingOrders.length;
  $("stat-tickets-sub").textContent = `${openTickets.length} تذكرة دعم مفتوحة`;
  $("stat-manuscripts").textContent = state.manuscripts.length;
  $("stat-manuscripts-sub").textContent = `${newMs.length} طلب نشر جديد`;
  $("stat-stock-alerts").textContent = state.stockAlerts.length;
  $("stat-bookstores-sub").textContent = `${visStores.length} نقطة توزيع ظاهرة`;

  const msBadge = $("badge-ms-count");
  if (msBadge) {
    msBadge.textContent = newMs.length;
    msBadge.classList.toggle("hidden", newMs.length <= 0);
  }

  const opsTotal = pendingOrders.length + openTickets.length + newMs.length;
  const opsBadge = $("nav-badge-ops");
  if (opsBadge) {
    opsBadge.textContent = opsTotal;
    opsBadge.classList.toggle("hidden", opsTotal <= 0);
  }
}

function populateProductSectionFilters() {
  const filterSel = $("filter-product-section");
  if (filterSel) {
    const current = filterSel.value;
    filterSel.innerHTML = `<option value="">كل الأقسام</option>` +
      state.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("");
    filterSel.value = current;
  }

  const coupSecSel = $("coup-target-section");
  if (coupSecSel) {
    coupSecSel.innerHTML = state.sections.length
      ? state.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("")
      : `<option value="">لا توجد أقسام</option>`;
  }
}

function renderProducts() {
  const grid = $("list-products");
  if (!grid) return;

  const q = String($("search-products")?.value || "").trim().toLowerCase();
  const secId = $("filter-product-section")?.value || "";
  const status = $("filter-product-status")?.value || "";

  const list = state.products.filter((p) => {
    if (p.trashed === true) return false;
    if (secId && p.sectionId !== secId) return false;
    const isAcc = isProductAccessory(p);
    if (status === "published" && p.published === false) return false;
    if (status === "draft" && p.published !== false) return false;
    if (status === "accessory" && !isAcc) return false;
    if (status === "paper_only" && (p.paperAvailable === false || p.digitalAvailable)) return false;
    if (status === "digital_any" && !p.digitalAvailable) return false;
    if (status === "free_digital" && !(p.digitalAvailable && p.freeRead)) return false;
    if (q) {
      const hay = `${p.title || ""} ${p.authorName || ""} ${p.sectionName || ""} ${p.subsection || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  grid.innerHTML = list.length
    ? list.map((p) => {
        const isAcc = isProductAccessory(p);
        const coverHtml = p.coverUrl
          ? `<img src="${escapeHtml(p.coverUrl)}" class="item-cover ${isAcc ? "is-square" : ""}" alt="" loading="lazy">`
          : `<div class="item-cover ${isAcc ? "is-square" : ""}" style="display:flex;align-items:center;justify-content:center;font-weight:800;color:var(--brand);">${escapeHtml((p.title || "ص").slice(0, 1))}</div>`;
        const effPrice = getProductEffectivePrice(p);
        const tags = [];
        tags.push(p.published !== false ? `<span class="pill-tag pill-ok">منشور</span>` : `<span class="pill-tag pill-warn">مسودة</span>`);
        if (isAcc) tags.push(`<span class="pill-tag pill-accent">إكسسوار</span>`);
        if (isBookNewAdmin(p)) tags.push(`<span class="pill-tag pill-new">جديد</span>`);
        if (!isAcc && p.backCoverUrl) tags.push(`<span class="pill-tag pill-info">360° خلفي</span>`);
        if (p.paperAvailable !== false) tags.push(`<span class="pill-tag pill-neutral">${escapeHtml(formatPrice(effPrice))}</span>`);
        if (!isAcc && p.digitalAvailable) {
          const hasDigitalFile = Boolean(String(p.epubKey || p.epubUrl || "").trim());
          tags.push(`<span class="pill-tag ${hasDigitalFile ? "pill-info" : "pill-danger"}">${hasDigitalFile ? (p.freeRead ? "رقمي مجاني في ص ✓" : "اشتراك في ص ✓") : "رقمي بدون ملف!"}</span>`);
        }
        if (p.stock !== null && p.stock !== undefined && p.stock !== "" && Number(p.stock) <= 0) {
          tags.push(`<span class="pill-tag pill-danger">نفدت الكمية</span>`);
        }

        return `
          <article class="item-card">
            <div class="item-card-top">
              ${coverHtml}
              <div class="item-body">
                <h4 class="item-title safe-text">${escapeHtml(p.title)}</h4>
                <p class="item-sub safe-text">${escapeHtml(isAcc ? (p.accessoryMeta?.material || p.sectionName || "إكسسوار") : (p.authorName || "بدون مؤلف"))} · ${escapeHtml(p.sectionName || "غير مصنّف")}</p>
                <div class="item-tags">${tags.join("")}</div>
              </div>
            </div>
            <div class="item-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-product="${escapeHtml(p.id)}">تعديل</button>
              <button type="button" class="btn btn-ghost btn-xs" data-toggle-pub="${escapeHtml(p.id)}">${p.published !== false ? "تحويل لمسودة" : "نشر الآن"}</button>
              <button type="button" class="btn btn-danger btn-xs" data-trash-product="${escapeHtml(p.id)}">نقل للمحذوفات</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد أعمال أو منتجات مطابقة</p></div>`;
}

function renderAuthors() {
  const grid = $("list-authors");
  if (!grid) return;
  const q = String($("search-authors")?.value || "").trim().toLowerCase();
  const list = state.authors.filter((a) => !q || `${a.name || ""} ${a.email || ""} ${a.bio || ""}`.toLowerCase().includes(q));

  grid.innerHTML = list.length
    ? list.map((a) => {
        const count = state.products.filter((p) => p.trashed !== true && p.authorId === a.id).length;
        const avHtml = a.photoUrl
          ? `<img src="${escapeHtml(a.photoUrl)}" class="item-avatar" alt="" loading="lazy">`
          : `<div class="item-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.35rem;color:var(--brand);">${escapeHtml((a.name || "م").slice(0, 1))}</div>`;
        return `
          <article class="item-card">
            <div class="item-card-top">
              ${avHtml}
              <div class="item-body">
                <h4 class="item-title safe-text">${escapeHtml(a.name)}</h4>
                <p class="item-sub safe-text">${escapeHtml(a.email || "بدون بريد مرتبط")}</p>
                <div class="item-tags">
                  <span class="pill-tag pill-info">${count} أعمال</span>
                  <span class="pill-tag ${a.visible !== false ? "pill-ok" : "pill-warn"}">${a.visible !== false ? "ظاهر" : "مخفي"}</span>
                </div>
              </div>
            </div>
            <div class="item-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-author="${escapeHtml(a.id)}">تعديل</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-author="${escapeHtml(a.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا يوجد مؤلفون مضافون بعد</p></div>`;
}

function renderSections() {
  const listEl = $("list-sections");
  if (!listEl) return;
  const typeLabels = { book: "كتب وإصدارات", accessory: "إكسسوارات ومنتجات", mixed: "مختلط" };

  listEl.innerHTML = state.sections.length
    ? state.sections.map((s) => {
        const subs = Array.isArray(s.subsections) ? s.subsections : [];
        const count = state.products.filter((p) => p.trashed !== true && p.sectionId === s.id).length;
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title safe-text">${escapeHtml(s.name)}</h4>
                <span class="pill-tag ${s.type === "accessory" ? "pill-accent" : "pill-neutral"}">${escapeHtml(typeLabels[s.type] || "كتب")}</span>
                <span class="pill-tag pill-info">${count} عمل</span>
                <span class="pill-tag ${s.visible !== false ? "pill-ok" : "pill-warn"}">${s.visible !== false ? "ظاهر" : "مخفي"}</span>
              </div>
              <p class="row-sub safe-text">${subs.length ? `التصنيفات الفرعية: ${subs.map(escapeHtml).join(" · ")}` : "بدون تصنيفات فرعية"}</p>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-section="${escapeHtml(s.id)}">تعديل</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-section="${escapeHtml(s.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد أقسام بعد</p></div>`;
}

function renderTrash() {
  const listEl = $("list-trash");
  const badge = $("badge-trash-count");
  if (!listEl) return;

  const trashed = state.products.filter((p) => p.trashed === true);
  if (badge) {
    badge.textContent = trashed.length;
    badge.classList.toggle("hidden", trashed.length <= 0);
  }

  listEl.innerHTML = trashed.length
    ? trashed.map((p) => {
        const trashedDate = toDateObj(p.trashedAt) || new Date();
        const remaining = Math.max(0, TRASH_RETENTION_DAYS - Math.floor((Date.now() - trashedDate.getTime()) / 86400000));
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title safe-text">${escapeHtml(p.title)}</h4>
                <span class="pill-tag ${remaining <= 3 ? "pill-danger" : "pill-warn"}">متبقي ${remaining} يوم</span>
              </div>
              <p class="row-sub safe-text">${escapeHtml(p.authorName || "")} · نُقل للمحذوفات في ${escapeHtml(formatDateAr(p.trashedAt))}</p>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-success btn-xs" data-restore-product="${escapeHtml(p.id)}">استعادة</button>
              <button type="button" class="btn btn-danger btn-xs" data-purge-product="${escapeHtml(p.id)}">حذف نهائي مع الملفات</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">سلة المحذوفات فارغة</p></div>`;
}

function renderCoupons() {
  const grid = $("list-coupons");
  if (!grid) return;

  grid.innerHTML = state.coupons.length
    ? state.coupons.map((c) => {
        const desc = c.type === "percent"
          ? `خصم ${c.value}%${Number(c.maxDiscount) > 0 ? ` (بحد أقصى ${formatPrice(c.maxDiscount)})` : ""}`
          : c.type === "fixed"
            ? `خصم ${formatPrice(c.value)}`
            : `هدية اشتراك ${c.subDays || 30} يوماً في ص`;

        const scopeText = COUPON_SCOPE_LABELS[c.scope] || "شامل";
        const targetCount = Array.isArray(c.targetProductIds) ? c.targetProductIds.length : 0;
        const secName = c.targetSectionId ? (state.sections.find((s) => s.id === c.targetSectionId)?.name || "") : "";

        return `
          <article class="item-card">
            <div class="item-body">
              <div class="row-head">
                <h4 class="item-title" dir="ltr">${escapeHtml(c.code || c.id)}</h4>
                <span class="pill-tag ${c.active !== false ? "pill-ok" : "pill-danger"}">${c.active !== false ? "فعّال" : "متوقف"}</span>
                <span class="pill-tag pill-info">${escapeHtml(scopeText)}${targetCount ? ` (${targetCount})` : secName ? `: ${escapeHtml(secName)}` : ""}</span>
              </div>
              <p class="item-sub">${escapeHtml(desc)} · استُخدم ${c.usedCount || 0} / ${c.maxUses || 1}</p>
              ${Number(c.minCart) > 0 ? `<div class="row-meta">الحد الأدنى للسلة: ${escapeHtml(formatPrice(c.minCart))}</div>` : ""}
              ${c.expiresAt ? `<div class="row-meta">ينتهي: ${escapeHtml(formatDateAr(c.expiresAt))}</div>` : ""}
              ${c.note ? `<div class="row-meta safe-text">${escapeHtml(c.note)}</div>` : ""}
            </div>
            <div class="item-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-coupon="${escapeHtml(c.id)}">تعديل</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-coupon="${escapeHtml(c.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد كوبونات خصم بعد</p></div>`;
}

function renderBundles() {
  const grid = $("list-bundles");
  if (!grid) return;

  grid.innerHTML = state.bundles.length
    ? state.bundles.map((b) => {
        const ids = Array.isArray(b.itemIds) ? b.itemIds : [];
        const items = ids.map((id) => state.products.find((p) => p.id === id)).filter(Boolean);
        const orig = Number(b.originalPrice) || items.reduce((s, p) => s + getProductEffectivePrice(p), 0);
        const save = Math.max(0, orig - (Number(b.price) || 0));

        const coversHtml = b.coverUrl
          ? `<img src="${escapeHtml(b.coverUrl)}" style="width:100%;height:110px;object-fit:cover;border-radius:10px;" alt="">`
          : `<div class="bundle-covers-stack">${items.slice(0, 5).map((p) =>
              p.coverUrl
                ? `<img src="${escapeHtml(p.coverUrl)}" alt="${escapeHtml(p.title)}">`
                : `<span class="bundle-cover-ph">${escapeHtml((p.title || "ص").slice(0, 1))}</span>`
            ).join("")}</div>`;

        return `
          <article class="item-card">
            ${coversHtml}
            <div class="item-body">
              <div class="row-head">
                <h4 class="item-title safe-text">${escapeHtml(b.title)}</h4>
                <span class="pill-tag ${b.active !== false ? "pill-ok" : "pill-warn"}">${b.active !== false ? "ظاهرة" : "مخفية"}</span>
                ${b.badge ? `<span class="pill-tag pill-accent">${escapeHtml(b.badge)}</span>` : ""}
              </div>
              <p class="item-sub">${items.length} عناصر · بسعر <strong>${escapeHtml(formatPrice(b.price))}</strong> ${save > 0 ? `(توفير ${escapeHtml(formatPrice(save))})` : ""}</p>
              <div class="row-meta safe-text">${items.map((p) => escapeHtml(p.title)).join(" + ")}</div>
            </div>
            <div class="item-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-bundle="${escapeHtml(b.id)}">تعديل</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-bundle="${escapeHtml(b.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد باقات مجمّعة بعد</p><p class="empty-state-desc">اضغط «إنشاء باقة جديدة» لجمع 3 أو 4 كتب في عرض واحد مغرٍ.</p></div>`;
}

function renderSubscriptions() {
  const listEl = $("list-subs");
  if (!listEl) return;
  const q = String($("search-subs")?.value || "").trim().toLowerCase();
  const st = $("filter-subs-status")?.value || "";

  const list = state.subscriptions.filter((s) => {
    const active = isSubActive(s);
    if (st === "active" && !active) return false;
    if (st === "expired" && active) return false;
    if (q && !`${s.email || s.id} ${s.note || ""}`.toLowerCase().includes(q)) return false;
    return true;
  });

  listEl.innerHTML = list.length
    ? list.map((s) => {
        const active = isSubActive(s);
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title" dir="ltr">${escapeHtml(s.email || s.id)}</h4>
                <span class="pill-tag ${active ? "pill-ok" : "pill-danger"}">${active ? "نشط" : "منتهي / متوقف"}</span>
                <span class="pill-tag pill-neutral">${s.lifetime ? "مدى الحياة" : `حتى ${formatDateAr(s.expiresAt)}`}</span>
              </div>
              ${s.note ? `<p class="row-sub safe-text">${escapeHtml(s.note)}</p>` : ""}
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-sub="${escapeHtml(s.id)}">تعديل / تمديد</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-sub="${escapeHtml(s.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد اشتراكات مسجلة</p></div>`;
}

function renderPlans() {
  const grid = $("list-plans");
  if (!grid) return;
  grid.innerHTML = state.plans.length
    ? state.plans.map((p) => `
        <article class="item-card">
          <div class="item-body">
            <div class="row-head">
              <h4 class="item-title safe-text">${escapeHtml(p.title)}</h4>
              ${p.badge ? `<span class="pill-tag pill-accent">${escapeHtml(p.badge)}</span>` : ""}
              <span class="pill-tag ${p.active !== false ? "pill-ok" : "pill-warn"}">${p.active !== false ? "مفعّلة" : "مخفية"}</span>
            </div>
            <p class="item-sub">${escapeHtml(formatPrice(p.price))} · ${escapeHtml(p.days || 30)} يوماً</p>
          </div>
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-plan="${escapeHtml(p.id)}">تعديل</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-plan="${escapeHtml(p.id)}">حذف</button>
          </div>
        </article>`).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد باقات اشتراك رقمي</p></div>`;
}

function renderOrders() {
  const listEl = $("list-orders");
  if (!listEl) return;
  const q = String($("search-orders")?.value || "").trim().toLowerCase();
  const st = $("filter-orders-status")?.value || "";

  const list = state.orders.filter((o) => {
    if (st && o.status !== st) return false;
    if (q) {
      const hay = `${o.invoiceNo || ""} ${o.userName || ""} ${o.phone || ""} ${o.userEmail || ""} ${o.city || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  listEl.innerHTML = list.length
    ? list.map((o) => {
        const meta = ORDER_STATUS_META[o.status] || ORDER_STATUS_META.pending;
        const typeLabel = o.type === "subscription" ? "اشتراك رقمي" : "طلب متجر";
        const curSym = o.currencySymbol || CURRENCY_CATALOG[o.currencyCode]?.symbol || getCurrency();
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title">فاتورة #${escapeHtml(o.invoiceNo || o.id.slice(0, 8))}</h4>
                <span class="pill-tag ${meta.cls}">${meta.label}</span>
                <span class="pill-tag pill-neutral">${typeLabel}</span>
                <span class="pill-tag pill-accent">${escapeHtml(formatPrice(o.total, curSym))}</span>
                ${o.autoGiftTitle ? `<span class="pill-tag pill-ok">🎁 هدية مجانية</span>` : ""}
              </div>
              <p class="row-sub safe-text">${escapeHtml(o.userName || "عميل")} · ${escapeHtml(o.phone || "")} ${o.city ? `· ${escapeHtml(o.city)}` : ""}</p>
              <div class="row-meta">${escapeHtml(formatDateAr(o.createdAt, true))}</div>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-primary btn-xs" data-open-order="${escapeHtml(o.id)}">مراجعة وتحديث</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد طلبات مطابقة</p></div>`;
}

function renderManuscripts() {
  const listEl = $("list-manuscripts");
  if (!listEl) return;
  const q = String($("search-manuscripts")?.value || "").trim().toLowerCase();
  const st = $("filter-manuscripts-status")?.value || "";

  const list = state.manuscripts.filter((m) => {
    const curSt = m.status || "new";
    if (st && curSt !== st) return false;
    if (q) {
      const hay = `${m.title || ""} ${m.authorName || ""} ${m.genre || ""} ${m.email || ""} ${m.phone || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  listEl.innerHTML = list.length
    ? list.map((m) => {
        const meta = MANUSCRIPT_STATUS_META[m.status || "new"] || MANUSCRIPT_STATUS_META.new;
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title safe-text">${escapeHtml(m.title)}</h4>
                <span class="pill-tag ${meta.cls}">${meta.label}</span>
                ${m.genre ? `<span class="pill-tag pill-neutral">${escapeHtml(m.genre)}</span>` : ""}
                ${m.fileUrl ? `<span class="pill-tag pill-info">ملف مرفق ✓</span>` : ""}
              </div>
              <p class="row-sub safe-text">الكاتب: <strong>${escapeHtml(m.authorName || "—")}</strong> · ${escapeHtml(m.wordCount ? `${m.wordCount} كلمة` : "")} ${m.country ? `· ${escapeHtml(m.country)}` : ""}</p>
              <div class="row-meta">${escapeHtml(m.email || "")} · ${escapeHtml(formatDateAr(m.createdAt, true))}</div>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-primary btn-xs" data-open-manuscript="${escapeHtml(m.id)}">فحص وتقييم</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد مخطوطات مرسلة بعد</p><p class="empty-state-desc">ستصل هنا كافة أعمال الكتّاب المرسلة من بوابة «انشر معنا» في المتجر.</p></div>`;
}

function renderStockAlerts() {
  const listEl = $("list-stock-alerts");
  if (!listEl) return;

  listEl.innerHTML = state.stockAlerts.length
    ? state.stockAlerts.map((al) => {
        const phone = cleanPhone(al.phone);
        const waHref = phone
          ? `https://wa.me/${phone}?text=${encodeURIComponent(`مرحباً ${al.name || ""}، نبشّرك من دار صفقات كتابية بأن «${al.productTitle || "الكتاب"}» أصبح متوفراً الآن للطلب!`)}`
          : "";
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title safe-text">${escapeHtml(al.productTitle || "كتاب")}</h4>
                <span class="pill-tag pill-warn">بانتظار التوفر</span>
              </div>
              <p class="row-sub safe-text">${escapeHtml(al.name || "قارئ")} · ${escapeHtml(al.phone || "")} ${al.email ? `· ${escapeHtml(al.email)}` : ""}</p>
              <div class="row-meta">${escapeHtml(formatDateAr(al.createdAt, true))}</div>
            </div>
            <div class="row-actions">
              ${waHref ? `<a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-success btn-xs">تبشير واتساب</a>` : ""}
              ${al.email ? `<a href="mailto:${encodeURIComponent(al.email)}?subject=${encodeURIComponent(`توفر كتاب: ${al.productTitle || ""}`)}" class="btn btn-soft btn-xs">بريد</a>` : ""}
              <button type="button" class="btn btn-danger btn-xs" data-del-stock-alert="${escapeHtml(al.id)}">تم / حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد طلبات إشعار عند التوفر حالياً</p></div>`;
}

function renderTickets() {
  const listEl = $("list-tickets");
  if (!listEl) return;
  const q = String($("search-tickets")?.value || "").trim().toLowerCase();
  const st = $("filter-tickets-status")?.value || "";

  const list = state.tickets.filter((t) => {
    if (st && t.status !== st) return false;
    if (q && !`${t.subject || ""} ${t.message || ""} ${t.userName || ""} ${t.userEmail || ""}`.toLowerCase().includes(q)) return false;
    return true;
  });

  listEl.innerHTML = list.length
    ? list.map((t) => `
        <article class="row-card">
          <div class="row-main">
            <div class="row-head">
              <h4 class="row-title safe-text">${escapeHtml(t.subject)}</h4>
              <span class="pill-tag ${t.status === "replied" ? "pill-ok" : t.status === "closed" ? "pill-neutral" : "pill-warn"}">
                ${t.status === "replied" ? "تم الرد" : t.status === "closed" ? "مغلقة" : "مفتوحة"}
              </span>
            </div>
            <p class="row-sub safe-text">${escapeHtml(t.userName || "")} (${escapeHtml(t.userEmail || "")})</p>
            <div class="row-meta">${escapeHtml(formatDateAr(t.createdAt, true))}</div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn-soft btn-xs" data-open-ticket="${escapeHtml(t.id)}">عرض والرد</button>
          </div>
        </article>`).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد تذاكر دعم فني</p></div>`;
}

function renderReviews() {
  const listEl = $("list-reviews");
  if (!listEl) return;
  const st = $("filter-reviews-status")?.value || "";

  const list = state.reviews.filter((r) => {
    if (st === "visible" && r.hidden === true) return false;
    if (st === "hidden" && r.hidden !== true) return false;
    return true;
  });

  listEl.innerHTML = list.length
    ? list.map((r) => {
        const quoteText = String(r.quote || "").trim();
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title safe-text">${escapeHtml(r.productTitle || "كتاب")}</h4>
                <span class="pill-tag pill-accent">${"★".repeat(Math.min(5, Math.max(1, Number(r.rating) || 5)))}</span>
                <span class="pill-tag ${r.hidden ? "pill-danger" : "pill-ok"}">${r.hidden ? "مخفي" : "ظاهر"}</span>
                ${quoteText ? `<span class="pill-tag pill-info">يتضمن اقتباساً</span>` : ""}
              </div>
              <p class="row-sub safe-text"><strong>${escapeHtml(r.userName || "قارئ")}:</strong> ${escapeHtml(r.comment || "")}</p>
              ${quoteText ? `<div class="review-quote-preview safe-text">«${escapeHtml(quoteText)}»</div>` : ""}
              <div class="row-meta">${escapeHtml(r.userEmail || "")} · ${escapeHtml(formatDateAr(r.createdAt, true))}</div>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-soft btn-xs" data-toggle-review="${escapeHtml(r.id)}">${r.hidden ? "إظهار" : "إخفاء"}</button>
              ${r.userId ? `<button type="button" class="btn btn-ghost btn-xs" data-restrict-reviewer="${escapeHtml(r.userId)}">تقييد الحساب</button>` : ""}
              <button type="button" class="btn btn-danger btn-xs" data-del-review="${escapeHtml(r.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد تقييمات</p></div>`;
}

function renderEvents() {
  const grid = $("list-events");
  if (!grid) return;
  grid.innerHTML = state.events.length
    ? state.events.map((ev) => `
        <article class="item-card">
          ${ev.imageUrl ? `<img src="${escapeHtml(ev.imageUrl)}" style="width:100%;height:140px;object-fit:cover;border-radius:12px;" alt="" loading="lazy">` : ""}
          <div class="item-body">
            <div class="row-head">
              <h4 class="item-title safe-text">${escapeHtml(ev.title)}</h4>
              <span class="pill-tag ${ev.published !== false ? "pill-ok" : "pill-warn"}">${ev.published !== false ? "منشورة" : "مسودة"}</span>
            </div>
            <p class="item-sub safe-text">${escapeHtml(ev.date || "")} ${ev.location ? `· ${escapeHtml(ev.location)}` : ""}</p>
          </div>
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-event="${escapeHtml(ev.id)}">تعديل</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-event="${escapeHtml(ev.id)}">حذف</button>
          </div>
        </article>`).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد فعاليات معلنة</p></div>`;
}

function renderBookstores() {
  const grid = $("list-bookstores");
  if (!grid) return;
  const q = String($("search-bookstores")?.value || "").trim().toLowerCase();
  const list = state.bookstores.filter((b) =>
    !q || `${b.name || ""} ${b.city || ""} ${b.region || ""} ${b.country || ""} ${b.address || ""}`.toLowerCase().includes(q)
  );

  grid.innerHTML = list.length
    ? list.map((b) => {
        const loc = [b.city, b.region, b.country].filter(Boolean).join(" · ");
        const logoHtml = b.logoUrl
          ? `<img src="${escapeHtml(b.logoUrl)}" class="item-logo" alt="" loading="lazy">`
          : `<div class="item-logo"><span class="ms-icon" style="font-size:28px;">storefront</span></div>`;
        return `
          <article class="item-card">
            <div class="item-card-top">
              ${logoHtml}
              <div class="item-body">
                <h4 class="item-title safe-text">${escapeHtml(b.name)}</h4>
                <p class="item-sub safe-text">${escapeHtml(loc || "بدون موقع محدد")}</p>
                <div class="item-tags">
                  <span class="pill-tag ${b.visible !== false ? "pill-ok" : "pill-warn"}">${b.visible !== false ? "ظاهرة" : "مخفية"}</span>
                  ${b.mapsUrl ? `<span class="pill-tag pill-info">خريطة</span>` : ""}
                  ${b.whatsapp ? `<span class="pill-tag pill-accent">واتساب</span>` : ""}
                </div>
              </div>
            </div>
            <div class="item-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-bookstore="${escapeHtml(b.id)}">تعديل</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-bookstore="${escapeHtml(b.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد نقاط توزيع مضافة بعد</p></div>`;
}

function renderUsers() {
  const listEl = $("list-users");
  if (!listEl) return;
  const q = String($("search-users")?.value || "").trim().toLowerCase();
  const list = state.users.filter((u) => !q || `${u.name || ""} ${u.email || ""}`.toLowerCase().includes(q));

  listEl.innerHTML = list.length
    ? list.map((u) => `
        <article class="row-card">
          <div class="row-main">
            <div class="row-head">
              <h4 class="row-title safe-text">${escapeHtml(u.name || "قارئ")}</h4>
              ${u.banned ? `<span class="pill-tag pill-danger">محظور</span>` : ""}
              ${u.reviewRestricted ? `<span class="pill-tag pill-warn">مقيّد من التقييم</span>` : ""}
            </div>
            <p class="row-sub" dir="ltr" style="text-align:right;">${escapeHtml(u.email || "")}</p>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn-soft btn-xs" data-toggle-review-restrict="${escapeHtml(u.id)}">${u.reviewRestricted ? "فك تقييد التقييم" : "تقييد التقييم"}</button>
            <button type="button" class="btn ${u.banned ? "btn-success" : "btn-danger"} btn-xs" data-toggle-ban="${escapeHtml(u.id)}">${u.banned ? "رفع الحظر" : "حظر الحساب"}</button>
          </div>
        </article>`).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا يوجد قراء مسجلون بعد</p></div>`;
}

function renderPages() {
  const listEl = $("list-pages");
  if (!listEl) return;
  listEl.innerHTML = state.pages.length
    ? state.pages.map((pg) => `
        <article class="row-card">
          <div class="row-main">
            <div class="row-head">
              <h4 class="row-title safe-text">${escapeHtml(pg.title)}</h4>
              <span class="pill-tag pill-neutral" dir="ltr">${escapeHtml(pg.id)}</span>
              <span class="pill-tag ${pg.published !== false ? "pill-ok" : "pill-warn"}">${pg.published !== false ? "منشورة" : "مخفية"}</span>
            </div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-page="${escapeHtml(pg.id)}">تعديل</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-page="${escapeHtml(pg.id)}">حذف</button>
          </div>
        </article>`).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد صفحات بعد</p></div>`;
}

function renderStaff() {
  const listEl = $("list-staff");
  if (!listEl) return;
  listEl.innerHTML = state.staff.length
    ? state.staff.map((st) => {
        const perms = Array.isArray(st.perms) ? st.perms : [];
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title safe-text">${escapeHtml(st.name || st.id)}</h4>
                <span class="pill-tag pill-info">${escapeHtml(st.title || "موظف")}</span>
                <span class="pill-tag ${st.active !== false ? "pill-ok" : "pill-danger"}">${st.active !== false ? "نشط" : "موقوف"}</span>
              </div>
              <p class="row-sub" dir="ltr" style="text-align:right;">${escapeHtml(st.email || st.id)}</p>
              <div class="row-meta">الصلاحيات: ${perms.length ? perms.join(" · ") : "بدون صلاحيات"}</div>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-staff="${escapeHtml(st.id)}">تعديل</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-staff="${escapeHtml(st.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا يوجد موظفون مضافون بعد</p></div>`;
}

/* ==================== نهاية الجزء 1 من 2 (الصق الجزء 2 أسفل هذا السطر مباشرة) ==================== */
/* ==========================================================================
   دار صفقات كتابية — المحرك السيادي المحدّث للوحة التحكم (safaqat-admin)
   الجزء 2 من 2: التخطيط، النوافذ الذكية، الكوبونات، الباقات، المخطوطات، والأحداث
   ========================================================================== */

/* ==========================================================================
   10. محرك التخطيط وترتيب الكتل وتعبئة النماذج (Hydration)
   ========================================================================== */

function syncLogoPreviewInLayout(logoUrl, heightPx) {
  const img = $("lay-logo-preview-img");
  const fb = $("lay-logo-preview-fallback");
  const valEl = $("lay-logo-height-val");
  if (valEl) valEl.textContent = `${heightPx}px`;
  if (!img || !fb) return;

  const clean = String(logoUrl || "").trim();
  if (clean) {
    img.src = clean;
    img.style.height = `${heightPx}px`;
    img.classList.remove("hidden");
    fb.classList.add("hidden");
  } else {
    img.classList.add("hidden");
    fb.classList.remove("hidden");
  }
}

function renderLayoutBlocksEditor() {
  const container = $("layout-blocks-list");
  if (!container) return;

  const order = state.draftLayout.blockOrder;
  const blocks = state.draftLayout.blocks;

  container.innerHTML = order.map((key, idx) => {
    const meta = HOME_BLOCK_CATALOG.find((b) => b.key === key);
    if (!meta) return "";
    const enabled = blocks[key] !== false;
    return `
      <div class="layout-block-row ${enabled ? "" : "is-disabled"}">
        <label class="layout-block-switch">
          <input type="checkbox" data-layout-toggle="${escapeHtml(key)}" ${enabled ? "checked" : ""}>
          <div class="layout-block-info">
            <strong>${escapeHtml(meta.title)}</strong>
            <span>${escapeHtml(meta.desc)}</span>
          </div>
        </label>
        <div class="layout-block-actions">
          <button type="button" class="layout-move-btn" data-layout-move="${escapeHtml(key)}" data-dir="-1" ${idx === 0 ? "disabled" : ""} title="تحريك للأعلى">▲</button>
          <button type="button" class="layout-move-btn" data-layout-move="${escapeHtml(key)}" data-dir="1" ${idx === order.length - 1 ? "disabled" : ""} title="تحريك للأسفل">▼</button>
        </div>
      </div>`;
  }).join("");
}

function hydrateAllForms() {
  const s = state.store || {};
  const f = getFeatures();
  const t = { ...DEFAULT_THEME, ...(s.theme || {}) };
  const terms = { ...DEFAULT_TERMS, ...(s.terms || {}) };
  const layout = getNormalizedLayout(s.layout || {});
  const ag = s.autoGift || {};
  state.draftLayout = structuredClone(layout);

  // 1. الهوية والعملة والشحن
  $("set-store-name").value = s.storeName || "دار صفقات كتابية";
  $("set-hero-title").value = s.heroTitle || "";
  $("set-store-tagline").value = s.tagline || "";
  $("set-logo-url").value = s.logoUrl || "";
  $("set-logo-key").value = s.logoKey || "";
  setPreviewImage("preview-store-logo", "preview-store-logo-empty", s.logoUrl);

  const curCode = s.currencyCode && CURRENCY_CATALOG[s.currencyCode] ? s.currencyCode : "EGP";
  $("set-currency-code").value = curCode;
  $("set-currency").value = s.currency || CURRENCY_CATALOG[curCode].symbol;
  $("set-whatsapp").value = s.whatsapp || "";
  $("set-contact-email").value = s.contactEmail || "";
  $("set-shipping-fee").value = s.shippingFee ?? "";
  $("set-free-shipping-min").value = s.freeShippingMin ?? "";
  $("set-app-download-url").value = s.appDownloadUrl || "";
  $("set-show-digital-store").checked = Boolean(f.digitalBooks);
  $("set-publish-portal-enabled").checked = f.publishPortal !== false;
  $("set-social-instagram").value = s.social?.instagram || "";
  $("set-social-x").value = s.social?.x || "";
  $("set-social-facebook").value = s.social?.facebook || "";

  // 2. الهدية التلقائية
  $("ag-enabled").checked = Boolean(ag.enabled);
  $("ag-min-amount").value = ag.minAmount ?? 150;
  $("ag-title").value = ag.title || "";
  $("ag-desc").value = ag.desc || "";

  // 3. الربط مع تطبيق ص
  $("saad-enabled").checked = Boolean(state.saadConfig.enabled);
  $("saad-partner-id").value = state.saadConfig.partnerId || "";
  $("saad-api-key").value = state.saadConfig.apiKey || "";
  $("saad-auto-books").checked = state.saadConfig.autoSyncBooks !== false;
  $("saad-auto-subs").checked = state.saadConfig.autoSyncSubs !== false;
  updateSaadStatusUI();

  // 4. التخطيط والكتل
  $("lay-logo-height").value = layout.logoHeight;
  syncLogoPreviewInLayout(s.logoUrl, layout.logoHeight);
  $("lay-default-display-mode").value = layout.defaultDisplayMode;
  $("lay-new-book-days").value = layout.newBookDays;
  $("lay-cols-desktop").value = String(layout.colsDesktop);
  $("lay-cols-mobile").value = String(layout.colsMobile);
  $("lay-footer-mode").value = layout.footerMode;
  $("lay-show-ratings").checked = layout.showRatings;
  $("lay-show-save").checked = layout.showSaveBtn;
  $("lay-show-quick-cart").checked = layout.showQuickCart;
  renderLayoutBlocksEditor();

  // 5. مفاتيح التشغيل والدفع
  $("dev-store-url").value = s.storeUrl || s.siteUrl || "";
  $("flag-whatsapp-checkout").checked = Boolean(f.whatsappCheckout);
  $("flag-direct-payment").checked = Boolean(f.directPayment);
  $("flag-cod").checked = Boolean(f.cod);
  $("flag-digital-books").checked = Boolean(f.digitalBooks);
  $("dev-wa-notice").value = terms.whatsappNotice;
  $("dev-gateway-name").value = s.gatewayLabel || "";
  $("dev-gateway-public-key").value = s.gatewayPublicKey || "";
  $("dev-gateway-checkout-url").value = s.gatewayCheckoutUrl || "";
  $("dev-payment-instructions").value = s.paymentInstructions || "";

  // 6. الصور الثلاث و SEO
  $("dev-logo-url").value = s.logoUrl || "";
  $("dev-logo-key").value = s.logoKey || "";
  setPreviewImage("preview-dev-logo", "preview-dev-logo-empty", s.logoUrl);

  $("seo-favicon-url").value = s.faviconUrl || "";
  $("seo-favicon-key").value = s.faviconKey || "";
  setPreviewImage("preview-seo-favicon", "preview-seo-favicon-empty", s.faviconUrl);

  $("seo-og-url").value = s.ogImageUrl || "";
  $("seo-og-key").value = s.ogImageKey || "";
  setPreviewImage("preview-og-image", "preview-og-empty", s.ogImageUrl);

  $("seo-site-url").value = s.siteUrl || s.storeUrl || "";
  $("seo-gsc-code").value = s.gscCode || "";
  $("seo-meta-title").value = s.metaTitle || "";
  $("seo-meta-desc").value = s.metaDesc || "";
  $("seo-keywords").value = s.keywords || "";

  // 7. الألوان
  hydrateThemeInputs(t);

  // 8. المصطلحات الحية
  $("term-nav-store").value = terms.navStore;
  $("term-nav-authors").value = terms.navAuthors;
  $("term-nav-digital").value = terms.navDigital;
  $("term-nav-events").value = terms.navEvents;
  $("term-btn-add-cart").value = terms.btnAddCart;
  $("term-btn-whatsapp-order").value = terms.btnWhatsappOrder;
  $("term-section-featured").value = terms.sectionFeatured;
  $("term-section-latest").value = terms.sectionLatest;
  $("term-review-policy").value = terms.reviewPolicy;
  $("term-location-hint").value = terms.locationHint;

  // 9. البنية السحابية والملكية
  $("int-bridge-url").value = getCleanBridgeUrl();
  $("sys-owner-email").value = state.ownerEmail;
}

function hydrateThemeInputs(t) {
  const map = {
    "thm-brand": t.brand, "thm-accent": t.accent, "thm-ink": t.ink, "thm-ink-sec": t.inkSec,
    "thm-bg": t.bg, "thm-bg-alt": t.bgAlt, "thm-orb1": t.orb1, "thm-orb2": t.orb2, "thm-orb3": t.orb3
  };
  Object.entries(map).forEach(([id, val]) => {
    if ($(id)) $(id).value = val;
    if ($(`${id}-val`)) $(`${id}-val`).textContent = val;
  });
  $("thm-glass-alpha").value = t.glassAlpha ?? 64;
  $("thm-glass-alpha-val").textContent = `${t.glassAlpha ?? 64}%`;
  $("thm-animated-bg").checked = t.animatedBg !== false;
}

function readThemeFromInputs() {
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
    glassAlpha: Number($("thm-glass-alpha").value) || 64,
    animatedBg: $("thm-animated-bg").checked
  };
}

function updateDiagnosticsInfo() {
  const f = getFeatures();
  const modes = [];
  if (f.whatsappCheckout) modes.push("واتساب");
  if (f.directPayment) modes.push("دفع مباشر");
  if (f.cod) modes.push("عند الاستلام");
  if (f.digitalBooks) modes.push("المكتبة الرقمية");
  if (isSaadSyncActive("any")) modes.push("ربط ص نشط");
  if ($("diag-active-modes")) $("diag-active-modes").textContent = modes.join(" · ") || "واتساب";
}

/* ==========================================================================
   11. نافذة الكتاب / الإكسسوار المتكيفة + الغلاف الخلفي 360° + مزامنة «ص»
   ========================================================================== */

function populateProductAuthorSelect(selectedAuthorId = "", searchQuery = "") {
  const sel = $("prod-author");
  if (!sel) return;
  const q = String(searchQuery || "").trim().toLowerCase();
  const filtered = state.authors.filter((a) => !q || String(a.name || "").toLowerCase().includes(q));

  sel.innerHTML = `<option value="">بدون مؤلف</option>` +
    filtered.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join("");

  if (selectedAuthorId && filtered.some((a) => a.id === selectedAuthorId)) sel.value = selectedAuthorId;
  else if (filtered.length === 1 && q) sel.value = filtered[0].id;
  else sel.value = "";

  $("prod-author-notfound")?.classList.toggle("hidden", !(q.length >= 2 && filtered.length === 0));
}

function populateProductSubsections(sectionId, selectedSub = "") {
  const subSel = $("prod-subsection");
  if (!subSel) return;
  const sec = state.sections.find((s) => s.id === sectionId);
  const subs = Array.isArray(sec?.subsections) ? sec.subsections : [];
  subSel.innerHTML = `<option value="">بدون تصنيف فرعي</option>` +
    subs.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("");
  subSel.value = selectedSub || "";
}

function syncProductKindUI() {
  const isAcc = $("prod-item-kind")?.value === "accessory";
  $("prod-author-section")?.classList.toggle("hidden", isAcc);
  $("prod-back-cover-box")?.classList.toggle("hidden", isAcc);
  $("prod-accessory-fields")?.classList.toggle("hidden", !isAcc);
  $("prod-digital-toggle-wrap")?.classList.toggle("hidden", isAcc);
  $("prod-book-meta-row")?.classList.toggle("hidden", isAcc);
  if (isAcc) {
    $("prod-digital-available").checked = false;
    $("prod-paper-available").checked = true;
  }
  syncProductAvailabilityUI();
}

function syncProductAvailabilityUI() {
  const isAcc = $("prod-item-kind")?.value === "accessory";
  const paper = $("prod-paper-available").checked;
  const digital = !isAcc && $("prod-digital-available").checked;
  $("prod-paper-fields").classList.toggle("hidden", !paper);
  $("prod-digital-group").classList.toggle("hidden", !digital);

  const hint = $("prod-availability-hint");
  if (!hint) return;
  if (isAcc) {
    hint.textContent = "منتج إكسسوار مستقل — سيُعرض في بطاقة استوديو مربعة مع خيارات الألوان والمقاسات.";
  } else if (!paper && !digital) {
    hint.textContent = "تنبيه: فعّل خياراً واحداً على الأقل (شحن ورقي أو كتاب رقمي في تطبيق ص).";
  } else if (paper && digital) {
    hint.textContent = "متاح للشراء الورقي في المتجر + متاح للقراءة الرقمية ضمن الاشتراك (أو مجاناً) عبر تطبيق «ص».";
  } else if (digital) {
    hint.textContent = "كتاب رقمي فقط — يفتح عبر الاشتراك (أو مجاناً) في تطبيق «ص» دون شحن ورقي.";
  } else {
    hint.textContent = "نسخة ورقية للشحن والتوصيل.";
  }
}

function resetInlineAuthorBox() {
  $("inline-author-box")?.classList.add("hidden");
  $("ia-name").value = "";
  $("ia-email").value = "";
  $("ia-bio").value = "";
  $("ia-photo-url").value = "";
  $("ia-photo-key").value = "";
  $("ia-visible").checked = true;
  $("ia-photo-status").textContent = "اختياري";
  setPreviewImage("preview-ia-photo", "preview-ia-photo-empty", "");
}

function openProductModal(productId = null) {
  const p = productId ? state.products.find((x) => x.id === productId) : null;
  $("form-product").reset();
  resetInlineAuthorBox();

  $("modal-product-title").textContent = p ? `تعديل: ${p.title}` : "إضافة عمل / منتج جديد";
  $("prod-id").value = p?.id || "";
  $("prod-title").value = p?.title || "";
  $("prod-slug").value = p?.slug || "";

  const secSel = $("prod-section");
  if (state.sections.length) {
    secSel.innerHTML = state.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("");
    secSel.value = p?.sectionId || state.sections[0].id;
  } else {
    secSel.innerHTML = `<option value="">أضف قسماً أولاً</option>`;
  }
  populateProductSubsections(secSel.value, p?.subsection || "");

  const inferredKind = p ? (isProductAccessory(p) ? "accessory" : "book")
    : (state.sections.find((s) => s.id === secSel.value)?.type === "accessory" ? "accessory" : "book");
  $("prod-item-kind").value = inferredKind;

  $("prod-author-search").value = "";
  populateProductAuthorSelect(p?.authorId || "", "");

  $("prod-cover-url").value = p?.coverUrl || "";
  $("prod-cover-key").value = p?.coverKey || "";
  setPreviewImage("preview-prod-cover", "preview-prod-cover-empty", p?.coverUrl || "");

  $("prod-back-cover-url").value = p?.backCoverUrl || "";
  $("prod-back-cover-key").value = p?.backCoverKey || "";
  setPreviewImage("preview-prod-back-cover", "preview-prod-back-cover-empty", p?.backCoverUrl || "");

  const acc = p?.accessoryMeta || {};
  $("prod-acc-colors").value = Array.isArray(acc.colors) ? acc.colors.join("، ") : "";
  $("prod-acc-sizes").value = Array.isArray(acc.sizes) ? acc.sizes.join("، ") : "";
  $("prod-acc-material").value = acc.material || "";
  $("prod-acc-dimensions").value = acc.dimensions || "";
  $("prod-acc-contents").value = acc.contents || "";

  $("prod-published").checked = p ? p.published !== false : true;
  $("prod-featured").checked = Boolean(p?.featured);
  $("prod-paper-available").checked = p ? p.paperAvailable !== false : true;
  $("prod-digital-available").checked = Boolean(p?.digitalAvailable);

  $("prod-price").value = p?.price ?? "";
  $("prod-sale-price").value = p?.salePrice ?? "";
  $("prod-stock").value = p?.stock ?? "";
  $("prod-sort-order").value = p?.sortOrder ?? "";

  $("prod-free-read").checked = Boolean(p?.freeRead);
  $("prod-author-free").checked = p ? p.authorFree !== false : true;
  $("prod-epub-key").value = p?.epubKey || "";
  $("prod-epub-url").value = p?.epubUrl || "";
  $("label-prod-epub").textContent = p?.epubKey
    ? `تم رفع ملف الكتاب ✓ (${String(p.epubKey).split("/").pop()})`
    : (p?.epubUrl ? "تم ربط رابط ملف خارجي ✓" : "لم يتم رفع ملف");
  $("prod-preview-url").value = p?.previewUrl || "";
  $("prod-preview-key").value = p?.previewKey || "";
  $("label-prod-preview").textContent = p?.previewUrl ? "تم رفع العينة ✓" : "لا توجد عينة";

  $("prod-summary").value = p?.summary || "";
  $("prod-pages").value = p?.pages || "";
  $("prod-year").value = p?.year || "";
  $("prod-isbn").value = p?.isbn || "";
  $("prod-details").value = p?.details || "";
  $("prod-tags").value = Array.isArray(p?.tags) ? p.tags.join("، ") : "";
  $("prod-seo-title").value = p?.seoTitle || "";
  $("prod-seo-desc").value = p?.seoDesc || "";

  syncProductKindUI();
  openModal("modal-product");
}

async function handleSaveInlineAuthor() {
  const name = $("ia-name").value.trim();
  if (!name) {
    $("ia-name").focus();
    return showToast("اسم المؤلف مطلوب", "يرجى إدخال اسم المؤلف قبل الحفظ.", "warning");
  }

  const btn = $("btn-save-inline-author");
  setBtnLoading(btn, true, "جاري إنشاء المؤلف...");
  try {
    const email = normalizeEmail($("ia-email").value);
    const payload = {
      name,
      slug: slugify(name, "author"),
      email,
      bio: $("ia-bio").value.trim(),
      photoUrl: $("ia-photo-url").value.trim(),
      photoKey: $("ia-photo-key").value.trim(),
      visible: $("ia-visible").checked,
      freeOwnBooks: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const ref = await addDoc(collection(db, "authors"), payload);
    const created = { id: ref.id, ...payload };
    state.authors.push(created);
    state.authors.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));

    $("prod-author-search").value = "";
    populateProductAuthorSelect(created.id, "");
    resetInlineAuthorBox();
    renderAuthors();
    showToast("تم إنشاء المؤلف وربطه", `أصبح «${name}» مرتبطاً بهذا الكتاب.`, "success");
  } catch (err) {
    showToast("تعذّر إنشاء المؤلف", err.message, "error");
  } finally {
    setBtnLoading(btn, false);
  }
}

async function handleSaveProduct(e) {
  e.preventDefault();
  const title = $("prod-title").value.trim();
  const sectionId = $("prod-section").value;
  if (!title) return showToast("العنوان مطلوب", "أدخل عنوان العمل أو المنتج.", "warning");
  if (!sectionId) return showToast("القسم مطلوب", "أضف قسماً أولاً ثم اختره.", "warning");

  const sec = state.sections.find((s) => s.id === sectionId);
  const itemKind = $("prod-item-kind").value === "accessory" ? "accessory" : "book";
  const authorId = itemKind === "accessory" ? "" : $("prod-author").value;
  const author = authorId ? state.authors.find((a) => a.id === authorId) : null;

  const btn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(btn, true, "جاري الحفظ والمزامنة...");

  try {
    const id = $("prod-id").value;
    const rawSlug = $("prod-slug").value.trim();
    const tags = $("prod-tags").value.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
    const accColors = $("prod-acc-colors").value.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
    const accSizes = $("prod-acc-sizes").value.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
    const epubKey = itemKind === "accessory" ? "" : $("prod-epub-key").value.trim();
    const epubUrl = itemKind === "accessory" ? "" : (epubKey ? "" : $("prod-epub-url").value.trim());

    const payload = {
      title,
      itemKind,
      slug: rawSlug || slugify(title, itemKind === "accessory" ? "item" : "book"),
      sectionId,
      sectionName: sec?.name || "",
      subsection: $("prod-subsection").value || "",
      authorId: author?.id || "",
      authorName: author?.name || "",
      authorEmail: normalizeEmail(author?.email || ""),
      coverUrl: $("prod-cover-url").value.trim(),
      coverKey: $("prod-cover-key").value.trim(),
      backCoverUrl: itemKind === "accessory" ? "" : $("prod-back-cover-url").value.trim(),
      backCoverKey: itemKind === "accessory" ? "" : $("prod-back-cover-key").value.trim(),
      accessoryMeta: itemKind === "accessory"
        ? {
            colors: accColors,
            sizes: accSizes,
            material: $("prod-acc-material").value.trim(),
            dimensions: $("prod-acc-dimensions").value.trim(),
            contents: $("prod-acc-contents").value.trim()
          }
        : null,
      published: $("prod-published").checked,
      featured: $("prod-featured").checked,
      paperAvailable: itemKind === "accessory" ? true : $("prod-paper-available").checked,
      digitalAvailable: itemKind === "accessory" ? false : $("prod-digital-available").checked,
      price: $("prod-price").value !== "" ? Number($("prod-price").value) : 0,
      salePrice: $("prod-sale-price").value !== "" ? Number($("prod-sale-price").value) : null,
      stock: $("prod-stock").value !== "" ? Number($("prod-stock").value) : null,
      sortOrder: $("prod-sort-order").value !== "" ? Number($("prod-sort-order").value) : null,
      freeRead: itemKind === "accessory" ? false : $("prod-free-read").checked,
      authorFree: itemKind === "accessory" ? false : $("prod-author-free").checked,
      epubKey,
      epubUrl,
      previewUrl: itemKind === "accessory" ? "" : $("prod-preview-url").value.trim(),
      previewKey: itemKind === "accessory" ? "" : $("prod-preview-key").value.trim(),
      summary: $("prod-summary").value.trim(),
      pages: itemKind === "accessory" ? null : ($("prod-pages").value !== "" ? Number($("prod-pages").value) : null),
      year: itemKind === "accessory" ? null : ($("prod-year").value !== "" ? Number($("prod-year").value) : null),
      isbn: itemKind === "accessory" ? "" : $("prod-isbn").value.trim(),
      details: $("prod-details").value.trim(),
      tags,
      seoTitle: $("prod-seo-title").value.trim(),
      seoDesc: $("prod-seo-desc").value.trim(),
      trashed: false,
      updatedAt: serverTimestamp()
    };

    let savedId = id;
    if (id) {
      await updateDoc(doc(db, "products", id), payload);
    } else {
      const ref = await addDoc(collection(db, "products"), {
        ...payload, ratingAvg: 0, ratingCount: 0, createdAt: serverTimestamp()
      });
      savedId = ref.id;
    }

    // مزامنة لحظية مع تطبيق «ص» إذا كان الربط مفعلاً
    let saadMsg = "";
    let toastType = "success";
    if (isSaadSyncActive("books") && itemKind === "book") {
      try {
        const res = await syncBookToSaad(savedId, payload);
        if (res.synced) {
          saadMsg = res.hasFile
            ? " وتمت مزامنته فوراً مع تطبيق «ص» ✓"
            : " (تنبيه: زُومن مع ص لكن بدون ملف PDF/EPUB مرفوع!)";
          if (!res.hasFile) toastType = "warning";
        }
      } catch (syncErr) {
        saadMsg = ` (تنبيه مزامنة ص: ${syncErr.message})`;
        toastType = "warning";
      }
    }

    closeAllModals();
    showToast("تم الحفظ بنجاح", `«${title}» جاهز الآن${saadMsg}`, toastType, 4500);
    await loadAllAdminData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(btn, false);
  }
}

/* ==========================================================================
   12. محرك البحث الذكي لاختيار الكتب في الكوبونات والباقات
   ========================================================================== */

function renderSmartProductSearch(inputId, resultsId, selectedIds, pickAttr) {
  const q = String($(inputId)?.value || "").trim().toLowerCase();
  const box = $(resultsId);
  if (!box) return;
  if (!q) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }

  const matches = state.products
    .filter((p) => {
      if (p.trashed === true) return false;
      if (selectedIds.includes(p.id)) return false;
      const hay = `${p.title || ""} ${p.authorName || ""} ${p.sectionName || ""}`.toLowerCase();
      return hay.includes(q);
    })
    .slice(0, 8);

  box.classList.remove("hidden");
  box.innerHTML = matches.length
    ? matches.map((p) => `
        <button type="button" class="smart-picker-item" ${pickAttr}="${escapeHtml(p.id)}">
          <div class="smart-picker-item-left">
            ${p.coverUrl ? `<img src="${escapeHtml(p.coverUrl)}" class="smart-picker-thumb" alt="">` : `<span class="smart-picker-thumb" style="display:inline-flex;align-items:center;justify-content:center;font-weight:800;color:var(--brand);">${escapeHtml((p.title || "ص").slice(0, 1))}</span>`}
            <div style="min-width:0;">
              <strong>${escapeHtml(p.title)}</strong>
              <span>${escapeHtml(p.authorName || p.sectionName || "")} · ${escapeHtml(formatPrice(getProductEffectivePrice(p)))}</span>
            </div>
          </div>
          <span class="pill-tag pill-ok">+ إضافة</span>
        </button>`).join("")
    : `<div class="field-hint" style="padding:8px;text-align:center;">لا توجد نتائج مطابقة لهذا الاسم.</div>`;
}

function renderCouponSelectedChips() {
  const box = $("coup-selected-products");
  if (!box) return;
  if (!state.couponSelectedIds.length) {
    box.innerHTML = `<span class="field-hint">لم تختر أي كتاب أو منتج بعد — ابحث بالاسم أعلاه للإضافة.</span>`;
    return;
  }
  box.innerHTML = state.couponSelectedIds.map((id) => {
    const p = state.products.find((x) => x.id === id);
    if (!p) return "";
    return `
      <span class="smart-chip">
        <span>${escapeHtml(p.title)}</span>
        <button type="button" data-rm-coup-prod="${escapeHtml(id)}" aria-label="إزالة">✕</button>
      </span>`;
  }).join("");
}

function updateBundlePricingPreview() {
  const items = state.bundleSelectedIds.map((id) => state.products.find((p) => p.id === id)).filter(Boolean);
  const orig = items.reduce((sum, p) => sum + getProductEffectivePrice(p), 0);
  const price = Number($("bun-price")?.value) || 0;
  const savings = Math.max(0, orig - price);
  const pct = orig > 0 && savings > 0 ? Math.round((savings / orig) * 100) : 0;

  if ($("bun-orig-price-display")) $("bun-orig-price-display").textContent = formatPrice(orig);
  if ($("bun-savings-display")) {
    $("bun-savings-display").textContent = savings > 0 ? `${formatPrice(savings)} (${pct}%)` : "—";
  }
}

function renderBundleSelectedChips() {
  const box = $("bun-selected-list");
  if (!box) return;
  if (!state.bundleSelectedIds.length) {
    box.innerHTML = `<span class="field-hint">ابحث وأضف كتابين أو أكثر لتكوين عرض الباقة.</span>`;
  } else {
    box.innerHTML = state.bundleSelectedIds.map((id) => {
      const p = state.products.find((x) => x.id === id);
      if (!p) return "";
      return `
        <span class="smart-chip">
          <span>${escapeHtml(p.title)} (${escapeHtml(formatPrice(getProductEffectivePrice(p)))})</span>
          <button type="button" data-rm-bun-prod="${escapeHtml(id)}" aria-label="إزالة">✕</button>
        </span>`;
    }).join("");
  }
  updateBundlePricingPreview();
}

/* ==========================================================================
   13. النوافذ الفرعية (الكوبون الذكي، الباقة، المخطوطة، الاشتراك، الطلب...)
   ========================================================================== */

function syncCouponModalUI() {
  const type = $("coup-type").value;
  const scope = $("coup-scope").value;
  const isGift = type === "free_sub";

  $("coup-value-wrap").classList.toggle("hidden", isGift);
  $("coup-max-disc-wrap").classList.toggle("hidden", type !== "percent");
  $("coup-days-wrap").classList.toggle("hidden", !isGift);
  $("coup-scope-row").classList.toggle("hidden", isGift);
  $("coup-section-wrap").classList.toggle("hidden", isGift || scope !== "specific_section");
  $("coup-products-wrap").classList.toggle("hidden", isGift || scope !== "specific_products");
}

function openCouponModal(id = null) {
  const c = id ? state.coupons.find((x) => x.id === id) : null;
  $("form-coupon").reset();
  $("modal-coupon-title").textContent = c ? `تعديل كوبون: ${c.code || c.id}` : "إنشاء كوبون خصم ذكي";
  $("coup-editing").value = c?.id || "";
  $("coup-code").value = c?.code || c?.id || "";
  $("coup-code").readOnly = Boolean(c);
  $("coup-type").value = c?.type || "percent";
  $("coup-value").value = c?.value ?? 15;
  $("coup-max-discount").value = c?.maxDiscount ?? 0;
  $("coup-sub-days").value = c?.subDays ?? 30;
  $("coup-min-cart").value = c?.minCart ?? 0;
  $("coup-scope").value = c?.scope === "products" ? "all_products" : (c?.scope || "all_products");
  $("coup-target-section").value = c?.targetSectionId || (state.sections[0]?.id || "");
  $("coup-max-uses").value = c?.maxUses ?? 100;
  $("coup-expires").value = c?.expiresAt ? formatDateInput(c.expiresAt) : "";
  $("coup-note").value = c?.note || "";
  $("coup-active").checked = c ? c.active !== false : true;
  $("coup-one-per-user").checked = c ? c.onePerUser !== false : true;

  state.couponSelectedIds = Array.isArray(c?.targetProductIds) ? [...c.targetProductIds] : [];
  $("coup-prod-search").value = "";
  $("coup-prod-results").classList.add("hidden");
  renderCouponSelectedChips();
  syncCouponModalUI();
  openModal("modal-coupon");
}

function openBundleModal(id = null) {
  const b = id ? state.bundles.find((x) => x.id === id) : null;
  $("form-bundle").reset();
  $("modal-bundle-title").textContent = b ? `تعديل باقة: ${b.title}` : "إنشاء باقة عرض مجمّعة";
  $("bun-id").value = b?.id || "";
  $("bun-title").value = b?.title || "";
  $("bun-badge").value = b?.badge || "";
  $("bun-price").value = b?.price ?? "";
  $("bun-cover-url").value = b?.coverUrl || "";
  $("bun-cover-key").value = b?.coverKey || "";
  setPreviewImage("preview-bun-cover", "preview-bun-cover-empty", b?.coverUrl || "");
  $("bun-desc").value = b?.desc || "";
  $("bun-order").value = b?.order ?? (state.bundles.length + 1);
  $("bun-active").checked = b ? b.active !== false : true;

  state.bundleSelectedIds = Array.isArray(b?.itemIds) ? [...b.itemIds] : [];
  $("bun-prod-search").value = "";
  $("bun-prod-results").classList.add("hidden");
  renderBundleSelectedChips();
  openModal("modal-bundle");
}

function openManuscriptModal(id) {
  const m = state.manuscripts.find((x) => x.id === id);
  if (!m) return;

  $("ms-id").value = m.id;
  $("ms-status").value = m.status || "new";
  $("ms-admin-note").value = m.adminNote || "";

  $("ms-detail-content").innerHTML = `
    <div class="detail-block">
      <strong>${escapeHtml(m.title || "مخطوطة")}</strong> (${escapeHtml(formatDateAr(m.createdAt, true))})<br>
      الكاتب: <strong>${escapeHtml(m.authorName || "—")}</strong> ${m.country ? `· ${escapeHtml(m.country)}` : ""}<br>
      الجوال: <strong dir="ltr">${escapeHtml(m.phone || "—")}</strong> · البريد: <span dir="ltr">${escapeHtml(m.email || "—")}</span><br>
      التصنيف: <strong>${escapeHtml(m.genre || "—")}</strong> · عدد الكلمات/الصفحات: <strong>${escapeHtml(m.wordCount || "—")}</strong><br>
      حالة العمل: <strong>${escapeHtml(m.completionStatus || "مكتمل")}</strong> · نشر سابقاً: <strong>${m.previouslyPublished ? "نعم" : "لا"}</strong>
    </div>
    <div class="detail-block"><strong>ملخص العمل:</strong>\n${escapeHtml(m.synopsis || "—")}</div>
    ${m.authorBio ? `<div class="detail-block"><strong>نبذة عن الكاتب:</strong>\n${escapeHtml(m.authorBio)}</div>` : ""}
    ${m.sampleLink ? `<div class="detail-block"><strong>رابط خارجي للمخطوطة:</strong> <a href="${escapeHtml(m.sampleLink)}" target="_blank" rel="noopener noreferrer" class="text-link" dir="ltr">${escapeHtml(m.sampleLink)}</a></div>` : ""}
  `;

  const fileBtn = $("btn-ms-file");
  const fileHref = m.fileUrl || m.sampleLink || "";
  if (fileHref) {
    fileBtn.href = fileHref;
    fileBtn.classList.remove("hidden");
  } else {
    fileBtn.classList.add("hidden");
  }

  const phone = cleanPhone(m.phone);
  const waBtn = $("btn-ms-whatsapp");
  if (phone) {
    waBtn.href = `https://wa.me/${phone}?text=${encodeURIComponent(`مرحباً أستاذ ${m.authorName || ""}، نتواصل معك من لجنة النشر في دار صفقات كتابية بخصوص عملك «${m.title || ""}».`)}`;
    waBtn.classList.remove("hidden");
  } else {
    waBtn.classList.add("hidden");
  }

  const mailBtn = $("btn-ms-mailto");
  if (m.email) {
    mailBtn.href = `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`بخصوص طلب نشر: ${m.title || ""}`)}`;
    mailBtn.classList.remove("hidden");
  } else {
    mailBtn.classList.add("hidden");
  }

  openModal("modal-manuscript");
}

function openBookstoreModal(id = null) {
  const b = id ? state.bookstores.find((x) => x.id === id) : null;
  $("form-bookstore").reset();
  $("modal-bookstore-title").textContent = b ? `تعديل مكتبة: ${b.name}` : "إضافة مكتبة / نقطة توزيع";
  $("bs-id").value = b?.id || "";
  $("bs-name").value = b?.name || "";
  $("bs-order").value = b?.order ?? (state.bookstores.length + 1);
  $("bs-logo-url").value = b?.logoUrl || "";
  $("bs-logo-key").value = b?.logoKey || "";
  setPreviewImage("preview-bs-logo", "preview-bs-logo-empty", b?.logoUrl || "");
  $("bs-country").value = b?.country || "";
  $("bs-region").value = b?.region || "";
  $("bs-city").value = b?.city || "";
  $("bs-address").value = b?.address || "";
  $("bs-maps-url").value = b?.mapsUrl || "";
  $("bs-whatsapp").value = b?.whatsapp || "";
  $("bs-phone").value = b?.phone || "";
  $("bs-website").value = b?.website || "";
  $("bs-email").value = b?.email || "";
  $("bs-hours").value = b?.hours || "";
  $("bs-notes").value = b?.notes || "";
  $("bs-visible").checked = b ? b.visible !== false : true;
  openModal("modal-bookstore");
}

function openSectionModal(id = null) {
  const s = id ? state.sections.find((x) => x.id === id) : null;
  $("form-section").reset();
  $("modal-section-title").textContent = s ? `تعديل قسم: ${s.name}` : "إضافة قسم جديد";
  $("sec-id").value = s?.id || "";
  $("sec-name").value = s?.name || "";
  $("sec-slug").value = s?.slug || "";
  $("sec-type").value = s?.type || "book";
  $("sec-order").value = s?.order || (state.sections.length + 1);
  $("sec-subs").value = Array.isArray(s?.subsections) ? s.subsections.join("، ") : "";
  $("sec-visible").checked = s ? s.visible !== false : true;
  openModal("modal-section");
}

function openAuthorModal(id = null) {
  const a = id ? state.authors.find((x) => x.id === id) : null;
  $("form-author").reset();
  $("modal-author-title").textContent = a ? `تعديل مؤلف: ${a.name}` : "إضافة مؤلف جديد";
  $("auth-id").value = a?.id || "";
  $("auth-name").value = a?.name || "";
  $("auth-slug").value = a?.slug || "";
  $("auth-photo-url").value = a?.photoUrl || "";
  $("auth-photo-key").value = a?.photoKey || "";
  setPreviewImage("preview-auth-photo", "preview-auth-photo-empty", a?.photoUrl || "");
  $("auth-email").value = a?.email || "";
  $("auth-bio").value = a?.bio || "";
  $("auth-visible").checked = a ? a.visible !== false : true;
  $("auth-free-own-books").checked = a ? a.freeOwnBooks !== false : true;
  $("auth-reward-days").value = "none";

  const sub = a?.email ? state.subscriptions.find((s) => normalizeEmail(s.email || s.id) === normalizeEmail(a.email)) : null;
  $("auth-sub-status-text").textContent = sub && isSubActive(sub)
    ? (sub.lifetime ? "نشط مدى الحياة" : `نشط حتى ${formatDateAr(sub.expiresAt)}`)
    : "لا يوجد اشتراك نشط";

  openModal("modal-author");
}

function openSubManualModal(emailId = null) {
  const sub = emailId ? state.subscriptions.find((s) => s.id === emailId) : null;
  $("form-sub-manual").reset();
  $("modal-sub-title").textContent = sub ? "تعديل اشتراك قارئ" : "تفعيل اشتراك فوري بالبريد";
  $("sub-email").value = sub?.email || sub?.id || "";
  $("sub-email").readOnly = Boolean(sub);
  $("sub-note").value = sub?.note || "";
  $("sub-active").checked = sub ? sub.active !== false : true;

  if (sub?.lifetime) {
    $("sub-preset").value = "lifetime";
    $("sub-custom-date-wrap").classList.add("hidden");
  } else if (sub?.expiresAt) {
    $("sub-preset").value = "custom";
    $("sub-expires-at").value = formatDateInput(sub.expiresAt);
    $("sub-custom-date-wrap").classList.remove("hidden");
  } else {
    $("sub-preset").value = "30";
    $("sub-custom-date-wrap").classList.add("hidden");
  }
  openModal("modal-sub-manual");
}

function openPlanModal(id = null) {
  const p = id ? state.plans.find((x) => x.id === id) : null;
  $("form-plan").reset();
  $("modal-plan-title").textContent = p ? `تعديل باقة: ${p.title}` : "باقة اشتراك رقمي جديدة";
  $("plan-id").value = p?.id || "";
  $("plan-title").value = p?.title || "";
  $("plan-badge").value = p?.badge || "";
  $("plan-price").value = p?.price ?? "";
  $("plan-days").value = p?.days ?? 30;
  $("plan-order").value = p?.order ?? (state.plans.length + 1);
  $("plan-features").value = Array.isArray(p?.features) ? p.features.join("\n") : "";
  $("plan-active").checked = p ? p.active !== false : true;
  openModal("modal-plan");
}

function openOrderModal(orderId) {
  const o = state.orders.find((x) => x.id === orderId);
  if (!o) return;

  $("ord-id").value = o.id;
  $("ord-status").value = o.status || "pending";
  $("ord-admin-note").value = o.adminNote || "";

  const curSym = o.currencySymbol || CURRENCY_CATALOG[o.currencyCode]?.symbol || getCurrency();
  const itemsHtml = Array.isArray(o.items) && o.items.length
    ? o.items.map((it) => `• ${escapeHtml(it.title)}${it.variant ? ` (${escapeHtml(it.variant)})` : ""} × ${it.qty || 1} — ${escapeHtml(formatPrice((it.price || 0) * (it.qty || 1), curSym))}`).join("\n")
    : (o.planTitle ? `اشتراك باقة: ${escapeHtml(o.planTitle)} (${o.planDays || 30} يوماً)` : "—");

  const methodNames = { whatsapp: "واتساب الدار", direct: "دفع مباشر / تحويل", cod: "الدفع عند الاستلام" };
  $("order-detail-content").innerHTML = `
    <div class="detail-block">
      <strong>فاتورة #${escapeHtml(o.invoiceNo || o.id.slice(0, 8))}</strong> (${escapeHtml(formatDateAr(o.createdAt, true))})<br>
      العميل: <strong>${escapeHtml(o.userName || "—")}</strong> · الجوال: <strong dir="ltr">${escapeHtml(o.phone || "—")}</strong><br>
      البريد: <span dir="ltr">${escapeHtml(o.userEmail || "—")}</span><br>
      طريقة الدفع: <strong>${escapeHtml(methodNames[o.paymentMethod] || o.paymentMethod || "—")}</strong> · العملة: <strong>${escapeHtml(o.currencyCode || getCurrencyCode())}</strong><br>
      ${o.address ? `العنوان: ${escapeHtml(o.address)}<br>` : ""}
      ${o.couponCode ? `الكوبون: <strong>${escapeHtml(o.couponCode)}</strong> (خصم ${escapeHtml(formatPrice(o.discount, curSym))})<br>` : ""}
      ${o.autoGiftTitle ? `🎁 هدية تلقائية مرفقة: <strong>${escapeHtml(o.autoGiftTitle)}</strong><br>` : ""}
      صافي الفاتورة النهائي: <strong style="color:var(--brand);">${escapeHtml(formatPrice(o.total, curSym))}</strong>
    </div>
    <div class="detail-block"><strong>المحتويات:</strong>\n${itemsHtml}</div>
  `;

  const mapUrl = o.locationUrl || o.mapsUrl || o.location?.mapsUrl || "";
  const mapBtn = $("btn-order-map");
  if (mapUrl) { mapBtn.href = mapUrl; mapBtn.classList.remove("hidden"); }
  else mapBtn.classList.add("hidden");

  const custPhone = cleanPhone(o.phone);
  const waBtn = $("btn-order-whatsapp");
  if (custPhone) {
    waBtn.href = `https://wa.me/${custPhone}?text=${encodeURIComponent(`مرحباً ${o.userName || ""}، نتواصل معك من ${state.store?.storeName || "دار صفقات كتابية"} بخصوص طلبك رقم #${o.invoiceNo || ""}`)}`;
    waBtn.classList.remove("hidden");
  } else waBtn.classList.add("hidden");

  const mailBtn = $("btn-order-mailto");
  if (o.userEmail) {
    mailBtn.href = `mailto:${encodeURIComponent(o.userEmail)}?subject=${encodeURIComponent(`تحديث فاتورة #${o.invoiceNo || ""}`)}`;
    mailBtn.classList.remove("hidden");
  } else mailBtn.classList.add("hidden");

  const recWrap = $("order-receipt-wrap");
  if (o.receiptUrl) {
    $("order-receipt-img").src = o.receiptUrl;
    $("order-receipt-link").href = o.receiptUrl;
    recWrap.classList.remove("hidden");
  } else recWrap.classList.add("hidden");

  $("btn-approve-sub-order").classList.toggle("hidden", !(o.type === "subscription" && o.status !== "completed"));
  openModal("modal-order");
}

function openTicketModal(id) {
  const t = state.tickets.find((x) => x.id === id);
  if (!t) return;
  $("tkt-id").value = t.id;
  $("tkt-reply").value = t.reply || "";
  $("tkt-status").value = t.status === "open" ? "replied" : (t.status || "replied");
  $("ticket-detail-content").innerHTML = `
    <div class="detail-block">
      <strong>${escapeHtml(t.subject)}</strong><br>
      من: ${escapeHtml(t.userName || "قارئ")} (<span dir="ltr">${escapeHtml(t.userEmail || "")}</span>)<br>
      <div style="margin-top:8px;">${escapeHtml(t.message || "")}</div>
    </div>`;
  openModal("modal-ticket");
}

function openEventModal(id = null) {
  const ev = id ? state.events.find((x) => x.id === id) : null;
  $("form-event").reset();
  $("modal-event-title").textContent = ev ? `تعديل فعالية: ${ev.title}` : "إضافة فعالية / خبر";
  $("ev-id").value = ev?.id || "";
  $("ev-title").value = ev?.title || "";
  $("ev-date").value = ev?.date || "";
  $("ev-location").value = ev?.location || "";
  $("ev-image-url").value = ev?.imageUrl || "";
  $("ev-image-key").value = ev?.imageKey || "";
  setPreviewImage("preview-ev-img", "preview-ev-empty", ev?.imageUrl || "");
  $("ev-content").value = ev?.content || "";
  $("ev-link").value = ev?.link || "";
  $("ev-published").checked = ev ? ev.published !== false : true;
  openModal("modal-event");
}

function openPageModal(id = null) {
  const pg = id ? state.pages.find((x) => x.id === id) : null;
  $("form-page").reset();
  $("modal-page-title").textContent = pg ? `تعديل: ${pg.title}` : "إضافة صفحة تعريفية";
  $("page-editing").value = pg?.id || "";
  $("page-title").value = pg?.title || "";
  $("page-slug").value = pg?.id || "";
  $("page-slug").readOnly = Boolean(pg);
  $("page-content").value = pg?.content || "";
  $("page-published").checked = pg ? pg.published !== false : true;
  $("page-footer").checked = pg ? pg.showInFooter !== false : true;
  openModal("modal-page");
}

function openStaffModal(id = null) {
  const st = id ? state.staff.find((x) => x.id === id) : null;
  $("form-staff").reset();
  $("modal-staff-title").textContent = st ? `تعديل موظف: ${st.name || st.id}` : "إضافة موظف جديد";
  $("stf-editing").value = st?.id || "";
  $("stf-name").value = st?.name || "";
  $("stf-email").value = st?.email || st?.id || "";
  $("stf-email").readOnly = Boolean(st);
  $("stf-title").value = st?.title || "";
  $("stf-role-preset").value = "custom";
  $("stf-recommendation-box").classList.add("hidden");
  $("stf-active").checked = st ? st.active !== false : true;

  const perms = new Set(Array.isArray(st?.perms) ? st.perms : []);
  $$('input[name="stf-perm"]').forEach((cb) => { cb.checked = perms.has(cb.value); });
  openModal("modal-staff");
}

/* ==========================================================================
   14. التنقل وربط جميع الأحداث والحفظ
   ========================================================================== */

function switchView(viewName) {
  if (viewName === "developer" && !hasPerm("sysadmin_only")) return;
  state.activeView = viewName;
  $$(".nav-pill").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  $$(".view-section").forEach((s) => s.classList.toggle("active", s.id === `view-${viewName}`));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function activateSubtab(viewId, subtabName) {
  const root = $(viewId);
  if (!root) return;
  $$(".subtab", root).forEach((b) => b.classList.toggle("active", b.dataset.subtab === subtabName));
  $$(".subview", root).forEach((v) => v.classList.toggle("active", v.id === `subview-${subtabName}`));
}

function bindEvents() {
  const triggerLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      if (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(auth, googleProvider);
      } else if (err.code !== "auth/popup-closed-by-user") {
        showToast("تعذّر الدخول", err.message, "error");
      }
    }
  };

  $("btn-google-login")?.addEventListener("click", triggerLogin);
  $("btn-auth-switch")?.addEventListener("click", async () => { await signOut(auth); triggerLogin(); });
  $("btn-logout")?.addEventListener("click", async () => { await signOut(auth); showToast("تم تسجيل الخروج", "", "info"); });

  $("btn-saad-status-chip")?.addEventListener("click", () => {
    if (hasPerm("sysadmin_only")) {
      switchView("developer");
      activateSubtab("view-developer", "dev-saad");
    } else {
      showToast(
        isSaadSyncActive("any") ? "الربط مع تطبيق ص نشط ✓" : "الربط مع تطبيق ص غير مفعّل",
        "تُدار مفاتيح الربط من استوديو المطور.",
        isSaadSyncActive("any") ? "success" : "info"
      );
    }
  });

  $("btn-bridge-health")?.addEventListener("click", () => checkBridgeHealth(true));
  $("btn-test-bridge-diag")?.addEventListener("click", () => checkBridgeHealth(true));
  $("btn-test-bridge-settings")?.addEventListener("click", () => {
    const url = $("int-bridge-url").value.trim().replace(/\/+$/, "");
    if (url) state.bridgeUrl = url;
    checkBridgeHealth(true);
  });

  const refreshAll = async () => {
    await loadAllAdminData();
    showToast("تم التحديث", "تمت مزامنة كافة البيانات بنجاح.", "success", 2200);
  };
  $("btn-refresh-all")?.addEventListener("click", refreshAll);
  $("btn-refresh-overview")?.addEventListener("click", refreshAll);

  $$(".nav-pill").forEach((btn) => btn.addEventListener("click", () => switchView(btn.dataset.view)));
  $$(".subtab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const parentSec = btn.closest(".view-section");
      if (parentSec) activateSubtab(parentSec.id, btn.dataset.subtab);
    });
  });

  $$("[data-quick-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const act = btn.dataset.quickAction;
      if (act === "new-product") openProductModal();
      else if (act === "new-bundle") openBundleModal();
      else if (act === "new-coupon") openCouponModal();
      else if (act === "manual-sub") openSubManualModal();
    });
  });

  $("btn-add-product")?.addEventListener("click", () => openProductModal());
  $("btn-add-author")?.addEventListener("click", () => openAuthorModal());
  $("btn-add-section")?.addEventListener("click", () => openSectionModal());
  $("btn-add-coupon")?.addEventListener("click", () => openCouponModal());
  $("btn-add-bundle")?.addEventListener("click", () => openBundleModal());
  $("btn-add-manual-sub")?.addEventListener("click", () => openSubManualModal());
  $("btn-add-plan")?.addEventListener("click", () => openPlanModal());
  $("btn-add-event")?.addEventListener("click", () => openEventModal());
  $("btn-add-bookstore")?.addEventListener("click", () => openBookstoreModal());
  $("btn-add-page")?.addEventListener("click", () => openPageModal());
  $("btn-add-staff")?.addEventListener("click", () => openStaffModal());

  // فلاتر البحث
  $("search-products")?.addEventListener("input", renderProducts);
  $("filter-product-section")?.addEventListener("change", renderProducts);
  $("filter-product-status")?.addEventListener("change", renderProducts);
  $("search-authors")?.addEventListener("input", renderAuthors);
  $("search-subs")?.addEventListener("input", renderSubscriptions);
  $("filter-subs-status")?.addEventListener("change", renderSubscriptions);
  $("search-orders")?.addEventListener("input", renderOrders);
  $("filter-orders-status")?.addEventListener("change", renderOrders);
  $("search-manuscripts")?.addEventListener("input", renderManuscripts);
  $("filter-manuscripts-status")?.addEventListener("change", renderManuscripts);
  $("search-tickets")?.addEventListener("input", renderTickets);
  $("filter-tickets-status")?.addEventListener("change", renderTickets);
  $("filter-reviews-status")?.addEventListener("change", renderReviews);
  $("search-bookstores")?.addEventListener("input", renderBookstores);
  $("search-users")?.addEventListener("input", renderUsers);

  $("btn-purge-expired-trash")?.addEventListener("click", async () => {
    const expired = state.products.filter((p) => {
      if (p.trashed !== true) return false;
      const d = toDateObj(p.trashedAt);
      return d && (Date.now() - d.getTime()) >= TRASH_RETENTION_DAYS * 86400000;
    });
    if (!expired.length) return showToast("لا توجد عناصر منتهية", "جميع العناصر ضمن مهلة 30 يوماً.", "info");
    for (const p of expired) {
      await Promise.all([
        deleteFileFromBridge(p.coverKey),
        deleteFileFromBridge(p.backCoverKey),
        deleteFileFromBridge(p.epubKey),
        deleteFileFromBridge(p.previewKey),
        deleteBookFromSaad(p.id),
        deleteDoc(doc(db, "products", p.id))
      ]);
    }
    showToast("تم التنظيف", `تم مسح ${expired.length} عنصر منتهٍ نهائياً.`, "success");
    await loadAllAdminData();
  });

  // تحديث رمز العملة تلقائياً عند تغيير العملة الرسمية
  $("set-currency-code")?.addEventListener("change", (e) => {
    const entry = CURRENCY_CATALOG[e.target.value];
    if (entry && $("set-currency")) $("set-currency").value = entry.symbol;
  });

  /* === أحداث نافذة الكتاب / الإكسسوار === */
  $("prod-item-kind")?.addEventListener("change", syncProductKindUI);
  $("prod-section")?.addEventListener("change", (e) => {
    populateProductSubsections(e.target.value);
    const sec = state.sections.find((s) => s.id === e.target.value);
    if (sec?.type === "accessory" && $("prod-item-kind").value !== "accessory") {
      $("prod-item-kind").value = "accessory";
      syncProductKindUI();
    } else if (sec?.type === "book" && $("prod-item-kind").value !== "book") {
      $("prod-item-kind").value = "book";
      syncProductKindUI();
    }
  });
  $("prod-paper-available")?.addEventListener("change", syncProductAvailabilityUI);
  $("prod-digital-available")?.addEventListener("change", syncProductAvailabilityUI);
  $("prod-cover-url")?.addEventListener("input", (e) => setPreviewImage("preview-prod-cover", "preview-prod-cover-empty", e.target.value));
  $("prod-back-cover-url")?.addEventListener("input", (e) => setPreviewImage("preview-prod-back-cover", "preview-prod-back-cover-empty", e.target.value));
  $("btn-clear-back-cover")?.addEventListener("click", () => {
    $("prod-back-cover-url").value = "";
    $("prod-back-cover-key").value = "";
    setPreviewImage("preview-prod-back-cover", "preview-prod-back-cover-empty", "");
  });

  $("prod-author-search")?.addEventListener("input", (e) => populateProductAuthorSelect($("prod-author").value, e.target.value));
  $("btn-toggle-inline-author")?.addEventListener("click", () => {
    const box = $("inline-author-box");
    const opening = box.classList.contains("hidden");
    box.classList.toggle("hidden", !opening);
    if (opening) {
      const q = $("prod-author-search").value.trim();
      if (q && !$("ia-name").value) $("ia-name").value = q;
      $("ia-name").focus();
    }
  });
  $("btn-quick-create-named-author")?.addEventListener("click", () => {
    $("inline-author-box").classList.remove("hidden");
    $("ia-name").value = $("prod-author-search").value.trim();
    $("ia-name").focus();
  });
  $("btn-cancel-inline-author")?.addEventListener("click", resetInlineAuthorBox);
  $("btn-save-inline-author")?.addEventListener("click", handleSaveInlineAuthor);

  $("ia-file-photo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("ia-photo-status").textContent = "جاري الرفع...";
    try {
      const res = await uploadFileToBridge(file, "authors");
      $("ia-photo-url").value = res.url;
      $("ia-photo-key").value = res.key;
      setPreviewImage("preview-ia-photo", "preview-ia-photo-empty", res.url);
      $("ia-photo-status").textContent = "تم الرفع ✓";
    } catch (err) {
      $("ia-photo-status").textContent = "فشل الرفع";
      showToast("فشل الرفع", err.message, "error");
    } finally { e.target.value = ""; }
  });

  $("file-prod-cover")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "covers");
      $("prod-cover-url").value = res.url;
      $("prod-cover-key").value = res.key;
      setPreviewImage("preview-prod-cover", "preview-prod-cover-empty", res.url);
      showToast("تم رفع الغلاف الأمامي", "", "success", 2200);
    } catch (err) { showToast("فشل الرفع", err.message, "error"); }
    finally { e.target.value = ""; }
  });

  $("file-prod-back-cover")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "covers");
      $("prod-back-cover-url").value = res.url;
      $("prod-back-cover-key").value = res.key;
      setPreviewImage("preview-prod-back-cover", "preview-prod-back-cover-empty", res.url);
      showToast("تم رفع الغلاف الخلفي", "سيظهر عند تدوير الكتاب 360° في المتجر.", "success", 2600);
    } catch (err) { showToast("فشل الرفع", err.message, "error"); }
    finally { e.target.value = ""; }
  });

  $("file-prod-epub")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("label-prod-epub").textContent = "جاري رفع ملف الكتاب...";
    try {
      const res = await uploadFileToBridge(file, "books");
      $("prod-epub-key").value = res.key || "";
      $("prod-epub-url").value = "";
      $("label-prod-epub").textContent = `تم الرفع ✓ (${file.name})`;
      showToast("تم رفع الكتاب الرقمي", file.name, "success");
    } catch (err) {
      $("label-prod-epub").textContent = "فشل الرفع";
      showToast("فشل الرفع", err.message, "error");
    } finally { e.target.value = ""; }
  });

  $("file-prod-preview")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("label-prod-preview").textContent = "جاري رفع العينة...";
    try {
      const res = await uploadFileToBridge(file, "previews");
      $("prod-preview-url").value = res.url;
      $("prod-preview-key").value = res.key;
      $("label-prod-preview").textContent = `تم الرفع ✓ (${file.name})`;
      showToast("تم رفع العينة المجانية", file.name, "success");
    } catch (err) {
      $("label-prod-preview").textContent = "فشل الرفع";
      showToast("فشل الرفع", err.message, "error");
    } finally { e.target.value = ""; }
  });

  $("form-product")?.addEventListener("submit", handleSaveProduct);

  /* === أحداث الكوبون الذكي === */
  $("coup-type")?.addEventListener("change", syncCouponModalUI);
  $("coup-scope")?.addEventListener("change", syncCouponModalUI);
  $("btn-gen-coupon-code")?.addEventListener("click", () => {
    const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
    $("coup-code").value = `SQ-${rand}`;
  });
  $("coup-prod-search")?.addEventListener("input", () => {
    renderSmartProductSearch("coup-prod-search", "coup-prod-results", state.couponSelectedIds, "data-pick-coup-prod");
  });

  $("form-coupon")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("coup-code").value.trim().toUpperCase();
    if (!code) return;
    const type = $("coup-type").value;
    const scope = type === "free_sub" ? "subscriptions" : $("coup-scope").value;

    if (scope === "specific_products" && !state.couponSelectedIds.length) {
      return showToast("اختر كتاباً واحداً على الأقل", "استخدم مربع البحث الذكي لاختيار الكتب المستهدفة بالخصم.", "warning");
    }

    const expStr = $("coup-expires").value;
    const payload = {
      code,
      type,
      value: Number($("coup-value").value) || 0,
      maxDiscount: type === "percent" ? (Number($("coup-max-discount").value) || 0) : 0,
      subDays: Number($("coup-sub-days").value) || 30,
      minCart: Number($("coup-min-cart").value) || 0,
      maxUses: Math.max(1, Number($("coup-max-uses").value) || 1),
      scope,
      targetSectionId: scope === "specific_section" ? $("coup-target-section").value : "",
      targetProductIds: scope === "specific_products" ? [...state.couponSelectedIds] : [],
      onePerUser: $("coup-one-per-user").checked,
      note: $("coup-note").value.trim(),
      active: $("coup-active").checked,
      expiresAt: expStr ? Timestamp.fromDate(new Date(`${expStr}T23:59:59`)) : null,
      updatedAt: serverTimestamp()
    };

    const isEditing = Boolean($("coup-editing").value);
    await setDoc(doc(db, "coupons", code), isEditing ? payload : { ...payload, usedCount: 0, usedBy: [], createdAt: serverTimestamp() }, { merge: true });
    closeAllModals();
    showToast("تم حفظ الكوبون الذكي", code, "success");
    await loadAllAdminData();
  });

  /* === أحداث صانع الباقات والعروض === */
  $("bun-prod-search")?.addEventListener("input", () => {
    renderSmartProductSearch("bun-prod-search", "bun-prod-results", state.bundleSelectedIds, "data-pick-bun-prod");
  });
  $("bun-price")?.addEventListener("input", updateBundlePricingPreview);
  $("bun-cover-url")?.addEventListener("input", (e) => setPreviewImage("preview-bun-cover", "preview-bun-cover-empty", e.target.value));
  $("file-bun-cover")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "bundles");
      $("bun-cover-url").value = res.url;
      $("bun-cover-key").value = res.key;
      setPreviewImage("preview-bun-cover", "preview-bun-cover-empty", res.url);
      showToast("تم رفع صورة الباقة", "", "success", 2200);
    } catch (err) { showToast("فشل الرفع", err.message, "error"); }
    finally { e.target.value = ""; }
  });

  $("form-bundle")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $("bun-title").value.trim();
    if (!title) return;
    if (state.bundleSelectedIds.length < 2) {
      return showToast("اختر عنصرين على الأقل", "الباقة المجمّعة يجب أن تضم كتابين (أو كتاباً وإكسسواراً) على الأقل.", "warning");
    }

    const id = $("bun-id").value;
    const items = state.bundleSelectedIds.map((pid) => state.products.find((p) => p.id === pid)).filter(Boolean);
    const originalPrice = items.reduce((sum, p) => sum + getProductEffectivePrice(p), 0);

    const payload = {
      title,
      badge: $("bun-badge").value.trim(),
      itemIds: [...state.bundleSelectedIds],
      itemTitles: items.map((p) => p.title),
      originalPrice,
      price: Number($("bun-price").value) || 0,
      coverUrl: $("bun-cover-url").value.trim(),
      coverKey: $("bun-cover-key").value.trim(),
      desc: $("bun-desc").value.trim(),
      order: Number($("bun-order").value) || 1,
      active: $("bun-active").checked,
      updatedAt: serverTimestamp()
    };

    if (id) await updateDoc(doc(db, "bundles", id), payload);
    else await addDoc(collection(db, "bundles"), { ...payload, createdAt: serverTimestamp() });

    closeAllModals();
    showToast("تم حفظ الباقة", `«${title}» جاهزة للعرض في المتجر.`, "success");
    await loadAllAdminData();
  });

  /* === الهدية التلقائية في السلة === */
  $("form-auto-gift")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const autoGift = {
      enabled: $("ag-enabled").checked,
      minAmount: Math.max(1, Number($("ag-min-amount").value) || 150),
      title: $("ag-title").value.trim() || "هدية مجانية من دار صفقات كتابية",
      desc: $("ag-desc").value.trim()
    };
    await setDoc(doc(db, "settings", "store"), { autoGift, updatedAt: serverTimestamp() }, { merge: true });
    state.store.autoGift = autoGift;
    showToast("تم حفظ الهدية التلقائية", autoGift.enabled ? `تُضاف تلقائياً عند بلوغ ${formatPrice(autoGift.minAmount)}.` : "تم إيقاف الميزة مؤقتاً.", "success");
  });

  /* === الربط المرن مع تطبيق «ص» === */
  $("form-dev-saad")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nextCfg = {
      enabled: $("saad-enabled").checked,
      partnerId: $("saad-partner-id").value.trim(),
      apiKey: $("saad-api-key").value.trim(),
      autoSyncBooks: $("saad-auto-books").checked,
      autoSyncSubs: $("saad-auto-subs").checked,
      lastSyncedAt: state.saadConfig.lastSyncedAt || null
    };
    await setDoc(doc(db, "settings", "internal"), { saadSync: nextCfg, updatedAt: serverTimestamp() }, { merge: true });
    state.saadConfig = nextCfg;
    updateSaadStatusUI();
    updateDiagnosticsInfo();
    showToast(
      nextCfg.enabled ? "تم حفظ وتفعيل الربط مع «ص»" : "تم حفظ الإعدادات (الربط متوقف مؤقتاً)",
      nextCfg.enabled ? "اضغط «اختبار ومزامنة الكل» لتأكيد الاتصال الآن." : "لن تُرسل أي بيانات إلى ص حتى تعيد تفعيله.",
      "success"
    );
  });

  $("btn-saad-sync-all")?.addEventListener("click", async () => {
    state.saadConfig = {
      enabled: $("saad-enabled").checked,
      partnerId: $("saad-partner-id").value.trim(),
      apiKey: $("saad-api-key").value.trim(),
      autoSyncBooks: $("saad-auto-books").checked,
      autoSyncSubs: $("saad-auto-subs").checked,
      lastSyncedAt: state.saadConfig.lastSyncedAt || null
    };
    await syncAllToSaadNow();
  });

  $("btn-saad-disconnect")?.addEventListener("click", () => {
    askConfirm("فك الارتباط مع تطبيق «ص»", "سيتم مسح مفتاح API وإيقاف المزامنة مع تطبيق ص فوراً، مع بقاء جميع كتبك وبياناتك آمنة في صفقات كتابية.", async () => {
      const emptyCfg = { enabled: false, partnerId: "", apiKey: "", autoSyncBooks: true, autoSyncSubs: true, lastSyncedAt: null };
      await setDoc(doc(db, "settings", "internal"), { saadSync: emptyCfg, updatedAt: serverTimestamp() }, { merge: true });
      state.saadConfig = emptyCfg;
      hydrateAllForms();
      updateSaadStatusUI();
      updateDiagnosticsInfo();
      showToast("تم فك الارتباط", "تم فصل صفقات كتابية عن تطبيق ص بنجاح.", "info");
    }, "فك الارتباط");
  });

  /* === قرار المخطوطات (بوابة انشر معنا) === */
  $("form-ms-status")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("ms-id").value;
    await updateDoc(doc(db, "manuscripts", id), {
      status: $("ms-status").value,
      adminNote: $("ms-admin-note").value.trim(),
      updatedAt: serverTimestamp()
    });
    closeAllModals();
    showToast("تم حفظ قرار اللجنة", "تحدّثت حالة طلب النشر بنجاح.", "success");
    await loadAllAdminData();
  });

  $("btn-del-ms")?.addEventListener("click", () => {
    const id = $("ms-id").value;
    const m = state.manuscripts.find((x) => x.id === id);
    askConfirm("حذف طلب النشر", "هل أنت متأكد من حذف هذه المخطوطة وملفها المرفق؟", async () => {
      if (m?.fileKey) await deleteFileFromBridge(m.fileKey);
      await deleteDoc(doc(db, "manuscripts", id));
      closeAllModals();
      showToast("تم الحذف", "", "info");
      await loadAllAdminData();
    });
  });

  /* === حفظ الهوية والعملة ومفاتيح المتجر === */
  $("form-branding")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    setBtnLoading(btn, true, "جاري الحفظ...");
    try {
      const curCode = $("set-currency-code").value || "EGP";
      const curSym = $("set-currency").value.trim() || CURRENCY_CATALOG[curCode]?.symbol || "ج.م";
      const nextFeatures = {
        ...getFeatures(),
        digitalBooks: $("set-show-digital-store").checked,
        publishPortal: $("set-publish-portal-enabled").checked
      };

      const payload = {
        storeName: $("set-store-name").value.trim() || "دار صفقات كتابية",
        heroTitle: $("set-hero-title").value.trim(),
        tagline: $("set-store-tagline").value.trim(),
        logoUrl: $("set-logo-url").value.trim(),
        logoKey: $("set-logo-key").value.trim(),
        currencyCode: curCode,
        currency: curSym,
        whatsapp: $("set-whatsapp").value.trim(),
        contactEmail: $("set-contact-email").value.trim(),
        shippingFee: $("set-shipping-fee").value !== "" ? Number($("set-shipping-fee").value) : 0,
        freeShippingMin: $("set-free-shipping-min").value !== "" ? Number($("set-free-shipping-min").value) : 0,
        appDownloadUrl: $("set-app-download-url").value.trim(),
        features: nextFeatures,
        social: {
          instagram: $("set-social-instagram").value.trim(),
          x: $("set-social-x").value.trim(),
          facebook: $("set-social-facebook").value.trim()
        },
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, "settings", "store"), payload, { merge: true });
      state.store = { ...state.store, ...payload };
      $("flag-digital-books").checked = nextFeatures.digitalBooks;
      applyBrandingUI();
      renderAllViews();
      showToast("تم حفظ الهوية والعملة", `العملة المعتمدة الآن: ${CURRENCY_CATALOG[curCode]?.name || curCode} (${curSym}).`, "success");
    } catch (err) {
      showToast("خطأ في الحفظ", err.message, "error");
    } finally {
      setBtnLoading(btn, false);
    }
  });

  /* === رفع الصور الأساسية والتخطيط والـ SEO والألوان والمصطلحات === */
  const handleLogoUpload = async (file) => {
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "branding");
      $("set-logo-url").value = res.url; $("set-logo-key").value = res.key;
      $("dev-logo-url").value = res.url; $("dev-logo-key").value = res.key;
      setPreviewImage("preview-store-logo", "preview-store-logo-empty", res.url);
      setPreviewImage("preview-dev-logo", "preview-dev-logo-empty", res.url);
      syncLogoPreviewInLayout(res.url, Number($("lay-logo-height").value) || 48);
      showToast("تم رفع الشعار الرئيسي", "اضغط حفظ لاعتماده.", "success");
    } catch (err) { showToast("فشل رفع الشعار", err.message, "error"); }
  };

  const handleLogoRemove = () => {
    $("set-logo-url").value = ""; $("set-logo-key").value = "";
    $("dev-logo-url").value = ""; $("dev-logo-key").value = "";
    setPreviewImage("preview-store-logo", "preview-store-logo-empty", "");
    setPreviewImage("preview-dev-logo", "preview-dev-logo-empty", "");
    syncLogoPreviewInLayout("", Number($("lay-logo-height").value) || 48);
  };

  $("file-store-logo")?.addEventListener("change", (e) => { handleLogoUpload(e.target.files?.[0]); e.target.value = ""; });
  $("file-dev-logo")?.addEventListener("change", (e) => { handleLogoUpload(e.target.files?.[0]); e.target.value = ""; });
  $("btn-remove-logo")?.addEventListener("click", handleLogoRemove);
  $("btn-remove-dev-logo")?.addEventListener("click", handleLogoRemove);

  $("file-seo-favicon")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "branding");
      $("seo-favicon-url").value = res.url; $("seo-favicon-key").value = res.key;
      setPreviewImage("preview-seo-favicon", "preview-seo-favicon-empty", res.url);
      showToast("تم رفع الأيقونة المربعة", "", "success");
    } catch (err) { showToast("فشل الرفع", err.message, "error"); }
    finally { e.target.value = ""; }
  });
  $("btn-remove-favicon")?.addEventListener("click", () => {
    $("seo-favicon-url").value = ""; $("seo-favicon-key").value = "";
    setPreviewImage("preview-seo-favicon", "preview-seo-favicon-empty", "");
  });

  $("file-seo-og")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "branding");
      $("seo-og-url").value = res.url; $("seo-og-key").value = res.key;
      setPreviewImage("preview-og-image", "preview-og-empty", res.url);
      showToast("تم رفع صورة المشاركة", "", "success");
    } catch (err) { showToast("فشل الرفع", err.message, "error"); }
    finally { e.target.value = ""; }
  });
  $("btn-remove-og")?.addEventListener("click", () => {
    $("seo-og-url").value = ""; $("seo-og-key").value = "";
    setPreviewImage("preview-og-image", "preview-og-empty", "");
  });

  $("file-bs-logo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "bookstores");
      $("bs-logo-url").value = res.url; $("bs-logo-key").value = res.key;
      setPreviewImage("preview-bs-logo", "preview-bs-logo-empty", res.url);
    } catch (err) { showToast("فشل الرفع", err.message, "error"); }
    finally { e.target.value = ""; }
  });
  $("bs-logo-url")?.addEventListener("input", (e) => setPreviewImage("preview-bs-logo", "preview-bs-logo-empty", e.target.value));

  $("file-auth-photo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "authors");
      $("auth-photo-url").value = res.url; $("auth-photo-key").value = res.key;
      setPreviewImage("preview-auth-photo", "preview-auth-photo-empty", res.url);
    } catch (err) { showToast("فشل الرفع", err.message, "error"); }
    finally { e.target.value = ""; }
  });
  $("auth-photo-url")?.addEventListener("input", (e) => setPreviewImage("preview-auth-photo", "preview-auth-photo-empty", e.target.value));

  $("file-ev-image")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "events");
      $("ev-image-url").value = res.url; $("ev-image-key").value = res.key;
      setPreviewImage("preview-ev-img", "preview-ev-empty", res.url);
    } catch (err) { showToast("فشل الرفع", err.message, "error"); }
    finally { e.target.value = ""; }
  });
  $("ev-image-url")?.addEventListener("input", (e) => setPreviewImage("preview-ev-img", "preview-ev-empty", e.target.value));

  $("lay-logo-height")?.addEventListener("input", (e) => {
    const px = Number(e.target.value) || 48;
    state.draftLayout.logoHeight = px;
    syncLogoPreviewInLayout($("dev-logo-url").value || state.store?.logoUrl, px);
  });

  $("layout-blocks-list")?.addEventListener("change", (e) => {
    const key = e.target.dataset.layoutToggle;
    if (!key) return;
    state.draftLayout.blocks[key] = e.target.checked;
    renderLayoutBlocksEditor();
  });

  $("layout-blocks-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-layout-move]");
    if (!btn) return;
    const key = btn.dataset.layoutMove;
    const dir = Number(btn.dataset.dir);
    const arr = state.draftLayout.blockOrder;
    const idx = arr.indexOf(key);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    renderLayoutBlocksEditor();
  });

  $("btn-reset-layout")?.addEventListener("click", () => {
    state.draftLayout = structuredClone(DEFAULT_LAYOUT);
    $("lay-logo-height").value = DEFAULT_LAYOUT.logoHeight;
    syncLogoPreviewInLayout(state.store?.logoUrl, DEFAULT_LAYOUT.logoHeight);
    $("lay-default-display-mode").value = DEFAULT_LAYOUT.defaultDisplayMode;
    $("lay-new-book-days").value = DEFAULT_LAYOUT.newBookDays;
    $("lay-cols-desktop").value = String(DEFAULT_LAYOUT.colsDesktop);
    $("lay-cols-mobile").value = String(DEFAULT_LAYOUT.colsMobile);
    $("lay-footer-mode").value = DEFAULT_LAYOUT.footerMode;
    $("lay-show-ratings").checked = true;
    $("lay-show-save").checked = true;
    $("lay-show-quick-cart").checked = true;
    renderLayoutBlocksEditor();
    showToast("تمت الاستعادة", "اضغط حفظ وتطبيق التخطيط للاعتماد.", "info");
  });

  $("form-dev-layout")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const layoutPayload = {
      logoHeight: Number($("lay-logo-height").value) || 48,
      defaultDisplayMode: $("lay-default-display-mode").value === "grid" ? "grid" : "shelf",
      newBookDays: Math.max(0, Math.min(365, Number($("lay-new-book-days").value) || 0)),
      colsDesktop: Number($("lay-cols-desktop").value) || 5,
      colsMobile: Number($("lay-cols-mobile").value) === 3 ? 3 : 2,
      footerMode: $("lay-footer-mode").value || "full",
      showRatings: $("lay-show-ratings").checked,
      showSaveBtn: $("lay-show-save").checked,
      showQuickCart: $("lay-show-quick-cart").checked,
      blockOrder: [...state.draftLayout.blockOrder],
      blocks: { ...state.draftLayout.blocks }
    };
    await setDoc(doc(db, "settings", "store"), { layout: layoutPayload, updatedAt: serverTimestamp() }, { merge: true });
    state.store.layout = layoutPayload;
    renderProducts();
    showToast("تم حفظ التخطيط", "تحدّثت كتل المتجر فوراً.", "success");
  });

  $("form-dev-flags")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const features = {
      ...getFeatures(),
      whatsappCheckout: $("flag-whatsapp-checkout").checked,
      directPayment: $("flag-direct-payment").checked,
      cod: $("flag-cod").checked,
      digitalBooks: $("flag-digital-books").checked
    };
    const terms = { ...(state.store.terms || DEFAULT_TERMS), whatsappNotice: $("dev-wa-notice").value.trim() };
    const payload = {
      storeUrl: $("dev-store-url").value.trim(),
      features,
      terms,
      gatewayLabel: $("dev-gateway-name").value.trim(),
      gatewayPublicKey: $("dev-gateway-public-key").value.trim(),
      gatewayCheckoutUrl: $("dev-gateway-checkout-url").value.trim(),
      paymentInstructions: $("dev-payment-instructions").value.trim(),
      updatedAt: serverTimestamp()
    };
    await setDoc(doc(db, "settings", "store"), payload, { merge: true });
    state.store = { ...state.store, ...payload };
    $("set-show-digital-store").checked = features.digitalBooks;
    applyBrandingUI();
    updateDiagnosticsInfo();
    showToast("تم تحديث مفاتيح التشغيل والدفع", "", "success");
  });

  $("form-seo")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      logoUrl: $("dev-logo-url").value.trim(), logoKey: $("dev-logo-key").value.trim(),
      faviconUrl: $("seo-favicon-url").value.trim(), faviconKey: $("seo-favicon-key").value.trim(),
      ogImageUrl: $("seo-og-url").value.trim(), ogImageKey: $("seo-og-key").value.trim(),
      siteUrl: $("seo-site-url").value.trim(), gscCode: $("seo-gsc-code").value.trim(),
      metaTitle: $("seo-meta-title").value.trim(), metaDesc: $("seo-meta-desc").value.trim(),
      keywords: $("seo-keywords").value.trim(), updatedAt: serverTimestamp()
    };
    await setDoc(doc(db, "settings", "store"), payload, { merge: true });
    state.store = { ...state.store, ...payload };
    $("set-logo-url").value = payload.logoUrl; $("set-logo-key").value = payload.logoKey;
    setPreviewImage("preview-store-logo", "preview-store-logo-empty", payload.logoUrl);
    applyBrandingUI();
    showToast("تم حفظ الصور و SEO", "", "success");
  });

  $$('#form-dev-theme input[type="color"]').forEach((inp) => {
    inp.addEventListener("input", () => {
      if ($(`${inp.id}-val`)) $(`${inp.id}-val`).textContent = inp.value;
      applyThemeUI(readThemeFromInputs());
    });
  });
  $("thm-glass-alpha")?.addEventListener("input", (e) => {
    $("thm-glass-alpha-val").textContent = `${e.target.value}%`;
    applyThemeUI(readThemeFromInputs());
  });
  $("thm-animated-bg")?.addEventListener("change", () => applyThemeUI(readThemeFromInputs()));
  $$("[data-theme-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = THEME_PRESETS[btn.dataset.themePreset];
      if (!preset) return;
      hydrateThemeInputs(preset);
      applyThemeUI(preset);
    });
  });
  $("btn-reset-theme")?.addEventListener("click", () => { hydrateThemeInputs(DEFAULT_THEME); applyThemeUI(DEFAULT_THEME); });
  $("form-dev-theme")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const theme = readThemeFromInputs();
    await setDoc(doc(db, "settings", "store"), { theme, updatedAt: serverTimestamp() }, { merge: true });
    state.store.theme = theme;
    applyThemeUI(theme);
    showToast("تم حفظ الألوان", "", "success");
  });

  $("form-dev-terms")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const terms = {
      ...(state.store.terms || DEFAULT_TERMS),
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
    await setDoc(doc(db, "settings", "store"), { terms, updatedAt: serverTimestamp() }, { merge: true });
    state.store.terms = terms;
    showToast("تم حفظ المصطلحات الحية", "", "success");
  });

  $("form-internal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = $("int-bridge-url").value.trim().replace(/\/+$/, "");
    if (!url) return;
    await setDoc(doc(db, "settings", "internal"), { bridgeUrl: url, updatedAt: serverTimestamp() }, { merge: true });
    state.bridgeUrl = url;
    if (isSaadSyncActive("any")) {
      await commitToSaad([buildSaadAuthWrite(), buildSaadPartnerConnectedWrite()]).catch(() => {});
    }
    showToast("تم تحديث رابط الجسر السحابي", "", "success");
    checkBridgeHealth(false);
  });

  $("form-sysadmin-access")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newOwner = normalizeEmail($("sys-owner-email").value);
    if (!newOwner) return;
    askConfirm("تحديث بريد المالك الرسمي", `منح صلاحيات إدارة الدار للبريد: ${newOwner}`, async () => {
      await setDoc(doc(db, "settings", "access"), {
        ownerEmail: newOwner,
        sysadminEmails: state.sysadminEmails,
        updatedAt: serverTimestamp()
      }, { merge: true });
      state.ownerEmail = newOwner;
      showToast("تم تحديث المالك", newOwner, "success");
    });
  });

  /* === حفظ الكيانات الفرعية مع المزامنة التلقائية للاشتراكات === */
  $("form-bookstore")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("bs-id").value;
    const name = $("bs-name").value.trim();
    if (!name) return;
    const payload = {
      name, slug: slugify(name, "store"), order: Number($("bs-order").value) || 999,
      logoUrl: $("bs-logo-url").value.trim(), logoKey: $("bs-logo-key").value.trim(),
      country: $("bs-country").value.trim(), region: $("bs-region").value.trim(), city: $("bs-city").value.trim(),
      address: $("bs-address").value.trim(), mapsUrl: $("bs-maps-url").value.trim(),
      whatsapp: $("bs-whatsapp").value.trim(), phone: $("bs-phone").value.trim(),
      website: $("bs-website").value.trim(), email: $("bs-email").value.trim(),
      hours: $("bs-hours").value.trim(), notes: $("bs-notes").value.trim(),
      visible: $("bs-visible").checked, updatedAt: serverTimestamp()
    };
    if (id) await updateDoc(doc(db, "bookstores", id), payload);
    else await addDoc(collection(db, "bookstores"), { ...payload, createdAt: serverTimestamp() });
    closeAllModals();
    showToast("تم حفظ نقطة التوزيع", name, "success");
    await loadAllAdminData();
  });

  $("form-section")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("sec-id").value;
    const name = $("sec-name").value.trim();
    const subs = $("sec-subs").value.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
    const payload = {
      name, slug: $("sec-slug").value.trim() || slugify(name, "sec"),
      type: $("sec-type").value, order: Number($("sec-order").value) || 1,
      subsections: subs, visible: $("sec-visible").checked, updatedAt: serverTimestamp()
    };
    if (id) await updateDoc(doc(db, "sections", id), payload);
    else await addDoc(collection(db, "sections"), { ...payload, createdAt: serverTimestamp() });
    closeAllModals();
    showToast("تم حفظ القسم", name, "success");
    await loadAllAdminData();
  });

  $("form-author")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("auth-id").value;
    const name = $("auth-name").value.trim();
    const email = normalizeEmail($("auth-email").value);
    const payload = {
      name, slug: $("auth-slug").value.trim() || slugify(name, "author"), email,
      photoUrl: $("auth-photo-url").value.trim(), photoKey: $("auth-photo-key").value.trim(),
      bio: $("auth-bio").value.trim(), visible: $("auth-visible").checked,
      freeOwnBooks: $("auth-free-own-books").checked, updatedAt: serverTimestamp()
    };
    if (id) await updateDoc(doc(db, "authors", id), payload);
    else await addDoc(collection(db, "authors"), { ...payload, createdAt: serverTimestamp() });

    const reward = $("auth-reward-days").value;
    if (email && reward && reward !== "none") {
      let subObj = null;
      if (reward === "revoke") {
        subObj = { email, active: false, lifetime: false, expiresAt: null, note: `إيقاف مكافأة: ${name}` };
      } else if (reward === "lifetime") {
        subObj = { email, active: true, lifetime: true, expiresAt: null, note: `مكافأة مؤلف: ${name}` };
      } else {
        const days = Number(reward) || 30;
        subObj = {
          email, active: true, lifetime: false,
          expiresAt: Timestamp.fromDate(new Date(Date.now() + days * 86400000)),
          note: `مكافأة مؤلف (${days} يوماً)`
        };
      }
      await setDoc(doc(db, "subscriptions", email), { ...subObj, updatedAt: serverTimestamp() }, { merge: true });
      await syncSubscriptionToSaad(email, subObj).catch(() => {});
    }

    closeAllModals();
    showToast("تم حفظ المؤلف", name, "success");
    await loadAllAdminData();
  });

  $("sub-preset")?.addEventListener("change", (e) => {
    $("sub-custom-date-wrap").classList.toggle("hidden", e.target.value !== "custom");
  });

  $("form-sub-manual")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = normalizeEmail($("sub-email").value);
    if (!email) return;
    const preset = $("sub-preset").value;
    let lifetime = false;
    let expiresAt = null;
    if (preset === "lifetime") lifetime = true;
    else if (preset === "custom") {
      const dt = new Date($("sub-expires-at").value);
      if (Number.isNaN(dt.getTime())) return showToast("تاريخ غير صالح", "اختر تاريخ انتهاء صحيح.", "warning");
      expiresAt = Timestamp.fromDate(dt);
    } else {
      const days = Number(preset) || 30;
      expiresAt = Timestamp.fromDate(new Date(Date.now() + days * 86400000));
    }

    const subPayload = {
      email,
      active: $("sub-active").checked,
      lifetime,
      expiresAt,
      note: $("sub-note").value.trim(),
      updatedAt: serverTimestamp()
    };

    await setDoc(doc(db, "subscriptions", email), subPayload, { merge: true });

    let syncedNote = "";
    if (isSaadSyncActive("subs")) {
      try {
        await syncSubscriptionToSaad(email, subPayload);
        syncedNote = " — وفُتح الحساب فوراً في تطبيق «ص» ✓";
      } catch (err) {
        syncedNote = ` (ملاحظة ص: ${err.message})`;
      }
    }

    closeAllModals();
    showToast("تم تفعيل الاشتراك الفوري", `${email}${syncedNote}`, "success", 4500);
    await loadAllAdminData();
  });

  $("form-plan")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("plan-id").value;
    const features = $("plan-features").value.split("\n").map((x) => x.trim()).filter(Boolean);
    const payload = {
      title: $("plan-title").value.trim(), badge: $("plan-badge").value.trim(),
      price: Number($("plan-price").value) || 0, days: Math.max(1, Number($("plan-days").value) || 30),
      order: Number($("plan-order").value) || 1, features,
      active: $("plan-active").checked, updatedAt: serverTimestamp()
    };
    if (id) await updateDoc(doc(db, "plans", id), payload);
    else await addDoc(collection(db, "plans"), { ...payload, createdAt: serverTimestamp() });
    closeAllModals();
    showToast("تم حفظ الباقة", payload.title, "success");
    await loadAllAdminData();
  });

  $("btn-copy-shipping")?.addEventListener("click", async () => {
    const o = state.orders.find((x) => x.id === $("ord-id").value);
    if (!o) return;
    const curSym = o.currencySymbol || CURRENCY_CATALOG[o.currencyCode]?.symbol || getCurrency();
    const txt = [
      `فاتورة #${o.invoiceNo || ""}`,
      `الاسم: ${o.userName || ""}`,
      `الجوال: ${o.phone || ""}`,
      `العنوان: ${o.address || ""}`,
      `الموقع: ${o.locationUrl || o.mapsUrl || ""}`,
      o.autoGiftTitle ? `هدية مرفقة: ${o.autoGiftTitle}` : "",
      `الصافي: ${formatPrice(o.total, curSym)}`
    ].filter(Boolean).join("\n");
    await navigator.clipboard.writeText(txt).catch(() => {});
    showToast("تم النسخ", "بيانات الشحن جاهزة للإرسال للمندوب.", "success");
  });

  $("form-order-status")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await updateDoc(doc(db, "orders", $("ord-id").value), {
      status: $("ord-status").value,
      adminNote: $("ord-admin-note").value.trim(),
      updatedAt: serverTimestamp()
    });
    closeAllModals();
    showToast("تم تحديث الطلب", "", "success");
    await loadAllAdminData();
  });

  $("btn-approve-sub-order")?.addEventListener("click", async () => {
    const o = state.orders.find((x) => x.id === $("ord-id").value);
    if (!o || !o.userEmail) return;
    const email = normalizeEmail(o.userEmail);
    const days = Number(o.planDays) || 30;
    const subObj = {
      email, active: true, lifetime: false,
      expiresAt: Timestamp.fromDate(new Date(Date.now() + days * 86400000)),
      note: `اعتماد طلب اشتراك #${o.invoiceNo || ""}`
    };
    await setDoc(doc(db, "subscriptions", email), { ...subObj, updatedAt: serverTimestamp() }, { merge: true });
    await syncSubscriptionToSaad(email, subObj).catch(() => {});
    await updateDoc(doc(db, "orders", o.id), { status: "completed", updatedAt: serverTimestamp() });
    closeAllModals();
    showToast("تم الاعتماد والتفعيل", `فُعّل اشتراك ${email} لمدة ${days} يوماً وزُومن مع ص.`, "success");
    await loadAllAdminData();
  });

  $("btn-del-order")?.addEventListener("click", () => {
    const id = $("ord-id").value;
    askConfirm("حذف الطلب نهائياً", "هل أنت متأكد من حذف هذا السجل؟", async () => {
      await deleteDoc(doc(db, "orders", id));
      closeAllModals();
      showToast("تم الحذف", "", "info");
      await loadAllAdminData();
    });
  });

  $("form-ticket-reply")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await updateDoc(doc(db, "tickets", $("tkt-id").value), {
      reply: $("tkt-reply").value.trim(),
      status: $("tkt-status").value,
      updatedAt: serverTimestamp()
    });
    closeAllModals();
    showToast("تم إرسال الرد", "", "success");
    await loadAllAdminData();
  });

  $("form-event")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("ev-id").value;
    const payload = {
      title: $("ev-title").value.trim(), date: $("ev-date").value, location: $("ev-location").value.trim(),
      imageUrl: $("ev-image-url").value.trim(), imageKey: $("ev-image-key").value.trim(),
      content: $("ev-content").value.trim(), link: $("ev-link").value.trim(),
      published: $("ev-published").checked, updatedAt: serverTimestamp()
    };
    if (id) await updateDoc(doc(db, "events", id), payload);
    else await addDoc(collection(db, "events"), { ...payload, createdAt: serverTimestamp() });
    closeAllModals();
    showToast("تم حفظ الفعالية", payload.title, "success");
    await loadAllAdminData();
  });

  $("btn-seed-default-pages")?.addEventListener("click", async () => {
    const defaults = [
      { id: "about", title: "عن دار صفقات كتابية", content: "دار صفقات كتابية للنشر والتوزيع — نسعى لصناعة كتاب عربي راقٍ يجمع بين جودة المحتوى وجمال الإخراج." },
      { id: "shipping", title: "سياسة الشحن والتوصيل", content: "يتم تجهيز الطلبات وشحنها خلال 2 إلى 5 أيام عمل مع تتبع مباشر عبر حساب القارئ وواتساب الدار." },
      { id: "privacy", title: "سياسة الخصوصية", content: "نحترم خصوصية قرائنا ولا نشارك بيانات الطلبات أو العناوين إلا مع جهات الشحن المعتمدة لتوصيل كتبكم." },
      { id: "terms", title: "شروط الاستخدام", content: "جميع حقوق النشر محفوظة لدار صفقات كتابية ومؤلفيها." }
    ];
    for (const pg of defaults) {
      await setDoc(doc(db, "pages", pg.id), { ...pg, slug: pg.id, published: true, showInFooter: true, updatedAt: serverTimestamp() }, { merge: true });
    }
    showToast("تم إنشاء الصفحات الأساسية", "", "success");
    await loadAllAdminData();
  });

  $("form-page")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editing = $("page-editing").value;
    const title = $("page-title").value.trim();
    const slug = editing || $("page-slug").value.trim() || slugify(title, "page");
    await setDoc(doc(db, "pages", slug), {
      title, slug, content: $("page-content").value.trim(),
      published: $("page-published").checked, showInFooter: $("page-footer").checked,
      updatedAt: serverTimestamp()
    }, { merge: true });
    closeAllModals();
    showToast("تم حفظ الصفحة", title, "success");
    await loadAllAdminData();
  });

  $("stf-role-preset")?.addEventListener("change", (e) => {
    const preset = STAFF_PRESETS[e.target.value];
    const box = $("stf-recommendation-box");
    if (!preset) { box.classList.add("hidden"); return; }
    $("stf-title").value = preset.title;
    $("stf-rec-title").textContent = preset.title;
    $("stf-rec-text").textContent = preset.note;
    box.classList.remove("hidden");
    $$('input[name="stf-perm"]').forEach((cb) => { cb.checked = preset.perms.includes(cb.value); });
  });

  $("form-staff")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = normalizeEmail($("stf-email").value);
    if (!email) return;
    const perms = $$('input[name="stf-perm"]:checked').map((cb) => cb.value);
    await setDoc(doc(db, "staff", email), {
      name: $("stf-name").value.trim(), email, title: $("stf-title").value.trim() || "موظف",
      perms, active: $("stf-active").checked, updatedAt: serverTimestamp()
    }, { merge: true });
    closeAllModals();
    showToast("تم حفظ الموظف", email, "success");
    await loadAllAdminData();
  });

  $("btn-confirm-ok")?.addEventListener("click", async () => {
    const cb = state.confirmCallback;
    closeAllModals();
    if (cb) await cb();
  });

  $$(".modal-close").forEach((btn) => btn.addEventListener("click", closeAllModals));
  $("modal-backdrop")?.addEventListener("click", (e) => { if (e.target === $("modal-backdrop")) closeAllModals(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAllModals(); });

  // تفويض النقرات الموحّد لكافة العناصر الديناميكية
  document.addEventListener("click", async (e) => {
    const el = e.target.closest(
      "[data-pick-coup-prod],[data-rm-coup-prod],[data-pick-bun-prod],[data-rm-bun-prod],[data-edit-product],[data-toggle-pub],[data-trash-product],[data-restore-product],[data-purge-product],[data-edit-author],[data-del-author],[data-edit-section],[data-del-section],[data-edit-sub],[data-del-sub],[data-edit-coupon],[data-del-coupon],[data-edit-bundle],[data-del-bundle],[data-edit-plan],[data-del-plan],[data-open-order],[data-open-manuscript],[data-del-stock-alert],[data-open-ticket],[data-toggle-review],[data-restrict-reviewer],[data-del-review],[data-edit-event],[data-del-event],[data-edit-bookstore],[data-del-bookstore],[data-toggle-review-restrict],[data-toggle-ban],[data-edit-page],[data-del-page],[data-edit-staff],[data-del-staff]"
    );
    if (!el) return;

    // محرك البحث الذكي للكوبونات
    if (el.dataset.pickCoupProd) {
      if (!state.couponSelectedIds.includes(el.dataset.pickCoupProd)) {
        state.couponSelectedIds.push(el.dataset.pickCoupProd);
      }
      $("coup-prod-search").value = "";
      $("coup-prod-results").classList.add("hidden");
      return renderCouponSelectedChips();
    }
    if (el.dataset.rmCoupProd) {
      state.couponSelectedIds = state.couponSelectedIds.filter((x) => x !== el.dataset.rmCoupProd);
      return renderCouponSelectedChips();
    }

    // محرك البحث الذكي للباقات
    if (el.dataset.pickBunProd) {
      if (!state.bundleSelectedIds.includes(el.dataset.pickBunProd)) {
        state.bundleSelectedIds.push(el.dataset.pickBunProd);
      }
      $("bun-prod-search").value = "";
      $("bun-prod-results").classList.add("hidden");
      return renderBundleSelectedChips();
    }
    if (el.dataset.rmBunProd) {
      state.bundleSelectedIds = state.bundleSelectedIds.filter((x) => x !== el.dataset.rmBunProd);
      return renderBundleSelectedChips();
    }

    if (el.dataset.editProduct) return openProductModal(el.dataset.editProduct);
    if (el.dataset.togglePub) {
      const p = state.products.find((x) => x.id === el.dataset.togglePub);
      if (!p) return;
      const nextPub = p.published === false;
      await updateDoc(doc(db, "products", p.id), { published: nextPub, updatedAt: serverTimestamp() });
      if (isSaadSyncActive("books")) {
        await syncBookToSaad(p.id, { ...p, published: nextPub }).catch(() => {});
      }
      showToast("تم التحديث", nextPub ? "أصبح منشوراً في المتجر." : "تحوّل إلى مسودة.", "success");
      return loadAllAdminData();
    }
    if (el.dataset.trashProduct) {
      const p = state.products.find((x) => x.id === el.dataset.trashProduct);
      if (!p) return;
      return askConfirm("نقل إلى سلة المحذوفات", `سيُنقل «${p.title}» إلى سلة المحذوفات لمدة 30 يوماً (ويُزال من تطبيق ص إن كان مربوطاً).`, async () => {
        await updateDoc(doc(db, "products", p.id), { trashed: true, published: false, trashedAt: serverTimestamp() });
        await deleteBookFromSaad(p.id).catch(() => {});
        showToast("نُقل للمحذوفات", "", "info");
        await loadAllAdminData();
      }, "نقل للمحذوفات");
    }
    if (el.dataset.restoreProduct) {
      await updateDoc(doc(db, "products", el.dataset.restoreProduct), { trashed: false, trashedAt: null, updatedAt: serverTimestamp() });
      showToast("تمت الاستعادة", "عاد إلى الكتالوج بنجاح.", "success");
      return loadAllAdminData();
    }
    if (el.dataset.purgeProduct) {
      const p = state.products.find((x) => x.id === el.dataset.purgeProduct);
      if (!p) return;
      return askConfirm("حذف نهائي مع الملفات", `سيُحذف «${p.title}» وكافة ملفاته من حاوية R2 نهائياً.`, async () => {
        await Promise.all([
          deleteFileFromBridge(p.coverKey),
          deleteFileFromBridge(p.backCoverKey),
          deleteFileFromBridge(p.epubKey),
          deleteFileFromBridge(p.previewKey),
          deleteBookFromSaad(p.id),
          deleteDoc(doc(db, "products", p.id))
        ]);
        showToast("تم الحذف النهائي", "", "info");
        await loadAllAdminData();
      }, "حذف نهائي");
    }

    if (el.dataset.editAuthor) return openAuthorModal(el.dataset.editAuthor);
    if (el.dataset.delAuthor) {
      const a = state.authors.find((x) => x.id === el.dataset.delAuthor);
      if (!a) return;
      return askConfirm("حذف مؤلف", `حذف صفحة المؤلف «${a.name}»؟`, async () => {
        await deleteFileFromBridge(a.photoKey);
        await deleteDoc(doc(db, "authors", a.id));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editBookstore) return openBookstoreModal(el.dataset.editBookstore);
    if (el.dataset.delBookstore) {
      const b = state.bookstores.find((x) => x.id === el.dataset.delBookstore);
      if (!b) return;
      return askConfirm("حذف نقطة التوزيع", `حذف «${b.name}»؟`, async () => {
        await deleteFileFromBridge(b.logoKey);
        await deleteDoc(doc(db, "bookstores", b.id));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editSection) return openSectionModal(el.dataset.editSection);
    if (el.dataset.delSection) {
      return askConfirm("حذف قسم", "هل تريد حذف هذا القسم؟", async () => {
        await deleteDoc(doc(db, "sections", el.dataset.delSection));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editSub) return openSubManualModal(el.dataset.editSub);
    if (el.dataset.delSub) {
      const targetEmail = el.dataset.delSub;
      return askConfirm("حذف اشتراك", "سيُحذف سجل هذا الاشتراك (ويُزال من تطبيق ص إن كان مربوطاً).", async () => {
        await deleteDoc(doc(db, "subscriptions", targetEmail));
        await deleteSubscriptionFromSaad(targetEmail).catch(() => {});
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editCoupon) return openCouponModal(el.dataset.editCoupon);
    if (el.dataset.delCoupon) {
      return askConfirm("حذف كوبون", "هل تريد حذف هذا الكوبون نهائياً؟", async () => {
        await deleteDoc(doc(db, "coupons", el.dataset.delCoupon));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editBundle) return openBundleModal(el.dataset.editBundle);
    if (el.dataset.delBundle) {
      const b = state.bundles.find((x) => x.id === el.dataset.delBundle);
      return askConfirm("حذف باقة", `هل تريد حذف باقة «${b?.title || ""}»؟`, async () => {
        if (b?.coverKey) await deleteFileFromBridge(b.coverKey);
        await deleteDoc(doc(db, "bundles", el.dataset.delBundle));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editPlan) return openPlanModal(el.dataset.editPlan);
    if (el.dataset.delPlan) {
      return askConfirm("حذف باقة اشتراك", "هل تريد حذف هذه الباقة؟", async () => {
        await deleteDoc(doc(db, "plans", el.dataset.delPlan));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.openOrder) return openOrderModal(el.dataset.openOrder);
    if (el.dataset.openManuscript) return openManuscriptModal(el.dataset.openManuscript);
    if (el.dataset.delStockAlert) {
      await deleteDoc(doc(db, "stockAlerts", el.dataset.delStockAlert));
      showToast("تمت إزالة التنبيه", "", "info", 2000);
      return loadAllAdminData();
    }
    if (el.dataset.openTicket) return openTicketModal(el.dataset.openTicket);

    if (el.dataset.toggleReview) {
      const r = state.reviews.find((x) => x.id === el.dataset.toggleReview);
      if (!r) return;
      await updateDoc(doc(db, "reviews", r.id), { hidden: !r.hidden, updatedAt: serverTimestamp() });
      showToast("تم التحديث", r.hidden ? "تم إظهار التقييم." : "تم إخفاء التقييم.", "success");
      return loadAllAdminData();
    }
    if (el.dataset.restrictReviewer) {
      await setDoc(doc(db, "users", el.dataset.restrictReviewer), { reviewRestricted: true, updatedAt: serverTimestamp() }, { merge: true });
      showToast("تم تقييد صلاحية التقييم", "", "warning");
      return loadAllAdminData();
    }
    if (el.dataset.delReview) {
      return askConfirm("حذف تقييم", "هل تريد حذف هذا التقييم نهائياً؟", async () => {
        await deleteDoc(doc(db, "reviews", el.dataset.delReview));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editEvent) return openEventModal(el.dataset.editEvent);
    if (el.dataset.delEvent) {
      const ev = state.events.find((x) => x.id === el.dataset.delEvent);
      return askConfirm("حذف فعالية", "هل تريد حذف هذه الفعالية؟", async () => {
        await deleteFileFromBridge(ev?.imageKey);
        await deleteDoc(doc(db, "events", el.dataset.delEvent));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.toggleReviewRestrict) {
      const u = state.users.find((x) => x.id === el.dataset.toggleReviewRestrict);
      if (!u) return;
      await updateDoc(doc(db, "users", u.id), { reviewRestricted: !u.reviewRestricted, updatedAt: serverTimestamp() });
      showToast("تم التحديث", "", "success");
      return loadAllAdminData();
    }
    if (el.dataset.toggleBan) {
      const u = state.users.find((x) => x.id === el.dataset.toggleBan);
      if (!u) return;
      await updateDoc(doc(db, "users", u.id), { banned: !u.banned, updatedAt: serverTimestamp() });
      showToast("تم التحديث", u.banned ? "تم رفع الحظر." : "تم حظر الحساب.", "warning");
      return loadAllAdminData();
    }

    if (el.dataset.editPage) return openPageModal(el.dataset.editPage);
    if (el.dataset.delPage) {
      return askConfirm("حذف صفحة", "هل تريد حذف هذه الصفحة؟", async () => {
        await deleteDoc(doc(db, "pages", el.dataset.delPage));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editStaff) return openStaffModal(el.dataset.editStaff);
    if (el.dataset.delStaff) {
      return askConfirm("حذف موظف", "سيُزال هذا الموظف وتُلغى صلاحياته فوراً.", async () => {
        await deleteDoc(doc(db, "staff", el.dataset.delStaff));
        showToast("تمت الإزالة", "", "info");
        await loadAllAdminData();
      });
    }
  });
}

/* ==========================================================================
   15. دورة حياة المصادقة وانطلاق لوحة التحكم
   ========================================================================== */

function initAuth() {
  getRedirectResult(auth).catch(() => {});

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      state.user = null;
      state.role = null;
      $("admin-shell").classList.add("hidden");
      $("auth-gate").classList.remove("hidden");
      $("auth-loading").classList.add("hidden");
      $("auth-denied").classList.add("hidden");
      $("auth-actions").classList.remove("hidden");
      return;
    }

    $("auth-actions").classList.add("hidden");
    $("auth-denied").classList.add("hidden");
    $("auth-loading").classList.remove("hidden");

    const resolved = await resolveUserRole(user);
    if (!resolved) {
      $("auth-loading").classList.add("hidden");
      $("auth-denied").classList.remove("hidden");
      $("auth-denied-msg").textContent = `الحساب (${user.email}) غير مصرح له بالدخول إلى لوحة الإدارة.`;
      return;
    }

    state.user = user;
    state.role = resolved.role;
    state.perms = resolved.perms;

    $("current-user-name").textContent = user.displayName || user.email.split("@")[0];
    $("current-user-role").textContent =
      resolved.role === "sysadmin" ? "مطور المنصة" : resolved.role === "owner" ? "إدارة الدار" : (resolved.title || "فريق العمل");

    if (user.photoURL) {
      $("current-user-avatar").src = user.photoURL;
      $("current-user-avatar").classList.remove("hidden");
    } else {
      $("current-user-avatar").classList.add("hidden");
    }

    $("auth-gate").classList.add("hidden");
    $("admin-shell").classList.remove("hidden");
    applyPermissionsUI();

    await loadAllAdminData();
    if (state.role === "sysadmin") checkBridgeHealth(false);
  });
}

bindEvents();
initAuth();
