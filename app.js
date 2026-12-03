/* ==========================================================================
   دار صفقات كتابية — المحرك الكامل للوحة التحكم المركزية الموحدة (safaqat-admin)
   الجزء الأول (1/2):
   - المصادقة والصلاحيات الديناميكية ومفاتيح المطور السيادية (الكشف التدريجي)
   - استوديو الألوان الثمانية الحي + التحكم بالتخطيط + رفع وحذف ملفات R2
   - مؤشر اكتمال بيانات الكتاب المئوي + بصمة الموظف + نوافذ التحقق التحذيرية
   - عرض النظرة العامة، الكتب، البكجات، الكوبونات، المؤلفين، وأتمتة الطلبات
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
  addDoc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  increment,
  serverTimestamp,
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

/* ==========================================================================
   1. الإعدادات التأسيسية والقيم الافتراضية الموحدة
   ========================================================================== */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAI6_5EC1Z5dRZ0TKAhOv038KrvmjQyogI",
  authDomain: "safaqat-kitabiya.firebaseapp.com",
  projectId: "safaqat-kitabiya",
  storageBucket: "safaqat-kitabiya.firebasestorage.app"
};

const DEFAULT_BRIDGE_URL = "https://safaqat-bridge.a1hmedrashad.workers.dev";
const DEFAULT_STORE_URL = "https://safaqatkitabiya.com";
const FALLBACK_SYSADMINS = ["a1hmedrashad@gmail.com", "rawialshamal@gmail.com"];
const FALLBACK_OWNER = "safaqatkitabiya@gmail.com";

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
  glassAlpha: 72,
  animatedBg: true
};

const DEFAULT_LAYOUT = {
  gridCols: 4,
  logoHeight: 40,
  announcementEnabled: false,
  announcementText: "",
  announcementLink: "",
  showAuthors: true,
  showBookstores: true,
  showEvents: true,
  showReviews: true,
  showRawiAssistant: false
};

/* جميع الأنظمة الإدارية الجديدة مغلقة افتراضياً وتُفعّل بضغطة زر من استوديو المطور */
const DEFAULT_FEATURES = {
  erpSystem: false,
  showAuthorFinancials: false,
  subRevenueShare: false,
  teamTasks: false,
  bundlesEnabled: true,
  digitalLibrary: false,
  onlinePayments: false
};

const TAB_TITLES = {
  overview: ["نظرة عامة", "ملخص أداء الدار ونواقص الكتب والعمليات النشطة"],
  tasks: ["مهام الفريق", "إصدار المهام للموظفين ومتابعة تقارير الإنجاز"],
  orders: ["الطلبات والفواتير", "مراجعة الطلبات والاعتماد المؤتمت الآمن"],
  catalog: ["الكتب والأقسام", "رفع سريع للكتب مع إنشاء كاتب فوري ومؤشر الاكتمال"],
  bundles: ["البكجات والعروض الجماعية", "باقات الكتب المخفّضة وتوزيع الأرباح والمخزون بعدالة"],
  coupons: ["الكوبونات الذكية", "كوبونات عامة ومخصصة لكتب محددة بحد كوبونين وحماية السعر"],
  authors: ["المؤلفون", "ملفات الكُتّاب والمحافظ والتقارير الجاهزة عبر واتساب"],
  "erp-finance": ["المحفظة والسجل المالي", "المبيعات الورقية والرقمية والمصروفات والحوالات"],
  "erp-warehouses": ["المستودعات والطبعات", "الجرد الورقي والطبعات الجديدة والنقل المخزني"],
  "erp-archive": ["الأرشيف وملفات الطباعة", "الأغلفة الثلاثة وروابط العقود والطباعة على Drive"],
  events: ["المعارض والفعاليات", "تحكم مستقل بين النشر العام والميزانية الداخلية"],
  bookstores: ["نقاط التوزيع والمكتبات", "الظهور للقراء وإدارة عهدة الأمانة والتصفية"],
  digital: ["المكتبة الرقمية والاشتراكات", "باقات الاشتراك وإدارة المشتركين"],
  reviews: ["تقييمات القراء", "مراجعة آراء القراء مع الإخفاء والإظهار والحذف"],
  tickets: ["التذاكر والدعم", "قراءة الرسائل والرد الرسمي عليها وإغلاقها"],
  pages: ["الصفحات والسياسات", "إدارة الصفحات التعريفية والسياسات العامة"],
  staff: ["الموظفون والصلاحيات", "توزيع الصلاحيات الديناميكية وفحص سجل كل موظف"],
  audit: ["سجل التدقيق والرقابة", "بصمة كل إجراء مالي أو إداري بالاسم والتاريخ"],
  settings: ["الهوية والعملة والشحن", "الإعدادات الموحدة للمتجر واللوحة والتطبيق"],
  "dev-studio": ["استوديو المطور", "الألوان الثمانية، التخطيط، الكشف التدريجي، والبنية"]
};

const fbApp = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(fbApp);
const db = getFirestore(fbApp);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/* ==========================================================================
   2. الحالة المركزية للوحة التحكم (Central State)
   ========================================================================== */

const state = {
  user: null,
  role: "guest", // sysadmin | owner | staff
  perms: [],
  displayName: "",
  accessDoc: {},
  sysadminEmails: [...FALLBACK_SYSADMINS],
  store: {},
  internal: {},
  bridgeUrl: DEFAULT_BRIDGE_URL,
  features: { ...DEFAULT_FEATURES },

  sections: [],
  products: [],
  bundles: [],
  coupons: [],
  authors: [],
  orders: [],
  events: [],
  bookstores: [],
  plans: [],
  subscriptions: [],
  reviews: [],
  tickets: [],
  pages: [],
  staff: [],
  warehouses: [],
  editions: [],
  libraryTransactions: [],
  sales: [],
  expenses: [],
  payouts: [],
  tasks: [],
  notifications: [],
  auditLogs: [],

  activeTab: "overview",
  catFilter: "all",
  ordFilter: "all",
  finRange: "all",
  finFrom: "",
  finTo: "",
  chartType: "bar",
  taskFilter: "open",
  inspectStaffEmail: "",
  inspectStaffName: "",
  salesChart: null,
  calcExpr: "",
  safetyCb: null,
  unsubs: []
};

/* ==========================================================================
   3. أدوات مساعدة عامة + العملة الموحدة + مؤشر اكتمال الكتاب + R2
   ========================================================================== */

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normEmail(e) { return String(e || "").trim().toLowerCase(); }
function normAr(s) {
  return String(s || "").trim().toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ");
}
function todayStr() { return new Date().toISOString().split("T")[0]; }

function toMs(val) {
  if (!val) return 0;
  if (typeof val === "number") return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val.toDate === "function") return val.toDate().getTime();
  if (typeof val.seconds === "number") return val.seconds * 1000;
  const p = Date.parse(val);
  return Number.isNaN(p) ? 0 : p;
}

function fmtDate(val) {
  const ms = toMs(val);
  if (!ms) return "—";
  try { return new Intl.DateTimeFormat("ar-SA", { year: "numeric", month: "short", day: "numeric" }).format(new Date(ms)); }
  catch { return new Date(ms).toISOString().split("T")[0]; }
}

function currencySymbol() { return state.store?.currencySymbol || "ج.م"; }

function formatMoney(n) {
  const num = Number(n) || 0;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currencySymbol()}`;
}

function buildWhatsAppUrl(phone, text = "") {
  let clean = String(phone || "").replace(/[^\d+]/g, "");
  if (!clean) return "";
  if (clean.startsWith("01") && clean.length === 11) clean = `2${clean}`;
  else if (clean.startsWith("05") && clean.length === 10) clean = `966${clean.slice(1)}`;
  else if (clean.startsWith("+")) clean = clean.slice(1);
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

function isAdmin() { return state.role === "sysadmin" || state.role === "owner"; }

function hasPerm(permStr) {
  if (isAdmin()) return true;
  if (!permStr || permStr === "audit_self") return true;
  return String(permStr).split(",").map((s) => s.trim()).some((p) => state.perms.includes(p));
}

function sortDesc(arr) {
  return [...arr].sort((a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0));
}

function showToast(title, msg = "", type = "info", ms = 3600) {
  const box = $("toast-container");
  if (!box) return;
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.innerHTML = `
    <div>
      <div class="toast-title">${esc(title)}</div>
      ${msg ? `<div class="toast-msg">${esc(msg)}</div>` : ""}
    </div>
    <button type="button" class="toast-close">✕</button>`;
  const close = () => el.remove();
  el.querySelector(".toast-close").addEventListener("click", close);
  box.appendChild(el);
  if (ms > 0) setTimeout(close, ms);
}

/* حساب نسبة اكتمال بيانات الكتاب مع خريطة الحقول الناقصة للانتقال المباشر إليها */
function computeBookCompleteness(b = {}) {
  const missing = [];
  const missingFieldIds = [];
  let missingEditorial = false;
  let missingErp = false;
  let score = 0;

  // 1. البيانات الأساسية (40%)
  if (String(b.title || "").trim()) score += 8; else { missing.push("العنوان"); missingFieldIds.push("prod-title"); }
  if (b.sectionId) score += 8; else { missing.push("القسم"); missingFieldIds.push("prod-section"); }
  if (b.authorId || b.authorName) score += 8; else { missing.push("المؤلف"); missingFieldIds.push("prod-author"); }
  if (b.coverUrl) score += 8; else { missing.push("الغلاف الأمامي"); missingFieldIds.push("prod-cover-file"); }
  if (Number(b.price) > 0) score += 8; else { missing.push("السعر"); missingFieldIds.push("prod-price"); }

  // 2. البيانات التحريرية والأغلفة (30%)
  if (String(b.summary || "").trim().length >= 12) score += 6; else { missing.push("النبذة"); missingFieldIds.push("prod-summary"); missingEditorial = true; }
  if (Number(b.pages) > 0) score += 6; else { missing.push("عدد الصفحات"); missingFieldIds.push("prod-pages"); missingEditorial = true; }
  if (String(b.isbn || "").trim()) score += 6; else { missing.push("ISBN"); missingFieldIds.push("prod-isbn"); missingEditorial = true; }
  if (b.backCoverUrl) score += 6; else { missing.push("الغلاف الخلفي 360°"); missingFieldIds.push("prod-back-cover-file"); missingEditorial = true; }
  if (b.spreadCoverUrl) score += 6; else { missing.push("الغلاف المزدوج"); missingFieldIds.push("prod-spread-cover-file"); missingEditorial = true; }

  // 3. بيانات العقد والمستودع (30% — تُحتسب عند تفعيل ERP، وإلا تُعاد معايرة النسبة على 70%)
  if (state.features.erpSystem) {
    if (b.contractDate) score += 6; else { missing.push("تاريخ العقد"); missingFieldIds.push("prod-contract-date"); missingErp = true; }
    if (Number(b.contractMonths) > 0) score += 6; else { missing.push("مدة العقد"); missingFieldIds.push("prod-contract-months"); missingErp = true; }
    if (Number(b.royaltyRate) > 0) score += 6; else { missing.push("نسبة المؤلف"); missingFieldIds.push("prod-royalty"); missingErp = true; }
    if (b.stock !== undefined && b.stock !== "" && b.stock !== null) score += 6; else { missing.push("المخزون الورقي"); missingFieldIds.push("prod-stock"); missingErp = true; }
    if (b.contractDriveUrl || b.printDriveUrl || b.epubKey) score += 6; else { missing.push("ملف العقد أو الطباعة"); missingFieldIds.push("prod-contract-drive"); missingErp = true; }
  } else {
    score = Math.round((score / 70) * 100);
  }

  const pct = Math.min(100, Math.round(score));
  const cls = pct >= 90 ? "comp-high" : pct >= 55 ? "comp-mid" : "comp-low";
  return { pct, missing, missingFieldIds, missingEditorial, missingErp, cls };
}

function getContractStatus(b) {
  if (b.isTerminated) return { label: "عقد مفسوخ", cls: "pill-danger", expiring: true };
  if (!b.contractDate || !b.contractMonths) return { label: "عقد غير موثق", cls: "pill-neutral", expiring: false };
  const end = new Date(b.contractDate);
  end.setMonth(end.getMonth() + Number(b.contractMonths));
  const days = Math.ceil((end.getTime() - Date.now()) / 86400000);
  if (days < 0) return { label: `منتهي منذ ${Math.abs(days)} يوم`, cls: "pill-danger", expiring: true };
  if (days <= 35) return { label: `ينتهي خلال ${days} يوم`, cls: "pill-warn", expiring: true };
  return { label: `ساري (${days} يوم)`, cls: "pill-ok", expiring: false };
}

/* رفع وحذف الملفات على Cloudflare R2 عبر الجسر السحابي */
async function uploadToR2(file, folder = "general") {
  if (!file || !state.user) return null;
  const token = await state.user.getIdToken();
  const fd = new FormData();
  fd.append("file", file);
  fd.append("folder", folder);

  const res = await fetch(`${state.bridgeUrl.replace(/\/+$/, "")}/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: fd
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "فشل رفع الملف إلى Cloudflare R2");
  return data; // { ok, key, url }
}

async function deleteFromR2(key) {
  if (!key || !state.user) return;
  try {
    const token = await state.user.getIdToken();
    await fetch(`${state.bridgeUrl.replace(/\/+$/, "")}/delete`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ key })
    });
  } catch { /* ignore */ }
}

/* توثيق كل إجراء في سجل التدقيق والرقابة */
async function logAudit(action, details, targetId = "") {
  if (!state.user) return;
  try {
    await addDoc(collection(db, "activity_logs"), {
      actorEmail: normEmail(state.user.email),
      actorName: state.displayName || state.user.email,
      actorRole: state.role,
      action,
      details,
      targetId,
      dateString: todayStr(),
      createdAt: serverTimestamp()
    });
  } catch { /* ignore */ }
}

/* ==========================================================================
   4. نافذة التحقق التحذيرية الإلزامية (Safety Confirmation)
   ========================================================================== */

function askSafetyConfirm({ title, desc = "", impacts = [], type = "warn", confirmLabel = "نعم، أتحمل المسؤولية وأنّفذ", onConfirm }) {
  $("sc-title").textContent = title;
  $("sc-desc").textContent = desc;
  const iconWrap = $("sc-icon-wrap");
  iconWrap.className = `safety-icon-wrap ${type === "danger" ? "is-danger" : type === "ok" ? "is-ok" : ""}`;
  $("sc-icon").textContent = type === "danger" ? "gpp_maybe" : type === "ok" ? "verified" : "warning";

  const impBox = $("sc-impacts");
  if (impacts.length) {
    impBox.innerHTML = impacts.map((im) => `
      <div class="impact-row ${im.kind === "pos" ? "impact-pos" : im.kind === "neg" ? "impact-neg" : ""}">
        <span class="ms-icon" style="font-size:17px;">${im.kind === "pos" ? "add_circle" : im.kind === "neg" ? "remove_circle" : "info"}</span>
        <span>${esc(im.text)}</span>
      </div>`).join("");
    impBox.classList.remove("hidden");
  } else {
    impBox.classList.add("hidden");
  }

  const btn = $("btn-sc-confirm");
  btn.textContent = confirmLabel;
  btn.className = `btn ${type === "danger" ? "btn-danger" : type === "ok" ? "btn-success" : "btn-primary"}`;
  state.safetyCb = onConfirm;
  openModal("modal-safety-confirm");
}

/* ==========================================================================
   5. تطبيق استوديو الألوان الثمانية الحي ومفاتيح المطور والصلاحيات
   ========================================================================== */

function applyThemeLive(customTheme = null, customLogoH = null) {
  const t = { ...DEFAULT_THEME, ...(state.store?.theme || {}), ...(customTheme || {}) };
  const root = document.documentElement;
  const alphaNum = Math.min(90, Math.max(40, Number(t.glassAlpha) || 72));
  const logoH = Math.min(64, Math.max(30, Number(customLogoH ?? state.store?.layout?.logoHeight) || 40));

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
  root.style.setProperty("--logo-height", `${logoH}px`);
  document.body.classList.toggle("no-animated-bg", t.animatedBg === false);
}

function applyFeatureFlagsAndPermissions() {
  const f = { ...DEFAULT_FEATURES, ...(state.store?.features || {}) };
  state.features = f;

  // 1. إظهار / إخفاء العناصر حسب مفاتيح المطور السيادية
  $$("[data-feature]").forEach((el) => {
    const key = el.dataset.feature;
    el.classList.toggle("hidden", !f[key]);
  });

  // 2. إظهار / إخفاء العناصر حسب الدور (sysadmin / admin)
  $$("[data-role]").forEach((el) => {
    const req = el.dataset.role;
    if (req === "sysadmin") el.classList.toggle("hidden", state.role !== "sysadmin");
    else if (req === "admin") el.classList.toggle("hidden", !isAdmin());
  });

  // 3. إظهار / إخفاء العناصر حسب صلاحيات الموظف
  $$("[data-perm]").forEach((el) => {
    if (el.classList.contains("hidden")) return;
    if (!hasPerm(el.dataset.perm)) el.classList.add("hidden");
  });

  applyThemeLive();

  const s = state.store || {};
  const name = s.storeName || "دار صفقات كتابية";
  document.title = `لوحة التحكم | ${name}`;
  $("sidebar-store-name").textContent = name;
  $("boot-brand-name").textContent = name;
  $("auth-store-title").textContent = name;
  $("print-brand-name").textContent = name;
  $("print-date-stamp").textContent = `DATE: ${todayStr()}`;
  $("print-domain-stamp").textContent = window.location.hostname;
  $("print-footer-url").textContent = window.location.origin;

  if (s.faviconUrl) $("admin-favicon")?.setAttribute("href", s.faviconUrl);

  const hasLogo = Boolean(s.logoUrl);
  $("sidebar-logo-img").classList.toggle("hidden", !hasLogo);
  $("sidebar-brand-text").classList.toggle("hidden", hasLogo);
  $("auth-logo-img").classList.toggle("hidden", !hasLogo);
  $("auth-logo-fallback").classList.toggle("hidden", hasLogo);
  if (hasLogo) {
    $("sidebar-logo-img").src = s.logoUrl;
    $("auth-logo-img").src = s.logoUrl;
  }

  $("btn-visit-store").href = String(s.storeUrl || s.siteUrl || DEFAULT_STORE_URL).replace(/\/+$/, "");

  // إذا كان التبويب النشط أُخفي للتو، نعود لنظرة عامة
  const activeNav = document.querySelector(`.nav-item[data-tab="${state.activeTab}"]`);
  if (activeNav && activeNav.classList.contains("hidden")) switchTab("overview");
}

/* ==========================================================================
   6. المصادقة وحارس الدخول + الاستماع الحي لكافة الجداول
   ========================================================================== */

function clearListeners() {
  state.unsubs.forEach((u) => { try { u(); } catch { /* ignore */ } });
  state.unsubs = [];
}

async function resolveUserRole(user) {
  const email = normEmail(user.email);
  const [accessSnap, staffSnap] = await Promise.all([
    getDoc(doc(db, "settings", "access")).catch(() => null),
    getDoc(doc(db, "staff", email)).catch(() => null)
  ]);

  const access = accessSnap?.exists() ? accessSnap.data() : {};
  state.accessDoc = access;

  const sysList = Array.from(new Set([
    ...FALLBACK_SYSADMINS,
    ...(Array.isArray(access.sysadminEmails) ? access.sysadminEmails : []),
    ...(Array.isArray(access.sysadmins) ? access.sysadmins : [])
  ].map(normEmail).filter(Boolean)));
  state.sysadminEmails = sysList;

  const ownerEmail = normEmail(access.ownerEmail || FALLBACK_OWNER);

  if (sysList.includes(email)) return { role: "sysadmin", perms: ["all"], name: user.displayName || "المطور" };
  if (email === ownerEmail) return { role: "owner", perms: ["all"], name: user.displayName || "المديرة" };

  if (staffSnap?.exists() && staffSnap.data().active !== false) {
    const sd = staffSnap.data();
    return { role: "staff", perms: Array.isArray(sd.perms) ? sd.perms : [], name: sd.name || user.displayName || email.split("@")[0] };
  }
  return { role: "unauthorized", perms: [], name: "" };
}

