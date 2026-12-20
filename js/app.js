import {
  auth,
  db,
  collection,
  getDocs,
  query,
  limit,
  loginWithGoogle,
  logoutUser,
  onAuthStateChanged,
  doc,
  setDoc,
  serverTimestamp,
  onSnapshot
} from "./core/firebase-client.js";
import { authorAvatarSrc } from "./core/author-avatar.js";
import {
  resolveAccessForUser,
  setCurrentPhotoURL,
  can,
  isDeveloper,
  isAdminOrDev
} from "./core/permissions.js";
import {
  AppStore,
  hydrateFromLocalCache,
  loadGlobalSettings,
  loadCategoriesAndTags,
  applyDynamicThemeAndChrome
} from "./core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  showToast,
  confirmAction,
  renderMorphingDock
} from "./core/ui.js";

import * as DashboardHome from "./modules/dashboard-home.js";
import * as BooksManager from "./modules/books-manager.js";
import * as CategoriesManager from "./modules/categories-manager.js";
import * as AuthorsManager from "./modules/authors-manager.js";
import * as OrdersInvoices from "./modules/orders-invoices.js";
import * as SubscriptionsPackages from "./modules/subscriptions-packages.js";
import * as CouponsBundles from "./modules/coupons-bundles.js";
import * as EventsDistribution from "./modules/events-distribution.js";
import * as TeamSupport from "./modules/team-support.js";
import * as DevStudio from "./modules/dev-studio.js";
import * as ContractsManager from "./modules/contracts-manager.js";
import * as InternalSystem from "./modules/internal-system.js";
import * as FeaturesManager from "./modules/features-manager.js";
import * as AccessManager from "./modules/access-manager.js";
import * as CustomerUpdates from "./modules/customer-updates.js";
import * as ShippingManager from "./modules/shipping-manager.js";
import * as AppNotifications from "./modules/app-notifications.js";
import * as SettingsCenter from "./modules/settings-center.js";
import { kontrolFeatureVisible } from "./core/features.js";
import { uploadToBridge, deleteFromBridge, fetchFeaturesViaBridge } from "./core/bridge-client.js";
import { normalizeFeatureFlags } from "./core/catalog.js";
import { normalizeSearchText, rankSearchItems, buildSmartSuggestions } from "./core/search-logic.js";

// إقلاع فوري للهوية والألوان والشعار من التخزين المحلي قبل اتصال الشبكة
hydrateFromLocalCache();

// ملاحظة: تسجيل Service Worker يتم مرة واحدة فقط من index.html (لتفادي التسجيل المزدوج)
// ويُدير هناك إشعار التحديث والتحقق عند visibilitychange.

const THEME_KEY = "safaqat_kontrol_theme_v1";
function syncThemeButton(theme) {
  const isDark = theme === "dark";
  ["btn-kontrol-theme", "btn-kontrol-auth-theme"].forEach((id) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.setAttribute("aria-pressed", String(isDark));
    btn.setAttribute("aria-label", isDark ? "التبديل إلى الوضع الفاتح الورقي" : "التبديل إلى الوضع الداكن الدافئ");
    btn.title = isDark ? "الوضع الفاتح الورقي" : "الوضع الداكن الدافئ";
    btn.innerHTML = `<i data-lucide="${isDark ? "sun" : "moon"}"></i>`;
    refreshIcons(btn);
  });
}
function applyKontrolTheme(nextTheme) {
  const t = nextTheme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-sfq-theme", t);
  try { localStorage.setItem(THEME_KEY, t); } catch (_) {}
  applyDynamicThemeAndChrome();
  syncThemeButton(t);
}
window.addEventListener("kontrol-theme-change", (e) => {
  syncThemeButton(e?.detail?.theme || document.documentElement.getAttribute("data-sfq-theme") || "light");
});

// استطلاع هادئ لمفاتيح الميزات: متوقف تماماً في التبويبات المخفية وبفترة 120 ثانية
const FEATURES_POLL_MS = 120 * 1000;
let featuresPollTimer = null;
let lastFeaturesPollAt = 0;
function stopFeaturesPolling() {
  if (featuresPollTimer) { clearInterval(featuresPollTimer); featuresPollTimer = null; }
}
async function pollFeaturesIfVisible({ force = false } = {}) {
  if (document.hidden || !auth.currentUser) return;
  if (!force && (Date.now() - lastFeaturesPollAt) < FEATURES_POLL_MS) return;
  lastFeaturesPollAt = Date.now();
  try {
    const remote = await fetchFeaturesViaBridge({ force });
    if (remote?.flags && typeof remote.flags === "object") {
      const prevSig = JSON.stringify(AppStore.features || {});
      const nextFlags = normalizeFeatureFlags(remote.flags);
      AppStore.features = nextFlags;
      AppStore.featuresMeta = { updatedBy: remote.updatedBy || "", updatedAt: remote.updatedAt || null };
      if (JSON.stringify(nextFlags) !== prevSig) {
        window.dispatchEvent(new CustomEvent("kontrol-access-ready"));
      }
    }
  } catch (_) {}
}
function startFeaturesPolling() {
  stopFeaturesPolling();
  lastFeaturesPollAt = Date.now();
  featuresPollTimer = setInterval(() => { pollFeaturesIfVisible({ force: true }); }, FEATURES_POLL_MS);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && auth.currentUser) pollFeaturesIfVisible();
});

let deferredPwaPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;
  document.getElementById("btn-install-pwa-menu")?.classList.remove("hidden");
  if (!sessionStorage.getItem("safaqat_ctrl_pwa_dismissed")) {
    document.getElementById("pwa-install-banner")?.classList.remove("hidden");
  }
});

async function triggerPwaInstall() {
  if (!deferredPwaPrompt) return;
  deferredPwaPrompt.prompt();
  const choice = await deferredPwaPrompt.userChoice;
  if (choice?.outcome === "accepted") {
    showToast("تم تثبيت صفقات كنترول على جهازك بنجاح!", "success");
  }
  deferredPwaPrompt = null;
  document.getElementById("pwa-install-banner")?.classList.add("hidden");
  document.getElementById("btn-install-pwa-menu")?.classList.add("hidden");
}

const DOCK_GROUPS = [
  {
    id: "home",
    label: "الرئيسية",
    icon: "layout-dashboard",
    subtabs: [
      {
        id: "home",
        label: "نظرة عامة",
        subtitle: "مؤشرات الأداء وآخر العمليات",
        icon: "layout-dashboard",
        allowed: () => true,
        module: DashboardHome
      }
    ]
  },
  {
    id: "content",
    label: "المحتوى",
    icon: "book-open",
    subtabs: [
      {
        id: "books",
        label: "الكتب",
        subtitle: "إدارة الإصدارات الورقية والرقمية",
        icon: "book-open",
        allowed: () => can("books"),
        module: BooksManager,
        defaultCtx: { initialTab: "books" }
      },
      {
        id: "categories",
        label: "الأقسام والفروع",
        subtitle: "إنشاء وتنظيم أقسام وفروع المكتبة بحرية",
        icon: "folder-tree",
        allowed: () => can("books"),
        module: CategoriesManager
      },
      {
        id: "authors",
        label: "المؤلفون",
        subtitle: "ملفات المؤلفين، الشارة القرمزية، والمقتطفات",
        icon: "feather",
        allowed: () => can("authors") || can("books"),
        module: AuthorsManager
      },
      {
        id: "accessories",
        label: "الإكسسوارات",
        subtitle: "فواصل الكتب والمنتجات الأدبية",
        icon: "sparkles",
        allowed: () => can("books"),
        module: BooksManager,
        defaultCtx: { initialTab: "accessories" }
      },
      {
        id: "contracts",
        label: "التعاقدات",
        subtitle: "نشر تعاقدات الدار مرتبطة بالكتاب والكاتب",
        icon: "file-signature",
        allowed: () => kontrolFeatureVisible("kontrol.contracts") && can("contracts.view"),
        module: ContractsManager
      }
    ]
  },
  {
    id: "sales",
    label: "المبيعات",
    icon: "shopping-bag",
    subtabs: [
      {
        id: "orders",
        label: "الطلبات",
        subtitle: "فواتير المتجر وحالات التوصيل وPDF",
        icon: "receipt",
        allowed: () => can("orders"),
        module: OrdersInvoices
      },
      {
        id: "subscriptions",
        label: "الاشتراكات",
        subtitle: "طلبات الإيصالات، المشتركون، الباقات، والبنوك",
        icon: "crown",
        allowed: () => can("subscriptions"),
        module: SubscriptionsPackages
      },
      {
        id: "customer-updates",
        label: "تحديثات العملاء",
        subtitle: "بريد وواتساب معاً: حالة الطلب والفاتورة والاشتراك",
        icon: "messages-square",
        allowed: () => isDeveloper() || (kontrolFeatureVisible("kontrol.customer_updates") && can("notifications.view")),
        module: CustomerUpdates
      },
      {
        id: "shipping",
        label: "إعدادات الشحن",
        subtitle: "مناطق مصر والدول العربية وأسعارها وتفعيلها ومنعها",
        icon: "truck",
        allowed: () => isDeveloper() || (kontrolFeatureVisible("kontrol.shipping") && (can("settings.shipping_view") || can("settings.shipping"))),
        module: ShippingManager
      },
      {
        id: "coupons",
        label: "العروض والكوبونات",
        subtitle: "كوبونات تلقائية ومخصصة وباكجات الروايات",
        icon: "ticket-percent",
        allowed: () => can("coupons"),
        module: CouponsBundles
      },
      {
        id: "events",
        label: "الفعاليات",
        subtitle: "المعارض والندوات والمسابقات",
        icon: "calendar-days",
        allowed: () => can("events"),
        module: EventsDistribution,
        defaultCtx: { initialTab: "events" }
      },
      {
        id: "distribution",
        label: "نقاط التوزيع",
        subtitle: "المكتبات المعتمدة والدول والخرائط",
        icon: "store",
        allowed: () => can("events"),
        module: EventsDistribution,
        defaultCtx: { initialTab: "distribution" }
      }
    ]
  },
  {
    id: "system",
    label: "النظام",
    icon: "sliders-horizontal",
    subtabs: [
      {
        id: "settings",
        label: "الإعدادات",
        subtitle: "الواتساب، الأقسام، والصفحات الرسمية — للمطور فقط",
        icon: "settings-2",
        allowed: () => isDeveloper(),
        module: EventsDistribution,
        defaultCtx: { initialTab: "settings" }
      },
      {
        id: "settings-center",
        label: "الإعدادات والمساعد",
        subtitle: "المساعد والعبارات، اختيار مي أو راوي، وصورة معاينة الرابط",
        icon: "sparkles",
        allowed: () => true,
        module: SettingsCenter
      },
      {
        id: "team",
        label: "الفريق والدعم",
        subtitle: "الموظفون، تذاكر الدعم، التقييمات، والرقابة",
        icon: "users",
        allowed: () => isAdminOrDev() || can("audit.view") || can("support") || can("reviews"),
        module: TeamSupport
      },
      {
        id: "internal",
        label: "النظام الداخلي",
        subtitle: "المخزون والمحاسبة والموظفون خلف مفاتيح وصلاحيات",
        icon: "building-2",
        allowed: () =>
          (kontrolFeatureVisible("kontrol.inventory") && can("inventory.view")) ||
          (kontrolFeatureVisible("kontrol.accounting") && can("accounting.view")) ||
          (kontrolFeatureVisible("kontrol.employees") && can("employees.view")) ||
          (kontrolFeatureVisible("kontrol.attendance") && can("attendance.view")) ||
          (kontrolFeatureVisible("kontrol.tasks") && can("tasks.view")) ||
          (kontrolFeatureVisible("kontrol.reports") && can("reports.view")),
        module: InternalSystem
      },
      {
        id: "app-notifications",
        label: "إشعارات SAAD",
        subtitle: "إشعار عام لمستخدمي تطبيق SAAD بصورة ورابط، وحالة FCM وسجل الإرسال",
        icon: "bell-ring",
        allowed: () => kontrolFeatureVisible("kontrol.app_notifications") && can("app.notify"),
        module: AppNotifications
      },
      {
        id: "features",
        label: "الميزات",
        subtitle: "إخفاء وإظهار كل ميزة كبيرة بضغطة زر",
        icon: "toggle-right",
        allowed: () => isDeveloper(),
        module: FeaturesManager
      },
      {
        id: "access",
        label: "الصلاحيات",
        subtitle: "منح الكنترول بالبريد بصلاحية لكل فعل وإيقاف فوري",
        icon: "shield-check",
        allowed: () => isDeveloper(),
        module: AccessManager
      },
      {
        id: "dev-studio",
        label: "استوديو المطور",
        subtitle: "الهوية والألوان والزجاجية والفهرسة وخزنة R2",
        icon: "cpu",
        allowed: () => isDeveloper(),
        module: DevStudio
      }
    ]
  }
];

