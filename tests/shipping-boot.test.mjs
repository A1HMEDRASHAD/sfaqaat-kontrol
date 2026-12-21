import test from "node:test";
import assert from "node:assert/strict";
import { seedZones, mergeSeedZones, normalizeZone, filterZones, applyBulk, validateZone, isConfigured, zoneStats, EGYPT_GOVERNORATES, ARAB_COUNTRIES } from "../js/core/shipping-zones.js";
import { FEATURE_CATALOG, PERMISSION_CATALOG, GRANTABLE_PERMISSION_KEYS, expandLegacyPermissions, templatePermissions } from "../js/core/catalog.js";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("seed: all Egypt governorates+cities and Arab countries, prices unset", () => {
  assert.equal(EGYPT_GOVERNORATES.length, 27);
  assert.equal(ARAB_COUNTRIES.length, 21);
  const zones = seedZones();
  assert.ok(zones.length > 350, zones.length);
  assert.ok(zones.every((z) => z.price === null && !z.enabled && !isConfigured(z)));
  assert.ok(zones.some((z) => z.country === "مصر" && z.region === "تعز" || z.country === "اليمن" && z.region === "تعز"));
  assert.equal(zoneStats(zones).countries.length, 22);
});
test("merge saved wins, filter and bulk copy price", () => {
  const seed = seedZones();
  const saved = [{ ...seed[0], price: 75, enabled: true }];
  const merged = mergeSeedZones(saved);
  assert.equal(merged.find((z) => z.id === seed[0].id).price, 75);
  const cairo = filterZones(merged, { country: "مصر", region: "القاهرة", state: "unconfigured" });
  assert.ok(cairo.length >= 10 && cairo.every((z) => !isConfigured(z)));
  const bulk = applyBulk(merged, cairo.map((z) => z.id), { price: "90", etaDaysMin: "2", etaDaysMax: "5", enabled: true });
  assert.ok(bulk.filter((z) => cairo.some((c) => c.id === z.id)).every((z) => z.price === 90 && z.enabled));
  assert.match(validateZone({ ...seed[1], enabled: true }), /غير مضبوط/);
});
test("country-level bridge zones do not block adding a filled zone", () => {
  // بذرة الجسر: منطقة مستوى دولة بلا محافظة/مدينة وسعر 0 غير مضبوط
  const countryZone = { id: "sa", name: "السعودية", country: "SA", countryName: "السعودية",
    region: "", city: "", price: 0, configured: false, enabled: false };
  const merged = mergeSeedZones([countryZone]);
  const added = normalizeZone({ name: "نجران", country: "المملكة العربية السعودية",
    region: "محافظة شرورة", city: "Sharurah", price: "50", freeAbove: "500" });
  assert.equal(validateZone(added, { requirePlace: true }), "");
  assert.equal(added.price, 50);
  // الحفظ الجماعي يتحقق من الكل: لا منطقة ترفض بسبب مستوى الدولة
  assert.deepEqual([...merged, added].map((z) => validateZone(z)).filter(Boolean), []);
  // غير المضبوطة لا تتحول لشحن مجاني، والدولة تعود باسمها العربي
  const sa = merged.find((z) => z.id === "sa");
  assert.equal(sa.price, null);
  assert.equal(sa.country, "السعودية");
  // النموذج وحده يشترط المكان
  assert.match(validateZone({ country: "السعودية", region: "", city: "" }, { requirePlace: true }), /مطلوبة/);
});
test("feature keys and shipping permissions registered", () => {
  for (const key of ["kontrol.customer_updates", "kontrol.shipping"])
    assert.ok(FEATURE_CATALOG.some((f) => f.key === key), key);
  // موحّدة مع الجسر والقواعد: settings.shipping_view وsettings.shipping
  assert.ok(GRANTABLE_PERMISSION_KEYS.includes("settings.shipping_view"));
  assert.ok(GRANTABLE_PERMISSION_KEYS.includes("settings.shipping"));
  assert.ok(PERMISSION_CATALOG.some((m) => m.module === "settings" && m.actions.some((a) => a.action === "shipping")));
  assert.equal(templatePermissions("orders_shipping")["settings.shipping"], true);
  assert.equal(templatePermissions("orders_shipping")["settings.shipping_view"], true);
  // توافق خلفي مع مفاتيح shipping.* القديمة
  const expanded = expandLegacyPermissions({ "shipping.edit": true });
  assert.equal(expanded["settings.shipping"], true);
  assert.equal(expanded["settings.shipping_view"], true);
});
test("boot fallback, dev visibility, sales tabs and safe test wired", () => {
  const index = read("../index.html"), app = read("../js/app.js"), sw = read("../sw.js");
  assert.ok(index.includes("boot-fallback") && index.includes("btn-boot-show-login"));
  assert.ok(app.includes('id: "customer-updates"') && app.includes('id: "shipping"'));
  assert.ok(app.includes("isDeveloper() || (kontrolFeatureVisible(\"kontrol.customer_updates\")"));
  assert.ok(sw.includes("networkFirst") && sw.includes("shipping-manager.js"));
  const cu = read("../js/modules/customer-updates.js");
  assert.ok(cu.includes("اختبار آمن (للمطور)") && cu.includes('"/notifications/test"'));
  const dev = read("../js/modules/dev-studio.js");
  assert.ok(dev.includes("data-dev-feature-key") && dev.includes("FEATURE_CATALOG"));
  const features = read("../js/modules/features-manager.js");
  assert.ok(features.includes("FEATURE_CATALOG.filter"));
});

test("author default avatar/banner in kontrol cards and search", async () => {
  const { authorAvatarSrc, authorBannerSrc } = await import("../js/core/author-avatar.js");
  assert.equal(authorAvatarSrc({ name: "محمد" }), "./assets/author-default-avatar.svg");
  assert.equal(authorBannerSrc({ name: "محمد" }), "./assets/author-default-banner.svg");
  for (const f of ["../js/modules/authors-manager.js", "../js/modules/books-manager.js",
                   "../js/modules/contracts-manager.js", "../js/app.js"]) {
    assert.ok(read(f).includes("authorAvatarSrc"), f);
  }
  assert.ok(read("../js/modules/authors-manager.js").includes("authorBannerSrc(au)"));
});
