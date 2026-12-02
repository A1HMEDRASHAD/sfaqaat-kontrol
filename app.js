/* ==========================================================================
   دار صفقات كتابية — محرك لوحة الإدارة السيادية (safaqat-admin)
   Firebase v10 (Auth + Firestore) + Cloudflare Worker Bridge (R2 + Sitemap)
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
  confirmResolver: null
};

/* ==========================================================================
   3. أدوات مساعدة عامة (DOM / تنسيق / أمان / Slug)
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
   4. نظام النوافذ المنبثقة والتأكيد الأمني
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
   5. الجسر السحابي (Cloudflare Worker — فحص / رفع / حذف)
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
    // حذف الملف القديم اختياري ولا يعطل حفظ البيانات
  }
}

/* ==========================================================================
   6. نظام الصلاحيات الثلاثي (مطور مخفي / مالك / موظف)
   ========================================================================== */

function isSysAdmin() {
  return state.role === "sysadmin";
}

function isOwnerOrAbove() {
  return state.role === "sysadmin" || state.role === "owner";
}

function hasPerm(permKey) {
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

  // التحقق من ملكية الدار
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

  // التحقق من صلاحية الموظف النشط
  try {
    const staffSnap = await getDoc(doc(db, "staff", lower));
    if (staffSnap.exists() && staffSnap.data().active === true) {
      return { role: "staff", staffDoc: { id: staffSnap.id, ...staffSnap.data() } };
    }
  } catch {
    // غير مخول
  }

  return { role: null, staffDoc: null };
}

