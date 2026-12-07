import {
  db,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  deleteDoc,
  serverTimestamp
} from "../core/firebase-client.js";
import {
  uploadToBridge,
  deleteFromBridge,
  getBridgeHealth,
  getStorageStats,
  listStorageFiles
} from "../core/bridge-client.js";
import {
  isDeveloper,
  PRIMARY_DEV_EMAIL,
  PRIMARY_ADMIN_EMAIL,
  logAudit
} from "../core/permissions.js";
import {
  AppStore,
  DEFAULT_LABELS,
  saveLabels,
  saveRuntimeSettings,
  savePublicSettings
} from "../core/store.js";
import {
  refreshIcons,
  escapeHtml,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  formatBytes,
  formatDateArabic
} from "../core/ui.js";

const LABEL_DESCRIPTIONS = {
  appName: "الاسم الجذري للتطبيق (حالياً: ص)",
  siteName: "الاسم الرسمي للموقع والدار",
  controlTitle: "عنوان لوحة التحكم",
  booksSection: "مسمى قسم الكتب والإصدارات",
  ebooksSection: "مسمى قسم الكتب الإلكترونية",
  accessoriesSection: "مسمى قسم الإكسسوارات",
  authorsSection: "مسمى قسم المؤلفين",
  offersSection: "مسمى قسم العروض والباكجات",
  eventsSection: "مسمى قسم المعارض والفعاليات",
  podcastSection: "مسمى قسم البودكاست",
  readInAppBtn: "نص زر القراءة في التطبيق",
  buyPaperBtn: "نص زر شراء النسخة الورقية",
  confirmWhatsappBtn: "نص زر تأكيد الطلب عبر واتساب",
  similarBooksTitle: "عنوان قسم الكتب المقترحة أسفل صفحة الكتاب"
};

let state = {
  tab: "accounts", // accounts | labels | runtime | releases | storage
  devAccounts: [],
  adminAccounts: [],
  releases: [],
  devSecrets: {},
  storageStats: null,
  storageFiles: [],
  storagePrefix: "",
  bridgeHealth: null
};

export async function render(container) {
  if (!isDeveloper()) {
    container.innerHTML = `
      <div class="glass-card section-card">
        <div class="empty-state">
          <i data-lucide="shield-off"></i>
          <p>هذا القسم مقصور على حسابات المطور فقط.</p>
        </div>
      </div>
    `;
    refreshIcons(container);
    return;
  }

  await loadTabData();
  renderView(container);
}

async function loadTabData() {
  if (state.tab === "accounts") {
    const [dSnap, aSnap] = await Promise.all([
      getDocs(collection(db, "dev_accounts")),
      getDocs(collection(db, "admin_accounts"))
    ]);
    state.devAccounts = dSnap.docs.map((d) => ({ email: d.id, ...d.data() }));
    state.adminAccounts = aSnap.docs.map((d) => ({ email: d.id, ...d.data() }));
  } else if (state.tab === "runtime") {
    const secSnap = await getDoc(doc(db, "settings", "dev_studio")).catch(() => null);
    state.devSecrets = secSnap?.exists() ? secSnap.data() : {};
  } else if (state.tab === "releases") {
    const snap = await getDocs(collection(db, "app_releases"));
    state.releases = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(b.versionCode || 0) - Number(a.versionCode || 0));
  } else if (state.tab === "storage") {
    const [health, statsRes, filesRes] = await Promise.all([
      getBridgeHealth().catch(() => ({ ok: false })),
      getStorageStats().catch(() => null),
      listStorageFiles(state.storagePrefix).catch(() => ({ files: [] }))
    ]);
    state.bridgeHealth = health;
    state.storageStats = statsRes?.stats || null;
    state.storageFiles = filesRes?.files || [];
  }
}

