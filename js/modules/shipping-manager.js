import { can, isDeveloper, logAudit } from "../core/permissions.js";
import { flag, hiddenFeatureBanner } from "../core/features.js";
import { fetchAdminShipping, saveAdminShipping, testAdminShipping } from "../core/bridge-client.js";
import {
  mergeSeedZones, normalizeZone, filterZones, applyBulk, validateZone,
  isConfigured, zoneStats
} from "../core/shipping-zones.js";
import { searchZones, groupZones, zoneLabel } from "../core/zone-search.js";
import { refreshIcons, escapeHtml, showToast, confirmAction, openModal, closeModal } from "../core/ui.js";

/* إعدادات الشحن للإدارة: مصر بمحافظاتها ومدنها والدول العربية بمناطقها
 * مزروعة جاهزة بأسعار غير مضبوطة (null) ومطفأة حتى تدخلها الإدارة.
 * الحفظ كاملاً عبر الجسر PUT /admin/shipping؛ الاختبار POST
 * /admin/shipping/test معاينة عنوان فقط، لا إرسال لأي عميل. */

let zones = [];
let general = { price: null, freeAbove: null, perItem: 0, perKg: 0, enabled: false, configured: false, includeEgypt: false };
let loaded = false;
let loadError = "";
let filters = { q: "", country: "", region: "", state: "" };
let selected = new Set();
let page = 0;
const PAGE_SIZE = 60;

const canView = () => isDeveloper() || can("settings.shipping_view") || can("settings.shipping");
const canEdit = () => can("settings.shipping");
const canDelete = () => can("settings.shipping");
const canTest = () => can("settings.shipping");

export async function render(container, ctx = {}) {
  if (!canView()) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>مناطق الشحن تحتاج صلاحية «عرض مناطق وأسعار الشحن» (settings.shipping_view).</p></div>`;
    refreshIcons(container);
    return;
  }
  if (!flag("kontrol.shipping") && !isDeveloper()) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="truck"></i><p>وحدة الشحن مخفية حالياً بمفتاح الميزة.</p></div>`;
    refreshIcons(container);
    return;
  }
  container.innerHTML = `<div class="glass-card empty-state"><span class="btn-spinner"></span><p>جاري تحميل مناطق الشحن من الجسر…</p></div>`;
  try {
    const data = await fetchAdminShipping();
    zones = mergeSeedZones(data?.zones || data?.shipping?.zones || []);
    if (data?.general) general = { ...general, ...data.general, price: data.general.configured ? data.general.price : null };
    loaded = true; loadError = "";
  } catch (err) {
    // الجسر لم يجهز بعد أو تعذر: اعرض البذرة محلياً بصدق، والحفظ سيعيد المحاولة
    zones = mergeSeedZones([]);
    loaded = false;
    loadError = err?.message || "تعذر قراءة مناطق الشحن من الجسر.";
  }
  selected = new Set(); page = 0;
  paint(container, ctx);
}

