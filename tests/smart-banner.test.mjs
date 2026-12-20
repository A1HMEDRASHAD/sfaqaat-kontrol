import{test}from"node:test";import assert from"node:assert";import{readFileSync,existsSync}from"node:fs";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8");
test("smart banner adaptive modes",()=>{
 const js=read("../js/smart-banner.js"),css=read("../css/smart-banner.css"),html=read("../index.html");
 for(const m of["full","compact","focus","hidden"])assert(js.includes(m),m);
 assert(js.includes("48")&&js.includes("16"),"scroll hysteresis");
 assert(css.includes("prefers-reduced-motion"));
 assert(html.includes("smart-banner"));
 
assert(css.includes("height:68px")&&css.includes("height:58px")&&css.includes("scale(.9)"),"logo enlarged");
});
