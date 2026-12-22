import {
  db,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  deleteDoc,
  query,
  limit,
  serverTimestamp
} from "../core/firebase-client.js";
import {
  uploadToBridge,
  deleteFromBridge,
  getBridgeHealth,
  getStorageStats,
  listStorageFiles,
  publishAppRelease
} from "../core/bridge-client.js";
import {
  isDeveloper,
  PRIMARY_DEV_EMAIL,
  logAudit
} from "../core/permissions.js";
import {
  AppStore,
  DEFAULT_LABELS,
  DEFAULT_BRANDING,
  saveBranding,
  saveLabels,
  saveRuntimeSettings,
  savePublicSettings,
  applyDynamicThemeAndChrome
} from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  safeUrl,
  safeNumber,
  safeColor,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  formatBytes,
  formatDateArabic,
  runButtonAction,
  warnLoadFailure
} from "../core/ui.js";
import { paymentsTabHtml, bindPaymentsTab } from "./payments-manager.js";
import { FEATURE_CATALOG } from "../core/catalog.js";
import { flag, setFeatureFlag } from "../core/features.js";

const LABEL_FIELDS = {
  appName: "اسم التطبيق الجذري (حالياً: ص)",
  siteName: "الاسم الرسمي للدار والموقع",
  controlTitle: "عنوان لوحة التحكم",
  booksSection: "مسمى قسم الكتب والإصدارات",
  ebooksSection: "مسمى قسم الكتب الإلكترونية",
  accessoriesSection: "مسمى قسم الإكسسوارات",
  authorsSection: "مسمى قسم المؤلفين",
  offersSection: "مسمى قسم العروض والباكجات",
  eventsSection: "مسمى قسم المعارض والفعاليات",
  distributionSection: "مسمى قسم نقاط التوزيع والمكتبات",
  readInAppBtn: "نص زر القراءة في التطبيق",
  buyPaperBtn: "نص زر إضافة النسخة الورقية للسلة",
  confirmWhatsappBtn: "نص زر تأكيد الطلب عبر واتساب",
  similarBooksTitle: "عنوان قسم الأعمال المشابهة",
  appPromoTitle: "عنوان قسم ترويج تطبيق SAAD",
  appPromoSubtitle: "وصف قسم ترويج تطبيق SAAD"
};

let state = {
  tab: "branding", // branding | labels | seo | accounts | payments | storage
  devAccounts: [],
  adminAccounts: [],
  releases: [],
  storageStats: null,
  storageFiles: [],
  storagePrefix: "",
  bridgeHealth: null,
  generatedSitemap: "",
  sitemapCounts: { books: 0, authors: 0, categories: 0 }
};

export async function render(container, ctx = {}) {
  ctx.restoreMainDock?.();
  ctx.setHeadingActions?.("");

  if (!isDeveloper()) {
    container.innerHTML = `
      <div class="glass-card empty-state">
        <i data-lucide="shield-off"></i>
        <p>هذا القسم غير متاح لحسابك.</p>
      </div>
    `;
    refreshIcons(container);
    return;
  }

  await loadTabData();
  renderView(container, ctx);
}

async function loadTabData() {
  if (state.tab === "accounts") {
    const [dSnap, aSnap] = await Promise.all([
      getDocs(query(collection(db, "dev_accounts"), limit(100))).catch((e) => warnLoadFailure(e)),
      getDocs(query(collection(db, "admin_accounts"), limit(100))).catch((e) => warnLoadFailure(e))
    ]);
    state.devAccounts = dSnap.docs.map((d) => ({ email: d.id, ...d.data() }));
    state.adminAccounts = aSnap.docs.map((d) => ({ email: d.id, ...d.data() }));
  } else if (state.tab === "storage") {
    const [relSnap, health, statsRes, filesRes] = await Promise.all([
      getDocs(query(collection(db, "app_releases"), limit(50))).catch((e) => warnLoadFailure(e)),
      getBridgeHealth().catch(() => ({ ok: false })),
      getStorageStats().catch(() => null),
      listStorageFiles(state.storagePrefix).catch(() => ({ files: [] }))
    ]);
    state.releases = relSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => safeNumber(b.versionCode) - safeNumber(a.versionCode));
    state.bridgeHealth = health;
    state.storageStats = statsRes?.stats || null;
    state.storageFiles = filesRes?.files || [];
  } else if (state.tab === "seo") {
    await buildLiveSitemapXml();
  }
}

function renderView(container, ctx) {
  container.innerHTML = `
    <div class="filter-pills-row">
      <button type="button" class="filter-pill ${state.tab === "branding" ? "active" : ""}" data-dev-tab="branding">
        الهوية والألوان والزجاجية
      </button>
      <button type="button" class="filter-pill ${state.tab === "labels" ? "active" : ""}" data-dev-tab="labels">
        محرر المسميات
      </button>
      <button type="button" class="filter-pill ${state.tab === "seo" ? "active" : ""}" data-dev-tab="seo">
        الفهرسة وخريطة Sitemap
      </button>
      <button type="button" class="filter-pill ${state.tab === "accounts" ? "active" : ""}" data-dev-tab="accounts">
        الحسابات والتشغيل والصيانة
      </button>
      <button type="button" class="filter-pill ${state.tab === "payments" ? "active" : ""}" data-dev-tab="payments">
        الدفع: عند الاستلام + إلكتروني
      </button>
      <button type="button" class="filter-pill ${state.tab === "features" ? "active" : ""}" data-dev-tab="features">
        مفاتيح الميزات
      </button>
      <button type="button" class="filter-pill ${state.tab === "storage" ? "active" : ""}" data-dev-tab="storage">
        التحديث الداخلي وخزنة R2
      </button>
    </div>

    ${state.tab === "branding" ? renderBrandingTab() : ""}
    ${state.tab === "labels" ? renderLabelsTab() : ""}
    ${state.tab === "seo" ? renderSeoTab() : ""}
    ${state.tab === "accounts" ? renderAccountsRuntimeTab() : ""}
    ${state.tab === "payments" ? paymentsTabHtml() : ""}
    ${state.tab === "features" ? renderFeaturesTab() : ""}
    ${state.tab === "storage" ? renderStorageReleasesTab() : ""}
  `;

  container.querySelectorAll("[data-dev-tab]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.tab = btn.getAttribute("data-dev-tab");
      await loadTabData();
      renderView(container, ctx);
    });
  });

  if (state.tab === "branding") bindBrandingTab(container, ctx);
  if (state.tab === "labels") bindLabelsTab(container, ctx);
  if (state.tab === "seo") bindSeoTab(container, ctx);
  if (state.tab === "accounts") bindAccountsRuntimeTab(container, ctx);
  if (state.tab === "payments") bindPaymentsTab(container, ctx, () => renderView(container, ctx));
  if (state.tab === "features") bindFeaturesTab(container, ctx);
  if (state.tab === "storage") bindStorageReleasesTab(container, ctx);

  refreshIcons(container);
}