function renderView(container) {
  container.innerHTML = `
    <div class="toolbar-row">
      <div class="tabs-bar">
        <button class="tab-btn ${state.tab === "accounts" ? "active" : ""}" data-dev-tab="accounts">
          <i data-lucide="shield-check"></i>
          <span>حسابات المطور والإدارة</span>
        </button>
        <button class="tab-btn ${state.tab === "labels" ? "active" : ""}" data-dev-tab="labels">
          <i data-lucide="type"></i>
          <span>محرر المسميات الجذري</span>
        </button>
        <button class="tab-btn ${state.tab === "runtime" ? "active" : ""}" data-dev-tab="runtime">
          <i data-lucide="cpu"></i>
          <span>التشغيل والدفع والصيانة</span>
        </button>
        <button class="tab-btn ${state.tab === "releases" ? "active" : ""}" data-dev-tab="releases">
          <i data-lucide="smartphone"></i>
          <span>التحديث الداخلي للتطبيق (APK)</span>
        </button>
        <button class="tab-btn ${state.tab === "storage" ? "active" : ""}" data-dev-tab="storage">
          <i data-lucide="hard-drive"></i>
          <span>خزنة R2 والجسر السحابي</span>
        </button>
      </div>
    </div>

    ${state.tab === "accounts" ? renderAccountsTab() : ""}
    ${state.tab === "labels" ? renderLabelsTab() : ""}
    ${state.tab === "runtime" ? renderRuntimeTab() : ""}
    ${state.tab === "releases" ? renderReleasesTab() : ""}
    ${state.tab === "storage" ? renderStorageTab() : ""}
  `;

  container.querySelectorAll("[data-dev-tab]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.tab = btn.getAttribute("data-dev-tab");
      await loadTabData();
      renderView(container);
    });
  });

  if (state.tab === "accounts") bindAccountsTab(container);
  if (state.tab === "labels") bindLabelsTab(container);
  if (state.tab === "runtime") bindRuntimeTab(container);
  if (state.tab === "releases") bindReleasesTab(container);
  if (state.tab === "storage") bindStorageTab(container);

  refreshIcons(container);
}

/* ============================================================================
 * 1. حسابات المطور الاحتياطية وحسابات إدارة الدار
 * ========================================================================== */

function renderAccountsTab() {
  return `
    <div class="two-col-grid">
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="key-round"></i><span>حسابات المطور الاحتياطية (سرية)</span></h3>
          <button id="btn-add-dev-acc" class="btn btn-gold btn-sm">
            <i data-lucide="plus"></i>
            <span>إضافة مطور احتياطي</span>
          </button>
        </div>

        <div class="switch-row" style="margin-bottom:10px;">
          <div>
            <strong class="ltr-text">${PRIMARY_DEV_EMAIL}</strong>
            <div class="text-muted" style="font-size:0.78rem;">الحساب الأساسي المحمي (غير قابل للحذف)</div>
          </div>
          <span class="badge badge-gold">أساسي</span>
        </div>

        ${state.devAccounts.map((acc) => `
          <div class="switch-row" style="margin-bottom:8px;">
            <div>
              <strong class="ltr-text">${escapeHtml(acc.email)}</strong>
              <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(acc.note || "حساب احتياطي")}</div>
            </div>
            <div class="actions-inline">
              <span class="badge ${acc.active ? "badge-success" : "badge-danger"}">${acc.active ? "نشط" : "موقوف"}</span>
              ${acc.email !== PRIMARY_DEV_EMAIL ? `
                <button class="btn btn-danger btn-sm" data-del-dev="${escapeHtml(acc.email)}">
                  <i data-lucide="trash-2"></i>
                  <span>حذف</span>
                </button>
              ` : ""}
            </div>
          </div>
        `).join("")}
      </section>

      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="shield"></i><span>حسابات إدارة الدار (المدراء)</span></h3>
          <button id="btn-add-admin-acc" class="btn btn-primary btn-sm">
            <i data-lucide="plus"></i>
            <span>إضافة حساب إدارة</span>
          </button>
        </div>

        <div class="switch-row" style="margin-bottom:10px;">
          <div>
            <strong class="ltr-text">${PRIMARY_ADMIN_EMAIL}</strong>
            <div class="text-muted" style="font-size:0.78rem;">حساب الإدارة الأساسي للدار</div>
          </div>
          <span class="badge badge-info">إدارة رئيسية</span>
        </div>

        ${state.adminAccounts.map((acc) => `
          <div class="switch-row" style="margin-bottom:8px;">
            <div>
              <strong class="ltr-text">${escapeHtml(acc.email)}</strong>
              <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(acc.name || "مدير إضافي")}</div>
            </div>
            <div class="actions-inline">
              <span class="badge ${acc.active ? "badge-success" : "badge-danger"}">${acc.active ? "نشط" : "موقوف"}</span>
              ${acc.email !== PRIMARY_ADMIN_EMAIL ? `
                <button class="btn btn-danger btn-sm" data-del-admin="${escapeHtml(acc.email)}">
                  <i data-lucide="trash-2"></i>
                  <span>حذف</span>
                </button>
              ` : ""}
            </div>
          </div>
        `).join("")}
      </section>
    </div>
  `;
}

