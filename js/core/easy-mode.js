/* الوضع السهل — أمر أحمد 2026-12-22.
 * أي مستخدم (موظف/مدير/مطور) يختار من أدواته المسموحة فقط ما يظهر له
 * أزرارًا كبيرة في شاشة كاملة، ويضيف/يغيّر متى شاء. من لم يفعّله يصله
 * تنبيه لطيف أسبوعي قابل للإغلاق. الحفظ لكل مستخدم على جهازه. */
export const EASY_PROMPT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export function sanitizeEasyTools(ids, allowedIds) {
  const allowed = new Set((allowedIds || []).filter((id) => id && id !== "home"));
  const out = [];
  for (const id of ids || []) {
    const clean = String(id || "").trim();
    if (clean && allowed.has(clean) && !out.includes(clean)) out.push(clean);
  }
  return out.slice(0, 24);
}

/* التركيز: الأدوات المختارة وحدها، كصلاحيات مؤقتة منحها المستخدم لنفسه.
 * فارغ = لا تركيز (الوضع العادي). */
export function easyFocusIds(state, allowedIds) {
  if (!state?.enabled) return [];
  return sanitizeEasyTools(state.tools, allowedIds);
}
export function easyRouteAllowed(state, allowedIds, route) {
  const focus = easyFocusIds(state, allowedIds);
  return !focus.length || route === "home" || route === "search" || focus.includes(route);
}

/* يظهر التنبيه فقط لمن لم يفعّل الوضع، ومرة كل أسبوع على الأكثر. */
export function shouldPromptEasy(state, now = Date.now()) {
  if (!state || state.enabled) return false;
  const last = Number(state.lastPromptAt || 0);
  return !last || now - last >= EASY_PROMPT_INTERVAL_MS;
}

const keyFor = (email) => `safaqat_kontrol_easy_${String(email || "me").toLowerCase()}`;

export function readEasyState(email, allowedIds) {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(keyFor(email)) || "{}") || {}; } catch (_) { raw = {}; }
  return {
    enabled: raw.enabled === true,
    tools: sanitizeEasyTools(raw.tools, allowedIds),
    lastPromptAt: Number(raw.lastPromptAt || 0)
  };
}

export function saveEasyState(email, state, allowedIds) {
  const clean = {
    enabled: state?.enabled === true,
    tools: sanitizeEasyTools(state?.tools, allowedIds),
    lastPromptAt: Number(state?.lastPromptAt || 0)
  };
  try { localStorage.setItem(keyFor(email), JSON.stringify(clean)); } catch (_) {}
  try { window.dispatchEvent(new CustomEvent("kontrol-easy-change", { detail: clean })); } catch (_) {}
  return clean;
}
