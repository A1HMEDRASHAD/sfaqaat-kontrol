import {
  auth,
  loginWithGoogle,
  logoutUser,
  onAuthStateChanged
} from "./core/firebase-client.js";
import {
  resolveAccessForUser,
  can,
  isDeveloper,
  isAdminOrDev
} from "./core/permissions.js";
import {
  AppStore,
  loadGlobalSettings,
  refreshQuickSearchIndex
} from "./core/store.js";
import {
  refreshIcons,
  showToast,
  confirmAction,
  attachSmartSearch
} from "./core/ui.js";

import * as DashboardHome from "./modules/dashboard-home.js";
import * as BooksManager from "./modules/books-manager.js";
import * as AuthorsManager from "./modules/authors-manager.js";
import * as OrdersInvoices from "./modules/orders-invoices.js";
import * as SubscriptionsPackages from "./modules/subscriptions-packages.js";
import * as CouponsBundles from "./modules/coupons-bundles.js";
import * as EventsSocials from "./modules/events-socials.js";
import * as TeamSupport from "./modules/team-support.js";
import * as DevStudio from "./modules/dev-studio.js";

/**
 * هيكل التنقل الهرمي (4 تبويبات سفلية رئيسية -> تبويبات فرعية متداخلة)
 */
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
        label: "الكتب والإصدارات",
        subtitle: "إدارة الكتب الورقية والإلكترونية والملفات المحمية",
        icon: "book-open",
        allowed: () => can("books"),
        module: BooksManager,
        defaultCtx: { initialTab: "books" },
        fabFallback: { label: "كتاب جديد", icon: "book-plus", triggerSelector: "#btn-add-book" }
      },
      {
        id: "authors",
        label: "المؤلفون",
        subtitle: "إدارة ملفات المؤلفين وربط حساباتهم",
        icon: "feather",
        allowed: () => can("authors") || can("books"),
        module: AuthorsManager,
        fabFallback: { label: "مؤلف جديد", icon: "user-plus", triggerSelector: "#btn-new-author" }
      },
      {
        id: "accessories",
        label: "الإكسسوارات",
        subtitle: "فواصل الكتب والمنتجات الأدبية المرافقة",
        icon: "sparkles",
        allowed: () => can("books"),
        module: BooksManager,
        defaultCtx: { initialTab: "accessories" },
        fabFallback: { label: "إكسسوار جديد", icon: "plus-circle", triggerSelector: "#btn-add-accessory" }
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
        label: "الطلبات والفواتير",
        subtitle: "فواتير الواتساب، تحديد المواقع GPS، وتصدير PDF",
        icon: "receipt",
        allowed: () => can("orders"),
        module: OrdersInvoices
      },
      {
        id: "subscriptions",
        label: "الاشتراكات",
        subtitle: "تفعيل اشتراكات البريد وإدارة الباقات",
        icon: "crown",
        allowed: () => can("subscriptions"),
        module: SubscriptionsPackages,
        fabFallback: { label: "تفعيل اشتراك", icon: "user-check", triggerSelector: "#btn-grant-sub" }
      },
      {
        id: "coupons",
        label: "العروض والكوبونات",
        subtitle: "كوبونات الكتب المحددة والعامة وباكجات الروايات",
        icon: "ticket-percent",
        allowed: () => can("coupons"),
        module: CouponsBundles,
        fabFallback: { label: "كوبون جديد", icon: "plus-circle", triggerSelector: "#btn-add-coupon" }
      },
      {
        id: "events",
        label: "الفعاليات والمعارض",
        subtitle: "معارض الكتاب والندوات والمسابقات الأدبية",
        icon: "calendar-days",
        allowed: () => can("events"),
        module: EventsSocials,
        defaultCtx: { initialTab: "events" },
        fabFallback: { label: "فعالية جديدة", icon: "calendar-plus", triggerSelector: "#btn-add-event" }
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
        label: "إعدادات المنصة",
        subtitle: "الشعار، أرقام الواتساب، الأقسام، والصفحات الرسمية",
        icon: "settings-2",
        allowed: () => isAdminOrDev(),
        module: EventsSocials,
        defaultCtx: { initialTab: "settings" }
      },
      {
        id: "team",
        label: "الفريق والدعم",
        subtitle: "الموظفون، تذاكر الدعم، التقييمات، وسجل الرقابة",
        icon: "users",
        allowed: () => isAdminOrDev() || can("support") || can("reviews"),
        module: TeamSupport,
        fabFallback: { label: "موظف جديد", icon: "user-plus", triggerSelector: "#btn-add-staff" }
      },
      {
        id: "dev-studio",
        label: "استوديو المطور",
        subtitle: "الحسابات السرية، محرر المسميات، التحديث الداخلي، وخزنة R2",
        icon: "cpu",
        allowed: () => isDeveloper(),
        module: DevStudio
      }
    ]
  }
];

let activeGroupId = "home";
let activeSubtabId = "home";
let quickSearchBound = false;
let currentFabHandler = null;

