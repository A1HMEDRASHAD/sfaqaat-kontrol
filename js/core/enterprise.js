/**
 * منطق النظام المؤسسي النقي (حضور/إجازات/رواتب/موظفون/محاسبة/مخزون/
 * مهام/تقارير): بلا Firebase وبلا DOM حتى يُختبر بـ node مباشرة،
 * وتستهلكه وحدة internal-system في الواجهة.
 * الفرض الحقيقي للصلاحيات يبقى في قواعد Firestore والجسر؛ هذا تحقق واجهة.
 */

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n) => Math.round(n * 100) / 100;

/* ================= التواريخ والفترات ================= */
export function isValidDateStr(s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
export function isValidPeriod(s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})$/);
  return Boolean(m) && +m[2] >= 1 && +m[2] <= 12;
}
/** أيام شاملة الطرفين؛ 0 إن كان النطاق غير صالح. */
export function inclusiveDays(from, to) {
  if (!isValidDateStr(from) || !isValidDateStr(to) || to < from) return 0;
  return Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
}
export function rangesOverlap(aFrom, aTo, bFrom, bTo) {
  return aFrom <= bTo && bFrom <= aTo;
}
export function eachDate(from, to, cap = 92) {
  const out = [];
  if (!inclusiveDays(from, to)) return out;
  for (let t = Date.parse(from); t <= Date.parse(to) && out.length < cap; t += 864e5) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/* ================= الموظفون ================= */
export const EMPLOYEE_STATUS_KEYS = ["active", "leave", "ended"];
export function validateEmployee(d) {
  const errors = [];
  const e = d || {};
  if (!String(e.name || "").trim()) errors.push("اسم الموظف إلزامي.");
  if (e.status && !EMPLOYEE_STATUS_KEYS.includes(e.status)) errors.push("حالة الموظف غير معروفة.");
  if (!(num(e.baseSalary) >= 0)) errors.push("الراتب الأساسي لا يكون سالباً.");
  if (e.hiredAt && !isValidDateStr(e.hiredAt)) errors.push("تاريخ التعيين بصيغة YYYY-MM-DD.");
  for (const [field, label] of [["email", "البريد"], ["accessEmail", "بريد دخول الكنترول"]]) {
    const v = String(e[field] || "").trim();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.toLowerCase())) errors.push(`${label} غير صالح.`);
  }
  if (e.gender && !["male", "female"].includes(e.gender)) errors.push("الجنس ذكر أو أنثى أو فارغ.");
  return errors;
}
/** موظف آخر يحمل نفس بريد الدخول/البريد (منع ربط حساب بموظفين). */
export function duplicateEmployee(employees, candidate, selfId = "") {
  const access = String(candidate?.accessEmail || "").trim().toLowerCase();
  const email = String(candidate?.email || "").trim().toLowerCase();
  if (!access && !email) return null;
  return (employees || []).find((e) => e.id !== selfId && (
    (access && String(e.accessEmail || "").toLowerCase() === access) ||
    (email && String(e.email || "").toLowerCase() === email)
  )) || null;
}

/* ================= الحضور والإجازات ================= */
export const ATTENDANCE_STATUS_KEYS = ["present", "absent", "late", "leave"];
/** معرّف حتمي: سجل واحد لكل موظف في اليوم، فالتسجيل الثاني تحديث لا ازدواج. */
export function attendanceDocId(employeeId, date) {
  return `${employeeId}_${date}`;
}
export function validateAttendance(d, todayStr = "") {
  const errors = [];
  const a = d || {};
  if (!String(a.employeeId || "").trim()) errors.push("اختر الموظف.");
  if (!isValidDateStr(a.date)) errors.push("تاريخ الحضور بصيغة YYYY-MM-DD إلزامي.");
  else if (todayStr && a.date > todayStr) errors.push("لا يُسجَّل حضور في المستقبل.");
  if (!ATTENDANCE_STATUS_KEYS.includes(a.status)) errors.push("حالة الحضور غير معروفة.");
  for (const f of ["checkIn", "checkOut"]) {
    if (a[f] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(a[f])) errors.push("وقت الحضور/الانصراف بصيغة HH:MM.");
  }
  if (a.checkIn && a.checkOut && a.checkOut < a.checkIn) errors.push("الانصراف قبل الحضور؛ راجع الوقتين.");
  return errors;
}
/** ملخص شهر (YYYY-MM) أو الكل: عدّادات حالة + لكل موظف. */
export function attendanceSummary(records, period = "") {
  const rows = (records || []).filter((r) => !period || String(r.date || "").startsWith(period));
  const byStatus = { present: 0, absent: 0, late: 0, leave: 0 };
  const byEmployee = new Map();
  for (const r of rows) {
    if (byStatus[r.status] !== undefined) byStatus[r.status]++;
    const cur = byEmployee.get(r.employeeId) || { employeeId: r.employeeId, present: 0, absent: 0, late: 0, leave: 0, total: 0 };
    if (cur[r.status] !== undefined) cur[r.status]++;
    cur.total++;
    byEmployee.set(r.employeeId, cur);
  }
  return { total: rows.length, byStatus, byEmployee: [...byEmployee.values()] };
}

