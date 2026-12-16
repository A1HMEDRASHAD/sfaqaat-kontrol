import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isValidDateStr, inclusiveDays, eachDate, validateEmployee, duplicateEmployee,
  attendanceDocId, validateAttendance, attendanceSummary, validateLeaveRequest,
  salaryDocId, salaryCalc, validateSalaryPayment, stockMovementSignError,
  validateReserved, chunk, validateAccountingAccount, summarizeEntriesByCurrency,
  validateTask, taskSummary, reportSummary
} from "../js/core/enterprise.js";
import {
  PERMISSION_CATALOG, GRANTABLE_PERMISSION_KEYS, adminDefaultPermissions,
  templatePermissions
} from "../js/core/catalog.js";

const internal = readFileSync(new URL("../js/modules/internal-system.js", import.meta.url), "utf8");
const access = readFileSync(new URL("../js/modules/access-manager.js", import.meta.url), "utf8");

test("تواريخ وإجازات: أيام شاملة وتداخل مع معلق/معتمد فقط", () => {
  assert.equal(isValidDateStr("2026-02-30"), false);
  assert.equal(inclusiveDays("2026-12-01", "2026-12-03"), 3);
  assert.deepEqual(eachDate("2026-12-30", "2027-01-01"),
    ["2026-12-30", "2026-12-31", "2027-01-01"]);
  const existing = [
    { id: "a", employeeId: "e1", from: "2026-12-05", to: "2026-12-07", status: "approved" },
    { id: "b", employeeId: "e1", from: "2026-12-20", to: "2026-12-21", status: "rejected" }
  ];
  assert.ok(validateLeaveRequest(
    { employeeId: "e1", from: "2026-12-07", to: "2026-12-09" }, existing).length);
  assert.deepEqual(validateLeaveRequest(
    { employeeId: "e1", from: "2026-12-20", to: "2026-12-21" }, existing), []);
  assert.ok(validateLeaveRequest(
    { employeeId: "e1", from: "2026-12-09", to: "2026-12-01" }, []).length);
});

test("حضور: معرّف حتمي لليوم، لا مستقبل، ملخص شهر لكل موظف", () => {
  assert.equal(attendanceDocId("e1", "2026-12-16"), "e1_2026-12-16");
  assert.ok(validateAttendance(
    { employeeId: "e1", date: "2026-12-17", status: "present" }, "2026-12-16").length);
  assert.ok(validateAttendance(
    { employeeId: "e1", date: "2026-12-16", status: "present", checkIn: "10:00", checkOut: "09:00" },
    "2026-12-16").length);
  const sum = attendanceSummary([
    { employeeId: "e1", date: "2026-12-01", status: "present" },
    { employeeId: "e1", date: "2026-12-02", status: "absent" },
    { employeeId: "e2", date: "2026-11-02", status: "late" }
  ], "2026-12");
  assert.deepEqual(sum.byStatus, { present: 1, absent: 1, late: 0, leave: 0 });
  assert.equal(sum.byEmployee[0].total, 2);
});

test("رواتب: بدلات وخصومات وغياب، صافي لا يسلب، معرّف شهري حتمي", () => {
  const c = salaryCalc({ baseSalary: 3000, allowances: 500, deductions: 200, absentDays: 2 });
  assert.equal(c.absentDeduction, 200);
  assert.equal(c.net, 3100);
  assert.equal(salaryCalc({ baseSalary: 100, deductions: 500 }).net, 0);
  assert.equal(salaryDocId("e1", "2026-12"), "e1_2026-12");
  assert.deepEqual(validateSalaryPayment({ employeeId: "e1", period: "2026-12", net: 10 }), []);
  assert.ok(validateSalaryPayment({ employeeId: "e1", period: "2026-13", net: 10 }).length);
});

test("موظفون: تحقق ومنع ربط بريد بموظفين", () => {
  assert.deepEqual(validateEmployee({ name: "أ", baseSalary: 1, status: "active" }), []);
  assert.ok(validateEmployee({ name: "", baseSalary: -1 }).length >= 2);
  const dup = duplicateEmployee(
    [{ id: "x", name: "أ", accessEmail: "a@b.com" }],
    { accessEmail: "A@b.com" }, "y");
  assert.equal(dup.id, "x");
  assert.equal(duplicateEmployee(
    [{ id: "x", accessEmail: "a@b.com" }], { accessEmail: "a@b.com" }, "x"), null);
});