const els = {
  bootLoader: document.getElementById("boot-loader"),
  authScreen: document.getElementById("auth-screen"),
  authErrorBox: document.getElementById("auth-error-box"),
  btnGoogleLogin: document.getElementById("btn-google-login"),
  dashboardShell: document.getElementById("dashboard-shell"),
  bottomDock: document.getElementById("bottom-dock"),
  subtabsBarWrap: document.getElementById("subtabs-bar-wrap"),
  subtabsStrip: document.getElementById("subtabs-strip"),
  sidebarRoleBadge: document.getElementById("sidebar-role-badge"),
  userAvatarImg: document.getElementById("user-avatar-img"),
  userAvatarFallback: document.getElementById("user-avatar-fallback"),
  userDisplayName: document.getElementById("user-display-name"),
  popoverUserName: document.getElementById("popover-user-name"),
  userEmailText: document.getElementById("user-email-text"),
  accountPopover: document.getElementById("account-popover"),
  searchDrawer: document.getElementById("search-drawer"),
  pageTitle: document.getElementById("page-title"),
  pageSubtitle: document.getElementById("page-subtitle"),
  viewContainer: document.getElementById("view-container"),
  smartFab: document.getElementById("smart-fab"),
  smartFabIcon: document.getElementById("smart-fab-icon"),
  smartFabLabel: document.getElementById("smart-fab-label")
};

function showScreen(mode) {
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
    .map((g) => ({
      ...g,
      subtabs: g.subtabs.filter((st) => st.allowed())
    }))
    .filter((g) => g.subtabs.length > 0);
}

/**
 * التحكم بالزر السفلي العائم الذكي (Samsung One UI FAB)
 */
export function setFabAction({ label, icon = "plus", onClick }) {
  if (!els.smartFab || !onClick) {
    clearFabAction();
    return;
  }
  currentFabHandler = onClick;
  els.smartFabLabel.textContent = label;
  els.smartFabIcon.setAttribute("data-lucide", icon);
  els.smartFab.classList.remove("hidden");
  refreshIcons(els.smartFab);
}

export function clearFabAction() {
  currentFabHandler = null;
  if (els.smartFab) els.smartFab.classList.add("hidden");
}

els.smartFab?.addEventListener("click", () => {
  if (typeof currentFabHandler === "function") {
    currentFabHandler();
  }
});

function renderBottomDock() {
  const groups = getAllowedGroups();
  els.bottomDock.innerHTML = groups.map((g) => `
    <button
      type="button"
      class="dock-item ${g.id === activeGroupId ? "active" : ""}"
      data-dock-group="${g.id}"
    >
      <i data-lucide="${g.icon}"></i>
      <span>${g.label}</span>
    </button>
  `).join("");

  els.bottomDock.querySelectorAll("[data-dock-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gId = btn.getAttribute("data-dock-group");
      const group = groups.find((x) => x.id === gId);
      if (group && group.subtabs[0]) {
        navigateTo(group.subtabs[0].id);
      }
    });
  });

  refreshIcons(els.bottomDock);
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
      data-subtab-id="${st.id}"
    >
      <i data-lucide="${st.icon}"></i>
      <span>${st.label}</span>
    </button>
  `).join("");

  els.subtabsStrip.querySelectorAll("[data-subtab-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      navigateTo(btn.getAttribute("data-subtab-id"));
    });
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

  renderBottomDock();
  renderSubtabsStrip(targetGroup);
  clearFabAction();

  window.scrollTo({ top: 0, behavior: "smooth" });

  try {
    const mergedCtx = {
      ...(targetSubtab.defaultCtx || {}),
      ...ctx,
      navigateTo,
      setFabAction,
      clearFabAction
    };

    await targetSubtab.module.render(els.viewContainer, mergedCtx);

    // تفعيل التبويب الفرعي المبدئي تلقائياً للوحدات التي تحتوي على عدة تبويبات داخلية
    if (mergedCtx.initialTab) {
      const internalBtn = els.viewContainer.querySelector(
        `[data-tab="${mergedCtx.initialTab}"], [data-es-tab="${mergedCtx.initialTab}"]`
      );
      if (internalBtn && !internalBtn.classList.contains("active")) {
        internalBtn.click();
      }
    }

    // ربط تلقائي للزر السفلي العائم إن لم تتحكم به الوحدة مباشرة
    if (!currentFabHandler && targetSubtab.fabFallback) {
      const { label, icon, triggerSelector } = targetSubtab.fabFallback;
      const targetBtn = els.viewContainer.querySelector(triggerSelector);
      if (targetBtn) {
        setFabAction({
          label,
          icon,
          onClick: () => {
            const liveBtn = els.viewContainer.querySelector(triggerSelector);
            if (liveBtn) liveBtn.click();
          }
        });
      }
    }
  } catch (err) {
    console.error("Module render error:", err);
    els.viewContainer.innerHTML = `
      <div class="glass-card section-card">
        <div class="alert-box alert-danger">
          تعذر تحميل هذا القسم: ${err?.message || "خطأ غير متوقع"}
        </div>
      </div>
    `;
  }
}

function bindGlobalQuickSearch() {
  if (quickSearchBound) return;
  quickSearchBound = true;

  const inputEl = document.getElementById("global-quick-search");
  const dropdownEl = document.getElementById("global-search-results");

  attachSmartSearch({
    inputEl,
    dropdownEl,
    getItems: () => {
      const items = [];
      if (can("books")) {
        AppStore.cache.books.forEach((b) => {
          items.push({
            type: "books",
            id: b.id,
            title: b.title || "كتاب",
            subtitle: `كتاب — ${b.authorName || ""}`,
            image: b.coverUrl || "",
            keywords: `${b.category || ""} ${b.isbn || ""}`
          });
        });
      }
      if (can("authors") || can("books")) {
        AppStore.cache.authors.forEach((a) => {
          items.push({
            type: "authors",
            id: a.id,
            title: a.name || "مؤلف",
            subtitle: `مؤلف — ${a.linkedEmail || "بدون بريد مرتبط"}`,
            image: a.avatarUrl || ""
          });
        });
      }
      if (can("orders")) {
        AppStore.cache.orders.forEach((o) => {
          items.push({
            type: "orders",
            id: o.id,
            title: `فاتورة #${o.orderNumber || o.id.slice(0, 8)}`,
            subtitle: `طلب — ${o.customer?.name || o.userEmail || ""}`,
            keywords: o.customer?.phone || ""
          });
        });
      }
      return items;
    },
    onSelect: (chosen) => {
      inputEl.value = "";
      els.searchDrawer.classList.add("hidden");
      navigateTo(chosen.type, { focusId: chosen.id });
    },
    emptyText: "لا توجد نتائج مطابقة في الكتب أو المؤلفين أو الفواتير"
  });
}