function applyRoleVisibility() {
  // العناصر المرتبطة بصلاحية عامة
  $$("[data-perm]").forEach((el) => {
    const req = el.dataset.perm;
    el.classList.toggle("hidden", !hasPerm(req));
  });

  // التبويبات الفرعية للموظف حسب صلاحياته التفصيلية
  const subtabPermMap = {
    products: "catalog",
    authors: "authors",
    sections: "owner_only",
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

  // زر اعتماد الاشتراك الفوري في نافذة الطلبات (للمالك والمطور فقط)
  const approveSubBtn = $("btn-approve-sub-order");
  if (approveSubBtn && !isOwnerOrAbove()) {
    approveSubBtn.classList.add("hidden");
  }

  // قسم نقل الملكية مخفي تماماً عن المالك والموظفين
  const sysForm = $("form-sysadmin-access");
  if (sysForm) {
    sysForm.classList.toggle("hidden", !isSysAdmin());
  }

  // شارة الدور في الشريط العلوي
  const roleBadge = $("current-user-role");
  if (roleBadge) {
    if (state.role === "sysadmin") {
      roleBadge.textContent = "مطور النظام";
      roleBadge.className = "role-badge role-sys";
    } else if (state.role === "owner") {
      roleBadge.textContent = "مالك الدار";
      roleBadge.className = "role-badge";
    } else {
      roleBadge.textContent = state.staffDoc?.title || "موظف";
      roleBadge.className = "role-badge";
    }
  }
}

/* ==========================================================================
   7. الهوية والشعار المفرغ الذكي
   ========================================================================== */

function applyBrandingUI(store = {}) {
  const name = store.storeName || "دار صفقات كتابية";
  const heroTitle = store.heroTitle || name;
  const tagline = store.tagline || "إدارة هادئة ومنظمة لإصدارات الدار، القراء، والاشتراكات.";
  const logoUrl = String(store.logoUrl || "").trim();

  document.title = `لوحة إدارة ${name}`;
  if ($("topbar-store-name")) $("topbar-store-name").textContent = name;
  if ($("hero-store-title")) $("hero-store-title").textContent = heroTitle;
  if ($("hero-store-tagline")) $("hero-store-tagline").textContent = tagline;

  // إظهار الشعار المفرغ وإخفاء النص تلقائياً عند توفره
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

  // تفعيل/تعطيل حركة الخلفية
  document.body.classList.toggle("no-animated-bg", store.animatedBg === false);
}

async function preloadPublicBranding() {
  try {
    const snap = await getDoc(doc(db, "settings", "store"));
    if (snap.exists()) {
      state.store = snap.data();
      applyBrandingUI(state.store);
    }
  } catch {
    // القيم الافتراضية تعمل تلقائياً
  }
}

/* ==========================================================================
   8. تحميل كافة بيانات قاعدة البيانات (Firestore)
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

  state.store = storeSnap && storeSnap.exists() ? storeSnap.data() : state.store || {};
  state.bridgeUrl =
    internalSnap && internalSnap.exists() && internalSnap.data().bridgeUrl
      ? normalizeBridgeUrl(internalSnap.data().bridgeUrl)
      : DEFAULT_BRIDGE_URL;

  state.sections = results[2].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  state.products = results[3].sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.authors = results[4].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));
  state.plans = results[5].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  state.orders = results[6].sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.tickets = results[7].sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.reviews = results[8].sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  state.events = results[9].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  state.pages = results[10].sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "ar"));

  if (isOwnerOrAbove()) {
    // إخفاء حسابي المطورين من قوائم المشتركين والقراء عند غير المطور
    const rawSubs = results[11] || [];
    const rawCoupons = results[12] || [];
    const rawUsers = results[13] || [];
    const rawStaff = results[14] || [];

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

  applyBrandingUI(state.store);
  renderAll();
  checkBridgeHealth(true);

  if (showNotify) {
    showToast("تم التحديث", "جُلبت أحدث بيانات الدار من السحابة بنجاح.", "success");
  }
}

/* ==========================================================================
   9. دوال العرض والتحديث الشامل للواجهات (Renderers)
   ========================================================================== */

function renderAll() {
  renderStats();
  populateProductSectionFilter();
  renderProducts();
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
  fillSeoForm();
  fillSystemForms();
}

function isSubCurrentlyActive(sub) {
  if (!sub || sub.active !== true) return false;
  if (sub.lifetime === true) return true;
  const exp = toDateObj(sub.expiresAt);
  return exp ? exp.getTime() > Date.now() : false;
}

function renderStats() {
  const totalProducts = state.products.length;
  const publishedProducts = state.products.filter((p) => p.published !== false).length;
  const activeSubs = state.subscriptions.filter(isSubCurrentlyActive).length;
  const pendingOrders = state.orders.filter((o) => o.status === "pending").length;
  const openTickets = state.tickets.filter((t) => t.status === "open").length;

  $("stat-products").textContent = totalProducts;
  $("stat-products-sub").textContent = `${publishedProducts} منشور في المتجر`;
  $("stat-authors").textContent = state.authors.length;
  $("stat-authors-sub").textContent = `${state.authors.filter((a) => a.visible !== false).length} صفحة ظاهرة`;
  $("stat-subs").textContent = isOwnerOrAbove() ? activeSubs : "—";
  $("stat-subs-sub").textContent = isOwnerOrAbove()
    ? `من أصل ${state.subscriptions.length} سجل`
    : "لصلاحية المالك فقط";
  $("stat-orders").textContent = pendingOrders;
  $("stat-tickets-sub").textContent = `${openTickets} تذكرة دعم مفتوحة`;

  const opsTotal = pendingOrders + openTickets;
  const badge = $("nav-badge-ops");
  if (badge) {
    badge.textContent = opsTotal;
    badge.classList.toggle("hidden", opsTotal <= 0);
  }
}

/* --- 9.1 الكتب والمنتجات --- */

function populateProductSectionFilter() {
  const select = $("filter-product-section");
  if (!select) return;
  const current = select.value;
  select.innerHTML = `<option value="">كل الأقسام</option>` +
    state.sections.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("");
  select.value = current;
}

function renderProducts() {
  const container = $("list-products");
  if (!container) return;

  const q = String($("search-products")?.value || "").trim().toLowerCase();
  const secFilter = $("filter-product-section")?.value || "";
  const statusFilter = $("filter-product-status")?.value || "";

  const filtered = state.products.filter((p) => {
    if (secFilter && p.sectionId !== secFilter) return false;
    if (statusFilter === "published" && p.published === false) return false;
    if (statusFilter === "draft" && p.published !== false) return false;
    if (statusFilter === "digital" && !p.digitalAvailable) return false;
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

  container.innerHTML = filtered.map((p) => {
    const coverHtml = p.coverUrl
      ? `<img src="${escapeHtml(p.coverUrl)}" class="item-cover" alt="${escapeHtml(p.title)}" loading="lazy">`
      : `<div class="item-cover-placeholder">${escapeHtml((p.title || "ص").slice(0, 1))}</div>`;

    const priceDisplay = p.salePrice && Number(p.salePrice) > 0
      ? `<strong>${escapeHtml(formatPrice(p.salePrice))}</strong> <span style="text-decoration:line-through;opacity:.6;font-size:.8em;">${escapeHtml(formatPrice(p.price))}</span>`
      : `<strong>${escapeHtml(formatPrice(p.price))}</strong>`;

    const tags = [];
    tags.push(p.published !== false
      ? `<span class="pill-tag pill-ok">منشور</span>`
      : `<span class="pill-tag pill-neutral">مسودة</span>`);
    if (p.featured) tags.push(`<span class="pill-tag pill-accent">مميز</span>`);
    if (p.digitalAvailable) tags.push(`<span class="pill-tag pill-info">رقمي</span>`);
    if (p.freeRead) tags.push(`<span class="pill-tag pill-ok">قراءة مجانية</span>`);
    if (p.hasDigitalFile) tags.push(`<span class="pill-tag pill-neutral">ملف مرفوع</span>`);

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
            <button type="button" class="btn btn-danger btn-xs" data-del-product="${escapeHtml(p.id)}">حذف</button>
          </div>
        </div>
      </article>`;
  }).join("");
}

/* --- 9.2 المؤلفون --- */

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

  container.innerHTML = filtered.map((a) => {
    const booksCount = state.products.filter((p) => p.authorId === a.id).length;
    const avatarHtml = a.photoUrl
      ? `<img src="${escapeHtml(a.photoUrl)}" class="item-avatar" alt="${escapeHtml(a.name)}" loading="lazy">`
      : `<div class="item-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:700;color:var(--brand);">${escapeHtml((a.name || "م").slice(0, 1))}</div>`;

    const tags = [
      a.visible !== false
        ? `<span class="pill-tag pill-ok">ظاهر</span>`
        : `<span class="pill-tag pill-neutral">مخفي</span>`,
      `<span class="pill-tag pill-info">${booksCount} أعمال</span>`
    ];
    if (a.freeOwnBooks !== false) {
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
          <span class="item-meta" style="margin:0;">/${escapeHtml(a.slug || a.id)}</span>
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-author="${escapeHtml(a.id)}">تعديل</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-author="${escapeHtml(a.id)}">حذف</button>
          </div>
        </div>
      </article>`;
  }).join("");
}

/* --- 9.3 الأقسام الديناميكية --- */

function renderSections() {
  const container = $("list-sections");
  if (!container) return;

  if (!state.sections.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد أقسام بعد</p>
        <p class="empty-state-desc">أضف أول قسم (مثل: الروايات، الفكر والأدب، إكسسوارات القراءة) ليظهر في المتجر وقائمة الكتب.</p>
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
    const count = state.products.filter((p) => p.sectionId === s.id).length;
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

/* --- 9.4 الاشتراكات والتفعيل اليدوي --- */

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
    const expiryLabel = s.lifetime
      ? "مفتوح مدى الحياة"
      : `ينتهي في: ${formatDateAr(s.expiresAt)}`;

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

/* --- 9.5 الكوبونات --- */

function renderCoupons() {
  const container = $("list-coupons");
  if (!container) return;

  if (!state.coupons.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد كوبونات بعد</p>
        <p class="empty-state-desc">أنشئ كوبونات خصم أو كوبونات اشتراك مجاني 100% للاستخدام مرة واحدة.</p>
      </div>`;
    return;
  }

  const scopeLabels = {
    all: "الكتب والاشتراكات",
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

/* --- 9.6 باقات الاشتراك --- */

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

/* --- 9.7 الطلبات والإيصالات --- */

const ORDER_STATUS_META = {
  pending: { label: "بانتظار المراجعة", cls: "pill-warn" },
  processing: { label: "قيد التجهيز", cls: "pill-info" },
  completed: { label: "مكتمل / معتمد", cls: "pill-ok" },
  rejected: { label: "مرفوض / ملغي", cls: "pill-danger" }
};

function renderOrders() {
  const container = $("list-orders");
  if (!container) return;

  const q = String($("search-orders")?.value || "").trim().toLowerCase();
  const statusFilter = $("filter-orders-status")?.value || "";

  const filtered = state.orders.filter((o) => {
    if (statusFilter && o.status !== statusFilter) return false;
    if (q) {
      const hay = `${o.id} ${o.userName || ""} ${o.userEmail || ""} ${o.phone || ""} ${o.planTitle || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد طلبات مطابقة</p>
        <p class="empty-state-desc">ستظهر هنا طلبات الكتب الورقية وإيصالات الاشتراكات الرقمية فور إرسالها من المتجر.</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered.map((o) => {
    const st = ORDER_STATUS_META[o.status] || ORDER_STATUS_META.pending;
    const isSub = o.type === "subscription" || Boolean(o.planId);
    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(o.userName || o.userEmail || "عميل")}</h4>
            <span class="pill-tag ${st.cls}">${st.label}</span>
            <span class="pill-tag ${isSub ? "pill-accent" : "pill-neutral"}">${isSub ? "طلب اشتراك" : "طلب متجر"}</span>
            ${o.receiptUrl ? `<span class="pill-tag pill-info">إيصال مرفق</span>` : ""}
          </div>
          <p class="row-sub">
            الإجمالي: <strong>${escapeHtml(formatPrice(o.total))}</strong>
            ${o.planTitle ? ` · الباقة: ${escapeHtml(o.planTitle)}` : ""}
            ${Array.isArray(o.items) && o.items.length ? ` · ${o.items.length} عناصر` : ""}
          </p>
          <div class="row-meta">#${escapeHtml(o.id.slice(0, 8))} · ${escapeHtml(formatDateAr(o.createdAt, true))}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-primary btn-xs" data-view-order="${escapeHtml(o.id)}">مراجعة الطلب</button>
        </div>
      </article>`;
  }).join("");
}

/* --- 9.8 تذاكر الدعم الفني --- */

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

/* --- 9.9 التقييمات --- */

function renderReviews() {
  const container = $("list-reviews");
  if (!container) return;

  if (!state.reviews.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا توجد تقييمات بعد</p>
        <p class="empty-state-desc">تقييمات وآراء القراء على الكتب ستظهر هنا للمراجعة.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.reviews.map((r) => {
    const stars = "★".repeat(Math.min(5, Math.max(1, Number(r.rating) || 5)));
    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(r.productTitle || "عمل أدبي")}</h4>
            <span class="pill-tag pill-accent">${stars}</span>
            ${r.hidden ? `<span class="pill-tag pill-neutral">مخفي</span>` : `<span class="pill-tag pill-ok">ظاهر</span>`}
          </div>
          <p class="row-sub">${escapeHtml(r.comment || "بدون تعليق نصي")}</p>
          <div class="row-meta">بواسطة: ${escapeHtml(r.userName || r.userEmail || "قارئ")} · ${escapeHtml(formatDateAr(r.createdAt))}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-ghost btn-xs" data-toggle-review="${escapeHtml(r.id)}">${r.hidden ? "إظهار" : "إخفاء"}</button>
          <button type="button" class="btn btn-danger btn-xs" data-del-review="${escapeHtml(r.id)}">حذف</button>
        </div>
      </article>`;
  }).join("");
}

/* --- 9.10 الفعاليات والأخبار --- */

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

/* --- 9.11 القراء المسجلون --- */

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
        <p class="empty-state-desc">عندما يسجل القراء دخولهم في المتجر أو التطبيق ستظهر حساباتهم هنا.</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered.map((u) => {
    const emailLower = normalizeEmail(u.email);
    const sub = state.subscriptions.find((s) => normalizeEmail(s.id) === emailLower);
    const hasSub = isSubCurrentlyActive(sub);

    return `
      <article class="row-card">
        <div class="row-main">
          <div class="row-head">
            <h4 class="row-title">${escapeHtml(u.name || "قارئ")}</h4>
            ${u.banned ? `<span class="pill-tag pill-danger">محظور</span>` : `<span class="pill-tag pill-ok">نشط</span>`}
            ${hasSub ? `<span class="pill-tag pill-accent">مشترك</span>` : ""}
          </div>
          <p class="row-sub" dir="ltr" style="text-align:right;">${escapeHtml(u.email || "—")}</p>
          <div class="row-meta">انضم في: ${escapeHtml(formatDateAr(u.createdAt))}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-soft btn-xs" data-quick-sub-email="${escapeHtml(emailLower)}">الاشتراك</button>
          <button type="button" class="btn ${u.banned ? "btn-success" : "btn-danger"} btn-xs" data-toggle-ban="${escapeHtml(u.id)}">
            ${u.banned ? "فك الحظر" : "حظر"}
          </button>
        </div>
      </article>`;
  }).join("");
}

/* --- 9.12 الصفحات القابلة للتعديل --- */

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

  container.innerHTML = state.pages.map((pg) => `
    <article class="row-card">
      <div class="row-main">
        <div class="row-head">
          <h4 class="row-title">${escapeHtml(pg.title)}</h4>
          <span class="pill-tag pill-info" dir="ltr">/page/${escapeHtml(pg.id)}</span>
          ${pg.published !== false ? `<span class="pill-tag pill-ok">منشورة</span>` : `<span class="pill-tag pill-neutral">مسودة</span>`}
          ${pg.showInFooter !== false ? `<span class="pill-tag pill-neutral">في التذييل</span>` : ""}
        </div>
        <p class="row-sub">${escapeHtml((pg.content || "").slice(0, 120))}...</p>
      </div>
      <div class="row-actions">
        <button type="button" class="btn btn-soft btn-xs" data-edit-page="${escapeHtml(pg.id)}">تعديل</button>
        <button type="button" class="btn btn-danger btn-xs" data-del-page="${escapeHtml(pg.id)}">حذف</button>
      </div>
    </article>`).join("");
}

/* --- 9.13 الموظفون --- */

const PERM_LABELS = {
  catalog: "الكتب والمنتجات",
  authors: "المؤلفون",
  orders: "الطلبات",
  tickets: "الدعم الفني",
  reviews: "التقييمات",
  events: "الفعاليات"
};

function renderStaff() {
  const container = $("list-staff");
  if (!container) return;

  if (!state.staff.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p class="empty-state-title">لا يوجد موظفون مضافون حالياً</p>
        <p class="empty-state-desc">أضف بريد أي موظف وحدد صلاحياته ليدخل لوحة التحكم بحساب Google الخاص به.</p>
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

/* --- 9.14 تعبئة نماذج الإعدادات --- */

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
  $("set-animated-bg").checked = s.animatedBg !== false;
  $("set-whatsapp").value = s.whatsapp || "";
  $("set-contact-email").value = s.contactEmail || DEFAULT_OWNER_EMAIL;
  $("set-shipping-fee").value = s.shippingFee ?? "";
  $("set-free-shipping-min").value = s.freeShippingMin ?? "";
  $("set-payment-instructions").value = s.paymentInstructions || "";
  $("set-social-instagram").value = s.social?.instagram || "";
  $("set-social-x").value = s.social?.x || "";
  $("set-social-facebook").value = s.social?.facebook || "";
  $("set-app-download-url").value = s.appDownloadUrl || "";
}

function fillSeoForm() {
  const s = state.store || {};
  $("seo-site-url").value = s.siteUrl || "https://safaqatkitabiya.com";
  $("seo-gsc-code").value = s.gscCode || "";
  $("seo-meta-title").value = s.metaTitle || "";
  $("seo-meta-desc").value = s.metaDesc || "";
  $("seo-keywords").value = s.keywords || "";
  $("seo-og-url").value = s.ogImageUrl || "";
  updateImagePreview($("preview-og-image"), $("preview-og-empty"), s.ogImageUrl || "");
}

function fillSystemForms() {
  $("int-bridge-url").value = state.bridgeUrl || DEFAULT_BRIDGE_URL;
  $("sys-owner-email").value = state.ownerEmail || DEFAULT_OWNER_EMAIL;
}

/* ==========================================================================
   10. فتح وتعبئة النوافذ المنبثقة (CRUD Modals)
   ========================================================================== */

/* --- 10.1 نافذة العمل (كتاب / منتج) --- */

function populateProductFormSelects(selectedSectionId = "", selectedSub = "", selectedAuthorId = "") {
  const secSel = $("prod-section");
  const subSel = $("prod-subsection");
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

    // فحص وجود ملف رقمي محمي في digital_assets
    if (prod.hasDigitalFile) {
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
    $("prod-author-free").checked = true;
  }

  openModal("modal-product");
}

/* --- 10.2 نافذة القسم الديناميكي --- */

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

/* --- 10.3 نافذة المؤلف --- */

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
  openModal("modal-author");
}

/* --- 10.4 نافذة التفعيل اليدوي للاشتراك --- */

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

/* --- 10.5 نافذة الكوبون --- */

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
  $("coup-scope").value = c?.scope || "all";
  $("coup-note").value = c?.note || "";
  $("coup-active").checked = c ? c.active !== false : true;
  toggleCouponTypeFields();
  openModal("modal-coupon");
}

/* --- 10.6 نافذة باقة الاشتراك --- */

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

/* --- 10.7 نافذة تفاصيل الطلب --- */

function openOrderModal(orderId) {
  const o = state.orders.find((x) => x.id === orderId);
  if (!o) return;

  $("ord-id").value = o.id;
  $("ord-status").value = o.status || "pending";
  $("ord-admin-note").value = o.adminNote || "";

  const isSub = o.type === "subscription" || Boolean(o.planId);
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
      <div class="detail-item"><span>رقم الطلب</span><strong>#${escapeHtml(o.id.slice(0, 10))}</strong></div>
      <div class="detail-item"><span>التاريخ</span><strong>${escapeHtml(formatDateAr(o.createdAt, true))}</strong></div>
      <div class="detail-item"><span>العميل</span><strong>${escapeHtml(o.userName || "—")}</strong></div>
      <div class="detail-item"><span>البريد الإلكتروني</span><strong dir="ltr">${escapeHtml(o.userEmail || "—")}</strong></div>
      <div class="detail-item"><span>رقم الجوال</span><strong dir="ltr">${escapeHtml(o.phone || "—")}</strong></div>
      <div class="detail-item"><span>الإجمالي</span><strong>${escapeHtml(formatPrice(o.total))}</strong></div>
      ${o.planTitle ? `<div class="detail-item"><span>الباقة المطلوبة</span><strong>${escapeHtml(o.planTitle)} (${escapeHtml(o.planDays || 30)} يوم)</strong></div>` : ""}
      ${o.couponCode ? `<div class="detail-item"><span>كوبون الخصم</span><strong dir="ltr">${escapeHtml(o.couponCode)}</strong></div>` : ""}
    </div>
    ${o.address ? `<div class="detail-block"><strong>عنوان التوصيل:</strong><br>${escapeHtml(o.address)}</div>` : ""}
    ${itemsHtml}
  `;

  const receiptWrap = $("order-receipt-wrap");
  if (o.receiptUrl) {
    $("order-receipt-img").src = o.receiptUrl;
    $("order-receipt-link").href = o.receiptUrl;
    receiptWrap.classList.remove("hidden");
  } else {
    receiptWrap.classList.add("hidden");
  }

  const approveSubBtn = $("btn-approve-sub-order");
  approveSubBtn.classList.toggle("hidden", !(isSub && isOwnerOrAbove() && o.userEmail));

  openModal("modal-order");
}

/* --- 10.8 نافذة تذكرة الدعم الفني --- */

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

/* --- 10.9 نافذة الفعالية --- */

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

/* --- 10.10 نافذة الصفحة القابلة للتعديل --- */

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

/* --- 10.11 نافذة الموظف --- */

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
  $("stf-active").checked = stf ? stf.active !== false : true;

  const perms = Array.isArray(stf?.permissions) ? stf.permissions : ["catalog"];
  $$('input[name="stf-perm"]').forEach((cb) => {
    cb.checked = perms.includes(cb.value);
  });

  openModal("modal-staff");
}

/* ==========================================================================
   11. عمليات الحفظ والحذف في Firestore و R2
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
    // إذا كان للمستخدم اشتراك نشط حالياً نمدّده من تاريخ انتهائه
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
      price: rawPrice === "" ? 0 : Number(rawPrice),
      salePrice: rawSale === "" ? null : Number(rawSale),
      stock: rawStock === "" ? null : Number(rawStock),
      summary: $("prod-summary").value.trim(),
      published: $("prod-published").checked,
      featured: $("prod-featured").checked,
      paperAvailable: $("prod-paper-available").checked,
      digitalAvailable: $("prod-digital-available").checked,
      freeRead: $("prod-free-read").checked,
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

    // مزامنة ملف الكتاب المحمي في digital_assets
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

/* --- حفظ قسم ديناميكي --- */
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

/* --- حفظ مؤلف ومزامنة امتيازاته --- */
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

    // مزامنة بريد الكاتب وحق قراءة كتبه على أعماله الحالية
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

    // تنفيذ مكافأة الاشتراك الكامل للكاتب إذا اختارتها الإدارة
    if (rewardChoice !== "none" && isOwnerOrAbove()) {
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

/* --- حفظ التفعيل اليدوي للاشتراك --- */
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

/* --- تحديث حالة الطلب واعتماد الاشتراك --- */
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

async function handleApproveSubOrder() {
  const id = $("ord-id").value;
  const order = state.orders.find((o) => o.id === id);
  if (!order || !order.userEmail) return;

  const days = Math.max(1, Number(order.planDays) || 30);
  const ok = await confirmAction(
    "اعتماد وتفعيل الاشتراك",
    `سيتم اعتماد الطلب #${order.id.slice(0, 8)} وتفعيل اشتراك ${order.userEmail} فوراً لمدة ${days} يوماً.`,
    "اعتماد وتفعيل الآن"
  );
  if (!ok) return;

  try {
    await grantOrUpdateSubscription(order.userEmail, {
      preset: String(days),
      note: `تفعيل عبر طلب اشتراك #${order.id.slice(0, 8)}`,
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

/* --- حفظ صفحة قابلة للتعديل --- */
async function handlePageSubmit(e) {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const slug = slugify($("page-slug").value, "page");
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
      content: "باستخدامك لمتجر وتطبيق دار صفقات كتابية، فإنك توافق على احترام حقوق الملكية الفكرية لجميع الإصدارات المنشورة، وعدم إعادة نسخ أو توزيع الملفات الرقمية خارج التطبيق."
    },
    {
      slug: "privacy",
      title: "سياسة الخصوصية",
      content: "تلتزم دار صفقات كتابية بحماية بيانات القراء والعملاء، وتُستخدم بيانات الحساب والعنوان فقط لإتمام طلبات الشحن ومزامنة مكتبتك السحابية بأمان."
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

/* --- حفظ إعدادات الهوية والشعار --- */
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
      animatedBg: $("set-animated-bg").checked,
      whatsapp: $("set-whatsapp").value.trim(),
      contactEmail: $("set-contact-email").value.trim(),
      shippingFee: $("set-shipping-fee").value === "" ? 0 : Number($("set-shipping-fee").value),
      freeShippingMin: $("set-free-shipping-min").value === "" ? 0 : Number($("set-free-shipping-min").value),
      paymentInstructions: $("set-payment-instructions").value.trim(),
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
    showToast("تم الحفظ", "تم تحديث هوية المتجر وإعداداته بنجاح.", "success");
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ إعدادات SEO --- */
async function handleSeoSubmit(e) {
  e.preventDefault();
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
      updatedAt: serverTimestamp()
    };

    await setDoc(doc(db, "settings", "store"), payload, { merge: true });
    state.store = { ...state.store, ...payload };
    showToast("تم الحفظ", "تم تحديث إعدادات محركات البحث وعناكب جوجل.", "success");
  } catch (err) {
    showToast("خطأ في الحفظ", err.message, "error");
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

/* --- حفظ رابط الجسر السحابي --- */
async function handleInternalSubmit(e) {
  e.preventDefault();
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

/* --- تحديث بريد المالك الرسمي (للمطور المخفي فقط) --- */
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
   12. ربط أحداث رفع الملفات إلى Cloudflare R2 عبر الجسر
   ========================================================================== */

function bindFileUploads() {
  // 1. شعار الدار المفرغ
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

  $("btn-remove-logo")?.addEventListener("click", () => {
    const oldKey = $("set-logo-key").value;
    if (oldKey) deleteFromBridge(oldKey);
    $("set-logo-url").value = "";
    $("set-logo-key").value = "";
    updateImagePreview($("preview-store-logo"), $("preview-store-logo-empty"), "");
  });

  // 2. صورة المشاركة (SEO OG)
  $("file-seo-og")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    showToast("جاري الرفع", "يتم رفع صورة المشاركة...", "info", 2200);
    try {
      const res = await uploadToBridge(file, "branding");
      $("seo-og-url").value = res.url;
      updateImagePreview($("preview-og-image"), $("preview-og-empty"), res.url);
      showToast("تم الرفع", "اضغط «حفظ إعدادات الفهرسة» لاعتماد الصورة.", "success");
    } catch (err) {
      showToast("فشل الرفع", err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  $("btn-remove-og")?.addEventListener("click", () => {
    $("seo-og-url").value = "";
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

  // 4. ملف الكتاب الرقمي المحمي (EPUB / PDF)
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
      if (oldKey) deleteFromBridge(oldKey);
      showToast("تم رفع الكتاب المحمي", "سيُحفظ الملف في المسار السحابي الآمن فور الضغط على «حفظ العمل».", "success");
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
   13. التنقل بين التبويبات وتفويض النقرات (Event Delegation)
   ========================================================================== */

function switchView(viewName) {
  state.activeView = viewName;
  $$(".nav-pill").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  $$(".view-section").forEach((sec) => sec.classList.toggle("active", sec.id === `view-${viewName}`));

  // التأكد من تفعيل أول تبويب فرعي مسموح به داخل القسم المفتوح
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

  // الإجراءات السريعة في الرئيسية
  $$("[data-quick-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.quickAction;
      if (action === "new-product") openProductModal();
      if (action === "manual-sub") openSubModal();
      if (action === "new-coupon") openCouponModal();
    });
  });

  // فحص الجسر والتحديث
  $("btn-bridge-health")?.addEventListener("click", () => checkBridgeHealth(false));
  $("btn-test-bridge-diag")?.addEventListener("click", () => checkBridgeHealth(false));
  $("btn-test-bridge-settings")?.addEventListener("click", () => {
    state.bridgeUrl = normalizeBridgeUrl($("int-bridge-url").value);
    checkBridgeHealth(false);
  });
  $("btn-refresh-all")?.addEventListener("click", () => loadAllData(true));

  // أزرار الإضافة الرئيسية
  $("btn-add-product")?.addEventListener("click", () => openProductModal());
  $("btn-add-author")?.addEventListener("click", () => openAuthorModal());
  $("btn-add-section")?.addEventListener("click", () => openSectionModal());
  $("btn-add-manual-sub")?.addEventListener("click", () => openSubModal());
  $("btn-add-coupon")?.addEventListener("click", () => openCouponModal());
  $("btn-add-plan")?.addEventListener("click", () => openPlanModal());
  $("btn-add-event")?.addEventListener("click", () => openEventModal());
  $("btn-add-page")?.addEventListener("click", () => openPageModal());
  $("btn-seed-default-pages")?.addEventListener("click", seedDefaultPages);
  $("btn-add-staff")?.addEventListener("click", () => openStaffModal());

  // توليد Slug تلقائي مريح عند الكتابة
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
  $("page-title")?.addEventListener("blur", () => {
    if (!$("page-slug").disabled && !$("page-slug").value.trim() && $("page-title").value.trim()) {
      $("page-slug").value = slugify($("page-title").value, "page");
    }
  });

  // تحديث التصنيفات الفرعية عند تغيير القسم
  $("prod-section")?.addEventListener("change", (e) => {
    updateProductSubsections(e.target.value, "");
  });

  // تفاعلات حقول الاشتراك والكوبونات
  $("sub-preset")?.addEventListener("change", toggleSubDateField);
  $("coup-type")?.addEventListener("change", toggleCouponTypeFields);
  $("btn-gen-coupon-code")?.addEventListener("click", () => {
    $("coup-code").value = randomCouponCode("SAFAQAT");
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
  $("search-users")?.addEventListener("input", renderUsers);

  // ربط النماذج
  $("form-product")?.addEventListener("submit", handleProductSubmit);
  $("form-section")?.addEventListener("submit", handleSectionSubmit);
  $("form-author")?.addEventListener("submit", handleAuthorSubmit);
  $("form-sub-manual")?.addEventListener("submit", handleSubManualSubmit);
  $("form-coupon")?.addEventListener("submit", handleCouponSubmit);
  $("form-plan")?.addEventListener("submit", handlePlanSubmit);
  $("form-order-status")?.addEventListener("submit", handleOrderStatusSubmit);
  $("btn-approve-sub-order")?.addEventListener("click", handleApproveSubOrder);
  $("form-ticket-reply")?.addEventListener("submit", handleTicketReplySubmit);
  $("form-event")?.addEventListener("submit", handleEventSubmit);
  $("form-page")?.addEventListener("submit", handlePageSubmit);
  $("form-staff")?.addEventListener("submit", handleStaffSubmit);
  $("form-branding")?.addEventListener("submit", handleBrandingSubmit);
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

  // تفويض النقرات لأزرار البطاقات والقوائم الديناميكية
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;

    // تعديل / حذف منتج
    if (btn.dataset.editProduct) return openProductModal(btn.dataset.editProduct);
    if (btn.dataset.delProduct) {
      const prod = state.products.find((p) => p.id === btn.dataset.delProduct);
      if (!prod) return;
      const ok = await confirmAction("حذف العمل", `سيتم حذف «${prod.title}» وملفاته المرتبطة نهائياً. هل أنت متأكد؟`, "حذف نهائي");
      if (!ok) return;
      try {
        if (prod.coverKey) deleteFromBridge(prod.coverKey);
        if (prod.previewKey) deleteFromBridge(prod.previewKey);
        const assetSnap = await getDoc(doc(db, "digital_assets", prod.id)).catch(() => null);
        if (assetSnap?.exists()) {
          if (assetSnap.data().fileKey) deleteFromBridge(assetSnap.data().fileKey);
          await deleteDoc(doc(db, "digital_assets", prod.id)).catch(() => {});
        }
        await deleteDoc(doc(db, "products", prod.id));
        showToast("تم الحذف", `تم حذف «${prod.title}».`, "success");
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
      const ok = await confirmAction("حذف المؤلف", `هل تريد حذف صفحة المؤلف «${a.name}»؟`, "حذف");
      if (!ok) return;
      try {
        if (a.photoKey) deleteFromBridge(a.photoKey);
        await deleteDoc(doc(db, "authors", a.id));
        showToast("تم الحذف", "تم حذف المؤلف.", "success");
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
      const ok = await confirmAction("حذف القسم", `هل تريد حذف قسم «${s.name}»؟`, "حذف");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "sections", s.id));
        showToast("تم الحذف", "تم حذف القسم.", "success");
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
      const ok = await confirmAction("إلغاء الاشتراك", `هل تريد حذف سجل اشتراك (${btn.dataset.delSub}) نهائياً؟`, "إلغاء الاشتراك");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "subscriptions", btn.dataset.delSub));
        showToast("تم الإلغاء", "تم حذف سجل الاشتراك.", "success");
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
      const ok = await confirmAction("حذف الكوبون", `هل تريد حذف الكوبون (${btn.dataset.delCoupon})؟`, "حذف");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "coupons", btn.dataset.delCoupon));
        showToast("تم الحذف", "تم حذف الكوبون.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // تعديل / حذف باقة
    if (btn.dataset.editPlan) return openPlanModal(btn.dataset.editPlan);
    if (btn.dataset.delPlan) {
      const ok = await confirmAction("حذف الباقة", "هل تريد حذف باقة الاشتراك هذه؟", "حذف");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "plans", btn.dataset.delPlan));
        showToast("تم الحذف", "تم حذف الباقة.", "success");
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
      const ok = await confirmAction("حذف التذكرة", "هل تريد حذف تذكرة الدعم الفني هذه؟", "حذف");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "tickets", btn.dataset.delTicket));
        showToast("تم الحذف", "تم حذف التذكرة.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // إخفاء / حذف تقييم
    if (btn.dataset.toggleReview) {
      const r = state.reviews.find((x) => x.id === btn.dataset.toggleReview);
      if (!r) return;
      try {
        await updateDoc(doc(db, "reviews", r.id), { hidden: !r.hidden });
        showToast("تم التحديث", r.hidden ? "تم إظهار التقييم." : "تم إخفاء التقييم.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }
    if (btn.dataset.delReview) {
      const ok = await confirmAction("حذف التقييم", "هل تريد حذف هذا التقييم نهائياً؟", "حذف");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "reviews", btn.dataset.delReview));
        showToast("تم الحذف", "تم حذف التقييم.", "success");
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
      const ok = await confirmAction("حذف الفعالية", `هل تريد حذف فعالية «${ev.title}»؟`, "حذف");
      if (!ok) return;
      try {
        if (ev.imageKey) deleteFromBridge(ev.imageKey);
        await deleteDoc(doc(db, "events", ev.id));
        showToast("تم الحذف", "تم حذف الفعالية.", "success");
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
        nextBan ? `هل تريد حظر حساب (${u.email || u.name})؟` : `هل تريد إعادة تفعيل حساب (${u.email || u.name})؟`,
        nextBan ? "تأكيد الحظر" : "فك الحظر"
      );
      if (!ok) return;
      try {
        await updateDoc(doc(db, "users", u.id), { banned: nextBan });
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
      const ok = await confirmAction("حذف الصفحة", "هل تريد حذف هذه الصفحة من الموقع؟", "حذف");
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "pages", btn.dataset.delPage));
        showToast("تم الحذف", "تم حذف الصفحة.", "success");
        await loadAllData();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
      return;
    }

    // تعديل / حذف موظف
    if (btn.dataset.editStaff) return openStaffModal(btn.dataset.editStaff);
    if (btn.dataset.delStaff) {
      const ok = await confirmAction("حذف الموظف", `سيتم سحب صلاحيات (${btn.dataset.delStaff}) وحذفه من الفريق.`, "حذف");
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
   14. دورة حياة المصادقة وتشغيل لوحة التحكم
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

    // بيانات المستخدم في الشريط العلوي
    $("current-user-name").textContent = user.displayName || staffDoc?.name || email.split("@")[0];
    const avatar = $("current-user-avatar");
    if (user.photoURL && avatar) {
      avatar.src = user.photoURL;
      avatar.classList.remove("hidden");
    } else if (avatar) {
      avatar.classList.add("hidden");
    }

    applyRoleVisibility();
    authGate.classList.add("hidden");
    adminShell.classList.remove("hidden");
    switchView("overview");

    await loadAllData(false);
  });
}

/* الانطلاق */
bindEvents();
initAuthLifecycle();
