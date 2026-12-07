import {
  db,
  doc,
  getDoc,
  getDocs,
  setDoc,
  collection,
  serverTimestamp
} from "./firebase-client.js";

export const DEFAULT_LABELS = {
  appName: "ص",
  siteName: "دار صفقات كتابية للنشر والتوزيع",
  controlTitle: "صفقات كنترول",
  booksSection: "المكتبة والإصدارات",
  ebooksSection: "الكتب الإلكترونية",
  accessoriesSection: "الإكسسوارات الأدبية",
  authorsSection: "المؤلفون والكتّاب",
  offersSection: "العروض والباكجات",
  eventsSection: "المعارض والفعاليات",
  podcastSection: "البودكاست",
  readInAppBtn: "اقرأ النسخة الإلكترونية في تطبيق ص",
  buyPaperBtn: "اطلب النسخة الورقية",
  confirmWhatsappBtn: "لتسريع طلبك، أكّده عبر الواتساب",
  similarBooksTitle: "أعمال قد تهمك"
};

export const DEFAULT_PUBLIC_SETTINGS = {
  logoUrl: "",
  logoKey: "",
  currency: "ر.س",
  salesWhatsapp: "",
  supportWhatsapp: "",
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
    offers: true,
    events: true,
    reviews: true,
    podcast: true
  },
  appLinks: {
    googlePlayUrl: "",
    googlePlayEnabled: false,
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
  maintenanceMessage: "نقوم حالياً بأعمال تحديث لتحسين تجربتكم، نعود قريباً.",
  paymentModeWeb: "whatsapp_cod", // whatsapp_cod | gateway_live
  paymentModeApp: "manual_admin", // manual_admin | google_play_billing
  defaultMaxDevices: 5,
  allowedOrigins: []
};

export const AppStore = {
  labels: { ...DEFAULT_LABELS },
  publicSettings: structuredClone(DEFAULT_PUBLIC_SETTINGS),
  runtimeSettings: structuredClone(DEFAULT_RUNTIME_SETTINGS),
  cache: {
    books: [],
    authors: [],
    orders: [],
    packages: [],
    loadedAt: 0
  }
};

function deepMerge(target, source) {
  if (!source || typeof source !== "object") return target;
  const out = Array.isArray(target) ? [...target] : { ...target };
  for (const [k, v] of Object.entries(source)) {
    if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object") {
      out[k] = deepMerge(out[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export async function loadGlobalSettings() {
  const [pubSnap, lblSnap, runSnap] = await Promise.all([
    getDoc(doc(db, "settings", "public")).catch(() => null),
    getDoc(doc(db, "settings", "labels")).catch(() => null),
    getDoc(doc(db, "settings", "runtime")).catch(() => null)
  ]);

  AppStore.publicSettings = pubSnap?.exists()
    ? deepMerge(structuredClone(DEFAULT_PUBLIC_SETTINGS), pubSnap.data())
    : structuredClone(DEFAULT_PUBLIC_SETTINGS);

  AppStore.labels = lblSnap?.exists()
    ? deepMerge({ ...DEFAULT_LABELS }, lblSnap.data())
    : { ...DEFAULT_LABELS };

  AppStore.runtimeSettings = runSnap?.exists()
    ? deepMerge(structuredClone(DEFAULT_RUNTIME_SETTINGS), runSnap.data())
    : structuredClone(DEFAULT_RUNTIME_SETTINGS);

  applyBrandChrome();
  return AppStore;
}

export async function savePublicSettings(partialOrFull) {
  AppStore.publicSettings = deepMerge(AppStore.publicSettings, partialOrFull);
  await setDoc(doc(db, "settings", "public"), {
    ...AppStore.publicSettings,
    updatedAt: serverTimestamp()
  }, { merge: true });
  applyBrandChrome();
}

export async function saveLabels(newLabels) {
  AppStore.labels = deepMerge(AppStore.labels, newLabels);
  await setDoc(doc(db, "settings", "labels"), {
    ...AppStore.labels,
    updatedAt: serverTimestamp()
  }, { merge: true });
  applyBrandChrome();
}

export async function saveRuntimeSettings(partialOrFull) {
  AppStore.runtimeSettings = deepMerge(AppStore.runtimeSettings, partialOrFull);
  await setDoc(doc(db, "settings", "runtime"), {
    ...AppStore.runtimeSettings,
    updatedAt: serverTimestamp()
  }, { merge: true });
  applyBrandChrome();
}

export async function refreshQuickSearchIndex() {
  const [booksSnap, authorsSnap, ordersSnap] = await Promise.all([
    getDocs(collection(db, "books")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "authors")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "orders")).catch(() => ({ docs: [] }))
  ]);

  AppStore.cache.books = booksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  AppStore.cache.authors = authorsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  AppStore.cache.orders = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  AppStore.cache.loadedAt = Date.now();
}

export function applyBrandChrome() {
  const { controlTitle, appName } = AppStore.labels;
  const { logoUrl } = AppStore.publicSettings;
  const { maintenanceMode } = AppStore.runtimeSettings;

  document.title = `${controlTitle || "صفقات كنترول"} | لوحة الإدارة`;

  const sideName = document.getElementById("sidebar-brand-name");
  const authTitle = document.getElementById("auth-brand-title");
  const sideFallback = document.getElementById("sidebar-logo-fallback");
  const authMark = document.getElementById("auth-brand-mark");
  const sideImg = document.getElementById("sidebar-logo-img");
  const authImg = document.getElementById("auth-logo-img");
  const maintChip = document.getElementById("maintenance-indicator");

  if (sideName) sideName.textContent = controlTitle || "صفقات كنترول";
  if (authTitle) authTitle.textContent = controlTitle || "صفقات كنترول";

  const shortMark = (appName || "ص").trim().slice(0, 2);
  if (sideFallback) sideFallback.textContent = shortMark;
  if (authMark) authMark.textContent = shortMark;

  if (logoUrl) {
    if (sideImg) { sideImg.src = logoUrl; sideImg.classList.remove("hidden"); }
    if (sideFallback) sideFallback.classList.add("hidden");
    if (authImg) { authImg.src = logoUrl; authImg.classList.remove("hidden"); }
    if (authMark) authMark.classList.add("hidden");
  } else {
    if (sideImg) sideImg.classList.add("hidden");
    if (sideFallback) sideFallback.classList.remove("hidden");
    if (authImg) authImg.classList.add("hidden");
    if (authMark) authMark.classList.remove("hidden");
  }

  if (maintChip) {
    maintChip.classList.toggle("hidden", !maintenanceMode);
  }
}
