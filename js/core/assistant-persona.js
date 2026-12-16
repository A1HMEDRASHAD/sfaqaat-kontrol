/* اختيار مساعد الكنترول «مي» أو «راوي» محفوظ لكل موظف على حدة:
   محلياً بمفتاح بريده فوراً، وسحابياً في assistant_prefs/{email} عند إمكان الكتابة. */
import { db, auth, doc, getDoc, setDoc, serverTimestamp } from "./firebase-client.js";
import { getAccessState } from "./permissions.js";

export const PERSONAS = {
  mai: { id: "mai", name: "مي", label: "المساعدة مي", avatar: "data:image/webp;base64,UklGRu4CAABXRUJQVlA4IOICAAAQEACdASp4AEoAPpVKnkulpKKhpbSZcLASiWUA1W/PKI/oHPD+iW9d59k1DKuHOrkRWt3gJguZH6/29LsECXz95MayxO7t8kBF3j74nJfh8avFBDcehToLVVLh6sGMpDBTP85RkpElimtXumHERBkm+tGDc+/4Dg/WCxt5IeA0RJsGebJfsexfYAD++l4RGT61MgT47bQMM4n/PL65nF5M1rjLyMbVIQON8iwCDzBNugbw077fFVfARD9b/9DKIqUi1AQ4xSTbWQipfbIJkjtI5JkJHLyzFD034iu56on1OTTBdKUF+NtKw9x9WgVxQdOU+xl1nPys+BkIuLHlfqoq9yFFS8DesBKuSXYxLJntS+8ZKAX1GQ9kdkHDfK9X4Qgb6TqPMp9DLE6jhP0LZwfukj2RMDj+YiQUjS3xRsTQh/12N6WFQBuImw6SKqHNpJP8vGhnbT5wZKa/nLPgJuMVHYytR/X1/WEU6gEODwhzMHa4HI7QB/RpBC8qvOM+NgjsKdioe2LvfIdE+cIC/pasltsy1FnWI8mN7URW6rkv/z0C7lRb4QEP+WmJIHI1BFQYGN4tLGY7lm5ZHdkGKelt1ABW54Z335K0mOimDbGu/uOj2/BwrRQrrz6px5PbID+x6plEf14h1qSOr2BHNhdUDJ7Ya4NJ8sYmRXBzrDc+8aVv6X9fW0OcCDce1/8bDaw9IL9Lwyxo4V4rIAQWhtR4dmrKKKh5auNLZFMjJvv64C7WcM5bMJQk60uS8TI78MSefIbMrFw/AZp4CyrcQpmBk5KvDRl3ts0mV5pUqTmX8Rr69URgsJIdUbDrRrCUyddAMikz3cOd9zxCWGofMu0gvrbFphkklRBXrSpwhww0WUFlQEGcBMWDYCHvRq9K0eMf1eGSNrTiXi2E562xHwXBfvBNxnGlO/y/gEYfcKyCDGWBvMnxdiKyNBUiD6d6BLT4YKwGQcgw3mrkJTATu3wwAAA=" },
  rawi: { id: "rawi", name: "راوي", label: "المساعد راوي", avatar: "data:image/webp;base64,UklGRkgFAABXRUJQVlA4IDwFAAAQGgCdASp4AHAAPpVIoEslpCMhpvK6ALASiWQAy9hpEQfL/lV+QHYqc2+H+lasz/ZdNHzAOcryM3uz9AD9cutQ9A79u/Tf9lVgYrpZd+nvaeIrDDISwU78w1w7Evzb//ED+QPS/wFg48rJ4QsyAac2YC507QLkbNMDfOhQUtEMeJel6K8Jdz2CROOIPsLpgBr28k4KbeGzt+77fJGCk0HS1k0cmSzoOJrfufZgUAGMw+R5QTeVwRUrqFBDumrNDf3gncTBJ1TNMgpwIe7jo2CyNBrAMNrdGaIMAP7yNwO/ubjFviP/64CcHz2mBkWR+yO5azkzFXqi9bHLPZD1DDIaIKPsGnLPGif9ANFAAhRBMcEt9/wuFAOLeXXBDHhOZFdrqd9TdDHjEMPeFDBvD6XFU+oyE5+cjKWt+514Hl3gF/Zhw7yG4eapuWMik4L6VlBWYzH4SkcDMeBDkTXElgpeNe3sDdutp6GjDWI7rfv57SLEWFts6xV7ez+JQP3BrhmQI9i/46MivdQ7+CsBwxvUoSetTeWQ/l0DT5j7ZfG3Qx4lcgE77nDdCXmNemuEuvxaqCNS2fpvUbmasIB/2vvxI1+fP9L39uYY6W9DhfmavcJqyr4Y19jmx/OOrFvqwleS4BQYS9YOJZ3RvSIwIXCBpAh4AjVYpm+Hj7QaJtDaXwrpg8m0isd9kFdUgkdayeZPwKYTwJNJ4fPYbLvAAo15IuUiDPa6HyFBvv2voxBUAeaP8f8ASZ8N/v5pMmjoZ019eTs2qim1stUj7YcZEZGKNldIoBQWA5NbuTKaXib5A0p1HWjxUfEL8Cvpvqi/TQbAiT7q+viL8tdK+pD2D+P+QK52+oGKCoLnNx3tnuSCy19a5Uf1F0YrR7SPp6S+UME25q4pWaWCeClF++ihalVp4Eydt2LbEkM8zqaLf9hKVsw8kLzYWcN3hvpk9/lyYmt6LovYII3qtgZCAqvpIzO7Yu2db6TvonaeZP3x+2Ol23VjnFp4chPj+o9g53q7epMHxsHLHCrL5M40pTTN/99iTxpT8L4fJo+XSdJ6j5WAqsSuMd4K/w6v8+/3/5u2Wq8dg5WxfolakQUsBOpfir/87y+zvDCIuJBuNWbsX6j8z0tHbI5o4DtMUvX0Kss7IVo0oFvT8i7G53tjPw+y9/6+tM/6Uhx3t20XpSnzGoPhuRbmqwgaaxbu+7d9CI3DsQMk9fFKsQJd+9arcmUsVpH2xkYKTbDwqAVfSfopqo9G8ctITn6kf2B+C/5Y2Z0BxVFed5wnMctP3GKt8RXJhZInC5ayMEkJu3+ld5AzIrxAK9dPbS3wzjesG0rTHvjH6Sre1a2cO4HfCJ/oSPvsUWPz61w+6kd5eBDoRWUOcEUb+Ap3c19mAr6Tuc0SnqI0GwIko5q4m9GY7NYd62C2XSLEbqEAUha++XXxAN/fFGZ1/NBMMq7djhYPC8bVR3NmSvG6AL8qeOgaS1hYXdIfjrtrBoccDMD7eFK0bR6NpTRBKCDTQs/OSSvzGLqSEId52vcPpPMKI4kI6inSul+RdBfoBhPiOicKvKnINYtEZTppG5328YCGQWM+Br+rkCYj7Gqn/S6Nm48ZL9PTBR02Orj1ZN/cBb25YS3Nu2qDFcKO3v3MpwWTh3DGKfjLxZqorHYhQvF+fKO4W93ToohqOd26kjoHgvDTbCHE6+ftPz+8K4BvceT5LVVyyuP9U9VV1AULvNl7TmhEBGakhzE/Ra4QSFsja70K8lHmiorojUBiOxOdk2NOcvbeUnAAAA==" }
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
