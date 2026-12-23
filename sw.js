/* صفقات كنترول — Service Worker احترافي
   - إقلاع offline من هيكل مُخزّن مسبقاً (كل JS/CSS المحلية).
   - تنقّل: شبكة أولاً ثم الهيكل المخزّن ثم صفحة offline مدمجة.
   - ملفات ثابتة محلية: stale-while-revalidate (فوري + تحديث بالخلفية).
   - خطوط وأيقونات CDN المثبّتة: cache-first حتى تعمل الواجهة offline كاملة.
   - لا يُخزّن أبداً: غير GET، أو طلبات API/Firebase/Google، أو أي طلب بترويسة Authorization.
   - التحديث لا يفرض نفسه: ينتظر رسالة SKIP_WAITING من زر «تحديث» في الصفحة. */
const VERSION = "20261223p28";
const SHELL_CACHE = `safaqat-kontrol-shell-${VERSION}`;
const RUNTIME_CACHE = `safaqat-kontrol-runtime-${VERSION}`;
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/icon.svg",
  "./css/variables.css",
  "./css/layout.css",
  "./css/components.css",
  "./css/customer-updates.css",
  "./css/editorial-sanctuary.css",
  "./css/sfq-tokens.css",
  "./css/kontrol-redesign.css",
  "./css/smart-banner.css",
  "./css/kontrol-search.css",
  "./css/kontrol-native.css",
  "./css/book-publish.css",
  "./css/orders-page.css",
  "./css/analytics-studio.css",
  "./assets/author-default-avatar.svg",
  "./assets/author-default-banner.svg",
  "./js/app.js",
  "./js/hscroll.js",
  "./js/i18n.js",
  "./js/core/quotes-import.js",
  "./js/core/search-logic.js",
  "./js/core/easy-mode.js",
  "./js/core/accessory-rules.js",
  "./js/core/app-notifications.js",
  "./js/core/author-avatar.js",
  "./js/core/book-authors.js",
  "./js/core/author-link-fix.js",
  "./js/core/book-classification.js",
  "./js/core/bridge-client.js",
  "./js/core/catalog.js",
  "./js/core/coupon-rules.js",
  "./js/core/currency.js",
  "./js/core/enterprise.js",
  "./js/core/features.js",
  "./js/core/firebase-client.js",
  "./js/core/kontrol-tools.js",
  "./js/core/paste-recognize.js",
  "./js/core/invoice-number.js",
  "./js/core/search-synonyms.js",
  "./js/core/permissions.js",
  "./js/core/store.js",
  "./js/core/ui.js",
  "./js/core/zone-search.js",
  "./js/qr-local.js",
  "./js/quotes-settings.js",
  "./js/smart-banner.js",
  "./js/totp-ui.js",
  "./js/kontrol-native.js",
  "./js/kontrol-alerts.js",
  "./js/modules/access-manager.js",
  "./js/modules/app-notifications.js",
  "./js/modules/authors-manager.js",
  "./js/modules/books-manager.js",
  "./js/modules/categories-manager.js",
  "./js/modules/contracts-manager.js",
  "./js/modules/coupons-bundles.js",
  "./js/modules/currency-manager.js",
  "./js/modules/customer-updates.js",
  "./js/modules/dashboard-home.js",
  "./js/modules/analytics-studio.js",
  "./js/core/analytics.js",
  "./js/modules/dev-studio.js",
  "./js/modules/events-distribution.js",
  // ملاحظة: events-socials.js محفوظ على القرص كموروث موثق، لكنه غير مستورد فأُزيل من كاش الهيكل
  "./js/modules/features-manager.js",
  "./js/modules/internal-system.js",
  "./js/modules/orders-invoices.js",
  "./js/modules/payments-manager.js",
  "./js/modules/settings-center.js",
  "./js/core/shipping-zones.js",
  "./js/modules/shipping-manager.js",
  "./js/modules/subscriptions-packages.js",
  "./js/modules/team-support.js"
];
const CDN_CACHE_HOSTS = new Set(["fonts.googleapis.com", "fonts.gstatic.com", "unpkg.com"]);

