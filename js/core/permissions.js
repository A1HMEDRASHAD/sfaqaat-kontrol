import {
  db,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp,
  onSnapshot
} from "./firebase-client.js";
import {
  sanitizePermissions,
  expandLegacyPermissions,
  adminDefaultPermissions,
  permissionDiff,
  normalizeEmail,
  LEGACY_PERMISSION_MAP
} from "./catalog.js";

/**
 * صلاحيات الكنترول الدقيقة (قرارات أحمد 2026-12-16، المرحلة الثانية):
 * - لا وصول إلا لأحمد ونازلي (حساب المطور الرئيسي) ومن يمنحه أحمد ببريد.
 * - المنح بالبريد فقط، بصلاحية لكل فعل (module.action)، بقوالب جاهزة
 *   وتعديل منفرد، وإيقاف فوري (active=false يقطع الدخول عند أول تحقق).
 * - منح الصلاحيات ومفاتيح الميزات للمطور وحده؛ لا تُمنح لبريد أبداً
 *   (sanitizePermissions تسقطها قبل الحفظ).
 * - دور «إدارة الدار» (role:"admin" في وثيقته) يأخذ وحدات العمل افتراضياً
 *   عدا المحاسبة وإشعارات تطبيق SAAD (app.notify) ومنح الصلاحيات والمفاتيح؛
 *   وما يُمنح صراحةً في وثيقته (كـ app.notify للمديرة) يُضاف فوق الافتراضي،
 *   وما يُسحب صراحةً (false) يُحذف منه.
 *
 * تنبيه: هذه طبقة الواجهة. الفرض الحقيقي يجب أن يكون أيضاً في
 * قواعد Firestore وفي الجسر (راجع تقرير المرحلة الثانية): الواجهة
 * وحدها لا تحمي البيانات.
 */
export const PRIMARY_DEV_EMAIL = "rawialshamal@gmail.com";

// مفاتيح الموظفين القديمة: للعرض والتحويل فقط.
export const STAFF_PERMISSION_KEYS = [
  { key: "books", label: "إدارة الكتب والإكسسوارات" },
  { key: "authors", label: "إدارة المؤلفين وربط الحسابات" },
  { key: "orders", label: "معالجة الطلبات والفواتير" },
  { key: "subscriptions", label: "إدارة الاشتراكات والباقات" },
  { key: "coupons", label: "إدارة العروض والباكجات والكوبونات" },
  { key: "events", label: "نشر الفعاليات والمعارض والمسابقات" },
  { key: "reviews", label: "إدارة التقييمات والتعليقات" },
  { key: "support", label: "الرد على تذاكر الدعم الفني" }
];

let currentAccess = {
  authenticated: false,
  uid: null,
  email: "",
  displayName: "",
  photoURL: "",
  role: "guest", // developer | admin | staff | denied | guest
  roleLabel: "",
  permissions: {}
};

export function getAccessState() {
  return currentAccess;
}

export function setCurrentPhotoURL(url) {
  if (currentAccess && currentAccess.authenticated) {
    currentAccess = { ...currentAccess, photoURL: String(url || "") };
  }
}

const ROLE_LABELS = {
  developer: "المطور الرئيسي",
  admin: "إدارة الدار",
  staff: "موظف مصرح",
  denied: "غير مصرح",
  guest: "زائر"
};

/** جنس الموظف من بيانات التوظيف (حقل ذكر/أنثى)؛ غيابه = "". */
async function employeeGender(email) {
  try {
    for (const field of ["accessEmail", "email"]) {
      const snap = await withTimeout(getDocs(query(collection(db, "employees"), where(field, "==", email))), 5000);
      const g = snap.docs[0]?.data()?.gender;
      if (["male", "female"].includes(g)) return g;
    }
  } catch (_) {}
  return "";
}

const withTimeout = (promise, ms = 8000) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error("انتهت مهلة التحقق من الصلاحيات.")), ms))
]);

