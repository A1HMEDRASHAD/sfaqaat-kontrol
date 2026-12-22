import {
  fetchAppNotificationStatus, fetchAppNotificationLog,
  sendAppBroadcast, notifyNewBookViaBridge, uploadToBridge
} from "../core/bridge-client.js";
import {
  APP_NOTIFICATIONS_FLAG, validateBroadcast, buildBroadcastPayload,
  shouldNotifyNewBook, buildNewBookPayload, normalizeFcmStatus,
  normalizeAppLog, normalizeSendResult, appSendStatusMeta,
  normalizeAppImageUrl
} from "../core/app-notifications.js";
import { can, logAudit } from "../core/permissions.js";
import { flag, kontrolFeatureVisible, hiddenFeatureBanner } from "../core/features.js";
import {
  refreshIcons, escapeHtml, safeUrl, showToast, confirmAction, formatDateArabic
} from "../core/ui.js";

/**
 * وحدة إشعارات تطبيق SAAD — في «النظام»، لمن مُنح app.notify
 * صراحةً أو المطور وحدهما (ليست من افتراضي إدارة الدار).
 * إرسال عام لكل مستخدمي التطبيق بصورة ورابط، وحالة FCM، وسجل إرسال،
 * كلها عبر الجسر (FCM خادمي؛ لا مفتاح في المتصفح) وبصدق حالة:
 * «في الطابور» لا تُعرض مرسلة أبداً.
 */

let state = {
  status: null, statusError: "",
  log: [], logError: "", logSearch: "",
  draft: { title: "", body: "", imageUrl: "", url: "" },
  idempotencyKey: "",
  sending: false, uploading: false,
  lastResult: null
};