/* ============================================================================
 * 1. الهوية البصرية الثلاثية + الألوان + الزجاجية + الواجهة + بطاقة المطور
 * ========================================================================== */

function renderBrandingTab() {
  const b = AppStore.branding;
  const hero = b.hero || DEFAULT_BRANDING.hero;
  const promo = b.appPromo || DEFAULT_BRANDING.appPromo;
  const devCredit = b.developerCredit || DEFAULT_BRANDING.developerCredit;
  const extSub = b.externalSubCenter || DEFAULT_BRANDING.externalSubCenter;

  return `
    <div class="two-col-grid">
      <!-- الألوان والزجاجية والنقوش (معاينة فورية) -->
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="palette"></i><span>الألوان والزجاجية والنقوش الفضائية</span></h3>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">اللون الأساسي للهوية</label>
            <input type="color" id="br-primary" class="form-control" style="height:46px;padding:4px;" value="${escapeHtml(safeColor(b.primaryColor))}" />
          </div>
          <div class="form-group">
            <label class="form-label">اللون الثانوي الغامق (للتدرج)</label>
            <input type="color" id="br-dark" class="form-control" style="height:46px;padding:4px;" value="${escapeHtml(safeColor(b.primaryDark, "#7E1428"))}" />
          </div>
          <div class="form-group full-span">
            <label class="form-label">درجة ضبابية الزجاج (Blur): <strong id="br-blur-val">${safeNumber(b.glassBlurPx, 22)}px</strong></label>
            <input type="range" id="br-blur" min="8" max="36" step="2" value="${safeNumber(b.glassBlurPx, 22)}" />
          </div>
          <div class="form-group full-span">
            <label class="form-label">شفافية البطاقات الزجاجية: <strong id="br-op-val">${Math.round(safeNumber(b.glassOpacity, 0.78) * 100)}%</strong></label>
            <input type="range" id="br-op" min="0.55" max="0.96" step="0.02" value="${safeNumber(b.glassOpacity, 0.78)}" />
          </div>
          <div class="form-group full-span">
            <label class="form-label">وضوح النقوش الفضائية بالخلفية: <strong id="br-motif-val">${Math.round(safeNumber(b.motifOpacity, 0.055) * 1000) / 10}%</strong></label>
            <input type="range" id="br-motif" min="0" max="0.14" step="0.005" value="${safeNumber(b.motifOpacity, 0.055)}" />
          </div>
        </div>
      </section>

      <!-- الصور الرسمية الأربع (البانر، المشاركة، الأيقونة، وأيقونة تطبيق SAAD 3D) -->
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="images"></i><span>الشعارات والأيقونات الرسمية</span></h3>
        <div class="form-group" style="gap:10px;">
          <div class="upload-box">
            <label class="form-label">1. الشعار الرسمي للبانر (يظهر في بانر الموقع ولوحة التحكم)</label>
            <div class="upload-preview-row">
              <img id="prev-logo" class="upload-thumb ${safeUrl(b.logoUrl) ? "" : "hidden"}" style="height:44px;width:auto;background:var(--brand-500);padding:6px;" src="${escapeHtml(safeUrl(b.logoUrl || ""))}" alt="" />
              <input type="file" id="up-logo" accept="image/*" class="form-control" style="flex:1;" />
            </div>
            <small id="st-logo" class="form-hint"></small>
          </div>

          <div class="upload-box">
            <label class="form-label">2. صورة المعاينة الافتراضية عند مشاركة رابط الموقع (OG Image)</label>
            <div class="upload-preview-row">
              <img id="prev-og" class="upload-thumb ${safeUrl(b.ogImageUrl) ? "" : "hidden"}" style="height:48px;width:86px;" src="${escapeHtml(safeUrl(b.ogImageUrl || ""))}" alt="" />
              <input type="file" id="up-og" accept="image/*" class="form-control" style="flex:1;" />
            </div>
            <small id="st-og" class="form-hint">عند مشاركة رابط كتاب محدد تُستخدم صورة غلاف الكتاب تلقائياً.</small>
          </div>

          <div class="upload-box">
            <label class="form-label">3. أيقونة محركات البحث وتثبيت تطبيق الويب (Favicon & PWA)</label>
            <div class="upload-preview-row">
              <img id="prev-fav" class="upload-thumb ${safeUrl(b.faviconUrl) ? "" : "hidden"}" style="height:46px;width:46px;" src="${escapeHtml(safeUrl(b.faviconUrl || ""))}" alt="" />
              <input type="file" id="up-fav" accept="image/*" class="form-control" style="flex:1;" />
            </div>
            <small id="st-fav" class="form-hint"></small>
          </div>

          <div class="upload-box">
            <label class="form-label">4. أيقونة تطبيق SAAD ثلاثية الأبعاد (تطفو وتدور 360° بكل الاتجاهات)</label>
            <div class="upload-preview-row">
              <img id="prev-appicon" class="upload-thumb ${safeUrl(b.appIconUrl) ? "" : "hidden"}" style="height:46px;width:46px;" src="${escapeHtml(safeUrl(b.appIconUrl || ""))}" alt="" />
              <input type="file" id="up-appicon" accept="image/*" class="form-control" style="flex:1;" />
            </div>
            <small id="st-appicon" class="form-hint"></small>
          </div>
        </div>
      </section>

      <!-- نصوص الواجهة العلوية (Hero) مع إمكانية إخفاء النص وبقاء الكتب 360° -->
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="layout-template"></i><span>قسم الواجهة العلوي (Hero)</span></h3>
        <div class="form-grid">
          <div class="form-group full-span">
            <div class="switch-row">
              <span>إظهار نص الترحيب العلوي (عند إخفائه تبقى الكتب البارزة 360° فقط)</span>
              <label class="switch-control">
                <input type="checkbox" id="hr-show" ${hero.showText !== false ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>
          <div class="form-group full-span"><label class="form-label">الشارة العلوية</label><input type="text" id="hr-badge" class="form-control" value="${escapeHtml(hero.badge || "")}" /></div>
          <div class="form-group full-span"><label class="form-label">العنوان الرئيسي</label><input type="text" id="hr-title" class="form-control" value="${escapeHtml(hero.title || "")}" /></div>
          <div class="form-group full-span"><label class="form-label">الوصف الفرعي</label><textarea id="hr-sub" class="form-control">${escapeHtml(hero.subtitle || "")}</textarea></div>
        </div>
      </section>

      <!-- قسم «ليه تثبّت تطبيق SAAD؟» + بطاقة المطور + مركز الاشتراكات الخارجي -->
      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="sparkles"></i><span>ترويج تطبيق SAAD، بطاقة المطور، ومركز الاشتراكات</span></h3>
        <div class="form-grid">
          <div class="form-group full-span">
            <div class="switch-row">
              <span>إظهار بطاقة ترويج تطبيق SAAD ثلاثية الأبعاد بالموقع</span>
              <label class="switch-control">
                <input type="checkbox" id="pr-on" ${promo.enabled !== false ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>
          <div class="form-group full-span"><label class="form-label">عنوان الترويج</label><input type="text" id="pr-title" class="form-control" value="${escapeHtml(promo.title || "")}" /></div>
          <div class="form-group full-span"><label class="form-label">الوصف</label><textarea id="pr-sub" class="form-control" style="min-height:66px;">${escapeHtml(promo.subtitle || "")}</textarea></div>
          <div class="form-group full-span"><label class="form-label">مزايا التطبيق (كل ميزة في سطر)</label><textarea id="pr-feats" class="form-control">${escapeHtml((promo.features || []).join("\n"))}</textarea></div>

          <div class="form-group full-span" style="border-top:1px solid var(--glass-border);padding-top:12px;">
            <div class="switch-row">
              <span>إظهار بطاقة المطور القابلة للنقر فوق سطر الحقوق</span>
              <label class="switch-control">
                <input type="checkbox" id="dc-on" ${devCredit.enabled ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>
          <div class="form-group"><label class="form-label">العبارة التمهيدية</label><input type="text" id="dc-pre" class="form-control" value="${escapeHtml(devCredit.prefix || "تطوير وبرمجة")}" /></div>
          <div class="form-group"><label class="form-label">اسم المطور</label><input type="text" id="dc-name" class="form-control" value="${escapeHtml(devCredit.name || "راوي الشمال")}" /></div>
          <div class="form-group full-span"><label class="form-label">رابط المطور عند النقر</label><input type="url" id="dc-url" class="form-control ltr-text" value="${escapeHtml(devCredit.url || "")}" placeholder="https://..." /></div>

          <div class="form-group full-span" style="border-top:1px solid var(--glass-border);padding-top:12px;">
            <div class="switch-row">
              <span>مركز بيع الاشتراكات الخارجي (مخفي افتراضياً)</span>
              <label class="switch-control">
                <input type="checkbox" id="ex-on" ${extSub.enabled ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>
          <div class="form-group"><label class="form-label">اسم المتجر / المنصة الخارجية</label><input type="text" id="ex-name" class="form-control" value="${escapeHtml(extSub.name || "")}" placeholder="مثال: متجر سلة" /></div>
          <div class="form-group"><label class="form-label">الرابط</label><input type="url" id="ex-url" class="form-control ltr-text" value="${escapeHtml(extSub.url || "")}" /></div>
          <div class="form-group full-span">
            <label class="form-label">أيقونة المركز الخارجي</label>
            <input type="file" id="up-ext-icon" accept="image/*" class="form-control" />
            <small id="st-ext-icon" class="form-hint">${safeUrl(extSub.iconUrl) ? "الأيقونة مرفوعة." : ""}</small>
          </div>
        </div>
      </section>
    </div>

    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <button type="button" id="btn-reset-branding" class="btn btn-ghost">
        <i data-lucide="rotate-ccw"></i><span>استعادة الهوية الافتراضية</span>
      </button>
      <button type="button" id="btn-save-branding" class="btn btn-primary btn-lg">
        <i data-lucide="save"></i><span>اعتماد الهوية في الموقع واللوحة</span>
      </button>
    </div>
  `;
}