export async function resolveAccessForUser(user) {
  if (!user || !user.email) {
    currentAccess = { authenticated: false, role: "guest", permissions: {} };
    return currentAccess;
  }

  const email = user.email.toLowerCase().trim();
  const base = {
    authenticated: true,
    uid: user.uid,
    email,
    displayName: user.displayName || email.split("@")[0],
    photoURL: user.photoURL || ""
  };

  // المطور أولاً قبل أي قراءة Firestore: تعليق قراءة الصورة كان يعلّق
  // الإقلاع كله على مؤشر التحميل رغم أن صلاحيته محسومة بالبريد.
  if (email === PRIMARY_DEV_EMAIL && user.emailVerified !== false) {
    currentAccess = {
      ...base,
      role: "developer",
      gender: "male",
      roleLabel: ROLE_LABELS.developer,
      permissions: { all: true }
    };
    return currentAccess;
  }

  // من منحه أحمد ببريد: وثيقة staff_accounts/{email} نشطة وبريد موثّق.
  // الإيقاف الفوري: active=false => لا دخول مهما كانت الصلاحيات.
  if (user.emailVerified === true) {
    try {
      const snap = await withTimeout(getDoc(doc(db, "staff_accounts", email)));
      if (snap.exists()) {
        const data = snap.data() || {};
        if (data.active !== false) {
          const role = data.role === "admin" ? "admin" : "staff";
          let permissions = expandLegacyPermissions(data.permissions || {});
          if (role === "admin") {
            permissions = { ...adminDefaultPermissions(), ...permissions };
            // سحب صريح من افتراضي الإدارة: false في الوثيقة يحذف الفعل
            for (const [k, v] of Object.entries(data.permissions || {})) {
              if (v === false) {
                delete permissions[k];
                if (k === "shipping.view") delete permissions["settings.shipping_view"];
                if (k === "shipping.edit" || k === "shipping.delete" || k === "shipping.test") {
                  delete permissions["settings.shipping"];
                }
              }
            }
          }
          currentAccess = {
            ...base,
            displayName: data.name || base.displayName,
            role,
            gender: ["male","female"].includes(data.gender) ? data.gender : await employeeGender(email),
            roleLabel: data.jobTitle || ROLE_LABELS[role],
            pinnedTools: Array.isArray(data.pinnedTools) ? data.pinnedTools : [],
            pinnedToolsByDev: Array.isArray(data.pinnedToolsByDev) ? data.pinnedToolsByDev : [],
            permissions: sanitizePermissions(permissions)
          };
          return currentAccess;
        }
      }
    } catch (err) {
      // تعذر قراءة وثيقة الصلاحيات = لا دخول (فشل مغلق، لا مفتوح)
      console.warn("Access lookup failed:", err?.message);
    }
  }

  currentAccess = {
    ...base,
    role: "denied",
    roleLabel: ROLE_LABELS.denied,
    permissions: {}
  };
  return currentAccess;
}

/**
 * فحص صلاحية دقيقة "books.edit"، أو مفتاح قديم "books"
 * (يكفي أي فعل من أفعال الوحدة) لتوافق الوحدات القائمة.
 */
export function can(permissionKey) {
  if (currentAccess.role === "developer") return true;
  if (!permissionKey) return false;
  if (currentAccess.permissions?.[permissionKey] === true) return true;
  if (!permissionKey.includes(".")) {
    // بوابة القسم بصلاحيات وحدته نفسها فقط (أمر أحمد 2026-12-23):
    // من لم يُمنح صلاحية القسم لا يظهر له خياره أصلاً، فلا تُفتح
    // الكتب بصلاحية أقسام/رفع ملفات، ولا الطلبات بإشعارات/شحن.
    const granular = (LEGACY_PERMISSION_MAP[permissionKey] || [])
      .filter((k) => k.startsWith(`${permissionKey}.`));
    if (granular.some((k) => currentAccess.permissions?.[k] === true)) return true;
    // أي فعل آخر مُفعّل صراحةً في الوحدة نفسها يفتح تبويبتها للعرض (تجاهل المسحوب بـ false)
    return Object.entries(currentAccess.permissions || {}).some(
      ([k, v]) => k.startsWith(`${permissionKey}.`) && v === true
    );
  }
  return false;
}

export function isDeveloper() {
  return currentAccess.role === "developer";
}

export function isAdminOrDev() {
  return currentAccess.role === "developer" || currentAccess.role === "admin";
}

/* ============================================================================
 * منح/سحب الصلاحيات — للمطور وحده، وكل خطوة مدققة
 * ========================================================================== */

function assertDeveloper() {
  if (!isDeveloper()) throw new Error("منح الصلاحيات للمطور وحده.");
}

/**
 * منح أو تعديل صلاحيات بريد. يعيد الفرق {added, removed} للتدقيق والعرض.
 * لا يمكن منح بريد المطور الرئيسي ولا صلاحيات devOnly (تُسقط صامتةً بالتنقية).
 */
