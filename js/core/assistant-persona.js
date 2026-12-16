/* اختيار مساعد الكنترول «مي» أو «راوي» محفوظ لكل موظف على حدة:
   محلياً بمفتاح بريده فوراً، وسحابياً في assistant_prefs/{email} عند إمكان الكتابة. */
import { db, auth, doc, getDoc, setDoc, serverTimestamp } from "./firebase-client.js";
import { getAccessState } from "./permissions.js";

export const PERSONAS = {
  mai: { id: "mai", name: "مي", label: "المساعدة مي" },
  rawi: { id: "rawi", name: "راوي", label: "المساعد راوي" }
};
const keyFor = (email) => `safaqat_kontrol_assistant_persona:${String(email || "guest").toLowerCase()}`;
function emailOf() {
  return (getAccessState()?.email || auth.currentUser?.email || "").toLowerCase();
}
export function getAssistantPersona() {
  try {
    const v = localStorage.getItem(keyFor(emailOf()));
    if (v === "rawi" || v === "mai") return v;
  } catch (_) {}
  return "mai";
}
export async function loadAssistantPersona() {
  const email = emailOf();
  if (!email) return getAssistantPersona();
  try {
    const snap = await getDoc(doc(db, "assistant_prefs", email));
    const v = snap?.exists() ? snap.data()?.kontrolAssistantPersona : "";
    if (v === "rawi" || v === "mai") {
      try { localStorage.setItem(keyFor(email), v); } catch (_) {}
      return v;
    }
  } catch (_) { /* المحلي يكفي عند منع القواعد */ }
  return getAssistantPersona();
}
export async function setAssistantPersona(persona) {
  const v = persona === "rawi" ? "rawi" : "mai";
  const email = emailOf();
  try { localStorage.setItem(keyFor(email), v); } catch (_) {}
  window.dispatchEvent(new CustomEvent("kontrol-assistant-persona", { detail: { persona: v, email } }));
  if (email) {
    try {
      await setDoc(doc(db, "assistant_prefs", email),
        { email, kontrolAssistantPersona: v, updatedAt: serverTimestamp() }, { merge: true });
    } catch (_) { /* يبقى محفوظاً محلياً لهذا الموظف */ }
  }
  return v;
}
