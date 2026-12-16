import { can, isDeveloper, logAudit } from "../core/permissions.js";
import { flag, hiddenFeatureBanner } from "../core/features.js";
import { fetchAdminShipping, saveAdminShipping, testAdminShipping } from "../core/bridge-client.js";
import {
  mergeSeedZones, normalizeZone, filterZones, applyBulk, validateZone,
  isConfigured, zoneStats
} from "../core/shipping-zones.js";
import { refreshIcons, escapeHtml, showToast, confirmAction, openModal, closeModal } from "../core/ui.js";

/* إعدادات الشحن للإدارة: مصر بمحافظاتها ومدنها والدول العربية بمناطقها
 * مزروعة جاهزة بأسعار غير مضبوطة (null) ومطفأة حتى تدخلها الإدارة.
 * الحفظ كاملاً عبر الجسر PUT /admin/shipping؛ الاختبار POST
 * /admin/shipping/test معاينة عنوان فقط، لا إرسال لأي عميل. */

let zones = [];
let loaded = false;
let loadError = "";
let filters = { q: "", country: "", region: "", state: "" };
let selected = new Set();
let page = 0;
const PAGE_SIZE = 60;

const canEdit = () => can("shipping.edit");
const canDelete = () => can("shipping.delete");
const canTest = () => can("shipping.test");

