import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
const js=fs.readFileSync(new URL("../js/kontrol-assistant.js",import.meta.url),"utf8");
test("kontrol assistant full page sidebar history",()=>{
 for(const x of ["ka-sidebar","ka-history-current","100dvw","100dvh","grid-template-columns:280px","780px",'role="log"']) assert.ok(js.includes(x),x);});
test("kontrol maintenance countdown read-only",()=>{
 for(const x of ["ka-maintenance","ka-countdown","maintenanceActive","inp.disabled=on","المساعد تحت الصيانة مؤقتاً"]) assert.ok(js.includes(x),x);});
