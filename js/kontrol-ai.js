/* قسم «المساعد والعبارات» داخل تبويبة الإعدادات والمساعد (لا زر عائم).
   نشر مقتطفات الكتّاب الموثقين فقط، وإعداد نموذج المساعد.
   مفتاح النموذج لا يُحفظ في قاعدة البيانات العامة؛ مكانه سرّ الجسر AI_API_KEY. */
import { db, auth } from "./core/firebase-client.js";
import { collection, addDoc, doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { fetchFeaturesViaBridge } from "./core/bridge-client.js";
import { setFeatureFlag, flag } from "./core/features.js";
import { AppStore } from "./core/store.js";
import { confirmAction, showToast, runButtonAction } from "./core/ui.js";

const FEATURE_SWITCHES = [
  { key: "assistant.mai", input: "#sq-flag-mai", label: "المساعدة مي" },
  { key: "assistant.quotes", input: "#sq-flag-quotes", label: "الاقتباسات المتداولة" }
];
function flagOnValue(flags, key) {
  const saved = flags && typeof flags === "object" ? flags[key] : undefined;
  if (typeof saved === "boolean") return saved;
  if (saved && typeof saved === "object" && typeof saved.on === "boolean") return saved.on;
  return true;
}

export function assistantQuotesHtml() {
  return `
  <section class="glass-card section-card" id="assistant-quotes-settings">
    <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="sparkles"></i><span>المساعد والعبارات</span></h3>
    <p style="line-height:1.8">المساعد يعمل بمحرك معرفة محلي فوق الكتالوج العام (بلا بيانات حساسة) ويوجّه الزائر إلى المتجر العام فقط، ولا يوجّهه أبداً إلى الكنترول. لترقيته لنموذج حقيقي ضع مفتاح المزود في سرّ الجسر <code>AI_API_KEY</code> — سرّ خادمي قابل للتبديل ومستقل عن أي اشتراك شخصي. Gemini: <code>AI_PROVIDER=gemini</code> ومعه <code>AI_MODEL</code> اختيارياً؛ وOpenAI-compatible: <code>AI_BASE_URL</code> و<code>AI_MODEL</code>. لا يُحفظ المفتاح هنا حفاظاً عليه.</p>
    <div style="border:1.5px solid var(--sfq-brand,#9E1B32);border-radius:10px;padding:14px;margin:14px 0">
      <h4 style="margin:0 0 6px">إيقاف/إخفاء فوري (صيانة)</h4>
      <p style="line-height:1.7;margin:0 0 10px">مفتاحان منفصلان للمطور: الإطفاء يخفي من الموقع والتطبيق مباشرة، وإعادة التشغيل تعيد الظهور فوراً، دون حذف أي إعداد أو مقتطف.</p>
      <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;padding:10px 0;border-top:1px solid var(--sfq-border,rgba(33,20,23,.12))"><span><strong>المساعدة مي</strong><br><small>إطفاؤها يخفي «مي» من الموقع والتطبيق مباشرة ويوقف /ai/chat</small></span><input type="checkbox" role="switch" id="sq-flag-mai" disabled style="width:26px;height:26px;flex:none;cursor:pointer"></label>
      <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;padding:10px 0;border-top:1px solid var(--sfq-border,rgba(33,20,23,.12))"><span><strong>الاقتباسات المتداولة</strong><br><small>إطفاؤها يخفي الاقتباسات من الموقع والتطبيق مباشرة</small></span><input type="checkbox" role="switch" id="sq-flag-quotes" disabled style="width:26px;height:26px;flex:none;cursor:pointer"></label>
      <p id="sq-flag-msg" style="margin:8px 0 0"></p>
    </div>
    <div class="form-grid">
      <div class="form-group"><label class="form-label">المزود</label><input id="sq-provider" class="form-control" placeholder="OpenAI / Gemini / Meta"></div>
      <div class="form-group"><label class="form-label">النموذج</label><input id="sq-model" class="form-control" placeholder="اسم النموذج"></div>
    </div>
    <button type="button" id="sq-save-ai" class="btn btn-primary" style="margin:12px 0">حفظ إعداد النموذج</button>
    <hr>
    <h4>نشر مقتطف كاتب موثّق</h4>
    <p style="line-height:1.8">تظهر في العبارات المتداولة بالموقع والتطبيق كل دقيقتين. النشر للكتّاب الموثقين فقط.</p>
    <div class="form-grid">
      <div class="form-group full-span"><label class="form-label">اسم الكاتب الموثّق</label><input id="sq-author" class="form-control"></div>
      <div class="form-group full-span"><label class="form-label">المقتطف</label><textarea id="sq-text" rows="3" class="form-control"></textarea></div>
      <div class="form-group full-span"><label><input type="checkbox" id="sq-verified"> أؤكد أن الكاتب موثّق في الدار</label></div>
    </div>
    <button type="button" id="sq-publish" class="btn btn-primary" style="margin-top:12px">نشر المقتطف</button>
    <p id="sq-msg"></p>
  </section>`;
}

export function bindAssistantQuotesSettings(root) {
  const $ = (id) => root.querySelector(id);
  if (!$("#sq-publish")) return;
  async function loadFeatureSwitches() {
    for (const sw of FEATURE_SWITCHES) $(sw.input).disabled = true;
    try {
      const data = await fetchFeaturesViaBridge();
      const flags = data?.flags && typeof data.flags === "object" ? data.flags : {};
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
      const ok = await confirmAction({
        title: on ? `إظهار «${sw.label}»` : `إخفاء «${sw.label}»`,
        message: `هل أنت متأكد من ${on ? "إظهار" : "إيقاف وإخفاء"} «${sw.label}» فوراً ${on ? "في" : "من"} الموقع والتطبيق؟`,
        confirmText: on ? "نعم، إظهار" : "نعم، إخفاء الآن",
        cancelText: "تراجع",
        danger: !on
      });
      if (!ok) {
        input.checked = !on;
        return;
      }
      input.disabled = true;
      input.setAttribute("aria-busy", "true");
      try {
        await setFeatureFlag(sw.key, on);
        const msg = on
          ? `تم إظهار «${sw.label}» في الموقع والتطبيق فوراً.`
          : `تم إيقاف وإخفاء «${sw.label}» من الموقع والتطبيق فوراً.`;
        $("#sq-flag-msg").textContent = msg;
        showToast(msg, "success");
      } catch (e) {
        input.checked = !on;
        const msg = "تعذر تبديل المفتاح: " + (e.message || e.code || e);
        $("#sq-flag-msg").textContent = msg;
        showToast(msg, "danger");
      } finally {
        input.disabled = false;
        input.removeAttribute("aria-busy");
      }
    };
  }
  loadFeatureSwitches();
  $("#sq-save-ai").onclick = (e) => runButtonAction(e.currentTarget, async () => {
    try {
      await setDoc(doc(db, "settings", "ai_assistant"), { provider: $("#sq-provider").value.trim(), model: $("#sq-model").value.trim(), updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.email || "" }, { merge: true });
      const msg = "حُفظ الإعداد. ضع المفتاح في سرّ الجسر AI_API_KEY لتفعيل النموذج الحقيقي.";
      $("#sq-msg").textContent = msg;
      showToast("تم حفظ إعداد النموذج.", "success");
      return true;
    } catch (err) {
      const msg = "تعذر الحفظ: " + (err.code || err.message);
      $("#sq-msg").textContent = msg;
      showToast(msg, "danger");
      return false;
    }
  }, { loadingText: "جارٍ الحفظ...", doneText: "تم الحفظ" });
  $("#sq-publish").onclick = async (e) => {
    const btn = e.currentTarget;
    const author = $("#sq-author").value.trim(), text = $("#sq-text").value.trim();
    if (!author || !text) {
      $("#sq-msg").textContent = "أدخل الكاتب والمقتطف.";
      showToast("أدخل الكاتب والمقتطف.", "warning");
      return;
    }
    if (!$("#sq-verified").checked) {
      $("#sq-msg").textContent = "النشر للكتّاب الموثقين فقط — أكّد التوثيق أولاً.";
      showToast("النشر للكتّاب الموثقين فقط — أكّد التوثيق أولاً.", "warning");
      return;
    }
    const ok = await confirmAction({
      title: "نشر المقتطف",
      message: `هل أنت متأكد من نشر مقتطف «${author}» مباشرة في العبارات المتداولة بالموقع والتطبيق؟`,
      confirmText: "نعم، نشر الآن",
      cancelText: "تراجع"
    });
    if (!ok) return;
    runButtonAction(btn, async () => {
      try {
        await addDoc(collection(db, "author_quotes"), { author, text, verified: true, published: true, kind: "مقتطف كاتب", createdAt: serverTimestamp(), createdBy: auth.currentUser?.email || "" });
        $("#sq-msg").textContent = "نُشر المقتطف وسيظهر في العبارات المتداولة.";
        $("#sq-text").value = "";
        showToast("نُشر المقتطف بنجاح.", "success");
        return true;
      } catch (err) {
        const msg = "تعذر النشر: " + (err.code || err.message);
        $("#sq-msg").textContent = msg;
        showToast(msg, "danger");
        return false;
      }
    }, { loadingText: "جارٍ النشر...", doneText: "تم النشر" });
  };
}
