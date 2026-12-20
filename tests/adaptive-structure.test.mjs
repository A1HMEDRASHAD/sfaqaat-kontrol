import test from "node:test";import assert from "node:assert";import fs from "node:fs";
const css=fs.readFileSync(new URL("../css/kontrol-redesign.css",import.meta.url),"utf8");
test("kontrol three-tier structure rail sidebar kpi sheet subtabs wrap",()=>{
 for(const x of ["width:84px","width:216px","padding-inline-start:244px",".subtabs-strip{flex-wrap:wrap","grid-template-columns:repeat(2,minmax(0,1fr))","border-radius:24px 24px 0 0"])assert.ok(css.includes(x),x);});