function bindAccountsTab(container) {
  container.querySelector("#btn-add-dev-acc").onclick = () => {
    openModal({
      title: "إضافة حساب مطور احتياطي",
      icon: "key-round",
      size: "sm",
      bodyHtml: `
        <div class="form-group">
          <label class="form-label">البريد الإلكتروني الاحتياطي (Google) *</label>
          <input type="email" id="new-dev-email" class="form-control ltr-text" placeholder="backup@gmail.com" />
        </div>
        <div class="form-group">
          <label class="form-label">ملاحظة تعريفية</label>
          <input type="text" id="new-dev-note" class="form-control" placeholder="مثال: حساب الطوارئ الشخصي" />
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-ghost" id="btn-nd-cancel"><span>إلغاء</span></button>
        <button type="button" class="btn btn-gold" id="btn-nd-save"><i data-lucide="check"></i><span>إضافة الحساب</span></button>
      `
    });
    document.getElementById("btn-nd-cancel").onclick = closeModal;
    document.getElementById("btn-nd-save").onclick = async () => {
      const email = document.getElementById("new-dev-email").value.trim().toLowerCase();
      if (!email || !email.includes("@")) return showToast("بريد غير صالح.", "warning");
      await setDoc(doc(db, "dev_accounts", email), {
        email,
        note: document.getElementById("new-dev-note").value.trim(),
        active: true,
        createdAt: serverTimestamp()
      });
      await logAudit("add_dev_account", "dev_account", email, `إضافة مطور احتياطي ${email}`);
      closeModal();
      showToast("تمت إضافة حساب المطور الاحتياطي.", "success");
      await loadTabData();
      renderView(container);
    };
  };

  container.querySelector("#btn-add-admin-acc").onclick = () => {
    openModal({
      title: "إضافة حساب إدارة دار جديد",
      icon: "shield",
      size: "sm",
      bodyHtml: `
        <div class="form-group">
          <label class="form-label">البريد الإلكتروني للمدير (Google) *</label>
          <input type="email" id="new-adm-email" class="form-control ltr-text" placeholder="manager@gmail.com" />
        </div>
        <div class="form-group">
          <label class="form-label">الاسم / الصفة</label>
          <input type="text" id="new-adm-name" class="form-control" placeholder="مثال: نائب مدير الدار" />
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-ghost" id="btn-na-cancel"><span>إلغاء</span></button>
        <button type="button" class="btn btn-primary" id="btn-na-save"><i data-lucide="check"></i><span>اعتماد المدير</span></button>
      `
    });
    document.getElementById("btn-na-cancel").onclick = closeModal;
    document.getElementById("btn-na-save").onclick = async () => {
      const email = document.getElementById("new-adm-email").value.trim().toLowerCase();
      if (!email || !email.includes("@")) return showToast("بريد غير صالح.", "warning");
      await setDoc(doc(db, "admin_accounts", email), {
        email,
        name: document.getElementById("new-adm-name").value.trim(),
        active: true,
        createdAt: serverTimestamp()
      });
      await logAudit("add_admin_account", "admin_account", email, `إضافة حساب إدارة ${email}`);
      closeModal();
      showToast("تمت إضافة حساب الإدارة بنجاح.", "success");
      await loadTabData();
      renderView(container);
    };
  };

  container.querySelectorAll("[data-del-dev]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const email = btn.getAttribute("data-del-dev");
      const ok = await confirmAction({
        title: "حذف حساب مطور احتياطي",
        message: `سيتم سحب صلاحية المطور من (${email}). هل أنت متأكد؟`,
        danger: true
      });
      if (!ok) return;
      await deleteDoc(doc(db, "dev_accounts", email));
      showToast("تم حذف الحساب الاحتياطي.", "success");
      await loadTabData();
      renderView(container);
    });
  });

  container.querySelectorAll("[data-del-admin]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const email = btn.getAttribute("data-del-admin");
      const ok = await confirmAction({
        title: "حذف حساب إدارة",
        message: `سيتم سحب صلاحية الإدارة من (${email}). هل أنت متأكد؟`,
        danger: true
      });
      if (!ok) return;
      await deleteDoc(doc(db, "admin_accounts", email));
      showToast("تم سحب صلاحية الإدارة.", "success");
      await loadTabData();
      renderView(container);
    });
  });
}

