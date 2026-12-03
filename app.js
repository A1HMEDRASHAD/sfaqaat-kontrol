/* ==========================================================================
   دار صفقات كتابية — المحرك السيادي النهائي للوحة التحكم (safaqat-admin)
   Firebase v10 (Auth + Firestore) + Cloudflare R2 Bridge
   + إدارة نقاط التوزيع والمكتبات (أين تتوفر كتبنا؟) + بانر الفعاليات 3D
   + نظام الرفوف وشارة «جديد» الذكية + الصور التعريفية الثلاث + إنشاء مؤلف مدمج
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
   1. الإعدادات التأسيسية، الصلاحيات، والقيم الافتراضية الموحدة مع المتجر
   ========================================================================== */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAI6_5EC1Z5dRZ0TKAhOv038KrvmjQyogI",
  authDomain: "safaqat-kitabiya.firebaseapp.com",
  projectId: "safaqat-kitabiya",
  storageBucket: "safaqat-kitabiya.firebasestorage.app"
};

const DEFAULT_BRIDGE_URL = "https://safaqat-bridge.a1hmedrashad.workers.dev";
const TRASH_RETENTION_DAYS = 30;

// بريدا المطور المخفي الاحتياطيان (تُدمج تلقائياً مع المسجل في قاعدة البيانات settings/access)
const FALLBACK_SYSADMINS = [
  "a1hmedrashad@gmail.com",
  "rawi.shamal.pro@gmail.com"
];
const FALLBACK_OWNER_EMAIL = "safaqatkitabiya@gmail.com";

const DEFAULT_FEATURES = {
  whatsappCheckout: true,
  directPayment: false,
  cod: false,
  digitalBooks: false
};

/* الهوية الافتراضية الحمراء الداكنة الملكية (قابلة للتعديل الكامل) */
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
  { key: "events3d", title: "بانر الفعاليات ثلاثي الأبعاد (3D Carousel)", desc: "عارض فضائي 3D تفاعلي في أعلى الصفحة الرئيسية يدور تلقائياً وباللمس للفعاليات المنشورة" },
  { key: "hero", title: "الافتتاحية والعمل البارز (Hero)", desc: "البانر الأدبي في أعلى الرئيسية — عطّله لتفتح الصفحة مباشرة على الرفوف أو الفعاليات" },
  { key: "sections", title: "شريط الأقسام السريع", desc: "أزرار التنقل السريع لأقسام الدار وتصنيفاتها" },
  { key: "latest", title: "أحدث الإصدارات (رفوف المكتبة)", desc: "عرض أحدث الكتب والأعمال على رفوف المكتبة الفاخرة أو الشبكة" },
  { key: "featured", title: "مختارات الدار (المميزة)", desc: "الكتب المعلّمة بوسم «ضمن مختارات الدار»" },
  { key: "forYou", title: "مختارة لاهتماماتك", desc: "اقتراحات ذكية تتغير حسب ما يحفظه أو يتصفحه القارئ" },
  { key: "authors", title: "مؤلفو الدار (بطاقات أفقية)", desc: "شريط تعريفي بكتّاب ومؤلفي الدار" },
  { key: "events", title: "الفعاليات والمعارض (البطاقات الكلاسيكية)", desc: "بطاقات المعارض وحفلات التوقيع أسفل الرئيسية" },
  { key: "digitalPromo", title: "بانر المكتبة الرقمية", desc: "يظهر تلقائياً فقط عند تفعيل مفتاح المكتبة الرقمية" }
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
    latest: true,
    featured: true,
    forYou: true,
    authors: true,
    events: true,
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
    title: "محرر محتوى وكتالوج",
    perms: ["catalog", "authors", "events", "bookstores"],
    note: "مناسب لرفع إصدارات الدار، إضافة المؤلفين، إدارة نقاط التوزيع، ونشر أخبار المعارض والفعاليات."
  },
  shipping: {
    title: "منسق طلبات وشحن",
    perms: ["orders", "tickets", "bookstores"],
    note: "مناسب لمراجعة الفواتير ومواقع التوصيل والتنسيق مع شركات الشحن ونقاط التوزيع."
  },
  supervisor: {
    title: "مشرف تشغيل شامل",
    perms: ["catalog", "authors", "orders", "tickets", "reviews", "events", "bookstores"],
    note: "يمتلك جميع الصلاحيات التشغيلية اليومية دون تعديل الهوية أو الكوبونات أو إعدادات المطور."
  }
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
  role: null, // 'sysadmin' | 'owner' | 'staff'
  perms: new Set(),
  ownerEmail: FALLBACK_OWNER_EMAIL,
  sysadminEmails: [...FALLBACK_SYSADMINS],
  bridgeUrl: DEFAULT_BRIDGE_URL,
  store: {},
  draftLayout: structuredClone(DEFAULT_LAYOUT),
  sections: [],
  products: [],
  authors: [],
  bookstores: [],
  subscriptions: [],
  coupons: [],
  plans: [],
  orders: [],
  tickets: [],
  reviews: [],
  events: [],
  users: [],
  pages: [],
  staff: [],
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

function getCurrency() {
  return state.store?.currency || "ر.س";
}

