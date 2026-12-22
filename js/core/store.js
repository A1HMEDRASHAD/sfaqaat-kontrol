import { safeUrl, safeNumber, safeColor,
  warnLoadFailure,
  showToast
} from "./ui.js";
import { fetchFeaturesViaBridge, fetchPublicCurrency } from "./bridge-client.js";
import { defaultFeatureFlags, normalizeFeatureFlags, DEFAULT_PAYMENT_SETTINGS, sanitizePaymentSettings } from "./catalog.js";
import {
  db,
  doc,
  getDoc,
  getDocs,
  setDoc,
  collection,
  query,
  limit,
  serverTimestamp
} from "./firebase-client.js";

const BOOT_CACHE_KEY = "safaqat_control_boot_cache_v2";

export const DEFAULT_LABELS = {
  appName: "SAAD",
  siteName: "دار صفقات كتابية للنشر والتوزيع",
  controlTitle: "صفقات كنترول",
  booksSection: "المكتبة والإصدارات",
  ebooksSection: "الكتب الإلكترونية",
  accessoriesSection: "الإكسسوارات الأدبية",
  authorsSection: "المؤلفون والكتّاب",
  offersSection: "العروض والباكجات",
  eventsSection: "المعارض والفعاليات",
  distributionSection: "نقاط التوزيع والمكتبات",
  readInAppBtn: "اقرأها رقمياً في تطبيق SAAD",
  buyPaperBtn: "أضف النسخة الورقية للسلة",
  confirmWhatsappBtn: "أكّد طلبك على واتساب عشان نجهزه أسرع",
  similarBooksTitle: "أعمال ممكن تعجبك",
  appPromoTitle: "ليه لازم تثبّت تطبيق SAAD؟",
  appPromoSubtitle: "مكتبتك الكاملة في جيبك — اقرأ كتبك المفضلة والملفات المحلية واستمع لأي بودكاست في العالم بسهولة ومن غير تعقيد."
};

export const DEFAULT_BRANDING = {
  // الهوية والألوان والزجاجية — خاصة باستوديو المطور فقط (Garnet)
  primaryColor: "#C4324B",
  primaryDark: "#A3243A",
  glassBlurPx: 16,
  glassOpacity: 0.84,
  motifOpacity: 0.03,
  logoUrl: "",
  logoKey: "",
  ogImageUrl: "",
  ogImageKey: "",
  faviconUrl: "",
  faviconKey: "",
  appIconUrl: "",
  appIconKey: "",
  hero: {
    showText: true,
    badge: "دار صفقات كتابية للنشر والتوزيع",
    title: "كتابك الورقي لحد باب بيتك، والرقمي في تطبيق SAAD",
    subtitle: "تصفّح أحدث الروايات والإصدارات واطلبها بكل سهولة، أو اقرأها رقمياً في أي وقت ومن أي مكان."
  },
  appPromo: {
    enabled: true,
    title: "ليه لازم تثبّت تطبيق SAAD؟",
    subtitle: "تجربة قراءة عربية محترفة، بودكاست عالمي بلا تقطيع، ودفتر ملاحظاتك السحابي في مكان واحد.",
    features: [
      "قارئ محترف لملفات PDF والكتب المحمية بدون تقطيع حروف",
      "استمع لأي بودكاست عالمي مع تحميل استباقي للإنترنت الضعيف",
      "ملفات شخصية عائلية وملف آمن للأطفال مع مزامنة سحابية"
    ]
  },
  developerCredit: {
    enabled: false,
    prefix: "تطوير وبرمجة",
    name: "راوي الشمال",
    url: ""
  },
  externalSubCenter: {
    enabled: false,
    name: "",
    url: "",
    iconUrl: "",
    iconKey: ""
  }
};