function bindBrandingTab(container, ctx) {
  const b = AppStore.branding;
  const draft = {
    logoUrl: safeUrl(b.logoUrl),
    logoKey: b.logoKey || "",
    ogImageUrl: safeUrl(b.ogImageUrl),
    ogImageKey: b.ogImageKey || "",
    faviconUrl: safeUrl(b.faviconUrl),
    faviconKey: b.faviconKey || "",
    appIconUrl: safeUrl(b.appIconUrl),
    appIconKey: b.appIconKey || "",
    extIconUrl: safeUrl(b.externalSubCenter?.iconUrl),
    extIconKey: b.externalSubCenter?.iconKey || ""
  };

  // معاينة حية للألوان والزجاجية أثناء السحب
  const livePreview = () => {
    AppStore.branding.primaryColor = container.querySelector("#br-primary").value;
    AppStore.branding.primaryDark = container.querySelector("#br-dark").value;
    AppStore.branding.glassBlurPx = safeNumber(container.querySelector("#br-blur").value, 22);
    AppStore.branding.glassOpacity = safeNumber(container.querySelector("#br-op").value, 0.78);
    AppStore.branding.motifOpacity = safeNumber(container.querySelector("#br-motif").value, 0.055);
    container.querySelector("#br-blur-val").textContent = `${AppStore.branding.glassBlurPx}px`;
    container.querySelector("#br-op-val").textContent = `${Math.round(AppStore.branding.glassOpacity * 100)}%`;
    container.querySelector("#br-motif-val").textContent = `${Math.round(AppStore.branding.motifOpacity * 1000) / 10}%`;
    applyDynamicThemeAndChrome();
  };

  ["#br-primary", "#br-dark", "#br-blur", "#br-op", "#br-motif"].forEach((sel) => {
    container.querySelector(sel)?.addEventListener("input", livePreview);
  });

  const bindUpload = (inputId, prevId, stId, urlKey, keyKey) => {
    container.querySelector(`#${inputId}`)?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const st = container.querySelector(`#${stId}`);
      st.textContent = "جاري الرفع...";
      try {
        const res = await uploadToBridge(file, "public/brand");
        if (draft[keyKey] && draft[keyKey] !== b[keyKey]) deleteFromBridge(draft[keyKey]).catch(() => {});
        draft[urlKey] = safeUrl(res.url);
        draft[keyKey] = res.key;
        if (prevId) {
          const img = container.querySelector(`#${prevId}`);
          if (img) { img.src = safeUrl(res.url); img.classList.remove("hidden"); }
        }
        st.textContent = "تم الرفع بنجاح — اضغط اعتماد الهوية للحفظ.";
      } catch (err) {
        st.textContent = err.message;
        showToast(err.message, "danger");
      }
    });
  };

  bindUpload("up-logo", "prev-logo", "st-logo", "logoUrl", "logoKey");
  bindUpload("up-og", "prev-og", "st-og", "ogImageUrl", "ogImageKey");
  bindUpload("up-fav", "prev-fav", "st-fav", "faviconUrl", "faviconKey");
  bindUpload("up-appicon", "prev-appicon", "st-appicon", "appIconUrl", "appIconKey");
  bindUpload("up-ext-icon", null, "st-ext-icon", "extIconUrl", "extIconKey");

  container.querySelector("#btn-reset-branding")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "استعادة الهوية الافتراضية",
      message: "إرجاع الألوان والزجاجية إلى القيم الافتراضية لدار صفقات كتابية؟",
      danger: true
    });
    if (!ok) return;
    await saveBranding({
      primaryColor: DEFAULT_BRANDING.primaryColor,
      primaryDark: DEFAULT_BRANDING.primaryDark,
      glassBlurPx: DEFAULT_BRANDING.glassBlurPx,
      glassOpacity: DEFAULT_BRANDING.glassOpacity,
      motifOpacity: DEFAULT_BRANDING.motifOpacity
    });
    showToast("تمت استعادة الهوية الافتراضية.", "success");
    renderView(container, ctx);
  });

  container.querySelector("#btn-save-branding")?.addEventListener("click", async () => {
    const prevBrandKeys = {
      logoKey: b.logoKey || "",
      ogImageKey: b.ogImageKey || "",
      faviconKey: b.faviconKey || "",
      appIconKey: b.appIconKey || "",
      extIconKey: b.externalSubCenter?.iconKey || ""
    };
    const feats = container.querySelector("#pr-feats").value.split("\n").map((x) => x.trim()).filter(Boolean);
    await saveBranding({
      primaryColor: container.querySelector("#br-primary").value,
      primaryDark: container.querySelector("#br-dark").value,
      glassBlurPx: safeNumber(container.querySelector("#br-blur").value, 16),
      glassOpacity: safeNumber(container.querySelector("#br-op").value, 0.84),
      motifOpacity: safeNumber(container.querySelector("#br-motif").value, 0.03),
      logoUrl: safeUrl(draft.logoUrl),
      logoKey: draft.logoKey,
      ogImageUrl: safeUrl(draft.ogImageUrl),
      ogImageKey: draft.ogImageKey,
      faviconUrl: safeUrl(draft.faviconUrl),
      faviconKey: draft.faviconKey,
      appIconUrl: safeUrl(draft.appIconUrl),
      appIconKey: draft.appIconKey,
      hero: {
        showText: container.querySelector("#hr-show").checked,
        badge: container.querySelector("#hr-badge").value.trim(),
        title: container.querySelector("#hr-title").value.trim(),
        subtitle: container.querySelector("#hr-sub").value.trim()
      },
      appPromo: {
        enabled: container.querySelector("#pr-on").checked,
        title: container.querySelector("#pr-title").value.trim(),
        subtitle: container.querySelector("#pr-sub").value.trim(),
        features: feats
      },
      developerCredit: {
        enabled: container.querySelector("#dc-on").checked,
        prefix: container.querySelector("#dc-pre").value.trim(),
        name: container.querySelector("#dc-name").value.trim(),
        url: safeUrl(container.querySelector("#dc-url").value.trim())
      },
      externalSubCenter: {
        enabled: container.querySelector("#ex-on").checked,
        name: container.querySelector("#ex-name").value.trim(),
        url: safeUrl(container.querySelector("#ex-url").value.trim()),
        iconUrl: safeUrl(draft.extIconUrl),
        iconKey: draft.extIconKey
      }
    });
    // بعد نجاح حفظ الهوية فقط: احذف أصول الهوية المستبدلة من R2 منعاً لترك أيتام
    for (const k of ["logoKey", "ogImageKey", "faviconKey", "appIconKey", "extIconKey"]) {
      if (prevBrandKeys[k] && prevBrandKeys[k] !== draft[k]) {
        await deleteFromBridge(prevBrandKeys[k]).catch(() => {});
      }
    }
    await logAudit("update_branding", "settings", "branding", "تحديث الهوية البصرية والألوان");
    showToast("تم حفظ واعتماد الهوية البصرية بنجاح.", "success");
  });
}

