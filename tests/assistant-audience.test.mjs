import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
const cat=fs.readFileSync(new URL("../js/core/catalog.js",import.meta.url),"utf8");
const ka=fs.readFileSync(new URL("../js/kontrol-assistant.js",import.meta.url),"utf8");
test("kontrol audience controls",()=>{
 for(const k of ["assistant.audience.public","assistant.audience.accounts","assistant.audience.authors","assistant.audience.employees","assistant.surface.store","assistant.surface.app","assistant.surface.kontrol"]) assert.ok(cat.includes(k),k);
 assert.ok(ka.includes("assistant.surface.kontrol")); });