function formatPrice(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n <= 0) return "مجاني";
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${getCurrency()}`;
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
   4. الصلاحيات وعزل استوديو المطور والمفاتيح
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

function applyFeatureFlagsUI() {
  const digitalOn = isDigitalEnabled();
  $$('[data-feature="digital"]').forEach((el) => {
    el.classList.toggle("hidden", !digitalOn);
  });

  if ($("nav-label-subs")) {
    $("nav-label-subs").textContent = digitalOn ? "العروض والاشتراكات" : "الكوبونات والعروض";
  }

  if (!digitalOn) {
    const activeSubsTab = document.querySelector("#view-subs .subtab.active");
    if (activeSubsTab && activeSubsTab.dataset.feature === "digital") {
      activateSubtab("view-subs", "coupons");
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
  const tagline = s.tagline || "إدارة هادئة ومنظمة لإصدارات الدار، الطلبات، نقاط التوزيع، والمؤلفين.";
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
  applyFeatureFlagsUI();
}

/* ==========================================================================
   5. النوافذ المنبثقة (Modals) والتأكيد الأمني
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
   6. الجسر السحابي Cloudflare Worker + R2 (رفع وحذف وفحص)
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
      if (showNotify) showToast("الجسر السحابي متصل", "الاتصال بـ Cloudflare Worker وحاوية R2 سليم 100%.", "success");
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
   7. المصادقة وتحديد الصلاحيات + جلب كامل بيانات اللوحة (شاملاً bookstores)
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
  const dbOwner = normalizeEmail(access.ownerEmail || internal.ownerEmail || FALLBACK_OWNER_EMAIL);
  state.ownerEmail = dbOwner || FALLBACK_OWNER_EMAIL;

  const dbSysadmins = [
    ...(Array.isArray(access.sysadminEmails) ? access.sysadminEmails : []),
    ...(Array.isArray(access.sysadmins) ? access.sysadmins : []),
    ...(Array.isArray(internal.sysadminEmails) ? internal.sysadminEmails : []),
    ...FALLBACK_SYSADMINS
  ].map(normalizeEmail).filter(Boolean);

  state.sysadminEmails = Array.from(new Set(dbSysadmins));

  if (state.sysadminEmails.includes(email)) {
    return { role: "sysadmin", perms: new Set(["all"]) };
  }

  if (email === state.ownerEmail) {
    return { role: "owner", perms: new Set(["owner"]) };
  }

  const staffSnap = await getDoc(doc(db, "staff", email)).catch(() => null);
  if (staffSnap?.exists()) {
    const st = staffSnap.data();
    if (st.active !== false) {
      const perms = new Set(Array.isArray(st.perms) ? st.perms : []);
      return { role: "staff", perms, title: st.title || "موظف" };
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
    subscriptions,
    coupons,
    plans,
    orders,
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
    safeGetCollection("subscriptions"),
    safeGetCollection("coupons"),
    safeGetCollection("plans"),
    safeGetCollection("orders"),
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
  state.subscriptions = subscriptions.sort((a, b) => (toDateObj(b.updatedAt)?.getTime() || 0) - (toDateObj(a.updatedAt)?.getTime() || 0));
  state.coupons = coupons.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.plans = plans.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  state.orders = orders.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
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
   8. العرض الشامل للأقسام (Renderers)
   ========================================================================== */

function renderAllViews() {
  renderOverview();
  populateProductSectionFilters();
  renderProducts();
  renderAuthors();
  renderSections();
  renderTrash();
  renderSubscriptions();
  renderCoupons();
  renderPlans();
  renderOrders();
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
  const visAuthors = state.authors.filter((a) => a.visible !== false);
  const visStores = state.bookstores.filter((b) => b.visible !== false);
  const activeSubs = state.subscriptions.filter(isSubActive);
  const pendingOrders = state.orders.filter((o) => o.status === "pending");
  const openTickets = state.tickets.filter((t) => t.status === "open");

  $("stat-products").textContent = activeProds.length;
  $("stat-products-sub").textContent = `${pubProds.length} منشور في المتجر`;
  $("stat-authors").textContent = state.authors.length;
  $("stat-authors-sub").textContent = `${visAuthors.length} صفحة ظاهرة`;
  if ($("stat-bookstores")) $("stat-bookstores").textContent = state.bookstores.length;
  if ($("stat-bookstores-sub")) $("stat-bookstores-sub").textContent = `${visStores.length} مكتبة معتمدة ظاهرة`;
  $("stat-subs").textContent = activeSubs.length;
  $("stat-subs-sub").textContent = `من أصل ${state.subscriptions.length} سجل`;
  $("stat-orders").textContent = pendingOrders.length;
  $("stat-tickets-sub").textContent = `${openTickets.length} تذكرة دعم مفتوحة`;

  const opsTotal = pendingOrders.length + openTickets.length;
  const opsBadge = $("nav-badge-ops");
  if (opsBadge) {
    opsBadge.textContent = opsTotal;
    opsBadge.classList.toggle("hidden", opsTotal <= 0);
  }
}

/* --- 8.1 الكتب والمنتجات --- */
function populateProductSectionFilters() {
  const filterSel = $("filter-product-section");
  if (!filterSel) return;
  const current = filterSel.value;
  filterSel.innerHTML = `<option value="">كل الأقسام</option>` +
    state.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("");
  filterSel.value = current;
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
    if (status === "published" && p.published === false) return false;
    if (status === "draft" && p.published !== false) return false;
    if (status === "paper_only" && (p.paperAvailable === false || p.digitalAvailable)) return false;
    if (status === "digital_only" && (p.paperAvailable !== false || !p.digitalAvailable)) return false;
    if (status === "hybrid" && !(p.paperAvailable !== false && p.digitalAvailable)) return false;
    if (q) {
      const hay = `${p.title || ""} ${p.authorName || ""} ${p.sectionName || ""} ${p.subsection || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  grid.innerHTML = list.length
    ? list.map((p) => {
        const coverHtml = p.coverUrl
          ? `<img src="${escapeHtml(p.coverUrl)}" class="item-cover" alt="" loading="lazy">`
          : `<div class="item-cover" style="display:flex;align-items:center;justify-content:center;font-weight:800;color:var(--brand);">${escapeHtml((p.title || "ص").slice(0, 1))}</div>`;
        const effPrice = Number(p.salePrice) > 0 ? p.salePrice : p.price;
        const tags = [];
        tags.push(p.published !== false
          ? `<span class="pill-tag pill-ok">منشور</span>`
          : `<span class="pill-tag pill-warn">مسودة</span>`);
        if (isBookNewAdmin(p)) tags.push(`<span class="pill-tag pill-new">جديد</span>`);
        if (p.featured) tags.push(`<span class="pill-tag pill-accent">مختارات</span>`);
        if (Number(p.sortOrder) > 0) tags.push(`<span class="pill-tag pill-info">مثبّت #${escapeHtml(p.sortOrder)}</span>`);
        if (p.paperAvailable !== false) tags.push(`<span class="pill-tag pill-neutral">${escapeHtml(formatPrice(effPrice))}</span>`);
        if (isDigitalEnabled() && p.digitalAvailable) tags.push(`<span class="pill-tag pill-info">رقمي</span>`);
        if (p.stock !== null && p.stock !== undefined && p.stock !== "" && Number(p.stock) <= 0) {
          tags.push(`<span class="pill-tag pill-danger">نفدت الكمية</span>`);
        }

        return `
          <article class="item-card">
            <div class="item-card-top">
              ${coverHtml}
              <div class="item-body">
                <h4 class="item-title safe-text">${escapeHtml(p.title)}</h4>
                <p class="item-sub safe-text">${escapeHtml(p.authorName || "بدون مؤلف")} · ${escapeHtml(p.sectionName || "غير مصنّف")}</p>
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
    : `<div class="empty-state">
         <p class="empty-state-title">لا توجد أعمال مطابقة</p>
         <p class="empty-state-desc">أضف أول كتاب أو منتج عبر زر «عمل جديد» بالأعلى.</p>
       </div>`;
}

/* --- 8.2 المؤلفون --- */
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

/* --- 8.3 الأقسام الديناميكية --- */
function renderSections() {
  const listEl = $("list-sections");
  if (!listEl) return;

  listEl.innerHTML = state.sections.length
    ? state.sections.map((s) => {
        const subs = Array.isArray(s.subsections) ? s.subsections : [];
        const count = state.products.filter((p) => p.trashed !== true && p.sectionId === s.id).length;
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title safe-text">${escapeHtml(s.name)}</h4>
                <span class="pill-tag pill-neutral">ترتيب #${escapeHtml(s.order || 1)}</span>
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
    : `<div class="empty-state"><p class="empty-state-title">لا توجد أقسام بعد</p><p class="empty-state-desc">أضف قسمك الأول مثل «الروايات والقصص» ليظهر في المتجر.</p></div>`;
}

/* --- 8.4 سلة المحذوفات (مهلة 30 يوماً) --- */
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
        const elapsedDays = Math.floor((Date.now() - trashedDate.getTime()) / 86400000);
        const remaining = Math.max(0, TRASH_RETENTION_DAYS - elapsedDays);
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

/* --- 8.5 الاشتراكات، الكوبونات، والباقات --- */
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

function renderCoupons() {
  const grid = $("list-coupons");
  if (!grid) return;

  grid.innerHTML = state.coupons.length
    ? state.coupons.map((c) => {
        const desc = c.type === "percent"
          ? `خصم ${c.value}%`
          : c.type === "fixed"
            ? `خصم ${formatPrice(c.value)}`
            : `هدية اشتراك ${c.subDays || 30} يوماً`;
        const usedBy = Array.isArray(c.usedBy) ? c.usedBy : [];
        return `
          <article class="item-card">
            <div class="item-body">
              <div class="row-head">
                <h4 class="item-title" dir="ltr">${escapeHtml(c.code || c.id)}</h4>
                <span class="pill-tag ${c.active !== false ? "pill-ok" : "pill-danger"}">${c.active !== false ? "فعّال" : "متوقف"}</span>
              </div>
              <p class="item-sub">${escapeHtml(desc)} · استُخدم ${c.usedCount || 0} / ${c.maxUses || 1}</p>
              ${c.expiresAt ? `<div class="row-meta">ينتهي: ${escapeHtml(formatDateAr(c.expiresAt))}</div>` : ""}
              ${usedBy.length ? `<div class="row-meta">آخر مستخدم: ${escapeHtml(usedBy[usedBy.length - 1])}</div>` : ""}
            </div>
            <div class="item-actions">
              <button type="button" class="btn btn-soft btn-xs" data-edit-coupon="${escapeHtml(c.id)}">تعديل</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-coupon="${escapeHtml(c.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا توجد كوبونات خصم بعد</p></div>`;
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
    : `<div class="empty-state"><p class="empty-state-title">لا توجد باقات اشتراك</p></div>`;
}

/* --- 8.6 الطلبات، التذاكر، التقييمات والاقتباسات، الفعاليات، نقاط التوزيع، القراء --- */
const ORDER_STATUS_META = {
  pending: { label: "بانتظار المراجعة", cls: "pill-warn" },
  processing: { label: "قيد التجهيز / الشحن", cls: "pill-info" },
  completed: { label: "مكتمل / معتمد", cls: "pill-ok" },
  rejected: { label: "مرفوض / ملغي", cls: "pill-danger" }
};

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
        return `
          <article class="row-card">
            <div class="row-main">
              <div class="row-head">
                <h4 class="row-title">فاتورة #${escapeHtml(o.invoiceNo || o.id.slice(0, 8))}</h4>
                <span class="pill-tag ${meta.cls}">${meta.label}</span>
                <span class="pill-tag pill-neutral">${typeLabel}</span>
                <span class="pill-tag pill-accent">${escapeHtml(formatPrice(o.total))}</span>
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

/* --- نقاط التوزيع والمكتبات (أين تتوفر كتبنا؟) --- */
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
                  <span class="pill-tag ${b.visible !== false ? "pill-ok" : "pill-warn"}">${b.visible !== false ? "ظاهرة للقراء" : "مخفية"}</span>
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
    : `<div class="empty-state">
         <span class="ms-icon" style="font-size:40px;color:var(--brand);opacity:.5;margin-bottom:6px;">storefront</span>
         <p class="empty-state-title">لا توجد نقاط توزيع مضافة بعد</p>
         <p class="empty-state-desc">أضف المكتبات التي تتوفر فيها كتب الدار لتظهر للقراء في قسم «أين تتوفر كتبنا؟».</p>
       </div>`;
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
            <button type="button" class="btn btn-soft btn-xs" data-toggle-review-restrict="${escapeHtml(u.id)}">
              ${u.reviewRestricted ? "فك تقييد التقييم" : "تقييد التقييم"}
            </button>
            <button type="button" class="btn ${u.banned ? "btn-success" : "btn-danger"} btn-xs" data-toggle-ban="${escapeHtml(u.id)}">
              ${u.banned ? "رفع الحظر" : "حظر الحساب"}
            </button>
          </div>
        </article>`).join("")
    : `<div class="empty-state"><p class="empty-state-title">لا يوجد قراء مسجلون بعد</p></div>`;
}