/* ============================================================================
 * 2. محرر المسميات الجذري
 * ========================================================================== */

function renderLabelsTab() {
  const labels = AppStore.labels;
  return `
    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="type"></i><span>محرر المسميات والنصوص</span></h3>
        <button type="button" id="btn-reset-labels" class="btn btn-ghost btn-sm">استعادة الافتراضي</button>
      </div>
      <div class="form-grid">
        ${Object.entries(LABEL_FIELDS).map(([k, desc]) => `
          <div class="form-group">
            <label class="form-label">${desc}</label>
            <input type="text" class="form-control" data-lbl-k="${k}" value="${escapeHtml(labels[k] ?? DEFAULT_LABELS[k] ?? "")}" />
          </div>
        `).join("")}
      </div>
      <div style="margin-top:16px;display:flex;justify-content:flex-end;">
        <button type="button" id="btn-save-labels" class="btn btn-primary">اعتماد المسميات فوراً</button>
      </div>
    </section>
  `;
}

function bindLabelsTab(container, ctx) {
  container.querySelector("#btn-save-labels")?.addEventListener("click", async () => {
    const updated = {};
    container.querySelectorAll("[data-lbl-k]").forEach((inp) => {
      updated[inp.getAttribute("data-lbl-k")] = inp.value.trim();
    });
    await saveLabels(updated);
    await logAudit("update_labels", "settings", "labels", "تحديث مسميات المنصة");
    showToast("تم حفظ المسميات بنجاح.", "success");
  });

  container.querySelector("#btn-reset-labels")?.addEventListener("click", async () => {
    const ok = await confirmAction({ title: "استعادة المسميات", message: "إرجاع جميع المسميات لقيمها الافتراضية؟", danger: true });
    if (!ok) return;
    await saveLabels({ ...DEFAULT_LABELS });
    showToast("تمت استعادة المسميات الافتراضية.", "success");
    renderView(container, ctx);
  });
}

/* ============================================================================
 * 3. مولّد خريطة الموقع Sitemap.xml للفهرسة القوية في Google Search Console
 * ========================================================================== */