export async function render(container, ctx = {}) {
  if (!can("app.notify") || !kontrolFeatureVisible(APP_NOTIFICATIONS_FLAG)) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i>
      <p>إشعارات تطبيق SAAD لمن مُنح صلاحية app.notify صراحةً أو المطور فقط.</p></div>`;
    refreshIcons(container);
    return;
  }
  await loadAll();
  renderMain(container, ctx);
}

async function loadAll() {
  const [statusRes, logRes] = await Promise.allSettled([
    fetchAppNotificationStatus(),
    fetchAppNotificationLog(100)
  ]);
  if (statusRes.status === "fulfilled") {
    state.status = normalizeFcmStatus(statusRes.value);
    state.statusError = "";
  } else {
    state.status = null;
    state.statusError = statusRes.reason?.message || "تعذرت قراءة حالة FCM من الجسر.";
  }
  if (logRes.status === "fulfilled") {
    state.log = normalizeAppLog(logRes.value);
    state.logError = "";
  } else {
    state.log = [];
    state.logError = logRes.reason?.message || "تعذرت قراءة سجل الإرسال من الجسر.";
  }
}

function statusTiles() {
  if (state.statusError) {
    return `<div class="alert-box alert-warning" style="margin-bottom:12px;">
      حالة FCM غير متاحة الآن: ${escapeHtml(state.statusError)}
      قد يعني هذا أن نقطة الجسر لم تُنشر بعد؛ لا يُدّعى إرسال قبل تأكيد الجسر.</div>`;
  }
  const s = state.status || {};
  const configured = s.configured === true
    ? `<span class="badge badge-success">مهيأ للإرسال</span>`
    : s.configured === false
      ? `<span class="badge badge-danger">غير مهيأ في الجسر</span>`
      : `<span class="badge badge-neutral">الجسر لم يصرّح</span>`;
  return `
    <div class="stat-grid">
      <div class="info-tile"><small>حالة FCM</small><strong>${configured}</strong></div>
      <div class="info-tile"><small>أجهزة/مشتركون</small><strong>${s.devices === null || s.devices === undefined ? "—" : s.devices.toLocaleString("en-US")}</strong></div>
      <div class="info-tile"><small>الموضوع (Topic)</small><strong dir="ltr">${escapeHtml(s.topic || "—")}</strong></div>
      <div class="info-tile"><small>آخر إرسال</small><strong>${s.lastSentAt ? formatDateArabic(s.lastSentAt) : "—"}</strong></div>
    </div>
    ${s.configured === false ? `<div class="alert-box alert-warning" style="margin-bottom:12px;">
      FCM غير مهيأ في بيئة الجسر بعد؛ الإرسال سيُحفظ/يُرفض بحسب رد الجسر ولن يصل التطبيق حتى تكتمل التهيئة.
      ${s.message ? escapeHtml(s.message) : ""}</div>` : ""}
  `;
}

function previewHtml() {
  const d = state.draft;
  const img = safeUrl(normalizeAppImageUrl(d.imageUrl));
  return `
    <div class="glass-card section-card" style="max-width:420px;">
      <small class="text-muted">معاينة كما تصل التطبيق</small>
      ${img ? `<img src="${escapeHtml(img)}" alt="" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:var(--r-media,12px);margin:8px 0;" />` : ""}
      <strong>${escapeHtml(d.title.trim() || "عنوان الإشعار")}</strong>
      <p class="text-muted" style="white-space:pre-wrap;">${escapeHtml(d.body.trim() || "نص الإشعار يظهر هنا...")}</p>
      ${d.url.trim() ? `<small dir="ltr">${escapeHtml(d.url.trim())}</small>` : ""}
    </div>`;
}

function filteredLog() {
  const q = state.logSearch.trim().toLowerCase();
  if (!q) return state.log;
  return state.log.filter((e) =>
    `${e.title} ${e.body} ${e.status} ${e.actorEmail} ${e.kind}`.toLowerCase().includes(q));
}

function logHtml() {
  if (state.logError) {
    return `<div class="alert-box alert-warning">سجل الإرسال غير متاح الآن: ${escapeHtml(state.logError)}</div>`;
  }
  const rows = filteredLog();
  if (rows.length === 0) {
    return `<p class="text-muted">${state.log.length ? "لا نتائج مطابقة في السجل." : "لا إشعارات مرسلة بعد في السجل."}</p>`;
  }
  return `<div class="data-table-wrap"><table class="data-table data-table-responsive">
    <thead><tr><th>التاريخ</th><th>الإشعار</th><th>النوع</th><th>الحالة</th><th>وصل/فشل</th><th>بواسطة</th></tr></thead>
    <tbody>${rows.map((e) => {
      const meta = appSendStatusMeta(e.status);
      return `<tr>
        <td data-label="التاريخ">${e.createdAt ? formatDateArabic(e.createdAt) : "—"}</td>
        <td class="cell-primary" data-label="الإشعار">${safeUrl(e.imageUrl) ? `<img src="${escapeHtml(safeUrl(e.imageUrl))}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:10px;vertical-align:middle;margin-inline-end:6px;" />` : ""}
          <strong>${escapeHtml(e.title)}</strong><br><small class="text-muted">${escapeHtml(e.body)}</small>
          ${e.url ? `<br><small dir="ltr">${escapeHtml(e.url)}</small>` : ""}
          ${e.error ? `<br><small style="color:var(--danger);">${escapeHtml(e.error)}</small>` : ""}</td>
        <td data-label="النوع">${e.kind === "new_book" ? "كتاب جديد" : "عام"}</td>
        <td data-label="الحالة"><span class="badge ${meta.cls}">${escapeHtml(meta.label)}</span></td>
        <td data-label="وصل/فشل">${e.sentCount === null ? "—" : e.sentCount.toLocaleString("en-US")} / ${e.failedCount === null ? "—" : e.failedCount.toLocaleString("en-US")}</td>
        <td class="cell-wide" data-label="بواسطة">${escapeHtml(e.actorEmail || "—")}</td>
      </tr>`;
    }).join("")}</tbody></table></div>`;
}

function renderMain(container, ctx) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.(
    `<button type="button" class="btn btn-ghost btn-sm" id="btn-appn-refresh"><i data-lucide="refresh-cw"></i><span>تحديث</span></button>`
  );
  const d = state.draft;
  const r = state.lastResult;
  container.innerHTML = `
    ${hiddenFeatureBanner(APP_NOTIFICATIONS_FLAG)}
    ${statusTiles()}
    ${r ? `<div class="alert-box ${r.status === "sent" ? "alert-success" : r.status === "failed" ? "alert-danger" : "alert-warning"}" style="margin-bottom:12px;">
      آخر إرسال: ${escapeHtml(appSendStatusMeta(r.status).label)}
      ${r.sentCount !== null ? `• وصل ${r.sentCount.toLocaleString("en-US")}` : ""}
      ${r.failedCount !== null ? `• فشل ${r.failedCount.toLocaleString("en-US")}` : ""}
      ${r.message ? `• ${escapeHtml(r.message)}` : ""}</div>` : ""}
    <section class="glass-card section-card" style="margin-bottom:14px;">
      <h3 class="section-title"><i data-lucide="bell-ring"></i><span>إشعار عام لكل مستخدمي SAAD</span></h3>
      <div class="form-grid">
        <div class="form-group full-span">
          <label class="form-label">العنوان *</label>
          <input type="text" id="appn-title" class="form-control" maxlength="120"
            value="${escapeHtml(d.title)}" placeholder="مثال: إصدار جديد وصل SAAD" />
        </div>
        <div class="form-group full-span">
          <label class="form-label">النص *</label>
          <textarea id="appn-body" class="form-control" rows="3" maxlength="500"
            placeholder="اكتب نص الإشعار كما سيقرأه المستخدم...">${escapeHtml(d.body)}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">صورة الإشعار (اختياري)</label>
          <input type="file" id="appn-image-file" accept="image/*" class="form-control" />
          <small class="form-hint" id="appn-image-st">${state.uploading ? "جاري رفع الصورة..." : "ارفع صورة أو الصق رابط https بالأسفل."}</small>
        </div>
        <div class="form-group">
          <label class="form-label">رابط الصورة https (اختياري)</label>
          <input type="url" id="appn-image-url" class="form-control ltr-text" dir="ltr"
            value="${escapeHtml(d.imageUrl)}" placeholder="https://..." />
        </div>
        <div class="form-group full-span">
          <label class="form-label">رابط يفتحه الإشعار (اختياري)</label>
          <input type="text" id="appn-url" class="form-control ltr-text" dir="ltr"
            value="${escapeHtml(d.url)}" placeholder="https://safaqatkitabiya.com/... أو /book/..." />
        </div>
      </div>
      <div id="appn-preview" style="margin:12px 0;">${previewHtml()}</div>
      <button type="button" class="btn btn-primary" id="btn-appn-send" ${state.sending ? "disabled" : ""}>
        <i data-lucide="send"></i><span>${state.sending ? "جاري الإرسال..." : "إرسال لكل مستخدمي التطبيق"}</span>
      </button>
    </section>
    <section class="glass-card section-card">
      <h3 class="section-title" style="margin-bottom:10px;"><i data-lucide="history"></i><span>سجل الإرسال (${state.log.length})</span></h3>
      <div class="form-group" style="margin-bottom:12px;">
        <input type="search" id="appn-log-search" class="form-control"
          placeholder="ابحث في السجل بالعنوان أو الحالة أو المرسل..." value="${escapeHtml(state.logSearch)}" />
      </div>
      <div id="appn-log">${logHtml()}</div>
    </section>
  `;
  bindMain(container, ctx);
  refreshIcons(container);
}

function bindMain(container, ctx) {
  const syncDraft = () => {
    state.draft = {
      title: container.querySelector("#appn-title")?.value || "",
      body: container.querySelector("#appn-body")?.value || "",
      imageUrl: container.querySelector("#appn-image-url")?.value || "",
      url: container.querySelector("#appn-url")?.value || ""
    };
    // أي تعديل بعد محاولة إرسال = إشعار جديد بمفتاح عدم تكرار جديد
    state.idempotencyKey = "";
    const preview = container.querySelector("#appn-preview");
    if (preview) preview.innerHTML = previewHtml();
  };
  ["#appn-title", "#appn-body", "#appn-image-url", "#appn-url"].forEach((sel) => {
    container.querySelector(sel)?.addEventListener("input", syncDraft);
  });

  container.querySelector("#appn-image-file")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    state.uploading = true;
    const st = container.querySelector("#appn-image-st");
    if (st) st.textContent = "جاري رفع الصورة...";
    try {
      const res = await uploadToBridge(file, "public/app-notifications");
      const urlInput = container.querySelector("#appn-image-url");
      if (urlInput) urlInput.value = safeUrl(res.url);
      syncDraft();
      if (st) st.textContent = "رُفعت الصورة وستُرفق بالإشعار.";
    } catch (err) {
      if (st) st.textContent = err?.message || "تعذر رفع الصورة.";
      showToast(err?.message || "تعذر رفع الصورة.", "danger");
    } finally {
      state.uploading = false;
    }
  });

  document.getElementById("btn-appn-refresh")?.addEventListener("click", async () => {
    await loadAll();
    renderMain(container, ctx);
  });

  container.querySelector("#appn-log-search")?.addEventListener("input", (e) => {
    state.logSearch = e.target.value;
    const logEl = container.querySelector("#appn-log");
    if (logEl) { logEl.innerHTML = logHtml(); refreshIcons(logEl); }
  });

  container.querySelector("#btn-appn-send")?.addEventListener("click", async () => {
    if (state.sending) return;
    syncDraft();
    const errors = validateBroadcast(state.draft);
    if (errors.length) return showToast(errors[0], "warning");
    const ok = await confirmAction({
      title: "إرسال إشعار عام",
      message: `سيصل هذا الإشعار إلى كل مستخدمي تطبيق SAAD: «${state.draft.title.trim()}». لا يمكن سحبه بعد الإرسال. متابعة؟`,
      confirmText: "نعم، أرسل للجميع"
    });
    if (!ok) return;
    state.sending = true;
    renderMain(container, ctx);
    try {
      if (!state.idempotencyKey) {
        state.idempotencyKey = `app-broadcast-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      const raw = await sendAppBroadcast(buildBroadcastPayload(state.draft, state.idempotencyKey));
      const result = normalizeSendResult(raw);
      state.lastResult = result;
      await logAudit("app_broadcast", "app_notification", result.logId,
        `إشعار SAAD عام «${state.draft.title.trim()}» (${result.status})`);
      if (result.status === "sent") {
        showToast("أُرسل الإشعار لكل مستخدمي التطبيق.", "success");
        state.draft = { title: "", body: "", imageUrl: "", url: "" };
        state.idempotencyKey = "";
      } else if (result.status === "failed") {
        showToast("فشل إرسال الإشعار؛ راجع السجل وحالة FCM.", "danger");
      } else {
        showToast(`الإشعار ${appSendStatusMeta(result.status).label}؛ لم يُدّعَ وصوله بعد.`, "warning");
      }
    } catch (err) {
      state.lastResult = { status: "failed", sentCount: null, failedCount: null, message: err?.message || "" };
      showToast(err?.message || "تعذر إرسال الإشعار عبر الجسر.", "danger");
    } finally {
      state.sending = false;
      await loadAll().catch(() => {});
      renderMain(container, ctx);
    }
  });
}

