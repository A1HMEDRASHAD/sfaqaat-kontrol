import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const read=(p)=>readFileSync(new URL(p,import.meta.url),"utf8");
test("signature service setting in kontrol settings, invoice line from order snapshot",()=>{
 const st=read("../js/core/store.js"), sc=read("../js/modules/settings-center.js"), oi=read("../js/modules/orders-invoices.js");
 assert.match(st,/invoiceSignatureService: \{ enabled: false, name: "خدمة توقيع الدار", amount: 0 \}/);
 assert.match(sc,/id="invoice-signature-service"/); assert.match(sc,/sig-svc-enabled/); assert.match(sc,/sig-svc-name/); assert.match(sc,/sig-svc-amount/);
 assert.match(sc,/savePublicSettings\(\{ invoiceSignatureService/);
 assert.match(oi,/order\.signatureService\?\.amount/);
});