async function buildLiveSitemapXml() {
  const baseUrl = (AppStore.publicSettings.appLinks?.webBaseUrl || "https://safaqatkitabiya.com").replace(/\/+$/, "");
  const today = new Date().toISOString().slice(0, 10);

  const [booksSnap, authorsSnap, catsSnap] = await Promise.all([
    getDocs(query(collection(db, "books"), limit(1000))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "authors"), limit(500))).catch((e) => warnLoadFailure(e)),
    getDocs(query(collection(db, "categories"), limit(200))).catch((e) => warnLoadFailure(e))
  ]);

  const books = booksSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((b) => b.published !== false);
  const authors = authorsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const categories = catsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.visible !== false);

  state.sitemapCounts = { books: books.length, authors: authors.length, categories: categories.length };

  const urls = [
    { loc: `${baseUrl}/`, priority: "1.0", freq: "daily" },
    { loc: `${baseUrl}/?p=catalog`, priority: "0.9", freq: "daily" },
    { loc: `${baseUrl}/?p=authors`, priority: "0.8", freq: "weekly" },
    { loc: `${baseUrl}/?p=offers`, priority: "0.8", freq: "weekly" },
    { loc: `${baseUrl}/?p=events`, priority: "0.7", freq: "weekly" },
    { loc: `${baseUrl}/?p=distribution`, priority: "0.7", freq: "monthly" },
    { loc: `${baseUrl}/?p=subscriptions`, priority: "0.8", freq: "weekly" }
  ];

  books.forEach((b) => {
    urls.push({ loc: `${baseUrl}/?p=book&id=${encodeURIComponent(b.id)}`, priority: "0.9", freq: "weekly" });
  });
  authors.forEach((a) => {
    urls.push({ loc: `${baseUrl}/?p=author&id=${encodeURIComponent(a.id)}`, priority: "0.8", freq: "weekly" });
  });
  categories.forEach((c) => {
    urls.push({ loc: `${baseUrl}/?p=catalog&cat=${encodeURIComponent(c.id)}`, priority: "0.7", freq: "weekly" });
  });

  const xmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  state.generatedSitemap =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) =>
      `  <url>\n` +
      `    <loc>${xmlEsc(u.loc)}</loc>\n` +
      `    <lastmod>${today}</lastmod>\n` +
      `    <changefreq>${u.freq}</changefreq>\n` +
      `    <priority>${u.priority}</priority>\n` +
      `  </url>`
    ).join("\n") +
    `\n</urlset>`;
}

function renderSeoTab() {
  const baseUrl = (AppStore.publicSettings.appLinks?.webBaseUrl || "https://safaqatkitabiya.com").replace(/\/+$/, "");
  const c = state.sitemapCounts;

  return `
    <section class="glass-card section-card">
      <div class="section-header">
        <div>
          <h3 class="section-title"><i data-lucide="globe"></i><span>مولّد خريطة الموقع للفهرسة (Google Search Console)</span></h3>
          <small class="text-muted">روابط نظيفة قابلة للفهرسة بدون علامة # لجميع الكتب والمؤلفين والأقسام.</small>
        </div>
        <button type="button" id="btn-rebuild-sitemap" class="btn btn-ghost btn-sm">
          <i data-lucide="refresh-cw"></i><span>تحديث الخريطة</span>
        </button>
      </div>

      <div class="detail-info-grid" style="margin-bottom:14px;">
        <div class="info-tile"><small>النطاق المعتمد</small><strong class="ltr-text">${escapeHtml(baseUrl)}</strong></div>
        <div class="info-tile"><small>الكتب المفهرسة</small><strong>${c.books} كتاب</strong></div>
        <div class="info-tile"><small>المؤلفون المفهرسون</small><strong>${c.authors} مؤلف</strong></div>
        <div class="info-tile"><small>الأقسام المفهرسة</small><strong>${c.categories} قسم</strong></div>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
        <button type="button" id="btn-download-sitemap" class="btn btn-primary">
          <i data-lucide="download"></i><span>تحميل ملف sitemap.xml جاهز للرفع</span>
        </button>
        <button type="button" id="btn-copy-sitemap" class="btn btn-ghost">
          <i data-lucide="copy"></i><span>نسخ كود XML</span>
        </button>
      </div>

      <textarea id="seo-sitemap-preview" class="form-control ltr-text" style="min-height:240px;font-family:monospace;font-size:0.8rem;" readonly>${escapeHtml(state.generatedSitemap)}</textarea>
      <p class="form-hint" style="margin-top:8px;">
        ارفع ملف <strong>sitemap.xml</strong> إلى جذر مستودع الموقع العام، ثم أضف الرابط <strong class="ltr-text">${escapeHtml(baseUrl)}/sitemap.xml</strong> في Google Search Console.
      </p>
    </section>
  `;
}

