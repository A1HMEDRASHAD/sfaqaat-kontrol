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
  can,
  isDeveloper,
  isAdminOrDev
} from "./core/permissions.js";
import {
  AppStore,
  hydrateFromLocalCache,
  loadGlobalSettings,
  loadCategoriesAndTags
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
import { uploadToBridge } from "./core/bridge-client.js";

// إقلاع فوري للهوية والألوان والشعار من التخزين المحلي قبل اتصال الشبكة
hydrateFromLocalCache();

// تسجيل Service Worker لتمكين تثبيت لوحة التحكم كتطبيق ويب PWA
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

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
        allowed: () => isDeveloper() || (kontrolFeatureVisible("kontrol.shipping") && can("shipping.view")),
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
        allowed: () => isAdminOrDev() || can("support") || can("reviews"),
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
        label: "إشعارات صاد",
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
  ensureSearchIndex();
}

function closeSearchOverlay() {
  els.searchOverlay.classList.add("hidden");
}

function renderSmartSearchResults() {
  const q = els.searchInput.value.trim().toLowerCase();
  if (q.length < 2) {
    els.searchResults.innerHTML = `
      <div class="empty-state" style="padding:24px 12px;">
        <i data-lucide="sparkles"></i>
        <p>اكتب حرفين على الأقل للبحث الفوري في الكتب، المؤلفين، الفواتير، وطلبات الاشتراك</p>
      </div>
    `;
    refreshIcons(els.searchResults);
    return;
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const pool = [];

  AppStore.cache.books.forEach((b) => {
    pool.push({
      route: "books",
      id: b.id,
      title: b.title || "كتاب",
      subtitle: `كتاب • ${b.authorName || ""} • ${b.category || ""}`,
      image: b.coverUrl || "",
      hay: `${b.title || ""} ${b.authorName || ""} ${b.category || ""} ${(b.tags || []).join(" ")} ${b.isbn || ""}`.toLowerCase()
    });
  });

  AppStore.cache.authors.forEach((a) => {
    pool.push({
      route: "authors",
      id: a.id,
      title: a.name || "مؤلف",
      subtitle: `مؤلف • ${a.linkedEmail || "بدون بريد"}`,
      image: authorAvatarSrc(a),
      hay: `${a.name || ""} ${a.linkedEmail || ""}`.toLowerCase()
    });
  });

  AppStore.cache.orders.forEach((o) => {
    const code = String(o.orderNumber || o.id.slice(0, 10)).replace(/^#/, "");
    pool.push({
      route: "orders",
      id: o.id,
      title: code,
      subtitle: `طلب متجر • ${o.customer?.name || o.userEmail || ""}`,
      hay: `${code} ${o.customer?.name || ""} ${o.customer?.phone || ""} ${o.userEmail || ""}`.toLowerCase()
    });
  });

  AppStore.cache.subOrders.forEach((so) => {
    const code = String(so.ticketCode || so.id.slice(0, 10)).replace(/^#/, "");
    pool.push({
      route: "subscriptions",
      id: so.id,
      title: code,
      subtitle: `طلب اشتراك • ${so.targetEmail || ""}`,
      hay: `${code} ${so.targetEmail || ""} ${so.customerName || ""}`.toLowerCase()
    });
  });

  const scored = pool
    .map((item) => {
      let score = 0;
      for (const tok of tokens) {
        if (!item.hay.includes(tok)) return null;
        score += item.title.toLowerCase().startsWith(tok) ? 10 : 4;
      }
      return { item, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  if (scored.length === 0) {
    els.searchResults.innerHTML = `<div class="empty-state" style="padding:24px;"><p>لا توجد نتائج مطابقة لـ «${escapeHtml(q)}»</p></div>`;
    return;
  }

  els.searchResults.innerHTML = scored.map(({ item }, idx) => `
    <div class="smart-item" data-sr-idx="${idx}">
      ${safeUrl(item.image) ? `<img class="smart-item-thumb" src="${escapeHtml(safeUrl(item.image))}" alt="" />`
        : `<div class="smart-item-thumb">${escapeHtml((item.title || "ص").charAt(0))}</div>`
      }
      <div class="smart-item-info">
        <strong>${escapeHtml(item.title)}</strong>
        <small>${escapeHtml(item.subtitle)}</small>
      </div>
    </div>
  `).join("");

  els.searchResults.querySelectorAll("[data-sr-idx]").forEach((row) => {
    row.addEventListener("click", () => {
      const chosen = scored[Number(row.getAttribute("data-sr-idx"))]?.item;
      closeSearchOverlay();
      if (chosen) navigateTo(chosen.route, { focusId: chosen.id });
    });
  });
}

// ربط أحداث الواجهة
document.getElementById("btn-banner-home")?.addEventListener("click", () => navigateTo("home"));
document.getElementById("btn-open-search-overlay")?.addEventListener("click", openSearchOverlay);
document.getElementById("btn-close-search-overlay")?.addEventListener("click", closeSearchOverlay);
els.searchOverlay?.addEventListener("click", (e) => { if (e.target === els.searchOverlay) closeSearchOverlay(); });
els.searchInput?.addEventListener("input", renderSmartSearchResults);

document.getElementById("btn-pwa-install-now")?.addEventListener("click", triggerPwaInstall);
document.getElementById("btn-install-pwa-menu")?.addEventListener("click", triggerPwaInstall);
document.getElementById("btn-pwa-dismiss")?.addEventListener("click", () => {
  sessionStorage.setItem("safaqat_ctrl_pwa_dismissed", "1");
  document.getElementById("pwa-install-banner")?.classList.add("hidden");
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

    if (safeUrl(access.photoURL)) {
      els.userAvatarImg.src = safeUrl(access.photoURL);
      els.userAvatarImg.classList.remove("hidden");
      els.userAvatarIcon.classList.add("hidden");
    } else {
      els.userAvatarImg.classList.add("hidden");
      els.userAvatarIcon.classList.remove("hidden");
    }

    /* صورة موحدة: استماع لحظي + نقر الصورة يغيّرها في كل المنصة */
    window.__kontrolPhotoUnsub?.();
    const paintPhoto=(url)=>{ if(safeUrl(url)){els.userAvatarImg.src=safeUrl(url);els.userAvatarImg.classList.remove("hidden");els.userAvatarIcon.classList.add("hidden");} };
    window.__kontrolPhotoUnsub=onSnapshot(doc(db,"users",user.uid),(s)=>paintPhoto(s.data()?.avatarUrl||s.data()?.photoURL),()=>{});
    const avatarWrap=els.userAvatarImg?.parentElement;
    if(avatarWrap&&!avatarWrap.dataset.photoBound){ avatarWrap.dataset.photoBound="1"; avatarWrap.title="تغيير صورة حسابي"; avatarWrap.style.cursor="pointer";
      avatarWrap.addEventListener("click",()=>{ const inp=document.createElement("input"); inp.type="file"; inp.accept="image/*";
        inp.onchange=async()=>{ const file=inp.files?.[0]; if(!file)return; try{ const res=await uploadToBridge(file,"public/avatars");
          await setDoc(doc(db,"users",user.uid),{avatarUrl:res.url,photoURL:res.url,avatarKey:res.key||"",updatedAt:serverTimestamp()},{merge:true});
          paintPhoto(res.url); showToast("تم تحديث صورتك في كل المنصة.","success"); }catch(e){ showToast(e.message||"تعذر رفع الصورة.","error"); } };
        inp.click(); }); }
    showScreen("dashboard");
    refreshIcons(els.dashboardShell);
    window.dispatchEvent(new CustomEvent("kontrol-access-ready"));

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
