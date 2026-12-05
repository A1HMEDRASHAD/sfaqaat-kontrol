/* ==========================================================================
   دار صفقات كتابية — المحرك السيادي المحدّث للوحة التحكم (safaqat-admin)
   الجزء 1 من 2:
   - Firebase v10 + جسر Cloudflare R2 + محرك الربط المرن الفوري مع تطبيق «ص»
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

// إحداثيات بوابة الربط السحابي مع تطبيق «ص» (تعمل فقط عند تفعيل الربط وإدخال مفتاح API)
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

  const res = await fetch(`${state.bridgeUrl.replace(/\/+$/, "")}/upload`, {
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
    await fetch(`${state.bridgeUrl.replace(/\/+$/, "")}/delete`, {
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
  const baseUrl = state.bridgeUrl.replace(/\/+$/, "");

  if (dot) dot.className = "status-dot dot-busy";
  if (label) label.textContent = "جاري الفحص...";
  if ($("diag-sitemap-link")) $("diag-sitemap-link").href = `${baseUrl}/sitemap.xml`;

  try {
    const res = await fetch(`${baseUrl}/health`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    const ok = res.ok && data.ok !== false;
    const r2Ok = data.r2Connected !== false && data.bucketBound !== false;

    if (ok) {
      if (dot) dot.className = "status-dot dot-ok";
      if (label) label.textContent = "الجسر متصل";
      if (diagStatus) diagStatus.textContent = "متصل ويعمل بكفاءة ✓";
      if (diagR2) diagR2.textContent = r2Ok ? "حاوية R2 مربوطة وجاهزة ✓" : "تحقق من ربط SAFAQAT_BUCKET";
      if (showNotify) showToast("الجسر السحابي متصل", "الاتصال بـ Cloudflare Worker وحاوية R2 سليم.", "success");
    } else {
      throw new Error(data.error || "استجابة غير صالحة");
    }
  } catch (err) {
    if (dot) dot.className = "status-dot dot-err";
    if (label) label.textContent = "انقطاع الجسر";
    if (diagStatus) diagStatus.textContent = `تعذّر الاتصال (${err.message})`;
    if (diagR2) diagR2.textContent = "غير معروف";
    if (showNotify) showToast("خلل في الجسر السحابي", err.message, "error");
  }
}

/* ==========================================================================
   7. محرك الربط والمزامنة الفورية مع تطبيق «ص» (saad-app01)
   - مرن بالكامل: يعمل عند تفعيل الربط ويتوقف فوراً عند فصل المفتاح
   - يدفع الكتب الرقمية والمجانية، يحذفها، ويزامن الاشتراكات لحظياً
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
  const bridge = state.bridgeUrl.replace(/\/+$/, "");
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
  if (bookData.itemKind === "accessory") return { skipped: true };

  // إذا كان الكتاب غير رقمي أو محذوفاً أو مسودة، نحذفه من تطبيق ص ليظل الكتالوج نظيفاً
  if (!bookData.digitalAvailable || bookData.trashed === true || bookData.published === false) {
    return deleteBookFromSaad(bookId);
  }

  const pid = state.saadConfig.partnerId;
  const saadDocId = `${pid}_${bookId}`;
  const keyOrUrl = String(bookData.epubKey || bookData.epubUrl || "").toLowerCase();
  const format = keyOrUrl.endsWith(".epub") ? "epub" : "pdf";

  const writes = [
    buildSaadAuthWrite(),
    buildSaadPartnerConnectedWrite(),
    {
      update: {
        name: `${SAAD_DOC_BASE}/books/${saadDocId}`,
        fields: {
          partnerId: { stringValue: pid },
          title: { stringValue: String(bookData.title || "") },
          authorName: { stringValue: String(bookData.authorName || "") },
          category: { stringValue: String(bookData.sectionName || bookData.subsection || "") },
          format: { stringValue: format },
          coverUrl: { stringValue: String(bookData.coverUrl || "") },
          summary: { stringValue: String(bookData.summary || "") },
          fileUrl: { stringValue: String(bookData.epubUrl || "") },
          externalId: { stringValue: String(bookData.epubKey || bookId) },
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
  return { synced: true };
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
  setBtnLoading(btn, true, "جاري المزامنة مع ص...");

  try {
    // 1. التحقق وتفعيل حالة «تم الربط» في لوحة ص
    await commitToSaad([buildSaadAuthWrite(), buildSaadPartnerConnectedWrite()]);

    let syncedBooks = 0;
    let syncedSubs = 0;

    if (state.saadConfig.autoSyncBooks !== false) {
      const digitalBooks = state.products.filter(
        (p) => p.trashed !== true && p.published !== false && p.digitalAvailable === true && !isProductAccessory(p)
      );
      for (const b of digitalBooks) {
        await syncBookToSaad(b.id, b);
        syncedBooks += 1;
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
    showToast("تمت المزامنة مع تطبيق «ص» ✓", `تمت مزامنة ${syncedBooks} كتاب رقمي و ${syncedSubs} اشتراك، وتحوّلت حالتك في ص إلى «تم الربط».`, "success", 5200);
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
          tags.push(`<span class="pill-tag pill-info">${p.freeRead ? "رقمي مجاني في ص" : "اشتراك في ص"}</span>`);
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