let activeGroupId = "home";
let activeSubtabId = "home";
let searchIndexLoaded = false;

const els = {
  bootLoader: document.getElementById("boot-loader"),
  authScreen: document.getElementById("auth-screen"),
  authErrorBox: document.getElementById("auth-error-box"),
  btnGoogleLogin: document.getElementById("btn-google-login"),
  dashboardShell: document.getElementById("dashboard-shell"),
  subtabsBarWrap: document.getElementById("subtabs-bar-wrap"),
  subtabsStrip: document.getElementById("subtabs-strip"),
  sidebarRoleBadge: document.getElementById("sidebar-role-badge"),
  userAvatarImg: document.getElementById("user-avatar-img"),
  userAvatarIcon: document.getElementById("user-avatar-icon"),
  popoverAvatarImg: document.getElementById("popover-avatar-img"),
  popoverAvatarIcon: document.getElementById("popover-avatar-icon"),
  btnChangeAvatar: document.getElementById("btn-change-account-avatar"),
  userDisplayName: document.getElementById("user-display-name"),
  userEmailText: document.getElementById("user-email-text"),
  accountPopover: document.getElementById("account-popover"),
  pageTitle: document.getElementById("page-title"),
  pageSubtitle: document.getElementById("page-subtitle"),
  viewHeadingActions: document.getElementById("view-heading-actions"),
  viewContainer: document.getElementById("view-container"),
  searchOverlay: document.getElementById("search-overlay"),
  searchInput: document.getElementById("global-quick-search"),
  searchResults: document.getElementById("global-search-results")
};

