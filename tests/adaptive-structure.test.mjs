import test from "node:test";import assert from "node:assert";import fs from "node:fs";
const css=fs.readFileSync(new URL("../css/kontrol-redesign.css",import.meta.url),"utf8");
// أمر أحمد 2026-12-23: الشريط سفلي كما الجوال على كل الشاشات وممتد على الكمبيوتر، لا عمود جانبي
test("kontrol bottom dock on every screen, extended on desktop, kpi sheet subtabs wrap",()=>{
 for(const x of [".bottom-dock{left:24px;right:24px;top:auto",".bottom-dock{left:32px;right:32px}",".main-canvas{padding-inline:24px;padding-bottom:124px}",".subtabs-strip{flex-wrap:wrap","grid-template-columns:repeat(2,minmax(0,1fr))","border-radius:24px 24px 0 0"])assert.ok(css.includes(x),x);
 for(const x of ["max-width:84px","max-width:216px","padding-inline-start:112px","padding-inline-start:244px"])assert.ok(!css.includes(x),x);});