export const LEAVE_STATUS_KEYS = ["pending", "approved", "rejected", "cancelled"];
export function validateLeaveRequest(d, existing = []) {
  const errors = [];
  const l = d || {};
  if (!String(l.employeeId || "").trim()) errors.push("اختر الموظف.");
  if (!isValidDateStr(l.from) || !isValidDateStr(l.to)) errors.push("فترة الإجازة بصيغة YYYY-MM-DD إلزامية.");
  else if (l.to < l.from) errors.push("نهاية الإجازة لا تسبق بدايتها.");
  else if (inclusiveDays(l.from, l.to) > 92) errors.push("إجازة أطول من 92 يوماً تُسجَّل على دفعات.");
  if (!errors.length) {
    const clash = (existing || []).find((x) => x.id !== l.id && x.employeeId === l.employeeId &&
      ["pending", "approved"].includes(x.status) && rangesOverlap(l.from, l.to, x.from, x.to));
    if (clash) errors.push(`تتداخل مع إجازة ${clash.status === "approved" ? "معتمدة" : "معلقة"} (${clash.from} ← ${clash.to}).`);
  }
  return errors;
}

/* ================= الرواتب ================= */
/** معرّف حتمي: صرف واحد لكل موظف في الشهر، يمنع الازدواج حتى مع سباق نقرتين. */
export function salaryDocId(employeeId, period) {
  return `${employeeId}_${period}`;
}
/**
 * حساب راتب شهر: أساسي + بدلات - خصومات - خصم غياب
 * (أيام غياب × الأساسي/30 افتراضياً، قابل للضبط). الصافي لا ينزل عن صفر.
 */
export function salaryCalc({ baseSalary = 0, allowances = 0, deductions = 0, absentDays = 0, divisor = 30 } = {}) {
  const base = Math.max(0, num(baseSalary));
  const allow = Math.max(0, num(allowances));
  const deduct = Math.max(0, num(deductions));
  const absent = Math.max(0, Math.floor(num(absentDays)));
  const div = num(divisor) > 0 ? num(divisor) : 30;
  const absentDeduction = round2((base / div) * absent);
  const gross = round2(base + allow);
  const net = Math.max(0, round2(gross - deduct - absentDeduction));
  return { base, allowances: allow, deductions: deduct, absentDays: absent, absentDeduction, gross, net };
}
export function validateSalaryPayment(d) {
  const errors = [];
  const s = d || {};
  if (!String(s.employeeId || "").trim()) errors.push("اختر الموظف.");
  if (!isValidPeriod(s.period)) errors.push("شهر الراتب بصيغة YYYY-MM إلزامي.");
  if (!(num(s.net ?? s.amount) > 0)) errors.push("صافي الراتب يجب أن يكون أكبر من صفر.");
  return errors;
}

