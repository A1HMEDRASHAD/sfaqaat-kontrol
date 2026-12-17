import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const chat = readFileSync(new URL("../js/kontrol-assistant.js", import.meta.url), "utf8");
const settings = readFileSync(new URL("../js/modules/settings-center.js", import.meta.url), "utf8");
// ممنوع التبديل من داخل صفحة/نافذة المحادثة
assert.ok(!chat.includes("data-ka-persona"), "persona switch inside kontrol chat");
assert.ok(!chat.includes("setAssistantPersona"), "chat must not set persona");
// التبديل من الإعدادات فقط
assert.ok(settings.includes("data-persona"), "settings persona switch missing");
console.log("persona switch place OK");