function showScreen(mode) {
  if (mode !== "boot") window.__kontrolBooted = true;
  els.bootLoader.classList.toggle("hidden", mode !== "boot");
  els.authScreen.classList.toggle("hidden", mode !== "auth");
  els.dashboardShell.classList.toggle("hidden", mode !== "dashboard");
}

function setAuthError(msg) {
  if (!msg) {
    els.authErrorBox.classList.add("hidden");
    els.authErrorBox.textContent = "";
    return;
  }
  els.authErrorBox.textContent = msg;
  els.authErrorBox.classList.remove("hidden");
}

function getAllowedGroups() {
  return DOCK_GROUPS
    .map((g) => ({ ...g, subtabs: g.subtabs.filter((st) => st.allowed()) }))
    .filter((g) => g.subtabs.length > 0);
}

function restoreMainDock() {
  const groups = getAllowedGroups();
  renderMorphingDock(
    groups.map((g) => ({
      id: g.id,
      label: g.label,
      icon: g.icon,
      onClick: () => {
        if (g.subtabs[0]) navigateTo(g.subtabs[0].id);
      }
    })),
    { activeId: activeGroupId, mode: "main" }
  );
}

function setContextualDock(items) {
  renderMorphingDock(items, { mode: "contextual" });
}

function setHeadingActions(html = "") {
  if (!els.viewHeadingActions) return;
  els.viewHeadingActions.innerHTML = html;
  refreshIcons(els.viewHeadingActions);
}

function renderSubtabsStrip(group) {
  if (!group || group.subtabs.length <= 1) {
    els.subtabsBarWrap.classList.add("hidden");
    els.subtabsStrip.innerHTML = "";
    return;
  }

  els.subtabsBarWrap.classList.remove("hidden");
  els.subtabsStrip.innerHTML = group.subtabs.map((st) => `
    <button
      type="button"
      role="tab"
      class="subtab-pill ${st.id === activeSubtabId ? "active" : ""}"
      data-subtab-id="${escapeHtml(st.id)}"
    >
      <i data-lucide="${escapeHtml(st.icon)}"></i>
      <span>${st.label}</span>
    </button>
  `).join("");

  els.subtabsStrip.querySelectorAll("[data-subtab-id]").forEach((btn) => {
    btn.addEventListener("click", () => navigateTo(btn.getAttribute("data-subtab-id")));
  });

  refreshIcons(els.subtabsStrip);
}

export async function navigateTo(targetId, ctx = {}) {
  const groups = getAllowedGroups();
  let targetGroup = groups.find((g) => g.id === targetId);
  let targetSubtab = null;

  if (targetGroup) {
    targetSubtab = targetGroup.subtabs[0];
  } else {
    for (const g of groups) {
      const found = g.subtabs.find((st) => st.id === targetId);
      if (found) {
        targetGroup = g;
        targetSubtab = found;
        break;
      }
    }
  }

  if (!targetGroup || !targetSubtab) {
    targetGroup = groups[0];
    targetSubtab = groups[0]?.subtabs[0];
  }
  if (!targetSubtab) return;

  activeGroupId = targetGroup.id;
  activeSubtabId = targetSubtab.id;

  els.pageTitle.textContent = targetSubtab.label;
  els.pageSubtitle.textContent = targetSubtab.subtitle;

  renderSubtabsStrip(targetGroup);
  restoreMainDock();
  setHeadingActions("");
  window.scrollTo({ top: 0, behavior: "smooth" });

  try {
    await targetSubtab.module.render(els.viewContainer, {
      ...(targetSubtab.defaultCtx || {}),
      ...ctx,
      navigateTo,
      setHeadingActions,
      setContextualDock,
      restoreMainDock
    });
  } catch (err) {
    console.error("Module render error:", err);
    els.viewContainer.innerHTML = `
      <div class="glass-card section-card">
        <div class="alert-box alert-danger">تعذر تحميل هذا القسم: ${escapeHtml(err?.message || "خطأ غير متوقع")}</div>
      </div>
    `;
  }
}

/* ============================================================================
 * البحث الذكي الخوارزمي المنبثق في كامل لوحة التحكم (يُحمّل عند الطلب فقط)
 * ========================================================================== */

