import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const orders = readFileSync(new URL("../js/modules/orders-invoices.js", import.meta.url), "utf8");

test("kontrol: saved addresses on demand, permission-gated, read-only, audited", () => {
  // تُقرأ من مجموعة الحساب نفسها التي يكتبها المتجر/SAAD
  assert.ok(orders.includes('collection(db, "users", order.userId, "addresses")'));
  // بوابة صلاحية في العرض وفي معالج الضغط معاً (لا اعتماد على إخفاء الزر فقط)
  assert.ok((orders.match(/can\("orders\.view"\) \|\| isAdminOrDev\(\)/g) || []).length >= 2);
  // عند الحاجة فقط: زر صريح، لا تحميل تلقائي مع فتح الطلب
  assert.ok(orders.includes("btn-load-customer-addresses"));
  // قراءة فقط: لا كتابة على مجموعة العناوين من الكنترول أبداً
  const addrBlock = orders.slice(orders.indexOf("const addrBtn"));
  assert.ok(!/updateDoc|setDoc|deleteDoc|addDoc/.test(addrBlock.split("refreshIcons(container);")[0]));
  // الاطّلاع مدقّق
  assert.ok(orders.includes('logAudit("view_customer_addresses"'));
  // تفاعل فوري + إشعار نتيجة
  assert.ok(orders.includes("runButtonAction(addrBtn"));
});