/* --- 8.7 الصفحات التعريفية وفريق العمل --- */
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
    : `<div class="empty-state"><p class="empty-state-title">لا توجد صفحات بعد</p><p class="empty-state-desc">اضغط «إنشاء الصفحات الأساسية تلقائياً» لتجهيز من نحن والخصوصية والشحن بضغطة زر.</p></div>`;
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

/* ==========================================================================
   9. استوديو المطور: محرك التخطيط وترتيب الكتل + الصور الثلاث + الألوان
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
  state.draftLayout = structuredClone(layout);

  // 1. الهوية والتواصل والشحن
  $("set-store-name").value = s.storeName || "دار صفقات كتابية";
  $("set-hero-title").value = s.heroTitle || "";
  $("set-store-tagline").value = s.tagline || "";
  $("set-logo-url").value = s.logoUrl || "";
  $("set-logo-key").value = s.logoKey || "";
  setPreviewImage("preview-store-logo", "preview-store-logo-empty", s.logoUrl);

  $("set-currency").value = s.currency || "ر.س";
  $("set-whatsapp").value = s.whatsapp || "";
  $("set-contact-email").value = s.contactEmail || "";
  $("set-shipping-fee").value = s.shippingFee ?? "";
  $("set-free-shipping-min").value = s.freeShippingMin ?? "";
  $("set-app-download-url").value = s.appDownloadUrl || "";
  $("set-social-instagram").value = s.social?.instagram || "";
  $("set-social-x").value = s.social?.x || "";
  $("set-social-facebook").value = s.social?.facebook || "";

  // 2. تخطيط الواجهة والكتل وحجم الشعار ونظام الرفوف وشارة جديد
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

  // 3. مفاتيح التشغيل وبوابات الدفع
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

  // 4. الصور التعريفية الثلاث + SEO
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

  // 5. استوديو الألوان
  hydrateThemeInputs(t);

  // 6. المصطلحات الحية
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

  // 7. البنية السحابية والملكية
  $("int-bridge-url").value = state.bridgeUrl;
  $("sys-owner-email").value = state.ownerEmail;
}

function hydrateThemeInputs(t) {
  const map = {
    "thm-brand": t.brand,
    "thm-accent": t.accent,
    "thm-ink": t.ink,
    "thm-ink-sec": t.inkSec,
    "thm-bg": t.bg,
    "thm-bg-alt": t.bgAlt,
    "thm-orb1": t.orb1,
    "thm-orb2": t.orb2,
    "thm-orb3": t.orb3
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
  if ($("diag-active-modes")) {
    $("diag-active-modes").textContent = modes.length ? modes.join(" · ") : "واتساب";
  }
}

/* ==========================================================================
   10. إدارة نافذة إضافة الكتاب + إنشاء مؤلف جديد من داخل نفس النافذة
   ========================================================================== */