export async function render(container, ctx = {}) {
  if (!can("shipping.view") && !isDeveloper()) {
    container.innerHTML = `<div class="glass-card empty-state"><i data-lucide="lock"></i><p>مناطق الشحن تحتاج صلاحية «عرض المناطق».</p></div>`;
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
    ${loadError ? `<div class="alert-box alert-warning" style="margin-bottom:12px;">
      تعذر قراءة المحفوظ من الجسر (${escapeHtml(loadError)}). المعروض الآن المناطق المزروعة بأسعار غير مضبوطة؛
      عدّل ثم احفظ وسيُرسل كل شيء إلى الجسر، أو أعد التحميل.
      <button type="button" class="btn btn-ghost btn-sm" id="ship-reload"><i data-lucide="refresh-cw"></i><span>إعادة التحميل</span></button>
    </div>` : ""}
    <section class="glass-card section-card" style="margin-bottom:14px;">
      <h3 class="section-title" style="margin-bottom:10px;"><i data-lucide="truck"></i><span>مناطق وأسعار الشحن</span></h3>
      <p class="form-hint" style="margin-bottom:12px;">
        كل محافظات مصر بمدنها الرئيسة وكل الدول العربية بمناطقها مزروعة جاهزة.
        السعر «غير مضبوط» يعني أن الإدارة لم تدخله بعد — لا يُعرض للعميل ولا يُفعَّل حتى يُدخل
        (الصفر المدخل صراحةً = شحن مجاني مقصود). الممنوعة لا تُشحن إليها مهما كان السعر.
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
        <div class="form-group">
          <label class="form-label" for="ship-q"><i data-lucide="search"></i><span>بحث</span></label>
          <input id="ship-q" class="form-control" type="search" placeholder="مدينة أو محافظة أو دولة…" value="${escapeHtml(filters.q)}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="ship-country"><span>الدولة</span></label>
          <select id="ship-country" class="form-control">
            <option value="">كل الدول</option>
            ${stats.countries.map((c) => `<option ${c === filters.country ? "selected" : ""}>${escapeHtml(c)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="ship-region"><span>المحافظة/المنطقة</span></label>
          <select id="ship-region" class="form-control">
            <option value="">كل المحافظات/المناطق</option>
            ${regions.map((r) => `<option ${r === filters.region ? "selected" : ""}>${escapeHtml(r)}</option>`).join("")}
          </select>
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
        ${canEdit() ? `<button type="button" class="btn btn-primary btn-sm" id="ship-add"><i data-lucide="plus"></i><span>إضافة منطقة</span></button>` : ""}
        ${canTest() ? `<button type="button" class="btn btn-ghost btn-sm" id="ship-test-open"><i data-lucide="flask-conical"></i><span>معاينة واختبار عنوان</span></button>` : ""}
        <span class="form-hint" style="align-self:center;">المعروض ${filtered.length} من ${stats.total} — صفحة ${page + 1}/${pages}</span>
        <button type="button" class="btn btn-ghost btn-sm" id="ship-prev" ${page === 0 ? "disabled" : ""}><i data-lucide="chevron-right"></i><span>السابق</span></button>
        <button type="button" class="btn btn-ghost btn-sm" id="ship-next" ${page >= pages - 1 ? "disabled" : ""}><span>التالي</span><i data-lucide="chevron-left"></i></button>
      </div>
    </section>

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
        <button type="button" class="btn btn-primary btn-sm" id="ship-bulk-apply" ${selCount ? "" : "disabled"}>
          <i data-lucide="copy"></i><span>تطبيق على المختارة وحفظ</span></button>
      </div>
    </section>` : ""}

    <section class="glass-card section-card">
      <div class="data-table-wrap">
        <table class="data-table">
          <thead><tr>
            <th></th><th>المنطقة</th><th>السعر</th><th>المدة</th><th>الحالة</th><th>إجراءات</th>
          </tr></thead>
          <tbody>
          ${rows.map((z) => `
            <tr>
              <td>${canEdit() ? `<input type="checkbox" data-ship-sel="${escapeHtml(z.id)}" ${selected.has(z.id) ? "checked" : ""} aria-label="اختيار ${escapeHtml(z.name)}" />` : ""}</td>
              <td><strong>${escapeHtml(z.city || z.region)}</strong>
                <br /><small class="text-muted">${escapeHtml([z.country, z.region].filter(Boolean).join(" — "))}${z.note ? ` • ${escapeHtml(z.note)}` : ""}</small></td>
              <td>${isConfigured(z)
                ? `<strong class="tabular-nums">${z.price}</strong>${z.freeAbove !== null ? `<br /><small class="text-muted">مجاني فوق ${z.freeAbove}</small>` : ""}`
                : `<span class="badge badge-warning">غير مضبوط</span>`}</td>
              <td>${z.etaDaysMin !== null || z.etaDaysMax !== null
                ? `${z.etaDaysMin ?? "؟"}–${z.etaDaysMax ?? "؟"} يوم` : `<small class="text-muted">غير مضبوطة</small>`}</td>
              <td>${z.blocked ? `<span class="badge badge-danger">ممنوعة</span>`
                : z.enabled ? `<span class="badge badge-success">مفعّلة</span>`
                : `<span class="badge badge-neutral">موقوفة</span>`}</td>
              <td><div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${canEdit() ? `<button type="button" class="btn btn-ghost btn-sm" data-ship-edit="${escapeHtml(z.id)}"><i data-lucide="pencil"></i><span>تعديل</span></button>
                <button type="button" class="btn btn-ghost btn-sm" data-ship-toggle="${escapeHtml(z.id)}">${z.enabled ? "إيقاف" : "تفعيل"}</button>
                <button type="button" class="btn btn-ghost btn-sm" data-ship-block="${escapeHtml(z.id)}">${z.blocked ? "رفع المنع" : "منع"}</button>` : ""}
                ${canDelete() ? `<button type="button" class="btn btn-danger btn-sm" data-ship-del="${escapeHtml(z.id)}"><i data-lucide="trash-2"></i><span>حذف</span></button>` : ""}
              </div></td>
            </tr>`).join("") || `<tr><td colspan="6"><div class="empty-state"><p>لا مناطق مطابقة للفلترة.</p></div></td></tr>`}
          </tbody>
        </table>
      </div>
    </section>`;
  bind(container, ctx, filtered);
  refreshIcons(container);
}

async function persist(container, ctx, nextZones, successMsg) {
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
    <div class="form-group"><label class="perm-check"><input type="checkbox" id="zf-blocked" ${z.blocked ? "checked" : ""} /><span>ممنوع الشحن إليها</span></label></div>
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
    const err = validateZone(next);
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
        <div class="form-group"><label class="form-label" for="zt-country"><span>الدولة</span></label>
          <input id="zt-country" class="form-control" value="${escapeHtml(filters.country || "مصر")}" /></div>
        <div class="form-group"><label class="form-label" for="zt-region"><span>المحافظة/المنطقة</span></label>
          <input id="zt-region" class="form-control" value="${escapeHtml(filters.region)}" /></div>
        <div class="form-group"><label class="form-label" for="zt-city"><span>المدينة</span></label>
          <input id="zt-city" class="form-control" /></div>
        <div class="form-group"><label class="form-label" for="zt-qty"><span>عدد المنتجات للمعاينة</span></label>
          <input id="zt-qty" class="form-control" type="number" min="1" step="1" value="1" /></div>
      </div>
      <div id="zt-result" style="margin-top:12px;"></div>`,
    footerHtml: `<button type="button" class="btn btn-ghost" id="zt-cancel"><span>إغلاق</span></button>
      <button type="button" class="btn btn-primary" id="zt-go"><i data-lucide="flask-conical"></i><span>اختبار</span></button>`
  });
  document.getElementById("zt-cancel").onclick = closeModal;
  document.getElementById("zt-go").onclick = async (ev) => {
    const payload = {
      country: document.getElementById("zt-country").value.trim(),
      region: document.getElementById("zt-region").value.trim(),
      city: document.getElementById("zt-city").value.trim(),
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

function bind(container, ctx, filtered) {
  const rerender = () => paint(container, ctx);
  container.querySelector("#ship-reload")?.addEventListener("click", () => render(container, ctx));
  let debounce = null;
  container.querySelector("#ship-q")?.addEventListener("input", (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { filters.q = e.target.value; page = 0; rerender();
      const el = container.querySelector("#ship-q"); el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); }, 250);
  });
  container.querySelector("#ship-country")?.addEventListener("change", (e) => { filters.country = e.target.value; filters.region = ""; page = 0; rerender(); });
  container.querySelector("#ship-region")?.addEventListener("change", (e) => { filters.region = e.target.value; page = 0; rerender(); });
  container.querySelector("#ship-state")?.addEventListener("change", (e) => { filters.state = e.target.value; page = 0; rerender(); });
  container.querySelector("#ship-prev")?.addEventListener("click", () => { page--; rerender(); });
  container.querySelector("#ship-next")?.addEventListener("click", () => { page++; rerender(); });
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
    await persist(container, ctx, zones.map((x) => x.id === z.id ? { ...x, enabled: !x.enabled } : x),
      z.enabled ? "أُوقفت المنطقة." : "فُعّلت المنطقة.");
  }));
  container.querySelectorAll("[data-ship-block]").forEach((b) => b.addEventListener("click", async () => {
    const z = zones.find((x) => x.id === b.getAttribute("data-ship-block"));
    await persist(container, ctx, zones.map((x) => x.id === z.id ? { ...x, blocked: !x.blocked } : x),
      z.blocked ? "رُفع منع الشحن." : "مُنع الشحن إلى المنطقة.");
  }));
  container.querySelectorAll("[data-ship-del]").forEach((b) => b.addEventListener("click", async () => {
    const z = zones.find((x) => x.id === b.getAttribute("data-ship-del"));
    const ok = await confirmAction({
      title: "حذف منطقة شحن", danger: true,
      message: `حذف «${z.name}» نهائياً من الجسر؟ `
    });
    if (!ok) return;
    await persist(container, ctx, zones.filter((x) => x.id !== z.id), "حُذفت المنطقة.");
  }));
}
