import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
test("kontrol configures galaxy store link",()=>{const s=fs.readFileSync(new URL("../js/modules/events-distribution.js",import.meta.url),"utf8");assert.ok(s.includes("set-galaxy-url"));assert.ok(s.includes("galaxyStoreEnabled"));});