const OFFLINE_HTML = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>صفقات كنترول — لا اتصال</title><style>
:root{--bg:#FBF7F2;--card:#FFFFFF;--ink:#211417;--muted:#5E4A4F;--brand:#C4324B;--brand-dark:#A3243A;--border:rgba(33,20,23,.12)}
@media (prefers-color-scheme:dark){:root{--bg:#140E10;--card:#1F1619;--ink:#F5ECE6;--muted:#C9B3B8;--brand:#EC6B7E;--brand-dark:#C8374F;--border:rgba(245,236,230,.12)}}
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:var(--bg);color:var(--ink);
font-family:"IBM Plex Sans Arabic",system-ui,"Segoe UI",Tahoma,sans-serif;padding:20px;box-sizing:border-box}
.card{background:var(--card);border:1px solid var(--border);border-radius:26px;padding:28px 24px;
max-width:420px;text-align:center;box-shadow:0 16px 40px rgba(33,20,23,.14)}
.mark{width:56px;height:56px;margin:0 auto 14px;border-radius:16px;display:grid;place-items:center;
background:linear-gradient(135deg,var(--brand),var(--brand-dark));color:#FFF8F4;font-size:26px;font-weight:800}
h1{margin:0 0 8px;font-size:1.25rem}p{margin:0 0 20px;line-height:1.8;color:var(--muted);font-size:.92rem}
button{min-height:44px;border:0;border-radius:16px;padding:10px 24px;background:var(--brand);color:#FFF8F4;
font:inherit;font-weight:700;cursor:pointer}</style></head><body><main class="card">
<div class="mark">ص</div><h1>لا يوجد اتصال بالإنترنت</h1>
<p>صفقات كنترول يحتاج اتصالاً لجلب بيانات الدار الحية. تحقق من الشبكة ثم أعد المحاولة؛
لن يضيع أي عمل محفوظ على جهازك.</p>
<button type="button" onclick="location.reload()">إعادة المحاولة</button>
</main><script>addEventListener("online",()=>location.reload())</script></body></html>`;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // كل ملف على حدة: غياب ملف واحد لا يُفشل تثبيت الـPWA كله
    await Promise.allSettled(SHELL_ASSETS.map((url) => cache.add(url)));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) {
      await self.registration.navigationPreload.enable().catch(() => {});
    }
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

async function handleNavigation(event) {
  try {
    const preload = await event.preloadResponse;
    if (preload) return preload;
    return await fetch(event.request);
  } catch (_) {
    const cache = await caches.open(SHELL_CACHE);
    const shell = await cache.match("./index.html", { ignoreSearch: true });
    if (shell) return shell;
    return new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
}

async function networkFirst(event) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(event.request);
    if (res && res.status === 200) await cache.put(event.request, res.clone()).catch(() => {});
    return res;
  } catch (_) {
    const cached = await cache.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  const network = fetch(event.request).then(async (res) => {
    if (res && res.status === 200) await cache.put(event.request, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const res = await network;
  if (res) return res;
  return new Response("", { status: 504, statusText: "Offline" });
}

async function cacheFirstCdn(event) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const res = await fetch(event.request);
  if (res && (res.status === 200 || res.type === "opaque")) {
    await cache.put(event.request, res.clone()).catch(() => {});
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.headers.has("authorization")) return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) {
    // خطوط/أيقونات CDN فقط؛ Firebase وAPI الدار وأي خدمة بيانات تمر مباشرة بلا تخزين
    if (CDN_CACHE_HOSTS.has(url.hostname)) event.respondWith(cacheFirstCdn(event));
    return;
  }
  if (url.pathname.includes("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(handleNavigation(event));
    return;
  }
  // JS/CSS شبكة أولاً: هيكل مختلط الإصدارات (app قديم + وحدات جديدة)
  // كان يخفي تبويبات ويعلّق الإقلاع. المخزّن احتياط offline فقط.
  const isCode = ["style", "script"].includes(req.destination)
    || /\.(?:css|js|mjs)$/i.test(url.pathname);
  if (isCode) { event.respondWith(networkFirst(event)); return; }
  const isStatic = ["image", "font", "manifest"].includes(req.destination)
    || /\.(?:svg|png|jpe?g|webp|ico|json|woff2?)$/i.test(url.pathname);
  if (isStatic) event.respondWith(staleWhileRevalidate(event));
});