/* ============================================================================
 * 2. محرر المسميات الجذري (حصري للمطور)
 * ========================================================================== */

function renderLabelsTab() {
  const labels = AppStore.labels;
  return `
    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="type"></i><span>محرر المسميات الجذري للمنظومة</span></h3>
        <button id="btn-reset-labels" class="btn btn-ghost btn-sm">
          <i data-lucide="rotate-ccw"></i>
          <span>استعادة الافتراضي</span>
        </button>
      </div>

      <div class="form-grid">
        ${Object.entries(LABEL_DESCRIPTIONS).map(([key, desc]) => `
          <div class="form-group">
            <label class="form-label">${desc}</label>
            <input type="text" class="form-control" data-label-key="${key}" value="${escapeHtml(labels[key] ?? DEFAULT_LABELS[key] ?? "")}" />
          </div>
        `).join("")}
      </div>

      <div style="margin-top:18px;display:flex;justify-content:flex-end;">
        <button id="btn-save-labels" class="btn btn-gold">
          <i data-lucide="save"></i>
          <span>اعتماد المسميات فوراً في الموقع والتطبيق</span>
        </button>
      </div>
    </section>
  `;
}

function bindLabelsTab(container) {
  container.querySelector("#btn-save-labels").onclick = async () => {
    const ok = await confirmAction({
      title: "تحديث المسميات الجذرية",
      message: "ستتغير المسميات المحددة في الموقع العام والتطبيق ولوحة التحكم فور الحفظ. متابعة؟"
    });
    if (!ok) return;

    const updated = {};
    container.querySelectorAll("[data-label-key]").forEach((inp) => {
      updated[inp.getAttribute("data-label-key")] = inp.value.trim();
    });
    await saveLabels(updated);
    await logAudit("update_labels", "settings", "labels", "تحديث مسميات المنصة من استوديو المطور");
    showToast("تم اعتماد المسميات الجديدة بنجاح.", "success");
  };

  container.querySelector("#btn-reset-labels").onclick = async () => {
    const ok = await confirmAction({
      title: "استعادة المسميات الافتراضية",
      message: "سيتم إرجاع جميع المسميات إلى قيمها الافتراضية الرسمية.",
      danger: true
    });
    if (!ok) return;
    await saveLabels({ ...DEFAULT_LABELS });
    showToast("تمت استعادة المسميات الافتراضية.", "success");
    renderView(container);
  };
}

/* ============================================================================
 * 3. إعدادات التشغيل والدفع والصيانة والحد الأقصى للأجهزة
 * ========================================================================== */