function bindSeoTab(container, ctx) {
  container.querySelector("#btn-rebuild-sitemap")?.addEventListener("click", (e) => runButtonAction(e.currentTarget, async () => {
    try {
      await buildLiveSitemapXml();
      renderView(container, ctx);
      showToast("تم تحديث خريطة الموقع بأحدث الكتب والمؤلفين.", "success");
      return true;
    } catch (err) {
      showToast(err?.message || "تعذر تحديث خريطة الموقع.", "danger");
      return false;
    }
  }, { loadingText: "جارٍ التحديث..." }));

  container.querySelector("#btn-copy-sitemap")?.addEventListener("click", async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("unavailable");
      await navigator.clipboard.writeText(state.generatedSitemap);
      showToast("تم نسخ كود sitemap.xml.", "success");
    } catch (_) {
      showToast("تعذر نسخ كود sitemap.xml تلقائياً.", "warning");
    }
  });

  container.querySelector("#btn-download-sitemap")?.addEventListener("click", () => {
    const blob = new Blob([state.generatedSitemap], { type: "application/xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sitemap.xml";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast("تم تنزيل ملف sitemap.xml بنجاح.", "success");
  });
}

/* ============================================================================
 * 4. حسابات المطور الاحتياطية، مدراء الدار، وإعدادات التشغيل والصيانة
 * ========================================================================== */

function renderAccountsRuntimeTab() {
  const rt = AppStore.runtimeSettings;

  return `
    <div class="two-col-grid">
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="key-round"></i><span>حساب المطور الرئيسي</span></h3>
        </div>
        <div class="switch-row" style="margin-bottom:8px;">
          <strong class="ltr-text">${PRIMARY_DEV_EMAIL}</strong>
          <span class="badge badge-brand">الوحيد المصرح</span>
        </div>
        <p class="form-hint" style="margin-bottom:8px;">منح الصلاحيات موقوف: لا دخول للكنترول لغير أحمد ونازلي عبر هذا الحساب. أي حسابات قديمة بالأسفل لا تمنح صلاحية، ويمكن حذفها للتنظيف.</p>
        ${state.devAccounts.map((acc) => `
          <div class="switch-row" style="margin-bottom:6px;">
            <div>
              <strong class="ltr-text">${escapeHtml(acc.email)}</strong>
              <div class="form-hint">${escapeHtml(acc.note || "احتياطي")}</div>
            </div>
            ${acc.email !== PRIMARY_DEV_EMAIL ? `<button type="button" class="btn btn-danger btn-sm" data-del-dev="${escapeHtml(acc.email)}">حذف</button>` : ""}
          </div>
        `).join("")}
      </section>

      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="shield"></i><span>حسابات إدارة قديمة (بلا صلاحية)</span></h3>
        </div>
        <p class="form-hint" style="margin-bottom:8px;">لا دور «مدير دار» في الكنترول بعد الآن؛ القائمة للسحب والتنظيف فقط.</p>
        ${state.adminAccounts.map((acc) => `
          <div class="switch-row" style="margin-bottom:6px;">
            <div>
              <strong class="ltr-text">${escapeHtml(acc.email)}</strong>
              <div class="form-hint">${escapeHtml(acc.name || "مدير إضافي")}</div>
            </div>
            <button type="button" class="btn btn-danger btn-sm" data-del-adm="${escapeHtml(acc.email)}">حذف</button>
          </div>
        `).join("")}
      </section>

      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="cpu"></i><span>الصيانة وأوضاع التشغيل</span></h3>
        <div class="form-grid">
          <div class="form-group full-span">
            <div class="switch-row">
              <span>تفعيل وضع الصيانة العام</span>
              <label class="switch-control"><input type="checkbox" id="rt-m-on" ${rt.maintenanceMode ? "checked" : ""} /><span class="switch-slider"></span></label>
            </div>
          </div>
          <div class="form-group full-span"><label class="form-label">رسالة الصيانة</label><input type="text" id="rt-m-msg" class="form-control" value="${escapeHtml(rt.maintenanceMessage || "")}" /></div>
          <div class="form-group">
            <label class="form-label">دفع المتجر (وضع قديم — المفاتيح الجديدة في تبويبة الدفع)</label>
            <select id="rt-p-web" class="form-control">
              <option value="whatsapp_cod" ${rt.paymentModeWeb === "whatsapp_cod" ? "selected" : ""}>واتساب / عند الاستلام</option>
              <option value="gateway_live" ${rt.paymentModeWeb === "gateway_live" ? "selected" : ""}>بوابة دفع إلكترونية</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">الحد الافتراضي للأجهزة</label>
            <input type="number" min="1" max="20" id="rt-dev-max" class="form-control" value="${safeNumber(rt.defaultMaxDevices, 5)}" />
          </div>
        </div>
      </section>

      <section class="glass-card section-card">
        <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="credit-card"></i><span>الدفع: عند الاستلام + إلكتروني</span></h3>
        <p class="form-hint" style="margin-bottom:10px;">مفتاحا الدفع عند الاستلام والدفع الإلكتروني PayPal جنباً لجنب في تبويبة «الدفع» بالأعلى، مع تهيئتهما العامة. لا مفاتيح سرّية في الكنترول: سرّ الوسيط في بيئة الجسر وحده.</p>
        <button type="button" class="btn btn-primary" data-goto-payments>فتح إعدادات الدفع</button>
      </section>
    </div>

    <div style="display:flex;justify-content:flex-end;">
      <button type="button" id="btn-save-rt-all" class="btn btn-primary btn-lg">حفظ إعدادات التشغيل</button>
    </div>
  `;
}

function bindAccountsRuntimeTab(container, ctx) {
  container.querySelector("[data-goto-payments]")?.addEventListener("click", async () => {
    state.tab = "payments";
    await loadTabData();
    renderView(container, ctx);
  });
  container.querySelectorAll("[data-del-dev]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const email = btn.getAttribute("data-del-dev");
      const ok = await confirmAction({ title: "حذف مطور احتياطي", message: `حذف (${email})؟`, danger: true });
      if (!ok) return;
      await deleteDoc(doc(db, "dev_accounts", email));
      await loadTabData();
      renderView(container, ctx);
    });
  });

  container.querySelectorAll("[data-del-adm]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const email = btn.getAttribute("data-del-adm");
      const ok = await confirmAction({ title: "حذف حساب إدارة", message: `سحب صلاحية (${email})؟`, danger: true });
      if (!ok) return;
      await deleteDoc(doc(db, "admin_accounts", email));
      await loadTabData();
      renderView(container, ctx);
    });
  });

  container.querySelector("#btn-save-rt-all")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const defaultMaxDevices = safeNumber(container.querySelector("#rt-dev-max").value, NaN);
    if (!Number.isInteger(defaultMaxDevices) || defaultMaxDevices < 1 || defaultMaxDevices > 20) {
      return showToast("الحد الافتراضي للأجهزة يجب أن يكون عدداً صحيحاً بين 1 و20.", "warning");
    }
    const nextMaint = container.querySelector("#rt-m-on").checked;
    const ok = await confirmAction({
      title: "حفظ إعدادات التشغيل",
      message: nextMaint
        ? "هل أنت متأكد؟ وضع الصيانة سيُفعّل على مستوى الموقع والتطبيق."
        : "هل أنت متأكد من حفظ وتطبيق إعدادات التشغيل الجديدة؟",
      confirmText: "نعم، حفظ وتطبيق",
      cancelText: "تراجع",
      danger: nextMaint
    });
    if (!ok) return;
    runButtonAction(btn, async () => {
      try {
        await saveRuntimeSettings({
          maintenanceMode: nextMaint,
          maintenanceMessage: container.querySelector("#rt-m-msg").value.trim(),
          paymentModeWeb: container.querySelector("#rt-p-web").value,
          defaultMaxDevices
        });
        await logAudit("update_runtime", "settings", "runtime", "تحديث إعدادات التشغيل");
        showToast("تم حفظ إعدادات التشغيل.", "success");
        return true;
      } catch (err) {
        showToast(err?.message || "تعذر حفظ إعدادات التشغيل.", "danger");
        return false;
      }
    }, { loadingText: "جارٍ الحفظ...", doneText: "تم الحفظ" });
  });
}

/* ============================================================================
 * 5. التحديث الداخلي للتطبيق APK + مراقب خزنة Cloudflare R2
 * ========================================================================== */

