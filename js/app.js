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
  isAdminOrDev,
  getAccessState,
  savePinnedTools
} from "./core/permissions.js";
import { parseKontrolIntent, matchesIntentStatus, mergePinnedTools, sanitizePinIds, TOOL_KEYWORDS, SETTING_ENTRIES, stripFillerWords } from "./core/kontrol-tools.js";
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
  renderMorphingDock,
  warnLoadFailure
} from "./core/ui.js";

import * as DashboardHome from "./modules/dashboard-home.js";
import * as AnalyticsStudio from "./modules/analytics-studio.js";
import { visibleAnalyticsSections } from "./core/analytics.js";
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
import { normalizeSearchText, rankSearchItems, buildSmartSuggestions, deepSearchText } from "./core/search-logic.js";
import { readEasyState, saveEasyState, easyFocusIds } from "./core/easy-mode.js";
import { extractPasteSignals, toLatinDigits } from "./core/paste-recognize.js";
import { invoiceNumberOf, invoiceCodesOf } from "./core/invoice-number.js";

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
      },
      {
        id: "analytics",
        label: "الاستوديو التحليلي",
        subtitle: "تحليل المشروع كاملًا كليًا وجزئيًا بحسب صلاحياتك",
        icon: "chart-column",
        allowed: () => visibleAnalyticsSections(can, isDeveloper()).length > 1,
        module: AnalyticsStudio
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
        allowed: () => can("categories"),
        module: CategoriesManager
      },
      {
        id: "authors",
        label: "المؤلفون",
        subtitle: "ملفات المؤلفين، الشارة القرمزية، والمقتطفات",
        icon: "feather",
        allowed: () => can("authors"),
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
        subtitle: "الطلبات والمبيعات والشحن والدفع والفواتير في مكان واحد",
        icon: "receipt",
        allowed: () => can("orders") || can("settings.shipping_view") || can("settings.shipping") || can("notifications.view"),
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
        hidden: true,
        label: "تحديثات العملاء",
        subtitle: "بريد وواتساب معاً: حالة الطلب والفاتورة والاشتراك",
        icon: "messages-square",
        allowed: () => isDeveloper() || (kontrolFeatureVisible("kontrol.customer_updates") && can("notifications.view")),
        module: CustomerUpdates
      },
      {
        id: "shipping",
        hidden: true,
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
        label: "الإعدادات والعبارات",
        subtitle: "المظهر والأمان والعبارات والاقتباسات، وصورة معاينة الرابط",
        icon: "sparkles",
        allowed: () => true,
        module: SettingsCenter
      },
      {
        id: "team",
        label: "الفريق والدعم",
        subtitle: "الموظفون، تذاكر الدعم، التقييمات، والرقابة",
        icon: "users",
        allowed: () => can("employees.view") || can("audit.view") || can("support") || can("reviews"),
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
let lastNonSearchView = "home";
let searchIndexLoaded = false;
let searchIndexLoading = false;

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
  searchPage: document.getElementById("search-page"),
  searchInput: document.getElementById("global-quick-search"),
  searchResults: document.getElementById("global-search-results")
};

function showScreen(mode) {
  if (mode !== "boot") window.__kontrolBooted = true;
  if (mode !== "dashboard") document.body.classList.remove("is-search-page");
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

/* الوضع السهل المتكيف — أمر أحمد 2026-12-23: الأدوات المختارة وحدها في
 * الواجهة كلها (دوك، تبويبات، بحث، دليل، روابط عميقة)، كأنه منح نفسه
 * صلاحيات مؤقتة عليها فقط مثل منح موظف. */
function easyFocus() {
  const allowedIds = allTools().filter((t) => t.allowed).map((t) => t.id);
  const state = readEasyState(getAccessState().email || "me", allowedIds);
  const ids = easyFocusIds(state, allowedIds);
  return { state, ids, set: new Set(ids), allowedIds };
}
function getAllowedGroups() {
  const focus = easyFocus();
  return DOCK_GROUPS
    .map((g) => ({ ...g, subtabs: g.subtabs.filter((st) =>
      st.allowed() && (!focus.ids.length || st.id === "home" || focus.set.has(st.id))) }))
    .filter((g) => g.subtabs.length > 0);
}
function renderEasyFocusBar() {
  const focus = easyFocus();
  let bar = document.getElementById("easy-focus-bar");
  if (!focus.ids.length || activeSubtabId === "home" || activeSubtabId === "search") {
    bar?.classList.add("hidden");
    return;
  }
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "easy-focus-bar";
    bar.setAttribute("aria-label", "الوضع السهل");
    bar.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 12px;padding:10px 14px;border-radius:18px;border:1px solid var(--border,rgba(0,0,0,.08));background:var(--brand-soft,rgba(158,27,50,.07));overflow:hidden";
    document.querySelector(".main-canvas")?.prepend(bar);
  }
  const labels = focus.ids.map((id) => allTools().find((t) => t.id === id)?.label).filter(Boolean);
  bar.classList.remove("hidden");
  bar.innerHTML = `
    <strong style="flex:1 1 100%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">الوضع السهل: ${escapeHtml(labels.join("، "))} فقط</strong>
    <button type="button" class="btn btn-ghost btn-sm" id="btn-easy-focus-edit"><span>غيّر أدواتي</span></button>
    <button type="button" class="btn btn-ghost btn-sm" id="btn-easy-focus-off"><span>الوضع العادي</span></button>`;
  bar.querySelector("#btn-easy-focus-edit")?.addEventListener("click", () => navigateTo("home", { easyPicker: true }));
  bar.querySelector("#btn-easy-focus-off")?.addEventListener("click", () => {
    saveEasyState(getAccessState().email || "me", { ...focus.state, enabled: false, lastPromptAt: Date.now() }, focus.allowedIds);
    navigateTo("home");
  });
}

const DEV_ONLY_TOOLS = new Set(["settings", "features", "access", "dev-studio"]);
function allTools() {
  return DOCK_GROUPS.flatMap((g) => g.subtabs.filter((st) => !st.hidden).map((st) => ({
    id: st.id, label: st.label, icon: st.icon, groupLabel: g.label,
    allowed: (() => { try { return st.allowed(); } catch (_) { return false; } })()
  })));
}
function myPins() {
  const access = getAccessState();
  const allowedIds = allTools().filter((t) => t.allowed).map((t) => t.id);
  let local = [];
  try { local = JSON.parse(localStorage.getItem(`safaqat_kontrol_pins_${access.email || "me"}`) || "[]"); } catch (_) {}
  return mergePinnedTools([...(access.pinnedTools || []), ...local], access.pinnedToolsByDev || [], allowedIds);
}
async function togglePin(toolId) {
  const access = getAccessState();
  const allowedIds = allTools().filter((t) => t.allowed).map((t) => t.id);
  const current = myPins();
  const next = current.includes(toolId) ? current.filter((x) => x !== toolId) : [...current, toolId];
  const clean = sanitizePinIds(next, allowedIds);
  try { localStorage.setItem(`safaqat_kontrol_pins_${access.email || "me"}`, JSON.stringify(clean)); } catch (_) {}
  try { await savePinnedTools(access.email, clean); } catch (_) { /* التثبيت المحلي باقٍ إن رفضت القواعد */ }
  return clean;
}