test("مخزون: إشارة بحسب النوع وحجز لا يتجاوز المتوفر ودفعات", () => {
  assert.ok(stockMovementSignError("receive", -5));
  assert.ok(stockMovementSignError("sale", 5));
  assert.equal(stockMovementSignError("adjust", -5), "");
  assert.ok(validateReserved(3, 4));
  assert.equal(validateReserved(3, 3), "");
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2).map((c) => c.length), [2, 2, 1]);
});

test("محاسبة: حساب صالح وملخص بعملة كل قيد لا خلط", () => {
  assert.deepEqual(validateAccountingAccount(
    { code: "printing_ye", name: "طباعة", type: "expense" }), []);
  assert.ok(validateAccountingAccount({ code: "طباعة", name: "", type: "x" }).length >= 2);
  const sums = summarizeEntriesByCurrency([
    { type: "income", amount: 100, currency: "ر.س" },
    { type: "expense", amount: 40, currency: "ر.س" },
    { type: "income", amount: 1000, currency: "ج.م" },
    { type: "transfer", amount: 50, currency: "ر.س" }
  ]);
  const sar = sums.find((x) => x.currency === "ر.س");
  assert.equal(sar.net, 60);
  assert.equal(sar.transfer, 50);
  assert.equal(sums.length, 2);
});

test("مهام وتقارير: تأخر، مبيعات بلا ملغي، فترة ومالية بعملاتها", () => {
  assert.ok(validateTask({ title: "" }).length);
  const ts = taskSummary([
    { status: "open", due: "2026-12-01", priority: "high" },
    { status: "done", due: "2026-12-01" }
  ], "2026-12-16");
  assert.deepEqual([ts.overdue, ts.highOpen, ts.done], [1, 1, 1]);
  const r = reportSummary({
    orders: [
      { status: "delivered", total: 100, date: "2026-12-02" },
      { status: "cancelled", total: 999, date: "2026-12-02" },
      { status: "delivered", total: 50, date: "2026-11-02" }
    ],
    entries: [{ type: "income", amount: 10, currency: "ر.س", date: "2026-12-03" }],
    items: [{ onHand: 2, reserved: 1, reorderLevel: 5 }],
    employees: [{ status: "active" }, { status: "ended" }],
    tasks: [{ status: "open", due: "2026-12-01" }],
    leaves: [{ status: "pending" }],
    period: "2026-12", todayStr: "2026-12-16"
  });
  assert.equal(r.orders.sales, 100);
  assert.equal(r.orders.cancelled, 1);
  assert.equal(r.inventory.low, 1);
  assert.equal(r.employees.active, 1);
  assert.equal(r.leavesPending, 1);
});

test("صلاحيات جديدة قابلة للمنح ولا تدخل افتراضي الإدارة محاسبياً", () => {
  assert.ok(GRANTABLE_PERMISSION_KEYS.includes("accounting.manage_accounts"));
  assert.ok(GRANTABLE_PERMISSION_KEYS.includes("employees.export"));
  const admin = adminDefaultPermissions();
  assert.equal(admin["accounting.manage_accounts"], undefined);
  assert.equal(admin["employees.export"], true);
  assert.equal(admin["attendance.approve_leave"], true);
  assert.ok(PERMISSION_CATALOG.some((m) => m.module === "reports"));
  assert.equal(templatePermissions("accountant")["accounting.manage_accounts"], undefined);
});

test("توصيل الواجهة: حتمية وذرية وصلاحية صارمة وإصلاح سحب الإدارة", () => {
  assert.match(internal, /attendanceDocId\(data\.employeeId, data\.date\)/);
  assert.match(internal, /salaryDocId\(emp\.id, period\)/);
  assert.match(internal, /const batch = writeBatch\(db\);\s*\n\s*batch\.set\(doc\(db, "salary_payments", payId\)/);
  assert.match(internal, /isNew \? can\("employees\.create"\) : can\("employees\.edit"\)/);
  assert.match(internal, /summarizeEntriesByCurrency\(entries\)/);
  assert.match(internal, /reportSummary\(\{/);
  assert.match(internal, /stockMovementSignError\(type, qty\)/);
  // سحب صريح من افتراضي الإدارة يصل grantAccess خاماً لا منقّى
  assert.doesNotMatch(access, /permissions: sanitizePermissions\(permissions\)/);
  assert.match(access, /permissions \/\/ خاماً/);
});