/* ================= المخزون ================= */
/** إشارة الكمية بحسب نوع الحركة: استلام/مرتجع دخول، بيع/تالف خروج. */
export function stockMovementSignError(type, qty) {
  const q = Number(qty);
  if (!Number.isInteger(q) || q === 0) return "الكمية عدد صحيح غير صفر.";
  if (["receive", "return"].includes(type) && q < 0) return "الاستلام والمرتجع كمية موجبة (دخول).";
  if (["sale", "damage"].includes(type) && q > 0) return "البيع والتالف كمية سالبة (خروج)، مثال -3.";
  return "";
}
/** المحجوز بين صفر والمتوفر؛ لا حجز فوق الموجود. */
export function validateReserved(onHand, reserved) {
  const r = Number(reserved);
  if (!Number.isInteger(r) || r < 0) return "المحجوز عدد صحيح لا يكون سالباً.";
  if (r > num(onHand)) return "المحجوز لا يتجاوز المتوفر المجرود.";
  return "";
}
export function chunk(items, size = 400) {
  const out = [];
  const list = items || [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/* ================= المحاسبة ================= */
export function validateAccountingAccount(d) {
  const errors = [];
  const a = d || {};
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(String(a.code || ""))) {
    errors.push("رمز الحساب حروف إنجليزية صغيرة وأرقام و_ (يبدأ بحرف).");
  }
  if (!String(a.name || "").trim()) errors.push("اسم الحساب إلزامي.");
  if (!["income", "expense", "asset", "liability"].includes(a.type)) errors.push("نوع الحساب غير معروف.");
  return errors;
}
/** ملخص بعملة كل قيد على حدة: لا جمع ريال مع جنيه في رقم واحد. */
export function summarizeEntriesByCurrency(entries) {
  const map = new Map();
  for (const e of entries || []) {
    const currency = String(e?.currency || "").trim() || "بدون عملة";
    const cur = map.get(currency) || { currency, income: 0, expense: 0, transfer: 0, net: 0, count: 0 };
    const amount = num(e?.amount);
    if (e?.type === "income") cur.income = round2(cur.income + amount);
    else if (e?.type === "expense") cur.expense = round2(cur.expense + amount);
    else if (e?.type === "transfer") cur.transfer = round2(cur.transfer + amount);
    else continue;
    cur.count++;
    cur.net = round2(cur.income - cur.expense);
    map.set(currency, cur);
  }
  return [...map.values()].sort((a, b) => a.currency.localeCompare(b.currency, "ar"));
}

/* ================= المهام ================= */
export const TASK_STATUS_KEYS = ["open", "doing", "done"];
export function validateTask(d) {
  const errors = [];
  const t = d || {};
  if (!String(t.title || "").trim()) errors.push("عنوان المهمة إلزامي.");
  if (t.due && !isValidDateStr(t.due)) errors.push("تاريخ الاستحقاق بصيغة YYYY-MM-DD.");
  if (t.priority && !["normal", "high"].includes(t.priority)) errors.push("أولوية المهمة غير معروفة.");
  if (t.status && !TASK_STATUS_KEYS.includes(t.status)) errors.push("حالة المهمة غير معروفة.");
  return errors;
}
export function isTaskOverdue(task, todayStr) {
  return task?.status !== "done" && Boolean(task?.due) && task.due < todayStr;
}
export function taskSummary(tasks, todayStr) {
  const list = tasks || [];
  return {
    total: list.length,
    open: list.filter((t) => t.status === "open").length,
    doing: list.filter((t) => t.status === "doing").length,
    done: list.filter((t) => t.status === "done").length,
    overdue: list.filter((t) => isTaskOverdue(t, todayStr)).length,
    highOpen: list.filter((t) => t.priority === "high" && t.status !== "done").length
  };
}

/* ================= تقارير المؤسسة ================= */
export const CANCELLED_ORDER_STATUSES = ["cancelled", "canceled", "rejected"];
export function orderDateStr(order) {
  if (isValidDateStr(order?.date)) return order.date;
  const ts = order?.createdAt;
  if (ts?.seconds) return new Date(ts.seconds * 1000).toISOString().slice(0, 10);
  if (typeof ts === "string" && isValidDateStr(ts.slice(0, 10))) return ts.slice(0, 10);
  return "";
}
/**
 * تجميع تقرير المؤسسة لفترة اختيارية (YYYY-MM؛ فارغة = كل المحمّل).
 * المبيعات تستثني الملغي/المرفوض، والمالية بعملة كل قيد.
 */
export function reportSummary({ orders = [], subscriptions = [], books = [], entries = [],
  items = [], employees = [], tasks = [], leaves = [], period = "", todayStr = "" } = {}) {
  const inPeriod = (dateStr) => !period || String(dateStr || "").startsWith(period);
  const periodOrders = orders.filter((o) => inPeriod(orderDateStr(o)));
  const liveOrders = periodOrders.filter((o) =>
    !CANCELLED_ORDER_STATUSES.includes(String(o.status || "").toLowerCase()));
  const periodEntries = entries.filter((e) => inPeriod(e.date));
  return {
    period,
    orders: {
      total: periodOrders.length,
      live: liveOrders.length,
      cancelled: periodOrders.length - liveOrders.length,
      sales: round2(liveOrders.reduce((s, o) => s + num(o.total), 0))
    },
    subscriptions: { total: subscriptions.length },
    books: { total: books.length, published: books.filter((b) => b.published !== false).length },
    finance: summarizeEntriesByCurrency(periodEntries),
    inventory: {
      items: items.length,
      onHand: items.reduce((s, i) => s + num(i.onHand), 0),
      reserved: items.reduce((s, i) => s + num(i.reserved), 0),
      low: items.filter((i) => num(i.reorderLevel) > 0 && num(i.onHand) <= num(i.reorderLevel)).length
    },
    employees: {
      total: employees.length,
      active: employees.filter((e) => (e.status || "active") === "active").length
    },
    tasks: taskSummary(tasks, todayStr),
    leavesPending: leaves.filter((l) => l.status === "pending").length
  };
}