export const DEFAULT_PUBLIC_SETTINGS = {
  // رمز عرض فقط؛ مصدر الحقيقة إعداد عملة الجسر ويُفرض فوقه عند التحميل
  currency: "ج.م",
  currencyCode: "EGP",
  salesWhatsapp: "",
  supportWhatsapp: "",
  siteSubscriptionSalesEnabled: true,
  // بند «خدمة توقيع الدار» في فواتير الطلبات الورقية: مطفأ افتراضياً،
  // يُفعَّل ويُسمّى ويُسعَّر من الإعدادات والعبارات، ويُحفظ لقطةً في الطلب.
  invoiceSignatureService: { enabled: false, name: "خدمة توقيع الدار", amount: 0 },
  announcementBar: {
    enabled: false,
    text: "",
    linkUrl: ""
  },
  visibility: {
    paperBooks: true,
    ebooks: true,
    accessories: true,
    authors: true,
    authorSnippets: true,
    offers: true,
    events: true,
    distribution: true,
    reviews: true,
    podcast: true
  },
  appLinks: {
    googlePlayUrl: "",
    googlePlayEnabled: false,
    galaxyStoreUrl: "",
    galaxyStoreEnabled: false,
    appGalleryUrl: "",
    appGalleryEnabled: false,
    directApkUrl: "",
    directApkEnabled: true,
    deepLinkScheme: "safaqat://",
    webBaseUrl: ""
  },
  socialLinks: {
    facebook: "",
    instagram: "",
    x: "",
    tiktok: "",
    youtube: "",
    telegram: ""
  }
};

export const DEFAULT_RUNTIME_SETTINGS = {
  maintenanceMode: false,
  maintenanceMessage: "بنحدّث الموقع حالياً عشان نرجع لك بتجربة أحلى وأسرع، شوي ونكون جاهزين!",
  paymentModeWeb: "whatsapp_cod",
  paymentModeApp: "site_managed",
  defaultMaxDevices: 5
};

export const AppStore = {
  labels: { ...DEFAULT_LABELS },
  branding: structuredClone(DEFAULT_BRANDING),
  publicSettings: structuredClone(DEFAULT_PUBLIC_SETTINGS),
  runtimeSettings: structuredClone(DEFAULT_RUNTIME_SETTINGS),
  // مفاتيح الميزات (عند الجسر): الجديد مطفأ افتراضياً من السجل
  features: defaultFeatureFlags(),
  featuresMeta: { updatedBy: "", updatedAt: null },
  // تهيئة الدفع العامة (settings/payments): بلا أسرار، السرّ في الجسر وحده
  paymentSettings: structuredClone(DEFAULT_PAYMENT_SETTINGS),
  // إعداد عملة الجسر (مصدر الحقيقة)؛ null حتى يصل
  currencyConfig: null,
  tagsIndex: [],
  categories: [],
  cache: {
    books: [],
    authors: [],
    orders: [],
    subOrders: []
  }
};

/* دمج إعدادات قادمة من Firestore/التخزين المحلي: مفاتيح prototype
   تُسقط دائماً حتى لا تلوث وثيقة فاسدة كائنات الصفحة كلها. */
