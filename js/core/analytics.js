/* الاستوديو التحليلي — منطق نقي بلا DOM وبلا Firebase، يُختبر بـ node.
 * أمر أحمد 2026-12-23: تحليل المشروع كاملًا كليًا وجزئيًا، محتكِم للحوكمة،
 * رسوم بأنواعها وتصدير بصيغ مختلفة بحسب البيانات. */

export const ANALYTICS_RANGES = [
  { id: "7", label: "٧ أيام", days: 7 },
  { id: "30", label: "٣٠ يومًا", days: 30 },
  { id: "90", label: "٩٠ يومًا", days: 90 },
  { id: "365", label: "سنة", days: 365 },
  { id: "all", label: "الكل", days: 0 }
];

/* أقسام الاستوديو وصلاحية كل قسم: ما لا صلاحية له لا يظهر ولا يُحمَّل أصلًا.
 * المديرة (admin) ترى المشروع كاملًا ضمن صلاحياتها، المطور تحليلاته،
 * والموظف ما يخصه فقط — تجربة كل مستخدم بحسب حوكمه. */
export const ANALYTICS_SECTIONS = [
  { id: "overview", label: "نظرة شاملة", icon: "layout-dashboard", anyOf: ["books", "authors", "orders", "subscriptions", "support", "coupons", "events", "inventory.view", "accounting.view", "employees.view", "reports.view", "app.notify"] },
  { id: "sales", label: "المبيعات والطلبات", icon: "receipt", anyOf: ["orders"] },
  { id: "subscriptions", label: "الاشتراكات", icon: "crown", anyOf: ["subscriptions"] },
  { id: "content", label: "المحتوى والمؤلفون", icon: "book-open", anyOf: ["books", "authors", "categories"] },
  { id: "saad", label: "تطبيق SAAD", icon: "smartphone", anyOf: ["app.notify", "subscriptions"] },
  { id: "customers", label: "العملاء", icon: "users", anyOf: ["notifications.view", "orders"] },
  { id: "support", label: "الدعم والتقييمات", icon: "life-buoy", anyOf: ["support", "reviews"] },
  { id: "marketing", label: "العروض والفعاليات", icon: "ticket-percent", anyOf: ["coupons", "events"] },
  { id: "team", label: "الفريق والموظفون", icon: "users-round", anyOf: ["employees.view", "attendance.view", "tasks.view", "audit.view"] },
  { id: "inventory", label: "المخزون", icon: "package", anyOf: ["inventory.view"] },
  { id: "accounting", label: "المحاسبة", icon: "calculator", anyOf: ["accounting.view", "accounting.view_reports"] },
  { id: "developer", label: "المطور والنظام", icon: "cpu", developerOnly: true }
];

export function visibleAnalyticsSections(canFn, isDev = false) {
  return ANALYTICS_SECTIONS.filter((s) =>
    s.developerOnly ? isDev : s.anyOf.some((p) => canFn(p)));
}

/* التصدير محتكِم أيضًا: تقارير المؤسسة أو صلاحية تصدير القسم نفسه. */
export function canExportSection(sectionId, canFn, isDev = false) {
  if (isDev || canFn("reports.export")) return true;
  const map = {
    sales: "orders.export", content: "books.export", inventory: "inventory.export",
    accounting: "accounting.export", team: "employees.export"
  };
  return map[sectionId] ? canFn(map[sectionId]) : false;
}

export const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function dateOf(row) {
  const raw = row?.createdAt ?? row?.updatedAt ?? row?.date ?? row?.issuedAt;
  if (!raw) return null;
  if (typeof raw.toDate === "function") { const d = raw.toDate(); return isNaN(d) ? null : d; }
  if (raw.seconds) return new Date(raw.seconds * 1000);
  const d = new Date(raw);
  return isNaN(d) ? null : d;
}

export function inRange(row, days, now = Date.now()) {
  if (!days) return true;
  const d = dateOf(row);
  return d ? d.getTime() >= now - days * 864e5 : false;
}

export const filterRange = (rows, days, now) => (rows || []).filter((r) => inRange(r, days, now));

export function sumBy(rows, fn) {
  return (rows || []).reduce((a, r) => a + num(fn(r)), 0);
}

