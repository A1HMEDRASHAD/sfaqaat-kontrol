import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const cu = readFileSync(new URL("../js/modules/customer-updates.js", import.meta.url), "utf8");
test("invoice attach wording reflects on-demand PDF generation", () => {
  assert.ok(!cu.includes("متى توفرت الفاتورة"), "misleading conditional wording removed");
  assert.match(cu, /يُولّدها الجسر فورًا وتُرفق بالبريد/);
});