function renderStorageReleasesTab() {
  const st = state.storageStats;
  const ok = state.bridgeHealth?.ok && state.bridgeHealth?.bucketConnected;

  return `
    <div class="kpi-grid">
      <div class="glass-card kpi-card">
        <div class="kpi-icon ${ok ? "green" : ""}"><i data-lucide="activity"></i></div>
        <div class="kpi-info"><span>الجسر السحابي</span><strong style="font-size:1.1rem;">${ok ? "متصل وسليم" : "غير متصل"}</strong></div>
      </div>
      <div class="glass-card kpi-card">
        <div class="kpi-icon navy"><i data-lucide="files"></i></div>
        <div class="kpi-info"><span>الملفات بالخزنة</span><strong>${safeNumber(st?.totalFiles)}</strong></div>
      </div>
      <div class="glass-card kpi-card">
        <div class="kpi-icon"><i data-lucide="hard-drive"></i></div>
        <div class="kpi-info"><span>المساحة المستخدمة</span><strong>${formatBytes(st?.totalBytes || 0)}</strong></div>
      </div>
      <div class="glass-card kpi-card">
        <div class="kpi-icon blue"><i data-lucide="book-lock"></i></div>
        <div class="kpi-info"><span>الكتب المحمية</span><strong>${safeNumber(st?.breakdown?.books?.files)}</strong></div>
      </div>
    </div>

    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="smartphone"></i><span>إصدارات التحديث الداخلي (APK)</span></h3>
        <button type="button" id="btn-pub-apk" class="btn btn-primary btn-sm">نشر تحديث APK</button>
      </div>
      ${state.releases.length === 0 ? `<p class="text-muted">لم يتم نشر أي إصدار APK بعد.</p>` : `
        <div class="entity-cards-list">
          ${state.releases.map((r) => `
            <div class="glass-card slim-card" style="cursor:default;">
              <div class="slim-thumb square"><i data-lucide="smartphone"></i></div>
              <div class="slim-body">
                <div class="slim-title ltr-text" style="text-align:right;">v${escapeHtml(r.versionName)} (Build ${safeNumber(r.versionCode)})</div>
                <div class="slim-sub">${escapeHtml((r.changelog || "").slice(0, 70))}</div>
                <div class="slim-meta">
                  <span class="badge ${r.mandatory ? "badge-danger" : "badge-success"}">${r.mandatory ? "إجباري" : "اختياري"}</span>
                  <span class="badge badge-neutral">${formatDateArabic(r.createdAt)}</span>
                </div>
              </div>
              <button type="button" class="icon-only-btn" style="color:var(--danger);" data-del-rel="${escapeHtml(r.id)}"><i data-lucide="trash-2"></i></button>
            </div>
          `).join("")}
        </div>
      `}
    </section>

    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="folder-open"></i><span>مستعرض ملفات خزنة R2</span></h3>
        <div style="display:flex;gap:8px;align-items:center;">
          <select id="r2-pref" class="form-control" style="width:auto;">
            <option value="" ${state.storagePrefix === "" ? "selected" : ""}>الكل</option>
            <option value="books/" ${state.storagePrefix === "books/" ? "selected" : ""}>books/</option>
            <option value="public/covers/" ${state.storagePrefix === "public/covers/" ? "selected" : ""}>public/covers/</option>
            <option value="public/avatars/" ${state.storagePrefix === "public/avatars/" ? "selected" : ""}>public/avatars/</option>
            <option value="public/brand/" ${state.storagePrefix === "public/brand/" ? "selected" : ""}>public/brand/</option>
            <option value="public/receipts/" ${state.storagePrefix === "public/receipts/" ? "selected" : ""}>public/receipts/</option>
            <option value="public/apk/" ${state.storagePrefix === "public/apk/" ? "selected" : ""}>public/apk/</option>
          </select>
          <button type="button" id="btn-ref-r2" class="icon-only-btn"><i data-lucide="refresh-cw"></i></button>
        </div>
      </div>

      ${state.storageFiles.length === 0 ? `<p class="text-muted">لا توجد ملفات في هذا المسار.</p>` : `
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${state.storageFiles.map((f) => `
            <div class="switch-row">
              <div style="min-width:0;overflow:hidden;">
                <div class="ltr-text" style="font-size:0.83rem;font-weight:600;text-overflow:ellipsis;overflow:hidden;">${escapeHtml(f.key)}</div>
                <small class="text-muted">${formatBytes(f.size)} • ${formatDateArabic(f.uploaded)}</small>
              </div>
              <button type="button" class="icon-only-btn" style="color:var(--danger);" data-del-r2="${escapeHtml(f.key)}"><i data-lucide="trash-2"></i></button>
            </div>
          `).join("")}
        </div>
      `}
    </section>
  `;
}