function renderRuntimeTab() {
  const rt = AppStore.runtimeSettings;
  const sec = state.devSecrets || {};

  return `
    <div class="two-col-grid">
      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="sliders"></i><span>أوضاع الدفع والأجهزة والصيانة</span></h3>
        </div>
        <div class="form-grid">
          <div class="form-group full-span">
            <div class="switch-row">
              <span>تفعيل وضع الصيانة العام (إيقاف مؤقت للزوار)</span>
              <label class="switch-control">
                <input type="checkbox" id="rt-maint-on" ${rt.maintenanceMode ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>

          <div class="form-group full-span">
            <label class="form-label">رسالة وضع الصيانة</label>
            <input type="text" id="rt-maint-msg" class="form-control" value="${escapeHtml(rt.maintenanceMessage || "")}" />
          </div>

          <div class="form-group">
            <label class="form-label">وضع دفع المتجر الورقي (الموقع)</label>
            <select id="rt-pay-web" class="form-control">
              <option value="whatsapp_cod" ${rt.paymentModeWeb === "whatsapp_cod" ? "selected" : ""}>فواتير واتساب / الدفع عند الاستلام</option>
              <option value="gateway_live" ${rt.paymentModeWeb === "gateway_live" ? "selected" : ""}>بوابة دفع إلكترونية (بطاقات / فودافون كاش)</option>
            </select>
          </div>

          <div class="form-group">
            <label class="form-label">وضع اشتراكات التطبيق</label>
            <select id="rt-pay-app" class="form-control">
              <option value="manual_admin" ${rt.paymentModeApp === "manual_admin" ? "selected" : ""}>تفعيل إداري عبر البريد الإلكتروني</option>
              <option value="google_play_billing" ${rt.paymentModeApp === "google_play_billing" ? "selected" : ""}>Google Play Billing (الربط الرسمي)</option>
            </select>
          </div>

          <div class="form-group full-span">
            <label class="form-label">الحد الافتراضي للأجهزة لكل اشتراك (جهاز رئيسي + إضافية)</label>
            <input type="number" min="1" max="20" id="rt-max-devices" class="form-control" value="${rt.defaultMaxDevices ?? 5}" />
          </div>
        </div>
      </section>

      <section class="glass-card section-card">
        <div class="section-header">
          <h3 class="section-title"><i data-lucide="plug"></i><span>مقبس الربط المستقبلي لبوابات الدفع (Payment Adapter)</span></h3>
        </div>
        <div class="form-grid">
          <div class="form-group full-span">
            <label class="form-label">مزود الدفع المستقبلي للويب (مثل Paymob / Tap / Moyasar)</label>
            <input type="text" id="sec-gw-provider" class="form-control ltr-text" value="${escapeHtml(sec.gatewayProvider || "")}" placeholder="paymob / tap / moyasar" />
          </div>
          <div class="form-group full-span">
            <label class="form-label">المفتاح العام للبوابة (Public Key)</label>
            <input type="text" id="sec-gw-pub" class="form-control ltr-text" value="${escapeHtml(sec.gatewayPublicKey || "")}" />
          </div>
          <div class="form-group full-span">
            <label class="form-label">معرّف التاجر أو التكامل (Integration ID)</label>
            <input type="text" id="sec-gw-int" class="form-control ltr-text" value="${escapeHtml(sec.gatewayIntegrationId || "")}" />
          </div>
        </div>
      </section>
    </div>

    <div style="display:flex;justify-content:flex-end;">
      <button id="btn-save-runtime" class="btn btn-primary btn-lg">
        <i data-lucide="save"></i>
        <span>حفظ إعدادات التشغيل</span>
      </button>
    </div>
  `;
}

function bindRuntimeTab(container) {
  container.querySelector("#btn-save-runtime").onclick = async () => {
    const ok = await confirmAction({
      title: "حفظ إعدادات التشغيل",
      message: "تؤثر هذه الإعدادات على وضع الصيانة ونظام الدفع وعدد الأجهزة المسموح بها. متابعة؟"
    });
    if (!ok) return;

    await saveRuntimeSettings({
      maintenanceMode: container.querySelector("#rt-maint-on").checked,
      maintenanceMessage: container.querySelector("#rt-maint-msg").value.trim(),
      paymentModeWeb: container.querySelector("#rt-pay-web").value,
      paymentModeApp: container.querySelector("#rt-pay-app").value,
      defaultMaxDevices: Math.max(1, Number(container.querySelector("#rt-max-devices").value || 5))
    });

    await setDoc(doc(db, "settings", "dev_studio"), {
      gatewayProvider: container.querySelector("#sec-gw-provider").value.trim(),
      gatewayPublicKey: container.querySelector("#sec-gw-pub").value.trim(),
      gatewayIntegrationId: container.querySelector("#sec-gw-int").value.trim(),
      updatedAt: serverTimestamp()
    }, { merge: true });

    await logAudit("update_runtime", "settings", "runtime", "تحديث إعدادات التشغيل والدفع والصيانة");
    showToast("تم حفظ إعدادات التشغيل بنجاح.", "success");
  };
}

