import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { warnLoadFailure } from "../js/core/ui.js";

const root = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), "utf8");
function walk(d, ext) {
  let o = [];
  for (const e of readdirSync(join(root, d))) {
    const p = join(d, e);
    if (statSync(join(root, p)).isDirectory()) o.push(...walk(p, ext));
    else if (ext.test(e)) o.push(p);
  }
  return o;
}

test("فشل تحميل البيانات لا يُبتلع: لا catch فارغ يرجع docs في الوحدات الحية", () => {
  for (const f of walk("js", /\.js$/)) {
    if (f.endsWith("events-socials.js")) continue; // موروث موثق غير مستورد
    assert.ok(!read(f).includes(".catch(() => ({ docs: [] }))"), `ابتلاع صامت في ${f}`);
  }
  const snap = warnLoadFailure(new Error("permission-denied"));
  assert.deepEqual(snap.docs, []);
  assert.equal(snap.__loadError, "permission-denied");
});

test("deepMerge يسقط مفاتيح تلوث prototype", () => {
  const src = read("js/core/store.js");
  assert.match(src, /k === "__proto__" \|\| k === "constructor" \|\| k === "prototype"/);
});

test("خطأ عودة دخول Google يصل شاشة الدخول ولا يُبتلع", () => {
  assert.ok(!read("js/core/firebase-client.js").includes("getRedirectResult(auth).catch(() => {})"));
  assert.match(read("js/app.js"), /kontrol-auth-redirect-error/);
});

test("روابط/أرقام من البيانات تمر safeUrl/safeNumber في المواضع المدققة", () => {
  assert.match(read("js/modules/app-notifications.js"), /safeUrl\(e\.imageUrl\)/);
  const cur = read("js/modules/currency-manager.js");
  assert.match(cur, /safeNumber\(pp\.rate\)/);
  assert.match(cur, /safeNumber\(cfg\.shippingFlat\)/);
});

test("هيكل PWA يضم كل JS/CSS الحي حتى يعمل offline من أول تثبيت", () => {
  const sw = read("sw.js");
  for (const f of [...walk("js", /\.js$/), ...walk("css", /\.css$/)]) {
    if (f.endsWith("events-socials.js")) continue;
    assert.ok(sw.includes(`"./${f}"`), `ناقص من كاش الهيكل: ${f}`);
  }
});

test("كبسولة badge لا تفيض وأهداف اللمس المدققة ≥44px", () => {
  const css = read("css/components.css");
  assert.match(css, /\.badge \{[^}]*max-width: 100%;[^}]*overflow-wrap: anywhere;/s);
  assert.match(css, /\.perm-check \{[^}]*min-height: 44px;/);
  assert.match(css, /\.zone-search-clear\{[^}]*width:44px;height:44px;/);
  assert.match(read("css/kontrol-redesign.css"), /\.copy-chip\{[^}]*min-height:44px;/);
  assert.match(read("index.html"), /\.pwa-pill button\{min-height:44px;/);
});