function restoreMainDock() {
  const focus = easyFocus();
  if (focus.ids.length) {
    const tools = allTools().filter((t) => focus.set.has(t.id));
    const items = [
      ...(tools.length > 1 ? [{ id: "home", label: "أدواتي", icon: "sparkles", onClick: () => navigateTo("home") }] : []),
      ...tools.map((t) => ({ id: t.id, label: t.label, icon: t.icon, onClick: () => navigateTo(t.id) }))
    ];
    renderMorphingDock(items, { activeId: activeSubtabId, mode: "main" });
    renderEasyFocusBar();
    return;
  }
  document.getElementById("easy-focus-bar")?.classList.add("hidden");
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
  els.subtabsStrip.innerHTML = group.subtabs.filter((st) => !st.hidden).map((st) => `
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
  document.body.classList.toggle("is-search-page", targetId === "search");
  if (targetId === "search") {
    await renderSearchPage(ctx);
    return;
  }

  const focus = easyFocus();
  if (focus.ids.length && targetId !== "home") {
    const asGroup = DOCK_GROUPS.find((g) => g.id === targetId);
    if (asGroup) {
      const first = asGroup.subtabs.find((st) => focus.set.has(st.id));
      targetId = first ? first.id : "home";
    } else if (!focus.set.has(targetId)) {
      targetId = "home";
    }
  }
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
  lastNonSearchView = targetSubtab.id;
  clearSearchUrlParams();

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
      pinnableTools: allTools().filter((t) => t.allowed),
      pinnableToolsAll: isDeveloper() ? allTools().filter((t) => !DEV_ONLY_TOOLS.has(t.id)) : allTools().filter((t) => t.allowed),
      myPins: myPins(),
      togglePin,
      setHeadingActions,
      setContextualDock,
      restoreMainDock
    });
  } catch (err) {
    console.error("Module render error:", err);
    /* أمر أحمد 2026-12-23: ما لا صلاحية له لا يظهر ولا يُفتح ولا خطأ —
     * رفض صلاحية من القاعدة يعني رجوعًا هادئًا للرئيسية. */
    if (/permission|insufficient/i.test(String(err?.code || err?.message || "")) && targetSubtab.id !== "home") {
      navigateTo("home");
      return;
    }
    els.viewContainer.innerHTML = `
      <div class="glass-card section-card">
        <div class="alert-box alert-danger">تعذر تحميل هذا القسم: ${escapeHtml(err?.message || "خطأ غير متوقع")}</div>
      </div>
    `;
  }
}

/* ============================================================================
 * صفحة البحث الذكي الكاملة المستقلة في كامل لوحة التحكم (يُحمّل الفهرس عند الطلب)
 * ========================================================================== */

const KONTROL_RECENT_SEARCHES_KEY = "safaqat_kontrol_recent_searches";
const KONTROL_SEARCH_STEP = 24;
const VALID_KONTROL_FILTERS = new Set(["all", "book", "author", "order", "customer", "suborder", "distribution", "section", "record"]);
const VALID_KONTROL_SORTS = new Set(["relevance", "title", "title-desc"]);

const searchState = {
  filter: "all",
  sort: "relevance",
  limit: KONTROL_SEARCH_STEP
};

function readKontrolRecentSearches() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KONTROL_RECENT_SEARCHES_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of parsed) {
      const val = String(entry || "").trim().replace(/\s+/g, " ");
      const key = normalizeSearchText(val);
      if (key.length < 2 || seen.has(key)) continue;
      seen.add(key);
      out.push(val);
      if (out.length >= 8) break;
    }
    return out;
  } catch (_) {
    return [];
  }
}

function saveKontrolRecentSearch(rawQuery) {
  const clean = String(rawQuery || "").trim().replace(/\s+/g, " ");
  const key = normalizeSearchText(clean);
  if (key.length < 2) return;
  try {
    const next = [clean, ...readKontrolRecentSearches().filter((x) => normalizeSearchText(x) !== key)].slice(0, 8);
    localStorage.setItem(KONTROL_RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch (_) {}
}

function removeKontrolRecentSearch(rawQuery) {
  const key = normalizeSearchText(rawQuery);
  try {
    const next = readKontrolRecentSearches().filter((x) => normalizeSearchText(x) !== key);
    if (next.length) localStorage.setItem(KONTROL_RECENT_SEARCHES_KEY, JSON.stringify(next));
    else localStorage.removeItem(KONTROL_RECENT_SEARCHES_KEY);
  } catch (_) {}
}

function buildKontrolSearchUrl() {
  const params = new URLSearchParams(window.location.search);
  params.set("view", "search");
  params.delete("focus");
  const q = els.searchInput?.value.trim() || "";
  if (q) params.set("q", q); else params.delete("q");
  if (searchState.filter !== "all") params.set("type", searchState.filter); else params.delete("type");
  if (searchState.sort !== "relevance") params.set("sort", searchState.sort); else params.delete("sort");
  const qs = params.toString();
  return `${window.location.pathname}${qs ? `?${qs}` : ""}`;
}

function syncKontrolSearchUrl() {
  if (activeSubtabId !== "search") return;
  const next = buildKontrolSearchUrl();
  const cur = `${window.location.pathname}${window.location.search}`;
  if (next !== cur) window.history.replaceState(null, "", next);
}

function clearSearchUrlParams() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("view") !== "search") return;
  params.delete("view");
  params.delete("q");
  params.delete("type");
  params.delete("sort");
  const qs = params.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
}

function syncKontrolSearchControlsUI(counts = null) {
  const labels = {
    all: "الكل",
    book: "الكتب",
    author: "المؤلفون",
    order: "طلبات المتجر",
    customer: "العملاء",
    suborder: "الاشتراكات",
    distribution: "نقاط التوزيع",
    section: "أقسام الكنترول",
    record: "سجلات الدار"
  };
  const focus = easyFocus();
  const inFocus = (...routes) => !focus.ids.length || routes.some((r) => focus.set.has(r));
  const allowedByType = {
    all: true,
    book: can("books") && inFocus("books"),
    author: can("authors") && inFocus("authors"),
    order: can("orders") && inFocus("orders"),
    customer: (can("orders") || can("subscriptions")) && inFocus("orders", "subscriptions"),
    suborder: can("subscriptions") && inFocus("subscriptions"),
    distribution: can("events") && inFocus("distribution"),
    section: true,
    record: true
  };
  if (!allowedByType[searchState.filter]) searchState.filter = "all";

  document.querySelectorAll("[data-search-filter]").forEach((btn) => {
    const type = btn.getAttribute("data-search-filter");
    btn.classList.toggle("hidden", !allowedByType[type]);
    const active = type === searchState.filter;
    btn.classList.toggle("is-active", active);
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
    const count = counts && typeof counts[type] === "number" ? counts[type] : null;
    const label = labels[type] || type;
    btn.innerHTML = count !== null
      ? `<span>${escapeHtml(label)}</span><span class="search-chip-count tabular-nums">${count}</span>`
      : `<span>${escapeHtml(label)}</span>`;
  });

  const sortLabels = { relevance: "الأكثر صلة", title: "أبجدياً (أ-ي)", "title-desc": "أبجدياً (ي-أ)" };
  const sortLabel = document.getElementById("kontrol-search-sort-label");
  if (sortLabel) sortLabel.textContent = sortLabels[searchState.sort] || sortLabels.relevance;
  document.querySelectorAll("[data-kontrol-search-sort]").forEach((opt) => {
    const active = opt.getAttribute("data-kontrol-search-sort") === searchState.sort;
    opt.classList.toggle("is-active", active);
    opt.setAttribute("aria-selected", String(active));
  });
  const activeFilters = (searchState.filter !== "all" ? 1 : 0) + (searchState.sort !== "relevance" ? 1 : 0);
  document.getElementById("btn-kontrol-search-filters-toggle")?.classList.toggle("has-active-filters", activeFilters > 0);
  const filtersCount = document.getElementById("kontrol-search-filters-count");
  if (filtersCount) {
    filtersCount.textContent = String(activeFilters);
    filtersCount.classList.toggle("hidden", activeFilters === 0);
  }

  const isModified = searchState.filter !== "all" || searchState.sort !== "relevance";
  document.getElementById("btn-kontrol-search-reset")?.classList.toggle("hidden", !isModified);
}

function resetKontrolSearchFilters() {
  searchState.filter = "all";
  searchState.sort = "relevance";
  searchState.limit = KONTROL_SEARCH_STEP;
  syncKontrolSearchUrl();
  renderSmartSearchResults();
}

/* سجلات إضافية من قاعدة البيانات، كل مجموعة بصلاحية قسمها فقط:
 * ما خارج صلاحية المستخدم لا يُحمَّل أصلًا فلا يظهر ولا يفتح. */
const SEARCH_RECORD_SOURCES = [
  { key: "accessories", collection: "accessories", gate: () => can("books"), route: "accessories", icon: "sparkles", label: "إكسسوار", titleKeys: ["title", "name"] },
  { key: "contracts", collection: "contracts", gate: () => can("contracts.view"), route: "contracts", icon: "file-signature", label: "تعاقد نشر", titleKeys: ["title", "bookTitle", "authorName", "name"] },
  { key: "coupons", collection: "coupons", gate: () => can("coupons"), route: "coupons", icon: "ticket-percent", label: "كوبون خصم", titleKeys: ["code", "title", "name"] },
  { key: "bundles", collection: "bundles", gate: () => can("coupons"), route: "coupons", icon: "package", label: "باكج كتب", titleKeys: ["title", "name"] },
  { key: "events", collection: "events", gate: () => can("events"), route: "events", icon: "calendar-days", label: "فعالية", titleKeys: ["title", "name"] },
  { key: "quotes", collection: "author_quotes", gate: () => isDeveloper(), route: "settings-center", icon: "quote", label: "عبارة / اقتباس", titleKeys: ["text", "quote", "author"] },
  { key: "supportTickets", collection: "support_tickets", gate: () => can("support"), route: "team", ctx: { initialTab: "support" }, icon: "life-buoy", label: "تذكرة دعم", titleKeys: ["subject", "title", "email", "name"] },
  { key: "reviews", collection: "reviews", gate: () => can("reviews"), route: "team", icon: "star", label: "تقييم", titleKeys: ["bookTitle", "userName", "comment", "text"] },
  { key: "comments", collection: "comments", gate: () => can("reviews"), route: "team", icon: "message-circle", label: "تعليق", titleKeys: ["bookTitle", "userName", "text", "comment"] },
  { key: "employees", collection: "employees", gate: () => can("employees.view"), route: "internal", icon: "id-card", label: "موظف", titleKeys: ["name", "jobTitle", "email"] },
  { key: "inventoryItems", collection: "inventory_items", gate: () => can("inventory.view"), route: "internal", icon: "boxes", label: "صنف مخزون", titleKeys: ["title", "name", "bookTitle"] },
  { key: "tasks", collection: "tasks", gate: () => can("tasks.view"), route: "internal", icon: "list-checks", label: "مهمة فريق", titleKeys: ["title", "name", "description"] },
  { key: "accountingEntries", collection: "accounting_entries", gate: () => can("accounting.view"), route: "internal", icon: "calculator", label: "قيد محاسبي", titleKeys: ["title", "description", "category", "name"] },
  { key: "paymentMethods", collection: "payment_methods", gate: () => can("subscriptions"), route: "subscriptions", ctx: { initialTab: "banks" }, icon: "landmark", label: "طريقة دفع / حساب بنكي", titleKeys: ["name", "bankName", "title"] },
  { key: "staffAccounts", collection: "staff_accounts", gate: () => isDeveloper(), route: "access", icon: "shield-check", label: "حساب صلاحية موظف", titleKeys: ["name", "email", "jobTitle"] },
  { key: "auditLogs", collection: "audit_logs", gate: () => can("audit.view"), route: "team", icon: "scroll-text", label: "سجل رقابة", titleKeys: ["action", "actorEmail", "email", "summary"] }
];

async function ensureSearchIndex({ force = false } = {}) {
  if (searchIndexLoading) return;
  if (searchIndexLoaded && !force) return;
  searchIndexLoading = true;
  try {
    const empty = Promise.resolve({ docs: [] });
    /* بلا حدّ عددي: كل سجلات المجموعات المسموحة لهذا المستخدم،
     * والممنوعة لا تُطلب من الخادم أصلًا. */
    const load = (ok, name) => ok ? getDocs(collection(db, name)).catch((e) => warnLoadFailure(e)) : empty;
    const focus = easyFocus();
    const inFocus = (route) => !focus.ids.length || focus.set.has(route);
    const base = [
      ["books", can("books") && inFocus("books"), "books"],
      ["authors", can("authors") && inFocus("authors"), "authors"],
      ["orders", can("orders") && inFocus("orders"), "orders"],
      ["subOrders", can("subscriptions") && inFocus("subscriptions"), "subscription_orders"],
      ["subscriptions", can("subscriptions") && inFocus("subscriptions"), "subscriptions"],
      ["packages", can("subscriptions") && inFocus("subscriptions"), "packages"],
      ["customers", (can("orders") || can("subscriptions")) && (inFocus("orders") || inFocus("subscriptions")), "users"],
      ["distributionPoints", can("events") && inFocus("distribution"), "distribution_points"],
      ["categories", can("categories") && inFocus("categories"), "categories"]
    ];
    const extra = SEARCH_RECORD_SOURCES.map((src) => [src.key, src.gate() && inFocus(src.route), src.collection]);
    const snaps = await Promise.all([...base, ...extra].map(([, ok, name]) => load(ok, name)));
    [...base, ...extra].forEach(([key], i) => {
      AppStore.cache[key] = snaps[i].docs.map((d) => ({ id: d.id, ...d.data() }));
    });
    searchIndexLoaded = true;
  } finally {
    searchIndexLoading = false;
  }
}

function openSearchPage() {
  navigateTo("search");
}

function closeSearchPage() {
  navigateTo(lastNonSearchView || "home");
}

function bindHorizontalCapsuleDrag(container) {
  if (!container) return;
  container.querySelectorAll(".search-filter-row, .search-chips-scroll, .ss-authors, .ss-books").forEach((strip) => {
    if (strip.dataset.dragScrollBound === "1") return;
    strip.dataset.dragScrollBound = "1";
    let isDown = false;
    let startX = 0;
    let startScroll = 0;
    let moved = false;
    strip.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      isDown = true;
      moved = false;
      startX = e.clientX;
      startScroll = strip.scrollLeft;
    });
    strip.addEventListener("pointermove", (e) => {
      if (!isDown) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 5) {
        moved = true;
        strip.classList.add("is-dragging");
      }
      if (moved) strip.scrollLeft = startScroll - dx;
    });
    const endDrag = () => {
      if (!isDown) return;
      isDown = false;
      strip.classList.remove("is-dragging");
    };
    strip.addEventListener("pointerup", endDrag);
    strip.addEventListener("pointercancel", endDrag);
    strip.addEventListener("pointerleave", endDrag);
    strip.addEventListener("click", (e) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    }, true);
  });
}

async function renderSearchPage(ctx = {}) {
  if (!els.searchPage) return;
  activeGroupId = "search";
  activeSubtabId = "search";
  document.body.classList.add("is-search-page");

  els.pageTitle.textContent = "البحث الذكي";
  els.pageSubtitle.textContent = "ابحث في الكتب والمؤلفين وطلبات المتجر والاشتراكات وأقسام لوحة التحكم";
  els.subtabsBarWrap.classList.add("hidden");
  els.subtabsStrip.innerHTML = "";
  setHeadingActions("");
  restoreMainDock();

  const deep = new URLSearchParams(window.location.search);
  const nextQ = ctx.q ?? deep.get("q") ?? "";
  const nextType = ctx.type ?? deep.get("type") ?? "all";
  const nextSort = ctx.sort ?? deep.get("sort") ?? "relevance";

  searchState.filter = VALID_KONTROL_FILTERS.has(nextType) ? nextType : "all";
  searchState.sort = VALID_KONTROL_SORTS.has(nextSort) ? nextSort : "relevance";
  searchState.limit = KONTROL_SEARCH_STEP;
  els.searchInput.value = nextQ;

  els.viewContainer.replaceChildren(els.searchPage);
  els.searchPage.classList.remove("hidden");
  syncKontrolSearchUrl();
  syncKontrolSearchControlsUI();
  refreshIcons(els.searchPage);
  bindHorizontalCapsuleDrag(els.searchPage);
  renderSmartSearchResults();
  window.scrollTo({ top: 0, behavior: "auto" });
  requestAnimationFrame(() => els.searchInput.focus({ preventScroll: true }));

  ensureSearchIndex().then(() => {
    if (activeSubtabId === "search") renderSmartSearchResults();
  });
}

function renderSmartSearchResults() {
  const rawQ = els.searchInput.value.trim();
  const q = normalizeSearchText(rawQ);
  els.searchPage?.classList.toggle("is-typing", rawQ.length >= 2);
  document.getElementById("btn-clear-global-search")?.classList.toggle("hidden", !els.searchInput.value);
  const countEl = document.getElementById("kontrol-search-result-count");
  const loadMoreWrap = document.getElementById("kontrol-search-load-more-wrap");
  const loadMoreBtn = document.getElementById("btn-kontrol-search-load-more");

  if (q.length < 2) {
    if (countEl) countEl.textContent = "";
    loadMoreWrap?.classList.add("hidden");
    syncKontrolSearchControlsUI();
    const tags = [...new Set((AppStore.cache.books || []).flatMap((b) => b.tags || []))].slice(0, 10);
    const recents = readKontrolRecentSearches();
    const quickSections = [];
    for (const group of DOCK_GROUPS) {
      for (const st of group.subtabs) {
        let allowed = false;
        try { allowed = st.allowed(); } catch (_) { allowed = false; }
        const focus = easyFocus();
        if (allowed && (!focus.ids.length || focus.set.has(st.id)) && quickSections.length < 8) quickSections.push({ ...st, groupLabel: group.label });
      }
    }
    els.searchResults.innerHTML = `
      <div class="search-empty-panel">
        ${quickSections.length ? `
          <section class="search-discover-section" aria-label="انتقال سريع للأقسام">
            <div class="search-section-head">
              <strong class="search-section-title">انتقال سريع للأقسام</strong>
            </div>
            <div class="search-quick-row search-quick-grid">
              ${quickSections.map((st) => `
                <button type="button" class="search-quick-tile" data-ks-quick="${escapeHtml(st.id)}">
                  <span class="search-quick-icon"><i data-lucide="${escapeHtml(st.icon || "layers")}"></i></span>
                  <span class="search-quick-copy"><strong>${escapeHtml(st.label)}</strong><small>${escapeHtml(st.groupLabel || st.subtitle || "قسم إداري")}</small></span>
                </button>`).join("")}
            </div>
          </section>` : ""}
        ${recents.length ? `
          <section class="search-discover-section" aria-label="عمليات بحث أخيرة">
            <div class="search-section-head">
              <strong class="search-section-title">عمليات بحث أخيرة</strong>
              <button type="button" class="btn btn-ghost btn-sm search-mini-btn search-clear-recents-btn" id="btn-clear-kontrol-recents">مسح الكل</button>
            </div>
            <div class="search-chips-wrap search-chips-scroll">
              ${recents.map((x) => `
                <span class="search-recent-chip">
                  <button type="button" class="search-recent-term" data-ss-term="${escapeHtml(x)}">
                    <i data-lucide="history" style="width:14px;height:14px;"></i><span>${escapeHtml(x)}</span>
                  </button>
                  <button type="button" class="search-recent-del" data-remove-recent="${escapeHtml(x)}" aria-label="حذف ${escapeHtml(x)} من السجل" title="حذف">
                    <i data-lucide="x" style="width:14px;height:14px;"></i>
                  </button>
                </span>`).join("")}
            </div>
          </section>` : ""}
        ${tags.length ? `
          <section class="search-discover-section search-tags-divider" aria-label="وسوم الكتب">
            <div class="search-section-head">
              <strong class="search-section-title">وسوم الكتب</strong>
            </div>
            <div class="search-chips-wrap search-chips-scroll">${tags.map((t) => `<button type="button" class="ss-term search-tag-chip" data-ss-term="${escapeHtml(t)}"><i data-lucide="hash"></i><span class="ss-term-text">${escapeHtml(t)}</span></button>`).join("")}</div>
          </section>` : ""}
      </div>
    `;
    els.searchResults.querySelectorAll("[data-ks-quick]").forEach((b) => b.addEventListener("click", () => {
      navigateTo(b.getAttribute("data-ks-quick"));
    }));
    els.searchResults.querySelectorAll("[data-ss-term]").forEach((b) => b.addEventListener("click", () => {
      const val = b.getAttribute("data-ss-term") || "";
      els.searchInput.value = val;
      searchState.limit = KONTROL_SEARCH_STEP;
      saveKontrolRecentSearch(val);
      syncKontrolSearchUrl();
      renderSmartSearchResults();
      els.searchInput.focus();
    }));
    els.searchResults.querySelectorAll("[data-remove-recent]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      removeKontrolRecentSearch(b.getAttribute("data-remove-recent"));
      showToast("تم حذف العنصر من سجل البحث.", "info", 2000);
      renderSmartSearchResults();
    }));
    els.searchResults.querySelector("#btn-clear-kontrol-recents")?.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "مسح سجل البحث",
        message: "هل أنت متأكد من مسح كل عمليات البحث الأخيرة في الكنترول؟",
        confirmText: "نعم، امسح الكل",
        cancelText: "تراجع",
        danger: true
      });
      if (!ok) return;
      try { localStorage.removeItem(KONTROL_RECENT_SEARCHES_KEY); } catch (_) {}
      showToast("تم مسح سجل البحث.", "info", 2200);
      renderSmartSearchResults();
    });
    bindHorizontalCapsuleDrag(els.searchResults);
    refreshIcons(els.searchResults);
    return;
  }

  let pool = [];

  (AppStore.cache.books || []).forEach((b) => {
    pool.push({
      type: "book", route: "books", id: b.id, copyValue: b.isbn || b.id,
      title: b.title || "كتاب",
      subtitle: `كتاب • ${b.authorName || ""} • ${b.category || ""}`,
      image: b.coverUrl || "",
      tags: b.tags || [],
      suggestions: [b.title, b.authorName, b.category, b.branchName || b.branch],
      status: b.status || "", createdAt: b.createdAt,
      fields: [["العنوان", b.title, 100], ["المؤلف", b.authorName, 75], ["التصنيف", b.category, 48], ["الفرع", b.branchName || b.branch, 48], ["الوسوم", b.tags || [], 58], ["ISBN", b.isbn, 90], ["الوصف", b.description || "", 42], ["النبذة", b.synopsis || b.summary || "", 42], ["كل الحقول", deepSearchText(b), 26]]
    });
  });

  (AppStore.cache.authors || []).forEach((a) => {
    pool.push({
      type: "author", route: "authors", id: a.id,
      title: a.name || "مؤلف",
      subtitle: "مؤلف لدى الدار",
      image: authorAvatarSrc(a),
      suggestions: [a.name],
      fields: [["الاسم", a.name, 100], ["النبذة", a.bio || "", 34], ["الدولة", a.country || "", 30], ["كل الحقول", deepSearchText(a), 26]]
    });
  });

  (AppStore.cache.orders || []).forEach((o) => {
    const code = String(o.orderNumber || o.id.slice(0, 10)).replace(/^#/, "");
    const inv = invoiceNumberOf(o, o.id);
    pool.push({
      type: "order", route: "orders", id: o.id, title: inv, copyValue: inv,
      subtitle: `فاتورة طلب متجر • ${o.customer?.name || o.userEmail || ""}`,
      icon: "shopping-bag",
      suggestions: [inv, code, o.customer?.name],
      status: o.status || "", createdAt: o.createdAt,
      fields: [["رقم الفاتورة", inv, 100], ["رقم الطلب", code, 95], ["العميل", o.customer?.name || "", 70], ["البريد", o.userEmail || o.customer?.email || "", 60], ["الهاتف", o.customer?.phone || "", 60], ["المدينة", o.customer?.city || o.shipping?.city || "", 40], ["الكتب", (o.items || []).map((i) => i.title || i.name || "").join(" "), 45], ["كل الحقول", deepSearchText(o), 26]]
    });
  });

  (AppStore.cache.subOrders || []).forEach((so) => {
    const code = String(so.ticketCode || so.id.slice(0, 10)).replace(/^#/, "");
    const inv = invoiceNumberOf(so, so.id);
    pool.push({
      type: "suborder", route: "subscriptions", id: so.id, title: inv, copyValue: inv,
      subtitle: `فاتورة اشتراك • ${so.targetEmail || ""}`,
      icon: "crown",
      suggestions: [inv, code, so.customerName],
      status: so.status || "", createdAt: so.createdAt,
      fields: [["رقم فاتورة الاشتراك", inv, 100], ["رقم التذكرة", code, 95], ["البريد", so.targetEmail || "", 70], ["العميل", so.customerName || "", 60], ["الباقة", so.packageName || so.planName || "", 55], ["كل الحقول", deepSearchText(so), 26]]
    });
  });

  (AppStore.cache.subscriptions || []).forEach((sub) => {
    pool.push({
      type: "suborder", route: "subscriptions", id: sub.id, ctx: { initialTab: "active", focusId: sub.id },
      title: sub.email || sub.id,
      subtitle: `اشتراك ${sub.status === "active" ? "نشط" : (sub.status || "")} • ${sub.packageName || sub.planName || ""}`,
      icon: "crown", status: sub.status || "", createdAt: sub.createdAt, updatedAt: sub.updatedAt,
      suggestions: [sub.email, sub.packageName],
      fields: [["البريد", sub.email || sub.id, 90], ["الباقة", sub.packageName || sub.planName || "", 60], ["الحالة", sub.status || "", 40], ["كل الحقول", deepSearchText(sub), 26]]
    });
  });
  (AppStore.cache.packages || []).forEach((pkg) => {
    pool.push({
      type: "suborder", route: "subscriptions", id: pkg.id, ctx: { initialTab: "packages", focusId: pkg.id },
      title: pkg.name || "باقة", subtitle: "باقة اشتراك", icon: "package",
      suggestions: [pkg.name],
      fields: [["اسم الباقة", pkg.name || "", 95], ["الوصف", pkg.description || "", 40], ["كل الحقول", deepSearchText(pkg), 26]]
    });
  });
  (AppStore.cache.customers || []).forEach((u) => {
    pool.push({
      type: "customer", route: can("orders") ? "orders" : "subscriptions", id: u.id, copyValue: u.email || u.id,
      ctx: { customerQuery: u.email || u.displayName || u.name || "" },
      title: u.displayName || u.name || u.email || "عميل",
      subtitle: `عميل • ${u.email || ""}`,
      image: u.photoURL || "", icon: "user-round",
      suggestions: [u.displayName || u.name, u.email],
      fields: [["الاسم", u.displayName || u.name || "", 95], ["البريد", u.email || "", 80], ["الهاتف", u.phone || u.phoneNumber || "", 60], ["كل الحقول", deepSearchText(u), 26]]
    });
  });
  (AppStore.cache.distributionPoints || []).forEach((d) => {
    pool.push({
      type: "distribution", route: "distribution", id: d.id,
      ctx: { initialTab: "distribution", focusId: d.id },
      title: d.name || "نقطة توزيع",
      subtitle: `نقطة توزيع • ${d.country || ""} ${d.region || ""}`,
      icon: "store",
      suggestions: [d.name, d.country],
      fields: [["الاسم", d.name || "", 100], ["الدولة", d.country || "", 60], ["المنطقة", d.region || "", 55], ["العنوان", d.address || "", 45], ["الهاتف", d.phone || "", 55], ["كل الحقول", deepSearchText(d), 26]]
    });
  });
  (AppStore.cache.categories || []).forEach((c) => {
    pool.push({
      type: "section", route: "categories", id: c.id, ctx: { focusId: c.id },
      title: c.name || c.title || "قسم", subtitle: "قسم في المكتبة", icon: "folder-tree",
      suggestions: [c.name || c.title],
      fields: [["القسم", c.name || c.title || "", 90], ["الوصف", c.description || "", 40], ["كل الحقول", deepSearchText(c), 26]]
    });
  });

  // سجلات باقي قاعدة البيانات (المحمّلة بصلاحيتها فقط) بكل حقولها
  for (const src of SEARCH_RECORD_SOURCES) {
    if (!src.gate()) continue;
    for (const rec of AppStore.cache[src.key] || []) {
      const title = src.titleKeys.map((k) => rec[k]).find((v) => typeof v === "string" && v.trim()) || src.label;
      pool.push({
        type: "record", route: src.route, id: rec.id, ctx: { ...(src.ctx || {}), focusId: rec.id },
        title: String(title).slice(0, 90), subtitle: src.label, icon: src.icon, copyValue: rec.id,
        suggestions: [String(title).slice(0, 60)],
        status: rec.status || "", createdAt: rec.createdAt, updatedAt: rec.updatedAt,
        fields: [["العنوان", String(title), 95], ["النوع", src.label, 50], ["كل الحقول", deepSearchText(rec), 30]]
      });
    }
  }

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
        suggestions: [st.label, ...(TOOL_KEYWORDS[st.id] || "").split(" ").slice(0, 6)],
        fields: [["القسم", st.label, 95], ["الوصف", `${group.label} ${st.subtitle || ""}`, 45], ["كلمات مفتاحية", TOOL_KEYWORDS[st.id] || "", 70]]
      });
    }
  }

  // كل إعداد وأداة منفردة بكلماتها ومرادفاتها وعاميتها، ضمن صلاحية قسمها فقط
  const allowedRoutes = new Set(pool.filter((x) => x.type === "section").map((x) => x.route));
  for (const entry of SETTING_ENTRIES) {
    if (!allowedRoutes.has(entry.route)) continue;
    if (entry.perm && !can(entry.perm)) continue;
    pool.push({
      type: "section", route: entry.route, id: entry.id, ctx: entry.ctx || {},
      title: entry.label, subtitle: "إعداد / أداة في الكنترول", icon: entry.icon,
      suggestions: [entry.label, ...entry.keywords.split(" ").slice(0, 5)],
      fields: [["الأداة", entry.label, 98], ["كلمات مفتاحية", entry.keywords, 78]]
    });
  }

  const focusNow = easyFocus();
  if (focusNow.ids.length) pool = pool.filter((item) => focusNow.set.has(item.route));
  for (const item of pool) {
    const extra = [];
    for (const [, value] of item.fields || []) {
      for (const v of Array.isArray(value) ? value : [value]) {
        const t = String(v || "").trim();
        if (t.length >= 2 && t.length <= 48 && !t.includes("  ")) extra.push(t);
      }
    }
    item.suggestions = [...new Set([...(item.suggestions || []), ...extra])].slice(0, 14);
  }

  // فهم القصد كنظام SAAD: «طلبات معلقة» نوع وحالة، وباقي الكلام بحث.
  const intent = parseKontrolIntent(stripFillerWords(rawQ) || rawQ);
  const intentQuery = intent.query || rawQ;
  let rankedAll = intent.query
    ? rankSearchItems(pool, intentQuery, Math.max(pool.length, 500))
    : pool.map((item) => ({ item, score: 0, reasons: [] }));
  if (intent.status) rankedAll = rankedAll.filter(({ item }) => matchesIntentStatus(item, intent.status));
  if (intent.type && searchState.filter === "all") {
    const typed = rankedAll.filter(({ item }) => item.type === intent.type);
    if (typed.length) rankedAll = typed;
  }
  const counts = { all: rankedAll.length, book: 0, author: 0, order: 0, suborder: 0, customer: 0, distribution: 0, section: 0, record: 0 };
  for (const { item } of rankedAll) {
    if (counts[item.type] !== undefined) counts[item.type] += 1;
  }
  syncKontrolSearchControlsUI(counts);

  let matches = searchState.filter === "all"
    ? [...rankedAll]
    : rankedAll.filter(({ item }) => item.type === searchState.filter);

  if (searchState.sort === "title") {
    matches.sort((a, b) => String(a.item.title).localeCompare(String(b.item.title), "ar"));
  } else if (searchState.sort === "title-desc") {
    matches.sort((a, b) => String(b.item.title).localeCompare(String(a.item.title), "ar"));
  }

  const visibleMatches = matches.slice(0, searchState.limit);
  if (countEl) {
    countEl.textContent = matches.length > visibleMatches.length
      ? `عرض ${visibleMatches.length} من ${matches.length} نتيجة`
      : `${matches.length} نتيجة`;
  }

  const hasMore = matches.length > visibleMatches.length;
  loadMoreWrap?.classList.toggle("hidden", !hasMore);
  if (hasMore && loadMoreBtn) {
    const rem = matches.length - visibleMatches.length;
    loadMoreBtn.innerHTML = `<span>عرض المزيد (${Math.min(KONTROL_SEARCH_STEP, rem)} من ${rem})</span>`;
  }

  const smartSuggestions = buildSmartSuggestions(pool, intentQuery, { limit: 10 });
  const isMod = searchState.filter !== "all" || searchState.sort !== "relevance";

  if (matches.length === 0 && (smartSuggestions.length === 0 || isMod)) {
    els.searchResults.innerHTML = `
      <div class="empty-state" style="padding:26px;">
        <i data-lucide="search-x"></i>
        <p>لا توجد نتائج مطابقة لـ «${escapeHtml(rawQ)}»${isMod ? " بالتصفية الحالية" : ""}</p>
        ${isMod ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-empty-kontrol-reset" style="margin-top:10px;"><i data-lucide="rotate-ccw"></i><span>عرض كل النتائج</span></button>` : ""}
      </div>`;
    els.searchResults.querySelector("#btn-empty-kontrol-reset")?.addEventListener("click", () => {
      resetKontrolSearchFilters();
      showToast("تمت إعادة ضبط فلاتر البحث.", "info", 2000);
    });
    bindHorizontalCapsuleDrag(els.searchResults);
    refreshIcons(els.searchResults);
    return;
  }

  const boldRest = (text) => {
    const t = String(text || "");
    const i = t.toLowerCase().indexOf(rawQ.toLowerCase());
    if (i < 0) return `<b>${escapeHtml(t)}</b>`;
    return `${escapeHtml(t.slice(0, i + rawQ.length))}<b>${escapeHtml(t.slice(i + rawQ.length))}</b>`;
  };
  const idxOf = (item) => visibleMatches.findIndex((m) => m.item === item);
  const highlightTitle = (text) => {
    const t = String(text || "");
    const terms = intentQuery.split(/\s+/).filter((w) => w.length >= 2);
    for (const term of terms) {
      const i = t.toLowerCase().indexOf(term.toLowerCase());
      if (i >= 0) return `${escapeHtml(t.slice(0, i))}<mark class="ks-highlight">${escapeHtml(t.slice(i, i + term.length))}</mark>${escapeHtml(t.slice(i + term.length))}`;
    }
    return escapeHtml(t);
  };
  const TYPE_PATH = { book: "المحتوى › الكتب", author: "المحتوى › المؤلفون", order: "المبيعات › الطلبات", suborder: "المبيعات › الاشتراكات", customer: "العملاء", distribution: "التوزيع › نقاط التوزيع", section: "الكنترول › الأقسام والإعدادات", record: "قاعدة بيانات الدار › سجلات" };
  const rowHtml = ({ item, reasons }) => `
    <div class="smart-item ss-focusable" data-sr-idx="${idxOf(item)}" role="button" tabindex="0">
      ${safeUrl(item.image) ? `<img class="smart-item-thumb" src="${escapeHtml(safeUrl(item.image))}" alt="" width="44" height="44" loading="lazy" decoding="async" />`
        : `<div class="smart-item-thumb"><i data-lucide="${escapeHtml(item.icon || "sparkles")}"></i></div>`}
      <div class="smart-item-info">
        <strong>${highlightTitle(item.title)}</strong>
        <small class="ks-result-path">${escapeHtml(TYPE_PATH[item.type] || "")} — ${escapeHtml(item.subtitle)}${reasons?.length ? ` • طابق: ${escapeHtml(reasons.join("، "))}` : ""}</small>
        ${item.copyValue ? `<button type="button" class="copy-chip" data-copy-value="${escapeHtml(item.copyValue)}" title="نسخ"><i data-lucide="copy"></i><span dir="ltr">${escapeHtml(item.copyValue)}</span></button>` : ""}
      </div>
      <i data-lucide="arrow-left" class="smart-item-chevron" aria-hidden="true"></i>
    </div>`;

  let bodyHtml = "";
  if (searchState.filter === "all" && searchState.sort === "relevance") {
    const authors = visibleMatches.filter(({ item }) => item.type === "author");
    const books = visibleMatches.filter(({ item }) => item.type === "book");
    const rest = visibleMatches.filter(({ item }) => item.type !== "author" && item.type !== "book");
    bodyHtml = `
      ${authors.length ? `<div class="ss-group-label">المؤلفون</div><div class="ss-authors">${authors.map(({ item }) => `
        <button type="button" class="ss-author-card ss-focusable" data-sr-idx="${idxOf(item)}">
          ${safeUrl(item.image) ? `<img src="${escapeHtml(safeUrl(item.image))}" alt="" width="64" height="64" loading="lazy" decoding="async" />` : `<span class="ss-author-fallback">${escapeHtml((item.title || "ص").charAt(0))}</span>`}
          <strong>${escapeHtml(item.title)}</strong>
          <small>مؤلف لدى الدار</small>
        </button>`).join("")}</div>` : ""}
      ${books.length ? `<div class="ss-group-label">الكتب</div><div class="ss-books">${books.map(({ item }) => `
        <button type="button" class="ss-book-card ss-focusable" data-sr-idx="${idxOf(item)}">
          ${safeUrl(item.image) ? `<img src="${escapeHtml(safeUrl(item.image))}" alt="" width="96" height="144" loading="lazy" decoding="async" />` : `<span class="ss-book-fallback">${escapeHtml((item.title || "ص").charAt(0))}</span>`}
          <strong>${escapeHtml(item.title)}</strong>
          <small>${escapeHtml(item.subtitle)}</small>
        </button>`).join("")}</div>` : ""}
      ${["order", "suborder", "customer", "distribution", "record", "section"].map((type) => {
        const rows = rest.filter(({ item }) => item.type === type);
        const label = { order: "طلبات المتجر", suborder: "الاشتراكات والباقات", customer: "العملاء", distribution: "نقاط التوزيع", section: "أقسام وإعدادات الكنترول", record: "سجلات الدار" }[type];
        return rows.length ? `<div class="ss-group-label">${label}</div><div class="ss-rows-list">${rows.map(rowHtml).join("")}</div>` : "";
      }).join("")}
    `;
  } else if (searchState.filter === "author") {
    bodyHtml = `<div class="ss-group-label">المؤلفون</div><div class="ss-authors ss-grid">${visibleMatches.map(({ item }) => `
      <button type="button" class="ss-author-card ss-focusable" data-sr-idx="${idxOf(item)}">
        ${safeUrl(item.image) ? `<img src="${escapeHtml(safeUrl(item.image))}" alt="" width="64" height="64" loading="lazy" decoding="async" />` : `<span class="ss-author-fallback">${escapeHtml((item.title || "ص").charAt(0))}</span>`}
        <strong>${escapeHtml(item.title)}</strong>
        <small>مؤلف لدى الدار</small>
      </button>`).join("")}</div>`;
  } else if (searchState.filter === "book") {
    bodyHtml = `<div class="ss-group-label">الكتب</div><div class="ss-books ss-grid">${visibleMatches.map(({ item }) => `
      <button type="button" class="ss-book-card ss-focusable" data-sr-idx="${idxOf(item)}">
        ${safeUrl(item.image) ? `<img src="${escapeHtml(safeUrl(item.image))}" alt="" width="96" height="144" loading="lazy" decoding="async" />` : `<span class="ss-book-fallback">${escapeHtml((item.title || "ص").charAt(0))}</span>`}
        <strong>${highlightTitle(item.title)}</strong>
        <small class="ks-result-path">${escapeHtml(TYPE_PATH[item.type] || "")} — ${escapeHtml(item.subtitle)}</small>
      </button>`).join("")}</div>`;
  } else {
    bodyHtml = `<div class="ss-rows-list">${visibleMatches.map(rowHtml).join("")}</div>`;
  }

  const intentLabels = { book: "الكتب", author: "المؤلفون", order: "الطلبات", suborder: "الاشتراكات", customer: "العملاء", distribution: "نقاط التوزيع", section: "الأقسام", record: "السجلات", pending: "بانتظار", active: "نشطة", today: "اليوم", expired: "منتهية" };
  els.searchResults.innerHTML = `
    ${intent.understood.length ? `<div class="ss-terms" aria-label="فهم القصد">${intent.understood.map((u) => `<span class="ss-term"><i data-lucide="sparkles"></i><span class="ss-term-text">${escapeHtml(intentLabels[u] || u)}</span></span>`).join("")}</div>` : ""}
    ${smartSuggestions.length ? `<div class="ss-terms" role="listbox" aria-label="اقتراحات البحث">${smartSuggestions.map((sg) => `
      <button type="button" class="ss-term ss-focusable" data-ss-term="${escapeHtml(sg.text)}">
        <i data-lucide="${sg.kind === "tag" ? "hash" : "search"}"></i>
        <span class="ss-term-text">${boldRest(sg.text)}</span>
        <span class="ss-term-kind">${sg.kind === "tag" ? "هاشتاق" : "اقتراح"}</span>
      </button>`).join("")}</div>` : ""}
    ${bodyHtml}
  `;
  bindHorizontalCapsuleDrag(els.searchResults);
  refreshIcons(els.searchResults);

  els.searchResults.querySelectorAll("[data-ss-term]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.getAttribute("data-ss-term") || "";
      els.searchInput.value = val;
      searchState.limit = KONTROL_SEARCH_STEP;
      saveKontrolRecentSearch(val);
      syncKontrolSearchUrl();
      renderSmartSearchResults();
      els.searchInput.focus();
    });
  });
  els.searchResults.querySelectorAll("[data-sr-idx]").forEach((row) => {
    const go = () => {
      const chosen = visibleMatches[Number(row.getAttribute("data-sr-idx"))]?.item;
      saveKontrolRecentSearch(rawQ);
      if (chosen) navigateTo(chosen.route, { focusId: chosen.id, ...(chosen.ctx || {}) });
    };
    row.addEventListener("click", go);
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
    });
  });
}

// ربط أحداث الواجهة
document.getElementById("btn-banner-home")?.addEventListener("click", () => navigateTo("home"));
window.addEventListener("kontrol-easy-change", () => {
  searchIndexLoaded = false;
  restoreMainDock();
});
["btn-kontrol-theme", "btn-kontrol-auth-theme"].forEach((id) => {
  document.getElementById(id)?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-sfq-theme") === "dark" ? "dark" : "light";
    applyKontrolTheme(current === "dark" ? "light" : "dark");
  });
});
syncThemeButton(document.documentElement.getAttribute("data-sfq-theme") === "dark" ? "dark" : "light");
document.getElementById("btn-open-search-overlay")?.addEventListener("click", openSearchPage);
document.getElementById("btn-back-from-search")?.addEventListener("click", closeSearchPage);
document.getElementById("btn-clear-global-search")?.addEventListener("click", () => {
  clearTimeout(searchDebounceTimer);
  els.searchInput.value = "";
  searchState.limit = KONTROL_SEARCH_STEP;
  syncKontrolSearchUrl();
  renderSmartSearchResults();
  els.searchInput.focus();
});
document.querySelectorAll("[data-search-filter]").forEach((btn) => btn.addEventListener("click", () => {
  searchState.filter = btn.getAttribute("data-search-filter") || "all";
  searchState.limit = KONTROL_SEARCH_STEP;
  syncKontrolSearchUrl();
  renderSmartSearchResults();
}));
const kontrolSortSheet = document.getElementById("kontrol-search-sort-sheet");
const kontrolSortBtn = document.getElementById("btn-kontrol-search-sort");
kontrolSortBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  const open = kontrolSortSheet?.classList.toggle("hidden") === false;
  kontrolSortBtn.setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (e) => {
  if (kontrolSortSheet && !kontrolSortSheet.classList.contains("hidden")
      && !kontrolSortSheet.contains(e.target) && e.target !== kontrolSortBtn) {
    kontrolSortSheet.classList.add("hidden");
    kontrolSortBtn?.setAttribute("aria-expanded", "false");
  }
});
document.querySelectorAll("[data-kontrol-search-sort]").forEach((opt) => opt.addEventListener("click", () => {
  searchState.sort = opt.getAttribute("data-kontrol-search-sort") || "relevance";
  searchState.limit = KONTROL_SEARCH_STEP;
  kontrolSortSheet?.classList.add("hidden");
  kontrolSortBtn?.setAttribute("aria-expanded", "false");
  syncKontrolSearchUrl();
  renderSmartSearchResults();
}));
document.getElementById("btn-kontrol-search-filters-toggle")?.addEventListener("click", (e) => {
  const open = els.searchPage?.classList.toggle("tools-open") === true;
  e.currentTarget.setAttribute("aria-expanded", String(open));
  e.currentTarget.setAttribute("aria-label", open ? "إخفاء الفلاتر" : "إظهار الفلاتر");
});

/* التعليمات خلف أيقونة تعريف: لا تظهر دائمًا، والضغط يفتح دليلًا يشرح كل ميزة
   ضمن صلاحية المستخدم، واسم الميزة قابل للنقر للذهاب إليها مباشرة — أمر أحمد 2026-12-22 */
const KONTROL_HELP_GUIDES = {
  home: "روح «نظرة عامة» وشوف مؤشرات اليوم وآخر العمليات، واضغط أي رقم يفتح لك مكانه.",
  books: "روح «الكتب» واضغط «إضافة كتاب» لرفع كتاب جديد بغلافه وسعره وملفه، أو اضغط أي كتاب لتعديله.",
  categories: "روح «الأقسام والفروع» وأنشئ قسمًا أو فرعًا ورتّب الكتب تحته.",
  authors: "روح «المؤلفون» واضغط «إضافة مؤلف» لعمل ملفه وصورته ونبذته، واربط كتبه به.",
  accessories: "روح «الإكسسوارات» وأضف فواصل ومنتجات أدبية بسعرها وصورتها.",
  contracts: "روح «التعاقدات» وأنشئ تعاقدًا مرتبطًا بكتابه وكاتبه.",
  orders: "روح «الطلبات» وافتح الطلب، غيّر حالته، وحمّل فاتورته PDF أو أرسلها للعميل.",
  subscriptions: "روح «الاشتراكات» وراجع طلبات الإيصالات واعتمدها، وعدّل الباقات والبنوك من هناك.",
  "customer-updates": "روح «تحديثات العملاء» وأرسل للعميل حالة طلبه وفاتورته بريدًا وواتساب معًا.",
  shipping: "روح «إعدادات الشحن» وفعّل المناطق وضع سعر كل منطقة أو امنعها.",
  coupons: "روح «العروض والكوبونات» وأنشئ كوبونًا تلقائيًا أو مخصصًا وباكجات روايات.",
  events: "روح «الفعاليات» وأضف معرضًا أو ندوة أو مسابقة بموعدها ومكانها.",
  distribution: "روح «نقاط التوزيع» وأضف مكتبة معتمدة بعنوانها على الخريطة.",
  settings: "روح «الإعدادات» لضبط الواتساب والأقسام والصفحات الرسمية.",
  "settings-center": "روح «الإعدادات والعبارات» لضبط المظهر والأمان والعبارات وبند خدمة توقيع الدار في الفاتورة.",
  team: "روح «الفريق والدعم» لمتابعة الموظفين وتذاكر الدعم والتقييمات.",
  internal: "روح «النظام الداخلي» للمخزون والمحاسبة والرواتب والحضور.",
  "app-notifications": "روح «إشعارات SAAD» واكتب الإشعار وأرفق صورته ورابطه ثم أرسله لمستخدمي التطبيق.",
  features: "روح «الميزات» وأخفِ أو أظهر أي ميزة كبيرة بضغطة زر.",
  access: "روح «الصلاحيات» وامنح موظفًا بالبريد صلاحية كل فعل، وأوقفه فورًا متى شئت، وثبّت له أدواته.",
  "dev-studio": "روح «استوديو المطور» لضبط الهوية والألوان والفهرسة وخزنة الملفات."
};
function renderKontrolHelp() {
  const sheet = document.getElementById("kontrol-help-sheet");
  if (!sheet) return;
  const sections = [];
  for (const group of DOCK_GROUPS) {
    const focus = easyFocus();
    const items = group.subtabs.filter((st) => { try { return st.allowed() && (!focus.ids.length || focus.set.has(st.id)); } catch (_) { return false; } });
    if (items.length) sections.push({ label: group.label, items });
  }
  sheet.innerHTML = `
    <div class="kontrol-help-head">
      <strong>كيف تشتغل في الكنترول؟</strong>
      <button type="button" class="search-icon-btn" id="btn-kontrol-help-close" aria-label="إغلاق الشرح"><i data-lucide="x"></i></button>
    </div>
    <section class="kontrol-help-group" aria-label="البحث">
      <h3>البحث العميق</h3>
      <ul class="kontrol-help-list">
        <li><button type="button" class="kontrol-help-link" data-help-action="paste">اللصق الذكي</button><span>انسخ رسالة العميل من واتساب والصقها في خانة البحث هنا مباشرة، أو الصق رقم فاتورة أو معرف كتاب أو رابطًا، وسيتعرف النظام عليها ويفتح بياناتها فورًا.</span></li>
        <li><button type="button" class="kontrol-help-link" data-help-action="search">البحث بالكلمات</button><span>اكتب حرفين فقط وستظهر اقتراحات من كل شيء ضمن صلاحيتك: كتب حتى داخل الوصف، مؤلفون، طلبات، عملاء، اشتراكات، نقاط توزيع، أقسام وإعدادات، حتى لو كتبت بالعامية أو نسيت الاسم الرسمي.</span></li>
        <li><button type="button" class="kontrol-help-link" data-help-action="filters">الفلاتر</button><span>اضغط «فلاتر» أعلى الصفحة واختر نوع المحتوى وترتيب النتائج.</span></li>
        <li><span class="kontrol-help-name">النسخ بضغطة</span><span>أي رقم فاتورة أو معرف تراه قابل للنسخ بضغطة على رقاقة النسخ بجانبه.</span></li>
        <li><span class="kontrol-help-name">تثبيت الأدوات</span><span>ثبّت أدواتك كثيرة الاستعمال بالدبوس في الرئيسية فتظهر لك أولًا دائمًا.</span></li>
      </ul>
    </section>
    ${sections.map((g) => `
    <section class="kontrol-help-group" aria-label="${escapeHtml(g.label)}">
      <h3>${escapeHtml(g.label)}</h3>
      <ul class="kontrol-help-list">
        ${g.items.map((st) => `<li><button type="button" class="kontrol-help-link" data-help-go="${escapeHtml(st.id)}">${escapeHtml(st.label)}</button><span>${escapeHtml(KONTROL_HELP_GUIDES[st.id] || st.subtitle || "")}</span></li>`).join("")}
      </ul>
    </section>`).join("")}`;
  refreshIcons(sheet);
  sheet.querySelector("#btn-kontrol-help-close")?.addEventListener("click", () => toggleKontrolHelp(false));
  sheet.querySelectorAll("[data-help-go]").forEach((b) => b.addEventListener("click", () => {
    toggleKontrolHelp(false);
    navigateTo(b.getAttribute("data-help-go"));
  }));
  sheet.querySelectorAll("[data-help-action]").forEach((b) => b.addEventListener("click", () => {
    const act = b.getAttribute("data-help-action");
    toggleKontrolHelp(false);
    if (act === "filters") document.getElementById("btn-kontrol-search-filters-toggle")?.click();
    else els.searchInput.focus();
  }));
}
function toggleKontrolHelp(force) {
  const sheet = document.getElementById("kontrol-help-sheet");
  const btn = document.getElementById("btn-kontrol-help");
  if (!sheet) return;
  const open = typeof force === "boolean" ? force : sheet.classList.contains("hidden");
  if (open) renderKontrolHelp();
  sheet.classList.toggle("hidden", !open);
  btn?.setAttribute("aria-expanded", String(open));
}
document.getElementById("btn-kontrol-help")?.addEventListener("click", (e) => { e.stopPropagation(); toggleKontrolHelp(); });
/* ميكروفون SAAD نفسه: دائرة بيضاء وميكروفون أحمر وذبذبات حية، يظهر فقط حيث يدعمه المتصفح */
(() => {
  const voiceBtn = document.getElementById("btn-kontrol-search-voice");
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!voiceBtn || !Recognition) return;
  voiceBtn.classList.remove("hidden");
  let recognition = null;
  voiceBtn.addEventListener("click", () => {
    if (recognition) { recognition.stop(); return; }
    recognition = new Recognition();
    recognition.lang = "ar-SA";
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const text = [...event.results].map((r) => r[0]?.transcript || "").join("").trim();
      if (!text) return;
      els.searchInput.value = text;
      searchState.limit = KONTROL_SEARCH_STEP;
      syncKontrolSearchUrl();
      renderSmartSearchResults();
    };
    const done = () => {
      recognition = null;
      voiceBtn.classList.remove("is-listening");
      voiceBtn.setAttribute("aria-pressed", "false");
    };
    recognition.onend = done;
    recognition.onerror = done;
    voiceBtn.classList.add("is-listening");
    voiceBtn.setAttribute("aria-pressed", "true");
    try { recognition.start(); } catch (_) { done(); }
  });
})();
document.getElementById("btn-kontrol-search-load-more")?.addEventListener("click", () => {
  searchState.limit += KONTROL_SEARCH_STEP;
  renderSmartSearchResults();
});
document.getElementById("btn-kontrol-search-reset")?.addEventListener("click", () => {
  resetKontrolSearchFilters();
  showToast("تمت إعادة ضبط فلاتر البحث.", "info");
});
document.getElementById("btn-refresh-search-index")?.addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  if (btn.disabled) return;
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>جارٍ التحديث...</span>`;
  try {
    await ensureSearchIndex({ force: true });
    showToast("تم تحديث فهرس البحث.", "success");
    if (activeSubtabId === "search") renderSmartSearchResults();
  } catch (_) {
    showToast("تعذر تحديث الفهرس.", "danger");
  } finally {
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
    btn.innerHTML = origHtml;
    refreshIcons(btn);
  }
});
document.getElementById("btn-kontrol-search-share")?.addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  if (btn.disabled) return;
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  const url = `${window.location.origin}${buildKontrolSearchUrl()}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast("نُسخ رابط البحث.", "success");
  } catch {
    showToast(url, "info");
  } finally {
    setTimeout(() => {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      btn.innerHTML = origHtml;
    }, 350);
  }
});

/* التعرف على الملصق: رسالة واتساب كاملة / رقم فاتورة / معرف / رابط.
 * ضمن صلاحية المستخدم فقط لأن الفهرس نفسه لا يُحمّل إلا المسموح. */
async function recognizePastedText(raw) {
  const sig = extractPasteSignals(raw);
  if (!sig.isLongPaste && !sig.codes.length && !sig.urlIds.length) return false;
  await ensureSearchIndex();
  const c = AppStore.cache;
  const norm = (v) => normalizeSearchText(toLatinDigits(String(v || ""))).replace(/\s/g, "");
  const codeSet = new Set(sig.codes.map(norm));
  const hits = [];
  const add = (score, route, id, label, ctx = {}) => hits.push({ score, route, id, label, ctx });
  for (const o of c.orders || []) {
    const inv = invoiceNumberOf(o, o.id);
    if (invoiceCodesOf(o, o.id).some((cd) => codeSet.has(norm(cd))) || sig.urlIds.some((u) => u.id === o.id)) add(100, "orders", o.id, `فاتورة ${inv}`);
    else if (sig.emails.includes(String(o.userEmail || o.customer?.email || "").toLowerCase())) add(60, "orders", o.id, `فاتورة ${inv}`);
    else if (sig.phones.some((p) => norm(o.customer?.phone).endsWith(norm(p).slice(-9)) && norm(p).length >= 9)) add(55, "orders", o.id, `فاتورة ${inv}`);
  }
  for (const so of c.subOrders || []) {
    const inv = invoiceNumberOf(so, so.id);
    if (invoiceCodesOf(so, so.id).some((cd) => codeSet.has(norm(cd)))) add(100, "subscriptions", so.id, `فاتورة اشتراك ${inv}`);
    else if (sig.emails.includes(String(so.targetEmail || "").toLowerCase())) add(60, "subscriptions", so.id, `فاتورة اشتراك ${inv}`);
  }
  for (const b of c.books || []) {
    if (sig.urlIds.some((u) => u.id === b.id) || codeSet.has(norm(b.id))) add(95, "books", b.id, `كتاب «${b.title}»`);
    else if (b.isbn && sig.isbns.includes(String(b.isbn).replace(/-/g, ""))) add(95, "books", b.id, `كتاب «${b.title}»`);
    else if (sig.itemTitles.some((t) => norm(t) === norm(b.title))) add(80, "books", b.id, `كتاب «${b.title}»`);
    else if (b.title && sig.text.includes(b.title) && sig.isWhatsAppMessage) add(70, "books", b.id, `كتاب «${b.title}»`);
  }
  for (const a of c.authors || []) {
    if (sig.urlIds.some((u) => u.id === a.id) || codeSet.has(norm(a.id))) add(90, "authors", a.id, `المؤلف ${a.name}`);
    else if (a.name && sig.text.trim() === a.name) add(85, "authors", a.id, `المؤلف ${a.name}`);
  }
  for (const u of c.customers || []) {
    if (sig.emails.includes(String(u.email || "").toLowerCase())) add(65, can("orders") ? "orders" : "subscriptions", u.id, `العميل ${u.displayName || u.name || u.email}`, { customerQuery: u.email || "" });
  }
  for (const pkg of c.packages || []) {
    if (sig.urlIds.some((u) => u.id === pkg.id)) add(90, "subscriptions", pkg.id, `باقة ${pkg.name}`, { initialTab: "packages" });
  }
  hits.sort((a, b) => b.score - a.score);
  const top = hits[0];
  // تختفي من الخانة دائمًا: إما تفتح السجل، أو تتحول لأقوى إشارة بحثًا
  els.searchInput.value = "";
  if (top && (hits.length === 1 || top.score >= 90 || top.score - (hits[1]?.score || 0) >= 20)) {
    showToast(`تعرّف النظام على الملصق: ${top.label}`, "success");
    navigateTo(top.route, { focusId: top.id, ...top.ctx });
    return true;
  }
  if (hits.length > 1) {
    // بطاقة حسم: احتمالات مرتبة يختار منها الموظف بضغطة — مواصفة Gemini
    const choices = hits.slice(0, 6);
    els.searchResults.innerHTML = `
      <section class="ks-paste-card" aria-label="احتمالات الملصق">
        <div class="ks-paste-head"><strong>تعرّف النظام على الملصق، أيّها تقصد؟</strong>
        <button type="button" class="search-icon-btn" id="btn-ks-paste-dismiss" aria-label="إغلاق"><i data-lucide="x"></i></button></div>
        ${choices.map((h, i) => `<button type="button" class="ks-paste-choice" data-ks-paste="${i}"><span>${escapeHtml(h.label)}</span><i data-lucide="arrow-left"></i></button>`).join("")}
      </section>`;
    refreshIcons(els.searchResults);
    els.searchResults.querySelectorAll("[data-ks-paste]").forEach((b) => b.addEventListener("click", () => {
      const h = choices[Number(b.getAttribute("data-ks-paste"))];
      if (h) navigateTo(h.route, { focusId: h.id, ...h.ctx });
    }));
    els.searchResults.querySelector("#btn-ks-paste-dismiss")?.addEventListener("click", () => renderSmartSearchResults());
    return true;
  }
  const fallback = sig.codes[0] || sig.emails[0] || sig.itemTitles[0] || sig.customerName || sig.phones[0] || "";
  els.searchInput.value = fallback;
  searchState.limit = KONTROL_SEARCH_STEP;
  syncKontrolSearchUrl();
  renderSmartSearchResults();
  if (fallback) showToast("لم يطابق الملصق سجلًا بعينه، فبحثت بأقوى ما فيه.", "info");
  return true;
}
els.searchInput?.addEventListener("paste", (e) => {
  const raw = e.clipboardData?.getData("text") || "";
  const sig = extractPasteSignals(raw);
  if (!sig.isLongPaste) return; // لصق قصير عادي يبقى بحثًا كما هو
  e.preventDefault();
  recognizePastedText(raw);
});

/* كل رقم/معرف قابل للنسخ بضغطة: أي عنصر data-copy-value في الكنترول كله */
document.addEventListener("click", async (e) => {
  const el = e.target.closest?.("[data-copy-value]");
  if (!el) return;
  e.preventDefault();
  e.stopPropagation();
  const value = el.getAttribute("data-copy-value") || "";
  try {
    await navigator.clipboard.writeText(value);
    showToast(`نُسخ: ${value}`, "success", 2000);
  } catch (_) {
    showToast(value, "info", 4000);
  }
}, true);

/* ارتفاع صفحة البحث = المنطقة المرئية فعلًا، والشريط في تدفق الصفحة
   أسفلها فيلتصق فوق لوحة المفاتيح دون حساب إزاحة مزدوج */
(() => {
  const vv = window.visualViewport;
  if (!vv) return;
  const sync = () => {
    document.documentElement.style.setProperty("--vvh", `${vv.height}px`);
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.body.classList.toggle("kb-open", kb > 80 && document.body.classList.contains("is-search-page"));
  };
  vv.addEventListener("resize", sync);
  vv.addEventListener("scroll", sync);
  window.addEventListener("orientationchange", () => setTimeout(sync, 120));
  sync();
})();

let searchDebounceTimer = null;
els.searchInput?.addEventListener("input", () => {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    searchState.limit = KONTROL_SEARCH_STEP;
    syncKontrolSearchUrl();
    renderSmartSearchResults();
  }, 90);
});
els.searchInput?.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (els.searchInput.value) {
      e.preventDefault();
      clearTimeout(searchDebounceTimer);
      els.searchInput.value = "";
      searchState.limit = KONTROL_SEARCH_STEP;
      syncKontrolSearchUrl();
      renderSmartSearchResults();
    }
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
    if (active) { e.preventDefault(); active.click(); return; }
    clearTimeout(searchDebounceTimer);
    saveKontrolRecentSearch(els.searchInput.value);
    searchState.limit = KONTROL_SEARCH_STEP;
    syncKontrolSearchUrl();
    renderSmartSearchResults();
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
  if (els.accountPopover && !els.accountPopover.classList.contains("hidden")) {
    els.accountPopover.classList.add("hidden");
    document.getElementById("btn-account-menu")?.setAttribute("aria-expanded", "false");
    document.getElementById("btn-account-menu")?.focus();
  }
});

window.addEventListener("kontrol-auth-redirect-error", (e) => {
  setAuthError(e.detail?.message || "تعذر إتمام تسجيل الدخول عبر Google.");
  if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
});
if (window.__kontrolRedirectError) setAuthError(window.__kontrolRedirectError);

els.btnGoogleLogin?.addEventListener("click", async () => {
  setAuthError("");
  const origHtml = els.btnGoogleLogin.innerHTML;
  els.btnGoogleLogin.disabled = true;
  els.btnGoogleLogin.setAttribute("aria-busy", "true");
  els.btnGoogleLogin.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>جارٍ تسجيل الدخول...</span>`;
  try {
    await loginWithGoogle();
  } catch (err) {
    setAuthError(err?.message || "تعذر إتمام تسجيل الدخول.");
    els.btnGoogleLogin.disabled = false;
    els.btnGoogleLogin.removeAttribute("aria-busy");
    els.btnGoogleLogin.innerHTML = origHtml;
    refreshIcons(els.btnGoogleLogin);
  }
});

