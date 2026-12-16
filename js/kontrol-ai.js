/* لوحة المساعد والعبارات في kontrol: نشر مقتطفات الكتّاب الموثقين فقط، وإعداد نموذج المساعد.
   مفتاح النموذج لا يُحفظ في قاعدة البيانات العامة؛ مكانه سرّ الجسر AI_API_KEY. */
import { db, auth } from "./core/firebase-client.js";
import { collection, addDoc, doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const btn = document.createElement("button");
btn.textContent = "✦ المساعد والعبارات";
btn.style.cssText = "position:fixed;bottom:88px;inset-inline-start:16px;z-index:99990;background:#c8102e;color:#fff;border:0;border-radius:99px;padding:12px 18px;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.3)";
const panel = document.createElement("div");
panel.dir = "rtl";
panel.style.cssText = "position:fixed;inset:0;z-index:99991;background:rgba(0,0,0,.75);display:none;align-items:center;justify-content:center;padding:16px";
panel.innerHTML = `<div style="background:#fff;color:#111;border-radius:24px;max-width:560px;width:100%;padding:22px;max-height:90vh;overflow:auto">
<h3 style="margin-top:0">المساعد الذكي والعبارات المتداولة</h3>
<p style="line-height:1.8">المساعد يعمل الآن بمحرك معرفة محلي فوق الكتالوج العام (بلا بيانات حساسة) ويوجّه الزائر فعلياً. لترقيته لنموذج حقيقي ضع مفتاح المزود في سرّ الجسر <code>AI_API_KEY</code> (ومعه <code>AI_MODEL</code> و<code>AI_BASE_URL</code> عند الحاجة) — لا يُحفظ المفتاح هنا حفاظاً عليه.</p>
<label>المزود <input id="sq-provider" placeholder="OpenAI / Gemini / Meta" style="width:100%;padding:10px;border-radius:12px;border:1px solid #ccc"></label>
<label>النموذج <input id="sq-model" placeholder="اسم النموذج" style="width:100%;padding:10px;border-radius:12px;border:1px solid #ccc"></label>
<button id="sq-save-ai" style="background:#111;color:#fff;border:0;border-radius:99px;padding:11px 20px;margin:12px 0;cursor:pointer">حفظ إعداد النموذج</button>
<hr>
<h4>نشر مقتطف كاتب موثّق</h4>
<p style="line-height:1.8">تظهر في العبارات المتداولة بالموقع والتطبيق كل دقيقتين. النشر للكتّاب الموثقين فقط.</p>
<label>اسم الكاتب الموثّق <input id="sq-author" style="width:100%;padding:10px;border-radius:12px;border:1px solid #ccc"></label>
<label>المقتطف <textarea id="sq-text" rows="3" style="width:100%;padding:10px;border-radius:12px;border:1px solid #ccc"></textarea></label>
<label style="display:block;margin:8px 0"><input type="checkbox" id="sq-verified"> أؤكد أن الكاتب موثّق في الدار</label>
<button id="sq-publish" style="background:#c8102e;color:#fff;border:0;border-radius:99px;padding:11px 20px;cursor:pointer">نشر المقتطف</button>
<button id="sq-close" style="background:#eee;border:0;border-radius:99px;padding:11px 20px;cursor:pointer">إغلاق</button>
<p id="sq-msg"></p></div>`;
document.body.append(btn, panel);
const $ = id => panel.querySelector(id);
btn.onclick = () => panel.style.display = "flex";
$("#sq-close").onclick = () => panel.style.display = "none";
$("#sq-save-ai").onclick = async () => {
  try {
    await setDoc(doc(db, "settings", "ai_assistant"), { provider: $("#sq-provider").value.trim(), model: $("#sq-model").value.trim(), updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.email || "" }, { merge: true });
    $("#sq-msg").textContent = "حُفظ الإعداد. ضع المفتاح في سرّ الجسر AI_API_KEY لتفعيل النموذج الحقيقي.";
  } catch (e) { $("#sq-msg").textContent = "تعذر الحفظ: " + (e.code || e.message); }
};
$("#sq-publish").onclick = async () => {
  const author = $("#sq-author").value.trim(), text = $("#sq-text").value.trim();
  if (!author || !text) return $("#sq-msg").textContent = "أدخل الكاتب والمقتطف.";
  if (!$("#sq-verified").checked) return $("#sq-msg").textContent = "النشر للكتّاب الموثقين فقط — أكّد التوثيق أولاً.";
  try {
    await addDoc(collection(db, "author_quotes"), { author, text, verified: true, published: true, kind: "مقتطف كاتب", createdAt: serverTimestamp(), createdBy: auth.currentUser?.email || "" });
    $("#sq-msg").textContent = "نُشر المقتطف وسيظهر في العبارات المتداولة.";
    $("#sq-text").value = "";
  } catch (e) { $("#sq-msg").textContent = "تعذر النشر: " + (e.code || e.message); }
};
