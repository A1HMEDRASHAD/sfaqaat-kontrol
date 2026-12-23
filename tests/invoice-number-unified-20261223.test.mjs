import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { invoiceNumberOf, invoiceCodesOf } from "../js/core/invoice-number.js";
import { extractPasteSignals } from "../js/core/paste-recognize.js";

// رقم أحمد الحقيقي من فاتورة البريد 2026-12-23: يجب أن يجده البحث واللصق
const AHMED_INV = "INV-20261223-B2572D5D1C";
const order = { id: "ord_x1", orderNumber: "SFQ-20261223-AAAAAAAAAA", invoiceNumber: AHMED_INV, createdAt: "2026-12-23T10:00:00.000Z" };
assert.equal(invoiceNumberOf(order, order.id), AHMED_INV);
assert.ok(invoiceCodesOf(order, order.id).includes(AHMED_INV));
assert.ok(invoiceCodesOf(order, order.id).includes(order.orderNumber));

// لصق الرقم وحده، ولصق رسالة واتساب كاملة تحمل الرقم الموحد
assert.ok(extractPasteSignals(AHMED_INV).codes.includes(AHMED_INV));
const wa = `السلام عليكم، أودّ تأكيد طلبي لدى دار صفقات كتابية.\n\nرقم الفاتورة: ${AHMED_INV}\nالاسم: أحمد\n\nبنود الطلب:\n1. يمنستان × 1 — 100 ج.م`;
const sig = extractPasteSignals(wa);
assert.ok(sig.codes.includes(AHMED_INV), sig.codes.join(","));
assert.equal(sig.isWhatsAppMessage, true);

// اشتراك: الرقم الموحد لا التذكرة
const sub = { id: "sub_x1", ticketCode: "SFQ-SUB-20261223-BBBBBBBBBB", invoiceNumber: "INV-20261223-CCCCCCCCCC", createdAt: "2026-12-23T10:00:00.000Z" };
assert.equal(invoiceNumberOf(sub, sub.id), "INV-20261223-CCCCCCCCCC");

// قديم بلا رقم مخزّن: اشتقاق حتمي واحد مهما كانت صيغة التاريخ
const legacyIso = { id: "ord_old", orderNumber: "SFQ-1", createdAt: "2026-12-20T08:00:00.000Z" };
const legacyTs = { id: "ord_old", orderNumber: "SFQ-1", createdAt: { seconds: Date.parse("2026-12-20T08:00:00.000Z") / 1000 } };
assert.equal(invoiceNumberOf(legacyIso, "ord_old"), invoiceNumberOf(legacyTs, "ord_old"));
assert.match(invoiceNumberOf(legacyIso, "ord_old"), /^INV-20261220-[0-9A-F]{8}$/);
// مخزّن يساوي رقم الطلب = غير صالح، يُشتق
assert.equal(
  invoiceNumberOf({ id: "ord_old", orderNumber: "SFQ-1", invoiceNumber: "SFQ-1", createdAt: legacyIso.createdAt }, "ord_old"),
  invoiceNumberOf(legacyIso, "ord_old"));

// الأسطح تستعمل الرقم الموحد لا رقم الطلب/التذكرة
const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
assert.ok(app.includes('["رقم الفاتورة", inv, 100]'));
assert.ok(app.includes('["رقم فاتورة الاشتراك", inv, 100]'));
assert.ok(app.includes("invoiceCodesOf(o, o.id).some"));
const orders = readFileSync(new URL("../js/modules/orders-invoices.js", import.meta.url), "utf8");
assert.ok(orders.includes("return invoiceNumberOf(order, order.id);"));
console.log("invoice-number-unified ok");
