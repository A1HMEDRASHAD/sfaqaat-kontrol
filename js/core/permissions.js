import {
  db,
  doc,
  getDoc,
  addDoc,
  collection,
  serverTimestamp
} from "./firebase-client.js";

export const PRIMARY_DEV_EMAIL = "rawialshamal@gmail.com";
export const PRIMARY_ADMIN_EMAIL = "safaqatkitabiya@gmail.com";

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
  role: "guest", // developer | admin | staff | denied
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

  if (email === PRIMARY_DEV_EMAIL) {
    currentAccess = {
      ...base,
      role: "developer",
      roleLabel: "المطور الرئيسي",
      permissions: { all: true }
    };
    return currentAccess;
  }

  const devSnap = await getDoc(doc(db, "dev_accounts", email));
  if (devSnap.exists() && devSnap.data().active === true) {
    currentAccess = {
      ...base,
      role: "developer",
      roleLabel: "مطور احتياطي",
      permissions: { all: true }
    };
    return currentAccess;
  }

  if (email === PRIMARY_ADMIN_EMAIL) {
    currentAccess = {
      ...base,
      role: "admin",
      roleLabel: "إدارة الدار",
      permissions: { all: true }
    };
    return currentAccess;
  }

  const adminSnap = await getDoc(doc(db, "admin_accounts", email));
  if (adminSnap.exists() && adminSnap.data().active === true) {
    currentAccess = {
      ...base,
      role: "admin",
      roleLabel: "مدير الدار",
      permissions: { all: true }
    };
    return currentAccess;
  }

  const staffSnap = await getDoc(doc(db, "staff_accounts", email));
  if (staffSnap.exists() && staffSnap.data().active === true) {
    const data = staffSnap.data();
    currentAccess = {
      ...base,
      role: "staff",
      roleLabel: data.jobTitle || "موظف",
      permissions: data.permissions || {}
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

export function can(permissionKey) {
  if (currentAccess.role === "developer" || currentAccess.role === "admin") {
    return true;
  }
  if (currentAccess.role === "staff") {
    return currentAccess.permissions?.[permissionKey] === true;
  }
  return false;
}

export function isDeveloper() {
  return currentAccess.role === "developer";
}

export function isAdminOrDev() {
  return currentAccess.role === "developer" || currentAccess.role === "admin";
}

/**
 * توثيق تلقائي لنشاط الموظفين والإدارة (نشاط المطور محجوب تماماً عن الجميع)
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
