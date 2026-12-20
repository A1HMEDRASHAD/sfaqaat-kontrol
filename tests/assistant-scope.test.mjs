import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
const a=fs.readFileSync(new URL("../js/kontrol-assistant.js",import.meta.url),"utf8");
const b=fs.readFileSync(new URL("../js/core/kontrol-assistant-brain.js",import.meta.url),"utf8");
test("kontrol agent wide, helpful alternative",()=>{
 assert.ok(!a.includes("هذا خارج صلاحيتك الحالية، راجع الإدارة."));
 assert.ok(b.includes("وكيل ذكي داخل مشروع")); assert.ok(b.includes("بديلاً مسموحاً")); });
test("approval card + permission reason",()=>{
 for(const x of ["بطاقة موافقة","features.toggle","يتحقق الخادم من صلاحية المطور","سجل التدقيق"]) assert.ok(a.includes(x),x); });
