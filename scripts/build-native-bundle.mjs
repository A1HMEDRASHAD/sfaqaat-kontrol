import { cpSync, rmSync, mkdirSync, existsSync } from "node:fs";
const out = "dist-native";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const p of ["index.html","manifest.json","sw.js","css","js","assets"]) {
  if (existsSync(p)) cpSync(p, `${out}/${p}`, { recursive: true });
}
console.log("kontrol native bundle ready");