function paint(container, ctx) {
  const stats = zoneStats(zones);
  const filtered = filterZones(zones, filters);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  page = Math.min(page, pages - 1);
  const rows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const regions = [...new Set(zones.filter((z) => !filters.country || z.country === filters.country)
    .map((z) => z.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
  const selCount = selected.size;

  container.innerHTML = `
    ${hiddenFeatureBanner("kontrol.shipping")}
    ${loadError ? `<div class="alert-box alert-danger" style="margin-bottom:12px;">
      تعذر قراءة المحفوظ من الجسر (${escapeHtml(loadError)}). المعروض الآن المناطق المزروعة للمعاينة فقط،
      <strong>وتم إيقاف الحفظ والتعديل مؤقتاً لحماية أسعارك ومناطقك المحفوظة من المسح.</strong>
      <button type="button" class="btn btn-ghost btn-sm" id="ship-reload"><i data-lucide="refresh-cw"></i><span>إعادة التحميل</span></button>
    </div>` : ""}
    <section class="glass-card section-card" style="margin-bottom:14px;">
      <h3 class="section-title" style="margin-bottom:10px;"><i data-lucide="truck"></i><span>مناطق وأسعار الشحن</span></h3>
      <p class="form-hint" style="margin-bottom:12px;">
        كل محافظات مصر بمدنها الرئيسة وكل الدول العربية بمناطقها مزروعة جاهزة.
        المناطق للسعر فقط لا قيد على الطلب: العميل يطلب من أي منطقة في العالم
        حتى لو غير مضبوطة أو ممنوعة أو مخفية، ويُؤكَّد سعر الشحن معه لاحقاً.
        السعر «غير مضبوط» يعني أن الإدارة لم تدخله بعد (الصفر المدخل صراحةً = شحن مجاني مقصود).
        تفعيل/إخفاء المناطق أي وقت من إعدادات الميزات (مناطق الشحن) دون حذف أي منطقة.
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
        <span class="badge badge-neutral">المناطق: ${stats.total}</span>
        <span class="badge badge-success">مضبوطة السعر: ${stats.configured}</span>
        <span class="badge badge-warning">غير مضبوطة: ${stats.unconfigured}</span>
        <span class="badge badge-info">مفعّلة: ${stats.enabled}</span>
        <span class="badge badge-danger">ممنوعة: ${stats.blocked}</span>
        <span class="badge badge-neutral">الدول: ${stats.countries.length}</span>
      </div>
      <div class="form-grid">
        <div class="form-group" style="grid-column:span 2;">
          <label class="form-label" for="ship-q"><i data-lucide="search"></i><span>ابحث عن منطقة</span></label>
          <div class="zone-search" data-zone-search="ship-q">
            <div class="zone-search-input-wrap"><i data-lucide="search"></i>
              <input id="ship-q" class="form-control zone-search-input" type="search" role="combobox" aria-expanded="false" aria-controls="ship-q-list" aria-autocomplete="list" autocomplete="off" placeholder="اكتب مدينة أو محافظة أو بلداً…" value="${escapeHtml(filters.q)}" />
              <button type="button" class="zone-search-clear" data-zone-clear aria-label="مسح البحث">×</button>
            </div>
            <div id="ship-q-list" class="zone-search-list hidden" role="listbox"></div>
          </div>
          ${filters.country || filters.region ? `<div class="zone-search-selected"><i data-lucide="map-pin"></i><span>${escapeHtml([filters.country, filters.region].filter(Boolean).join(" — "))}</span></div>` : ""}
        </div>
        <div class="form-group">
          <label class="form-label" for="ship-state"><span>الحالة</span></label>
          <select id="ship-state" class="form-control">
            ${[["", "الكل"], ["configured", "مضبوطة السعر"], ["unconfigured", "غير مضبوطة"], ["enabled", "مفعّلة"], ["blocked", "ممنوعة"]]
              .map(([v, l]) => `<option value="${v}" ${v === filters.state ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        ${canEdit() ? `<button type="button" class="btn btn-primary btn-sm" id="ship-add" ${loaded ? "" : "disabled"}><i data-lucide="plus"></i><span>إضافة منطقة</span></button>` : ""}
        ${canTest() ? `<button type="button" class="btn btn-ghost btn-sm" id="ship-test-open"><i data-lucide="flask-conical"></i><span>معاينة واختبار عنوان</span></button>` : ""}
        <span class="form-hint" style="align-self:center;">المعروض ${filtered.length} من ${stats.total} — صفحة ${page + 1}/${pages}</span>
        <button type="button" class="btn btn-ghost btn-sm" id="ship-prev" ${page === 0 ? "disabled" : ""}><i data-lucide="chevron-right"></i><span>السابق</span></button>
        <button type="button" class="btn btn-ghost btn-sm" id="ship-next" ${page >= pages - 1 ? "disabled" : ""}><span>التالي</span><i data-lucide="chevron-left"></i></button>
      </div>
    </section>


    ${canEdit() ? `<section class="glass-card section-card" style="margin-bottom:14px;">
      <h3 class="section-title" style="margin-bottom:10px;"><i data-lucide="globe"></i><span>سعر التوصيل العام الذكي</span></h3>
      <p class="form-hint" style="margin-bottom:12px;">الأولوية: سعر المنطقة المحددة، ثم سعر البلد، ثم هذا السعر العام (خارج مصر، ويمكن شمول مصر). بلا سعر عام يمر الطلب ويُبلَّغ العميل قبل موافقته ودفعه.</p>
      <div class="form-grid">
        <div class="form-group"><label class="form-label" for="gen-price"><span>السعر العام</span></label>
          <input id="gen-price" class="form-control" type="number" min="0" step="0.01" placeholder="فارغ = غير مضبوط" value="${general.price ?? ""}" /></div>
        <div class="form-group"><label class="form-label" for="gen-free"><span>شحن مجاني فوق</span></label>
          <input id="gen-free" class="form-control" type="number" min="0" step="0.01" value="${general.freeAbove ?? ""}" /></div>
        <div class="form-group"><label class="form-label" for="gen-enabled"><span>التفعيل</span></label>
          <select id="gen-enabled" class="form-control"><option value="0" ${general.enabled ? "" : "selected"}>موقوف</option><option value="1" ${general.enabled ? "selected" : ""}>مفعّل</option></select></div>
        <div class="form-group"><label class="form-label" for="gen-egypt"><span>يشمل مصر؟</span></label>
          <select id="gen-egypt" class="form-control"><option value="0" ${general.includeEgypt ? "" : "selected"}>خارج مصر فقط</option><option value="1" ${general.includeEgypt ? "selected" : ""}>يشمل مصر</option></select></div>
      </div>
      <div style="margin-top:12px;"><button type="button" class="btn btn-primary btn-sm" id="gen-save" ${loaded ? "" : "disabled"}><i data-lucide="save"></i><span>حفظ السعر العام</span></button></div>
    </section>` : ""}
    ${canEdit() ? `
    <section class="glass-card section-card" style="margin-bottom:14px;">
      <h3 class="section-title" style="margin-bottom:10px;"><i data-lucide="layers"></i><span>تحرير جماعي ونسخ سعر (${selCount} مختارة)</span></h3>
      <div class="form-grid">
        <div class="form-group"><label class="form-label" for="bulk-price"><span>السعر</span></label>
          <input id="bulk-price" class="form-control" type="number" min="0" step="0.01" placeholder="اتركه فارغاً لعدم تغييره" /></div>
        <div class="form-group"><label class="form-label" for="bulk-free"><span>شحن مجاني فوق</span></label>
          <input id="bulk-free" class="form-control" type="number" min="0" step="0.01" placeholder="فارغ = بلا تغيير" /></div>
        <div class="form-group"><label class="form-label" for="bulk-eta-min"><span>مدة من (يوم)</span></label>
          <input id="bulk-eta-min" class="form-control" type="number" min="0" step="1" /></div>
        <div class="form-group"><label class="form-label" for="bulk-eta-max"><span>مدة إلى (يوم)</span></label>
          <input id="bulk-eta-max" class="form-control" type="number" min="0" step="1" /></div>
        <div class="form-group"><label class="form-label" for="bulk-enabled"><span>التفعيل</span></label>
          <select id="bulk-enabled" class="form-control"><option value="">بلا تغيير</option><option value="1">تفعيل</option><option value="0">إيقاف</option></select></div>
        <div class="form-group"><label class="form-label" for="bulk-blocked"><span>المنع</span></label>
          <select id="bulk-blocked" class="form-control"><option value="">بلا تغيير</option><option value="1">منع الشحن</option><option value="0">رفع المنع</option></select></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        <button type="button" class="btn btn-ghost btn-sm" id="ship-select-page"><i data-lucide="check-square"></i><span>اختيار المعروض</span></button>
        <button type="button" class="btn btn-ghost btn-sm" id="ship-select-filtered"><i data-lucide="list-checks"></i><span>اختيار كل المفلتر (${filtered.length})</span></button>
        <button type="button" class="btn btn-ghost btn-sm" id="ship-clear-sel"><span>إلغاء الاختيار</span></button>
        <button type="button" class="btn btn-primary btn-sm" id="ship-bulk-apply" ${(selCount && loaded) ? "" : "disabled"}>
          <i data-lucide="copy"></i><span>تطبيق على المختارة وحفظ</span></button>
      </div>
    </section>` : ""}

    <section class="glass-card section-card">
      <div class="data-table-wrap">
        <table class="data-table data-table-responsive">
          <thead><tr>
            <th>تحديد</th><th>المنطقة</th><th>السعر</th><th>المدة</th><th>الحالة</th><th>إجراءات</th>
          </tr></thead>
          <tbody>
          ${rows.map((z) => {
            const hasActions = canEdit() || canDelete();
            return `
            <tr>
              <td class="${canEdit() ? "cell-check" : "cell-actions is-empty"}" data-label="تحديد">${canEdit() ? `<input type="checkbox" data-ship-sel="${escapeHtml(z.id)}" ${selected.has(z.id) ? "checked" : ""} aria-label="اختيار ${escapeHtml(z.name)}" />` : ""}</td>
              <td class="cell-primary" data-label="المنطقة"><strong>${escapeHtml(z.city || z.region)}</strong>
                <br /><small class="text-muted">${escapeHtml([z.country, z.region].filter(Boolean).join(" — "))}${z.note ? ` • ${escapeHtml(z.note)}` : ""}</small></td>
              <td data-label="السعر">${isConfigured(z)
                ? `<strong class="tabular-nums">${z.price}</strong>${z.freeAbove !== null ? `<br /><small class="text-muted">مجاني فوق ${z.freeAbove}</small>` : ""}`
                : `<span class="badge badge-warning">غير مضبوط</span>`}</td>
              <td data-label="المدة">${z.etaDaysMin !== null || z.etaDaysMax !== null
                ? `${z.etaDaysMin ?? "؟"}–${z.etaDaysMax ?? "؟"} يوم` : `<small class="text-muted">غير مضبوطة</small>`}</td>
              <td data-label="الحالة">${z.blocked ? `<span class="badge badge-danger">ممنوعة</span>`
                : z.enabled ? `<span class="badge badge-success">مفعّلة</span>`
                : `<span class="badge badge-neutral">موقوفة</span>`}</td>
              <td class="cell-actions${hasActions ? "" : " is-empty"}" data-label="إجراءات"><div class="table-actions is-wrap">
                ${canEdit() ? `<button type="button" class="btn btn-ghost btn-sm" data-ship-edit="${escapeHtml(z.id)}" ${loaded ? "" : "disabled"}><i data-lucide="pencil"></i><span>تعديل</span></button>
                <button type="button" class="btn btn-ghost btn-sm" data-ship-toggle="${escapeHtml(z.id)}" ${loaded ? "" : "disabled"}>${z.enabled ? "إيقاف" : "تفعيل"}</button>
                <button type="button" class="btn btn-ghost btn-sm" data-ship-block="${escapeHtml(z.id)}" ${loaded ? "" : "disabled"}>${z.blocked ? "رفع المنع" : "منع"}</button>` : ""}
                ${canDelete() ? `<button type="button" class="btn btn-danger btn-sm" data-ship-del="${escapeHtml(z.id)}" ${loaded ? "" : "disabled"}><i data-lucide="trash-2"></i><span>حذف</span></button>` : ""}
              </div></td>
            </tr>`;
          }).join("") || `<tr><td colspan="6" class="table-empty-cell"><div class="empty-state"><p>لا مناطق مطابقة للفلترة.</p></div></td></tr>`}
          </tbody>
        </table>
      </div>
    </section>`;
  bind(container, ctx, filtered);
  refreshIcons(container);
}

async function persist(container, ctx, nextZones, successMsg) {
  if (!canEdit()) {
    showToast("إدارة مناطق الشحن تتطلب صلاحية settings.shipping.", "warning");
    return false;
  }
  if (!loaded) {
    showToast("تم منع الحفظ لأن البيانات المحفوظة لم تُحمَّل من الجسر بعد — أعد التحميل أولاً لحماية مناطقك وأسعارك.", "danger");
    return false;
  }
  const bad = nextZones.map(validateZone).find(Boolean);
  if (bad) { showToast(bad, "warning"); return false; }
  try {
    const saved = await saveAdminShipping(nextZones);
    zones = (Array.isArray(saved?.zones) ? saved.zones : nextZones).map(normalizeZone);
    loaded = true; loadError = "";
    await logAudit("update_shipping_zones", "shipping", "zones",
      `حفظ مناطق الشحن (${nextZones.length} منطقة)`).catch(() => {});
    showToast(successMsg, "success");
    paint(container, ctx);
    return true;
  } catch (err) {
    showToast(err?.message || "تعذر حفظ مناطق الشحن في الجسر؛ لم يتغير شيء.", "danger");
    return false;
  }
}

function zoneFormHtml(z) {
  const v = (k) => z[k] === null || z[k] === undefined ? "" : escapeHtml(String(z[k]));
  const field = (id, label, type = "text", extra = "") => `
    <div class="form-group"><label class="form-label" for="${id}"><span>${label}</span></label>
    <input id="${id}" class="form-control" type="${type}" value="${v(id.replace("zf-", ""))}" ${extra} /></div>`;
  return `<div class="form-grid" id="zf-root">
    ${field("zf-name", "اسم المنطقة")}
    ${field("zf-country", "الدولة *")}
    ${field("zf-region", "المحافظة/المنطقة")}
    ${field("zf-city", "المدينة/المركز")}
    ${field("zf-price", "السعر (فارغ = غير مضبوط)", "number", 'min="0" step="0.01"')}
    ${field("zf-freeAbove", "شحن مجاني فوق مبلغ", "number", 'min="0" step="0.01"')}
    ${field("zf-perItem", "إضافة لكل منتج", "number", 'min="0" step="0.01"')}
    ${field("zf-perKg", "إضافة لكل كيلو", "number", 'min="0" step="0.01"')}
    ${field("zf-etaDaysMin", "مدة التوصيل من (يوم)", "number", 'min="0" step="1"')}
    ${field("zf-etaDaysMax", "مدة التوصيل إلى (يوم)", "number", 'min="0" step="1"')}
    ${field("zf-priority", "الأولوية (الأعلى يكسب عند التطابق)", "number", 'step="1"')}
    <div class="form-group"><label class="form-label" for="zf-note"><span>ملحوظة</span></label>
      <input id="zf-note" class="form-control" value="${v("note")}" /></div>
    <div class="form-group"><label class="perm-check"><input type="checkbox" id="zf-enabled" ${z.enabled ? "checked" : ""} /><span>مفعّلة للعملاء</span></label></div>
    <div class="form-group"><label class="perm-check"><input type="checkbox" id="zf-blocked" ${z.blocked ? "checked" : ""} /><span>سعرها غير معروض (الطلب يمر ويُؤكَّد السعر لاحقاً)</span></label></div>
  </div>`;
}

function openZoneForm(container, ctx, zone) {
  const isNew = !zone;
  const z = zone || normalizeZone({ country: filters.country || "مصر", region: filters.region || "" });
  openModal({
    title: isNew ? "إضافة منطقة شحن" : `تعديل: ${z.name}`, icon: "truck", size: "lg",
    bodyHtml: zoneFormHtml(z),
    footerHtml: `<button type="button" class="btn btn-ghost" id="zf-cancel"><span>إلغاء</span></button>
      <button type="button" class="btn btn-primary" id="zf-save"><i data-lucide="save"></i><span>حفظ في الجسر</span></button>`
  });
  document.getElementById("zf-cancel").onclick = closeModal;
  document.getElementById("zf-save").onclick = async (ev) => {
    const get = (id) => document.getElementById(id)?.value ?? "";
    const next = normalizeZone({
      ...z, name: get("zf-name"), country: get("zf-country"), region: get("zf-region"),
      city: get("zf-city"), price: get("zf-price"), freeAbove: get("zf-freeAbove"),
      perItem: get("zf-perItem"), perKg: get("zf-perKg"),
      etaDaysMin: get("zf-etaDaysMin"), etaDaysMax: get("zf-etaDaysMax"),
      priority: get("zf-priority"), note: get("zf-note"),
      enabled: document.getElementById("zf-enabled").checked,
      blocked: document.getElementById("zf-blocked").checked
    });
    const err = validateZone(next, { requirePlace: true });
    if (err) return showToast(err, "warning");
    ev.currentTarget.disabled = true;
    const nextZones = isNew ? [...zones, next] : zones.map((x) => x.id === next.id ? next : x);
    if (await persist(container, ctx, nextZones, "حُفظت المنطقة في الجسر.")) closeModal();
    else ev.currentTarget.disabled = false;
  };
}

function openTest(container, ctx) {
  openModal({
    title: "معاينة واختبار عنوان شحن", icon: "flask-conical", size: "lg",
    bodyHtml: `<p class="form-hint">معاينة خادمية فقط عبر الجسر: لا طلب ولا إرسال لأي عميل.</p>
      <div class="form-grid">
        <div class="form-group" style="grid-column:1/-1;"><label class="form-label" for="zt-zone"><span>ابحث عن منطقة الاختبار</span></label>
          <div class="zone-search" data-zone-search="zt-zone">
            <div class="zone-search-input-wrap"><i data-lucide="search"></i>
              <input id="zt-zone" class="form-control zone-search-input" type="search" role="combobox" aria-expanded="false" aria-controls="zt-zone-list" aria-autocomplete="list" autocomplete="off" placeholder="اكتب مدينة أو محافظة أو بلداً…" />
              <button type="button" class="zone-search-clear" data-zone-clear aria-label="مسح">×</button>
            </div>
            <div id="zt-zone-list" class="zone-search-list hidden" role="listbox"></div>
          </div>
        </div>
        <div class="form-group"><label class="form-label" for="zt-qty"><span>عدد المنتجات للمعاينة</span></label>
          <input id="zt-qty" class="form-control" type="number" min="1" step="1" value="1" /></div>
      </div>
      <div id="zt-result" style="margin-top:12px;"></div>`,
    footerHtml: `<button type="button" class="btn btn-ghost" id="zt-cancel"><span>إغلاق</span></button>
      <button type="button" class="btn btn-primary" id="zt-go"><i data-lucide="flask-conical"></i><span>اختبار</span></button>`
  });
  let testSel = { country: filters.country || "مصر", region: filters.region || "", city: "" };
  bindZoneCombobox(document, "zt-zone", zones, (z) => {
    testSel = z ? { country: z.country, region: z.region || "", city: z.city || "" } : { country: "", region: "", city: "" };
  });
  refreshIcons(document.getElementById("zt-zone")?.closest(".form-grid"));
  document.getElementById("zt-cancel").onclick = closeModal;
  document.getElementById("zt-go").onclick = async (ev) => {
    const payload = {
      country: testSel.country, region: testSel.region, city: testSel.city,
      items: [{ id: "preview", qty: Math.max(1, Number(document.getElementById("zt-qty").value) || 1) }]
    };
    const box = document.getElementById("zt-result");
    ev.currentTarget.disabled = true;
    box.innerHTML = `<span class="btn-spinner"></span> جاري الاختبار عند الجسر…`;
    try {
      const data = await testAdminShipping(payload);
      const q = data?.quote || data || {};
      box.innerHTML = `<div class="alert-box ${q.blocked || q.available === false ? "alert-warning" : "alert-info"}">
        ${escapeHtml(q.message || (q.price !== undefined && q.price !== null
          ? `الشحن: ${q.price}${q.etaDaysMin !== undefined ? ` — المدة التقديرية ${q.etaDaysMin}–${q.etaDaysMax} يوم` : ""}${q.zone?.name ? ` — المنطقة: ${q.zone.name}` : ""}`
          : "رد الجسر دون سعر؛ المنطقة غالباً غير مضبوطة أو غير مفعّلة."))}
      </div>`;
    } catch (err) {
      box.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err?.message || "تعذر الاختبار عند الجسر.")}</div>`;
    } finally { ev.currentTarget.disabled = false; }
  };
}

function bindZoneCombobox(scope, id, allZones, onPick, onType = null) {
  const wrap = scope.querySelector(`[data-zone-search="${id}"]`);
  const input = wrap?.querySelector(`#${id}`), list = wrap?.querySelector(`#${id}-list`);
  if (!wrap || !input || !list) return;
  let results = [], active = -1, debounce = null;
  const close = () => { list.classList.add("hidden"); input.setAttribute("aria-expanded", "false"); active = -1; };
  const paint = () => {
    const q = input.value.trim();
    results = searchZones(allZones.map((z) => ({ ...z, countryName: z.country })), q, 30);
    if (!q) list.innerHTML = `<div class="zone-search-empty">ابدأ بكتابة اسم مدينة أو محافظة أو بلد، وسنقترح المناطق المطابقة.</div>`;
    else if (!results.length) list.innerHTML = `<div class="zone-search-empty">لا منطقة مطابقة لـ«${escapeHtml(q)}». جرّب بلا همزات.</div>`;
    else {
      let idx = 0;
      list.innerHTML = groupZones(results).map((g) => `
        <div class="zone-search-group">${escapeHtml([g.country, g.region].filter(Boolean).join(" — "))}</div>
        ${g.zones.map((z) => `<button type="button" class="zone-search-option" role="option" id="${id}-opt-${idx}" data-zone-idx="${idx++}" aria-selected="false">
          <i data-lucide="map-pin"></i><span><strong>${escapeHtml(z.city || z.region || z.country)}</strong>
          <small>${escapeHtml(zoneLabel(z))}${z.price === null || z.price === undefined ? " • غير مضبوطة السعر" : ""}</small></span></button>`).join("")}`).join("");
      list.querySelectorAll("[data-zone-idx]").forEach((b) => b.addEventListener("pointerdown", (e) => {
        e.preventDefault(); const z = results[Number(b.dataset.zoneIdx)]; input.value = zoneLabel(z); close(); onPick(z);
      }));
    }
    list.classList.remove("hidden"); input.setAttribute("aria-expanded", "true"); refreshIcons(list);
  };
  input.addEventListener("focus", paint);
  input.addEventListener("input", () => {
    active = -1; paint();
    if (onType) { clearTimeout(debounce); debounce = setTimeout(() => onType(input.value.trim()), 600); }
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return close();
    if (!results.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); paint();
      active = e.key === "ArrowDown" ? Math.min(results.length - 1, active + 1) : Math.max(0, active - 1);
      list.querySelectorAll(".zone-search-option").forEach((o, i) => o.setAttribute("aria-selected", i === active ? "true" : "false"));
      list.querySelector(`#${id}-opt-${active}`)?.scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", `${id}-opt-${active}`);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault(); const z = results[active]; input.value = zoneLabel(z); close(); onPick(z);
    }
  });
  wrap.querySelector("[data-zone-clear]")?.addEventListener("click", () => { input.value = ""; close(); onPick(null); input.focus(); });
  const onOutsidePointerDown = (e) => {
    if (!document.contains(wrap)) {
      document.removeEventListener("pointerdown", onOutsidePointerDown);
      return;
    }
    if (!wrap.contains(e.target)) close();
  };
  document.addEventListener("pointerdown", onOutsidePointerDown);
}
function bind(container, ctx, filtered) {
  const rerender = () => paint(container, ctx);
  container.querySelector("#ship-reload")?.addEventListener("click", () => render(container, ctx));
  bindZoneCombobox(container, "ship-q", zones, async (z) => {
    if (!z) { filters.q = ""; filters.country = ""; filters.region = ""; }
    else { filters.q = z.city || z.region || z.country; filters.country = z.country; filters.region = z.region || ""; }
    page = 0; rerender();
  }, (q) => { filters.q = q; filters.country = ""; filters.region = ""; page = 0; });
  container.querySelector("#ship-state")?.addEventListener("change", (e) => { filters.state = e.target.value; page = 0; rerender(); });
  container.querySelector("#ship-prev")?.addEventListener("click", () => { page--; rerender(); });
  container.querySelector("#ship-next")?.addEventListener("click", () => { page++; rerender(); });
  container.querySelector("#gen-save")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget; if (btn.dataset.busy) return; btn.dataset.busy = "1"; btn.disabled = true;
    const num = (id) => { const v = container.querySelector(id)?.value.trim(); return v === "" || v == null ? null : Number(v); };
    const price = num("#gen-price");
    const next = { ...general, price: price ?? 0, configured: price !== null,
      freeAbove: num("#gen-free"), enabled: container.querySelector("#gen-enabled")?.value === "1" && price !== null,
      includeEgypt: container.querySelector("#gen-egypt")?.value === "1" };
    try { await saveAdminShipping(zones, next); general = { ...next, price };
      await logAudit("update_shipping_general", "shipping", "general", "حفظ سعر التوصيل العام").catch(() => {});
      showToast("حُفظ سعر التوصيل العام.", "success"); paint(container, ctx);
    } catch (err) { showToast(err?.message || "تعذر حفظ السعر العام.", "danger"); btn.disabled = false; delete btn.dataset.busy; }
  });
  container.querySelector("#ship-add")?.addEventListener("click", () => openZoneForm(container, ctx, null));
  container.querySelector("#ship-test-open")?.addEventListener("click", () => openTest(container, ctx));
  container.querySelectorAll("[data-ship-sel]").forEach((box) => box.addEventListener("change", () => {
    box.checked ? selected.add(box.getAttribute("data-ship-sel")) : selected.delete(box.getAttribute("data-ship-sel"));
    rerender();
  }));
  container.querySelector("#ship-select-page")?.addEventListener("click", () => {
    filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).forEach((z) => selected.add(z.id)); rerender();
  });
  container.querySelector("#ship-select-filtered")?.addEventListener("click", () => {
    filtered.forEach((z) => selected.add(z.id)); rerender();
  });
  container.querySelector("#ship-clear-sel")?.addEventListener("click", () => { selected.clear(); rerender(); });
  container.querySelector("#ship-bulk-apply")?.addEventListener("click", async (ev) => {
    const val = (id) => container.querySelector(id)?.value ?? "";
    const patch = {
      price: val("#bulk-price"), freeAbove: val("#bulk-free"),
      etaDaysMin: val("#bulk-eta-min"), etaDaysMax: val("#bulk-eta-max")
    };
    if (val("#bulk-enabled") !== "") patch.enabled = val("#bulk-enabled") === "1";
    if (val("#bulk-blocked") !== "") patch.blocked = val("#bulk-blocked") === "1";
    if (Object.values(patch).every((x) => x === "" || x === undefined))
      return showToast("أدخل قيمة واحدة على الأقل للتحرير الجماعي.", "warning");
    const ok = await confirmAction({
      title: "تحرير جماعي",
      message: `تطبيق التعديل على ${selected.size} منطقة مختارة وحفظها في الجسر؟`
    });
    if (!ok) return;
    ev.currentTarget.disabled = true;
    if (await persist(container, ctx, applyBulk(zones, [...selected], patch),
      `طُبّق التعديل على ${selected.size} منطقة وحُفظ.`)) selected.clear(), rerender();
    else ev.currentTarget.disabled = false;
  });
  container.querySelectorAll("[data-ship-edit]").forEach((b) => b.addEventListener("click", () =>
    openZoneForm(container, ctx, zones.find((z) => z.id === b.getAttribute("data-ship-edit")))));
  container.querySelectorAll("[data-ship-toggle]").forEach((b) => b.addEventListener("click", async () => {
    const z = zones.find((x) => x.id === b.getAttribute("data-ship-toggle"));
    if (!z.enabled && !isConfigured(z)) return showToast("أدخل سعر المنطقة أولاً ثم فعّلها.", "warning");
    const ok = await confirmAction({
      title: z.enabled ? "إيقاف منطقة شحن" : "تفعيل منطقة شحن",
      message: `هل أنت متأكد من ${z.enabled ? "إيقاف" : "تفعيل"} الشحن إلى «${z.name}»؟`,
      confirmText: z.enabled ? "نعم، إيقاف" : "نعم، تفعيل",
      cancelText: "تراجع",
      danger: z.enabled
    });
    if (!ok) return;
    b.disabled = true;
    b.setAttribute("aria-busy", "true");
    try {
      await persist(container, ctx, zones.map((x) => x.id === z.id ? { ...x, enabled: !x.enabled } : x),
        z.enabled ? "أُوقفت المنطقة." : "فُعّلت المنطقة.");
    } finally {
      if (b.isConnected) { b.disabled = false; b.removeAttribute("aria-busy"); }
    }
  }));
  container.querySelectorAll("[data-ship-block]").forEach((b) => b.addEventListener("click", async () => {
    const z = zones.find((x) => x.id === b.getAttribute("data-ship-block"));
    const ok = await confirmAction({
      title: z.blocked ? "رفع منع الشحن" : "منع الشحن للمنطقة",
      message: `هل أنت متأكد من ${z.blocked ? "رفع منع الشحن عن" : "منع الشحن إلى"} «${z.name}»؟`,
      confirmText: z.blocked ? "نعم، رفع المنع" : "نعم، منع الشحن",
      cancelText: "تراجع",
      danger: !z.blocked
    });
    if (!ok) return;
    b.disabled = true;
    b.setAttribute("aria-busy", "true");
    try {
      await persist(container, ctx, zones.map((x) => x.id === z.id ? { ...x, blocked: !x.blocked } : x),
        z.blocked ? "رُفع منع الشحن." : "مُنع الشحن إلى المنطقة.");
    } finally {
      if (b.isConnected) { b.disabled = false; b.removeAttribute("aria-busy"); }
    }
  }));
  container.querySelectorAll("[data-ship-del]").forEach((b) => b.addEventListener("click", async () => {
    const z = zones.find((x) => x.id === b.getAttribute("data-ship-del"));
    const ok = await confirmAction({
      title: "حذف منطقة شحن", danger: true,
      message: `هل أنت متأكد من حذف «${z.name}» نهائياً من الجسر؟`
    });
    if (!ok) return;
    b.disabled = true;
    b.setAttribute("aria-busy", "true");
    try {
      await persist(container, ctx, zones.filter((x) => x.id !== z.id), "حُذفت المنطقة.");
    } finally {
      if (b.isConnected) { b.disabled = false; b.removeAttribute("aria-busy"); }
    }
  }));
}