function bindStorageReleasesTab(container, ctx) {
  container.querySelector("#r2-pref")?.addEventListener("change", async (e) => {
    state.storagePrefix = e.target.value;
    await loadTabData();
    renderView(container, ctx);
  });

  container.querySelector("#btn-ref-r2")?.addEventListener("click", async () => {
    await loadTabData();
    renderView(container, ctx);
    showToast("تم تحديث الخزنة.", "info");
  });

  container.querySelectorAll("[data-del-r2]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const key = btn.getAttribute("data-del-r2");
      const ok = await confirmAction({ title: "حذف ملف من R2", message: `حذف (${key}) نهائياً؟`, danger: true });
      if (!ok) return;
      await deleteFromBridge(key);
      showToast("تم حذف الملف.", "success");
      await loadTabData();
      renderView(container, ctx);
    });
  });

  container.querySelectorAll("[data-del-rel]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const rel = state.releases.find((r) => r.id === btn.getAttribute("data-del-rel"));
      if (!rel) return;
      const ok = await confirmAction({ title: "حذف الإصدار", message: `حذف v${rel.versionName}؟`, danger: true });
      if (!ok) return;
      await deleteDoc(doc(db, "app_releases", rel.id));
      if (rel.apkKey) await deleteFromBridge(rel.apkKey).catch(() => {});
      await loadTabData();
      renderView(container, ctx);
    });
  });

  container.querySelector("#btn-pub-apk")?.addEventListener("click", () => {
    let apkUrl = "";
    let apkKey = "";
    openModal({
      title: "نشر تحديث داخلي جديد (APK)",
      icon: "upload-cloud",
      bodyHtml: `
        <div class="form-grid">
          <div class="form-group"><label class="form-label">الإصدار *</label><input type="text" id="rl-vn" class="form-control ltr-text" placeholder="1.0.1" /></div>
          <div class="form-group"><label class="form-label">رقم البناء *</label><input type="number" id="rl-vc" class="form-control" value="${safeNumber(state.releases[0]?.versionCode) + 1}" /></div>
          <div class="form-group full-span">
            <label class="form-label">رفع ملف APK</label>
            <input type="file" id="rl-file" accept=".apk" class="form-control" />
            <div id="rl-pw" class="hidden" style="margin-top:6px;"><div class="progress-track"><div id="rl-pf" class="progress-fill"></div></div><small id="rl-pt" class="form-hint"></small></div>
          </div>
          <div class="form-group full-span"><label class="form-label">رابط APK</label><input type="url" id="rl-url" class="form-control ltr-text" /></div>
          <div class="form-group full-span"><label class="form-label">التحسينات</label><textarea id="rl-log" class="form-control"></textarea></div>
          <div class="form-group full-span">
            <label class="check-pill"><input type="checkbox" id="rl-mand" /><span>تحديث إجباري</span></label>
          </div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" id="rl-c">إلغاء</button><button type="button" class="btn btn-primary" id="rl-s">نشر</button>`
    });

    document.getElementById("rl-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      document.getElementById("rl-pw").classList.remove("hidden");
      try {
        const res = await uploadToBridge(file, "public/apk", {
          onProgress: (p) => {
            document.getElementById("rl-pf").style.width = `${p}%`;
            document.getElementById("rl-pt").textContent = `${p}%`;
          }
        });
        apkUrl = safeUrl(res.url);
        apkKey = res.key;
        document.getElementById("rl-url").value = apkUrl;
      } catch (err) { showToast(err.message, "danger"); }
    });

    document.getElementById("rl-c").onclick = closeModal;
    document.getElementById("rl-s").onclick = async (e) => {
      const btn = e.currentTarget;
      const versionName = document.getElementById("rl-vn").value.trim();
      const versionCode = safeNumber(document.getElementById("rl-vc").value, NaN);
      const url = safeUrl(document.getElementById("rl-url").value.trim());
      if (!versionName || !Number.isInteger(versionCode) || versionCode < 1 || !url) {
        return showToast("أكمل بيانات الإصدار: رقم بناء صحيح موجب ورابط APK آمن (https).", "warning");
      }
      const ok = await confirmAction({
        title: `نشر تحديث v${versionName}`,
        message: "هل أنت متأكد من نشر هذا التحديث وإرسال إشعار لكل المستخدمين وحذف نسخ APK السابقة؟",
        confirmText: "نعم، نشر الآن",
        cancelText: "تراجع",
        danger: true
      });
      if (!ok) return;
      runButtonAction(btn, async () => {
        const releasePayload = {
          versionName, versionCode, apkUrl: url, apkKey,
          changelog: document.getElementById("rl-log").value.trim(),
          mandatory: document.getElementById("rl-mand").checked
        };
        try {
          // عبر الجسر حصراً حتى يصل إشعار التحديث للمستخدمين فوراً
          const res = await publishAppRelease(releasePayload);
          if (res?.notify?.sent) showToast("أُرسل إشعار التحديث للمستخدمين.", "success");
          else if (!res?.notify?.duplicate) showToast("نُشر الإصدار؛ إشعار التحديث لم يُرسل: " + (res?.notify?.error || "غير معروف"), "warning");
        } catch (err) {
          showToast("تعذر النشر عبر الجسر: " + err.message, "danger");
          return false;
        }
        await savePublicSettings({ appLinks: { directApkUrl: url, directApkEnabled: true } });
        // استبدال لا تراكم: احذف ملفات APK للإصدارات السابقة من R2
        for (const rel of state.releases || []) {
          if (rel.apkKey && rel.apkKey !== apkKey) {
            await deleteFromBridge(rel.apkKey).catch(() => {});
            await setDoc(doc(db, "app_releases", rel.id), { apkKey: "", active: false }, { merge: true }).catch(() => {});
          }
        }
        closeModal();
        showToast(`تم نشر v${versionName}.`, "success");
        await loadTabData();
        renderView(container, ctx);
        return true;
      }, { loadingText: "جارٍ النشر...", doneText: "تم النشر" });
    };
  });
}

/* مفاتيح الميزات داخل استوديو المطور أيضاً (نفس سجل شاشة «الميزات»
 * ومصدر الحقيقة نفسه عند الجسر): مركز تحديثات العملاء والشحن وكل
 * ميزة تظهر هنا وتعمل تشغيلاً/إطفاءً بضغطة. */
function renderFeaturesTab() {
  return `
    <section class="glass-card section-card">
      <h3 class="section-title" style="margin-bottom:12px;"><i data-lucide="toggle-right"></i><span>مفاتيح الميزات (إخفاء/إظهار بضغطة)</span></h3>
      <p class="form-hint" style="margin-bottom:12px;">الإطفاء يخفي الميزة عن غير المطور فوراً دون حذف بياناتها؛ المطور يراها دائماً كمعاينة. الحفظ عبر الجسر.</p>
      <div class="form-group" style="gap:10px;">
        ${FEATURE_CATALOG.map((f) => `
          <div class="switch-row feature-row">
            <span>
              <strong>${escapeHtml(f.label)}</strong>
              ${f.critical ? `<span class="badge badge-warning">مصيرية</span>` : ""}
              <span class="feature-desc">${escapeHtml(f.desc)}</span>
              <span class="feature-desc ltr-text">${escapeHtml(f.key)}</span>
            </span>
            <label class="switch-control" aria-label="${escapeHtml(f.label)}">
              <input type="checkbox" data-dev-feature-key="${escapeHtml(f.key)}" ${flag(f.key) ? "checked" : ""} ${f.key === "store.guest_checkout" ? "disabled title=\"ملغي بقرار الإدارة\"" : ""} />
              <span class="switch-slider"></span>
            </label>
          </div>`).join("")}
      </div>
    </section>`;
}

function bindFeaturesTab(container, ctx) {
  container.querySelectorAll("[data-dev-feature-key]").forEach((input) => {
    input.addEventListener("change", async () => {
      const key = input.getAttribute("data-dev-feature-key");
      const metaF = FEATURE_CATALOG.find((f) => f.key === key);
      const on = input.checked;
      if (metaF?.critical || metaF?.major) {
        const ok = await confirmAction({
          title: on ? `تفعيل «${metaF.label}»` : `إيقاف «${metaF.label}»`,
          message: `هل أنت متأكد من ${on ? "تفعيل" : "إيقاف"} هذه الميزة الحساسة فوراً؟`,
          confirmText: on ? "نعم، تفعيل" : "نعم، إيقاف",
          cancelText: "تراجع",
          danger: !on
        });
        if (!ok) { input.checked = !on; return; }
      }
      input.disabled = true;
      input.setAttribute("aria-busy", "true");
      try {
        await setFeatureFlag(key, on);
        showToast(`${on ? "أُظهرت" : "أُخفيت"} «${metaF?.label || key}».`, "success");
        renderView(container, ctx);
      } catch (err) {
        input.checked = !on;
        input.disabled = false;
        input.removeAttribute("aria-busy");
        showToast(err?.message || "تعذر تبديل المفتاح ولم يتغير شيء.", "danger");
      }
    });
  });
}
