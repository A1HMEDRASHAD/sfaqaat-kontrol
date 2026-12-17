/* صفقات كنترول — Service Worker احترافي
   - إقلاع offline من هيكل مُخزّن مسبقاً (كل JS/CSS المحلية).
   - تنقّل: شبكة أولاً ثم الهيكل المخزّن ثم صفحة offline مدمجة.
   - ملفات ثابتة محلية: stale-while-revalidate (فوري + تحديث بالخلفية).
   - خطوط وأيقونات CDN المثبّتة: cache-first حتى تعمل الواجهة offline كاملة.
   - لا يُخزّن أبداً: غير GET، أو طلبات API/Firebase/Google، أو أي طلب بترويسة Authorization.
   - التحديث لا يفرض نفسه: ينتظر رسالة SKIP_WAITING من زر «تحديث» في الصفحة. */
const VERSION = "2026-12-17-ytsearch1";
const SHELL_CACHE = `safaqat-kontrol-shell-${VERSION}`;
const RUNTIME_CACHE = `safaqat-kontrol-runtime-${VERSION}`;
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/icon.svg",
  "./css/components.css",
  "./css/customer-updates.css",
  "./css/layout.css",
  "./css/variables.css",
  "./js/app.js",
  "./js/core/search-logic.js",
  "./js/core/accessory-rules.js",
  "./js/core/app-notifications.js",
  "./js/core/assistant-persona.js",
  "./js/core/author-avatar.js",
  "./js/core/author-link-fix.js",
  "./js/core/book-classification.js",
  "./js/core/bridge-client.js",
  "./js/core/catalog.js",
  "./js/core/coupon-rules.js",
  "./js/core/currency.js",
  "./js/core/enterprise.js",
  "./js/core/features.js",
  "./js/core/firebase-client.js",
  "./js/core/kontrol-assistant-brain.js",
  "./js/core/permissions.js",
  "./js/core/store.js",
  "./js/core/ui.js",
  "./js/kontrol-ai.js",
  "./js/kontrol-assistant.js",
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
  "./js/modules/dev-studio.js",
  "./js/modules/events-distribution.js",
  "./js/modules/events-socials.js",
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
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#FAF7F5;color:#3B2323;
font-family:system-ui,"Segoe UI",Tahoma,sans-serif;padding:20px;box-sizing:border-box}
.card{background:#fff;border:1px solid rgba(198,40,40,.18);border-radius:28px;padding:32px 26px;
max-width:420px;text-align:center;box-shadow:0 24px 60px rgba(80,20,20,.14)}
.mark{width:64px;height:64px;margin:0 auto 14px;border-radius:20px;display:grid;place-items:center;
background:linear-gradient(135deg,#C62828,#8E1414);color:#fff;font-size:30px;font-weight:800}
h1{margin:0 0 8px;font-size:1.25rem}p{margin:0 0 20px;line-height:1.8;color:#7A5A5A;font-size:.95rem}
button{border:0;border-radius:999px;padding:12px 28px;background:#C62828;color:#fff;
font:inherit;font-weight:800;cursor:pointer}</style></head><body><main class="card">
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
