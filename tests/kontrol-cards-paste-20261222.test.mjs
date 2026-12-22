import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractPasteSignals } from "../js/core/paste-recognize.js";

const wa = `السلام عليكم ورحمة الله وبركاته،
أودّ تأكيد طلبي لدى دار صفقات كتابية للنشر والتوزيع، وأرجو التفضّل بمراجعته وتجهيزه.

رقم الفاتورة: SFQ-ABC12345
الاسم: عميل تجريبي
رقم الجوال: 01001234567
البريد المسجل: client@example.com

بنود الطلب:
1. ثلاثية زحل × 2 — 300 ج.م

الإجمالي المستحق عند الاستلام: 350 ج.م`;
const sig = extractPasteSignals(wa);
assert.equal(sig.isWhatsAppMessage, true);
assert.ok(sig.codes.includes("SFQ-ABC12345"), sig.codes.join(","));
assert.ok(sig.emails.includes("client@example.com"));
assert.ok(sig.phones.some((p) => p.endsWith("1001234567")));
assert.deepEqual(sig.itemTitles, ["ثلاثية زحل"]);
assert.equal(sig.customerName, "عميل تجريبي");

const sub = extractPasteSignals("رقم فاتورة الاشتراك: SUB-998877\nالباقة: الذهبية");
assert.ok(sub.codes.includes("SUB-998877"));

const link = extractPasteSignals("https://safaqatkitabiya.com/book/book-123?x=1");
assert.ok(link.urlIds.some((u) => u.kind === "book" && u.id === "book-123"));
assert.equal(link.isLongPaste, true);

const waLink = extractPasteSignals(`https://wa.me/201001234567?text=${encodeURIComponent(wa)}`);
assert.ok(waLink.codes.includes("SFQ-ABC12345"));

const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
assert.ok(app.includes("recognizePastedText"));
assert.ok(app.includes('addEventListener("paste"'));
assert.ok(app.includes("data-copy-value"));
// التعليمات خلف أيقونة تعريف لا دائمة — أمر أحمد 2026-12-22
assert.ok(app.includes("انسخ رسالة العميل من واتساب والصقها"));
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert.ok(index.includes('id="btn-kontrol-help"')); assert.ok(!index.includes("search-paste-hint"));
const css = readFileSync(new URL("../css/kontrol-redesign.css", import.meta.url), "utf8");
assert.ok(css.includes("width:88px!important;height:126px!important"));
assert.ok(css.includes("backdrop-filter:blur(14px)"));
assert.ok(css.includes(".account-popover{width:min(290px")); assert.ok(css.includes("line-height:1.6")); console.log("kontrol-cards-paste ok");
