import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const hscroll = readFileSync(new URL("../js/hscroll.js", import.meta.url), "utf8");
const home = readFileSync(new URL("../js/modules/dashboard-home.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../css/kontrol-redesign.css", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("وصول سريع: عجلة الماوس تمرّر أفقيًا ولا تحبس تمرير الصفحة عند الطرفين", () => {
  assert.ok(hscroll.includes('"wheel"') && hscroll.includes("passive: false"));
  assert.ok(hscroll.includes("atEnd(el)") && hscroll.includes("atStart(el)"));
  assert.ok(hscroll.includes(".quick-rail") && hscroll.includes(".sub-plans-row"));
});

test("وصول سريع: سحب بالماوس ونقرة ما بعد السحب لا تُفعّل العنصر", () => {
  assert.ok(hscroll.includes('e.pointerType !== "mouse"'), "اللمس كما هو");
  assert.ok(hscroll.includes("hscroll-dragging"));
  assert.ok(hscroll.includes('document.addEventListener("click", swallow'));
});

test("وصول سريع: أسهم واضحة على الكمبيوتر فقط وتتعطل عند الطرفين", () => {
  assert.ok(hscroll.includes("hscroll-btn is-prev") || hscroll.includes('"is-prev"'));
  assert.ok(hscroll.includes("prev.disabled = atStart(rail)"));
  assert.ok(hscroll.includes("next.disabled = atEnd(rail)"));
  assert.ok(css.includes("@media (hover:hover) and (pointer:fine)"));
  assert.ok(css.includes(".hscroll-wrap.can-scroll .hscroll-btn{display:grid}"));
});

test("وصول سريع: الالتقاط لا يحبس العجلة، والملف محمّل ومخزّن", () => {
  assert.ok(home.includes("scroll-snap-type:x proximity"));
  assert.ok(index.includes("./js/hscroll.js?v=20261223p23"));
  assert.ok(sw.includes('"./js/hscroll.js"'));
});