/**
 * إشعار تلقائي عند نشر كتاب جديد أو تحويله لمنشور (لا إكسسوارات أبداً).
 * لا يرمي أبداً ولا يعطّل حفظ الكتاب؛ يعيد {attempted, ok, status, error}
 * حتى يُعلم المستدعي المستخدم بصدق إن فشل الإشعار وحده.
 * لا يُشترط app.notify هنا: ناشر الكتاب قد لا يملكها، والجسر يفرض
 * صلاحية نقطة new-book خادمياً بحسب عقده.
 */
export async function notifyNewBookPublished(book, { isNew = false, wasPublished = false } = {}) {
  try {
    if (!book?.id) return { attempted: false, ok: false, status: "skipped", error: "no_book" };
    if (!shouldNotifyNewBook({
      isNew, wasPublished, isPublished: book.published !== false, kind: "book"
    })) return { attempted: false, ok: false, status: "skipped", error: "" };
    if (!flag(APP_NOTIFICATIONS_FLAG)) {
      return { attempted: false, ok: false, status: "skipped", error: "feature_off" };
    }
    // مهلة قصوى حتى لا يعلّق نشر الكتاب على جسر بطيء؛ النتيجة عندها غير مؤكدة بصدق
    const raw = await Promise.race([
      notifyNewBookViaBridge(buildNewBookPayload(book)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("انتهت مهلة إشعار SAAD (10 ثوانٍ) دون تأكيد الجسر.")), 10000))
    ]);
    const result = normalizeSendResult(raw);
    await logAudit("app_new_book_notify", "book", book.id,
      `إشعار SAAD بكتاب «${book.title || ""}» (${result.status})`).catch(() => {});
    return {
      attempted: true,
      ok: result.status !== "failed",
      status: result.status,
      logId: result.logId,
      error: ""
    };
  } catch (err) {
    return { attempted: true, ok: false, status: "failed", error: err?.message || "bridge_error" };
  }
}