document.getElementById("btn-logout")?.addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  els.accountPopover.classList.add("hidden");
  const ok = await confirmAction({
    title: "تسجيل الخروج",
    message: "هل أنت متأكد من تسجيل الخروج من صفقات كنترول؟",
    confirmText: "نعم، خروج",
    cancelText: "تراجع",
    danger: true
  });
  if (!ok) return;
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  try {
    await logoutUser();
    showToast("تم تسجيل الخروج.", "info");
  } catch (err) {
    showToast(err?.message || "تعذر تسجيل الخروج حالياً.", "danger");
  } finally {
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
  }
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
          const origAvatarHtml = els.btnChangeAvatar.innerHTML;
          els.btnChangeAvatar.disabled = true;
          els.btnChangeAvatar.setAttribute("aria-busy", "true");
          els.btnChangeAvatar.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>جارٍ رفع الصورة...</span>`;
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
            els.btnChangeAvatar.removeAttribute("aria-busy");
            els.btnChangeAvatar.innerHTML = origAvatarHtml;
            refreshIcons(els.btnChangeAvatar);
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
    // رابط عميق من بريد التنبيه الداخلي أو رابط بحث قابل للمشاركة
    const deep = new URLSearchParams(window.location.search);
    const deepView = deep.get("view");
    if (deepView === "search") {
      await navigateTo("search", {
        q: deep.get("q") || "",
        type: deep.get("type") || "all",
        sort: deep.get("sort") || "relevance"
      });
    } else if (["orders", "subscriptions", "customer-updates", "app-notifications", "shipping"].includes(deepView)) {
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