function startRealtimeListeners() {
  clearListeners();

  const listen = (colName, cb) => {
    const u = onSnapshot(collection(db, colName), (snap) => {
      cb(sortDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    }, () => {});
    state.unsubs.push(u);
  };

  state.unsubs.push(onSnapshot(doc(db, "settings", "store"), (snap) => {
    if (snap.exists()) {
      state.store = snap.data();
      applyFeatureFlagsAndPermissions();
      populateSettingsForms();
      renderAll();
    }
  }));

  state.unsubs.push(onSnapshot(doc(db, "settings", "internal"), (snap) => {
    if (snap.exists()) {
      state.internal = snap.data();
      if (state.internal.bridgeUrl) state.bridgeUrl = String(state.internal.bridgeUrl).trim().replace(/\/+$/, "");
      populateDevForm();
    }
  }));

  state.unsubs.push(onSnapshot(doc(db, "settings", "access"), (snap) => {
    if (snap.exists()) {
      state.accessDoc = snap.data();
      state.sysadminEmails = Array.from(new Set([
        ...FALLBACK_SYSADMINS,
        ...(Array.isArray(state.accessDoc.sysadminEmails) ? state.accessDoc.sysadminEmails : [])
      ].map(normEmail).filter(Boolean)));
      renderSysadminsList();
    }
  }));

  listen("sections", (d) => { state.sections = d; renderSectionsModalList(); });
  listen("products", (d) => { state.products = d; renderAll(); });
  listen("bundles", (d) => { state.bundles = d; renderBundles(); });
  listen("coupons", (d) => { state.coupons = d; renderCoupons(); });
  listen("authors", (d) => { state.authors = d; renderAuthors(); renderOverview(); updateBadges(); });
  listen("orders", (d) => { state.orders = d; renderOrders(); renderOverview(); updateBadges(); });
  listen("events", (d) => { state.events = d; renderEvents(); });
  listen("bookstores", (d) => { state.bookstores = d; renderBookstores(); });
  listen("plans", (d) => { state.plans = d; renderDigital(); });
  listen("subscriptions", (d) => { state.subscriptions = d; renderDigital(); });
  listen("reviews", (d) => { state.reviews = d; renderReviews(); });
  listen("tickets", (d) => { state.tickets = d; renderTickets(); updateBadges(); });
  listen("pages", (d) => { state.pages = d; renderPages(); });
  listen("staff", (d) => { state.staff = d; renderStaff(); });
  listen("tasks", (d) => { state.tasks = d; renderTasks(); renderOverview(); updateBadges(); });
  listen("notifications", (d) => { state.notifications = d; renderOverview(); updateBadges(); });
  listen("activity_logs", (d) => { state.auditLogs = d; renderAuditLogs(); renderStaff(); });

  listen("warehouses", async (d) => {
    state.warehouses = d;
    if (d.length === 0 && isAdmin()) {
      await addDoc(collection(db, "warehouses"), { name: "المستودع الرئيسي للدار", location: "المقر الرئيسي", isDefault: true, createdAt: serverTimestamp() }).catch(() => {});
    }
    renderWarehouses();
  });
  listen("editions", (d) => { state.editions = d; renderWarehouses(); });
  listen("library_transactions", (d) => { state.libraryTransactions = d; renderBookstores(); renderWarehouses(); });
  listen("sales", (d) => { state.sales = d; renderErpFinance(); renderAuthors(); renderOverview(); });
  listen("expenses", (d) => { state.expenses = d; renderErpFinance(); renderOverview(); });
  listen("payouts", (d) => { state.payouts = d; renderErpFinance(); renderAuthors(); renderOverview(); });
}

function renderAll() {
  updateBadges();
  renderOverview();
  renderCatalog();
  renderBundles();
  renderCoupons();
  renderAuthors();
  renderOrders();
  renderErpFinance();
  renderWarehouses();
  renderArchive();
  renderTasks();
  renderEvents();
  renderBookstores();
  renderDigital();
  renderReviews();
  renderTickets();
  renderPages();
  renderStaff();
  renderAuditLogs();
}

/* ==========================================================================
   7. الحسابات المالية والشارات الذكية
   ========================================================================== */

function computeErpTotals() {
  let rev = 0, paperCopies = 0, digCopies = 0, authorsEarned = 0;
  state.sales.forEach((s) => {
    rev += Number(s.totalAmount || 0);
    authorsEarned += Number(s.authorCut || 0);
    if (s.copyFormat === "digital") digCopies += Number(s.qty || 0);
    else paperCopies += Number(s.qty || 0);
  });
  const paid = state.payouts.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const exp = state.expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const unpaid = Math.max(0, authorsEarned - paid);
  const net = rev - authorsEarned - exp;
  return { rev, paperCopies, digCopies, authorsEarned, paid, unpaid, exp, net };
}

function getMyNotifications() {
  const me = normEmail(state.user?.email);
  return state.notifications.filter((n) => isAdmin() || n.target === "all" || normEmail(n.target) === me);
}

function updateBadges() {
  const activeBooks = state.products.filter((p) => !p.trashed);
  const incompleteCount = activeBooks.filter((b) => computeBookCompleteness(b).pct < 100).length;
  const lowStockCount = activeBooks.filter((b) => b.stock !== undefined && Number(b.stock) <= 15).length;
  const pendingOrders = state.orders.filter((o) => (o.status || "pending") === "pending").length;
  const openTickets = state.tickets.filter((t) => t.status !== "closed").length;
  const authorReqs = state.authors.filter((a) => !!a.pendingNameRequest).length;
  const me = normEmail(state.user?.email);
  const myOpenTasks = state.tasks.filter((t) =>
    t.status !== "done" && (isAdmin() || (Array.isArray(t.assignedTo) && (t.assignedTo.includes(me) || t.assignedTo.includes("all"))))
  ).length;

  const setB = (id, n) => {
    const el = $(id);
    if (!el) return;
    el.textContent = n;
    el.classList.toggle("hidden", n <= 0);
  };

  setB("nav-badge-incomplete", incompleteCount);
  setB("nav-badge-lowstock", lowStockCount);
  setB("nav-badge-orders", pendingOrders);
  setB("nav-badge-tickets", openTickets);
  setB("nav-badge-author-reqs", authorReqs);
  setB("nav-badge-tasks", myOpenTasks);

  const urgentNotifs = getMyNotifications().filter((n) => n.priority === "urgent").length;
  const totalNotifs = incompleteCount + authorReqs + urgentNotifs + (state.features.erpSystem ? lowStockCount : 0) + (state.features.teamTasks ? myOpenTasks : 0);
  setB("topbar-notif-badge", totalNotifs);
}

/* ==========================================================================
   8. عرض: النظرة العامة، الكتب، البكجات، الكوبونات، المؤلفين، الطلبات
   ========================================================================== */

function renderOverview() {
  $("ov-greeting").textContent = `أهلاً بك، ${state.displayName || "فريق الدار"}`;
  const activeBooks = state.products.filter((p) => !p.trashed);
  const incompleteBooks = activeBooks
    .map((b) => ({ book: b, comp: computeBookCompleteness(b) }))
    .filter((x) => x.comp.pct < 100)
    .sort((a, b) => a.comp.pct - b.comp.pct);

  $("kpi-books-count").textContent = activeBooks.length;
  $("kpi-books-incomplete").textContent = `${incompleteBooks.length} تحتاج استكمال بيانات`;

  const pendingOrders = state.orders.filter((o) => (o.status || "pending") === "pending").length;
  $("kpi-pending-orders").textContent = pendingOrders;
  $("kpi-total-orders").textContent = `إجمالي الطلبات: ${state.orders.length}`;

  const totals = computeErpTotals();
  $("kpi-erp-rev").textContent = formatMoney(totals.rev);
  $("kpi-erp-copies").textContent = `${totals.paperCopies} ورقية · ${totals.digCopies} رقمية`;
  $("kpi-erp-net").textContent = formatMoney(totals.net);
  $("kpi-erp-net").className = `kpi-val ${totals.net >= 0 ? "money-pos" : "money-neg"}`;
  $("kpi-erp-unpaid").textContent = `مستحقات المؤلفين: ${formatMoney(totals.unpaid)}`;

  const alerts = [];
  const nameReqs = state.authors.filter((a) => !!a.pendingNameRequest);
  if (nameReqs.length) {
    alerts.push(`<div class="alert-box alert-warn"><span class="ms-icon">manage_accounts</span><span>يوجد (${nameReqs.length}) طلب مراجعة لتغيير اسم مؤلف بانتظار موافقة الإدارة.</span><button type="button" class="btn btn-soft btn-xs" style="margin-right:auto;" data-jump-tab="authors">مراجعة</button></div>`);
  }
  if (state.features.erpSystem) {
    const lowStock = activeBooks.filter((b) => b.stock !== undefined && Number(b.stock) <= 15);
    if (lowStock.length) {
      alerts.push(`<div class="alert-box alert-danger"><span class="ms-icon">inventory</span><span>تنبيه مخزون: يوجد (${lowStock.length}) كتاب ورقي وصل رصيده إلى 15 نسخة أو أقل.</span><button type="button" class="btn btn-danger btn-xs" style="margin-right:auto;" data-jump-tab="erp-warehouses">المستودعات</button></div>`);
    }
    const expContracts = activeBooks.filter((b) => getContractStatus(b).expiring);
    if (expContracts.length) {
      alerts.push(`<div class="alert-box alert-warn"><span class="ms-icon">gavel</span><span>تنبيه عقود: يوجد (${expContracts.length}) عقد كتاب قارب على الانتهاء أو منتهٍ.</span><button type="button" class="btn btn-soft btn-xs" style="margin-right:auto;" data-jump-cat="expiring">مراجعة العقود</button></div>`);
    }
  }
  $("ov-alerts-stack").innerHTML = alerts.join("");

  $("ov-incomplete-books-list").innerHTML = incompleteBooks.length
    ? incompleteBooks.slice(0, 6).map(({ book, comp }) => `
        <div class="row-item">
          <div class="row-item-main">
            <strong class="safe-text">${esc(book.title)}</strong>
            <span class="field-hint">نواقص: ${esc(comp.missing.slice(0, 3).join("، "))}${comp.missing.length > 3 ? ` (+${comp.missing.length - 3})` : ""}</span>
            <div class="progress-track" style="margin-top:6px;"><span class="progress-fill ${comp.cls}" style="width:${comp.pct}%"></span></div>
          </div>
          <div class="row-item-actions">
            <span class="pill-tag pill-warn">${comp.pct}%</span>
            <button type="button" class="btn btn-primary btn-xs" data-complete-product="${esc(book.id)}">استكمال البيانات</button>
          </div>
        </div>`).join("")
    : `<div class="alert-box alert-ok"><span class="ms-icon">verified</span><span>ممتاز! جميع كتب الدار مكتملة البيانات بنسبة 100%.</span></div>`;

  const recent = [
    ...getMyNotifications().slice(0, 2).map((n) => ({
      title: `توجيه: ${n.title}`,
      sub: `${n.body || ""} · ${n.dateString || fmtDate(n.createdAt)}`,
      btn: `<span class="pill-tag ${n.priority === "urgent" ? "pill-danger" : "pill-info"}">${n.priority === "urgent" ? "عاجل" : "توجيه"}</span>`
    })),
    ...state.orders.slice(0, 3).map((o) => ({
      title: `طلب #${o.id.slice(0, 6)} — ${o.customerName || o.userEmail || "عميل"}`,
      sub: `${formatMoney(o.total)} · ${o.status || "pending"}`,
      btn: `<button type="button" class="btn btn-ghost btn-xs" data-open-order="${esc(o.id)}">فتح</button>`
    })),
    ...(state.features.teamTasks ? state.tasks.filter((t) => t.status !== "done").slice(0, 3).map((t) => ({
      title: `مهمة: ${t.title}`,
      sub: `الأولوية: ${t.priority === "urgent" ? "عاجلة" : "عادية"}`,
      btn: `<button type="button" class="btn btn-soft btn-xs" data-jump-tab="tasks">عرض</button>`
    })) : [])
  ];
  $("ov-recent-activity").innerHTML = recent.length
    ? recent.map((r) => `<div class="row-item"><div class="row-item-main"><strong class="safe-text">${esc(r.title)}</strong><span class="field-hint safe-text">${esc(r.sub)}</span></div>${r.btn}</div>`).join("")
    : `<p class="field-hint" style="text-align:center;padding:18px;">لا توجد أنشطة حديثة بعد.</p>`;
}

function renderCatalog() {
  const q = normAr($("catalog-search")?.value || "");
  const all = state.products;
  const active = all.filter((p) => !p.trashed);

  $("ccnt-all").textContent = active.length;
  $("ccnt-incomplete").textContent = active.filter((b) => computeBookCompleteness(b).pct < 100).length;
  $("ccnt-complete").textContent = active.filter((b) => computeBookCompleteness(b).pct === 100).length;
  $("ccnt-lowstock").textContent = active.filter((b) => b.stock !== undefined && Number(b.stock) <= 15).length;
  $("ccnt-expiring").textContent = active.filter((b) => getContractStatus(b).expiring).length;
  $("ccnt-trashed").textContent = all.filter((p) => p.trashed).length;

  let list = state.catFilter === "trashed" ? all.filter((p) => p.trashed) : active;
  if (state.catFilter === "incomplete") list = list.filter((b) => computeBookCompleteness(b).pct < 100);
  else if (state.catFilter === "complete") list = list.filter((b) => computeBookCompleteness(b).pct === 100);
  else if (state.catFilter === "lowstock") list = list.filter((b) => b.stock !== undefined && Number(b.stock) <= 15);
  else if (state.catFilter === "expiring") list = list.filter((b) => getContractStatus(b).expiring);

  if (q) {
    list = list.filter((b) => normAr(`${b.title} ${b.authorName} ${b.isbn} ${b.createdByName} ${b.updatedByName}`).includes(q));
  }

  const grid = $("catalog-books-grid");
  if (!list.length) {
    grid.innerHTML = `<div class="empty-state"><span class="ms-icon">auto_stories</span><p>لا توجد كتب مطابقة لهذا الفلتر حالياً.</p></div>`;
    return;
  }

  grid.innerHTML = list.map((b) => {
    const comp = computeBookCompleteness(b);
    const contract = getContractStatus(b);
    return `
      <article class="item-card">
        <div class="item-card-head">
          <div class="item-cover-sm">${b.coverUrl ? `<img src="${esc(b.coverUrl)}" alt="">` : esc((b.title || "ص").slice(0, 1))}</div>
          <div class="item-card-body">
            <div class="inline-actions">
              <span class="pill-tag ${b.published !== false ? "pill-ok" : "pill-neutral"}">${b.published !== false ? "منشور" : "مسودة"}</span>
              <span class="pill-tag ${comp.pct === 100 ? "pill-ok" : "pill-warn"}">اكتمال ${comp.pct}%</span>
              ${state.features.erpSystem ? `<span class="pill-tag ${contract.cls}">${contract.label}</span>` : ""}
            </div>
            <h4 class="safe-text">${esc(b.title)}</h4>
            <div class="item-card-meta">${esc(b.authorName || "—")} · <strong>${formatMoney(b.price)}</strong>${state.features.erpSystem ? ` · مخزون: ${Number(b.stock || 0)}` : ""}</div>
            ${comp.missing.length ? `<div class="field-hint">ناقص: ${esc(comp.missing.slice(0, 3).join("، "))}</div>` : ""}
          </div>
        </div>

        <div class="progress-track" title="اكتمال بيانات الكتاب"><span class="progress-fill ${comp.cls}" style="width:${comp.pct}%"></span></div>

        <div class="stamp-line">
          <span><span class="ms-icon" style="font-size:14px;">person</span> أضافه: <strong>${esc(b.createdByName || "الإدارة")}</strong></span>
          ${b.updatedByName ? `<span>· آخر تعديل: ${esc(b.updatedByName)}</span>` : ""}
        </div>

        <div class="item-card-foot">
          <div class="inline-actions">
            ${comp.pct < 100
              ? `<button type="button" class="btn btn-primary btn-xs" data-complete-product="${esc(b.id)}"><span class="ms-icon">checklist</span><span>استكمال البيانات</span></button>`
              : `<button type="button" class="btn btn-soft btn-xs" data-edit-product="${esc(b.id)}"><span class="ms-icon">edit</span><span>تعديل</span></button>`}
            ${state.features.erpSystem ? `<button type="button" class="btn btn-ghost btn-xs" data-book-detail="${esc(b.id)}" title="التحليل المالي والعقد والمستودع"><span class="ms-icon">analytics</span><span>التفاصيل</span></button>` : ""}
          </div>
          <div class="inline-actions">
            ${b.trashed
              ? `<button type="button" class="btn btn-success btn-xs" data-restore-product="${esc(b.id)}">استعادة</button>`
              : `<button type="button" class="btn btn-danger btn-xs" data-trash-product="${esc(b.id)}">حذف</button>`}
          </div>
        </div>
      </article>`;
  }).join("");
}

function renderBundles() {
  const grid = $("bundles-grid");
  if (!grid) return;
  if (!state.bundles.length) {
    grid.innerHTML = `<div class="empty-state"><span class="ms-icon">inventory_2</span><p>لم تُنشأ أي بكجات عروض جماعية بعد.</p></div>`;
    return;
  }
  grid.innerHTML = state.bundles.map((bn) => {
    const books = (bn.bookIds || []).map((id) => state.products.find((p) => p.id === id)).filter(Boolean);
    const orig = books.reduce((s, b) => s + Number(b.price || 0), 0);
    const save = Math.max(0, orig - Number(bn.price || 0));
    const pct = orig > 0 ? Math.round((save / orig) * 100) : 0;
    return `
      <article class="item-card">
        <div class="item-card-head">
          <div class="item-cover-sm">${bn.imageUrl ? `<img src="${esc(bn.imageUrl)}" alt="">` : `<span class="ms-icon">inventory_2</span>`}</div>
          <div class="item-card-body">
            <div class="inline-actions">
              <span class="pill-tag ${bn.active !== false ? "pill-ok" : "pill-neutral"}">${bn.active !== false ? "مفعّل بالموقع" : "مخفي"}</span>
              <span class="pill-tag pill-accent">توفير ${pct}%</span>
            </div>
            <h4 class="safe-text">${esc(bn.title)}</h4>
            <div class="item-card-meta">
              <span style="text-decoration:line-through;opacity:0.6;">${formatMoney(orig)}</span>
              ← <strong class="money-pos">${formatMoney(bn.price)}</strong> (${books.length} كتب)
            </div>
          </div>
        </div>
        <div class="field-hint safe-text">الكتب: ${esc(books.map((b) => b.title).join(" + ") || "—")}</div>
        <div class="item-card-foot">
          <button type="button" class="btn btn-soft btn-xs" data-edit-bundle="${esc(bn.id)}">تعديل</button>
          <button type="button" class="btn btn-danger btn-xs" data-del-doc="bundles|${esc(bn.id)}|البكج ${esc(bn.title)}">حذف</button>
        </div>
      </article>`;
  }).join("");
}

function renderCoupons() {
  const grid = $("coupons-list");
  if (!grid) return;
  if (!state.coupons.length) {
    grid.innerHTML = `<div class="empty-state"><span class="ms-icon">confirmation_number</span><p>لا توجد كوبونات مضافة حالياً.</p></div>`;
    return;
  }
  const typeLabel = {
    general_percent: "خصم عام (%)",
    general_fixed: "خصم عام (مبلغ)",
    book_percent: "خصم كتاب محدد (%)",
    book_fixed: "خصم كتاب محدد (مبلغ)",
    free_sub: "هدية اشتراك رقمي"
  };
  grid.innerHTML = state.coupons.map((c) => `
    <article class="item-card">
      <div class="inline-actions" style="justify-content:space-between;">
        <strong dir="ltr" style="font-size:1.05rem;color:var(--brand);">${esc(c.id)}</strong>
        <span class="pill-tag ${c.active !== false ? "pill-ok" : "pill-danger"}">${c.active !== false ? "نشط" : "متوقف"}</span>
      </div>
      <div class="item-card-meta">
        ${esc(typeLabel[c.type] || c.type)} · القيمة: <strong>${c.type?.includes("percent") ? `${c.value}%` : c.type === "free_sub" ? `${c.subDays || c.value || 30} يوم` : formatMoney(c.value)}</strong>
      </div>
      <div class="inline-actions">
        <span class="pill-tag pill-neutral">الاستخدام: ${c.usedCount || 0} / ${c.maxUses || 1}</span>
        <span class="pill-tag ${c.allowStack ? "pill-info" : "pill-neutral"}">${c.allowStack ? "يقبل الدمج (بحد كوبونين)" : "لا يُدمج"}</span>
      </div>
      <div class="item-card-foot">
        <button type="button" class="btn btn-soft btn-xs" data-toggle-coupon="${esc(c.id)}">${c.active !== false ? "إيقاف" : "تفعيل"}</button>
        <button type="button" class="btn btn-danger btn-xs" data-del-doc="coupons|${esc(c.id)}|الكوبون ${esc(c.id)}">حذف</button>
      </div>
    </article>`).join("");
}

function renderAuthors() {
  const reqBar = $("author-name-requests-bar");
  const pendingReqs = state.authors.filter((a) => !!a.pendingNameRequest);
  reqBar.innerHTML = pendingReqs.map((a) => `
    <div class="alert-box alert-warn" style="justify-content:space-between;flex-wrap:wrap;">
      <span>طلب تغيير اسم: المؤلف <strong>${esc(a.name)}</strong> يطلب اعتماد الاسم <strong>${esc(a.pendingNameRequest)}</strong></span>
      <div class="inline-actions">
        <button type="button" class="btn btn-success btn-xs" data-approve-aname="${esc(a.id)}">موافقة واعتماد</button>
        <button type="button" class="btn btn-danger btn-xs" data-reject-aname="${esc(a.id)}">رفض</button>
      </div>
    </div>`).join("");

  const q = normAr($("authors-search")?.value || "");
  const list = state.authors.filter((a) => !q || normAr(`${a.name} ${a.email} ${a.phone}`).includes(q));
  const grid = $("authors-grid");
  if (!list.length) {
    grid.innerHTML = `<div class="empty-state"><span class="ms-icon">quill_pen</span><p>لا يوجد مؤلفون مسجلون.</p></div>`;
    return;
  }

  grid.innerHTML = list.map((a) => {
    const booksCount = state.products.filter((p) => !p.trashed && (p.authorId === a.id || (a.email && normEmail(p.authorEmail) === normEmail(a.email)))).length;
    const earned = state.sales.filter((s) => s.authorId === a.id || (a.email && normEmail(s.authorEmail) === normEmail(a.email))).reduce((sum, s) => sum + Number(s.authorCut || 0), 0);
    const paid = state.payouts.filter((p) => p.authorId === a.id).reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const bal = Math.max(0, earned - paid);
    const waUrl = a.phone ? buildWhatsAppUrl(a.phone, `السلام عليكم أ. ${a.name}، نتواصل معكم من إدارة ${state.store?.storeName || "دار صفقات كتابية"}...`) : "";

    return `
      <article class="item-card">
        <div class="item-card-head">
          <div class="item-cover-sm" style="height:62px;border-radius:50%;">${a.photoUrl ? `<img src="${esc(a.photoUrl)}" alt="">` : esc((a.name || "م").slice(0, 1))}</div>
          <div class="item-card-body">
            <h4 class="safe-text">${esc(a.name)}</h4>
            <div class="item-card-meta" dir="ltr" style="text-align:right;">${esc(a.email || "بدون بريد بعد")}</div>
            <div class="inline-actions" style="margin-top:4px;">
              <span class="pill-tag pill-neutral">${booksCount} أعمال</span>
              ${a.restricted ? `<span class="pill-tag pill-danger">مقيّد</span>` : ""}
              ${state.features.erpSystem ? `<span class="pill-tag ${bal > 0 ? "pill-ok" : "pill-neutral"}">المتبقي: ${formatMoney(bal)}</span>` : ""}
            </div>
          </div>
        </div>
        <div class="item-card-foot">
          <div class="inline-actions">
            <button type="button" class="btn btn-soft btn-xs" data-edit-author="${esc(a.id)}">تعديل</button>
            ${state.features.erpSystem ? `<button type="button" class="btn btn-primary btn-xs" data-open-wallet="${esc(a.id)}">المحفظة</button>` : ""}
            <button type="button" class="btn btn-ghost btn-xs" data-open-author-report="${esc(a.id)}">تقرير / رسالة</button>
          </div>
          <div class="inline-actions">
            ${waUrl ? `<a href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-success btn-xs" title="واتساب مباشر"><span class="ms-icon">chat</span></a>` : ""}
            <button type="button" class="btn btn-danger btn-xs" data-toggle-author-restrict="${esc(a.id)}" title="${a.restricted ? "فك التقييد" : "تقييد المؤلف"}">${a.restricted ? "تفعيل" : "تقييد"}</button>
          </div>
        </div>
      </article>`;
  }).join("");
}

function renderOrders() {
  const box = $("orders-list");
  if (!box) return;
  const list = state.orders.filter((o) => state.ordFilter === "all" || (o.status || "pending") === state.ordFilter);
  if (!list.length) {
    box.innerHTML = `<div class="empty-state"><span class="ms-icon">receipt_long</span><p>لا توجد طلبات ضمن هذه الحالة.</p></div>`;
    return;
  }
  const stMap = {
    pending: ["قيد المراجعة", "pill-warn"],
    processing: ["قيد التجهيز", "pill-info"],
    completed: ["مكتمل ومُرحّل", "pill-ok"],
    cancelled: ["ملغي", "pill-danger"]
  };
  box.innerHTML = list.map((o) => {
    const [lbl, cls] = stMap[o.status || "pending"] || stMap.pending;
    return `
      <div class="row-item">
        <div class="row-item-main">
          <strong>طلب #${esc(o.id.slice(0, 7))} — ${esc(o.customerName || o.userEmail || "عميل")}</strong>
          <span class="field-hint">${formatMoney(o.total)} · ${(o.items || []).length} عناصر · ${fmtDate(o.createdAt)}${o.erpSynced ? " · ✓ مُرحّل للمالية والمستودع" : ""}</span>
        </div>
        <div class="row-item-actions">
          <span class="pill-tag ${cls}">${lbl}</span>
          <button type="button" class="btn btn-primary btn-xs" data-open-order="${esc(o.id)}">مراجعة واعتماد</button>
        </div>
      </div>`;
  }).join("");
}

function openOrderDetailModal(orderId) {
  const o = state.orders.find((x) => x.id === orderId);
  if (!o) return;
  $("mod-title").textContent = `تفاصيل الطلب #${o.id.slice(0, 7)}`;

  const itemsHtml = (o.items || []).map((it) => `
    <div class="row-item" style="padding:9px 12px;">
      <div class="row-item-main">
        <strong>${esc(it.title)} ${it.isBundle ? `<span class="pill-tag pill-accent">بكج</span>` : ""}</strong>
        <span class="field-hint">الكمية: ${it.qty || 1} × ${formatMoney(it.price)} (${it.format === "digital" ? "إلكتروني" : "ورقي"})</span>
      </div>
      <strong>${formatMoney((it.qty || 1) * (it.price || 0))}</strong>
    </div>`).join("");

  $("mod-body").innerHTML = `
    <div class="glass-inset" style="padding:12px;">
      <strong>العميل:</strong> ${esc(o.customerName || "—")} · <span dir="ltr">${esc(o.phone || o.userEmail || "")}</span><br>
      <strong>العنوان:</strong> ${esc(o.address || "—")}<br>
      <strong>الإجمالي:</strong> <strong class="money-pos">${formatMoney(o.total)}</strong>
      ${o.couponsUsed?.length ? `<br><strong>الكوبونات المطبقة:</strong> ${esc(o.couponsUsed.join(" + "))}` : ""}
      ${o.receiptUrl ? `<br><a href="${esc(o.receiptUrl)}" target="_blank" class="btn btn-soft btn-xs" style="margin-top:8px;">عرض إيصال الدفع المرفق</a>` : ""}
    </div>
    <div class="stack-list">${itemsHtml}</div>
    <div class="inline-actions" style="justify-content:flex-end;padding-top:10px;border-top:1px solid var(--border-subtle);">
      ${o.status !== "completed" ? `<button type="button" class="btn btn-soft btn-sm" id="btn-ord-processing">تحويل لقيد التجهيز</button>` : ""}
      ${o.status !== "completed" ? `<button type="button" class="btn btn-success btn-sm" id="btn-ord-complete">اعتماد وإتمام الطلب</button>` : `<span class="pill-tag pill-ok">مكتمل ومعتمد</span>`}
      ${o.status !== "cancelled" && o.status !== "completed" ? `<button type="button" class="btn btn-danger btn-sm" id="btn-ord-cancel">إلغاء الطلب</button>` : ""}
    </div>`;

  $("btn-ord-processing")?.addEventListener("click", async () => {
    await updateDoc(doc(db, "orders", o.id), { status: "processing", updatedAt: serverTimestamp() });
    await logAudit("تحديث حالة طلب", `تحويل الطلب #${o.id.slice(0, 7)} إلى قيد التجهيز`, o.id);
    closeAllModals();
    showToast("تم التحديث", "الطلب الآن قيد التجهيز.", "info");
  });

  $("btn-ord-cancel")?.addEventListener("click", () => {
    askSafetyConfirm({
      title: "إلغاء الطلب نهائياً",
      desc: `هل تؤكد إلغاء الطلب #${o.id.slice(0, 7)}؟`,
      type: "danger",
      impacts: [{ kind: "neg", text: "لن يُخصم أي مخزون ولن تُسجل مبيعات لهذا الطلب." }],
      onConfirm: async () => {
        await updateDoc(doc(db, "orders", o.id), { status: "cancelled", updatedAt: serverTimestamp() });
        await logAudit("إلغاء طلب", `إلغاء الطلب #${o.id.slice(0, 7)}`, o.id);
        showToast("تم إلغاء الطلب", "", "warning");
      }
    });
  });

  $("btn-ord-complete")?.addEventListener("click", () => {
    const impacts = [{ kind: "pos", text: `اعتماد الفاتورة بمبلغ ${formatMoney(o.total)} وتحويل حالتها إلى مكتمل.` }];
    if (state.features.erpSystem && !o.erpSynced) {
      impacts.push({ kind: "neg", text: "سيتم خصم النسخ الورقية تلقائياً من المستودع الرئيسي (شاملاً كتب البكجات)." });
      impacts.push({ kind: "pos", text: "سيتم ترحيل الإيرادات للسجل المالي وإضافة نسب المؤلفين إلى محافظهم." });
    }
    askSafetyConfirm({
      title: "تأكيد اعتماد وإتمام الطلب",
      desc: "راجع الأثر المالي والمخزني التالي قبل الاعتماد النهائي:",
      type: "ok",
      impacts,
      confirmLabel: "أؤكد الاعتماد والترحيل",
      onConfirm: () => completeOrderWithErpAutomation(o)
    });
  });

  openModal("modal-order-detail");
}

async function completeOrderWithErpAutomation(order) {
  const defaultWh = state.warehouses.find((w) => w.isDefault) || state.warehouses[0];

  if (state.features.erpSystem && !order.erpSynced) {
    for (const item of order.items || []) {
      const qty = Math.max(1, Number(item.qty || 1));
      if (item.isBundle && Array.isArray(item.bookIds) && item.bookIds.length) {
        const subBooks = item.bookIds.map((id) => state.products.find((p) => p.id === id)).filter(Boolean);
        const origSum = subBooks.reduce((s, b) => s + Number(b.price || 0), 0) || 1;
        const bundleLineTotal = qty * Number(item.price || 0);
        for (const b of subBooks) {
          const bookAmount = Number((bundleLineTotal * (Number(b.price || 0) / origSum)).toFixed(2));
          const authorCut = Number((bookAmount * (Number(b.royaltyRate || 0) / 100)).toFixed(2));
          await recordSingleSaleAndStock(b, "paper", qty, bookAmount, authorCut, `متجر (بكج: ${item.title})`, defaultWh?.id);
        }
      } else {
        const b = state.products.find((p) => p.id === item.productId || p.id === item.id);
        if (!b) continue;
        const fmt = item.format === "digital" ? "digital" : "paper";
        const lineTotal = Number((qty * Number(item.price || b.price || 0)).toFixed(2));
        const authorCut = Number((lineTotal * (Number(b.royaltyRate || 0) / 100)).toFixed(2));
        await recordSingleSaleAndStock(b, fmt, qty, lineTotal, authorCut, "طلب متجر إلكتروني", defaultWh?.id);
      }
    }
  }

  await updateDoc(doc(db, "orders", order.id), {
    status: "completed",
    erpSynced: state.features.erpSystem ? true : Boolean(order.erpSynced),
    completedBy: state.displayName,
    completedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await logAudit("اعتماد وإتمام طلب", `اعتماد الطلب #${order.id.slice(0, 7)} بمبلغ ${formatMoney(order.total)}`, order.id);
  showToast("تم اعتماد الطلب بنجاح", state.features.erpSystem ? "تم الترحيل للمالية والمستودع ومحافظ المؤلفين." : "", "success");
}

async function recordSingleSaleAndStock(book, copyFormat, qty, totalAmount, authorCut, channel, whId = "", eventId = "") {
  const houseCut = Number((totalAmount - authorCut).toFixed(2));
  if (copyFormat === "digital") {
    await updateDoc(doc(db, "products", book.id), { digitalCopiesSold: increment(qty) });
  } else {
    const upd = { copiesSold: increment(qty), stock: Math.max(0, Number(book.stock || 0) - qty) };
    if (whId && book.warehouseStocks && book.warehouseStocks[whId] !== undefined) {
      upd.warehouseStocks = { ...book.warehouseStocks, [whId]: Math.max(0, Number(book.warehouseStocks[whId]) - qty) };
    }
    await updateDoc(doc(db, "products", book.id), upd);
  }

  await addDoc(collection(db, "sales"), {
    bookId: book.id,
    bookTitle: book.title,
    authorId: book.authorId || "",
    authorName: book.authorName || "",
    authorEmail: normEmail(book.authorEmail || ""),
    eventId: eventId || "",
    copyFormat,
    qty,
    totalAmount,
    authorCut,
    houseCut,
    channel,
    soldBy: normEmail(state.user.email),
    soldByName: state.displayName,
    dateString: todayStr(),
    createdAt: serverTimestamp()
  });
}
/* ==========================================================================
   دار صفقات كتابية — المحرك الكامل للوحة التحكم المركزية الموحدة (safaqat-admin)
   الجزء الثاني والأخير (2/2):
   - المالية (مع إلغاء البيعة الخاطئة واسترجاع المخزون)، المستودعات، والأرشيف
   - المهام (مع تقرير الإنجاز)، التذاكر والرد عليها، التقييمات، وفحص سجل الموظف
   - إنشاء الكاتب السريع داخل نافذة الكتاب + زر الاستكمال المباشر وتظليل النواقص
   - التحليل المالي للكتاب، تقارير المؤلفين وواتساب، استوديو المطور الكامل، والتشغيل
   ========================================================================== */

/* ==========================================================================
   9. عرض: المالية، المستودعات، الأرشيف، المهام، المعارض، المكتبات، التفاعل، والرقابة
   ========================================================================== */

function renderErpFinance() {
  if (!state.features.erpSystem) return;
  const t = computeErpTotals();
  $("fin-stat-rev").textContent = formatMoney(t.rev);
  $("fin-stat-copies").textContent = `${t.paperCopies} ورقية · ${t.digCopies} رقمية`;
  $("fin-stat-net").textContent = formatMoney(t.net);
  $("fin-stat-net").className = `kpi-val ${t.net >= 0 ? "money-pos" : "money-neg"}`;
  $("fin-stat-unpaid").textContent = formatMoney(t.unpaid);
  $("fin-stat-paid").textContent = `تم تحويل: ${formatMoney(t.paid)}`;
  $("fin-stat-exp").textContent = formatMoney(t.exp);
  $("fin-stat-sub-rev").textContent = state.features.subRevenueShare
    ? "صندوق توزيع الاشتراكات مفعّل"
    : "الاشتراكات: أرباح تشغيلية 100%";

  renderErpChart();

  const items = sortDesc([
    ...state.sales.map((s) => ({ ...s, kind: "sale" })),
    ...state.expenses.map((e) => ({ ...e, kind: "expense" })),
    ...state.payouts.map((p) => ({ ...p, kind: "payout" }))
  ]).filter((x) => {
    const d = x.dateString || "";
    if (state.finFrom && d < state.finFrom) return false;
    if (state.finTo && d > state.finTo) return false;
    return true;
  });

  let periodIn = 0;
  let periodOut = 0;
  items.forEach((it) => {
    if (it.kind === "sale") periodIn += Number(it.totalAmount || 0);
    else periodOut += Number(it.amount || 0);
  });
  const periodNet = periodIn - periodOut;
  $("fin-period-in").textContent = formatMoney(periodIn);
  $("fin-period-out").textContent = formatMoney(periodOut);
  $("fin-period-net").textContent = formatMoney(periodNet);
  $("fin-period-net").className = periodNet >= 0 ? "money-pos" : "money-neg";

  const listEl = $("fin-timeline-list");
  listEl.innerHTML = items.length
    ? items.slice(0, 100).map((it) => {
        if (it.kind === "sale") {
          return `
            <div class="row-item">
              <div class="row-item-main">
                <strong>بيع (${it.qty} ${it.copyFormat === "digital" ? "رقمي" : "ورقي"}): ${esc(it.bookTitle)}</strong>
                <span class="field-hint">${esc(it.channel)} · المؤلف: ${esc(it.authorName || "—")} · بواسطة: ${esc(it.soldByName || "")} · ${it.dateString || ""}</span>
              </div>
              <div class="row-item-actions">
                <span class="pill-tag pill-ok">+${formatMoney(it.totalAmount)}</span>
                ${isAdmin() ? `<button type="button" class="btn btn-danger btn-xs" data-undo-sale="${esc(it.id)}" title="إلغاء البيعة واسترجاع المخزون">إلغاء</button>` : ""}
              </div>
            </div>`;
        }
        if (it.kind === "payout") {
          return `
            <div class="row-item">
              <div class="row-item-main">
                <strong>دفعة لمؤلف: ${esc(it.authorName)}</strong>
                <span class="field-hint">${esc(it.method)} · ${it.dateString || ""}${it.receiptUrl ? ` · <a href="${esc(it.receiptUrl)}" target="_blank" style="color:var(--brand);font-weight:700;">عرض الإيصال</a>` : ""}</span>
              </div>
              <div class="row-item-actions">
                <span class="pill-tag pill-danger">-${formatMoney(it.amount)}</span>
                ${isAdmin() ? `<button type="button" class="btn btn-danger btn-xs" data-del-doc="payouts|${esc(it.id)}|دفعة ${esc(it.authorName)}">حذف</button>` : ""}
              </div>
            </div>`;
        }
        return `
          <div class="row-item">
            <div class="row-item-main">
              <strong>مصروف: ${esc(it.title)}</strong>
              <span class="field-hint">${esc(it.category)} · بواسطة: ${esc(it.addedBy || "")} · ${it.dateString || ""}</span>
            </div>
            <div class="row-item-actions">
              <span class="pill-tag pill-danger">-${formatMoney(it.amount)}</span>
              ${hasPerm("erp_expenses,erp_finance") ? `<button type="button" class="btn btn-danger btn-xs" data-del-doc="expenses|${esc(it.id)}|مصروف ${esc(it.title)}">حذف</button>` : ""}
            </div>
          </div>`;
      }).join("")
    : `<div class="empty-state"><span class="ms-icon">account_balance_wallet</span><p>لا توجد حركات مالية ضمن هذه الفترة.</p></div>`;
}

function renderErpChart() {
  const canvas = $("erp-sales-chart");
  if (!canvas || typeof window.Chart === "undefined") return;
  const top = state.products.filter((p) => !p.trashed)
    .sort((a, b) => (Number(b.copiesSold || 0) + Number(b.digitalCopiesSold || 0)) - (Number(a.copiesSold || 0) + Number(a.digitalCopiesSold || 0)))
    .slice(0, 7);

  if (state.salesChart) state.salesChart.destroy();
  const brandColor = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#8b1a2b";

  state.salesChart = new window.Chart(canvas, {
    type: state.chartType || "bar",
    data: {
      labels: top.length ? top.map((b) => b.title.slice(0, 22)) : ["لا مبيعات بعد"],
      datasets: [{
        label: "إجمالي النسخ المباعة (ورقي + إلكتروني)",
        data: top.length ? top.map((b) => Number(b.copiesSold || 0) + Number(b.digitalCopiesSold || 0)) : [0],
        backgroundColor: state.chartType === "line" ? "rgba(139, 26, 43, 0.16)" : brandColor,
        borderColor: brandColor,
        borderWidth: 2,
        borderRadius: 8,
        fill: state.chartType === "line",
        tension: 0.32
      }]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

function renderWarehouses() {
  if (!state.features.erpSystem) return;
  const activeBooks = state.products.filter((p) => !p.trashed);
  const avail = activeBooks.reduce((s, b) => s + Number(b.stock || 0), 0);
  const low = activeBooks.filter((b) => b.stock !== undefined && Number(b.stock) <= 15).length;
  const supplied = state.libraryTransactions.filter((t) => t.txType === "supply").reduce((s, t) => s + Number(t.qty || 0), 0);
  const settled = state.libraryTransactions.filter((t) => t.txType === "settle").reduce((s, t) => s + Number(t.qty || 0), 0);

  $("wh-kpi-avail").textContent = `${avail} نسخة`;
  $("wh-kpi-consigned").textContent = `${Math.max(0, supplied - settled)} نسخة`;
  $("wh-kpi-low").textContent = `${low} كتاب`;
  $("wh-kpi-count").textContent = Math.max(1, state.warehouses.length);

  $("warehouses-grid").innerHTML = state.warehouses.map((w) => {
    let sum = 0;
    const tags = [];
    activeBooks.forEach((b) => {
      const q = Number((b.warehouseStocks && b.warehouseStocks[w.id]) ?? (w.isDefault && !b.warehouseStocks ? b.stock : 0) ?? 0);
      if (q > 0) { sum += q; tags.push(`<span class="pill-tag pill-neutral">${esc(b.title.slice(0, 18))}: ${q}</span>`); }
    });
    return `
      <article class="item-card">
        <div class="inline-actions" style="justify-content:space-between;">
          <strong>${esc(w.name)}</strong>
          <span class="pill-tag pill-ok">${sum} نسخة</span>
        </div>
        <span class="field-hint">${esc(w.location || "مستودع معتمد")}</span>
        <div class="inline-actions">${tags.slice(0, 6).join("") || `<span class="field-hint">لا توجد نسخ مسجلة هنا بعد</span>`}</div>
      </article>`;
  }).join("");

  $("editions-list").innerHTML = state.editions.length
    ? state.editions.slice(0, 35).map((e) => `
        <div class="row-item">
          <div class="row-item-main">
            <strong>${e.opType === "transfer" ? "نقل مخزني" : "طبعة جديدة"}: ${esc(e.bookTitle)}</strong>
            <span class="field-hint">${esc(e.title || "")} · بواسطة: ${esc(e.addedBy || "")} · ${e.dateString || ""}</span>
          </div>
          <span class="pill-tag pill-ok">+${e.qty} نسخة</span>
        </div>`).join("")
    : `<p class="field-hint" style="text-align:center;">لا توجد حركات طبعات أو نقل مسجلة بعد.</p>`;
}

function renderArchive() {
  if (!state.features.erpSystem) return;
  const q = normAr($("archive-search")?.value || "");
  const list = state.products.filter((p) => !p.trashed && (!q || normAr(`${p.title} ${p.authorName}`).includes(q)));
  const grid = $("archive-grid");
  grid.innerHTML = list.length
    ? list.map((b) => `
        <article class="item-card">
          <div>
            <h4 class="safe-text" style="margin:0;">${esc(b.title)}</h4>
            <span class="field-hint">${esc(b.authorName || "")}</span>
          </div>
          <div class="cover-trio-grid">
            <div class="cover-trio-slot">${b.coverUrl ? `<a href="${esc(b.coverUrl)}" target="_blank"><img src="${esc(b.coverUrl)}" alt=""></a>` : `<div style="height:82px;display:flex;align-items:center;justify-content:center;opacity:0.4;">—</div>`}<span>أمامي</span></div>
            <div class="cover-trio-slot">${b.backCoverUrl ? `<a href="${esc(b.backCoverUrl)}" target="_blank"><img src="${esc(b.backCoverUrl)}" alt=""></a>` : `<div style="height:82px;display:flex;align-items:center;justify-content:center;opacity:0.4;">—</div>`}<span>خلفي 360°</span></div>
            <div class="cover-trio-slot">${b.spreadCoverUrl ? `<a href="${esc(b.spreadCoverUrl)}" target="_blank"><img src="${esc(b.spreadCoverUrl)}" alt=""></a>` : `<div style="height:82px;display:flex;align-items:center;justify-content:center;opacity:0.4;">—</div>`}<span>مزدوج</span></div>
          </div>
          <div class="item-card-foot">
            <div class="inline-actions">
              ${b.contractDriveUrl ? `<a href="${esc(b.contractDriveUrl)}" target="_blank" class="btn btn-soft btn-xs">العقد PDF</a>` : `<span class="field-hint">بلا عقد</span>`}
              ${b.printDriveUrl ? `<a href="${esc(b.printDriveUrl)}" target="_blank" class="btn btn-primary btn-xs">ملف الطباعة</a>` : `<span class="field-hint">بلا ملف طباعة</span>`}
            </div>
            <button type="button" class="btn btn-ghost btn-xs" data-edit-product="${esc(b.id)}">تحديث</button>
          </div>
        </article>`).join("")
    : `<div class="empty-state"><span class="ms-icon">folder_managed</span><p>لا توجد ملفات أرشيفية مطابقة.</p></div>`;
}

function renderTasks() {
  if (!state.features.teamTasks) return;
  const myEmail = normEmail(state.user?.email);
  let list = state.tasks.filter((t) =>
    isAdmin() || hasPerm("tasks_manage") || (Array.isArray(t.assignedTo) && (t.assignedTo.includes(myEmail) || t.assignedTo.includes("all")))
  );
  if (state.taskFilter === "open") list = list.filter((t) => t.status !== "done");
  else if (state.taskFilter === "in_progress") list = list.filter((t) => t.status === "in_progress");
  else if (state.taskFilter === "done") list = list.filter((t) => t.status === "done");

  const statusLbl = { open: ["جديدة", "pill-info"], in_progress: ["قيد التنفيذ", "pill-warn"], done: ["تم الإنجاز", "pill-ok"] };
  const box = $("tasks-list");
  box.innerHTML = list.length
    ? list.map((t) => {
        const [sl, sc] = statusLbl[t.status || "open"] || statusLbl.open;
        const linkedBook = t.bookId ? state.products.find((p) => p.id === t.bookId) : null;
        return `
          <div class="row-item task-card ${t.priority === "urgent" ? "task-urgent" : ""} ${t.status === "in_progress" ? "task-in-progress" : ""} ${t.status === "done" ? "task-done" : ""}">
            <div class="row-item-main">
              <div class="inline-actions" style="margin-bottom:4px;">
                <span class="pill-tag ${t.priority === "urgent" ? "pill-danger" : "pill-info"}">${t.priority === "urgent" ? "عاجلة" : "عادية"}</span>
                <span class="pill-tag ${sc}">${sl}</span>
                ${t.dueDate ? `<span class="field-hint">الاستحقاق: ${t.dueDate}</span>` : ""}
              </div>
              <strong class="safe-text">${esc(t.title)}</strong>
              ${t.description ? `<p class="field-hint safe-text">${esc(t.description)}</p>` : ""}
              ${t.completionNote ? `<div class="alert-box alert-ok" style="margin-top:6px;padding:7px 10px;font-size:0.78rem;"><strong>تقرير الإنجاز (${esc(t.completedBy || "")}):</strong> ${esc(t.completionNote)}</div>` : ""}
              <span class="field-hint">المكلّفون: ${esc((t.assignedTo || []).join("، "))} · أصدرها: ${esc(t.createdBy || "الإدارة")}</span>
            </div>
            <div class="row-item-actions">
              ${linkedBook ? `<button type="button" class="btn btn-soft btn-xs" data-complete-product="${esc(linkedBook.id)}">فتح الكتاب</button>` : ""}
              ${t.status === "open" ? `<button type="button" class="btn btn-soft btn-xs" data-start-task="${esc(t.id)}">بدء التنفيذ</button>` : ""}
              ${t.status !== "done"
                ? `<button type="button" class="btn btn-success btn-xs" data-open-complete-task="${esc(t.id)}">إتمام المهمة</button>`
                : `<button type="button" class="btn btn-ghost btn-xs" data-reopen-task="${esc(t.id)}">إعادة فتح</button>`}
              ${hasPerm("tasks_manage") ? `<button type="button" class="btn btn-danger btn-xs" data-del-doc="tasks|${esc(t.id)}|المهمة">حذف</button>` : ""}
            </div>
          </div>`;
      }).join("")
    : `<div class="empty-state"><span class="ms-icon">task_alt</span><p>لا توجد مهام في هذه القائمة حالياً.</p></div>`;
}

function renderEvents() {
  const grid = $("events-grid");
  if (!grid) return;
  grid.innerHTML = state.events.length
    ? state.events.map((ev) => {
        const rev = state.sales.filter((s) => s.eventId === ev.id).reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        const exp = state.expenses.filter((e) => e.eventId === ev.id).reduce((sum, e) => sum + Number(e.amount || 0), 0);
        return `
          <article class="item-card">
            <div class="inline-actions">
              <span class="pill-tag ${ev.published !== false ? "pill-ok" : "pill-neutral"}">${ev.published !== false ? "منشور بالموقع" : "داخلي فقط"}</span>
              ${state.features.erpSystem && ev.erpTracked !== false ? `<span class="pill-tag pill-accent">ميزانية: ${formatMoney(ev.budget || 0)}</span>` : ""}
            </div>
            <h4 class="safe-text" style="margin:0;">${esc(ev.title)}</h4>
            <span class="field-hint">${esc(ev.location || "")} · ${ev.startDate || ""} ${ev.endDate ? `إلى ${ev.endDate}` : ""}</span>
            ${state.features.erpSystem && ev.erpTracked !== false ? `<div class="stamp-line"><span>مبيعات الجناح: <strong class="money-pos">${formatMoney(rev)}</strong></span> · <span>المصاريف: <strong class="money-neg">${formatMoney(exp)}</strong></span></div>` : ""}
            <div class="item-card-foot">
              <button type="button" class="btn btn-soft btn-xs" data-edit-event="${esc(ev.id)}">تعديل</button>
              <button type="button" class="btn btn-danger btn-xs" data-del-doc="events|${esc(ev.id)}|${esc(ev.title)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><span class="ms-icon">festival</span><p>لا توجد معارض أو فعاليات مضافة.</p></div>`;
}

function renderBookstores() {
  const grid = $("bookstores-grid");
  if (!grid) return;
  grid.innerHTML = state.bookstores.length
    ? state.bookstores.map((bs) => {
        const txs = state.libraryTransactions.filter((t) => t.libraryId === bs.id);
        const sup = txs.filter((t) => t.txType === "supply").reduce((s, t) => s + Number(t.qty || 0), 0);
        const set = txs.filter((t) => t.txType === "settle").reduce((s, t) => s + Number(t.qty || 0), 0);
        const rem = Math.max(0, sup - set);
        return `
          <article class="item-card">
            <div class="inline-actions">
              <span class="pill-tag ${bs.visible !== false ? "pill-ok" : "pill-neutral"}">${bs.visible !== false ? "ظاهر للقراء" : "داخلي فقط"}</span>
              ${state.features.erpSystem && bs.consignment !== false ? `<span class="pill-tag ${rem > 0 ? "pill-warn" : "pill-ok"}">عهدة أمانة: ${rem} نسخة</span>` : ""}
            </div>
            <h4 class="safe-text" style="margin:0;">${esc(bs.name)}</h4>
            <span class="field-hint">${esc(bs.city || "")} ${bs.phone ? `· ${esc(bs.phone)}` : ""}</span>
            <div class="item-card-foot">
              <div class="inline-actions">
                <button type="button" class="btn btn-soft btn-xs" data-edit-bs="${esc(bs.id)}">تعديل</button>
                ${state.features.erpSystem && bs.consignment !== false ? `
                  <button type="button" class="btn btn-primary btn-xs" data-lib-tx="supply|${esc(bs.id)}">توريد</button>
                  <button type="button" class="btn btn-success btn-xs" data-lib-tx="settle|${esc(bs.id)}">تصفية</button>` : ""}
              </div>
              <button type="button" class="btn btn-danger btn-xs" data-del-doc="bookstores|${esc(bs.id)}|${esc(bs.name)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><span class="ms-icon">storefront</span><p>لا توجد مكتبات أو نقاط توزيع مضافة.</p></div>`;
}

function renderDigital() {
  if (!state.features.digitalLibrary) return;
  $("plans-list").innerHTML = state.plans.length
    ? state.plans.map((p) => `<div class="row-item"><div class="row-item-main"><strong>${esc(p.name)}</strong><span class="field-hint">${formatMoney(p.price)} · ${p.days || 30} يوم</span></div><button type="button" class="btn btn-danger btn-xs" data-del-doc="plans|${esc(p.id)}|باقة ${esc(p.name)}">حذف</button></div>`).join("")
    : `<p class="field-hint">لا توجد باقات بعد.</p>`;

  $("subs-list").innerHTML = state.subscriptions.length
    ? state.subscriptions.map((s) => `
        <div class="row-item">
          <div class="row-item-main">
            <strong dir="ltr">${esc(s.email || s.id)}</strong>
            <span class="field-hint">${s.lifetime ? "مدى الحياة" : `ينتهي: ${fmtDate(s.expiresAt)}`}${s.note ? ` · ${esc(s.note)}` : ""}</span>
          </div>
          <div class="row-item-actions">
            <span class="pill-tag ${s.active ? "pill-ok" : "pill-danger"}">${s.active ? "نشط" : "متوقف"}</span>
            <button type="button" class="btn btn-soft btn-xs" data-toggle-sub="${esc(s.id)}">${s.active ? "إيقاف" : "تفعيل"}</button>
          </div>
        </div>`).join("")
    : `<p class="field-hint">لا يوجد مشتركون بعد.</p>`;
}

function renderReviews() {
  const box = $("reviews-list");
  if (!box) return;
  box.innerHTML = state.reviews.length
    ? state.reviews.map((r) => `
        <div class="row-item">
          <div class="row-item-main">
            <div class="inline-actions" style="margin-bottom:4px;">
              <strong>${esc(r.productTitle || "كتاب")} — ${"★".repeat(Number(r.rating || 5))}</strong>
              <span class="pill-tag ${r.hidden ? "pill-danger" : "pill-ok"}">${r.hidden ? "مخفي عن الجمهور" : "ظاهر بالموقع"}</span>
            </div>
            <span class="field-hint safe-text">${esc(r.userName || "")}: ${esc(r.comment || "")}</span>
          </div>
          <div class="row-item-actions">
            <button type="button" class="btn btn-soft btn-xs" data-toggle-review="${esc(r.id)}">${r.hidden ? "إظهار" : "إخفاء"}</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-doc="reviews|${esc(r.id)}|التقييم">حذف</button>
          </div>
        </div>`).join("")
    : `<div class="empty-state"><span class="ms-icon">reviews</span><p>لا توجد تقييمات بعد.</p></div>`;
}

function renderTickets() {
  const box = $("tickets-list");
  if (!box) return;
  box.innerHTML = state.tickets.length
    ? state.tickets.map((t) => `
        <div class="row-item">
          <div class="row-item-main">
            <div class="inline-actions" style="margin-bottom:4px;">
              <strong>${esc(t.subject || "رسالة")} — ${esc(t.userName || t.userEmail || "")}</strong>
              <span class="pill-tag ${t.status === "closed" ? "pill-ok" : t.adminReply ? "pill-info" : "pill-warn"}">${t.status === "closed" ? "مغلقة" : t.adminReply ? "تم الرد" : "بانتظار الرد"}</span>
            </div>
            <p class="field-hint safe-text">${esc(t.message || "")}</p>
            ${t.adminReply ? `<div class="alert-box alert-info" style="margin-top:6px;padding:7px 10px;font-size:0.78rem;"><strong>رد الإدارة:</strong> ${esc(t.adminReply)}</div>` : ""}
          </div>
          <div class="row-item-actions">
            <button type="button" class="btn btn-primary btn-xs" data-reply-ticket="${esc(t.id)}">${t.adminReply ? "تعديل الرد" : "الرد على التذكرة"}</button>
            ${t.status !== "closed" ? `<button type="button" class="btn btn-success btn-xs" data-close-ticket="${esc(t.id)}">إغلاق</button>` : `<button type="button" class="btn btn-ghost btn-xs" data-reopen-ticket="${esc(t.id)}">إعادة فتح</button>`}
            <button type="button" class="btn btn-danger btn-xs" data-del-doc="tickets|${esc(t.id)}|التذكرة">حذف</button>
          </div>
        </div>`).join("")
    : `<div class="empty-state"><span class="ms-icon">support_agent</span><p>لا توجد تذاكر دعم حالياً.</p></div>`;
}

function renderPages() {
  const grid = $("pages-list");
  if (!grid) return;
  grid.innerHTML = state.pages.length
    ? state.pages.map((pg) => `<article class="item-card"><h4 style="margin:0;">${esc(pg.title)}</h4><span class="field-hint">${pg.published !== false ? "منشورة بالموقع" : "مسودة"}</span><div class="item-card-foot"><button type="button" class="btn btn-soft btn-xs" data-edit-page="${esc(pg.id)}">تعديل</button><button type="button" class="btn btn-danger btn-xs" data-del-doc="pages|${esc(pg.id)}|صفحة ${esc(pg.title)}">حذف</button></div></article>`).join("")
    : `<div class="empty-state"><span class="ms-icon">article</span><p>لا توجد صفحات مضافة.</p></div>`;
}

function renderStaff() {
  const grid = $("staff-grid");
  if (!grid) return;
  grid.innerHTML = state.staff.length
    ? state.staff.map((s) => {
        const opsCount = state.auditLogs.filter((l) => normEmail(l.actorEmail) === normEmail(s.id)).length;
        return `
          <article class="item-card">
            <div class="inline-actions" style="justify-content:space-between;">
              <strong>${esc(s.name || s.id)}</strong>
              <span class="pill-tag ${s.active !== false ? "pill-ok" : "pill-danger"}">${s.active !== false ? "نشط" : "موقوف"}</span>
            </div>
            <span class="field-hint" dir="ltr" style="text-align:right;">${esc(s.id)}</span>
            <div class="inline-actions">
              <span class="pill-tag pill-neutral">${esc(s.title || "موظف")}</span>
              <span class="pill-tag pill-info">${(s.perms || []).length} صلاحيات</span>
              <span class="pill-tag pill-accent">${opsCount} عملية موثقة</span>
            </div>
            <div class="item-card-foot">
              <div class="inline-actions">
                <button type="button" class="btn btn-primary btn-xs" data-inspect-staff="${esc(s.id)}|${esc(s.name || s.id)}">فحص سجل عملياته</button>
                <button type="button" class="btn btn-soft btn-xs" data-edit-staff="${esc(s.id)}">الصلاحيات</button>
              </div>
              <button type="button" class="btn btn-danger btn-xs" data-del-doc="staff|${esc(s.id)}|الموظف ${esc(s.name || s.id)}">حذف</button>
            </div>
          </article>`;
      }).join("")
    : `<div class="empty-state"><span class="ms-icon">badge</span><p>لم يُضف أي موظف بعد.</p></div>`;
}

function renderAuditLogs() {
  const box = $("audit-list");
  if (!box) return;
  const q = normAr($("audit-search")?.value || "");
  const from = $("audit-date-from")?.value || "";
  const to = $("audit-date-to")?.value || "";

  const inspectBanner = $("audit-inspect-banner");
  if (state.inspectStaffEmail) {
    inspectBanner.classList.remove("hidden");
    $("audit-inspect-label").textContent = `فحص سجل عمليات الموظف: ${state.inspectStaffName} (${state.inspectStaffEmail})`;
  } else {
    inspectBanner.classList.add("hidden");
  }

  const list = state.auditLogs.filter((l) => {
    if (!isAdmin() && normEmail(l.actorEmail) !== normEmail(state.user?.email)) return false;
    if (state.inspectStaffEmail && normEmail(l.actorEmail) !== normEmail(state.inspectStaffEmail)) return false;
    if (from && (l.dateString || "") < from) return false;
    if (to && (l.dateString || "") > to) return false;
    if (q && !normAr(`${l.actorName} ${l.actorEmail} ${l.action} ${l.details}`).includes(q)) return false;
    return true;
  });

  box.innerHTML = list.length
    ? list.slice(0, 120).map((l) => `
        <div class="row-item">
          <div class="row-item-main">
            <strong>${esc(l.action)} — <span style="color:var(--brand);">${esc(l.actorName)}</span></strong>
            <span class="field-hint safe-text">${esc(l.details)}</span>
          </div>
          <span class="pill-tag pill-neutral">${l.dateString || fmtDate(l.createdAt)}</span>
        </div>`).join("")
    : `<div class="empty-state"><span class="ms-icon">history</span><p>لا توجد سجلات مطابقة.</p></div>`;
}

/* ==========================================================================
   10. النوافذ الذكية: الكتاب + الاستكمال المباشر + الكاتب السريع + التفاصيل + التقارير
   ========================================================================== */

function openModal(id) {
  const bd = $("modal-backdrop");
  $$(".modal-dialog", bd).forEach((d) => d.classList.add("hidden"));
  $(id)?.classList.remove("hidden");
  bd.classList.remove("hidden");
  bd.setAttribute("aria-hidden", "false");
}

function closeAllModals() {
  const bd = $("modal-backdrop");
  $$(".modal-dialog", bd).forEach((d) => d.classList.add("hidden"));
  bd.classList.add("hidden");
  bd.setAttribute("aria-hidden", "true");
  state.safetyCb = null;
}

function populateSelectsForModals() {
  const activeBooks = state.products.filter((p) => !p.trashed);
  const secOpts = `<option value="">-- اختر القسم --</option>` + state.sections.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
  const authOpts = `<option value="">-- اختر المؤلف --</option>` + state.authors.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  const whOpts = state.warehouses.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("") || `<option value="default">المستودع الرئيسي</option>`;
  const bookOpts = `<option value="">-- اختر الكتاب --</option>` + activeBooks.map((b) => `<option value="${esc(b.id)}">${esc(b.title)} (${formatMoney(b.price)} · مخزون: ${Number(b.stock || 0)})</option>`).join("");
  const evOpts = `<option value="">-- بدون معرض --</option>` + state.events.map((e) => `<option value="${esc(e.id)}">${esc(e.title)}</option>`).join("");

  if ($("prod-section")) $("prod-section").innerHTML = secOpts;
  if ($("prod-author")) $("prod-author").innerHTML = authOpts;
  if ($("prod-warehouse")) $("prod-warehouse").innerHTML = whOpts;
  ["lt-book", "ed-book", "ds-book", "calc-book", "task-book"].forEach((id) => { if ($(id)) $(id).innerHTML = bookOpts; });
  ["lt-wh", "ed-from-wh", "ed-to-wh", "ds-wh"].forEach((id) => { if ($(id)) $(id).innerHTML = whOpts; });
  ["ds-event", "exp-event"].forEach((id) => { if ($(id)) $(id).innerHTML = evOpts; });
  if ($("pay-author")) $("pay-author").innerHTML = authOpts;

  const bookChecks = activeBooks.map((b) => `<label class="check-tile"><input type="checkbox" value="${esc(b.id)}"><span>${esc(b.title)} (${formatMoney(b.price)})</span></label>`).join("");
  ["bundle-books-checklist", "cp-books-checklist", "ev-books-checklist", "exp-books-checklist"].forEach((id) => { if ($(id)) $(id).innerHTML = bookChecks; });
}

function updateLiveProductCompleteness() {
  const existing = state.products.find((p) => p.id === $("prod-id").value) || {};
  const draft = {
    title: $("prod-title").value,
    sectionId: $("prod-section").value,
    authorId: $("prod-author").value,
    coverUrl: existing.coverUrl || ($("prod-cover-file").files.length ? "1" : ""),
    price: $("prod-price").value,
    summary: $("prod-summary").value,
    pages: $("prod-pages").value,
    isbn: $("prod-isbn").value,
    backCoverUrl: existing.backCoverUrl || ($("prod-back-cover-file").files.length ? "1" : ""),
    spreadCoverUrl: existing.spreadCoverUrl || ($("prod-spread-cover-file").files.length ? "1" : ""),
    contractDate: $("prod-contract-date").value,
    contractMonths: $("prod-contract-months").value,
    royaltyRate: $("prod-royalty").value,
    stock: $("prod-stock").value,
    contractDriveUrl: $("prod-contract-drive").value,
    printDriveUrl: $("prod-print-drive").value,
    epubKey: existing.epubKey || ($("prod-epub-file").files.length ? "1" : "")
  };
  const c = computeBookCompleteness(draft);
  $("mp-comp-pct").textContent = `${c.pct}%`;
  $("mp-comp-pct").className = `pill-tag ${c.pct === 100 ? "pill-ok" : "pill-warn"}`;
  $("mp-comp-fill").style.width = `${c.pct}%`;
  $("mp-comp-fill").className = `progress-fill ${c.cls}`;
  $("mp-comp-missing").textContent = c.missing.length ? `الحقول المتبقية للاكتمال: ${c.missing.join("، ")}` : "مكتمل 100% — ممتاز!";
}

/* فتح نافذة الكتاب؛ وعند focusMissing=true تفتح الأقسام الناقصة تلقائياً وتُبرز حقولها الفارغة */
function openProductModal(editId = "", focusMissing = false) {
  populateSelectsForModals();
  $("form-product").reset();
  $("prod-dup-warning").classList.add("hidden");
  $("quick-author-inline").classList.add("hidden");
  $$(".field-missing-highlight", $("form-product")).forEach((el) => el.classList.remove("field-missing-highlight"));
  ["prod-cover-preview", "prod-back-cover-preview", "prod-spread-cover-preview"].forEach((id) => $(id).classList.add("hidden"));
  $("details-prod-editorial").open = false;
  if ($("details-prod-erp")) $("details-prod-erp").open = false;

  const b = editId ? state.products.find((p) => p.id === editId) : null;
  $("prod-id").value = b ? b.id : "";
  $("mp-heading").textContent = b ? (focusMissing ? `استكمال نواقص: ${b.title}` : `تعديل: ${b.title}`) : "إضافة كتاب جديد (سريع ومرن)";
  $("mp-meta-stamp").textContent = b
    ? `أضافه: ${b.createdByName || "الإدارة"} · آخر تحديث: ${b.updatedByName || "—"}`
    : "أدخل الأساسيات للنشر الفوري أو أنشئ الكاتب سريعاً من نفس الشاشة، ويمكن استكمال الباقي لاحقاً";

  if (b) {
    $("prod-title").value = b.title || "";
    $("prod-section").value = b.sectionId || "";
    $("prod-author").value = b.authorId || "";
    $("prod-price").value = b.price ?? "";
    $("prod-published").checked = b.published !== false;
    $("prod-featured").checked = Boolean(b.featured);
    $("prod-summary").value = b.summary || "";
    $("prod-pages").value = b.pages || "";
    $("prod-isbn").value = b.isbn || "";
    $("prod-edition").value = b.edition || "";
    $("prod-digital-price").value = b.digitalPrice ?? "";
    $("prod-free-read").checked = Boolean(b.freeRead);
    $("prod-author-free").checked = b.authorFree !== false;
    $("prod-royalty").value = b.royaltyRate ?? 20;
    $("prod-contract-date").value = b.contractDate || "";
    $("prod-contract-months").value = b.contractMonths || 24;
    $("prod-stock").value = b.stock ?? 0;
    $("prod-contract-drive").value = b.contractDriveUrl || "";
    $("prod-print-drive").value = b.printDriveUrl || "";
    $("prod-author-access").value = b.authorAccessMode || "full_download";
    $("prod-contract-notes").value = b.contractNotes || "";
    $("prod-epub-status").textContent = b.epubKey ? `✓ مرفوع في R2 (${b.epubKey})` : "";
    $("prod-preview-status").textContent = b.previewUrl ? "✓ عينة PDF مرفوعة" : "";

    if (b.coverUrl) { $("prod-cover-preview").src = b.coverUrl; $("prod-cover-preview").classList.remove("hidden"); }
    if (b.backCoverUrl) { $("prod-back-cover-preview").src = b.backCoverUrl; $("prod-back-cover-preview").classList.remove("hidden"); }
    if (b.spreadCoverUrl) { $("prod-spread-cover-preview").src = b.spreadCoverUrl; $("prod-spread-cover-preview").classList.remove("hidden"); }
  }

  updateLiveProductCompleteness();
  openModal("modal-product");

  if (focusMissing && b) {
    const comp = computeBookCompleteness(b);
    if (comp.missingEditorial) $("details-prod-editorial").open = true;
    if (comp.missingErp && state.features.erpSystem && $("details-prod-erp")) $("details-prod-erp").open = true;

    comp.missingFieldIds.forEach((fid) => $(fid)?.classList.add("field-missing-highlight"));
    const firstMissing = comp.missingFieldIds.map((fid) => $(fid)).find(Boolean);
    if (firstMissing) {
      setTimeout(() => {
        firstMissing.scrollIntoView({ behavior: "smooth", block: "center" });
        firstMissing.focus();
      }, 120);
    }
  }
}

/* نافذة التحليل المالي والمخزني الكامل للكتاب الواحد + فسخ العقد */
function openBookDetailModal(bookId) {
  const b = state.products.find((p) => p.id === bookId);
  if (!b) return;
  const bookSales = state.sales.filter((s) => s.bookId === b.id);
  const rev = bookSales.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
  const authCut = bookSales.reduce((s, x) => s + Number(x.authorCut || 0), 0);
  let allocExp = 0;
  state.expenses.forEach((e) => {
    if (Array.isArray(e.bookIds) && e.bookIds.includes(b.id)) allocExp += Number(e.amount || 0) / e.bookIds.length;
  });
  const netBook = rev - authCut - allocExp;
  const contract = getContractStatus(b);

  $("mbd-title").textContent = `تحليل وتفاصيل الكتاب: ${b.title}`;
  $("mbd-body").innerHTML = `
    <div class="wallet-summary-grid">
      <div class="calc-res-box"><span>إجمالي المبيعات</span><strong class="money-pos">${formatMoney(rev)}</strong></div>
      <div class="calc-res-box"><span>نصيب المؤلف (${b.royaltyRate || 0}%)</span><strong>${formatMoney(authCut)}</strong></div>
      <div class="calc-res-box"><span>مصاريف وحملات</span><strong class="money-neg">${formatMoney(allocExp)}</strong></div>
    </div>
    <div class="glass-inset" style="padding:12px;font-size:0.84rem;display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;">
      <div>
        <strong>صافي ربح الدار من الكتاب:</strong> <span class="${netBook >= 0 ? "money-pos" : "money-neg"}">${formatMoney(netBook)}</span><br>
        <strong>المبيعات:</strong> ${Number(b.copiesSold || 0)} ورقية · ${Number(b.digitalCopiesSold || 0)} رقمية · <strong>المخزون الورقي:</strong> ${Number(b.stock || 0)} نسخة
      </div>
      <div>
        <span class="pill-tag ${contract.cls}">${contract.label}</span>
        <div class="field-hint" style="margin-top:4px;">بداية العقد: ${b.contractDate || "—"} (${b.contractMonths || 24} شهر)</div>
      </div>
    </div>
    <div class="inline-actions" style="justify-content:flex-end;padding-top:10px;border-top:1px solid var(--border-subtle);">
      <button type="button" class="btn btn-soft btn-sm" id="btn-mbd-edit">تعديل واستكمال</button>
      <button type="button" class="btn btn-success btn-sm" id="btn-mbd-sell">تسجيل بيع للكتاب</button>
      ${isAdmin() ? `<button type="button" class="btn btn-danger btn-sm" id="btn-mbd-term">${b.isTerminated ? "إعادة تفعيل العقد" : "فسخ العقد"}</button>` : ""}
    </div>`;

  $("btn-mbd-edit")?.addEventListener("click", () => openProductModal(b.id, true));
  $("btn-mbd-sell")?.addEventListener("click", () => { openDirectSaleModal(b.id); });
  $("btn-mbd-term")?.addEventListener("click", () => {
    askSafetyConfirm({
      title: b.isTerminated ? "إعادة تفعيل عقد الكتاب" : "فسخ عقد الكتاب",
      type: b.isTerminated ? "ok" : "danger",
      impacts: [{ kind: b.isTerminated ? "pos" : "neg", text: b.isTerminated ? "سيعود العقد سارياً للكتاب." : "سيُوسم العقد كمفسوخ ويُوقف البيع الورقي للكتاب." }],
      onConfirm: async () => {
        await updateDoc(doc(db, "products", b.id), { isTerminated: !b.isTerminated, updatedAt: serverTimestamp() });
        await logAudit("تحديث حالة عقد", `${!b.isTerminated ? "فسخ" : "تفعيل"} عقد كتاب «${b.title}»`, b.id);
        showToast("تم تحديث حالة العقد", "", "success");
      }
    });
  });

  openModal("modal-book-detail");
}

/* نافذة التقارير الجاهزة للمؤلف (ترحيب + كشف حساب + تحديث بنكي) مع واتساب وبريد */
function openAuthorReportModal(authorId) {
  const a = state.authors.find((x) => x.id === authorId);
  if (!a) return;
  $("mar-author-id").value = a.id;
  $("mar-title").textContent = `تقرير ورسالة رسمية للمؤلف: ${a.name}`;
  buildAuthorReportText();
  openModal("modal-author-report");
}

function buildAuthorReportText() {
  const a = state.authors.find((x) => x.id === $("mar-author-id").value);
  if (!a) return;
  const type = $("mar-type").value;
  const storeName = state.store?.storeName || "دار صفقات كتابية";
  const storeUrl = state.store?.storeUrl || DEFAULT_STORE_URL;
  const aBooks = state.products.filter((p) => !p.trashed && (p.authorId === a.id || (a.email && normEmail(p.authorEmail) === normEmail(a.email))));
  const aSales = state.sales.filter((s) => s.authorId === a.id || (a.email && normEmail(s.authorEmail) === normEmail(a.email)));
  const aPayouts = state.payouts.filter((p) => p.authorId === a.id);

  const earned = aSales.reduce((s, x) => s + Number(x.authorCut || 0), 0);
  const paid = aPayouts.reduce((s, p) => s + Number(p.amount || 0), 0);
  const bal = Math.max(0, earned - paid);
  const paper = aSales.filter((s) => s.copyFormat !== "digital").reduce((s, x) => s + Number(x.qty || 0), 0);
  const dig = aSales.filter((s) => s.copyFormat === "digital").reduce((s, x) => s + Number(x.qty || 0), 0);

  let txt = "";
  if (type === "welcome") {
    txt = `السلام عليكم أ. ${a.name}\nأهلاً بك في ${storeName}.\n\nتم اعتماد ملفك وربط أعمالك بحسابك الموحّد في موقع الدار:\n${storeUrl}\nالبريد المعتمد للدخول: ${a.email || "—"}\n\nنتمنى لك كل التوفيق والانتشار الدائم لإصداراتك.`;
  } else if (type === "bank_fix") {
    txt = `تحية طيبة أ. ${a.name}،\nنرجو منكم تزويدنا ببياناتكم البنكية أو تحديثها (الاسم الرباعي، اسم البنك أو المحفظة، رقم الحساب / IBAN، والدولة) لنتمكن من تحويل مستحقاتكم المالية من ${storeName} دون تأخير.`;
  } else {
    const lines = aBooks.map((b) => {
      const bSales = aSales.filter((s) => s.bookId === b.id);
      const bCut = bSales.reduce((s, x) => s + Number(x.authorCut || 0), 0);
      return `• ${b.title}: ورقي (${Number(b.copiesSold || 0)}) · رقمي (${Number(b.digitalCopiesSold || 0)}) · حصتكم: ${formatMoney(bCut)}`;
    }).join("\n");
    txt = `كشف حساب المؤلف | أ. ${a.name}\n${storeName} • ${todayStr()}\n\n${lines || "• لا توجد مبيعات مسجلة بعد"}\n\n- إجمالي النسخ الورقية المباعة: ${paper}\n- إجمالي النسخ الإلكترونية المباعة: ${dig}\n- إجمالي الأرباح المحققة: ${formatMoney(earned)}\n- إجمالي الحوالات المسددة: ${formatMoney(paid)}\n- الرصيد المتبقي للسحب: ${formatMoney(bal)}`;
  }
  $("mar-text").value = txt;
}

function renderSectionsModalList() {
  const box = $("sections-manage-list");
  if (!box) return;
  box.innerHTML = state.sections.map((s) => `<div class="row-item"><strong>${esc(s.name)}</strong><button type="button" class="btn btn-danger btn-xs" data-del-doc="sections|${esc(s.id)}|القسم ${esc(s.name)}">حذف</button></div>`).join("");
}

function openBundleModal(editId = "") {
  populateSelectsForModals();
  $("form-bundle").reset();
  const bn = editId ? state.bundles.find((x) => x.id === editId) : null;
  $("bundle-id").value = bn ? bn.id : "";
  $("mb-heading").textContent = bn ? `تعديل البكج: ${bn.title}` : "إنشاء بكج عرض جماعي";
  if (bn) {
    $("bundle-title").value = bn.title || "";
    $("bundle-desc").value = bn.description || "";
    $("bundle-price").value = bn.price || "";
    $("bundle-active").checked = bn.active !== false;
    $$("#bundle-books-checklist input").forEach((c) => { c.checked = (bn.bookIds || []).includes(c.value); });
  }
  recalcBundleSavings();
  openModal("modal-bundle");
}

function recalcBundleSavings() {
  const ids = $$("#bundle-books-checklist input:checked").map((c) => c.value);
  const orig = ids.reduce((s, id) => s + Number(state.products.find((p) => p.id === id)?.price || 0), 0);
  const price = Number($("bundle-price").value || 0);
  const save = Math.max(0, orig - price);
  const pct = orig > 0 ? Math.round((save / orig) * 100) : 0;
  $("bundle-orig-total").textContent = formatMoney(orig);
  $("bundle-savings-label").textContent = `${formatMoney(save)} (${pct}%)`;
}

function populateSettingsForms() {
  const s = state.store || {};
  $("set-store-name").value = s.storeName || "دار صفقات كتابية";
  $("set-tagline").value = s.tagline || "";
  $("set-store-url").value = s.storeUrl || DEFAULT_STORE_URL;
  $("set-whatsapp").value = s.whatsapp || "";
  $("set-email").value = s.email || "";
  $("set-app-url").value = s.readerAppUrl || "";
  $("set-shipping-fee").value = s.shippingFee ?? 0;
  $("set-currency-symbol").value = s.currencySymbol || "ج.م";
  $("set-currency-code").value = s.currencyCode || "EGP";
  $("set-payment-instructions").value = s.paymentInstructions || "";
  $("set-min-price-floor").value = s.minPriceFloorPct ?? 35;
  $("set-pg-provider").value = s.paymentGateway?.provider || "none";
  $("set-pg-public-key").value = s.paymentGateway?.publicKey || "";

  const hasLogo = Boolean(s.logoUrl);
  $("set-logo-preview").classList.toggle("hidden", !hasLogo);
  $("btn-del-logo").classList.toggle("hidden", !hasLogo);
  if (hasLogo) $("set-logo-preview").src = s.logoUrl;

  populateDevForm();
}

function populateDevForm() {
  const f = { ...DEFAULT_FEATURES, ...(state.store?.features || {}) };
  const t = { ...DEFAULT_THEME, ...(state.store?.theme || {}) };
  const l = { ...DEFAULT_LAYOUT, ...(state.store?.layout || {}) };

  $("dev-feat-erp").checked = Boolean(f.erpSystem);
  $("dev-feat-author-fin").checked = Boolean(f.showAuthorFinancials);
  $("dev-feat-sub-share").checked = Boolean(f.subRevenueShare);
  $("dev-feat-tasks").checked = Boolean(f.teamTasks);
  $("dev-feat-bundles").checked = f.bundlesEnabled !== false;
  $("dev-feat-digital").checked = Boolean(f.digitalLibrary);
  $("dev-feat-payments").checked = Boolean(f.onlinePayments);

  $("dev-color-brand").value = t.brand;
  $("dev-color-accent").value = t.accent;
  $("dev-color-ink").value = t.ink;
  $("dev-color-ink-sec").value = t.inkSec;
  $("dev-color-bg").value = t.bg;
  $("dev-color-bg-alt").value = t.bgAlt;
  $("dev-color-orb1").value = t.orb1;
  $("dev-color-orb2").value = t.orb2;
  $("dev-color-orb3").value = t.orb3;
  $("dev-glass-alpha").value = t.glassAlpha;
  $("dev-glass-alpha-val").textContent = `${t.glassAlpha}%`;
  $("dev-animated-bg").checked = t.animatedBg !== false;

  $("dev-layout-cols").value = String(l.gridCols || 4);
  $("dev-layout-logo-h").value = l.logoHeight || 40;
  $("dev-logo-h-val").textContent = `${l.logoHeight || 40}px`;
  $("dev-ann-enabled").checked = Boolean(l.announcementEnabled);
  $("dev-ann-text").value = l.announcementText || "";
  $("dev-ann-link").value = l.announcementLink || "";
  $("dev-show-authors").checked = l.showAuthors !== false;
  $("dev-show-bookstores").checked = l.showBookstores !== false;
  $("dev-show-events").checked = l.showEvents !== false;
  $("dev-show-reviews").checked = l.showReviews !== false;
  $("dev-show-rawi").checked = Boolean(l.showRawiAssistant);

  const setImg = (url, prevId, btnId) => {
    const ok = Boolean(url);
    $(prevId).classList.toggle("hidden", !ok);
    $(btnId).classList.toggle("hidden", !ok);
    if (ok) $(prevId).src = url;
  };
  setImg(state.store?.faviconUrl, "dev-favicon-preview", "btn-del-favicon");
  setImg(state.store?.ogImageUrl, "dev-og-preview", "btn-del-og");
  setImg(state.store?.siteIconUrl, "dev-siteicon-preview", "btn-del-siteicon");

  $("dev-bridge-url").value = state.bridgeUrl || DEFAULT_BRIDGE_URL;
  $("dev-owner-email").value = state.accessDoc?.ownerEmail || FALLBACK_OWNER;
  renderSysadminsList();
}

function renderSysadminsList() {
  const box = $("dev-sysadmins-list");
  if (!box) return;
  box.innerHTML = state.sysadminEmails.map((em) => {
    const locked = FALLBACK_SYSADMINS.includes(em);
    return `<span class="sysadmin-chip" dir="ltr">${esc(em)}${locked ? "" : `<button type="button" data-del-sysadmin="${esc(em)}" title="إزالة">✕</button>`}</span>`;
  }).join("");
}

/* ==========================================================================
   11. ربط الأحداث والتفاعلات الكاملة
   ========================================================================== */

function switchTab(tabId) {
  state.activeTab = tabId;
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabId}`));
  $$(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.tab === tabId));
  const [t, sub] = TAB_TITLES[tabId] || ["لوحة التحكم", ""];
  $("topbar-page-title").textContent = t;
  $("topbar-page-sub").textContent = sub;
  $("admin-sidebar").classList.remove("open");
  $("sidebar-backdrop").classList.add("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function bindEvents() {
  $("btn-google-login")?.addEventListener("click", async () => {
    try { await signInWithPopup(auth, googleProvider); }
    catch (err) {
      if (err.code === "auth/popup-blocked") await signInWithRedirect(auth, googleProvider);
      else showToast("تعذّر الدخول", err.message, "error");
    }
  });
  $("btn-logout")?.addEventListener("click", () => signOut(auth));

  $("btn-open-sidebar")?.addEventListener("click", () => { $("admin-sidebar").classList.add("open"); $("sidebar-backdrop").classList.remove("hidden"); });
  $("btn-close-sidebar")?.addEventListener("click", () => { $("admin-sidebar").classList.remove("open"); $("sidebar-backdrop").classList.add("hidden"); });
  $("sidebar-backdrop")?.addEventListener("click", () => { $("admin-sidebar").classList.remove("open"); $("sidebar-backdrop").classList.add("hidden"); });
  $$(".nav-item[data-tab]").forEach((btn) => btn.addEventListener("click", () => {
    if (btn.dataset.tab === "audit") { state.inspectStaffEmail = ""; state.inspectStaffName = ""; }
    switchTab(btn.dataset.tab);
  }));

  $$(".modal-close").forEach((b) => b.addEventListener("click", closeAllModals));
  $("btn-sc-cancel")?.addEventListener("click", closeAllModals);
  $("modal-backdrop")?.addEventListener("click", (e) => { if (e.target === $("modal-backdrop")) closeAllModals(); });
  $("btn-sc-confirm")?.addEventListener("click", async () => {
    const cb = state.safetyCb;
    closeAllModals();
    if (cb) await cb();
  });

  // أزرار سريعة
  $("btn-ov-quick-book")?.addEventListener("click", () => openProductModal());
  $("btn-ov-quick-sale")?.addEventListener("click", () => openDirectSaleModal());
  $("btn-ov-quick-task")?.addEventListener("click", () => openTaskModal());
  $("btn-ov-goto-incomplete")?.addEventListener("click", () => { state.catFilter = "incomplete"; switchTab("catalog"); renderCatalog(); });

  // الكتب والأقسام + إنشاء الكاتب السريع من داخل نافذة الكتاب
  $("btn-add-product")?.addEventListener("click", () => openProductModal());
  $("btn-add-section")?.addEventListener("click", () => { renderSectionsModalList(); openModal("modal-sections"); });
  $("catalog-search")?.addEventListener("input", renderCatalog);
  $$("[data-cat-filter]").forEach((b) => b.addEventListener("click", () => {
    state.catFilter = b.dataset.catFilter;
    $$("[data-cat-filter]").forEach((x) => x.classList.toggle("active", x === b));
    renderCatalog();
  }));

  $("btn-quick-author-toggle")?.addEventListener("click", () => {
    $("quick-author-inline").classList.toggle("hidden");
    if (!$("quick-author-inline").classList.contains("hidden")) $("qa-name").focus();
  });
  $("btn-qa-close")?.addEventListener("click", () => $("quick-author-inline").classList.add("hidden"));
  $("btn-qa-save")?.addEventListener("click", async () => {
    const name = $("qa-name").value.trim();
    if (!name) return showToast("أدخل اسم الكاتب", "", "warning");
    const btn = $("btn-qa-save");
    btn.disabled = true;
    try {
      const ref = await addDoc(collection(db, "authors"), {
        name,
        email: normEmail($("qa-email").value),
        phone: $("qa-phone").value.trim(),
        visible: true,
        restricted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      // إضافة فورية في القائمة واختياره مباشرة دون مغادرة شاشة الكتاب
      const opt = document.createElement("option");
      opt.value = ref.id;
      opt.textContent = name;
      $("prod-author").appendChild(opt);
      $("prod-author").value = ref.id;
      $("qa-name").value = "";
      $("qa-email").value = "";
      $("qa-phone").value = "";
      $("quick-author-inline").classList.add("hidden");
      updateLiveProductCompleteness();
      await logAudit("إضافة كاتب سريع", `إنشاء الكاتب «${name}» من داخل نافذة الكتاب`, ref.id);
      showToast("تم إنشاء الكاتب واختياره", name, "success");
    } catch (err) {
      showToast("تعذّر إنشاء الكاتب", err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  $("form-product")?.addEventListener("input", updateLiveProductCompleteness);
  $("form-product")?.addEventListener("change", updateLiveProductCompleteness);
  $("prod-title")?.addEventListener("input", () => {
    const q = normAr($("prod-title").value);
    const id = $("prod-id").value;
    const match = q.length >= 3 ? state.products.find((p) => !p.trashed && p.id !== id && normAr(p.title).includes(q)) : null;
    $("prod-dup-warning").classList.toggle("hidden", !match);
    if (match) $("prod-dup-msg").textContent = `تنبيه ذكي: يوجد كتاب بعنوان مشابه «${match.title}» — تأكد قبل الحفظ لعدم التكرار.`;
  });

  $("form-section")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("sec-name-input").value.trim();
    if (!name) return;
    await addDoc(collection(db, "sections"), { name, createdAt: serverTimestamp() });
    $("sec-name-input").value = "";
    showToast("تمت إضافة القسم", name, "success");
  });

  $("form-product")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("btn-submit-product");
    btn.disabled = true;
    try {
      const id = $("prod-id").value;
      const existing = id ? state.products.find((p) => p.id === id) : null;
      const author = state.authors.find((a) => a.id === $("prod-author").value);

      const payload = {
        title: $("prod-title").value.trim(),
        sectionId: $("prod-section").value,
        authorId: $("prod-author").value,
        authorName: author?.name || existing?.authorName || "",
        authorEmail: normEmail(author?.email || existing?.authorEmail || ""),
        price: Number($("prod-price").value || 0),
        published: $("prod-published").checked,
        featured: $("prod-featured").checked,
        summary: $("prod-summary").value.trim(),
        pages: Number($("prod-pages").value || 0) || null,
        isbn: $("prod-isbn").value.trim(),
        edition: $("prod-edition").value.trim(),
        digitalPrice: $("prod-digital-price").value !== "" ? Number($("prod-digital-price").value) : Number($("prod-price").value || 0),
        freeRead: $("prod-free-read").checked,
        authorFree: $("prod-author-free").checked,
        royaltyRate: Number($("prod-royalty").value || 20),
        contractDate: $("prod-contract-date").value,
        contractMonths: Number($("prod-contract-months").value || 24),
        stock: Number($("prod-stock").value || 0),
        contractDriveUrl: $("prod-contract-drive").value.trim(),
        printDriveUrl: $("prod-print-drive").value.trim(),
        authorAccessMode: $("prod-author-access").value,
        contractNotes: $("prod-contract-notes").value.trim(),
        updatedByName: state.displayName,
        updatedByEmail: normEmail(state.user.email),
        updatedAt: serverTimestamp()
      };

      const fFront = $("prod-cover-file").files[0];
      const fBack = $("prod-back-cover-file").files[0];
      const fSpread = $("prod-spread-cover-file").files[0];
      const fEpub = $("prod-epub-file").files[0];
      const fPreview = $("prod-preview-file").files[0];

      if (fFront) { const u = await uploadToR2(fFront, "covers"); payload.coverUrl = u.url; payload.coverKey = u.key; }
      if (fBack) { const u = await uploadToR2(fBack, "covers"); payload.backCoverUrl = u.url; payload.backCoverKey = u.key; }
      if (fSpread) { const u = await uploadToR2(fSpread, "covers"); payload.spreadCoverUrl = u.url; payload.spreadCoverKey = u.key; }
      if (fEpub) { const u = await uploadToR2(fEpub, "books"); payload.epubKey = u.key; payload.digitalAvailable = true; }
      if (fPreview) { const u = await uploadToR2(fPreview, "previews"); payload.previewUrl = u.url; payload.previewKey = u.key; }

      if (id) {
        await updateDoc(doc(db, "products", id), payload);
        await logAudit("تحديث واستكمال كتاب", `تحديث كتاب «${payload.title}»`, id);
      } else {
        payload.createdByName = state.displayName;
        payload.createdByEmail = normEmail(state.user.email);
        payload.copiesSold = 0;
        payload.digitalCopiesSold = 0;
        payload.trashed = false;
        payload.createdAt = serverTimestamp();
        const whId = $("prod-warehouse").value;
        if (whId) payload.warehouseStocks = { [whId]: payload.stock };
        const ref = await addDoc(collection(db, "products"), payload);
        await logAudit("إضافة كتاب جديد", `رفع كتاب «${payload.title}» بواسطة ${state.displayName}`, ref.id);
      }
      closeAllModals();
      showToast("تم حفظ الكتاب بنجاح", "", "success");
    } catch (err) {
      showToast("تعذّر الحفظ", err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  // البكجات والكوبونات والمؤلفون وتقاريرهم
  $("btn-add-bundle")?.addEventListener("click", () => openBundleModal());
  $("bundle-books-checklist")?.addEventListener("change", recalcBundleSavings);
  $("bundle-price")?.addEventListener("input", recalcBundleSavings);
  $("bundle-books-search")?.addEventListener("input", (e) => {
    const q = normAr(e.target.value);
    $$("#bundle-books-checklist .check-tile").forEach((el) => { el.style.display = !q || normAr(el.textContent).includes(q) ? "flex" : "none"; });
  });
  $("form-bundle")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bookIds = $$("#bundle-books-checklist input:checked").map((c) => c.value);
    if (bookIds.length < 2) return showToast("اختر كتابين على الأقل", "البكج الجماعي يضم كتابين فأكثر.", "warning");
    const id = $("bundle-id").value;
    const payload = {
      title: $("bundle-title").value.trim(),
      description: $("bundle-desc").value.trim(),
      price: Number($("bundle-price").value || 0),
      bookIds,
      active: $("bundle-active").checked,
      updatedAt: serverTimestamp()
    };
    const f = $("bundle-image-file").files[0];
    if (f) payload.imageUrl = (await uploadToR2(f, "covers")).url;
    if (id) await updateDoc(doc(db, "bundles", id), payload);
    else { payload.createdAt = serverTimestamp(); await addDoc(collection(db, "bundles"), payload); }
    await logAudit("حفظ بكج عرض جماعي", `بكج «${payload.title}» بسعر ${formatMoney(payload.price)}`);
    closeAllModals();
    showToast("تم حفظ البكج بنجاح", "", "success");
  });

  $("btn-add-coupon")?.addEventListener("click", () => { populateSelectsForModals(); $("form-coupon").reset(); $("cp-books-wrap").classList.add("hidden"); openModal("modal-coupon"); });
  $("cp-type")?.addEventListener("change", (e) => {
    const v = e.target.value;
    $("cp-books-wrap").classList.toggle("hidden", !v.startsWith("book_"));
    $("cp-val-label").textContent = v === "free_sub" ? "عدد أيام الاشتراك *" : v.includes("percent") ? "نسبة الخصم (%) *" : "مبلغ الخصم الثابت *";
  });
  $("form-coupon")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("cp-code").value.trim().toUpperCase().replace(/\s+/g, "");
    const type = $("cp-type").value;
    const bookIds = type.startsWith("book_") ? $$("#cp-books-checklist input:checked").map((c) => c.value) : [];
    if (type.startsWith("book_") && !bookIds.length) return showToast("اختر الكتب المستهدفة للكوبون", "", "warning");
    await setDoc(doc(db, "coupons", code), {
      type,
      value: Number($("cp-value").value || 0),
      subDays: type === "free_sub" ? Number($("cp-value").value || 30) : 0,
      bookIds,
      maxUses: Number($("cp-max-uses").value || 50),
      usedCount: 0,
      expiresAt: $("cp-expires").value || "",
      allowStack: $("cp-allow-stack").checked,
      active: $("cp-active").checked,
      createdAt: serverTimestamp()
    });
    await logAudit("إنشاء كوبون ذكي", `${code} (${type})`);
    closeAllModals();
    showToast("تم حفظ الكوبون", code, "success");
  });

  $("btn-add-author")?.addEventListener("click", () => { $("form-author").reset(); $("auth-id").value = ""; $("ma-heading").textContent = "إضافة مؤلف جديد"; openModal("modal-author"); });
  $("authors-search")?.addEventListener("input", renderAuthors);
  $("form-author")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("auth-id").value;
    const payload = {
      name: $("auth-name").value.trim(),
      email: normEmail($("auth-email").value),
      phone: $("auth-phone").value.trim(),
      bio: $("auth-bio").value.trim(),
      bankMethod: $("auth-bank-method").value.trim(),
      bankAccount: $("auth-bank-account").value.trim(),
      bankHolder: $("auth-bank-holder").value.trim(),
      bankCountry: $("auth-bank-country").value.trim(),
      visible: $("auth-visible").checked,
      restricted: $("auth-restricted").checked,
      updatedAt: serverTimestamp()
    };
    const f = $("auth-photo-file").files[0];
    if (f) payload.photoUrl = (await uploadToR2(f, "authors")).url;
    if (id) await updateDoc(doc(db, "authors", id), payload);
    else { payload.createdAt = serverTimestamp(); await addDoc(collection(db, "authors"), payload); }
    await logAudit("حفظ ملف مؤلف", payload.name);
    closeAllModals();
    showToast("تم حفظ ملف المؤلف", "", "success");
  });

  $("mar-type")?.addEventListener("change", buildAuthorReportText);
  $("btn-mar-copy")?.addEventListener("click", () => { navigator.clipboard.writeText($("mar-text").value); showToast("تم نسخ النص", "", "success"); });
  $("btn-mar-whatsapp")?.addEventListener("click", () => {
    const a = state.authors.find((x) => x.id === $("mar-author-id").value);
    if (!a?.phone) return showToast("لا يوجد رقم واتساب محفوظ لهذا المؤلف", "يمكنك نسخ النص أو إضافة الرقم من تعديل المؤلف.", "warning");
    window.open(buildWhatsAppUrl(a.phone, $("mar-text").value), "_blank");
  });
  $("btn-mar-email")?.addEventListener("click", () => {
    const a = state.authors.find((x) => x.id === $("mar-author-id").value);
    if (!a?.email) return showToast("لا يوجد بريد محفوظ لهذا المؤلف", "", "warning");
    window.location.href = `mailto:${encodeURIComponent(a.email)}?subject=${encodeURIComponent("بيان رسمي | " + (state.store?.storeName || "دار صفقات كتابية"))}&body=${encodeURIComponent($("mar-text").value)}`;
  });

  // الطلبات والمالية
  $$("[data-ord-filter]").forEach((b) => b.addEventListener("click", () => {
    state.ordFilter = b.dataset.ordFilter;
    $$("[data-ord-filter]").forEach((x) => x.classList.toggle("active", x === b));
    renderOrders();
  }));

  $$(".js-chart-type").forEach((b) => b.addEventListener("click", () => {
    state.chartType = b.dataset.ctype;
    $$(".js-chart-type").forEach((x) => { x.className = `btn ${x === b ? "btn-primary" : "btn-ghost"} btn-xs js-chart-type`; });
    renderErpChart();
  }));

  $("btn-erp-new-sale")?.addEventListener("click", () => openDirectSaleModal());
  $("btn-erp-new-expense")?.addEventListener("click", () => { populateSelectsForModals(); $("form-expense").reset(); $("exp-books-wrap").classList.add("hidden"); $("exp-event-wrap").classList.add("hidden"); openModal("modal-expense"); });
  $("btn-erp-new-payout")?.addEventListener("click", () => { populateSelectsForModals(); $("form-payout").reset(); $("pay-bank-preview").textContent = "اختر المؤلف لعرض بياناته البنكية."; openModal("modal-payout"); });

  ["ds-book", "ds-format", "ds-qty", "ds-disc"].forEach((id) => $(id)?.addEventListener("input", recalcDirectSale));
  $("form-direct-sale")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const b = state.products.find((p) => p.id === $("ds-book").value);
    if (!b) return;
    const fmt = $("ds-format").value;
    const qty = Math.max(1, Number($("ds-qty").value || 1));
    if (fmt === "paper" && Number(b.stock || 0) < qty) return showToast("مخزون غير كافٍ", `المتوفر (${Number(b.stock || 0)}) نسخة فقط.`, "error");
    const disc = Number($("ds-disc").value || 0);
    const unit = fmt === "digital" ? Number(b.digitalPrice || b.price || 0) : Number(b.price || 0);
    const total = Number((qty * unit * (1 - disc / 100)).toFixed(2));
    const authorCut = Number((total * (Number(b.royaltyRate || 0) / 100)).toFixed(2));
    const whId = $("ds-wh").value;
    const channel = $("ds-channel").value;
    const eventId = $("ds-event").value;

    askSafetyConfirm({
      title: "تأكيد تسجيل عملية البيع",
      type: "ok",
      impacts: [
        { kind: "pos", text: `إضافة ${formatMoney(total)} للسجل المالي (نصيب المؤلف: ${formatMoney(authorCut)}).` },
        fmt === "paper" ? { kind: "neg", text: `خصم (${qty}) نسخة ورقية من مخزون «${b.title}».` } : { kind: "pos", text: "نسخة إلكترونية: لا تخصم من المخزون الورقي." }
      ],
      onConfirm: async () => {
        await recordSingleSaleAndStock(b, fmt, qty, total, authorCut, channel, whId, eventId);
        await logAudit("تسجيل بيع مباشر", `بيع (${qty}) نسخة من «${b.title}» بمبلغ ${formatMoney(total)}`, b.id);
        showToast("تم توثيق البيع بنجاح", "", "success");
      }
    });
  });

  $("exp-scope")?.addEventListener("change", (e) => {
    $("exp-books-wrap").classList.toggle("hidden", e.target.value !== "books");
    $("exp-event-wrap").classList.toggle("hidden", e.target.value !== "event");
  });
  $("form-expense")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = $("exp-title").value.trim();
    const amount = Number($("exp-amount").value || 0);
    const category = $("exp-cat").value;
    const scope = $("exp-scope").value;
    const bookIds = scope === "books" ? $$("#exp-books-checklist input:checked").map((c) => c.value) : [];
    const eventId = scope === "event" ? $("exp-event").value : "";

    askSafetyConfirm({
      title: "تأكيد تسجيل مصروف",
      type: "danger",
      impacts: [{ kind: "neg", text: `خصم ${formatMoney(amount)} من صافي محفظة الدار (${title}).` }],
      onConfirm: async () => {
        await addDoc(collection(db, "expenses"), { title, amount, category, scope, bookIds, eventId, addedBy: state.displayName, dateString: todayStr(), createdAt: serverTimestamp() });
        await logAudit("تسجيل مصروف", `${title} بقيمة ${formatMoney(amount)}`);
        showToast("تم توثيق المصروف", "", "success");
      }
    });
  });

  $("pay-author")?.addEventListener("change", (e) => {
    const a = state.authors.find((x) => x.id === e.target.value);
    $("pay-bank-preview").textContent = a?.bankAccount ? `البنك/الطريقة: ${a.bankMethod || ""} · المستفيد: ${a.bankHolder || a.name} · الحساب: ${a.bankAccount}` : "لم تُسجل بيانات بنكية لهذا المؤلف بعد.";
  });
  $("form-payout")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const a = state.authors.find((x) => x.id === $("pay-author").value);
    if (!a) return;
    const amount = Number($("pay-amount").value || 0);
    const method = $("pay-method").value.trim();
    const notes = $("pay-notes").value.trim();
    const file = $("pay-receipt-file").files[0];

    askSafetyConfirm({
      title: "تأكيد صرف دفعة لمؤلف",
      type: "warn",
      impacts: [{ kind: "neg", text: `تسجيل حوالة بمبلغ ${formatMoney(amount)} للمؤلف «${a.name}» وخصمها من رصيده.` }],
      onConfirm: async () => {
        const receiptUrl = file ? (await uploadToR2(file, "receipts")).url : "";
        await addDoc(collection(db, "payouts"), { authorId: a.id, authorName: a.name, authorEmail: normEmail(a.email), amount, method, notes, receiptUrl, paidBy: state.displayName, dateString: todayStr(), createdAt: serverTimestamp() });
        await logAudit("صرف دفعة لمؤلف", `تحويل ${formatMoney(amount)} للمؤلف ${a.name}`);
        showToast("تم توثيق الدفعة بنجاح", "", "success");
      }
    });
  });

  $$("[data-frange]").forEach((b) => b.addEventListener("click", () => {
    $$("[data-frange]").forEach((x) => x.classList.toggle("active", x === b));
    const r = b.dataset.frange;
    const now = new Date();
    const to = todayStr();
    state.finFrom = r === "today" ? to : r === "week" ? new Date(now - 7 * 86400000).toISOString().split("T")[0] : r === "month" ? new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0] : "";
    state.finTo = r === "all" ? "" : to;
    $("fin-date-from").value = state.finFrom;
    $("fin-date-to").value = state.finTo;
    renderErpFinance();
  }));
  $("btn-fin-apply-dates")?.addEventListener("click", () => { state.finFrom = $("fin-date-from").value; state.finTo = $("fin-date-to").value; renderErpFinance(); });

  $("btn-calc-sub-share")?.addEventListener("click", () => {
    const pool = Number($("sub-pool-total").value || 0) * (Number($("sub-pool-pct").value || 0) / 100);
    const activeBooks = state.products.filter((p) => !p.trashed && p.digitalAvailable);
    const perAuthor = new Map();
    activeBooks.forEach((b) => {
      const k = b.authorName || "مؤلف";
      perAuthor.set(k, (perAuthor.get(k) || 0) + Math.max(1, Number(b.digitalCopiesSold || 0) + 1));
    });
    const totalWeight = Array.from(perAuthor.values()).reduce((s, v) => s + v, 0) || 1;
    $("sub-share-result").innerHTML = `<div class="alert-box alert-info">صندوق المؤلفين القابل للتوزيع: <strong>${formatMoney(pool)}</strong></div>` +
      Array.from(perAuthor.entries()).map(([name, w]) => `<div class="row-item"><strong>${esc(name)}</strong><strong class="money-pos">${formatMoney((pool * w) / totalWeight)}</strong></div>`).join("");
  });

  // المستودعات والطبعات والأمانة
  $("btn-add-warehouse")?.addEventListener("click", () => { $("form-warehouse").reset(); openModal("modal-warehouse"); });
  $("form-warehouse")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await addDoc(collection(db, "warehouses"), { name: $("wh-name").value.trim(), location: $("wh-location").value.trim(), createdAt: serverTimestamp() });
    closeAllModals();
    showToast("تمت إضافة المستودع", "", "success");
  });

  $("btn-add-edition")?.addEventListener("click", () => { populateSelectsForModals(); $("form-edition").reset(); $("ed-from-wrap").classList.add("hidden"); openModal("modal-edition"); });
  $("ed-type")?.addEventListener("change", (e) => $("ed-from-wrap").classList.toggle("hidden", e.target.value !== "transfer"));
  $("form-edition")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const opType = $("ed-type").value;
    const b = state.products.find((p) => p.id === $("ed-book").value);
    if (!b) return;
    const qty = Math.max(1, Number($("ed-qty").value || 1));
    const fromWh = $("ed-from-wh").value;
    const toWh = $("ed-to-wh").value;
    const title = $("ed-title").value.trim() || (opType === "transfer" ? "نقل مخزني" : "طبعة جديدة");

    askSafetyConfirm({
      title: opType === "transfer" ? "تأكيد نقل المخزون" : "تأكيد إضافة طبعة جديدة",
      type: "ok",
      impacts: [{ kind: "pos", text: `${opType === "transfer" ? "نقل" : "إضافة"} (${qty}) نسخة من «${b.title}».` }],
      onConfirm: async () => {
        const whStocks = { ...(b.warehouseStocks || {}) };
        if (opType === "transfer") {
          whStocks[fromWh] = Math.max(0, Number(whStocks[fromWh] ?? b.stock ?? 0) - qty);
          whStocks[toWh] = Number(whStocks[toWh] || 0) + qty;
          await updateDoc(doc(db, "products", b.id), { warehouseStocks: whStocks });
        } else {
          whStocks[toWh] = Number(whStocks[toWh] || 0) + qty;
          await updateDoc(doc(db, "products", b.id), { stock: Number(b.stock || 0) + qty, warehouseStocks: whStocks, edition: title });
        }
        await addDoc(collection(db, "editions"), { opType, bookId: b.id, bookTitle: b.title, qty, fromWh, toWh, title, addedBy: state.displayName, dateString: todayStr(), createdAt: serverTimestamp() });
        await logAudit(opType === "transfer" ? "نقل مخزون" : "إضافة طبعة", `${title} (${qty} نسخة) لكتاب «${b.title}»`, b.id);
        showToast("تم تحديث المستودع بنجاح", "", "success");
      }
    });
  });

  ["lt-book", "lt-qty"].forEach((id) => $(id)?.addEventListener("input", () => {
    if ($("lt-type").value !== "settle") return;
    const lib = state.bookstores.find((x) => x.id === $("lt-lib-id").value);
    const b = state.products.find((p) => p.id === $("lt-book").value);
    if (!lib || !b) return;
    const qty = Math.max(1, Number($("lt-qty").value || 1));
    $("lt-amount").value = Number((qty * Number(b.price || 0) * (1 - Number(lib.discount || 0) / 100)).toFixed(2));
  }));

  $("form-lib-tx")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const lib = state.bookstores.find((x) => x.id === $("lt-lib-id").value);
    const b = state.products.find((p) => p.id === $("lt-book").value);
    if (!lib || !b) return;
    const txType = $("lt-type").value;
    const qty = Math.max(1, Number($("lt-qty").value || 1));
    const whId = $("lt-wh").value;
    const amount = Number($("lt-amount").value || 0);
    const notes = $("lt-notes").value.trim();
    if (txType === "supply" && Number(b.stock || 0) < qty) return showToast("مخزون غير كافٍ للتوريد", "", "error");

    askSafetyConfirm({
      title: txType === "supply" ? "تأكيد توريد شحنة أمانة" : "تأكيد تصفية مبيعات مكتبة",
      type: txType === "supply" ? "warn" : "ok",
      impacts: txType === "supply"
        ? [{ kind: "neg", text: `خصم (${qty}) نسخة من المستودع وتسجيلها عهدة أمانة على «${lib.name}».` }]
        : [{ kind: "pos", text: `اعتماد بيع (${qty}) نسخة وتحصيل ${formatMoney(amount)} وإضافة نسبة المؤلف.` }],
      onConfirm: async () => {
        if (txType === "supply") {
          await updateDoc(doc(db, "products", b.id), { stock: Math.max(0, Number(b.stock || 0) - qty) });
          await addDoc(collection(db, "library_transactions"), { txType, libraryId: lib.id, libraryName: lib.name, bookId: b.id, bookTitle: b.title, qty, whId, notes, dateString: todayStr(), createdAt: serverTimestamp() });
        } else {
          const authorCut = Number((amount * (Number(b.royaltyRate || 0) / 100)).toFixed(2));
          await recordSingleSaleAndStock(b, "paper", qty, amount, authorCut, `تصفية مكتبة: ${lib.name}`);
          await addDoc(collection(db, "library_transactions"), { txType, libraryId: lib.id, libraryName: lib.name, bookId: b.id, bookTitle: b.title, qty, amount, notes, dateString: todayStr(), createdAt: serverTimestamp() });
        }
        await logAudit(txType === "supply" ? "توريد لمكتبة" : "تصفية مكتبة", `${qty} نسخة من «${b.title}» — ${lib.name}`);
        showToast("تم تنفيذ العملية بنجاح", "", "success");
      }
    });
  });

  // المعارض (مع كاشف التكرار)، المكتبات، المهام + تقرير الإنجاز، التذاكر، التوجيهات، الموظفون
  $("btn-add-event")?.addEventListener("click", () => { populateSelectsForModals(); $("form-event").reset(); $("ev-id").value = ""; $("ev-dup-warning").classList.add("hidden"); openModal("modal-event"); });
  $("ev-title")?.addEventListener("input", () => {
    const q = normAr($("ev-title").value);
    const id = $("ev-id").value;
    const m = q.length >= 3 ? state.events.find((ev) => ev.id !== id && normAr(ev.title).includes(q)) : null;
    $("ev-dup-warning").classList.toggle("hidden", !m);
    if (m) $("ev-dup-msg").textContent = `تنبيه ذكي: يوجد معرض بعنوان مشابه «${m.title}» بتاريخ ${m.startDate || "—"}.`;
  });
  $("form-event")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("ev-id").value;
    const payload = {
      title: $("ev-title").value.trim(),
      location: $("ev-location").value.trim(),
      startDate: $("ev-start").value,
      endDate: $("ev-end").value,
      budget: Number($("ev-budget").value || 0),
      description: $("ev-desc").value.trim(),
      published: $("ev-published").checked,
      erpTracked: $("ev-erp-tracked").checked,
      bookIds: $$("#ev-books-checklist input:checked").map((c) => c.value),
      updatedAt: serverTimestamp()
    };
    const f = $("ev-image-file").files[0];
    if (f) payload.imageUrl = (await uploadToR2(f, "events")).url;
    if (id) await updateDoc(doc(db, "events", id), payload);
    else { payload.createdAt = serverTimestamp(); await addDoc(collection(db, "events"), payload); }
    closeAllModals();
    showToast("تم حفظ المعرض بنجاح", "", "success");
  });

  $("btn-add-bookstore")?.addEventListener("click", () => { $("form-bookstore").reset(); $("bs-id").value = ""; openModal("modal-bookstore"); });
  $("form-bookstore")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("bs-id").value;
    const payload = {
      name: $("bs-name").value.trim(),
      city: $("bs-city").value.trim(),
      phone: $("bs-phone").value.trim(),
      discount: Number($("bs-discount").value || 30),
      address: $("bs-address").value.trim(),
      visible: $("bs-visible").checked,
      consignment: $("bs-consignment").checked,
      updatedAt: serverTimestamp()
    };
    if (id) await updateDoc(doc(db, "bookstores", id), payload);
    else { payload.createdAt = serverTimestamp(); await addDoc(collection(db, "bookstores"), payload); }
    closeAllModals();
    showToast("تم حفظ المكتبة", "", "success");
  });

  $("btn-add-task")?.addEventListener("click", openTaskModal);
  $$("[data-tfilter]").forEach((b) => b.addEventListener("click", () => {
    state.taskFilter = b.dataset.tfilter;
    $$("[data-tfilter]").forEach((x) => x.classList.toggle("active", x === b));
    renderTasks();
  }));
  $("form-task")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const assignedTo = $$("#task-staff-checklist input:checked").map((c) => c.value);
    if (!assignedTo.length) return showToast("اختر موظفاً واحداً على الأقل", "", "warning");
    await addDoc(collection(db, "tasks"), {
      title: $("task-title").value.trim(),
      description: $("task-desc").value.trim(),
      priority: $("task-priority").value,
      dueDate: $("task-due").value,
      bookId: $("task-book").value,
      assignedTo,
      status: "open",
      createdBy: state.displayName,
      createdAt: serverTimestamp()
    });
    await logAudit("إصدار مهمة", `مهمة «${$("task-title").value.trim()}» إلى ${assignedTo.join("، ")}`);
    closeAllModals();
    showToast("تم إصدار المهمة للفريق", "", "success");
  });

  $("form-task-complete")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("tc-task-id").value;
    const note = $("tc-note").value.trim();
    await updateDoc(doc(db, "tasks", id), {
      status: "done",
      completionNote: note,
      completedBy: state.displayName,
      completedAt: serverTimestamp()
    });
    await logAudit("إتمام مهمة", `أنجز «${$("tc-task-title").textContent}»${note ? ` — ${note}` : ""}`, id);
    closeAllModals();
    showToast("أحسنت! تم إتمام المهمة وتوثيق التقرير", "", "success");
  });

  $("form-ticket-reply")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("tr-ticket-id").value;
    const reply = $("tr-reply-text").value.trim();
    const closeAfter = $("tr-close-after").checked;
    await updateDoc(doc(db, "tickets", id), {
      adminReply: reply,
      repliedBy: state.displayName,
      repliedAt: serverTimestamp(),
      status: closeAfter ? "closed" : "open",
      updatedAt: serverTimestamp()
    });
    await logAudit("الرد على تذكرة", `الرد على التذكرة ${id.slice(0, 6)}`, id);
    closeAllModals();
    showToast("تم حفظ الرد على التذكرة", "", "success");
  });

  const openSendNotifModal = () => {
    $("form-send-notif").reset();
    const opts = `<option value="all">جميع الموظفين وفريق العمل</option>` +
      state.staff.map((s) => `<option value="${esc(s.id)}">موظف: ${esc(s.name || s.id)}</option>`).join("") +
      state.authors.filter((a) => a.email).map((a) => `<option value="${esc(normEmail(a.email))}">مؤلف: ${esc(a.name)}</option>`).join("");
    $("sn-target").innerHTML = opts;
    openModal("modal-send-notif");
  };
  $("btn-open-send-notif")?.addEventListener("click", openSendNotifModal);
  $("btn-staff-directive")?.addEventListener("click", openSendNotifModal);
  $("form-send-notif")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await addDoc(collection(db, "notifications"), {
      target: $("sn-target").value,
      priority: $("sn-priority").value,
      title: $("sn-title").value.trim(),
      body: $("sn-body").value.trim(),
      senderName: state.displayName,
      dateString: todayStr(),
      createdAt: serverTimestamp()
    });
    await logAudit("إرسال توجيه إداري", `${$("sn-title").value.trim()} ← ${$("sn-target").value}`);
    closeAllModals();
    showToast("تم إرسال التوجيه بنجاح", "", "success");
  });

  $("btn-add-staff")?.addEventListener("click", () => { $("form-staff").reset(); $("st-email").readOnly = false; $("ms-heading").textContent = "إضافة موظف جديد"; openModal("modal-staff"); });
  $("form-staff")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = normEmail($("st-email").value);
    const perms = $$("#staff-perms-grid input:checked").map((c) => c.value);
    await setDoc(doc(db, "staff", email), { name: $("st-name").value.trim(), email, title: $("st-title").value.trim(), perms, active: $("st-active").checked, updatedAt: serverTimestamp() }, { merge: true });
    await logAudit("حفظ صلاحيات موظف", `${$("st-name").value.trim()} (${email})`);
    closeAllModals();
    showToast("تم اعتماد الموظف وصلاحياته", "", "success");
  });

  $("btn-add-plan")?.addEventListener("click", () => { $("form-plan").reset(); openModal("modal-plan"); });
  $("form-plan")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await addDoc(collection(db, "plans"), { name: $("pl-name").value.trim(), price: Number($("pl-price").value || 0), days: Number($("pl-days").value || 30), description: $("pl-desc").value.trim(), createdAt: serverTimestamp() });
    closeAllModals();
    showToast("تمت إضافة الباقة", "", "success");
  });

  $("btn-grant-sub")?.addEventListener("click", () => { $("form-sub-grant").reset(); openModal("modal-sub-grant"); });
  $("form-sub-grant")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = normEmail($("sg-email").value);
    const lifetime = $("sg-lifetime").checked;
    const days = Math.max(1, Number($("sg-days").value || 30));
    await setDoc(doc(db, "subscriptions", email), {
      email,
      active: true,
      lifetime,
      expiresAt: lifetime ? null : Timestamp.fromDate(new Date(Date.now() + days * 86400000)),
      note: $("sg-note").value.trim(),
      updatedAt: serverTimestamp()
    });
    closeAllModals();
    showToast("تم تفعيل الاشتراك بنجاح", email, "success");
  });

  $("btn-add-page")?.addEventListener("click", () => { $("form-page").reset(); $("pg-id").value = ""; openModal("modal-page"); });
  $("form-page")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("pg-id").value;
    const payload = { title: $("pg-title").value.trim(), content: $("pg-content").value.trim(), published: $("pg-published").checked, updatedAt: serverTimestamp() };
    if (id) await updateDoc(doc(db, "pages", id), payload);
    else { payload.createdAt = serverTimestamp(); await addDoc(collection(db, "pages"), payload); }
    closeAllModals();
    showToast("تم حفظ الصفحة", "", "success");
  });

  // الإعدادات والعملة وحذف الشعار
  $("set-currency-preset")?.addEventListener("change", (e) => {
    const [code, sym] = e.target.value.split("|");
    if (code !== "CUSTOM") { $("set-currency-code").value = code; $("set-currency-symbol").value = sym; }
  });

  $("btn-del-logo")?.addEventListener("click", async () => {
    if (state.store?.logoKey) await deleteFromR2(state.store.logoKey);
    await setDoc(doc(db, "settings", "store"), { logoUrl: "", logoKey: "" }, { merge: true });
    showToast("تم حذف الشعار", "", "info");
  });

  $("form-store-settings")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      storeName: $("set-store-name").value.trim(),
      tagline: $("set-tagline").value.trim(),
      storeUrl: $("set-store-url").value.trim(),
      whatsapp: $("set-whatsapp").value.trim(),
      email: $("set-email").value.trim(),
      readerAppUrl: $("set-app-url").value.trim(),
      shippingFee: Number($("set-shipping-fee").value || 0),
      currencySymbol: $("set-currency-symbol").value.trim() || "ج.م",
      currencyCode: $("set-currency-code").value.trim().toUpperCase() || "EGP",
      paymentInstructions: $("set-payment-instructions").value.trim(),
      minPriceFloorPct: Number($("set-min-price-floor").value || 35),
      paymentGateway: { provider: $("set-pg-provider").value, publicKey: $("set-pg-public-key").value.trim() },
      updatedAt: serverTimestamp()
    };
    const f = $("set-logo-file").files[0];
    if (f) { const u = await uploadToR2(f, "branding"); payload.logoUrl = u.url; payload.logoKey = u.key; }
    await setDoc(doc(db, "settings", "store"), payload, { merge: true });
    await logAudit("تحديث إعدادات المتجر", `العملة: ${payload.currencySymbol} (${payload.currencyCode})`);
    showToast("تم حفظ الإعدادات وتعميمها", "", "success");
  });

  // استوديو المطور الكامل: معاينة الألوان الـ 8 حياً + التخطيط + حذف صور R2 + فحص الجسر + المطورون
  const previewDevTheme = () => {
    $("dev-glass-alpha-val").textContent = `${$("dev-glass-alpha").value}%`;
    $("dev-logo-h-val").textContent = `${$("dev-layout-logo-h").value}px`;
    applyThemeLive({
      brand: $("dev-color-brand").value,
      accent: $("dev-color-accent").value,
      ink: $("dev-color-ink").value,
      inkSec: $("dev-color-ink-sec").value,
      bg: $("dev-color-bg").value,
      bgAlt: $("dev-color-bg-alt").value,
      orb1: $("dev-color-orb1").value,
      orb2: $("dev-color-orb2").value,
      orb3: $("dev-color-orb3").value,
      glassAlpha: Number($("dev-glass-alpha").value),
      animatedBg: $("dev-animated-bg").checked
    }, Number($("dev-layout-logo-h").value));
  };
  ["dev-color-brand", "dev-color-accent", "dev-color-ink", "dev-color-ink-sec", "dev-color-bg", "dev-color-bg-alt", "dev-color-orb1", "dev-color-orb2", "dev-color-orb3", "dev-glass-alpha", "dev-animated-bg", "dev-layout-logo-h"]
    .forEach((id) => $(id)?.addEventListener("input", previewDevTheme));

  $("btn-dev-reset-theme")?.addEventListener("click", () => {
    $("dev-color-brand").value = DEFAULT_THEME.brand;
    $("dev-color-accent").value = DEFAULT_THEME.accent;
    $("dev-color-ink").value = DEFAULT_THEME.ink;
    $("dev-color-ink-sec").value = DEFAULT_THEME.inkSec;
    $("dev-color-bg").value = DEFAULT_THEME.bg;
    $("dev-color-bg-alt").value = DEFAULT_THEME.bgAlt;
    $("dev-color-orb1").value = DEFAULT_THEME.orb1;
    $("dev-color-orb2").value = DEFAULT_THEME.orb2;
    $("dev-color-orb3").value = DEFAULT_THEME.orb3;
    $("dev-glass-alpha").value = DEFAULT_THEME.glassAlpha;
    $("dev-animated-bg").checked = true;
    previewDevTheme();
    showToast("تمت استعادة الألوان الافتراضية للمعاينة", "اضغط حفظ لتعميمها.", "info");
  });

  const bindDelBrandImg = (btnId, urlField, keyField) => {
    $(btnId)?.addEventListener("click", async () => {
      if (state.store?.[keyField]) await deleteFromR2(state.store[keyField]);
      await setDoc(doc(db, "settings", "store"), { [urlField]: "", [keyField]: "" }, { merge: true });
      showToast("تم حذف الصورة من R2", "", "info");
    });
  };
  bindDelBrandImg("btn-del-favicon", "faviconUrl", "faviconKey");
  bindDelBrandImg("btn-del-og", "ogImageUrl", "ogImageKey");
  bindDelBrandImg("btn-del-siteicon", "siteIconUrl", "siteIconKey");

  $("btn-test-bridge")?.addEventListener("click", async () => {
    const url = ($("dev-bridge-url").value.trim() || state.bridgeUrl).replace(/\/+$/, "");
    const out = $("bridge-health-result");
    out.textContent = "جاري فحص الجسر السحابي...";
    try {
      const r = await fetch(`${url}/health`);
      const d = await r.json().catch(() => ({}));
      out.textContent = r.ok ? `✓ الاتصال سليم (${d.status || "OK"} · R2 متصل)` : `✗ خطأ (رمز ${r.status})`;
    } catch (err) {
      out.textContent = `✗ تعذّر الوصول للجسر: ${err.message}`;
    }
  });

  $("btn-add-sysadmin")?.addEventListener("click", () => {
    const em = normEmail($("dev-new-sysadmin-email").value);
    if (!em || !em.includes("@")) return showToast("أدخل بريداً صحيحاً", "", "warning");
    if (!state.sysadminEmails.includes(em)) state.sysadminEmails.push(em);
    $("dev-new-sysadmin-email").value = "";
    renderSysadminsList();
  });

  $("form-dev-studio")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("btn-save-dev-studio");
    btn.disabled = true;
    try {
      const features = {
        erpSystem: $("dev-feat-erp").checked,
        showAuthorFinancials: $("dev-feat-author-fin").checked,
        subRevenueShare: $("dev-feat-sub-share").checked,
        teamTasks: $("dev-feat-tasks").checked,
        bundlesEnabled: $("dev-feat-bundles").checked,
        digitalLibrary: $("dev-feat-digital").checked,
        onlinePayments: $("dev-feat-payments").checked
      };
      const theme = {
        brand: $("dev-color-brand").value,
        accent: $("dev-color-accent").value,
        ink: $("dev-color-ink").value,
        inkSec: $("dev-color-ink-sec").value,
        bg: $("dev-color-bg").value,
        bgAlt: $("dev-color-bg-alt").value,
        orb1: $("dev-color-orb1").value,
        orb2: $("dev-color-orb2").value,
        orb3: $("dev-color-orb3").value,
        glassAlpha: Number($("dev-glass-alpha").value || 72),
        animatedBg: $("dev-animated-bg").checked
      };
      const layout = {
        gridCols: Number($("dev-layout-cols").value || 4),
        logoHeight: Number($("dev-layout-logo-h").value || 40),
        announcementEnabled: $("dev-ann-enabled").checked,
        announcementText: $("dev-ann-text").value.trim(),
        announcementLink: $("dev-ann-link").value.trim(),
        showAuthors: $("dev-show-authors").checked,
        showBookstores: $("dev-show-bookstores").checked,
        showEvents: $("dev-show-events").checked,
        showReviews: $("dev-show-reviews").checked,
        showRawiAssistant: $("dev-show-rawi").checked
      };

      const storePatch = { features, theme, layout, updatedAt: serverTimestamp() };
      const fFav = $("dev-favicon-file").files[0];
      const fOg = $("dev-og-file").files[0];
      const fSite = $("dev-siteicon-file").files[0];
      if (fFav) { const u = await uploadToR2(fFav, "branding"); storePatch.faviconUrl = u.url; storePatch.faviconKey = u.key; }
      if (fOg) { const u = await uploadToR2(fOg, "branding"); storePatch.ogImageUrl = u.url; storePatch.ogImageKey = u.key; }
      if (fSite) { const u = await uploadToR2(fSite, "branding"); storePatch.siteIconUrl = u.url; storePatch.siteIconKey = u.key; }

      await Promise.all([
        setDoc(doc(db, "settings", "store"), storePatch, { merge: true }),
        setDoc(doc(db, "settings", "internal"), { bridgeUrl: $("dev-bridge-url").value.trim() || DEFAULT_BRIDGE_URL }, { merge: true }),
        setDoc(doc(db, "settings", "access"), {
          ownerEmail: normEmail($("dev-owner-email").value || FALLBACK_OWNER),
          sysadminEmails: state.sysadminEmails
        }, { merge: true })
      ]);
      await logAudit("تحديث استوديو المطور", `ERP: ${features.erpSystem ? "مفعّل" : "مغلق"} · المهام: ${features.teamTasks ? "مفعّل" : "مغلق"}`);
      showToast("تم تطبيق إعدادات المطور فوراً", "تحدّثت الصلاحيات والألوان والتخطيط على مستوى المنظومة.", "success");
    } catch (err) {
      showToast("تعذّر حفظ إعدادات المطور", err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  // الحاسبة الذكية (الكتب + الأزرار الرقمية)، مركز التنبيهات، والتدقيق
  $("btn-open-calc")?.addEventListener("click", () => { populateSelectsForModals(); recalcSmartCalc(); openModal("modal-calc"); });
  ["calc-book", "calc-format", "calc-qty", "calc-disc"].forEach((id) => $(id)?.addEventListener("input", recalcSmartCalc));
  $$("[data-ckey]").forEach((btn) => btn.addEventListener("click", () => {
    const k = btn.dataset.ckey;
    const scr = $("calc-screen");
    if (k === "C") { state.calcExpr = ""; scr.value = "0"; }
    else if (k === "=") {
      try {
        const safe = state.calcExpr.replace(/[^0-9+\-*/.()]/g, "");
        const res = Function(`"use strict"; return (${safe || 0})`)();
        scr.value = Number(Number(res).toFixed(2));
        state.calcExpr = String(scr.value);
      } catch { scr.value = "Error"; state.calcExpr = ""; }
    } else { state.calcExpr += k; scr.value = state.calcExpr; }
  }));

  $("btn-open-notifs")?.addEventListener("click", openNotificationsCenter);
  $("archive-search")?.addEventListener("input", renderArchive);
  $("audit-search")?.addEventListener("input", renderAuditLogs);
  $("btn-audit-filter")?.addEventListener("click", renderAuditLogs);
  $("btn-audit-reset")?.addEventListener("click", () => { $("audit-search").value = ""; $("audit-date-from").value = ""; $("audit-date-to").value = ""; renderAuditLogs(); });
  $("btn-audit-clear-inspect")?.addEventListener("click", () => { state.inspectStaffEmail = ""; state.inspectStaffName = ""; renderAuditLogs(); });

  // تفويض النقرات الديناميكية لكافة البطاقات
  document.addEventListener("click", async (e) => {
    const el = e.target.closest(
      "[data-jump-tab],[data-jump-cat],[data-edit-product],[data-complete-product],[data-book-detail],[data-trash-product],[data-restore-product],[data-edit-bundle],[data-toggle-coupon],[data-edit-author],[data-open-wallet],[data-open-author-report],[data-toggle-author-restrict],[data-approve-aname],[data-reject-aname],[data-open-order],[data-undo-sale],[data-edit-event],[data-edit-bs],[data-lib-tx],[data-start-task],[data-open-complete-task],[data-reopen-task],[data-toggle-sub],[data-toggle-review],[data-reply-ticket],[data-close-ticket],[data-reopen-ticket],[data-edit-page],[data-edit-staff],[data-inspect-staff],[data-del-sysadmin],[data-del-doc]"
    );
    if (!el) return;

    if (el.dataset.jumpTab) { closeAllModals(); return switchTab(el.dataset.jumpTab); }
    if (el.dataset.jumpCat) { closeAllModals(); state.catFilter = el.dataset.jumpCat; switchTab("catalog"); return renderCatalog(); }
    if (el.dataset.editProduct) return openProductModal(el.dataset.editProduct, false);
    if (el.dataset.completeProduct) return openProductModal(el.dataset.completeProduct, true);
    if (el.dataset.bookDetail) return openBookDetailModal(el.dataset.bookDetail);

    if (el.dataset.trashProduct) {
      const id = el.dataset.trashProduct;
      const b = state.products.find((p) => p.id === id);
      return askSafetyConfirm({
        title: "نقل الكتاب إلى المحذوفات",
        desc: `سيتم إخفاء «${b?.title || ""}» من المتجر العام والبقاء في المحذوفات.`,
        type: "danger",
        impacts: [{ kind: "neg", text: "سيختفي الكتاب من المتجر العام والبكجات المرتبطة به فوراً." }],
        onConfirm: async () => { await updateDoc(doc(db, "products", id), { trashed: true, published: false }); await logAudit("حذف كتاب", b?.title || id, id); showToast("نُقل إلى المحذوفات", "", "warning"); }
      });
    }
    if (el.dataset.restoreProduct) { await updateDoc(doc(db, "products", el.dataset.restoreProduct), { trashed: false }); return showToast("تمت استعادة الكتاب", "", "success"); }
    if (el.dataset.editBundle) return openBundleModal(el.dataset.editBundle);
    if (el.dataset.toggleCoupon) {
      const c = state.coupons.find((x) => x.id === el.dataset.toggleCoupon);
      if (c) await updateDoc(doc(db, "coupons", c.id), { active: c.active === false });
      return;
    }

    if (el.dataset.editAuthor) {
      const a = state.authors.find((x) => x.id === el.dataset.editAuthor);
      if (!a) return;
      $("form-author").reset();
      $("auth-id").value = a.id;
      $("ma-heading").textContent = `تعديل المؤلف: ${a.name}`;
      $("auth-name").value = a.name || "";
      $("auth-email").value = a.email || "";
      $("auth-phone").value = a.phone || "";
      $("auth-bio").value = a.bio || "";
      $("auth-bank-method").value = a.bankMethod || "";
      $("auth-bank-account").value = a.bankAccount || "";
      $("auth-bank-holder").value = a.bankHolder || "";
      $("auth-bank-country").value = a.bankCountry || "";
      $("auth-visible").checked = a.visible !== false;
      $("auth-restricted").checked = Boolean(a.restricted);
      return openModal("modal-author");
    }
    if (el.dataset.openWallet) return openAuthorWalletModal(el.dataset.openWallet);
    if (el.dataset.openAuthorReport) return openAuthorReportModal(el.dataset.openAuthorReport);
    if (el.dataset.toggleAuthorRestrict) {
      const a = state.authors.find((x) => x.id === el.dataset.toggleAuthorRestrict);
      if (!a) return;
      return askSafetyConfirm({
        title: a.restricted ? "فك تقييد المؤلف" : "تقييد حساب المؤلف",
        type: a.restricted ? "ok" : "danger",
        impacts: [{ kind: a.restricted ? "pos" : "neg", text: a.restricted ? `إعادة فتح وصول «${a.name}».` : `منع «${a.name}» من الوصول لبياناته مؤقتاً.` }],
        onConfirm: async () => { await updateDoc(doc(db, "authors", a.id), { restricted: !a.restricted }); await logAudit("حالة مؤلف", `${!a.restricted ? "تقييد" : "تفعيل"} ${a.name}`, a.id); showToast("تم التحديث", "", "success"); }
      });
    }
    if (el.dataset.approveAname) {
      const a = state.authors.find((x) => x.id === el.dataset.approveAname);
      if (!a?.pendingNameRequest) return;
      const newName = a.pendingNameRequest;
      await updateDoc(doc(db, "authors", a.id), { name: newName, pendingNameRequest: "" });
      for (const b of state.products.filter((p) => p.authorId === a.id)) { await updateDoc(doc(db, "products", b.id), { authorName: newName }); }
      await logAudit("اعتماد اسم مؤلف", `تغيير اسم المؤلف إلى ${newName}`, a.id);
      return showToast("تم اعتماد الاسم الجديد وتحديث الكتب", newName, "success");
    }
    if (el.dataset.rejectAname) { await updateDoc(doc(db, "authors", el.dataset.rejectAname), { pendingNameRequest: "" }); return showToast("تم رفض طلب التعديل", "", "info"); }

    if (el.dataset.openOrder) return openOrderDetailModal(el.dataset.openOrder);
    if (el.dataset.undoSale) {
      const s = state.sales.find((x) => x.id === el.dataset.undoSale);
      if (!s) return;
      return askSafetyConfirm({
        title: "إلغاء عملية بيع خاطئة واسترجاع المخزون",
        type: "danger",
        impacts: [
          { kind: "neg", text: `حذف مبلغ ${formatMoney(s.totalAmount)} من الإيرادات وخصم نصيب المؤلف (${formatMoney(s.authorCut)}).` },
          s.copyFormat !== "digital" ? { kind: "pos", text: `إعادة (${s.qty}) نسخة ورقية إلى مخزون «${s.bookTitle}».` } : { kind: "pos", text: "تخفيض عدّاد المبيعات الرقمية للكتاب." }
        ],
        onConfirm: async () => {
          await deleteDoc(doc(db, "sales", s.id));
          if (s.bookId) {
            if (s.copyFormat === "digital") await updateDoc(doc(db, "products", s.bookId), { digitalCopiesSold: increment(-Number(s.qty || 1)) }).catch(() => {});
            else await updateDoc(doc(db, "products", s.bookId), { copiesSold: increment(-Number(s.qty || 1)), stock: increment(Number(s.qty || 1)) }).catch(() => {});
          }
          await logAudit("إلغاء عملية بيع", `إلغاء بيع (${s.qty}) نسخة من «${s.bookTitle}»`, s.id);
          showToast("تم إلغاء البيعة واسترجاع الأرصدة", "", "warning");
        }
      });
    }

    if (el.dataset.editEvent) {
      const ev = state.events.find((x) => x.id === el.dataset.editEvent);
      if (!ev) return;
      populateSelectsForModals();
      $("ev-id").value = ev.id;
      $("ev-title").value = ev.title || "";
      $("ev-location").value = ev.location || "";
      $("ev-start").value = ev.startDate || "";
      $("ev-end").value = ev.endDate || "";
      $("ev-budget").value = ev.budget || 0;
      $("ev-desc").value = ev.description || "";
      $("ev-published").checked = ev.published !== false;
      $("ev-erp-tracked").checked = ev.erpTracked !== false;
      $$("#ev-books-checklist input").forEach((c) => { c.checked = (ev.bookIds || []).includes(c.value); });
      return openModal("modal-event");
    }
    if (el.dataset.editBs) {
      const bs = state.bookstores.find((x) => x.id === el.dataset.editBs);
      if (!bs) return;
      $("bs-id").value = bs.id;
      $("bs-name").value = bs.name || "";
      $("bs-city").value = bs.city || "";
      $("bs-phone").value = bs.phone || "";
      $("bs-discount").value = bs.discount ?? 30;
      $("bs-address").value = bs.address || "";
      $("bs-visible").checked = bs.visible !== false;
      $("bs-consignment").checked = bs.consignment !== false;
      return openModal("modal-bookstore");
    }
    if (el.dataset.libTx) {
      const [txType, libId] = el.dataset.libTx.split("|");
      populateSelectsForModals();
      $("form-lib-tx").reset();
      $("lt-lib-id").value = libId;
      $("lt-type").value = txType;
      $("mlt-heading").textContent = txType === "supply" ? "توريد شحنة أمانة للمكتبة" : "تصفية مبيعات محصلة من المكتبة";
      $("lt-wh-wrap").classList.toggle("hidden", txType !== "supply");
      $("lt-amt-wrap").classList.toggle("hidden", txType !== "settle");
      return openModal("modal-lib-tx");
    }

    if (el.dataset.startTask) { await updateDoc(doc(db, "tasks", el.dataset.startTask), { status: "in_progress" }); return showToast("المهمة الآن قيد التنفيذ", "", "info"); }
    if (el.dataset.openCompleteTask) {
      const t = state.tasks.find((x) => x.id === el.dataset.openCompleteTask);
      if (!t) return;
      $("tc-task-id").value = t.id;
      $("tc-task-title").textContent = t.title;
      $("tc-note").value = "";
      return openModal("modal-task-complete");
    }
    if (el.dataset.reopenTask) { await updateDoc(doc(db, "tasks", el.dataset.reopenTask), { status: "open" }); return; }

    if (el.dataset.toggleSub) {
      const s = state.subscriptions.find((x) => x.id === el.dataset.toggleSub);
      if (s) await updateDoc(doc(db, "subscriptions", s.id), { active: !s.active, updatedAt: serverTimestamp() });
      return;
    }
    if (el.dataset.toggleReview) {
      const r = state.reviews.find((x) => x.id === el.dataset.toggleReview);
      if (r) await updateDoc(doc(db, "reviews", r.id), { hidden: !r.hidden });
      return;
    }
    if (el.dataset.replyTicket) {
      const t = state.tickets.find((x) => x.id === el.dataset.replyTicket);
      if (!t) return;
      $("tr-ticket-id").value = t.id;
      $("mtr-title").textContent = `الرد على: ${t.subject || "تذكرة"}`;
      $("tr-original-msg").innerHTML = `<strong>${esc(t.userName || t.userEmail || "")}:</strong><br>${esc(t.message || "")}`;
      $("tr-reply-text").value = t.adminReply || "";
      $("tr-close-after").checked = true;
      return openModal("modal-ticket-reply");
    }
    if (el.dataset.closeTicket) { await updateDoc(doc(db, "tickets", el.dataset.closeTicket), { status: "closed", updatedAt: serverTimestamp() }); return showToast("تم إغلاق التذكرة", "", "success"); }
    if (el.dataset.reopenTicket) { await updateDoc(doc(db, "tickets", el.dataset.reopenTicket), { status: "open", updatedAt: serverTimestamp() }); return; }

    if (el.dataset.editPage) {
      const pg = state.pages.find((x) => x.id === el.dataset.editPage);
      if (!pg) return;
      $("pg-id").value = pg.id;
      $("pg-title").value = pg.title || "";
      $("pg-content").value = pg.content || "";
      $("pg-published").checked = pg.published !== false;
      return openModal("modal-page");
    }
    if (el.dataset.editStaff) {
      const st = state.staff.find((x) => x.id === el.dataset.editStaff);
      if (!st) return;
      $("st-name").value = st.name || "";
      $("st-email").value = st.id;
      $("st-email").readOnly = true;
      $("st-title").value = st.title || "";
      $("st-active").checked = st.active !== false;
      $$("#staff-perms-grid input").forEach((c) => { c.checked = (st.perms || []).includes(c.value); });
      $("ms-heading").textContent = `تعديل صلاحيات: ${st.name || st.id}`;
      return openModal("modal-staff");
    }
    if (el.dataset.inspectStaff) {
      const [em, nm] = el.dataset.inspectStaff.split("|");
      state.inspectStaffEmail = em;
      state.inspectStaffName = nm;
      switchTab("audit");
      return renderAuditLogs();
    }
    if (el.dataset.delSysadmin) {
      state.sysadminEmails = state.sysadminEmails.filter((x) => x !== el.dataset.delSysadmin);
      return renderSysadminsList();
    }
    if (el.dataset.delDoc) {
      const [col, id, label] = el.dataset.delDoc.split("|");
      return askSafetyConfirm({
        title: `حذف ${label}`,
        type: "danger",
        impacts: [{ kind: "neg", text: "سيُحذف هذا السجل نهائياً من قاعدة البيانات." }],
        onConfirm: async () => { await deleteDoc(doc(db, col, id)); await logAudit("حذف سجل", `${col}/${id} (${label})`); showToast("تم الحذف بنجاح", "", "warning"); }
      });
    }
  });
}

function openDirectSaleModal(preBookId = "") {
  populateSelectsForModals();
  $("form-direct-sale").reset();
  if (preBookId) $("ds-book").value = preBookId;
  recalcDirectSale();
  openModal("modal-direct-sale");
}

function recalcDirectSale() {
  const b = state.products.find((p) => p.id === $("ds-book").value);
  const banner = $("ds-stock-banner");
  if (!b) { $("ds-total-preview").textContent = formatMoney(0); banner.classList.add("hidden"); return; }
  const fmt = $("ds-format").value;
  const qty = Math.max(1, Number($("ds-qty").value || 1));
  const disc = Number($("ds-disc").value || 0);
  const unit = fmt === "digital" ? Number(b.digitalPrice || b.price || 0) : Number(b.price || 0);
  $("ds-total-preview").textContent = formatMoney(qty * unit * (1 - disc / 100));
  $("ds-wh-wrap").classList.toggle("hidden", fmt === "digital");
  banner.classList.remove("hidden");
  if (fmt === "digital") {
    banner.className = "alert-box alert-ok";
    banner.textContent = "نسخة إلكترونية: لا تخصم من المخزون الورقي.";
  } else if (Number(b.stock || 0) < qty) {
    banner.className = "alert-box alert-danger";
    banner.textContent = `تحذير: المخزون الورقي (${Number(b.stock || 0)}) غير كافٍ لبيع (${qty}) نسخة!`;
  } else {
    banner.className = "alert-box alert-info";
    banner.textContent = `المخزون الورقي المتاح: ${Number(b.stock || 0)} نسخة.`;
  }
}

function openTaskModal() {
  populateSelectsForModals();
  $("form-task").reset();
  const list = `<label class="check-tile"><input type="checkbox" value="all"><span>جميع الموظفين</span></label>` +
    state.staff.filter((s) => s.active !== false).map((s) => `<label class="check-tile"><input type="checkbox" value="${esc(s.id)}"><span>${esc(s.name || s.id)}</span></label>`).join("");
  $("task-staff-checklist").innerHTML = list;
  openModal("modal-task");
}

function openAuthorWalletModal(authorId) {
  const a = state.authors.find((x) => x.id === authorId);
  if (!a) return;
  const aSales = state.sales.filter((s) => s.authorId === a.id || (a.email && normEmail(s.authorEmail) === normEmail(a.email)));
  const aPayouts = state.payouts.filter((p) => p.authorId === a.id);
  const earned = aSales.reduce((s, x) => s + Number(x.authorCut || 0), 0);
  const paid = aPayouts.reduce((s, p) => s + Number(p.amount || 0), 0);
  const bal = Math.max(0, earned - paid);

  $("maw-title").textContent = `محفظة المؤلف: ${a.name}`;
  $("maw-body").innerHTML = `
    <div class="wallet-summary-grid">
      <div class="calc-res-box"><span>إجمالي الأرباح</span><strong class="money-pos">${formatMoney(earned)}</strong></div>
      <div class="calc-res-box"><span>المسدد</span><strong>${formatMoney(paid)}</strong></div>
      <div class="calc-res-box"><span>المتبقي للسحب</span><strong class="money-neg">${formatMoney(bal)}</strong></div>
    </div>
    <div class="glass-inset" style="padding:12px;font-size:0.82rem;">
      <strong>البيانات البنكية:</strong> ${a.bankAccount ? `${esc(a.bankMethod || "")} · ${esc(a.bankHolder || a.name)} · <span dir="ltr">${esc(a.bankAccount)}</span>` : "غير مضافة بعد."}
    </div>
    <div class="inline-actions" style="justify-content:flex-end;">
      <button type="button" class="btn btn-soft btn-xs" id="btn-maw-report">إصدار كشف حساب / واتساب</button>
      <button type="button" class="btn btn-success btn-xs" id="btn-maw-payout">صرف دفعة جديدة</button>
    </div>
    <h4 style="margin:4px 0 0;font-size:0.9rem;">سجل الحوالات (${aPayouts.length})</h4>
    <div class="stack-list">
      ${aPayouts.length ? aPayouts.map((p) => `<div class="row-item"><div><strong>${formatMoney(p.amount)}</strong><span class="field-hint">${esc(p.method)} · ${p.dateString || ""}</span></div>${p.receiptUrl ? `<a href="${esc(p.receiptUrl)}" target="_blank" class="btn btn-soft btn-xs">الإيصال</a>` : ""}</div>`).join("") : `<p class="field-hint">لا توجد حوالات سابقة.</p>`}
    </div>`;

  $("btn-maw-report")?.addEventListener("click", () => openAuthorReportModal(a.id));
  $("btn-maw-payout")?.addEventListener("click", () => {
    populateSelectsForModals();
    $("form-payout").reset();
    $("pay-author").value = a.id;
    $("pay-author").dispatchEvent(new Event("change"));
    openModal("modal-payout");
  });
  openModal("modal-author-wallet");
}

function recalcSmartCalc() {
  const b = state.products.find((p) => p.id === $("calc-book").value);
  const box = $("calc-breakdown");
  if (!b) { box.innerHTML = `<p class="field-hint" style="grid-column:1/-1;text-align:center;">اختر كتاباً لعرض الحسبة الفورية.</p>`; return; }
  const fmt = $("calc-format").value;
  const qty = Math.max(1, Number($("calc-qty").value || 1));
  const disc = Number($("calc-disc").value || 0);
  const unit = fmt === "digital" ? Number(b.digitalPrice || b.price || 0) : Number(b.price || 0);
  const gross = qty * unit;
  const net = gross * (1 - disc / 100);
  const authShare = net * (Number(b.royaltyRate || 0) / 100);
  const houseShare = net - authShare;
  box.innerHTML = `
    <div class="calc-res-box"><span>الإجمالي قبل الخصم</span><strong>${formatMoney(gross)}</strong></div>
    <div class="calc-res-box"><span>الصافي المحصل</span><strong class="money-pos">${formatMoney(net)}</strong></div>
    <div class="calc-res-box"><span>نصيب المؤلف (${b.royaltyRate || 0}%)</span><strong>${formatMoney(authShare)}</strong></div>
    <div class="calc-res-box"><span>صافي ربح الدار</span><strong class="money-pos">${formatMoney(houseShare)}</strong></div>`;
}

function openNotificationsCenter() {
  const activeBooks = state.products.filter((p) => !p.trashed);
  const incomplete = activeBooks.filter((b) => computeBookCompleteness(b).pct < 100);
  const nameReqs = state.authors.filter((a) => !!a.pendingNameRequest);
  const directives = getMyNotifications().slice(0, 10);
  const rows = [];

  directives.forEach((n) => rows.push(`<div class="row-item"><div class="row-item-main"><strong>${n.priority === "urgent" ? "🔴 عاجل: " : "📌 توجيه: "}${esc(n.title)}</strong><span class="field-hint safe-text">${esc(n.body)} · من: ${esc(n.senderName || "الإدارة")}</span></div><span class="pill-tag pill-neutral">${n.dateString || ""}</span></div>`));
  nameReqs.forEach((a) => rows.push(`<div class="row-item"><div class="row-item-main"><strong>طلب تغيير اسم مؤلف: ${esc(a.name)} ← ${esc(a.pendingNameRequest)}</strong></div><button type="button" class="btn btn-soft btn-xs" data-jump-tab="authors">مراجعة</button></div>`));
  incomplete.slice(0, 12).forEach((b) => {
    const c = computeBookCompleteness(b);
    rows.push(`<div class="row-item"><div class="row-item-main"><strong>كتاب يحتاج استكمال (${c.pct}%): ${esc(b.title)}</strong><span class="field-hint">نواقص: ${esc(c.missing.slice(0, 4).join("، "))}</span></div><button type="button" class="btn btn-primary btn-xs" data-complete-product="${esc(b.id)}">استكمال البيانات</button></div>`);
  });

  $("notifs-feed-list").innerHTML = rows.length ? rows.join("") : `<div class="alert-box alert-ok"><span class="ms-icon">verified</span><span>لا توجد تنبيهات أو نواقص حالياً.</span></div>`;
  openModal("modal-notifs");
}

/* ==========================================================================
   12. تشغيل لوحة التحكم
   ========================================================================== */

function bootstrap() {
  bindEvents();
  getRedirectResult(auth).catch(() => {});

  onAuthStateChanged(auth, async (user) => {
    const loader = $("boot-loader");
    const gate = $("auth-gate");
    const shell = $("app-shell");

    if (!user) {
      clearListeners();
      state.user = null;
      shell.classList.add("hidden");
      gate.classList.remove("hidden");
      loader.classList.add("fade-out");
      setTimeout(() => loader.classList.add("hidden"), 320);
      return;
    }

    const res = await resolveUserRole(user);
    if (res.role === "unauthorized") {
      await signOut(auth);
      $("auth-error-msg").textContent = `الحساب (${user.email}) غير مصرح له بدخول لوحة التحكم.`;
      $("auth-error-box").classList.remove("hidden");
      shell.classList.add("hidden");
      gate.classList.remove("hidden");
      loader.classList.add("fade-out");
      setTimeout(() => loader.classList.add("hidden"), 320);
      return;
    }

    state.user = user;
    state.role = res.role;
    state.perms = res.perms;
    state.displayName = res.name;

    $("user-display-name").textContent = res.name;
    $("user-role-label").textContent = res.role === "sysadmin" ? "المطور السيادي" : res.role === "owner" ? "المديرة" : "موظف";
    if (user.photoURL) {
      $("user-avatar-img").src = user.photoURL;
      $("user-avatar-img").classList.remove("hidden");
      $("user-avatar-initial").classList.add("hidden");
    } else {
      $("user-avatar-initial").textContent = res.name.slice(0, 1);
    }

    gate.classList.add("hidden");
    shell.classList.remove("hidden");
    applyFeatureFlagsAndPermissions();
    startRealtimeListeners();

    loader.classList.add("fade-out");
    setTimeout(() => loader.classList.add("hidden"), 320);
  });
}

bootstrap();