export async function grantAccess(emailRaw, { name = "", jobTitle = "", role = "staff", gender = "", permissions = {} } = {}) {
  assertDeveloper();
  const email = normalizeEmail(emailRaw);
  if (!email) throw new Error("بريد غير صالح.");
  if (email === PRIMARY_DEV_EMAIL) throw new Error("حساب المطور الرئيسي لا يحتاج منحاً ولا يُعدَّل من هنا.");

  const clean = sanitizePermissions(permissions);
  // سحب صريح من افتراضي إدارة الدار: false يُحفظ كما هو حتى لا تعود
  // الصلاحية من الافتراضي عند كل دخول (sanitize وحدها تسقط false).
  if (role === "admin" && permissions && typeof permissions === "object") {
    for (const [k, v] of Object.entries(permissions)) {
      if (v === false && k.includes(".") && !k.startsWith("access.") && k !== "features.toggle") {
        clean[k] = false;
      }
    }
  }
  const ref = doc(db, "staff_accounts", email);
  const before = await getDoc(ref).catch(() => null);
  const beforePerms = before?.exists() ? expandLegacyPermissions(before.data().permissions || {}) : {};
  const diff = permissionDiff(beforePerms, clean);

  const accessPayload = {
    email,
    name: String(name || "").trim(),
    jobTitle: String(jobTitle || "").trim(),
    role: role === "admin" ? "admin" : "staff",
    gender: ["male", "female"].includes(gender) ? gender : "",
    permissions: clean,
    active: true,
    grantedBy: currentAccess.email,
    updatedAt: serverTimestamp()
  };
  // updateDoc يستبدل خريطة permissions كاملةً بدل دمجها، فيسري سحب أي صلاحية فعلاً
  if (before?.exists()) {
    await updateDoc(ref, accessPayload);
  } else {
    await setDoc(ref, { ...accessPayload, createdAt: serverTimestamp() });
  }

  await logAudit(
    before?.exists() ? "update_access" : "grant_access",
    "staff", email,
    `${before?.exists() ? "تعديل" : "منح"} صلاحيات ${email} (${role === "admin" ? "إدارة الدار" : "موظف"})` +
      (diff.added.length ? ` +${diff.added.join(",")}` : "") +
      (diff.removed.length ? ` -${diff.removed.join(",")}` : "")
  );
  return diff;
}

/** إيقاف فوري أو إعادة تفعيل: يقطع/يعيد الدخول عند أول تحقق تالٍ. */
export async function setAccessActive(emailRaw, active) {
  assertDeveloper();
  const email = normalizeEmail(emailRaw);
  if (!email || email === PRIMARY_DEV_EMAIL) throw new Error("بريد غير صالح للإيقاف.");
  await setDoc(doc(db, "staff_accounts", email), {
    active: active === true,
    updatedAt: serverTimestamp()
  }, { merge: true });
  await logAudit(active ? "reactivate_access" : "suspend_access", "staff", email,
    `${active ? "إعادة تفعيل" : "إيقاف فوري لـ"} ${email}`);
}

/** سحب كامل: حذف وثيقة الصلاحيات نهائياً. */
export async function revokeAccess(emailRaw) {
  assertDeveloper();
  const email = normalizeEmail(emailRaw);
  if (!email || email === PRIMARY_DEV_EMAIL) throw new Error("بريد غير صالح للسحب.");
  await deleteDoc(doc(db, "staff_accounts", email));
  await logAudit("revoke_access", "staff", email, `سحب صلاحيات ${email} نهائياً`);
}

/**
 * توثيق النشاط. نشاط المطور محجوب عن الإدارة (visibility: developer)،
 * ونشاط غيره ظاهر للإدارة. ملاحظة: السجل يكتبه العميل حالياً؛ التدقيق
 * الموثوق يحتاج كتابة خادمية (قواعد Firestore/الجسر).
 */
export async function logAudit(action, targetType, targetId = "", summary = "") {
  if (!currentAccess.authenticated) return;
  try {
    await addDoc(collection(db, "audit_logs"), {
      actorEmail: currentAccess.email,
      actorName: currentAccess.displayName,
      actorRole: currentAccess.role,
      visibility: currentAccess.role === "developer" ? "developer" : "admin",
      action,
      targetType,
      targetId: String(targetId || ""),
      summary,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    console.warn("Audit log skipped:", err?.message);
  }
}

/** تثبيت الأدوات: المستخدم يثبّت لنفسه، والمطوّر يثبّت للموظفين. */
export async function savePinnedTools(emailRaw, ids, { byDev = false } = {}) {
  const email = normalizeEmail(emailRaw);
  if (!email) throw new Error("بريد غير صالح.");
  if (byDev) assertDeveloper();
  else if (email !== currentAccess.email) throw new Error("التثبيت الشخصي لصاحبه فقط.");
  const clean = [...new Set((ids || []).map((x) => String(x || "").trim()).filter(Boolean))].slice(0, 12);
  const field = byDev ? "pinnedToolsByDev" : "pinnedTools";
  if (email === PRIMARY_DEV_EMAIL) {
    currentAccess = { ...currentAccess, [field]: clean };
    return clean;
  }
  await setDoc(doc(db, "staff_accounts", email), { [field]: clean, updatedAt: serverTimestamp() }, { merge: true });
  if (email === currentAccess.email) currentAccess = { ...currentAccess, [field]: clean };
  if (byDev) await logAudit("pin_tools", "staff", email, `تثبيت أدوات لـ ${email}: ${clean.join(", ") || "لا شيء"}`);
  return clean;
}
