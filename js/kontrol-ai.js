/* قسم «المساعد والعبارات» داخل تبويبة الإعدادات والمساعد (لا زر عائم).
   نشر مقتطفات الكتّاب الموثقين فقط، وإعداد نموذج المساعد.
   مفتاح النموذج لا يُحفظ في قاعدة البيانات العامة؛ مكانه سرّ الجسر AI_API_KEY. */
import { db, auth } from "./core/firebase-client.js";
import { collection, addDoc, doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, writeBatch, query, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { fetchFeaturesViaBridge } from "./core/bridge-client.js";
import { setFeatureFlag, flag } from "./core/features.js";
import { AppStore } from "./core/store.js";
import { confirmAction, showToast, runButtonAction, escapeHtml } from "./core/ui.js";
import { parseQuotesImport, quoteKey, toQuoteList } from "./core/quotes-import.js";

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
      <div class="form-group full-span"><label class="form-label">المصدر</label><input id="sq-source" class="form-control"></div>
      <div class="form-group"><label class="form-label">اسم الكاتب بالإنجليزية</label><input id="sq-author-en" class="form-control" dir="ltr"></div>
      <div class="form-group"><label class="form-label">المصدر بالإنجليزية</label><input id="sq-source-en" class="form-control" dir="ltr"></div>
      <div class="form-group full-span"><label class="form-label">المقتطف بالإنجليزية</label><textarea id="sq-text-en" rows="2" class="form-control" dir="ltr"></textarea></div>
      <div class="form-group"><label class="form-label">اسم الكاتب بالتركية</label><input id="sq-author-tr" class="form-control" dir="ltr"></div>
      <div class="form-group"><label class="form-label">المصدر بالتركية</label><input id="sq-source-tr" class="form-control" dir="ltr"></div>
      <div class="form-group full-span"><label class="form-label">المقتطف بالتركية</label><textarea id="sq-text-tr" rows="2" class="form-control" dir="ltr"></textarea></div>
      <div class="form-group"><label class="form-label">وسوم الاقتباس (افصل بفاصلة)</label><input id="sq-tags" class="form-control" placeholder="مثال: حكمة، أمل"></div>
      <div class="form-group"><label class="form-label">تصنيفات الاقتباس (افصل بفاصلة)</label><input id="sq-categories" class="form-control" placeholder="مثال: أدب، فلسفة"></div>
      <div class="form-group"><label class="form-label">ذوق الاقتباس</label><input id="sq-taste" class="form-control" placeholder="مثال: هادئ / حماسي / تأملي"></div>
      <div class="form-group full-span"><label><input type="checkbox" id="sq-verified"> أؤكد أن الكاتب موثّق في الدار</label></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button type="button" id="sq-publish" class="btn btn-primary">نشر المقتطف</button>
      <button type="button" id="sq-cancel-edit" class="btn btn-ghost hidden">إلغاء التعديل</button>
    </div>
    <p id="sq-msg"></p>
    <hr>
    <h4>مدة تدوير الاقتباسات (بالثواني)</h4>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <input id="sq-rotation" type="number" min="10" max="3600" step="10" value="120" class="form-control" style="max-width:160px" aria-label="مدة تدوير الاقتباسات (بالثواني)">
      <button type="button" id="sq-rotation-save" class="btn btn-ghost">حفظ مدة التدوير</button>
    </div>
    <p id="sq-rotation-msg"></p>
    <hr>
    <h4>استيراد جماعي للاقتباسات</h4>
    <p style="line-height:1.8">الصق JSON (مصفوفة) أو أسطر CSV/TSV. الحقول: text, author, source, textEn, authorEn, sourceEn, textTr, authorTr, sourceTr, tags, categories, taste. بلا ترويسة: النص، الكاتب، المصدر، ثم الإنجليزية، ثم التركية بنفس الترتيب.</p>
    <div class="form-group full-span"><textarea id="sq-import-text" rows="6" class="form-control" placeholder="الصق الاقتباسات هنا..."></textarea></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button type="button" id="sq-import-preview" class="btn btn-ghost">معاينة الاستيراد</button>
      <button type="button" id="sq-import" class="btn btn-primary">استيراد الاقتباسات</button>
    </div>
    <p id="sq-import-msg"></p>
    <hr>
    <h4>إدارة الاقتباسات</h4>
    <p style="line-height:1.8">كل الاقتباسات المنشورة والمحفوظة في الدار؛ التعديل لا يحذف أي حقل قائم.</p>
    <div class="form-group full-span"><input id="sq-list-search" type="search" class="form-control" placeholder="ابحث في الاقتباسات أو الكاتب أو المصدر..."></div>
    <p id="sq-list-msg">جارٍ تحميل الاقتباسات...</p>
    <div id="sq-list" style="display:flex;flex-direction:column;gap:10px"></div>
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

  /* ---- إدارة الاقتباسات author_quotes: قائمة/تعديل/حذف/استيراد جماعي ----
     القسم كله للمطور وحده أصلاً (settings-center) فلا بوابة جديدة هنا.
     التعديل updateDoc بحقول النموذج فقط: لا يمس published/kind/createdAt
     ولا أي حقل قائم آخر في المستند. */
  const QUOTE_INPUTS = {
    author: "#sq-author", text: "#sq-text", source: "#sq-source",
    authorEn: "#sq-author-en", textEn: "#sq-text-en", sourceEn: "#sq-source-en",
    authorTr: "#sq-author-tr", textTr: "#sq-text-tr", sourceTr: "#sq-source-tr",
    taste: "#sq-taste"
  };
  let quotesCache = [];
  let editingQuoteId = null;
  const readQuoteForm = () => {
    const out = {};
    for (const [field, sel] of Object.entries(QUOTE_INPUTS)) out[field] = $(sel).value.trim();
    out.tags = toQuoteList($("#sq-tags").value);
    out.categories = toQuoteList($("#sq-categories").value);
    return out;
  };
  const fillQuoteForm = (q) => {
    for (const [field, sel] of Object.entries(QUOTE_INPUTS)) $(sel).value = q?.[field] || "";
    $("#sq-tags").value = toQuoteList(q?.tags).join("، ");
    $("#sq-categories").value = toQuoteList(q?.categories).join("، ");
    $("#sq-verified").checked = q ? q.verified === true : false;
  };
  const setEditing = (id) => {
    editingQuoteId = id;
    $("#sq-publish").textContent = id ? "حفظ تعديل الاقتباس" : "نشر المقتطف";
    $("#sq-cancel-edit").classList.toggle("hidden", !id);
  };
  $("#sq-cancel-edit").onclick = () => { setEditing(null); fillQuoteForm(null); $("#sq-msg").textContent = ""; };

  function renderQuotesList() {
    const needle = $("#sq-list-search").value.trim().toLowerCase();
    const rows = quotesCache.filter((q) => !needle ||
      [q.text, q.author, q.source, q.textEn, q.authorEn, q.textTr, q.authorTr, q.taste,
       ...toQuoteList(q.tags), ...toQuoteList(q.categories)]
        .join(" ").toLowerCase().includes(needle));
    $("#sq-list-msg").textContent = rows.length ? "" : "لا توجد اقتباسات بعد.";
    $("#sq-list").innerHTML = rows.map((q) => `
      <div class="switch-row" style="flex-direction:column;align-items:stretch;gap:6px">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="badge ${q.published === false ? "badge-danger" : "badge-success"}">${q.published === false ? "غير منشور" : "منشور للجمهور"}</span>
          ${q.verified === true ? '<span class="badge">موثّق</span>' : ""}
          ${q.textEn ? '<span class="badge">EN</span>' : ""}${q.textTr ? '<span class="badge">TR</span>' : ""}
        </div>
        <p style="margin:0" data-no-i18n>${escapeHtml(q.text || "")}</p>
        <small class="text-muted" data-no-i18n>${escapeHtml([q.author, q.source, q.taste, ...toQuoteList(q.tags), ...toQuoteList(q.categories)].filter(Boolean).join(" · "))}</small>
        ${q.textEn ? `<p style="margin:0" dir="ltr" data-no-i18n>${escapeHtml(q.textEn)}</p>` : ""}
        ${q.textTr ? `<p style="margin:0" dir="ltr" data-no-i18n>${escapeHtml(q.textTr)}</p>` : ""}
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn btn-ghost btn-sm" data-edit-quote="${escapeHtml(q.id)}">تعديل الاقتباس</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-quote="${escapeHtml(q.id)}">حذف الاقتباس</button>
        </div>
      </div>`).join("");
    $("#sq-list").querySelectorAll("[data-edit-quote]").forEach((btn) => {
      btn.onclick = () => {
        const q = quotesCache.find((x) => x.id === btn.getAttribute("data-edit-quote"));
        if (!q) return;
        fillQuoteForm(q); setEditing(q.id);
        $("#sq-author").scrollIntoView({ behavior: "smooth", block: "center" });
      };
    });
    $("#sq-list").querySelectorAll("[data-del-quote]").forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.getAttribute("data-del-quote");
        const ok = await confirmAction({ title: "حذف الاقتباس", message: "هل أنت متأكد من حذف هذا الاقتباس نهائياً؟", confirmText: "حذف الاقتباس", cancelText: "تراجع", danger: true });
        if (!ok) return;
        btn.disabled = true; btn.setAttribute("aria-busy", "true");
        try {
          await deleteDoc(doc(db, "author_quotes", id));
          if (editingQuoteId === id) { setEditing(null); fillQuoteForm(null); }
          showToast("تم حذف الاقتباس.", "success");
          await loadQuotesList();
        } catch (err) {
          btn.disabled = false; btn.removeAttribute("aria-busy");
          showToast("تعذر حذف الاقتباس: " + (err.code || err.message), "danger");
        }
      };
    });
  }
  async function loadQuotesList() {
    try {
      const snap = await getDocs(query(collection(db, "author_quotes"), limit(300)));
      quotesCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      renderQuotesList();
    } catch (err) {
      $("#sq-list-msg").textContent = "تعذر تحميل الاقتباسات: " + (err.code || err.message);
    }
  }
  $("#sq-list-search").addEventListener("input", renderQuotesList);
  loadQuotesList();

  /* مدة التدوير: settings/quotes.rotationSeconds (الافتراضي 120 كالمتجر حالياً) */
  getDoc(doc(db, "settings", "quotes")).then((snap) => {
    const v = Number(snap.data()?.rotationSeconds);
    if (Number.isFinite(v) && v >= 10 && v <= 3600) $("#sq-rotation").value = String(Math.round(v));
  }).catch(() => {});
  $("#sq-rotation-save").onclick = (e) => runButtonAction(e.currentTarget, async () => {
    const seconds = Math.round(Number($("#sq-rotation").value));
    if (!Number.isFinite(seconds) || seconds < 10 || seconds > 3600) {
      $("#sq-rotation-msg").textContent = "مدة التدوير بين 10 و3600 ثانية.";
      showToast("مدة التدوير بين 10 و3600 ثانية.", "warning");
      return false;
    }
    try {
      await setDoc(doc(db, "settings", "quotes"),
        { rotationSeconds: seconds, updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.email || "" },
        { merge: true });
      $("#sq-rotation-msg").textContent = "تم حفظ مدة تدوير الاقتباسات.";
      showToast("تم حفظ مدة تدوير الاقتباسات.", "success");
      return true;
    } catch (err) {
      $("#sq-rotation-msg").textContent = "تعذر حفظ مدة التدوير: " + (err.code || err.message);
      showToast("تعذر حفظ مدة التدوير: " + (err.code || err.message), "danger");
      return false;
    }
  }, { loadingText: "جارٍ الحفظ...", doneText: "تم الحفظ" });

  /* الاستيراد الجماعي: معاينة ثم تأكيد، وتخطي المكرر مقابل القائم وداخل الدفعة */
  const parseImportOrReport = () => {
    try {
      const parsed = parseQuotesImport($("#sq-import-text").value);
      const existing = new Set(quotesCache.map(quoteKey));
      const fresh = parsed.quotes.filter((q) => !existing.has(quoteKey(q)));
      return { ...parsed, fresh, existingDuplicates: parsed.quotes.length - fresh.length };
    } catch (err) {
      $("#sq-import-msg").textContent = "تعذر قراءة الاستيراد: " + (err.message || err);
      return null;
    }
  };
  $("#sq-import-preview").onclick = () => {
    const r = parseImportOrReport();
    if (!r) return;
    $("#sq-import-msg").textContent =
      `${r.fresh.length} اقتباس جاهز للاستيراد · ${r.duplicates + r.existingDuplicates} مكرر سيُتخطى · ${r.invalid} سطر غير صالح سيُتخطى`;
  };
  $("#sq-import").onclick = async (e) => {
    const r = parseImportOrReport();
    if (!r) return;
    if (!r.fresh.length) {
      $("#sq-import-msg").textContent = "لا توجد اقتباسات صالحة للاستيراد.";
      showToast("لا توجد اقتباسات صالحة للاستيراد.", "warning");
      return;
    }
    const ok = await confirmAction({
      title: "استيراد الاقتباسات",
      message: `هل أنت متأكد من استيراد هذه الاقتباسات؟ (${r.fresh.length})`,
      confirmText: "نعم، استيراد", cancelText: "تراجع"
    });
    if (!ok) return;
    runButtonAction(e.currentTarget, async () => {
      try {
        for (let i = 0; i < r.fresh.length; i += 400) {
          const batch = writeBatch(db);
          for (const q of r.fresh.slice(i, i + 400)) {
            batch.set(doc(collection(db, "author_quotes")), {
              ...q, verified: true, published: true, kind: "مقتطف كاتب",
              createdAt: serverTimestamp(), createdBy: auth.currentUser?.email || ""
            });
          }
          await batch.commit();
        }
        $("#sq-import-msg").textContent = "تم استيراد الاقتباسات.";
        $("#sq-import-text").value = "";
        showToast("تم استيراد الاقتباسات.", "success");
        await loadQuotesList();
        return true;
      } catch (err) {
        $("#sq-import-msg").textContent = "تعذر استيراد الاقتباسات: " + (err.code || err.message);
        showToast("تعذر استيراد الاقتباسات: " + (err.code || err.message), "danger");
        return false;
      }
    }, { loadingText: "جارٍ الاستيراد...", doneText: "تم" });
  };
  $("#sq-publish").onclick = async (e) => {
    const btn = e.currentTarget;
    const fields = readQuoteForm();
    const { author, text } = fields;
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
    if (editingQuoteId) {
      const id = editingQuoteId;
      await runButtonAction(btn, async () => {
        try {
          await updateDoc(doc(db, "author_quotes", id), {
            ...fields, verified: true,
            updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.email || ""
          });
          $("#sq-msg").textContent = "تم حفظ تعديل الاقتباس.";
          showToast("تم حفظ تعديل الاقتباس.", "success");
          setEditing(null); fillQuoteForm(null);
          await loadQuotesList();
          return true;
        } catch (err) {
          $("#sq-msg").textContent = "تعذر حفظ تعديل الاقتباس: " + (err.code || err.message);
          showToast("تعذر حفظ تعديل الاقتباس: " + (err.code || err.message), "danger");
          return false;
        }
      }, { loadingText: "جارٍ الحفظ...", doneText: "تم الحفظ" });
      if (!editingQuoteId) btn.textContent = "نشر المقتطف"; // runButtonAction يعيد نص ما قبل الحفظ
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
        const docFields = Object.fromEntries(Object.entries(fields)
          .filter(([, v]) => (Array.isArray(v) ? v.length : v)));
        await addDoc(collection(db, "author_quotes"), {
          ...docFields, verified: true, published: true, kind: "مقتطف كاتب",
          createdAt: serverTimestamp(), createdBy: auth.currentUser?.email || ""
        });
        $("#sq-msg").textContent = "نُشر المقتطف وسيظهر في العبارات المتداولة.";
        fillQuoteForm(null);
        $("#sq-verified").checked = true;
        showToast("نُشر المقتطف بنجاح.", "success");
        await loadQuotesList();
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
