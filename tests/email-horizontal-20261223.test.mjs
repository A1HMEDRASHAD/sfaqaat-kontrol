import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
test("مربع الاختيار لا يبتلع الصف فينضغط البريد عموديًا", () => {
  const css = read("css/editorial-sanctuary.css");
  assert.ok(!/^input,select,textarea\{width:100%\}/m.test(css), "قاعدة width:100% العامة عادت");
  assert.ok(css.includes('input:not([type="checkbox"]):not([type="radio"])'));
  assert.ok(/input\[type="checkbox"\],input\[type="radio"\]\{width:20px;height:20px;flex:0 0 auto/.test(css));
  assert.ok(read("css/variables.css").includes(".ltr-text { direction: ltr; unicode-bidi: isolate; overflow-wrap: anywhere;"));
});
