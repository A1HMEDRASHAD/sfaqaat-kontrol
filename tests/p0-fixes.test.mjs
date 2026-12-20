// اختبارات انحدار حزمة P0 للكنترول (الفعاليات / سحب الصلاحيات / الكتالوج / العملة الاحتياطية)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("events-distribution: كتلة if (isEdit) محاطة بأقواس فلا تكرار ولا TypeError", () => {
  const src = read("../js/modules/events-distribution.js");
  assert.match(
    src,
    /if \(isEdit\) \{\s*await updateDoc\(doc\(db, "events", ev\.id\), payload\);\s*if \(ev\.imageKey && ev\.imageKey !== imageKey\) await deleteFromBridge\(ev\.imageKey\)\.catch\(\(\) => \{\}\);\s*\} else \{/
  );
});

test("permissions.js: استبدال خريطة permissions عبر updateDoc وتجاهل الصلاحيات المسحوبة بـ false", () => {
  const src = read("../js/core/permissions.js");
  assert.match(src, /updateDoc\(ref,\s*accessPayload\)/);
  assert.match(src, /Object\.entries\(currentAccess\.permissions \|\| \{\}\)\.some\(\s*\(\[k, v\]\) => k\.startsWith\(`\$\{permissionKey\}\.`\) && v === true\s*\)/);
  const grantStart = src.indexOf("export async function grantAccess");
  const grantEnd = src.indexOf("await logAudit(", grantStart);
  assert.doesNotMatch(src.slice(grantStart, grantEnd), /merge:\s*true/);
});

test("العملة الاحتياطية الموحدة ج.م في كل ملفات js/", () => {
  const jsDir = fileURLToPath(new URL("../js", import.meta.url));
  const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : (full.endsWith(".js") ? [full] : []);
  });
  for (const file of walk(jsDir)) {
    const src = readFileSync(file, "utf8");
    assert.doesNotMatch(src, /\|\|\s*"ر\.س"|currency\s*=\s*"ر\.س"/, file);
  }
});
