// قسم الإكسسوارات: محاكاة كاملة في الذاكرة (إضافة تجريبي ← تعديل ←
// إخفاء/إظهار ← حذف التجريبي) دون أي بيانات حية أو Firebase.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  sanitizeAccessoryInput,
  accessoryStatus,
  discountPercent,
  filterAccessories,
  accessoryStats,
  findDuplicateAccessory
} from "../js/core/accessory-rules.js";

test("محاكاة: إضافة إكسسوار تجريبي ثم تعديله وحذفه نهائياً", () => {
  const collection = []; // مجموعة وهمية بدل Firestore

  // إضافة تجريبي صالح (صورة + سعر + مخزون فعلي)
  const added = sanitizeAccessoryInput({
    title: "فاصل تجريبي — يُحذف",
    price: "25",
    oldPrice: "40",
    stock: "3",
    category: "فواصل كتب",
    tags: "فاصل، هدية",
    description: "عنصر محاكاة فقط",
    imageUrl: "https://example.com/acc.jpg",
    imageKey: "public/accessories/test.jpg",
    active: true,
    isFeatured: true
  });
  assert.equal(added.ok, true);
  const trial = { id: "trial-1", ...added.value, createdAt: { seconds: 100 } };
  collection.push(trial);
  assert.equal(collection.length, 1);
  assert.equal(accessoryStatus(trial).key, "low"); // مخزون 3 = قارب النفاد
  assert.equal(discountPercent(trial), 38); // 25 من 40

  // بحث وفلترة وفرز وإحصاء تراه
  assert.equal(filterAccessories(collection, { query: "هدية" }).length, 1);
  assert.equal(filterAccessories(collection, { query: "فواصل" }).length, 1);
  assert.equal(filterAccessories(collection, { filter: "low" }).length, 1);
  assert.equal(filterAccessories(collection, { filter: "featured" }).length, 1);
  assert.equal(filterAccessories(collection, { filter: "hidden" }).length, 0);
  assert.deepEqual(accessoryStats(collection), {
    total: 1, active: 1, hidden: 0, out: 0, low: 1, featured: 1, inventoryValue: 75
  });
  assert.equal(findDuplicateAccessory(collection, "فاصل تجريبي — يُحذف")?.id, "trial-1");
  assert.equal(findDuplicateAccessory(collection, "فاصل تجريبي — يُحذف", "trial-1"), null);

  // تعديل: سعر ومخزون صفر ثم إخفاء
  const edited = sanitizeAccessoryInput({ ...trial, price: 30, oldPrice: null, stock: 0 });
  assert.equal(edited.ok, true);
  Object.assign(trial, edited.value);
  assert.equal(accessoryStatus(trial).key, "out");
  trial.active = false;
  assert.equal(accessoryStatus(trial).key, "hidden");
  assert.equal(filterAccessories(collection, { filter: "hidden" }).length, 1);

  // حذف التجريبي: لا يبقى شيء
  collection.splice(collection.findIndex((a) => a.id === "trial-1"), 1);
  assert.equal(collection.length, 0);
  assert.equal(accessoryStats(collection).total, 0);
});

test("تحقق الإدخال: سعر/مخزون/سعر خصم/صورة عند الإظهار", () => {
  const base = { title: "فاصل", price: 10, stock: 1, imageUrl: "https://example.com/a.jpg", active: true };
  assert.equal(sanitizeAccessoryInput({ ...base, title: " " }).ok, false);
  assert.equal(sanitizeAccessoryInput({ ...base, price: 0 }).ok, false);
  assert.equal(sanitizeAccessoryInput({ ...base, price: -5 }).ok, false);
  assert.equal(sanitizeAccessoryInput({ ...base, stock: "" }).ok, false); // لا مخزون افتراضي مختلق
  assert.equal(sanitizeAccessoryInput({ ...base, stock: 1.5 }).ok, false);
  assert.equal(sanitizeAccessoryInput({ ...base, oldPrice: 10 }).ok, false); // قبل الخصم أكبر حتماً
  assert.equal(sanitizeAccessoryInput({ ...base, imageUrl: "" }).ok, false); // إظهار بلا صورة
  const hiddenNoImage = sanitizeAccessoryInput({ ...base, imageUrl: "", active: false });
  assert.equal(hiddenNoImage.ok, true); // الحفظ مخفياً لاستكماله لاحقاً مسموح
  assert.equal(hiddenNoImage.value.oldPrice, null);
});

test("فرز وفلترة على عناصر متعددة دون تعديل الأصل", () => {
  const items = [
    { id: "a", title: "ب", price: 50, stock: 9, active: true, createdAt: { seconds: 1 } },
    { id: "b", title: "أ", price: 10, stock: 0, active: true, createdAt: { seconds: 2 } },
    { id: "c", title: "ج", price: 30, stock: 4, active: false, createdAt: { seconds: 3 } }
  ];
  assert.deepEqual(filterAccessories(items, { sort: "price_asc" }).map((x) => x.id), ["b", "c", "a"]);
  assert.deepEqual(filterAccessories(items, { sort: "stock_asc" }).map((x) => x.id), ["b", "c", "a"]);
  assert.deepEqual(filterAccessories(items, { sort: "newest" }).map((x) => x.id), ["c", "b", "a"]);
  assert.deepEqual(filterAccessories(items, { filter: "out" }).map((x) => x.id), ["b"]);
  assert.deepEqual(items.map((x) => x.id), ["a", "b", "c"]);
});

test("واجهة القسم موصولة بالأدوات ولا مخزون افتراضي 20", () => {
  const src = readFileSync(new URL("../js/modules/books-manager.js", import.meta.url), "utf8");
  for (const needle of [
    "acc-smart-filter", "data-acc-pill", "acc-sort",
    "btn-bulk-show-acc", "btn-bulk-hide-acc", "btn-bulk-delete-acc",
    "data-toggle-acc", "data-edit-acc", "acc-preview-badges",
    "acc-old-price", "acc-category", "acc-tags", "acc-featured",
    "btn-acc-img-remove", "sanitizeAccessoryInput", "logAudit(\"create_accessory\""
  ]) assert.ok(src.includes(needle), `مفقود: ${needle}`);
  assert.ok(!src.includes("safeNumber(item?.stock, 20)"), "المخزون الافتراضي المختلق ما زال موجوداً");
});
