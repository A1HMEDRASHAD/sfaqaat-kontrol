import assert from "node:assert";
import { readFileSync } from "node:fs";
const ui = readFileSync(new URL("../js/core/ui.js", import.meta.url), "utf8");
const pkg = readFileSync(new URL("../package.json", import.meta.url), "utf8");
assert.match(ui, /\/invoices\/\$\{encodeURIComponent\(opts\.id\)\}\.pdf/);
assert.match(ui, /Plugins\?\.Filesystem/);
assert.match(ui, /share\.share\(\{ title: filename, files:/);
assert.match(pkg, /@capacitor\/filesystem/);
console.log("invoice pdf native ok");
