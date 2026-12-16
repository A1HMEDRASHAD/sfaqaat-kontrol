import {
  db,
  addDoc,
  collection,
  serverTimestamp
} from "./firebase-client.js";

/**
 * سياسة صلاحيات الكنترول (قرار أحمد 2026-12-16):
 * لا صلاحيات كنترول لغير أحمد ونازلي، وتعمل نازلي عبر حساب
 * المطور الرئيسي نفسه. لذلك لا يُمنح الدخول إلا لهذا الحساب،
 * وأي وثائق قديمة في dev_accounts / admin_accounts / staff_accounts
 * لا تمنح أي صلاحية بعد الآن (تبقى قابلة للحذف من الواجهة للتنظيف).
 *
 * تنبيه: هذه حماية واجهة فقط. الفرض الحقيقي يجب أن يكون في
 * قواعد Firestore وفي الجسر (راجع تقرير الإصلاح): منع كتابة
 * مجموعات الصلاحيات والبيانات الحساسة إلا للمطور الرئيسي.
 */
export const PRIMARY_DEV_EMAIL = "rawialshamal@gmail.com";

// مفاتيح صلاحيات الموظفين القديمة: للعرض والسحب فقط، لا تمنح دخولاً.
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
  role: "guest", // developer | denied
  roleLabel: "",
  permissions: {}
};

export function getAccessState() {
  return currentAccess;
}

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

  if (email === PRIMARY_DEV_EMAIL && user.emailVerified !== false) {
    currentAccess = {
      ...base,
      role: "developer",
      roleLabel: "المطور الرئيسي",
      permissions: { all: true }
    };
    return currentAccess;
  }

  currentAccess = {
    ...base,
    role: "denied",
    roleLabel: "غير مصرح",
    permissions: {}
  };
  return currentAccess;
}

export function can(_permissionKey) {
  return currentAccess.role === "developer";
}

export function isDeveloper() {
  return currentAccess.role === "developer";
}

// الاسم محفوظ لتوافق المستدعين؛ لم يعد هناك دور «مدير» منفصل.
export function isAdminOrDev() {
  return currentAccess.role === "developer";
}

/**
 * توثيق نشاط المطور الرئيسي.
 * ملاحظة: السجل يكتبه العميل حالياً؛ التدقيق الموثوق يحتاج كتابة خادمية
 * (قواعد Firestore/الجسر) حتى لا يمكن تزويره أو ابتلاع فشله.
 */
export async function logAudit(action, targetType, targetId = "", summary = "") {
  if (!currentAccess.authenticated) return;
  try {
    await addDoc(collection(db, "audit_logs"), {
      actorEmail: currentAccess.email,
      actorName: currentAccess.displayName,
      actorRole: currentAccess.role,
      visibility: "developer",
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
