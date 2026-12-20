import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  resolveFlag,
  GRANTABLE_PERMISSION_KEYS,
  expandLegacyPermissions,
  templatePermissions,
  adminDefaultPermissions
} from "../js/core/catalog.js";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("4A: حماية مسح الشحن عند فشل التحميل وإصلاح { once: true } والفعاليات وsw.js والأفاتار", () => {
  const shipping = read("../js/modules/shipping-manager.js");
  assert.match(shipping, /if \(!loaded\)/);
  assert.match(shipping, /onOutsidePointerDown/);
  assert.doesNotMatch(shipping, /pointerdown", \(e\) => \{ if \(!wrap\.contains\(e\.target\)\) close\(\); \}, \{ once: true \}/);

  const events = read("../js/modules/events-distribution.js");
  assert.match(events, /if \(isEdit\) \{\s*\n\s*await updateDoc/);

  const app = read("../js/app.js");
  assert.ok(!app.includes("els.userAvatarImg?.parentElement"), "يجب إزالة تصادم النقر عن زر القائمة");
  assert.ok(app.includes("btn-change-account-avatar"), "زر تغيير الصورة مستقل داخل القائمة");
  assert.ok(app.includes("deleteFromBridge(prevKey)"), "حذف الأفاتار القديم بعد الحفظ");
  assert.ok(!app.includes('navigator.serviceWorker.register("./sw.js")'), "لا تسجيل مزدوج للـ SW في app.js");
  assert.ok(app.includes("window.__kontrolPhotoUnsub?.()"), "إلغاء الاشتراك في لقطة الصورة عند الخروج");

  const sw = read("../sw.js");
  for (const asset of [
    "./css/editorial-sanctuary.css",
    "./css/sfq-tokens.css",
    "./css/kontrol-redesign.css",
    "./js/core/zone-search.js"
  ]) {
    assert.ok(sw.includes(asset), `مفقود من sw.js: ${asset}`);
  }
  assert.ok(!sw.includes('"./js/modules/events-socials.js"'), "events-socials.js أُزيل من كاش الهيكل");
  assert.ok(existsSync(new URL("../js/modules/events-socials.js", import.meta.url)), "events-socials.js باقٍ على القرص دون حذف");

  const assistant = read("../js/kontrol-assistant.js");
  assert.ok(assistant.includes('shipping: "sales"'), "مسار الشحن مسجل في المساعد");
});

test("4B: صلاحيات الشحن الموحدة مع الجسر، منع المديرة من حذف staff_accounts، وإزالة تجاوزات isAdminOrDev", () => {
  assert.equal(resolveFlag(null, "store.invoice_email"), true);
  assert.ok(GRANTABLE_PERMISSION_KEYS.includes("settings.shipping_view"));
  assert.ok(GRANTABLE_PERMISSION_KEYS.includes("settings.shipping"));
  assert.equal(templatePermissions("orders_shipping")["settings.shipping"], true);
  assert.equal(adminDefaultPermissions()["settings.shipping"], true);
  assert.equal(expandLegacyPermissions({ "shipping.view": true })["settings.shipping_view"], true);
  assert.equal(expandLegacyPermissions({ "shipping.edit": true })["settings.shipping"], true);

  const team = read("../js/modules/team-support.js");
  assert.match(team, /if \(isDeveloper\(\)\) \{\s*\n\s*staffDock\.push/);
  assert.match(team, /if \(!isDeveloper\(\)\) return showToast\("حذف حسابات الموظفين/);
  assert.ok(team.includes('can("support.reply")'));
  assert.ok(team.includes('can("support.close")'));
  assert.ok(team.includes('can("reviews.moderate")'));

  const cu = read("../js/modules/customer-updates.js");
  assert.ok(!cu.includes("isAdminOrDev"), "لا تجاوز isAdminOrDev في مركز التحديثات");

  const cur = read("../js/modules/currency-manager.js");
  assert.ok(!cur.includes("isAdminOrDev"), "لا تجاوز isAdminOrDev في إدارة العملة");

  const ord = read("../js/modules/orders-invoices.js");
  assert.match(ord, /isAdminOrDev\(\) && can\("orders\.cancel"\)/);

  const perm = read("../js/core/permissions.js");
  assert.ok(perm.includes("updateDoc(ref, accessPayload)"));
  assert.ok(perm.includes("setCurrentPhotoURL"));
  assert.ok(perm.includes("&& v === true"));
});

test("4B: حماية الأصول ومنع السباقات غير الذرية وإصلاح royaltyReport", () => {
  const books = read("../js/modules/books-manager.js");
  assert.ok(!books.includes("replaceKey:"), "لا كتابة فوق أصل حي بـ replaceKey قبل الحفظ");
  assert.ok(books.indexOf('await deleteDoc(doc(db, "books", book.id))') < books.indexOf("await deleteFromBridge(book.coverKey)"));
  assert.match(books, /await deleteDoc\(doc\(db, "accessories", item\.id\)\);\s*\n\s*if \(item\.imageKey\) await deleteFromBridge\(item\.imageKey\)/);

  const authors = read("../js/modules/authors-manager.js");
  assert.match(authors, /await deleteDoc\(doc\(db, "authors", au\.id\)\);\s*\n\s*if \(au\.avatarKey\) await deleteFromBridge\(au\.avatarKey\)/);
  assert.ok(authors.includes('can("authors.link_account")'));

  const contracts = read("../js/modules/contracts-manager.js");
  assert.match(contracts, /await deleteDoc\(doc\(db, "contracts", contract\.id\)\);\s*\n\s*if \(contract\.imageKey\) await deleteFromBridge\(contract\.imageKey\)/);

  const coupons = read("../js/modules/coupons-bundles.js");
  assert.match(coupons, /await deleteDoc\(doc\(db, "bundles", bnd\.id\)\);\s*\n\s*if \(bnd\.coverKey\) await deleteFromBridge\(bnd\.coverKey\)/);
  assert.ok(!coupons.includes("usedCount: safeNumber(coupon?.usedCount)"), "لا طمس لعداد الكوبون عند التعديل");
  assert.ok(coupons.includes("usedCount: 0, createdAt: serverTimestamp()"));

  const events = read("../js/modules/events-distribution.js");
  assert.match(events, /await deleteDoc\(doc\(db, "events", ev\.id\)\);\s*\n\s*if \(ev\.imageKey\) await deleteFromBridge\(ev\.imageKey\)/);

  const subs = read("../js/modules/subscriptions-packages.js");
  assert.match(subs, /await runTransaction\(db, async \(tx\) => \{[\s\S]*?liveOrd\.status === "activated"/);
  assert.match(subs, /await deleteDoc\(doc\(db, "payment_methods", bank\.id\)\);\s*\n\s*if \(bank\.iconKey\) await deleteFromBridge\(bank\.iconKey\)/);
  assert.ok(subs.includes('can("subscriptions.approve")'));
  assert.ok(subs.includes('can("subscriptions.edit_packages")'));

  const dev = read("../js/modules/dev-studio.js");
  assert.match(dev, /await deleteDoc\(doc\(db, "app_releases", rel\.id\)\);\s*\n\s*if \(rel\.apkKey\) await deleteFromBridge\(rel\.apkKey\)/);
  assert.ok(dev.includes("prevBrandKeys"));

  const settings = read("../js/modules/settings-center.js");
  assert.ok(!settings.includes('oldKey: AppStore.branding.ogImageKey || ""'), "لا حذف لصورة OG الحية قبل الحفظ");
  assert.ok(settings.includes("pendingOgKey"));

  const internal = read("../js/modules/internal-system.js");
  assert.match(internal, /line\.unitPrice \?\? line\.price \?\? book\.paperPrice \?\? book\.price/);
  assert.match(internal, /await runTransaction\(db, async \(tx\) => \{[\s\S]*?applyStockMovement\(\{ onHand: liveOnHand \}/);
  assert.match(internal, /await runTransaction\(db, async \(tx\) => \{[\s\S]*?const existing = await tx\.get\(payRef\)/);
});

test("4C: هوية Garnet النظيفة والوضع الداكن الدافئ والإتاحة وعدم استخدام backdrop-filter على البطاقات", () => {
  const index = read("../index.html");
  assert.ok(index.includes("safaqat_kontrol_theme_v1"), "تهيئة المظهر قبل الرسم لمنع الوميض");
  assert.ok(index.includes("family=Amiri"), "خط Amiri مضاف");
  assert.ok(index.includes("sfq-tokens.css"));
  assert.ok(index.includes("kontrol-redesign.css"));
  assert.ok(index.includes("btn-kontrol-theme"));
  assert.ok(!/#C62828|#8E1414/i.test(index));

  const store = read("../js/core/store.js");
  assert.ok(store.includes('primaryColor: "#C4324B"') || store.includes('sanitizeBrandHex(b.primaryColor, "#C4324B")'));
  assert.ok(store.includes('sanitizeBrandHex(b.primaryDark, "#A3243A"'));

  const ui = read("../js/core/ui.js");
  assert.ok(ui.includes('fallback = "#C4324B"'));
  assert.ok(ui.includes("trapTabKey"));
  assert.ok(ui.includes('e.key === "Escape"'));
  assert.ok(ui.includes("restoreFocus"));

  const redesign = read("../css/kontrol-redesign.css");
  assert.ok(redesign.includes("#C4324B"));
  assert.ok(redesign.includes("#A3243A"));
  assert.ok(redesign.includes("#FBF7F2"));
  assert.ok(redesign.includes("#211417"));
  assert.ok(redesign.includes('[data-sfq-theme="dark"]'));
  assert.ok(redesign.includes("backdrop-filter: none !important"));
  assert.ok(redesign.includes("prefers-reduced-motion: reduce"));
  assert.ok(redesign.includes("--sfq-touch-min: 44px"));
  assert.ok(!/#C62828|#8E1414|#9B1C1C/i.test(redesign));

  const openBraces = (redesign.match(/\{/g) || []).length;
  const closeBraces = (redesign.match(/\}/g) || []).length;
  assert.equal(openBraces, closeBraces, "توازن أقواس kontrol-redesign.css");

  const manifest = read("../manifest.json");
  assert.ok(manifest.includes('"theme_color": "#C4324B"'));
  assert.ok(manifest.includes('"background_color": "#FBF7F2"'));
});

test("4D: خفض قراءات Firestore وsingle-flight وتوحيد الجسر ومنع N+1 واستطلاع الخلفية", () => {
  const fb = read("../js/core/firebase-client.js");
  assert.ok(fb.includes("getIdToken(forceRefresh === true)"));
  assert.ok(!fb.includes("getIdToken(true)"));

  const bridge = read("../js/core/bridge-client.js");
  assert.ok(bridge.includes('export const BRIDGE_BASE_URL = "https://api.safaqatkitabiya.com";'));
  assert.ok(!bridge.includes("workers.dev"));
  assert.ok(!bridge.includes('cache: "no-store"'));
  assert.ok(bridge.includes("featuresInFlight"));
  assert.ok(bridge.includes("currencyInFlight"));

  const app = read("../js/app.js");
  assert.ok(app.includes("FEATURES_POLL_MS = 120 * 1000"));
  assert.ok(app.includes("if (document.hidden || !auth.currentUser) return;"));
  assert.ok(app.includes("searchDebounceTimer"));

  const authors = read("../js/modules/authors-manager.js");
  assert.ok(authors.includes("bookCountByAuthorId"));
  assert.ok(authors.includes("if (nameChanged || emailChanged)"));
  assert.ok(authors.includes('loading="lazy" decoding="async"'));

  const team = read("../js/modules/team-support.js");
  assert.ok(team.includes('orderBy("createdAt", "desc"), limit(AUDIT_PAGE)'));
  assert.ok(team.includes("btn-audit-load-more"));

  const books = read("../js/modules/books-manager.js");
  assert.ok(books.includes('loading="lazy" decoding="async"'));
});