async function ensureSearchIndex() {
  if (searchIndexLoaded) return;
  searchIndexLoaded = true;
  const [bSnap, aSnap, oSnap, soSnap] = await Promise.all([
    can("books") ? getDocs(query(collection(db, "books"), limit(200))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
    (can("authors") || can("books")) ? getDocs(query(collection(db, "authors"), limit(200))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
    can("orders") ? getDocs(query(collection(db, "orders"), limit(120))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
    can("subscriptions") ? getDocs(query(collection(db, "subscription_orders"), limit(120))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] })
  ]);

  AppStore.cache.books = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  AppStore.cache.authors = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  AppStore.cache.orders = oSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  AppStore.cache.subOrders = soSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function openSearchOverlay() {
  els.searchOverlay.classList.remove("hidden");
  els.searchInput.value = "";
  els.searchInput.focus();
  renderSmartSearchResults();
  ensureSearchIndex().then(() => {
    if (!els.searchOverlay.classList.contains("hidden")) renderSmartSearchResults();
  });
}

function closeSearchOverlay() {
  els.searchOverlay.classList.add("hidden");
}

function renderSmartSearchResults() {
  const rawQ = els.searchInput.value.trim();
  const q = normalizeSearchText(rawQ);
  if (q.length < 2) {
    const tags = [...new Set((AppStore.cache.books || []).flatMap((b) => b.tags || []))].slice(0, 10);
    els.searchResults.innerHTML = `
      <div class="empty-state" style="padding:24px 12px;">
        <i data-lucide="sparkles"></i>
        <p>اكتب حرفين بس وهتلاقي اقتراحات وكتباً بأغلفتها ومؤلفين ببطاقاتهم وأقسام الكنترول فوراً</p>
        ${tags.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:10px">${tags.map((t) => `<button type="button" class="ss-term" data-ss-term="${escapeHtml(t)}" style="width:auto;border:1px solid var(--brand-border,rgba(158,27,50,.22))"><i data-lucide="hash"></i><span class="ss-term-text">${escapeHtml(t)}</span></button>`).join("")}</div>` : ""}
      </div>
    `;
    els.searchResults.querySelectorAll("[data-ss-term]").forEach((b) => b.addEventListener("click", () => {
      els.searchInput.value = b.getAttribute("data-ss-term") || "";
      renderSmartSearchResults();
      els.searchInput.focus();
    }));
    refreshIcons(els.searchResults);
    return;
  }

  const pool = [];

  (AppStore.cache.books || []).forEach((b) => {
    pool.push({
      type: "book", route: "books", id: b.id,
      title: b.title || "كتاب",
      subtitle: `كتاب • ${b.authorName || ""} • ${b.category || ""}`,
      image: b.coverUrl || "",
      tags: b.tags || [],
      suggestions: [b.title, b.authorName, b.category, b.branchName || b.branch],
      fields: [["العنوان", b.title, 100], ["المؤلف", b.authorName, 75], ["التصنيف", b.category, 48], ["الفرع", b.branchName || b.branch, 48], ["الوسوم", b.tags || [], 58], ["ISBN", b.isbn, 90]]
    });
  });

  (AppStore.cache.authors || []).forEach((a) => {
    pool.push({
      type: "author", route: "authors", id: a.id,
      title: a.name || "مؤلف",
      subtitle: "مؤلف لدى الدار",
      image: authorAvatarSrc(a),
      suggestions: [a.name],
      fields: [["الاسم", a.name, 100], ["النبذة", a.bio || "", 30]]
    });
  });

  (AppStore.cache.orders || []).forEach((o) => {
    const code = String(o.orderNumber || o.id.slice(0, 10)).replace(/^#/, "");
    pool.push({
      type: "order", route: "orders", id: o.id, title: code,
      subtitle: `طلب متجر • ${o.customer?.name || o.userEmail || ""}`,
      suggestions: [code, o.customer?.name],
      fields: [["رقم الطلب", code, 100], ["العميل", o.customer?.name || "", 70], ["البريد", o.userEmail || "", 60], ["الهاتف", o.customer?.phone || "", 60]]
    });
  });

  (AppStore.cache.subOrders || []).forEach((so) => {
    const code = String(so.ticketCode || so.id.slice(0, 10)).replace(/^#/, "");
    pool.push({
      type: "suborder", route: "subscriptions", id: so.id, title: code,
      subtitle: `طلب اشتراك • ${so.targetEmail || ""}`,
      suggestions: [code, so.customerName],
      fields: [["رقم التذكرة", code, 100], ["البريد", so.targetEmail || "", 70], ["العميل", so.customerName || "", 60]]
    });
  });

  // أقسام الكنترول نفسها قابلة للبحث بحسب صلاحية المستخدم
  for (const group of DOCK_GROUPS) {
    for (const st of group.subtabs) {
      let allowed = false;
      try { allowed = st.allowed(); } catch (_) { allowed = false; }
      if (!allowed) continue;
      pool.push({
        type: "section", route: st.id, id: st.id, title: st.label,
        subtitle: `${group.label} • ${st.subtitle || ""}`,
        icon: st.icon,
        suggestions: [st.label],
        fields: [["القسم", st.label, 95], ["الوصف", `${group.label} ${st.subtitle || ""}`, 45]]
      });
    }
  }

  const matches = rankSearchItems(pool, rawQ, 30);
  const smartSuggestions = buildSmartSuggestions(pool, rawQ, { limit: 7 });

  if (matches.length === 0 && smartSuggestions.length === 0) {
    els.searchResults.innerHTML = `<div class="empty-state" style="padding:24px;"><p>لا توجد نتائج مطابقة لـ «${escapeHtml(rawQ)}»</p></div>`;
    return;
  }

  const boldRest = (text) => {
    const t = String(text || "");
    const i = t.toLowerCase().indexOf(rawQ.toLowerCase());
    if (i < 0) return `<b>${escapeHtml(t)}</b>`;
    return `${escapeHtml(t.slice(0, i + rawQ.length))}<b>${escapeHtml(t.slice(i + rawQ.length))}</b>`;
  };
  const byType = (type, n) => matches.filter(({ item }) => item.type === type).slice(0, n);
  const authors = byType("author", 8);
  const books = byType("book", 10);
  const rest = matches.filter(({ item }) => item.type !== "author" && item.type !== "book").slice(0, 12);
  const idxOf = (item) => matches.findIndex((m) => m.item === item);

  els.searchResults.innerHTML = `
    ${smartSuggestions.length ? `<div class="ss-terms" role="listbox" aria-label="اقتراحات البحث">${smartSuggestions.map((sg) => `
      <button type="button" class="ss-term ss-focusable" data-ss-term="${escapeHtml(sg.text)}">
        <i data-lucide="${sg.kind === "tag" ? "hash" : "search"}"></i>
        <span class="ss-term-text">${boldRest(sg.text)}</span>
        <span class="ss-term-kind">${sg.kind === "tag" ? "هاشتاق" : "اقتراح"}</span>
      </button>`).join("")}</div>` : ""}
    ${authors.length ? `<div class="ss-group-label">المؤلفون</div><div class="ss-authors">${authors.map(({ item }) => `
      <button type="button" class="ss-author-card ss-focusable" data-sr-idx="${idxOf(item)}">
        ${safeUrl(item.image) ? `<img src="${escapeHtml(safeUrl(item.image))}" alt="" width="56" height="56" loading="lazy" decoding="async" />` : `<span class="ss-author-fallback">${escapeHtml((item.title || "ص").charAt(0))}</span>`}
        <strong>${escapeHtml(item.title)}</strong>
        <small>مؤلف لدى الدار</small>
      </button>`).join("")}</div>` : ""}
    ${books.length ? `<div class="ss-group-label">الكتب</div><div class="ss-books">${books.map(({ item }) => `
      <button type="button" class="ss-book-card ss-focusable" data-sr-idx="${idxOf(item)}">
        ${safeUrl(item.image) ? `<img src="${escapeHtml(safeUrl(item.image))}" alt="" width="96" height="144" loading="lazy" decoding="async" />` : `<span class="ss-book-fallback">${escapeHtml((item.title || "ص").charAt(0))}</span>`}
        <strong>${escapeHtml(item.title)}</strong>
        <small>${escapeHtml(item.subtitle)}</small>
      </button>`).join("")}</div>` : ""}
    ${rest.length ? `<div class="ss-group-label">نتائج أخرى</div>${rest.map(({ item }) => `
      <div class="smart-item ss-focusable" data-sr-idx="${idxOf(item)}" role="button" tabindex="0">
        ${safeUrl(item.image) ? `<img class="smart-item-thumb" src="${escapeHtml(safeUrl(item.image))}" alt="" width="40" height="40" loading="lazy" decoding="async" />`
          : `<div class="smart-item-thumb"><i data-lucide="${escapeHtml(item.icon || "sparkles")}"></i></div>`}
        <div class="smart-item-info">
          <strong>${escapeHtml(item.title)}</strong>
          <small>${escapeHtml(item.subtitle)}</small>
        </div>
      </div>`).join("")}` : ""}
  `;
  refreshIcons(els.searchResults);

  els.searchResults.querySelectorAll("[data-ss-term]").forEach((btn) => {
    btn.addEventListener("click", () => {
      els.searchInput.value = btn.getAttribute("data-ss-term") || "";
      renderSmartSearchResults();
      els.searchInput.focus();
    });
  });
  els.searchResults.querySelectorAll("[data-sr-idx]").forEach((row) => {
    row.addEventListener("click", () => {
      const chosen = matches[Number(row.getAttribute("data-sr-idx"))]?.item;
      closeSearchOverlay();
      if (chosen) navigateTo(chosen.route, { focusId: chosen.id });
    });
  });
}

// ربط أحداث الواجهة
document.getElementById("btn-banner-home")?.addEventListener("click", () => navigateTo("home"));
["btn-kontrol-theme", "btn-kontrol-auth-theme"].forEach((id) => {
  document.getElementById(id)?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-sfq-theme") === "dark" ? "dark" : "light";
    applyKontrolTheme(current === "dark" ? "light" : "dark");
  });
});
syncThemeButton(document.documentElement.getAttribute("data-sfq-theme") === "dark" ? "dark" : "light");
document.getElementById("btn-open-search-overlay")?.addEventListener("click", openSearchOverlay);
document.getElementById("btn-close-search-overlay")?.addEventListener("click", closeSearchOverlay);
els.searchOverlay?.addEventListener("click", (e) => { if (e.target === els.searchOverlay) closeSearchOverlay(); });
let searchDebounceTimer = null;
els.searchInput?.addEventListener("input", () => {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(renderSmartSearchResults, 90);
});
els.searchInput?.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    closeSearchOverlay();
    document.getElementById("btn-open-search-overlay")?.focus();
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const items = [...els.searchResults.querySelectorAll(".ss-focusable")];
    if (!items.length) return;
    e.preventDefault();
    const cur = items.findIndex((el) => el.classList.contains("ss-active"));
    const next = e.key === "ArrowDown" ? Math.min(items.length - 1, cur + 1) : Math.max(0, cur - 1);
    items.forEach((el) => el.classList.remove("ss-active"));
    items[next].classList.add("ss-active");
    items[next].scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter") {
    const active = els.searchResults.querySelector(".ss-focusable.ss-active");
    if (active) { e.preventDefault(); active.click(); }
  }
});

document.getElementById("btn-pwa-install-now")?.addEventListener("click", triggerPwaInstall);
document.getElementById("btn-install-pwa-menu")?.addEventListener("click", triggerPwaInstall);
document.getElementById("btn-pwa-dismiss")?.addEventListener("click", () => {
  sessionStorage.setItem("safaqat_ctrl_pwa_dismissed", "1");
  document.getElementById("pwa-install-banner")?.classList.add("hidden");
});

document.getElementById("btn-account-menu")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const nextHidden = !els.accountPopover.classList.contains("hidden");
  els.accountPopover.classList.toggle("hidden", nextHidden);
  e.currentTarget.setAttribute("aria-expanded", String(!nextHidden));
});
document.addEventListener("click", (e) => {
  const wrap = els.accountPopover?.parentElement;
  if (els.accountPopover && wrap && !wrap.contains(e.target)) {
    els.accountPopover.classList.add("hidden");
    document.getElementById("btn-account-menu")?.setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (els.searchOverlay && !els.searchOverlay.classList.contains("hidden")) {
    closeSearchOverlay();
    document.getElementById("btn-open-search-overlay")?.focus();
    return;
  }
  if (els.accountPopover && !els.accountPopover.classList.contains("hidden")) {
    els.accountPopover.classList.add("hidden");
    document.getElementById("btn-account-menu")?.setAttribute("aria-expanded", "false");
    document.getElementById("btn-account-menu")?.focus();
  }
});

els.btnGoogleLogin?.addEventListener("click", async () => {
  setAuthError("");
  els.btnGoogleLogin.disabled = true;
  try {
    await loginWithGoogle();
  } catch (err) {
    setAuthError(err?.message || "تعذر إتمام تسجيل الدخول.");
    els.btnGoogleLogin.disabled = false;
  }
});

document.getElementById("btn-logout")?.addEventListener("click", async () => {
  els.accountPopover.classList.add("hidden");
  const ok = await confirmAction({ title: "تسجيل الخروج", message: "هل تريد تسجيل الخروج من صفقات كنترول؟" });
  if (!ok) return;
  await logoutUser();
  showToast("تم تسجيل الخروج.", "info");
});

onAuthStateChanged(auth, async (user) => {
  window.__kontrolAuthSeen = true;
  // الإعدادات ومفاتيح الميزات قبل رسم التبويبات حتى لا تظهر وحدة مخفية لحظةً
  const settingsReady = loadGlobalSettings().catch(() => {});

  if (!user) {
    stopFeaturesPolling();
    window.__kontrolPhotoUnsub?.();
    window.__kontrolPhotoUnsub = null;
    if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
    showScreen("auth");
    refreshIcons(els.authScreen);
    return;
  }

  try {
    const access = await Promise.race([
      resolveAccessForUser(user),
      new Promise((_, reject) => setTimeout(
        () => reject(new Error("تأخر التحقق من الجلسة؛ جلستك لم تُمس، أعد المحاولة.")), 15000))
    ]);
    if (access.role === "denied" || access.role === "guest") {
      await logoutUser();
      setAuthError(`الحساب (${user.email}) غير مصرح له بالدخول.`);
      if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
      showScreen("auth");
      refreshIcons(els.authScreen);
      return;
    }

    els.sidebarRoleBadge.textContent = access.roleLabel;
    els.userDisplayName.textContent = access.displayName;
    els.userEmailText.textContent = access.email;

    const paintUnifiedPhoto = (rawUrl) => {
      const url = safeUrl(rawUrl);
      setCurrentPhotoURL(url);
      if (url) {
        els.userAvatarImg.src = url;
        els.userAvatarImg.classList.remove("hidden");
        els.userAvatarIcon.classList.add("hidden");
        if (els.popoverAvatarImg) { els.popoverAvatarImg.src = url; els.popoverAvatarImg.classList.remove("hidden"); }
        if (els.popoverAvatarIcon) els.popoverAvatarIcon.classList.add("hidden");
      } else {
        els.userAvatarImg.classList.add("hidden");
        els.userAvatarIcon.classList.remove("hidden");
        if (els.popoverAvatarImg) els.popoverAvatarImg.classList.add("hidden");
        if (els.popoverAvatarIcon) els.popoverAvatarIcon.classList.remove("hidden");
      }
    };

    paintUnifiedPhoto(access.photoURL);

    /* صورة موحدة من مصدر واحد (users/{uid}): استماع لحظي + زر مستقل داخل القائمة (بلا تصادم مع زر القائمة)
       ومع حذف الأفاتار القديم من R2 بعد نجاح الحفظ فقط */
    window.__kontrolPhotoUnsub?.();
    let currentAvatarKey = "";
    let lastPhotoUrl = access.photoURL || "";
    window.__kontrolPhotoUnsub = onSnapshot(doc(db, "users", user.uid), (snap) => {
      const d = snap.data() || {};
      if (typeof d.avatarKey === "string") currentAvatarKey = d.avatarKey;
      const unified = d.avatarUrl || d.photoURL || access.photoURL || "";
      if (unified === lastPhotoUrl) return;
      lastPhotoUrl = unified;
      paintUnifiedPhoto(unified);
    }, () => {});

    if (els.btnChangeAvatar && !els.btnChangeAvatar.dataset.photoBound) {
      els.btnChangeAvatar.dataset.photoBound = "1";
      els.btnChangeAvatar.addEventListener("click", (e) => {
        e.stopPropagation();
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "image/*";
        inp.onchange = async () => {
          const file = inp.files?.[0];
          if (!file) return;
          const prevKey = currentAvatarKey;
          els.btnChangeAvatar.disabled = true;
          try {
            const res = await uploadToBridge(file, "public/avatars");
            const nextUrl = safeUrl(res.url);
            const nextKey = res.key || "";
            if (!nextUrl) throw new Error("لم يرجع الجسر رابط صورة صالحاً.");
            await setDoc(doc(db, "users", user.uid), {
              avatarUrl: nextUrl,
              photoURL: nextUrl,
              avatarKey: nextKey,
              updatedAt: serverTimestamp()
            }, { merge: true });
            currentAvatarKey = nextKey;
            paintUnifiedPhoto(nextUrl);
            if (prevKey && prevKey !== nextKey) {
              await deleteFromBridge(prevKey).catch(() => {});
            }
            window.dispatchEvent(new CustomEvent("kontrol-avatar-updated", { detail: { url: nextUrl } }));
            showToast("تم تحديث صورتك في كل المنصة وحذف القديمة.", "success");
          } catch (err) {
            showToast(err?.message || "تعذر رفع الصورة.", "danger");
          } finally {
            els.btnChangeAvatar.disabled = false;
          }
        };
        inp.click();
      });
    }
    showScreen("dashboard");
    refreshIcons(els.dashboardShell);
    startFeaturesPolling();

    loadCategoriesAndTags().catch(() => {});
    await settingsReady;
    window.dispatchEvent(new CustomEvent("kontrol-access-ready"));
    // رابط عميق من بريد التنبيه الداخلي: ?view=orders|subscriptions|customer-updates&focus=<id>
    const deep = new URLSearchParams(window.location.search);
    const deepView = deep.get("view");
    if (["orders", "subscriptions", "customer-updates", "app-notifications", "shipping"].includes(deepView)) {
      await navigateTo(deepView, { focusId: deep.get("focus") || undefined });
    } else {
      await navigateTo("home");
    }
  } catch (err) {
    console.error("Boot error:", err);
    setAuthError(`خطأ في التحقق من الصلاحيات (${err?.code || err?.message || "Firestore"})`);
    if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
    showScreen("auth");
  }
});
