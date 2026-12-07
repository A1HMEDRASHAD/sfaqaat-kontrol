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

const ROUTES = [
  {
    id: "home",
    section: "عام",
    title: "نظرة عامة",
    subtitle: "ملخص الأداء والعمليات المباشرة للمنصة",
    icon: "layout-dashboard",
    allowed: () => true,
    module: DashboardHome
  },
  {
    id: "books",
    section: "المحتوى والمتجر",
    title: "الكتب والإكسسوارات",
    subtitle: "إدارة الإصدارات الورقية والرقمية ورفع الملفات المحمية",
    icon: "book-open",
    allowed: () => can("books"),
    module: BooksManager
  },
  {
    id: "authors",
    section: "المحتوى والمتجر",
    title: "المؤلفون وربط الحسابات",
    subtitle: "إدارة صفحات المؤلفين وربط بريدهم لقراءة كتبهم مجاناً",
    icon: "feather",
    allowed: () => can("authors") || can("books"),
    module: AuthorsManager
  },
  {
    id: "orders",
    section: "المبيعات والاشتراكات",
    title: "الطلبات وفواتير واتساب",
    subtitle: "متابعة طلبات النسخ الورقية والمواقع الجغرافية وتصدير PDF",
    icon: "receipt",
    allowed: () => can("orders"),
    module: OrdersInvoices
  },
  {
    id: "subscriptions",
    section: "المبيعات والاشتراكات",
    title: "الاشتراكات والباقات",
    subtitle: "تفعيل اشتراكات التطبيق بالبريد وبناء باقات Google Play",
    icon: "crown",
    allowed: () => can("subscriptions"),
    module: SubscriptionsPackages
  },
  {
    id: "coupons",
    section: "المبيعات والاشتراكات",
    title: "العروض والباكجات والكوبونات",
    subtitle: "إدارة كوبونات الكتب المحددة والعامة وباكجات الروايات",
    icon: "ticket-percent",
    allowed: () => can("coupons"),
    module: CouponsBundles
  },
  {
    id: "events",
    section: "التواصل والإعدادات",
    title: "الفعاليات وإعدادات المنصة",
    subtitle: "المعارض، المسابقات، الشعار، الواتساب، وإظهار/إخفاء الأقسام",
    icon: "calendar-days",
    allowed: () => can("events") || isAdminOrDev(),
    module: EventsSocials
  },
  {
    id: "team",
    section: "الفريق والدعم",
    title: "الموظفون والدعم والرقابة",
    subtitle: "تخصيص صلاحيات الموظفين، الدعم الفني، التقييمات، وسجل النشاط",
    icon: "users",
    allowed: () => isAdminOrDev() || can("support") || can("reviews"),
    module: TeamSupport
  },
  {
    id: "dev-studio",
    section: "خاص بالمطور",
    title: "استوديو المطور",
    subtitle: "حسابات المطور والإدارة، محرر المسميات، التحديث الداخلي، وخزنة R2",
    icon: "cpu",
    specialClass: "dev-special",
    allowed: () => isDeveloper(),
    module: DevStudio
  }
];

let activeRouteId = "home";
let quickSearchBound = false;

const els = {
  bootLoader: document.getElementById("boot-loader"),
  authScreen: document.getElementById("auth-screen"),
  authErrorBox: document.getElementById("auth-error-box"),
  btnGoogleLogin: document.getElementById("btn-google-login"),
  dashboardShell: document.getElementById("dashboard-shell"),
  sidebar: document.getElementById("sidebar"),
  sidebarOverlay: document.getElementById("sidebar-overlay"),
  sidebarNav: document.getElementById("sidebar-nav"),
  sidebarRoleBadge: document.getElementById("sidebar-role-badge"),
  userAvatarImg: document.getElementById("user-avatar-img"),
  userAvatarFallback: document.getElementById("user-avatar-fallback"),
  userDisplayName: document.getElementById("user-display-name"),
  userEmailText: document.getElementById("user-email-text"),
  pageTitle: document.getElementById("page-title"),
  pageSubtitle: document.getElementById("page-subtitle"),
  viewContainer: document.getElementById("view-container")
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

function renderSidebarNav() {
  const allowedRoutes = ROUTES.filter((r) => r.allowed());
  const grouped = new Map();

  allowedRoutes.forEach((r) => {
    if (!grouped.has(r.section)) grouped.set(r.section, []);
    grouped.get(r.section).push(r);
  });

  let html = "";
  for (const [secName, items] of grouped.entries()) {
    html += `<div class="nav-section-label">${secName}</div>`;
    items.forEach((r) => {
      html += `
        <button
          type="button"
          class="nav-item ${r.id === activeRouteId ? "active" : ""} ${r.specialClass || ""}"
          data-route-id="${r.id}"
        >
          <span class="nav-item-main">
            <i data-lucide="${r.icon}"></i>
            <span>${r.title}</span>
          </span>
        </button>
      `;
    });
  }

  els.sidebarNav.innerHTML = html;
  els.sidebarNav.querySelectorAll("[data-route-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeMobileSidebar();
      navigateTo(btn.getAttribute("data-route-id"));
    });
  });

  refreshIcons(els.sidebarNav);
}

export async function navigateTo(routeId, ctx = {}) {
  const route = ROUTES.find((r) => r.id === routeId && r.allowed()) || ROUTES[0];
  activeRouteId = route.id;

  els.pageTitle.textContent = route.title;
  els.pageSubtitle.textContent = route.subtitle;

  els.sidebarNav.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-route-id") === activeRouteId);
  });

  try {
    await route.module.render(els.viewContainer, { navigateTo, ...ctx });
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
      navigateTo(chosen.type, { focusId: chosen.id });
    },
    emptyText: "لا توجد كتب أو مؤلفون أو فواتير مطابقة"
  });
}

function openMobileSidebar() {
  els.sidebar.classList.add("open");
  els.sidebarOverlay.classList.remove("hidden");
}

function closeMobileSidebar() {
  els.sidebar.classList.remove("open");
  els.sidebarOverlay.classList.add("hidden");
}

// ربط أحداث الواجهة
document.getElementById("btn-open-sidebar")?.addEventListener("click", openMobileSidebar);
document.getElementById("btn-close-sidebar")?.addEventListener("click", closeMobileSidebar);
els.sidebarOverlay?.addEventListener("click", closeMobileSidebar);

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
      setAuthError(`الحساب (${user.email}) غير مصرح له بدخول لوحة الإدارة. يرجى التواصل مع الإدارة.`);
      if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
      showScreen("auth");
      refreshIcons(els.authScreen);
      return;
    }

    // تحديث بيانات المستخدم في الشريط الجانبي
    els.sidebarRoleBadge.textContent = access.roleLabel;
    els.userDisplayName.textContent = access.displayName;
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

    renderSidebarNav();
    bindGlobalQuickSearch();
    showScreen("dashboard");
    refreshIcons(els.dashboardShell);

    // تحميل فهرس البحث السريع بالخلفية وفتح الشاشة الرئيسية
    refreshQuickSearchIndex().catch(() => {});
    await navigateTo("home");
  } catch (err) {
    console.error("Boot error:", err);
    setAuthError("حدث خطأ أثناء التحقق من الصلاحيات. تأكد من تفعيل قواعد Firestore.");
    if (els.btnGoogleLogin) els.btnGoogleLogin.disabled = false;
    showScreen("auth");
  }
});
