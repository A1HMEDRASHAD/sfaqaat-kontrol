import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
test("kontrol fake users flag and confirmed cleanup",()=>{
 const t=readFileSync(new URL("../js/modules/access-manager.js",import.meta.url),"utf8");
 assert.match(t,/الحسابات الوهمية/); assert.match(t,/confirmAction/); assert.match(t,/cleanupFakeUsers/);
});