export function deepMerge(target, source) {
  if (!source || typeof source !== "object") return target;
  const out = Array.isArray(target) ? [...target] : { ...target };
  for (const [k, v] of Object.entries(source)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object") {
      out[k] = deepMerge(out[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * الإقلاع الفوري من التخزين المحلي بصفر انتظار
 */
export function hydrateFromLocalCache() {
  try {
    const raw = localStorage.getItem(BOOT_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed.labels) AppStore.labels = deepMerge({ ...DEFAULT_LABELS }, parsed.labels);
    if (parsed.branding) AppStore.branding = deepMerge(structuredClone(DEFAULT_BRANDING), parsed.branding);
    if (parsed.publicSettings) AppStore.publicSettings = deepMerge(structuredClone(DEFAULT_PUBLIC_SETTINGS), parsed.publicSettings);
    if (parsed.runtimeSettings) AppStore.runtimeSettings = deepMerge(structuredClone(DEFAULT_RUNTIME_SETTINGS), parsed.runtimeSettings);
    applyDynamicThemeAndChrome();
  } catch (_) {}
}

function persistBootCache() {
  try {
    localStorage.setItem(BOOT_CACHE_KEY, JSON.stringify({
      labels: AppStore.labels,
      branding: AppStore.branding,
      publicSettings: AppStore.publicSettings,
      runtimeSettings: AppStore.runtimeSettings
    }));
  } catch (_) {}
}

let globalSettingsInFlight = null;
export async function loadGlobalSettings({ force = false } = {}) {
  if (!force && globalSettingsInFlight) return globalSettingsInFlight;
  // مهلة إقلاع: إعدادات معلّقة لا تحبس اللوحة فارغة؛ النتيجة المتأخرة
  // تُطبق عند وصولها لأن الوعد الأصلي يستمر في الخلفية.
  const run = loadGlobalSettingsInner({ force }).finally(() => {
    if (globalSettingsInFlight === run) globalSettingsInFlight = null;
  });
  globalSettingsInFlight = run;
  return Promise.race([
    run,
    new Promise((resolve) => setTimeout(() => resolve(AppStore), 10000))
  ]);
}

async function loadGlobalSettingsInner({ force = false } = {}) {
  const [pubSnap, lblSnap, runSnap, brdSnap, featSnap, paySnap, bridgeFeatures, bridgeCurrency] = await Promise.all([
    getDoc(doc(db, "settings", "public")).catch(() => null),
    getDoc(doc(db, "settings", "labels")).catch(() => null),
    getDoc(doc(db, "settings", "runtime")).catch(() => null),
    getDoc(doc(db, "settings", "branding")).catch(() => null),
    getDoc(doc(db, "settings", "features")).catch(() => null),
    getDoc(doc(db, "settings", "payments")).catch(() => null),
    // مصدر الحقيقة للمفاتيح هو الجسر (R2 الخاص به)؛ قراءة Firestore
    // المباشرة قد تمنعها القواعد الحية أو تكون نسخة قديمة غير مُزامنة.
    fetchFeaturesViaBridge({ force }).catch(() => null),
    // عملة المتجر من الجسر مباشرة: تنعكس فوراً ولا يغلبها رمز قديم في Firestore
    fetchPublicCurrency({ force }).catch(() => null)
  ]);

  if (paySnap?.exists()) {
    AppStore.paymentSettings = sanitizePaymentSettings(paySnap.data());
  }

  if (bridgeFeatures?.flags && typeof bridgeFeatures.flags === "object") {
    AppStore.features = normalizeFeatureFlags(bridgeFeatures.flags);
    AppStore.featuresMeta = {
      updatedBy: bridgeFeatures.updatedBy || "",
      updatedAt: bridgeFeatures.updatedAt || null
    };
  } else if (featSnap?.exists()) {
    const data = featSnap.data() || {};
    AppStore.features = normalizeFeatureFlags(data.flags);
    AppStore.featuresMeta = {
      updatedBy: data.updatedBy || "",
      updatedAt: data.updatedAt || null
    };
  }

  if (pubSnap?.exists()) {
    AppStore.publicSettings = deepMerge(structuredClone(DEFAULT_PUBLIC_SETTINGS), pubSnap.data());
  }
  if (bridgeCurrency?.baseCurrency) {
    AppStore.currencyConfig = bridgeCurrency;
    AppStore.publicSettings.currency = bridgeCurrency.baseSymbol;
    AppStore.publicSettings.currencyCode = bridgeCurrency.baseCurrency;
  }
  if (lblSnap?.exists()) {
    AppStore.labels = deepMerge({ ...DEFAULT_LABELS }, lblSnap.data());
  }
  if (runSnap?.exists()) {
    AppStore.runtimeSettings = deepMerge(structuredClone(DEFAULT_RUNTIME_SETTINGS), runSnap.data());
  }
  if (brdSnap?.exists()) {
    AppStore.branding = deepMerge(structuredClone(DEFAULT_BRANDING), brdSnap.data());
  } else if (pubSnap?.exists() && pubSnap.data().logoUrl && !AppStore.branding.logoUrl) {
    // توافق مع الشعار المرفوع مسبقاً
    AppStore.branding.logoUrl = safeUrl(pubSnap.data().logoUrl);
    AppStore.branding.logoKey = pubSnap.data().logoKey || "";
  }

  persistBootCache();
  applyDynamicThemeAndChrome();
  return AppStore;
}

export async function savePublicSettings(partial) {
  // العملة لا تُحرر من حقول حرة: إعداد الجسر يغلب أي رمز قادم من شاشة قديمة
  const clean = { ...(partial || {}) };
  if (AppStore.currencyConfig?.baseCurrency) {
    clean.currency = AppStore.currencyConfig.baseSymbol;
    clean.currencyCode = AppStore.currencyConfig.baseCurrency;
  }
  AppStore.publicSettings = deepMerge(AppStore.publicSettings, clean);
  await setDoc(doc(db, "settings", "public"), {
    ...AppStore.publicSettings,
    updatedAt: serverTimestamp()
  }, { merge: true });
  persistBootCache();
  applyDynamicThemeAndChrome();
}

export async function saveBranding(partial) {
  AppStore.branding = deepMerge(AppStore.branding, partial);
  await setDoc(doc(db, "settings", "branding"), {
    ...AppStore.branding,
    updatedAt: serverTimestamp()
  }, { merge: true });
  persistBootCache();
  applyDynamicThemeAndChrome();
}

export async function saveLabels(partial) {
  AppStore.labels = deepMerge(AppStore.labels, partial);
  await setDoc(doc(db, "settings", "labels"), {
    ...AppStore.labels,
    updatedAt: serverTimestamp()
  }, { merge: true });
  persistBootCache();
  applyDynamicThemeAndChrome();
}

export async function saveRuntimeSettings(partial) {
  AppStore.runtimeSettings = deepMerge(AppStore.runtimeSettings, partial);
  await setDoc(doc(db, "settings", "runtime"), {
    ...AppStore.runtimeSettings,
    updatedAt: serverTimestamp()
  }, { merge: true });
  persistBootCache();
  applyDynamicThemeAndChrome();
}

/** حفظ تهيئة الدفع العامة بعد تنقيتها (تسقط أي سرّ)؛ المطور وحده من الواجهة. */
export async function savePaymentSettings(partial) {
  AppStore.paymentSettings = sanitizePaymentSettings(
    deepMerge(structuredClone(AppStore.paymentSettings), partial || {})
  );
  await setDoc(doc(db, "settings", "payments"), {
    ...AppStore.paymentSettings,
    updatedAt: serverTimestamp()
  }, { merge: true });
  return AppStore.paymentSettings;
}

export async function loadCategoriesAndTags() {
  const [catSnap, tagSnap] = await Promise.all([
    getDocs(query(collection(db, "categories"), limit(200))).catch((e) => warnLoadFailure(e)),
    getDoc(doc(db, "settings", "tags_index")).catch(() => null)
  ]);

  AppStore.categories = catSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => safeNumber(a.order, 999) - safeNumber(b.order, 999));

  AppStore.tagsIndex = tagSnap?.exists() && Array.isArray(tagSnap.data().tags)
    ? tagSnap.data().tags
    : [];
}

export async function registerTagsToIndex(tags = []) {
  const clean = tags.map((t) => String(t).trim()).filter(Boolean);
  if (clean.length === 0) return;
  const merged = Array.from(new Set([...AppStore.tagsIndex, ...clean])).sort((a, b) => a.localeCompare(b, "ar"));
  AppStore.tagsIndex = merged;
  await setDoc(doc(db, "settings", "tags_index"), {
    tags: merged,
    updatedAt: serverTimestamp()
  }, { merge: true }).catch(() => {
    // الكتاب نفسه حُفظ قبل هذا؛ فشل فهرس الهاشتاجات يُقال ولا يُبتلع
    showToast("حُفظ العمل، لكن تحديث فهرس الهاشتاجات تعذر؛ قد لا تظهر الهاشتاجات الجديدة في الاقتراحات.", "warning", 5200);
  });
}

export function sanitizeBrandHex(hex, fallback = "#C4324B", darkFallback = "#A3243A") {
  const raw = String(hex || "").trim().toUpperCase();
  if (raw === "#C62828" || raw === "#9B1C1C" || raw === "#B71C1C" || raw === "#9E1B32") return "#C4324B";
  if (raw === "#A51D24" || raw === "#8E1414" || raw === "#8E161C" || raw === "#7E1428") return "#A3243A";
  return safeColor(raw, fallback);
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || "#C4324B").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(196, 50, 75, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function applyDynamicThemeAndChrome() {
  const root = document.documentElement;
  const b = AppStore.branding;
  const isDark = root.getAttribute("data-sfq-theme") === "dark";

  const primary = sanitizeBrandHex(b.primaryColor, "#C4324B");
  const dark = sanitizeBrandHex(b.primaryDark, "#A3243A", "#A3243A");
  if (isDark) {
    // في الوضع الداكن لا نطغى بمتغيرات الفاتح inline على :root[data-sfq-theme="dark"]
    for (const prop of ["--brand-500", "--brand-600", "--brand-soft", "--brand-glow"]) {
      root.style.removeProperty(prop);
    }
  } else {
    root.style.setProperty("--brand-500", primary);
    root.style.setProperty("--brand-600", dark);
    root.style.setProperty("--brand-soft", hexToRgba(primary, 0.10));
    root.style.setProperty("--brand-glow", hexToRgba(primary, 0.24));
  }
  root.style.setProperty("--glass-blur", `${Math.min(40, Math.max(0, safeNumber(b.glassBlurPx, 16)))}px`);
  root.style.setProperty("--glass-opacity", String(Math.min(1, Math.max(0, safeNumber(b.glassOpacity, 0.84)))));
  root.style.setProperty("--motif-opacity", String(Math.min(0.14, Math.max(0, safeNumber(b.motifOpacity, 0.03)))));

  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark ? "#140E10" : primary);
  document.title = AppStore.labels.controlTitle || "صفقات كنترول";

  // تحديث الأيقونة المفضلة
  if (safeUrl(b.faviconUrl)) {
    document.getElementById("dynamic-favicon")?.setAttribute("href", safeUrl(b.faviconUrl));
  }

  // الشعار فقط في البانر العلوي بدون نص
  const logoImg = document.getElementById("banner-logo-img");
  const logoFallback = document.getElementById("banner-logo-fallback");
  const authImg = document.getElementById("auth-logo-img");
  const authMark = document.getElementById("auth-brand-mark");
  const authTitle = document.getElementById("auth-brand-title");

  if (authTitle) authTitle.textContent = AppStore.labels.controlTitle || "صفقات كنترول";
  const shortMark = (AppStore.labels.shortMark || "ص").trim().slice(0, 2);
  if (logoFallback) logoFallback.textContent = shortMark;
  if (authMark) authMark.textContent = shortMark;

  if (safeUrl(b.logoUrl)) {
    if (logoImg) { logoImg.src = safeUrl(b.logoUrl); logoImg.classList.remove("hidden"); }
    if (logoFallback) logoFallback.classList.add("hidden");
    if (authImg) { authImg.src = safeUrl(b.logoUrl); authImg.classList.remove("hidden"); }
    if (authMark) authMark.classList.add("hidden");
  } else {
    if (logoImg) logoImg.classList.add("hidden");
    if (logoFallback) logoFallback.classList.remove("hidden");
    if (authImg) authImg.classList.add("hidden");
    if (authMark) authMark.classList.remove("hidden");
  }

  document.getElementById("maintenance-indicator")?.classList.toggle("hidden", !AppStore.runtimeSettings.maintenanceMode);
}
