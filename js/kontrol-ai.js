/* لوحة المساعد والعبارات في kontrol: نشر مقتطفات الكتّاب الموثقين فقط، وإعداد نموذج المساعد.
   مفتاح النموذج لا يُحفظ في قاعدة البيانات العامة؛ مكانه سرّ الجسر AI_API_KEY. */
import { db, auth, onAuthStateChanged } from "./core/firebase-client.js";
import { collection, addDoc, doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { fetchFeaturesViaBridge } from "./core/bridge-client.js";
import { setFeatureFlag, flag } from "./core/features.js";
import { AppStore } from "./core/store.js";

const btn = document.createElement("button");
btn.textContent = "✦ المساعد والعبارات";
btn.style.cssText = "position:fixed;bottom:88px;inset-inline-start:16px;z-index:99990;background:#c8102e;color:#fff;border:0;border-radius:99px;padding:12px 18px;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.3);display:none";
const panel = document.createElement("div");
panel.dir = "rtl";
panel.style.cssText = "position:fixed;inset:0;z-index:99991;background:rgba(0,0,0,.75);display:none;align-items:center;justify-content:center;padding:16px";
panel.innerHTML = `<div style="background:#fff;color:#111;border-radius:24px;max-width:560px;width:100%;padding:22px;max-height:90vh;overflow:auto">
<h3 style="margin-top:0">المساعد الذكي والعبارات المتداولة</h3>
<p style="line-height:1.8">المساعد يعمل الآن بمحرك معرفة محلي فوق الكتالوج العام (بلا بيانات حساسة) ويوجّه الزائر فعلياً. لترقيته لنموذج حقيقي ضع مفتاح المزود في سرّ الجسر <code>AI_API_KEY</code> — سرّ خادمي قابل للتبديل ومستقل عن أي اشتراك شخصي، وعند غيابه يعمل البديل المحلي في الواجهة. Gemini: <code>AI_PROVIDER=gemini</code> (أو مفتاح يبدأ بـ <code>AIza</code> أو <code>AQ.</code> فيُكتشف تلقائياً، مع بدائل flash مجانية إن لم يتوفر النموذج الأول) ومعه <code>AI_MODEL</code> اختيارياً (الافتراضي gemini-2.0-flash)؛ وOpenAI-compatible: <code>AI_BASE_URL</code> و<code>AI_MODEL</code> عند الحاجة. لا يُحفظ المفتاح هنا حفاظاً عليه.</p>
<div style="border:2px solid #c8102e;border-radius:16px;padding:14px;margin:14px 0">
<h4 style="margin:0 0 6px">إيقاف/إخفاء فوري (صيانة)</h4>
<p style="line-height:1.7;margin:0 0 10px">مفتاحان منفصلان للمطور: الإطفاء يخفي من الموقع والتطبيق مباشرة، وإعادة التشغيل تعيد الظهور فوراً، دون حذف أي إعداد أو مقتطف.</p>
<label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #eee"><span><strong>المساعدة مي</strong><br><small>إطفاؤها يخفي «مي» من الموقع والتطبيق مباشرة ويوقف /ai/chat</small></span><input type="checkbox" role="switch" id="sq-flag-mai" disabled style="width:26px;height:26px;flex:none;cursor:pointer"></label>
<label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #eee"><span><strong>الاقتباسات المتداولة</strong><br><small>إطفاؤها يخفي الاقتباسات من الموقع والتطبيق مباشرة</small></span><input type="checkbox" role="switch" id="sq-flag-quotes" disabled style="width:26px;height:26px;flex:none;cursor:pointer"></label>
<p id="sq-flag-msg" style="margin:8px 0 0"></p>
</div>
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
// الزر مخفي قبل تسجيل الدخول؛ يظهر فقط مع جلسة، ويُغلق اللوحة عند الخروج
onAuthStateChanged(auth, (user) => {
  btn.style.display = user ? "" : "none";
  if (!user) panel.style.display = "none";
});
const $ = id => panel.querySelector(id);
const FEATURE_SWITCHES = [
  { key: "assistant.mai", input: "#sq-flag-mai", label: "المساعدة مي" },
  { key: "assistant.quotes", input: "#sq-flag-quotes", label: "الاقتباسات المتداولة" }
];
function flagOnValue(flags, key) {
  const saved = flags && typeof flags === "object" ? flags[key] : undefined;
  if (typeof saved === "boolean") return saved;
  if (saved && typeof saved === "object" && typeof saved.on === "boolean") return saved.on;
  return true; // حيان أصلاً: الافتراضي مفعّل (مفتاح صيانة فقط)
}
async function loadFeatureSwitches() {
  for (const sw of FEATURE_SWITCHES) $(sw.input).disabled = true;
  try {
    // المفاتيح عند الجسر (R2 الخاص به)؛ قراءة Firestore المباشرة تمنعها
    // القواعد الحية وقد تعرض حالة قديمة.
    const data = await fetchFeaturesViaBridge();
    const flags = data?.flags && typeof data.flags === "object" ? data.flags : {};
    // مزامنة الحالة الطازجة حتى لا يطمس setFeatureFlag مفاتيح أخرى بنسخة قديمة
    AppStore.features = { ...(AppStore.features || {}), ...flags };
    for (const sw of FEATURE_SWITCHES) $(sw.input).checked = flagOnValue(flags, sw.key);
  } catch (e) {
    for (const sw of FEATURE_SWITCHES) $(sw.input).checked = flag(sw.key);
    $("#sq-flag-msg").textContent = "تعذر قراءة حالة المفاتيح من الجسر؛ عُرضت آخر حالة معروفة في الكنترول.";
  } finally {
    for (const sw of FEATURE_SWITCHES) $(sw.input).disabled = false;
  }
}
for (const sw of FEATURE_SWITCHES) {
  $(sw.input).onchange = async (event) => {
    const input = event.target;
    const on = input.checked;
    if (!window.confirm(`${on ? "إظهار" : "إيقاف وإخفاء"} «${sw.label}» فوراً ${on ? "في" : "من"} الموقع والتطبيق؟`)) {
      input.checked = !on;
      return;
    }
    input.disabled = true;
    try {
      await setFeatureFlag(sw.key, on);
      $("#sq-flag-msg").textContent = on
        ? `تم إظهار «${sw.label}» في الموقع والتطبيق فوراً.`
        : `تم إيقاف وإخفاء «${sw.label}» من الموقع والتطبيق فوراً.`;
    } catch (e) {
      input.checked = !on;
      $("#sq-flag-msg").textContent = "تعذر تبديل المفتاح: " + (e.message || e.code || e);
    } finally {
      input.disabled = false;
    }
  };
}
btn.onclick = () => { panel.style.display = "flex"; loadFeatureSwitches(); };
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