/* ============================================================================
 * 4. إدارة التحديث الداخلي للتطبيق (In-App APK Updater)
 * ========================================================================== */

function renderReleasesTab() {
  return `
    <section class="glass-card section-card">
      <div class="section-header">
        <h3 class="section-title"><i data-lucide="smartphone"></i><span>إصدارات التحديث الداخلي للتطبيق</span></h3>
        <button id="btn-add-release" class="btn btn-primary">
          <i data-lucide="upload-cloud"></i>
          <span>نشر إصدار تحديث جديد (APK)</span>
        </button>
      </div>

      ${state.releases.length === 0 ? `
        <div class="empty-state">
          <i data-lucide="smartphone"></i>
          <p>لم يتم رفع أي إصدار للتطبيق بعد. عند نشر إصدار جديد سيتحقق التطبيق منه تلقائياً ويُشعر المستخدم بالتحديث.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>الإصدار</th>
                <th>رقم البناء (Code)</th>
                <th>نوع التحديث</th>
                <th>ملخص التحسينات</th>
                <th>تاريخ النشر</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${state.releases.map((r) => `
                <tr>
                  <td><strong class="ltr-text">v${escapeHtml(r.versionName)}</strong></td>
                  <td><span class="badge badge-info">${r.versionCode}</span></td>
                  <td>
                    <span class="badge ${r.mandatory ? "badge-danger" : "badge-success"}">
                      ${r.mandatory ? "إجباري" : "اختياري"}
                    </span>
                  </td>
                  <td>${escapeHtml((r.changelog || "").slice(0, 80))}</td>
                  <td>${formatDateArabic(r.createdAt)}</td>
                  <td>
                    <div class="actions-inline">
                      ${r.apkUrl ? `
                        <a href="${escapeHtml(r.apkUrl)}" target="_blank" class="btn btn-ghost btn-sm">
                          <i data-lucide="download"></i>
                          <span>تحميل</span>
                        </a>
                      ` : ""}
                      <button class="btn btn-danger btn-sm" data-del-release="${r.id}">
                        <i data-lucide="trash-2"></i>
                        <span>حذف</span>
                      </button>
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    </section>
  `;
}

function bindReleasesTab(container) {
  container.querySelector("#btn-add-release").onclick = () => {
    let apkUrl = "";
    let apkKey = "";

    openModal({
      title: "نشر تحديث داخلي جديد للتطبيق",
      icon: "upload-cloud",
      bodyHtml: `
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">اسم الإصدار * (مثال: 1.0.1)</label>
            <input type="text" id="rel-ver-name" class="form-control ltr-text" placeholder="1.0.1" />
          </div>
          <div class="form-group">
            <label class="form-label">رقم البناء الرقمي * (يزداد مع كل تحديث)</label>
            <input type="number" min="1" id="rel-ver-code" class="form-control" value="${(state.releases[0]?.versionCode || 0) + 1}" />
          </div>
          <div class="form-group full-span">
            <label class="form-label">رفع ملف APK مباشرة إلى خزنة R2</label>
            <div class="upload-box">
              <input type="file" id="rel-apk-file" accept=".apk,application/vnd.android.package-archive" class="form-control" />
              <div id="rel-prog-wrap" class="hidden">
                <div class="progress-track"><div id="rel-prog-fill" class="progress-fill"></div></div>
                <small id="rel-prog-text" class="form-hint">0%</small>
              </div>
            </div>
          </div>
          <div class="form-group full-span">
            <label class="form-label">أو رابط مباشر لملف APK (يُعبّأ تلقائياً بعد الرفع)</label>
            <input type="url" id="rel-apk-url" class="form-control ltr-text" />
          </div>
          <div class="form-group full-span">
            <label class="form-label">ما الجديد في هذا التحديث؟</label>
            <textarea id="rel-changelog" class="form-control" placeholder="تحسينات في القارئ والبودكاست وإصلاحات عامة..."></textarea>
          </div>
          <div class="form-group full-span">
            <label class="check-pill">
              <input type="checkbox" id="rel-mandatory" />
              <span>تحديث إجباري (يطلب من المستخدم التحديث للمتابعة)</span>
            </label>
          </div>
          <div class="form-group full-span">
            <label class="check-pill">
              <input type="checkbox" id="rel-sync-site" checked />
              <span>تحديث رابط تحميل APK في الموقع العام تلقائياً بهذا الإصدار</span>
            </label>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-ghost" id="btn-rel-cancel"><span>إلغاء</span></button>
        <button type="button" class="btn btn-primary" id="btn-rel-save"><i data-lucide="rocket"></i><span>نشر الإصدار</span></button>
      `
    });

    document.getElementById("rel-apk-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const wrap = document.getElementById("rel-prog-wrap");
      const fill = document.getElementById("rel-prog-fill");
      const txt = document.getElementById("rel-prog-text");
      wrap.classList.remove("hidden");
      try {
        const res = await uploadToBridge(file, "public/apk", {
          onProgress: (pct) => {
            fill.style.width = `${pct}%`;
            txt.textContent = `جاري رفع ملف APK... ${pct}%`;
          }
        });
        apkUrl = res.url;
        apkKey = res.key;
        document.getElementById("rel-apk-url").value = apkUrl;
        txt.textContent = "اكتمل رفع ملف التحديث بنجاح.";
        showToast("تم رفع ملف APK في الجسر السحابي.", "success");
      } catch (err) {
        txt.textContent = err.message;
        showToast(err.message, "danger");
      }
    });

    document.getElementById("btn-rel-cancel").onclick = closeModal;
    document.getElementById("btn-rel-save").onclick = async () => {
      const versionName = document.getElementById("rel-ver-name").value.trim();
      const versionCode = Number(document.getElementById("rel-ver-code").value || 0);
      const finalUrl = document.getElementById("rel-apk-url").value.trim();
      if (!versionName || !versionCode || !finalUrl) {
        showToast("يرجى إكمال رقم الإصدار ورابط ملف APK.", "warning");
        return;
      }

      await addDoc(collection(db, "app_releases"), {
        versionName,
        versionCode,
        apkUrl: finalUrl,
        apkKey,
        changelog: document.getElementById("rel-changelog").value.trim(),
        mandatory: document.getElementById("rel-mandatory").checked,
        active: true,
        createdAt: serverTimestamp()
      });

      if (document.getElementById("rel-sync-site").checked) {
        await savePublicSettings({
          appLinks: {
            directApkUrl: finalUrl,
            directApkEnabled: true
          }
        });
      }

      await logAudit("publish_release", "release", versionName, `نشر تحديث التطبيق v${versionName}`);
      closeModal();
      showToast(`تم نشر الإصدار v${versionName} بنجاح.`, "success");
      await loadTabData();
      renderView(container);
    };
  };

  container.querySelectorAll("[data-del-release]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const rel = state.releases.find((r) => r.id === btn.getAttribute("data-del-release"));
      if (!rel) return;
      const ok = await confirmAction({
        title: "حذف الإصدار",
        message: `هل تريد حذف الإصدار v${rel.versionName} وملفه من الخزنة؟`,
        danger: true
      });
      if (!ok) return;
      if (rel.apkKey) await deleteFromBridge(rel.apkKey).catch(() => {});
      await deleteDoc(doc(db, "app_releases", rel.id));
      showToast("تم حذف الإصدار.", "success");
      await loadTabData();
      renderView(container);
    });
  });
}