function populateProductAuthorSelect(selectedAuthorId = "", searchQuery = "") {
  const sel = $("prod-author");
  if (!sel) return;
  const q = String(searchQuery || "").trim().toLowerCase();
  const filtered = state.authors.filter((a) => !q || String(a.name || "").toLowerCase().includes(q));

  sel.innerHTML = `<option value="">بدون مؤلف (منتج / إكسسوار)</option>` +
    filtered.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join("");

  if (selectedAuthorId && filtered.some((a) => a.id === selectedAuthorId)) {
    sel.value = selectedAuthorId;
  } else if (filtered.length === 1 && q) {
    sel.value = filtered[0].id;
  } else {
    sel.value = "";
  }

  const notFound = $("prod-author-notfound");
  if (notFound) {
    notFound.classList.toggle("hidden", !(q.length >= 2 && filtered.length === 0));
  }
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

function syncProductAvailabilityUI() {
  const paper = $("prod-paper-available").checked;
  const digital = isDigitalEnabled() && $("prod-digital-available").checked;
  $("prod-paper-fields").classList.toggle("hidden", !paper);
  $("prod-digital-group").classList.toggle("hidden", !digital);

  const hint = $("prod-availability-hint");
  if (!paper && !digital) {
    hint.textContent = "تنبيه: يرجى تفعيل خيار واحد على الأقل (ورقي أو رقمي) ليظهر العمل قابلاً للاقتناء.";
  } else if (paper && digital) {
    hint.textContent = "سيظهر العمل كنسخة ورقية للشحن ونسخة رقمية للقراءة السحابية.";
  } else if (digital) {
    hint.textContent = "نسخة رقمية فقط — لا تتطلب شحناً ورقياً.";
  } else {
    hint.textContent = "نسخة ورقية للشحن وتوصيل الطلبات.";
  }
}

function resetInlineAuthorBox() {
  $("inline-author-box").classList.add("hidden");
  $("ia-name").value = "";
  $("ia-email").value = "";
  $("ia-bio").value = "";
  $("ia-photo-url").value = "";
  $("ia-photo-key").value = "";
  $("ia-visible").checked = true;
  $("ia-photo-status").textContent = "اختياري — تُعرض صورته بجانب اسمه في صفحة الكتاب";
  setPreviewImage("preview-ia-photo", "preview-ia-photo-empty", "");
}

function openProductModal(productId = null) {
  const p = productId ? state.products.find((x) => x.id === productId) : null;
  $("form-product").reset();
  resetInlineAuthorBox();

  $("modal-product-title").textContent = p ? `تعديل: ${p.title}` : "إضافة عمل جديد";
  $("prod-id").value = p?.id || "";
  $("prod-title").value = p?.title || "";
  $("prod-slug").value = p?.slug || "";

  const secSel = $("prod-section");
  if (state.sections.length) {
    secSel.innerHTML = state.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("");
    secSel.value = p?.sectionId || state.sections[0].id;
  } else {
    secSel.innerHTML = `<option value="">أضف قسماً أولاً من تبويب الأقسام</option>`;
  }
  populateProductSubsections(secSel.value, p?.subsection || "");

  $("prod-author-search").value = "";
  populateProductAuthorSelect(p?.authorId || "", "");

  $("prod-cover-url").value = p?.coverUrl || "";
  $("prod-cover-key").value = p?.coverKey || "";
  setPreviewImage("preview-prod-cover", "preview-prod-cover-empty", p?.coverUrl || "");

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
  $("label-prod-epub").textContent = p?.epubKey ? "تم رفع ملف الكتاب ✓" : "لم يتم رفع ملف";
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

  syncProductAvailabilityUI();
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
    renderOverview();
    showToast("تم إنشاء المؤلف وربطه", `أصبح «${name}» مسجلاً في قاعدة البيانات ومرتبطاً بهذا الكتاب تلقائياً.`, "success");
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
  if (!title) return showToast("العنوان مطلوب", "أدخل عنوان الكتاب أو المنتج.", "warning");
  if (!sectionId) return showToast("القسم مطلوب", "أضف قسماً رئيسياً أولاً ثم اختره للكتاب.", "warning");

  const sec = state.sections.find((s) => s.id === sectionId);
  const authorId = $("prod-author").value;
  const author = state.authors.find((a) => a.id === authorId);

  const btn = e.target.querySelector('button[type="submit"]');
  setBtnLoading(btn, true, "جاري حفظ العمل...");

  try {
    const id = $("prod-id").value;
    const rawSlug = $("prod-slug").value.trim();
    const tags = $("prod-tags").value.split(/[،,]/).map((x) => x.trim()).filter(Boolean);

    const payload = {
      title,
      slug: rawSlug || slugify(title, "book"),
      sectionId,
      sectionName: sec?.name || "",
      subsection: $("prod-subsection").value || "",
      authorId: author?.id || "",
      authorName: author?.name || "",
      authorEmail: normalizeEmail(author?.email || ""),
      coverUrl: $("prod-cover-url").value.trim(),
      coverKey: $("prod-cover-key").value.trim(),
      published: $("prod-published").checked,
      featured: $("prod-featured").checked,
      paperAvailable: $("prod-paper-available").checked,
      digitalAvailable: isDigitalEnabled() ? $("prod-digital-available").checked : false,
      price: $("prod-price").value !== "" ? Number($("prod-price").value) : 0,
      salePrice: $("prod-sale-price").value !== "" ? Number($("prod-sale-price").value) : null,
      stock: $("prod-stock").value !== "" ? Number($("prod-stock").value) : null,
      sortOrder: $("prod-sort-order").value !== "" ? Number($("prod-sort-order").value) : null,
      freeRead: $("prod-free-read").checked,
      authorFree: $("prod-author-free").checked,
      epubKey: $("prod-epub-key").value.trim(),
      previewUrl: $("prod-preview-url").value.trim(),
      previewKey: $("prod-preview-key").value.trim(),
      summary: $("prod-summary").value.trim(),
      pages: $("prod-pages").value !== "" ? Number($("prod-pages").value) : null,
      year: $("prod-year").value !== "" ? Number($("prod-year").value) : null,
      isbn: $("prod-isbn").value.trim(),
      details: $("prod-details").value.trim(),
      tags,
      seoTitle: $("prod-seo-title").value.trim(),
      seoDesc: $("prod-seo-desc").value.trim(),
      trashed: false,
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(doc(db, "products", id), payload);
      showToast("تم التحديث", `تم تحديث بيانات «${title}» بنجاح.`, "success");
    } else {
      await addDoc(collection(db, "products"), { ...payload, ratingAvg: 0, ratingCount: 0, createdAt: serverTimestamp() });
      showToast("تمت الإضافة", `تمت إضافة «${title}» إلى كتالوج الدار.`, "success");
    }

    closeAllModals();
    await loadAllAdminData();
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(btn, false);
  }
}

/* ==========================================================================
   11. النوافذ الفرعية (نقطة التوزيع، القسم، المؤلف، الاشتراك، الكوبون، الطلب...)
   ========================================================================== */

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
  $("modal-sub-title").textContent = sub ? "تعديل اشتراك قارئ" : "تفعيل اشتراك بالبريد";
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

function syncCouponTypeUI() {
  const type = $("coup-type").value;
  $("coup-value-wrap").classList.toggle("hidden", type === "free_sub");
  $("coup-days-wrap").classList.toggle("hidden", type !== "free_sub");
}

function openCouponModal(id = null) {
  const c = id ? state.coupons.find((x) => x.id === id) : null;
  $("form-coupon").reset();
  $("modal-coupon-title").textContent = c ? `تعديل كوبون: ${c.code || c.id}` : "إنشاء كوبون جديد";
  $("coup-editing").value = c?.id || "";
  $("coup-code").value = c?.code || c?.id || "";
  $("coup-code").readOnly = Boolean(c);
  $("coup-type").value = c?.type || "percent";
  $("coup-value").value = c?.value ?? 15;
  $("coup-sub-days").value = c?.subDays ?? 30;
  $("coup-max-uses").value = c?.maxUses ?? 50;
  $("coup-expires").value = c?.expiresAt ? formatDateInput(c.expiresAt) : "";
  $("coup-scope").value = c?.scope || "products";
  $("coup-note").value = c?.note || "";
  $("coup-active").checked = c ? c.active !== false : true;
  syncCouponTypeUI();
  openModal("modal-coupon");
}

function openPlanModal(id = null) {
  const p = id ? state.plans.find((x) => x.id === id) : null;
  $("form-plan").reset();
  $("modal-plan-title").textContent = p ? `تعديل باقة: ${p.title}` : "باقة اشتراك جديدة";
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

  const itemsHtml = Array.isArray(o.items) && o.items.length
    ? o.items.map((it) => `• ${escapeHtml(it.title)} × ${it.qty || 1} — ${escapeHtml(formatPrice((it.price || 0) * (it.qty || 1)))}`).join("\n")
    : (o.planTitle ? `اشتراك باقة: ${escapeHtml(o.planTitle)} (${o.planDays || 30} يوماً)` : "—");

  const methodNames = { whatsapp: "واتساب الدار", direct: "دفع مباشر / تحويل", cod: "الدفع عند الاستلام" };
  $("order-detail-content").innerHTML = `
    <div class="detail-block">
      <strong>فاتورة #${escapeHtml(o.invoiceNo || o.id.slice(0, 8))}</strong> (${escapeHtml(formatDateAr(o.createdAt, true))})<br>
      العميل: <strong>${escapeHtml(o.userName || "—")}</strong> · الجوال: <strong dir="ltr">${escapeHtml(o.phone || "—")}</strong><br>
      البريد: <span dir="ltr">${escapeHtml(o.userEmail || "—")}</span><br>
      طريقة الدفع: <strong>${escapeHtml(methodNames[o.paymentMethod] || o.paymentMethod || "—")}</strong><br>
      ${o.address ? `العنوان: ${escapeHtml(o.address)}<br>` : ""}
      ${o.couponCode ? `الكوبون: ${escapeHtml(o.couponCode)} (خصم ${escapeHtml(formatPrice(o.discount))})<br>` : ""}
      الإجمالي النهائي: <strong style="color:var(--brand);">${escapeHtml(formatPrice(o.total))}</strong>
    </div>
    <div class="detail-block"><strong>المحتويات:</strong>\n${itemsHtml}</div>
  `;

  const mapUrl = o.locationUrl || o.mapsUrl || o.location?.mapsUrl || "";
  const mapBtn = $("btn-order-map");
  if (mapUrl) {
    mapBtn.href = mapUrl;
    mapBtn.classList.remove("hidden");
  } else {
    mapBtn.classList.add("hidden");
  }

  const custPhone = cleanPhone(o.phone);
  const waBtn = $("btn-order-whatsapp");
  if (custPhone) {
    const waText = `مرحباً ${o.userName || ""}، نتواصل معك من ${state.store?.storeName || "دار صفقات كتابية"} بخصوص طلبك رقم #${o.invoiceNo || ""}`;
    waBtn.href = `https://wa.me/${custPhone}?text=${encodeURIComponent(waText)}`;
    waBtn.classList.remove("hidden");
  } else {
    waBtn.classList.add("hidden");
  }

  const mailBtn = $("btn-order-mailto");
  if (o.userEmail) {
    mailBtn.href = `mailto:${encodeURIComponent(o.userEmail)}?subject=${encodeURIComponent(`تحديث فاتورة #${o.invoiceNo || ""}`)}`;
    mailBtn.classList.remove("hidden");
  } else {
    mailBtn.classList.add("hidden");
  }

  const recWrap = $("order-receipt-wrap");
  if (o.receiptUrl) {
    $("order-receipt-img").src = o.receiptUrl;
    $("order-receipt-link").href = o.receiptUrl;
    recWrap.classList.remove("hidden");
  } else {
    recWrap.classList.add("hidden");
  }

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
  $$('input[name="stf-perm"]').forEach((cb) => {
    cb.checked = perms.has(cb.value);
  });
  openModal("modal-staff");
}

/* ==========================================================================
   12. التنقل بين التبويبات الرئيسية والفرعية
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

/* ==========================================================================
   13. ربط جميع الأحداث، الرفع، والحفظ
   ========================================================================== */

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
  $("btn-auth-switch")?.addEventListener("click", async () => {
    await signOut(auth);
    triggerLogin();
  });
  $("btn-logout")?.addEventListener("click", async () => {
    await signOut(auth);
    showToast("تم تسجيل الخروج", "", "info");
  });

  $("btn-bridge-health")?.addEventListener("click", () => checkBridgeHealth(true));
  $("btn-test-bridge-diag")?.addEventListener("click", () => checkBridgeHealth(true));
  $("btn-test-bridge-settings")?.addEventListener("click", () => {
    const url = $("int-bridge-url").value.trim();
    if (url) state.bridgeUrl = url;
    checkBridgeHealth(true);
  });

  const refreshAll = async () => {
    await loadAllAdminData();
    showToast("تم التحديث", "تمت مزامنة كافة البيانات بنجاح.", "success", 2200);
  };
  $("btn-refresh-all")?.addEventListener("click", refreshAll);
  $("btn-refresh-overview")?.addEventListener("click", refreshAll);

  $$(".nav-pill").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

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
      else if (act === "new-bookstore") openBookstoreModal();
      else if (act === "manual-sub") openSubManualModal();
      else if (act === "new-coupon") openCouponModal();
    });
  });

  $("btn-add-product")?.addEventListener("click", () => openProductModal());
  $("btn-add-author")?.addEventListener("click", () => openAuthorModal());
  $("btn-add-section")?.addEventListener("click", () => openSectionModal());
  $("btn-add-manual-sub")?.addEventListener("click", () => openSubManualModal());
  $("btn-add-coupon")?.addEventListener("click", () => openCouponModal());
  $("btn-add-plan")?.addEventListener("click", () => openPlanModal());
  $("btn-add-event")?.addEventListener("click", () => openEventModal());
  $("btn-add-bookstore")?.addEventListener("click", () => openBookstoreModal());
  $("btn-add-page")?.addEventListener("click", () => openPageModal());
  $("btn-add-staff")?.addEventListener("click", () => openStaffModal());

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
  $("search-bookstores")?.addEventListener("input", renderBookstores);
  $("search-users")?.addEventListener("input", renderUsers);

  $("btn-purge-expired-trash")?.addEventListener("click", async () => {
    const expired = state.products.filter((p) => {
      if (p.trashed !== true) return false;
      const d = toDateObj(p.trashedAt);
      return d && (Date.now() - d.getTime()) >= TRASH_RETENTION_DAYS * 86400000;
    });
    if (!expired.length) return showToast("لا توجد عناصر منتهية", "جميع العناصر في سلة المحذوفات ما زالت ضمن مهلة 30 يوماً.", "info");
    for (const p of expired) {
      await Promise.all([
        deleteFileFromBridge(p.coverKey),
        deleteFileFromBridge(p.epubKey),
        deleteFileFromBridge(p.previewKey),
        deleteDoc(doc(db, "products", p.id))
      ]);
    }
    showToast("تم التنظيف", `تم مسح ${expired.length} عنصر منتهٍ نهائياً.`, "success");
    await loadAllAdminData();
  });

  /* === أحداث نافذة الكتاب وإنشاء المؤلف المدمج === */
  $("prod-section")?.addEventListener("change", (e) => populateProductSubsections(e.target.value));
  $("prod-paper-available")?.addEventListener("change", syncProductAvailabilityUI);
  $("prod-digital-available")?.addEventListener("change", syncProductAvailabilityUI);
  $("prod-cover-url")?.addEventListener("input", (e) => setPreviewImage("preview-prod-cover", "preview-prod-cover-empty", e.target.value));

  $("prod-author-search")?.addEventListener("input", (e) => {
    populateProductAuthorSelect($("prod-author").value, e.target.value);
  });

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
    const q = $("prod-author-search").value.trim();
    $("inline-author-box").classList.remove("hidden");
    $("ia-name").value = q;
    $("ia-name").focus();
  });

  $("btn-cancel-inline-author")?.addEventListener("click", resetInlineAuthorBox);
  $("btn-save-inline-author")?.addEventListener("click", handleSaveInlineAuthor);

  $("ia-file-photo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("ia-photo-status").textContent = "جاري رفع صورة المؤلف...";
    try {
      const res = await uploadFileToBridge(file, "authors");
      $("ia-photo-url").value = res.url;
      $("ia-photo-key").value = res.key;
      setPreviewImage("preview-ia-photo", "preview-ia-photo-empty", res.url);
      $("ia-photo-status").textContent = "تم رفع الصورة ✓";
      showToast("تم الرفع", "أُرفقت صورة المؤلف بنجاح.", "success", 2400);
    } catch (err) {
      $("ia-photo-status").textContent = "فشل الرفع";
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  $("file-prod-cover")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "covers");
      $("prod-cover-url").value = res.url;
      $("prod-cover-key").value = res.key;
      setPreviewImage("preview-prod-cover", "preview-prod-cover-empty", res.url);
      showToast("تم رفع الغلاف", "تم حفظ صورة الغلاف في حاوية R2 بنجاح.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  $("file-prod-epub")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("label-prod-epub").textContent = "جاري رفع ملف الكتاب...";
    try {
      const res = await uploadFileToBridge(file, "books");
      $("prod-epub-key").value = res.key;
      $("label-prod-epub").textContent = `تم الرفع ✓ (${file.name})`;
      showToast("تم رفع الكتاب الرقمي", file.name, "success");
    } catch (err) {
      $("label-prod-epub").textContent = "فشل الرفع";
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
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
    } finally {
      e.target.value = "";
    }
  });

  $("form-product")?.addEventListener("submit", handleSaveProduct);

  /* === رفع شعار نقطة التوزيع / المكتبة وحفظها === */
  $("file-bs-logo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "bookstores");
      $("bs-logo-url").value = res.url;
      $("bs-logo-key").value = res.key;
      setPreviewImage("preview-bs-logo", "preview-bs-logo-empty", res.url);
      showToast("تم رفع شعار المكتبة", "", "success", 2200);
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });
  $("bs-logo-url")?.addEventListener("input", (e) => setPreviewImage("preview-bs-logo", "preview-bs-logo-empty", e.target.value));

  $("form-bookstore")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("bs-id").value;
    const name = $("bs-name").value.trim();
    if (!name) return;

    const btn = e.target.querySelector('button[type="submit"]');
    setBtnLoading(btn, true, "جاري الحفظ...");
    try {
      const payload = {
        name,
        slug: slugify(name, "store"),
        order: Number($("bs-order").value) || 999,
        logoUrl: $("bs-logo-url").value.trim(),
        logoKey: $("bs-logo-key").value.trim(),
        country: $("bs-country").value.trim(),
        region: $("bs-region").value.trim(),
        city: $("bs-city").value.trim(),
        address: $("bs-address").value.trim(),
        mapsUrl: $("bs-maps-url").value.trim(),
        whatsapp: $("bs-whatsapp").value.trim(),
        phone: $("bs-phone").value.trim(),
        website: $("bs-website").value.trim(),
        email: $("bs-email").value.trim(),
        hours: $("bs-hours").value.trim(),
        notes: $("bs-notes").value.trim(),
        visible: $("bs-visible").checked,
        updatedAt: serverTimestamp()
      };

      if (id) await updateDoc(doc(db, "bookstores", id), payload);
      else await addDoc(collection(db, "bookstores"), { ...payload, createdAt: serverTimestamp() });

      closeAllModals();
      showToast("تم حفظ نقطة التوزيع", `أصبحت «${name}» ظاهرة للقراء في قسم «أين تتوفر كتبنا؟».`, "success");
      await loadAllAdminData();
    } catch (err) {
      showToast("تعذّر الحفظ", err.message, "error");
    } finally {
      setBtnLoading(btn, false);
    }
  });

  /* === رفع الصور التعريفية الثلاث (الشعار + الأيقونة المربعة + صورة المشاركة) === */
  const handleLogoUpload = async (file) => {
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "branding");
      $("set-logo-url").value = res.url;
      $("set-logo-key").value = res.key;
      $("dev-logo-url").value = res.url;
      $("dev-logo-key").value = res.key;
      setPreviewImage("preview-store-logo", "preview-store-logo-empty", res.url);
      setPreviewImage("preview-dev-logo", "preview-dev-logo-empty", res.url);
      syncLogoPreviewInLayout(res.url, Number($("lay-logo-height").value) || 48);
      showToast("تم رفع الشعار الرئيسي", "اضغط حفظ لاعتماده في المتجر واللوحة.", "success");
    } catch (err) {
      showToast("فشل رفع الشعار", err.message, "error");
    }
  };

  const handleLogoRemove = () => {
    $("set-logo-url").value = "";
    $("set-logo-key").value = "";
    $("dev-logo-url").value = "";
    $("dev-logo-key").value = "";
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
      $("seo-favicon-url").value = res.url;
      $("seo-favicon-key").value = res.key;
      setPreviewImage("preview-seo-favicon", "preview-seo-favicon-empty", res.url);
      showToast("تم رفع الأيقونة المربعة", "اضغط حفظ لتحديث أيقونة نتائج بحث جوجل والمتصفح.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });
  $("btn-remove-favicon")?.addEventListener("click", () => {
    $("seo-favicon-url").value = "";
    $("seo-favicon-key").value = "";
    setPreviewImage("preview-seo-favicon", "preview-seo-favicon-empty", "");
  });

  $("file-seo-og")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "branding");
      $("seo-og-url").value = res.url;
      $("seo-og-key").value = res.key;
      setPreviewImage("preview-og-image", "preview-og-empty", res.url);
      showToast("تم رفع صورة المشاركة", "اضغط حفظ لاعتماد صورة المعاينة عند مشاركة الروابط.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });
  $("btn-remove-og")?.addEventListener("click", () => {
    $("seo-og-url").value = "";
    $("seo-og-key").value = "";
    setPreviewImage("preview-og-image", "preview-og-empty", "");
  });

  $("file-auth-photo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "authors");
      $("auth-photo-url").value = res.url;
      $("auth-photo-key").value = res.key;
      setPreviewImage("preview-auth-photo", "preview-auth-photo-empty", res.url);
      showToast("تم رفع صورة المؤلف", "", "success", 2200);
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });
  $("auth-photo-url")?.addEventListener("input", (e) => setPreviewImage("preview-auth-photo", "preview-auth-photo-empty", e.target.value));

  $("file-ev-image")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFileToBridge(file, "events");
      $("ev-image-url").value = res.url;
      $("ev-image-key").value = res.key;
      setPreviewImage("preview-ev-img", "preview-ev-empty", res.url);
      showToast("تم رفع صورة الفعالية", "", "success", 2200);
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });
  $("ev-image-url")?.addEventListener("input", (e) => setPreviewImage("preview-ev-img", "preview-ev-empty", e.target.value));

  /* === نماذج الحفظ في استوديو المطور والإعدادات === */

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
    showToast("تمت الاستعادة", "اضغط «حفظ وتطبيق التخطيط» لاعتماد الإعدادات الافتراضية.", "info");
  });

  $("form-dev-layout")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    setBtnLoading(btn, true, "جاري تطبيق التخطيط...");
    try {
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

      await setDoc(doc(db, "settings", "store"), {
        layout: layoutPayload,
        updatedAt: serverTimestamp()
      }, { merge: true });

      state.store.layout = layoutPayload;
      renderProducts();
      showToast("تم حفظ التخطيط", "تطبّقت إعدادات الرفوف وشارة «جديد» وبانر 3D وترتيب الكتل على المتجر فوراً.", "success");
    } catch (err) {
      showToast("خطأ في الحفظ", err.message, "error");
    } finally {
      setBtnLoading(btn, false);
    }
  });

  $("form-branding")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    setBtnLoading(btn, true, "جاري الحفظ...");
    try {
      const payload = {
        storeName: $("set-store-name").value.trim() || "دار صفقات كتابية",
        heroTitle: $("set-hero-title").value.trim(),
        tagline: $("set-store-tagline").value.trim(),
        logoUrl: $("set-logo-url").value.trim(),
        logoKey: $("set-logo-key").value.trim(),
        currency: $("set-currency").value.trim() || "ر.س",
        whatsapp: $("set-whatsapp").value.trim(),
        contactEmail: $("set-contact-email").value.trim(),
        shippingFee: $("set-shipping-fee").value !== "" ? Number($("set-shipping-fee").value) : 0,
        freeShippingMin: $("set-free-shipping-min").value !== "" ? Number($("set-free-shipping-min").value) : 0,
        appDownloadUrl: $("set-app-download-url").value.trim(),
        social: {
          instagram: $("set-social-instagram").value.trim(),
          x: $("set-social-x").value.trim(),
          facebook: $("set-social-facebook").value.trim()
        },
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, "settings", "store"), payload, { merge: true });
      state.store = { ...state.store, ...payload };
      applyBrandingUI();
      showToast("تم حفظ الهوية", "تحدّثت بيانات الدار والشحن في المتجر فوراً.", "success");
    } catch (err) {
      showToast("خطأ في الحفظ", err.message, "error");
    } finally {
      setBtnLoading(btn, false);
    }
  });

  $("form-dev-flags")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    setBtnLoading(btn, true, "جاري الحفظ...");
    try {
      const features = {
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
      applyBrandingUI();
      updateDiagnosticsInfo();
      showToast("تم تحديث مفاتيح التشغيل", "تطبّقت طرق الدفع والميزات على المتجر واللوحة.", "success");
    } catch (err) {
      showToast("خطأ في الحفظ", err.message, "error");
    } finally {
      setBtnLoading(btn, false);
    }
  });

  $("form-seo")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    setBtnLoading(btn, true, "جاري الحفظ...");
    try {
      const payload = {
        logoUrl: $("dev-logo-url").value.trim(),
        logoKey: $("dev-logo-key").value.trim(),
        faviconUrl: $("seo-favicon-url").value.trim(),
        faviconKey: $("seo-favicon-key").value.trim(),
        ogImageUrl: $("seo-og-url").value.trim(),
        ogImageKey: $("seo-og-key").value.trim(),
        siteUrl: $("seo-site-url").value.trim(),
        gscCode: $("seo-gsc-code").value.trim(),
        metaTitle: $("seo-meta-title").value.trim(),
        metaDesc: $("seo-meta-desc").value.trim(),
        keywords: $("seo-keywords").value.trim(),
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, "settings", "store"), payload, { merge: true });
      state.store = { ...state.store, ...payload };
      $("set-logo-url").value = payload.logoUrl;
      $("set-logo-key").value = payload.logoKey;
      setPreviewImage("preview-store-logo", "preview-store-logo-empty", payload.logoUrl);
      applyBrandingUI();
      showToast("تم حفظ الصور و SEO", "تم تحديث الشعار والأيقونة المربعة وصورة المشاركة وبيانات جوجل.", "success");
    } catch (err) {
      showToast("خطأ في الحفظ", err.message, "error");
    } finally {
      setBtnLoading(btn, false);
    }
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

  $("btn-reset-theme")?.addEventListener("click", () => {
    hydrateThemeInputs(DEFAULT_THEME);
    applyThemeUI(DEFAULT_THEME);
  });

  $("form-dev-theme")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    setBtnLoading(btn, true, "جاري الحفظ...");
    try {
      const theme = readThemeFromInputs();
      await setDoc(doc(db, "settings", "store"), { theme, updatedAt: serverTimestamp() }, { merge: true });
      state.store.theme = theme;
      applyThemeUI(theme);
      showToast("تم حفظ الألوان", "انطبقت الألوان الجديدة على المتجر العام ولوحة التحكم.", "success");
    } catch (err) {
      showToast("خطأ في الحفظ", err.message, "error");
    } finally {
      setBtnLoading(btn, false);
    }
  });

  $("form-dev-terms")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    setBtnLoading(btn, true, "جاري الحفظ...");
    try {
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
      showToast("تم حفظ المصطلحات", "تحدّثت كافة النصوص والعبارات الحية في المتجر.", "success");
    } catch (err) {
      showToast("خطأ في الحفظ", err.message, "error");
    } finally {
      setBtnLoading(btn, false);
    }
  });

  $("form-internal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = $("int-bridge-url").value.trim().replace(/\/+$/, "");
    if (!url) return;
    await setDoc(doc(db, "settings", "internal"), { bridgeUrl: url, updatedAt: serverTimestamp() }, { merge: true });
    state.bridgeUrl = url;
    showToast("تم الحفظ", "تم تحديث رابط الجسر السحابي.", "success");
    checkBridgeHealth(false);
  });

  $("form-sysadmin-access")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newOwner = normalizeEmail($("sys-owner-email").value);
    if (!newOwner) return;
    askConfirm("تحديث بريد المالك الرسمي", `سيتم منح الصلاحيات الكاملة لإدارة الدار للبريد: ${newOwner}`, async () => {
      await setDoc(doc(db, "settings", "access"), {
        ownerEmail: newOwner,
        sysadminEmails: state.sysadminEmails,
        updatedAt: serverTimestamp()
      }, { merge: true });
      state.ownerEmail = newOwner;
      showToast("تم تحديث المالك", `المالك المعتمد الآن: ${newOwner}`, "success");
    });
  });

  /* === حفظ النوافذ الفرعية === */

  $("form-section")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("sec-id").value;
    const name = $("sec-name").value.trim();
    const subs = $("sec-subs").value.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
    const payload = {
      name,
      slug: $("sec-slug").value.trim() || slugify(name, "sec"),
      type: $("sec-type").value,
      order: Number($("sec-order").value) || 1,
      subsections: subs,
      visible: $("sec-visible").checked,
      updatedAt: serverTimestamp()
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
      name,
      slug: $("auth-slug").value.trim() || slugify(name, "author"),
      email,
      photoUrl: $("auth-photo-url").value.trim(),
      photoKey: $("auth-photo-key").value.trim(),
      bio: $("auth-bio").value.trim(),
      visible: $("auth-visible").checked,
      freeOwnBooks: $("auth-free-own-books").checked,
      updatedAt: serverTimestamp()
    };
    if (id) await updateDoc(doc(db, "authors", id), payload);
    else await addDoc(collection(db, "authors"), { ...payload, createdAt: serverTimestamp() });

    const reward = $("auth-reward-days").value;
    if (email && reward && reward !== "none") {
      if (reward === "revoke") {
        await setDoc(doc(db, "subscriptions", email), { email, active: false, updatedAt: serverTimestamp() }, { merge: true });
      } else if (reward === "lifetime") {
        await setDoc(doc(db, "subscriptions", email), { email, active: true, lifetime: true, note: `مكافأة مؤلف: ${name}`, updatedAt: serverTimestamp() }, { merge: true });
      } else {
        const days = Number(reward) || 30;
        await setDoc(doc(db, "subscriptions", email), {
          email, active: true, lifetime: false,
          expiresAt: Timestamp.fromDate(new Date(Date.now() + days * 86400000)),
          note: `مكافأة مؤلف (${days} يوماً)`,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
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

    await setDoc(doc(db, "subscriptions", email), {
      email,
      active: $("sub-active").checked,
      lifetime,
      ...(expiresAt ? { expiresAt } : {}),
      note: $("sub-note").value.trim(),
      updatedAt: serverTimestamp()
    }, { merge: true });

    closeAllModals();
    showToast("تم حفظ الاشتراك", email, "success");
    await loadAllAdminData();
  });

  $("coup-type")?.addEventListener("change", syncCouponTypeUI);
  $("btn-gen-coupon-code")?.addEventListener("click", () => {
    const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
    $("coup-code").value = `SQ-${rand}`;
  });

  $("form-coupon")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("coup-code").value.trim().toUpperCase();
    if (!code) return;
    const expStr = $("coup-expires").value;
    const payload = {
      code,
      type: $("coup-type").value,
      value: Number($("coup-value").value) || 0,
      subDays: Number($("coup-sub-days").value) || 30,
      maxUses: Math.max(1, Number($("coup-max-uses").value) || 1),
      scope: $("coup-scope").value,
      note: $("coup-note").value.trim(),
      active: $("coup-active").checked,
      expiresAt: expStr ? Timestamp.fromDate(new Date(`${expStr}T23:59:59`)) : null,
      updatedAt: serverTimestamp()
    };
    const isEditing = Boolean($("coup-editing").value);
    await setDoc(doc(db, "coupons", code), isEditing ? payload : { ...payload, usedCount: 0, usedBy: [], createdAt: serverTimestamp() }, { merge: true });
    closeAllModals();
    showToast("تم حفظ الكوبون", code, "success");
    await loadAllAdminData();
  });

  $("form-plan")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("plan-id").value;
    const features = $("plan-features").value.split("\n").map((x) => x.trim()).filter(Boolean);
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
    if (id) await updateDoc(doc(db, "plans", id), payload);
    else await addDoc(collection(db, "plans"), { ...payload, createdAt: serverTimestamp() });
    closeAllModals();
    showToast("تم حفظ الباقة", payload.title, "success");
    await loadAllAdminData();
  });

  $("btn-copy-shipping")?.addEventListener("click", async () => {
    const o = state.orders.find((x) => x.id === $("ord-id").value);
    if (!o) return;
    const txt = [
      `فاتورة #${o.invoiceNo || ""}`,
      `الاسم: ${o.userName || ""}`,
      `الجوال: ${o.phone || ""}`,
      `العنوان: ${o.address || ""}`,
      `الموقع: ${o.locationUrl || o.mapsUrl || ""}`,
      `الإجمالي: ${formatPrice(o.total)}`
    ].join("\n");
    await navigator.clipboard.writeText(txt).catch(() => {});
    showToast("تم النسخ", "بيانات الشحن والموقع الجغرافي جاهزة للإرسال للمندوب.", "success");
  });

  $("form-order-status")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("ord-id").value;
    await updateDoc(doc(db, "orders", id), {
      status: $("ord-status").value,
      adminNote: $("ord-admin-note").value.trim(),
      updatedAt: serverTimestamp()
    });
    closeAllModals();
    showToast("تم تحديث الطلب", "تحدّثت حالة الفاتورة لدى العميل.", "success");
    await loadAllAdminData();
  });

  $("btn-approve-sub-order")?.addEventListener("click", async () => {
    const o = state.orders.find((x) => x.id === $("ord-id").value);
    if (!o || !o.userEmail) return;
    const email = normalizeEmail(o.userEmail);
    const days = Number(o.planDays) || 30;
    await setDoc(doc(db, "subscriptions", email), {
      email,
      active: true,
      lifetime: false,
      expiresAt: Timestamp.fromDate(new Date(Date.now() + days * 86400000)),
      note: `اعتماد طلب اشتراك #${o.invoiceNo || ""}`,
      updatedAt: serverTimestamp()
    }, { merge: true });
    await updateDoc(doc(db, "orders", o.id), { status: "completed", updatedAt: serverTimestamp() });
    closeAllModals();
    showToast("تم التفعيل", `فُعّل الاشتراك الرقمي للبريد ${email} لمدة ${days} يوماً.`, "success");
    await loadAllAdminData();
  });

  $("btn-del-order")?.addEventListener("click", () => {
    const id = $("ord-id").value;
    askConfirm("حذف الطلب نهائياً", "هل أنت متأكد من حذف هذا السجل؟ لا يمكن التراجع بعد الحذف.", async () => {
      await deleteDoc(doc(db, "orders", id));
      closeAllModals();
      showToast("تم الحذف", "تم حذف الطلب من السجلات.", "info");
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
    showToast("تم إرسال الرد", "سيظهر رد الإدارة للقارئ داخل حسابه.", "success");
    await loadAllAdminData();
  });

  $("form-event")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("ev-id").value;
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
    showToast("تم الإنشاء", "أصبحت الصفحات الأربع الأساسية جاهزة للتعديل.", "success");
    await loadAllAdminData();
  });

  $("form-page")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editing = $("page-editing").value;
    const title = $("page-title").value.trim();
    const slug = editing || $("page-slug").value.trim() || slugify(title, "page");
    await setDoc(doc(db, "pages", slug), {
      title,
      slug,
      content: $("page-content").value.trim(),
      published: $("page-published").checked,
      showInFooter: $("page-footer").checked,
      updatedAt: serverTimestamp()
    }, { merge: true });
    closeAllModals();
    showToast("تم حفظ الصفحة", title, "success");
    await loadAllAdminData();
  });

  $("stf-role-preset")?.addEventListener("change", (e) => {
    const preset = STAFF_PRESETS[e.target.value];
    const box = $("stf-recommendation-box");
    if (!preset) {
      box.classList.add("hidden");
      return;
    }
    $("stf-title").value = preset.title;
    $("stf-rec-title").textContent = preset.title;
    $("stf-rec-text").textContent = preset.note;
    box.classList.remove("hidden");
    $$('input[name="stf-perm"]').forEach((cb) => {
      cb.checked = preset.perms.includes(cb.value);
    });
  });

  $("form-staff")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = normalizeEmail($("stf-email").value);
    if (!email) return;
    const perms = $$('input[name="stf-perm"]:checked').map((cb) => cb.value);
    await setDoc(doc(db, "staff", email), {
      name: $("stf-name").value.trim(),
      email,
      title: $("stf-title").value.trim() || "موظف",
      perms,
      active: $("stf-active").checked,
      updatedAt: serverTimestamp()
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
  $("modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === $("modal-backdrop")) closeAllModals();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllModals();
  });

  // تفويض النقرات لجميع العناصر الديناميكية
  document.addEventListener("click", async (e) => {
    const el = e.target.closest(
      "[data-edit-product],[data-toggle-pub],[data-trash-product],[data-restore-product],[data-purge-product],[data-edit-author],[data-del-author],[data-edit-section],[data-del-section],[data-edit-sub],[data-del-sub],[data-edit-coupon],[data-del-coupon],[data-edit-plan],[data-del-plan],[data-open-order],[data-open-ticket],[data-toggle-review],[data-restrict-reviewer],[data-del-review],[data-edit-event],[data-del-event],[data-edit-bookstore],[data-del-bookstore],[data-toggle-review-restrict],[data-toggle-ban],[data-edit-page],[data-del-page],[data-edit-staff],[data-del-staff]"
    );
    if (!el) return;

    if (el.dataset.editProduct) return openProductModal(el.dataset.editProduct);
    if (el.dataset.togglePub) {
      const p = state.products.find((x) => x.id === el.dataset.togglePub);
      if (!p) return;
      await updateDoc(doc(db, "products", p.id), { published: p.published === false, updatedAt: serverTimestamp() });
      showToast("تم التحديث", p.published === false ? "أصبح العمل منشوراً في المتجر." : "تم تحويل العمل إلى مسودة.", "success");
      return loadAllAdminData();
    }
    if (el.dataset.trashProduct) {
      const p = state.products.find((x) => x.id === el.dataset.trashProduct);
      if (!p) return;
      return askConfirm("نقل إلى سلة المحذوفات", `سيُنقل «${p.title}» إلى سلة المحذوفات لمدة 30 يوماً قبل الحذف النهائي.`, async () => {
        await updateDoc(doc(db, "products", p.id), { trashed: true, published: false, trashedAt: serverTimestamp() });
        showToast("نُقل للمحذوفات", "يمكنك استعادته خلال 30 يوماً.", "info");
        await loadAllAdminData();
      }, "نقل للمحذوفات");
    }
    if (el.dataset.restoreProduct) {
      await updateDoc(doc(db, "products", el.dataset.restoreProduct), { trashed: false, trashedAt: null, updatedAt: serverTimestamp() });
      showToast("تمت الاستعادة", "عاد العمل إلى الكتالوج بنجاح.", "success");
      return loadAllAdminData();
    }
    if (el.dataset.purgeProduct) {
      const p = state.products.find((x) => x.id === el.dataset.purgeProduct);
      if (!p) return;
      return askConfirm("حذف نهائي مع الملفات", `سيُحذف «${p.title}» وكافة ملفاته من حاوية R2 نهائياً دون إمكانية الاسترجاع.`, async () => {
        await Promise.all([
          deleteFileFromBridge(p.coverKey),
          deleteFileFromBridge(p.epubKey),
          deleteFileFromBridge(p.previewKey),
          deleteDoc(doc(db, "products", p.id))
        ]);
        showToast("تم الحذف النهائي", "تم تنظيف السجل والملفات المرتبطة.", "info");
        await loadAllAdminData();
      }, "حذف نهائي");
    }

    if (el.dataset.editAuthor) return openAuthorModal(el.dataset.editAuthor);
    if (el.dataset.delAuthor) {
      const a = state.authors.find((x) => x.id === el.dataset.delAuthor);
      if (!a) return;
      return askConfirm("حذف مؤلف", `هل تريد حذف صفحة المؤلف «${a.name}»؟`, async () => {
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
      return askConfirm("حذف نقطة التوزيع", `هل تريد حذف «${b.name}» من قائمة نقاط التوزيع؟`, async () => {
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
        showToast("تم حذف القسم", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editSub) return openSubManualModal(el.dataset.editSub);
    if (el.dataset.delSub) {
      return askConfirm("حذف اشتراك", "هل تريد حذف سجل هذا الاشتراك؟", async () => {
        await deleteDoc(doc(db, "subscriptions", el.dataset.delSub));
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

    if (el.dataset.editPlan) return openPlanModal(el.dataset.editPlan);
    if (el.dataset.delPlan) {
      return askConfirm("حذف باقة", "هل تريد حذف هذه الباقة؟", async () => {
        await deleteDoc(doc(db, "plans", el.dataset.delPlan));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.openOrder) return openOrderModal(el.dataset.openOrder);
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
      showToast("تم التقييد", "تم تقييد صلاحية التقييم لهذا الحساب.", "warning");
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
      showToast("تم التحديث", u.banned ? "تم رفع الحظر عن الحساب." : "تم حظر الحساب.", "warning");
      return loadAllAdminData();
    }

    if (el.dataset.editPage) return openPageModal(el.dataset.editPage);
    if (el.dataset.delPage) {
      return askConfirm("حذف صفحة", "هل تريد حذف هذه الصفحة التعريفية؟", async () => {
        await deleteDoc(doc(db, "pages", el.dataset.delPage));
        showToast("تم الحذف", "", "info");
        await loadAllAdminData();
      });
    }

    if (el.dataset.editStaff) return openStaffModal(el.dataset.editStaff);
    if (el.dataset.delStaff) {
      return askConfirm("حذف موظف", "سيُزال هذا الموظف وتُلغى صلاحيات دخوله فوراً.", async () => {
        await deleteDoc(doc(db, "staff", el.dataset.delStaff));
        showToast("تمت الإزالة", "", "info");
        await loadAllAdminData();
      });
    }
  });
}

/* ==========================================================================
   14. دورة حياة المصادقة وانطلاق لوحة التحكم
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