export function groupCount(rows, keyFn) {
  const map = new Map();
  for (const r of rows || []) {
    const k = String(keyFn(r) ?? "").trim() || "غير محدد";
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map.entries()].map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

export function groupSum(rows, keyFn, valFn) {
  const map = new Map();
  for (const r of rows || []) {
    const k = String(keyFn(r) ?? "").trim() || "غير محدد";
    map.set(k, (map.get(k) || 0) + num(valFn(r)));
  }
  return [...map.entries()].map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

export const topN = (list, n = 8) => (list || []).slice(0, n);

/* سلسلة زمنية يومية/شهرية بحسب المدى: عدّ أو مجموع. */
export function timeSeries(rows, days, valFn = () => 1, now = Date.now()) {
  const monthly = !days || days > 120;
  const buckets = monthly ? 12 : Math.min(days, 31);
  const out = [];
  const base = new Date(now);
  for (let i = buckets - 1; i >= 0; i--) {
    const d = new Date(base);
    if (monthly) d.setMonth(d.getMonth() - i, 1);
    else d.setDate(d.getDate() - i);
    const key = monthly
      ? `${d.getFullYear()}-${d.getMonth()}`
      : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    out.push({
      key,
      label: monthly
        ? d.toLocaleDateString("ar-EG", { month: "short" })
        : d.toLocaleDateString("ar-EG", { day: "numeric", month: "numeric" }),
      value: 0
    });
  }
  const byKey = new Map(out.map((b) => [b.key, b]));
  for (const r of rows || []) {
    const d = dateOf(r);
    if (!d) continue;
    const key = monthly
      ? `${d.getFullYear()}-${d.getMonth()}`
      : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const b = byKey.get(key);
    if (b) b.value += num(valFn(r));
  }
  return out;
}

/* نمو الفترة الحالية مقابل السابقة بنفس الطول. */
export function growth(rows, days, valFn = () => 1, now = Date.now()) {
  if (!days) return null;
  let cur = 0, prev = 0;
  for (const r of rows || []) {
    const d = dateOf(r);
    if (!d) continue;
    const age = now - d.getTime();
    if (age < days * 864e5) cur += num(valFn(r));
    else if (age < days * 2 * 864e5) prev += num(valFn(r));
  }
  const pct = prev > 0 ? ((cur - prev) / prev) * 100 : (cur > 0 ? 100 : 0);
  return { cur, prev, pct: Math.round(pct * 10) / 10 };
}

export const pctOf = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

export function weekdaySeries(rows) {
  const names = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const out = names.map((label) => ({ label, value: 0 }));
  for (const r of rows || []) {
    const d = dateOf(r);
    if (d) out[d.getDay()].value += 1;
  }
  return out;
}

/* ===== التصدير بصيغ مختلفة بحسب البيانات ===== */
const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(rows) {
  return "\uFEFF" + (rows || []).map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export function toTsv(rows) {
  return (rows || []).map((r) => r.map((c) => String(c ?? "").replace(/\t|\n/g, " ")).join("\t")).join("\n");
}

export function toMarkdown(title, rows) {
  if (!rows?.length) return `# ${title}\n`;
  const [head, ...body] = rows;
  return `# ${title}\n\n| ${head.join(" | ")} |\n| ${head.map(() => "---").join(" | ")} |\n` +
    body.map((r) => `| ${r.join(" | ")} |`).join("\n") + "\n";
}

export function toJsonReport(title, rows, meta = {}) {
  const [head = [], ...body] = rows || [];
  return JSON.stringify({
    title, exportedAt: new Date().toISOString(), ...meta,
    columns: head,
    rows: body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])))
  }, null, 2);
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* تقرير HTML أنيق بهوية الدار، يفتح في المتصفح ويُطبع PDF. */
export function toHtmlReport(title, sections) {
  const body = (sections || []).map((s) => `
    <section><h2>${esc(s.title)}</h2>
    ${s.kpis?.length ? `<div class="kpis">${s.kpis.map((k) =>
      `<div class="kpi"><span>${esc(k.label)}</span><strong>${esc(k.value)}</strong></div>`).join("")}</div>` : ""}
    ${s.rows?.length ? `<table><thead><tr>${s.rows[0].map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${s.rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""}
    </section>`).join("");
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>${esc(title)}</title><style>
body{font-family:'IBM Plex Sans Arabic',Tahoma,sans-serif;background:#FBF7F2;color:#24181B;margin:0;padding:32px}
h1{color:#A3243A;margin:0 0 4px}h2{margin:28px 0 12px}.sub{opacity:.7;margin-bottom:20px}
.kpis{display:flex;flex-wrap:wrap;gap:12px}.kpi{background:#fff;border:1px solid rgba(33,20,23,.1);border-radius:16px;padding:14px 18px;min-width:140px}
.kpi span{display:block;opacity:.7;font-size:.85rem}.kpi strong{font-size:1.5rem;color:#A3243A}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:14px;overflow:hidden}
th,td{padding:10px 12px;border-bottom:1px solid rgba(33,20,23,.08);text-align:right}th{background:rgba(196,50,75,.08)}
@media print{body{background:#fff;padding:12px}}
</style></head><body><h1>${esc(title)}</h1>
<p class="sub">دار صفقات كتابية — الاستوديو التحليلي — ${esc(new Date().toLocaleString("ar-EG"))}</p>
${body}</body></html>`;
}

export const EXPORT_FORMATS = [
  { id: "csv", label: "CSV", ext: "csv", mime: "text/csv;charset=utf-8" },
  { id: "excel", label: "Excel", ext: "xls", mime: "application/vnd.ms-excel;charset=utf-8" },
  { id: "json", label: "JSON", ext: "json", mime: "application/json;charset=utf-8" },
  { id: "md", label: "Markdown", ext: "md", mime: "text/markdown;charset=utf-8" },
  { id: "html", label: "تقرير HTML / PDF", ext: "html", mime: "text/html;charset=utf-8" }
];

export function buildExport(format, title, sections) {
  const flat = [];
  for (const s of sections || []) {
    flat.push([s.title], ...(s.kpis || []).map((k) => [k.label, k.value]), ...(s.rows || []), []);
  }
  switch (format) {
    case "csv": return toCsv(flat);
    case "excel": return "\uFEFF" + toTsv(flat);
    case "json": return JSON.stringify({ title, exportedAt: new Date().toISOString(), sections }, null, 2);
    case "md": return `# ${title}\n\n` + (sections || []).map((s) =>
      toMarkdown(s.title, [...(s.kpis || []).map((k) => [k.label, k.value]), ...(s.rows || [])])).join("\n");
    case "html": return toHtmlReport(title, sections);
    default: return toCsv(flat);
  }
}