/* ============================================================================
 * 5. مراقب خزنة Cloudflare R2 ومستعرض الملفات
 * ========================================================================== */

function renderStorageTab() {
  const st = state.storageStats;
  const ok = state.bridgeHealth?.ok && state.bridgeHealth?.bucketConnected;

  return `
    <div class="kpi-grid">
      <div class="glass-card kpi-card">
        <div class="kpi-icon ${ok ? "green" : ""}"><i data-lucide="activity"></i></div>
        <div class="kpi-info">
          <span>حالة الجسر السحابي</span>
          <strong style="font-size:1.15rem;">${ok ? "متصل وسليم" : "غير متصل"}</strong>
        </div>
      </div>
      <div class="glass-card kpi-card">
        <div class="kpi-icon navy"><i data-lucide="files"></i></div>
        <div class="kpi-info">
          <span>إجمالي الملفات بالخزنة</span>
          <strong>${st?.totalFiles ?? 0}</strong>
        </div>
      </div>
      <div class="glass-card kpi-card">
        <div class="kpi-icon"><i data-lucide="hard-drive"></i></div>
        <div class="kpi-info">
          <span>المساحة المستخدمة</span>
          <strong>${formatBytes(st?.totalBytes || 0)}</strong>
        </div>
      </div>
      <div class="glass-card kpi-card">
        <div class="kpi-icon blue"><i data-lucide="book-lock"></i></div>
        <div class="kpi-info">
          <span>ملفات الكتب المحمية</span>
          <strong>${st?.breakdown?.books?.files ?? 0} (${formatBytes(st?.breakdown?.books?.bytes || 0)})</strong>
        </div>
      </div>
    </div>

    <section class="glass-card section-card">
      <div class="toolbar-row">
        <select id="r2-prefix-filter" class="form-control" style="max-width:280px;">
          <option value="" ${state.storagePrefix === "" ? "selected" : ""}>كل المجلدات</option>
          <option value="books/" ${state.storagePrefix === "books/" ? "selected" : ""}>الكتب المحمية (books/)</option>
          <option value="public/covers/" ${state.storagePrefix === "public/covers/" ? "selected" : ""}>الأغلفة (public/covers/)</option>
          <option value="public/avatars/" ${state.storagePrefix === "public/avatars/" ? "selected" : ""}>صور المؤلفين (public/avatars/)</option>
          <option value="public/apk/" ${state.storagePrefix === "public/apk/" ? "selected" : ""}>تحديثات التطبيق (public/apk/)</option>
        </select>
        <button id="btn-refresh-r2" class="btn btn-ghost">
          <i data-lucide="refresh-cw"></i>
          <span>تحديث الخزنة</span>
        </button>
      </div>

      ${state.storageFiles.length === 0 ? `
        <div class="empty-state"><p>لا توجد ملفات في هذا المسار.</p></div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>المسار (Key)</th><th>الحجم</th><th>تاريخ الرفع</th><th>إجراء</th></tr>
            </thead>
            <tbody>
              ${state.storageFiles.map((f) => `
                <tr>
                  <td class="ltr-text" style="font-size:0.84rem;">${escapeHtml(f.key)}</td>
                  <td>${formatBytes(f.size)}</td>
                  <td>${formatDateArabic(f.uploaded)}</td>
                  <td>
                    <button class="btn btn-danger btn-sm" data-del-r2="${escapeHtml(f.key)}">
                      <i data-lucide="trash-2"></i>
                      <span>حذف</span>
                    </button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    </section>
  `;
}

function bindStorageTab(container) {
  container.querySelector("#r2-prefix-filter").addEventListener("change", async (e) => {
    state.storagePrefix = e.target.value;
    await loadTabData();
    renderView(container);
  });

  container.querySelector("#btn-refresh-r2").onclick = async () => {
    await loadTabData();
    renderView(container);
    showToast("تم تحديث بيانات خزنة R2.", "info");
  };

  container.querySelectorAll("[data-del-r2]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const key = btn.getAttribute("data-del-r2");
      const ok = await confirmAction({
        title: "حذف ملف من الخزنة السحابية",
        message: `سيتم حذف الملف (${key}) نهائياً من Cloudflare R2. هل أنت متأكد؟`,
        danger: true
      });
      if (!ok) return;
      await deleteFromBridge(key);
      showToast("تم حذف الملف من الخزنة.", "success");
      await loadTabData();
      renderView(container);
    });
  });
}