// أحداث الشريط العلوي (البحث المنسدل وقائمة الحساب)
document.getElementById("btn-toggle-search")?.addEventListener("click", () => {
  const isHidden = els.searchDrawer.classList.toggle("hidden");
  if (!isHidden) {
    document.getElementById("global-quick-search")?.focus();
  }
});

document.getElementById("btn-close-search")?.addEventListener("click", () => {
  els.searchDrawer.classList.add("hidden");
});

document.getElementById("btn-account-menu")?.addEventListener("click", (e) => {
  e.stopPropagation();
  els.accountPopover.classList.toggle("hidden");
});

document.addEventListener("click", (e) => {
  if (els.accountPopover && !els.accountPopover.contains(e.target)) {
    els.accountPopover.classList.add("hidden");
  }
});

els.btnGoogleLogin?.addEventListener("click", async () => {
  setAuthError("");
  els.btnGoogleLogin.disabled = true;
  try {
    await loginWithGoogle();
  } catch (err) {
    setAuthError(err?.message || "تعذر إتمام تسجيل الدخول عبر Google.");
    els.btnGoogleLogin.disabled = false;
  }
});

document.getElementById("btn-logout")?.addEventListener("click", async () => {
  els.accountPopover.classList.add("hidden");
  const ok = await confirmAction({
    title: "تسجيل الخروج",
    message: "هل تريد تسجيل الخروج من لوحة التحكم «صفقات كنترول»؟"
  });
  if (!ok) return;
  await logoutUser();
  showToast("تم تسجيل الخروج بنجاح.", "info");
});

// مراقب حالة الدخول وتشغيل المنظومة
onAuthStateChanged(auth, async (user) => {
  showScreen("boot");
  await loadGlobalSettings().catch(() => {});

  if (!user) {
    if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
    showScreen("auth");
    refreshIcons(els.authScreen);
    return;
  }

  try {
    const access = await resolveAccessForUser(user);
    if (access.role === "denied" || access.role === "guest") {
      await logoutUser();
      setAuthError(`الحساب (${user.email}) غير مصرح له بدخول لوحة الإدارة.`);
      if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
      showScreen("auth");
      refreshIcons(els.authScreen);
      return;
    }

    els.sidebarRoleBadge.textContent = access.roleLabel;
    els.userDisplayName.textContent = access.displayName;
    if (els.popoverUserName) els.popoverUserName.textContent = access.displayName;
    els.userEmailText.textContent = access.email;

    if (access.photoURL) {
      els.userAvatarImg.src = access.photoURL;
      els.userAvatarImg.classList.remove("hidden");
      els.userAvatarFallback.classList.add("hidden");
    } else {
      els.userAvatarImg.classList.add("hidden");
      els.userAvatarFallback.textContent = (access.displayName || "م").charAt(0);
      els.userAvatarFallback.classList.remove("hidden");
    }

    bindGlobalQuickSearch();
    showScreen("dashboard");
    refreshIcons(els.dashboardShell);

    refreshQuickSearchIndex().catch(() => {});
    await navigateTo("home");
  } catch (err) {
    console.error("Boot error:", err);
    setAuthError("حدث خطأ أثناء التحقق من الصلاحيات. تأكد من تفعيل قواعد Firestore.");
    if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
    showScreen("auth");
  }
});
