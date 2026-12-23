/* الاستوديو التحليلي المركزي — أمر أحمد 2026-12-23.
 * يحلل المشروع كاملًا كليًا وجزئيًا: مبيعات، اشتراكات، محتوى، SAAD، عملاء،
 * دعم، عروض، فريق، مخزون، محاسبة، مطور. محتكِم للحوكمة: كل قسم بصلاحيته،
 * وما لا صلاحية له لا يظهر ولا يُحمَّل أصلًا ولا خطأ. كله صفحات بلا منبثقات. */
import { db, collection, getDocs, getCountFromServer, query, limit } from "../core/firebase-client.js";
import { can, isDeveloper, getAccessState } from "../core/permissions.js";
import { refreshIcons, escapeHtml, formatCurrency, showToast } from "../core/ui.js";
import { AppStore } from "../core/store.js";
import { invoiceNumberOf } from "../core/invoice-number.js";
import {
  ANALYTICS_RANGES, visibleAnalyticsSections, canExportSection, EXPORT_FORMATS,
  buildExport, num, dateOf, filterRange, sumBy, groupCount, groupSum, topN,
  timeSeries, growth, pctOf, weekdaySeries
} from "../core/analytics.js";

const PALETTE = ["#A3243A", "#241A1D", "#C4324B", "#B45309", "#15803D", "#1D4ED8", "#7A6268", "#D94F67"];
const fmt = (n) => num(n).toLocaleString("ar-EG");
const money = (n) => formatCurrency(num(n), AppStore.publicSettings.currency || "ج.م");

/* مصادر البيانات وصلاحية كل مصدر: لا يُحمَّل مصدر بلا صلاحيته أبدًا. */
const SOURCES = [
  { key: "orders", col: "orders", perm: "orders", max: 500 },
  { key: "subOrders", col: "subscription_orders", perm: "subscriptions", max: 500 },
  { key: "subscriptions", col: "subscriptions", perm: "subscriptions", max: 500 },
  { key: "packages", col: "packages", perm: "subscriptions", max: 100 },
  { key: "books", col: "books", perm: "books", max: 1000 },
  { key: "authors", col: "authors", perm: "authors", max: 500 },
  { key: "categories", col: "categories", perm: "categories", max: 300 },
  { key: "users", col: "users", perm: "notifications.view", max: 500 },
  { key: "tickets", col: "support_tickets", perm: "support", max: 500 },
  { key: "reviews", col: "reviews", perm: "reviews", max: 500 },
  { key: "coupons", col: "coupons", perm: "coupons", max: 300 },
  { key: "bundles", col: "bundles", perm: "coupons", max: 200 },
  { key: "events", col: "events", perm: "events", max: 300 },
  { key: "distribution", col: "distribution_points", perm: "events", max: 300 },
  { key: "employees", col: "employees", perm: "employees.view", max: 300 },
  { key: "tasks", col: "tasks", perm: "tasks.view", max: 500 },
  { key: "leaves", col: "leave_requests", perm: "attendance.view", max: 300 },
  { key: "inventory", col: "inventory_items", perm: "inventory.view", max: 500 },
  { key: "stockMoves", col: "stock_movements", perm: "inventory.view", max: 500 },
  { key: "entries", col: "accounting_entries", perm: "accounting.view", max: 500 },
  { key: "audit", col: "audit_logs", perm: "audit.view", max: 500 },
  { key: "staff", col: "staff_accounts", devOnly: true, max: 200 },
  { key: "releases", col: "app_releases", devOnly: true, max: 100 }
];

async function loadData() {
  const data = {}, totals = {};
  await Promise.all(SOURCES.map(async (s) => {
    if (s.devOnly ? !isDeveloper() : !can(s.perm)) return;
    try {
      const [snap, count] = await Promise.all([
        getDocs(query(collection(db, s.col), limit(s.max))),
        getCountFromServer(query(collection(db, s.col))).catch(() => null)
      ]);
      data[s.key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      totals[s.key] = count ? count.data().count : data[s.key].length;
    } catch (_) {
      /* رفض صلاحية أو تعذر: قسم فارغ هادئ، لا خطأ يظهر (قاعدة أحمد) */
      data[s.key] = [];
    }
  }));
  return { data, totals };
}

/* ===== الرسوم: SVG خفيف بهوية الدار، بلا مكتبات ===== */
function lineChart(series, { area = true } = {}) {
  if (!series?.length) return `<div class="an-empty">لا بيانات في هذه الفترة بعد.</div>`;
  const w = 640, h = 220, pad = 26;
  const max = Math.max(...series.map((s) => s.value), 1);
  const step = (w - pad * 2) / Math.max(series.length - 1, 1);
  const pts = series.map((s, i) => [pad + i * step, h - pad - (s.value / max) * (h - pad * 2)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const labels = series.filter((_, i) => i % Math.ceil(series.length / 7) === 0 || i === series.length - 1)
    .map((s) => {
      const i = series.indexOf(s);
      return `<text x="${pts[i][0]}" y="${h - 4}" text-anchor="middle" font-size="12" fill="currentColor" opacity=".6">${escapeHtml(s.label)}</text>`;
    }).join("");
  return `<svg class="an-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="رسم زمني">
    ${area ? `<path d="${line} L${pts[pts.length - 1][0]},${h - pad} L${pts[0][0]},${h - pad} Z" fill="rgba(196,50,75,.13)"/>` : ""}
    <path d="${line}" fill="none" stroke="#A3243A" stroke-width="3" stroke-linecap="round"/>
    ${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="#A3243A"/>`).join("")}
    ${labels}</svg>`;
}

function barChart(series) {
  if (!series?.length) return `<div class="an-empty">لا بيانات في هذه الفترة بعد.</div>`;
  const w = 640, h = 220, pad = 26;
  const max = Math.max(...series.map((s) => s.value), 1);
  const bw = (w - pad * 2) / series.length;
  return `<svg class="an-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="رسم أعمدة">
    ${series.map((s, i) => {
      const bh = (s.value / max) * (h - pad * 2);
      return `<rect x="${pad + i * bw + 3}" y="${h - pad - bh}" width="${Math.max(bw - 6, 3)}" height="${bh}" rx="6" fill="${i % 2 ? "#241A1D" : "#A3243A"}"/>
      ${i % Math.ceil(series.length / 7) === 0 ? `<text x="${pad + i * bw + bw / 2}" y="${h - 4}" text-anchor="middle" font-size="12" fill="currentColor" opacity=".6">${escapeHtml(s.label)}</text>` : ""}`;
    }).join("")}</svg>`;
}

function donut(list) {
  const total = sumBy(list, (x) => x.value);
  if (!total) return `<div class="an-empty">لا بيانات بعد.</div>`;
  let acc = 0;
  const r = 70, c = 2 * Math.PI * r;
  const arcs = list.slice(0, 8).map((x, i) => {
    const frac = x.value / total;
    const seg = `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${PALETTE[i % PALETTE.length]}"
      stroke-width="30" stroke-dasharray="${(frac * c).toFixed(1)} ${c.toFixed(1)}"
      stroke-dashoffset="${(-acc * c).toFixed(1)}" transform="rotate(-90 90 90)"/>`;
    acc += frac;
    return seg;
  }).join("");
  return `<div class="an-donut-wrap">
    <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label="رسم دائري">${arcs}
      <text x="90" y="86" text-anchor="middle" font-size="26" font-weight="900" fill="currentColor">${fmt(total)}</text>
      <text x="90" y="110" text-anchor="middle" font-size="13" fill="currentColor" opacity=".65">الإجمالي</text></svg>
    <div class="an-legend">${list.slice(0, 8).map((x, i) => `
      <div class="an-legend-row"><span class="an-dot" style="background:${PALETTE[i % PALETTE.length]}"></span>
      <span>${escapeHtml(x.label)}</span><b>${fmt(x.value)} · ${pctOf(x.value, total)}٪</b></div>`).join("")}
    </div></div>`;
}

function hBars(list, format = fmt) {
  if (!list?.length) return `<div class="an-empty">لا بيانات بعد.</div>`;
  const max = Math.max(...list.map((x) => x.value), 1);
  return `<div class="an-bars">${list.map((x, i) => `
    <div class="an-bar-row"><span class="an-bar-label" title="${escapeHtml(x.label)}">${escapeHtml(x.label)}</span>
    <span class="an-bar-track"><span class="an-bar-fill${i % 2 ? " alt" : ""}" style="display:block;width:${Math.max((x.value / max) * 100, 2)}%"></span></span>
    <span class="an-bar-value">${escapeHtml(format(x.value))}</span></div>`).join("")}</div>`;
}

const kpi = (icon, label, value, sub = "") => `
  <div class="an-kpi"><span class="an-kpi-label"><i data-lucide="${icon}"></i>${escapeHtml(label)}</span>
  <strong>${escapeHtml(value)}</strong>${sub ? `<small>${sub}</small>` : ""}</div>`;

const growthSub = (g, format = fmt) => g
  ? `<span class="an-growth ${g.pct >= 0 ? "up" : "down"}">${g.pct >= 0 ? "▲" : "▼"} ${fmt(Math.abs(g.pct))}٪</span> عن الفترة السابقة (${escapeHtml(format(g.prev))})`
  : "";

const card = (icon, title, sub, body, wide = false) => `
  <section class="an-card${wide ? " is-wide" : ""}"><h3><i data-lucide="${icon}"></i>${escapeHtml(title)}</h3>
  ${sub ? `<p class="an-card-sub">${escapeHtml(sub)}</p>` : ""}${body}</section>`;

const table = (head, rows) => rows.length
  ? `<div class="an-table-wrap"><table class="an-table"><thead><tr>${head.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
     <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
  : `<div class="an-empty">لا بيانات بعد.</div>`;

const insights = (list) => list.length
  ? `<div class="an-insights">${list.map((t) =>
      `<div class="an-insight"><i data-lucide="sparkles"></i><span>${escapeHtml(t)}</span></div>`).join("")}</div>`
  : "";

/* ===== بناء أقسام التحليل من البيانات المحمّلة بصلاحياتها ===== */
const ORDER_LABELS = {
  pending_whatsapp: "بانتظار تأكيد واتساب", confirmed: "تم التأكيد", preparing: "قيد التجهيز",
  shipped: "خرج للتوصيل", delivered: "تم التسليم", cancelled: "ملغي"
};
const isPaidOrder = (o) => o.status !== "cancelled";

function buildSections(data, totals, days) {
  const R = (rows) => filterRange(rows || [], days);
  const orders = R(data.orders), allOrders = data.orders || [];
  const revenue = sumBy(orders.filter(isPaidOrder), (o) => o.total);
  const subs = data.subscriptions || [];
  const activeSubs = subs.filter((s) => s.status === "active");
  const books = data.books || [];
  const sections = {};

  sections.overview = () => {
    const kpis = [];
    if (data.orders) kpis.push(kpi("receipt", "إيراد الفترة", money(revenue), growthSub(growth(allOrders.filter(isPaidOrder), days, (o) => o.total))));
    if (data.orders) kpis.push(kpi("shopping-bag", "طلبات الفترة", fmt(orders.length), growthSub(growth(allOrders, days))));
    if (data.subscriptions) kpis.push(kpi("crown", "اشتراكات نشطة", fmt(activeSubs.length), `من ${fmt(totals.subscriptions ?? subs.length)} اشتراكًا`));
    if (data.books) kpis.push(kpi("book-open", "الكتب والإصدارات", fmt(totals.books ?? books.length),
      `${fmt(books.filter((b) => b.published !== false).length)} منشورًا في العينة`));
    if (data.authors) kpis.push(kpi("feather", "المؤلفون", fmt(totals.authors ?? data.authors.length)));
    if (data.tickets) kpis.push(kpi("life-buoy", "تذاكر مفتوحة", fmt(data.tickets.filter((t) => t.status !== "closed").length)));
    if (data.users) kpis.push(kpi("users", "العملاء المسجلون", fmt(totals.users ?? data.users.length)));
    if (data.inventory) kpis.push(kpi("package", "أصناف المخزون", fmt(totals.inventory ?? data.inventory.length)));
    const ins = [];
    if (data.orders && orders.length) {
      const delivered = orders.filter((o) => o.status === "delivered").length;
      ins.push(`نسبة إتمام الطلبات في الفترة ${pctOf(delivered, orders.length)}٪ (${fmt(delivered)} من ${fmt(orders.length)}).`);
      const pending = orders.filter((o) => ["pending_whatsapp", "confirmed"].includes(o.status)).length;
      if (pending) ins.push(`${fmt(pending)} طلبًا بانتظار التأكيد والتنفيذ الآن — ابدأ بها من صفحة الطلبات.`);
    }
    if (data.books) {
      const noDigital = books.filter((b) => b.published !== false && !b.hasEbook && !b.ebookUrl && !b.digitalFileUrl).length;
      if (noDigital) ins.push(`${fmt(noDigital)} كتابًا منشورًا بلا ملف رقمي في العينة — يظهر في SAAD غير قابل للقراءة.`);
    }
    if (data.subscriptions) {
      const soon = activeSubs.filter((s) => {
        const d = dateOf({ createdAt: s.expiresAt || s.endDate });
        return d && d.getTime() - Date.now() < 7 * 864e5 && d.getTime() > Date.now();
      }).length;
      if (soon) ins.push(`${fmt(soon)} اشتراكًا ينتهي خلال أسبوع — فرصة تجديد.`);
    }
    return {
      kpis, insights: ins,
      html: `<div class="an-kpis">${kpis.join("")}</div>${insights(ins)}
        <div class="an-grid">
          ${data.orders ? card("chart-column", "إيراد الفترة زمنيًا", "مجموع الطلبات غير الملغية في كل فترة", lineChart(timeSeries(orders.filter(isPaidOrder), days, (o) => o.total)), true) : ""}
          ${data.orders ? card("receipt", "الطلبات بحسب الحالة", "", donut(groupCount(orders, (o) => ORDER_LABELS[o.status] || o.status || "جديد"))) : ""}
          ${data.books ? card("book-open", "الكتب بحسب القسم", "", hBars(topN(groupCount(books, (b) => b.categoryName || b.category || "غير مصنف")))) : ""}
        </div>`,
      export: {
        title: "نظرة شاملة",
        kpis: [
          ...(data.orders ? [{ label: "إيراد الفترة", value: money(revenue) }, { label: "طلبات الفترة", value: orders.length }] : []),
          ...(data.subscriptions ? [{ label: "اشتراكات نشطة", value: activeSubs.length }] : []),
          ...(data.books ? [{ label: "الكتب", value: totals.books ?? books.length }] : [])
        ],
        rows: data.orders ? [["الحالة", "العدد"], ...groupCount(orders, (o) => ORDER_LABELS[o.status] || o.status).map((x) => [x.label, x.value])] : []
      }
    };
  };

  sections.sales = () => {
    const paid = orders.filter(isPaidOrder);
    const avg = paid.length ? revenue / paid.length : 0;
    const items = [];
    for (const o of paid) for (const it of o.items || [])
      items.push({ title: it.title || it.name || "كتاب", qty: num(it.qty || it.quantity || 1), total: num(it.price) * num(it.qty || it.quantity || 1) });
    const best = topN(groupSum(items, (i) => i.title, (i) => i.qty));
    const cities = topN(groupCount(orders, (o) => o.customer?.city || o.shipping?.city || o.city || "غير محدد"));
    const payments = groupCount(orders, (o) => o.paymentMethod || o.payment?.method || "عند الاستلام");
    const funnel = ["pending_whatsapp", "confirmed", "preparing", "shipped", "delivered"]
      .map((s) => ({ label: ORDER_LABELS[s], value: orders.filter((o) => o.status === s).length }));
    const recent = [...orders].sort((a, b) => (dateOf(b)?.getTime() || 0) - (dateOf(a)?.getTime() || 0)).slice(0, 10);
    const ins = [];
    if (best[0]) ins.push(`الأكثر مبيعًا في الفترة: «${best[0].label}» بعدد ${fmt(best[0].value)}.`);
    if (cities[0] && cities[0].label !== "غير محدد") ins.push(`أكثر مدينة طلبًا: ${cities[0].label} (${fmt(cities[0].value)} طلبًا).`);
    const cancelled = orders.filter((o) => o.status === "cancelled").length;
    if (cancelled) ins.push(`طلبات ملغية: ${fmt(cancelled)} (${pctOf(cancelled, orders.length)}٪) — راجع أسبابها.`);
    return {
      insights: ins,
      html: `<div class="an-kpis">
          ${kpi("banknote", "إيراد الفترة", money(revenue), growthSub(growth(allOrders.filter(isPaidOrder), days, (o) => o.total), money))}
          ${kpi("shopping-bag", "طلبات الفترة", fmt(orders.length), growthSub(growth(allOrders, days)))}
          ${kpi("calculator", "متوسط قيمة الطلب", money(avg))}
          ${kpi("check-circle-2", "تم تسليمها", fmt(orders.filter((o) => o.status === "delivered").length), `${pctOf(orders.filter((o) => o.status === "delivered").length, orders.length)}٪ من الطلبات`)}
        </div>${insights(ins)}
        <div class="an-grid">
          ${card("chart-line", "الإيراد زمنيًا", "", lineChart(timeSeries(paid, days, (o) => o.total)), true)}
          ${card("chart-column", "الطلبات زمنيًا", "", barChart(timeSeries(orders, days)))}
          ${card("calendar-days", "الطلبات بحسب يوم الأسبوع", "متى يطلب عملاؤك أكثر؟", barChart(weekdaySeries(orders)))}
          ${card("filter", "قمع الطلبات", "من التأكيد حتى التسليم", `<div class="an-funnel">${funnel.map((f) =>
            `<div class="an-funnel-step"><span>${escapeHtml(f.label)}</span><b>${fmt(f.value)}</b></div>`).join("")}</div>`)}
          ${card("trophy", "الأكثر مبيعًا", "بالكمية في الفترة", hBars(best))}
          ${card("map-pin", "الطلبات بحسب المدينة", "", hBars(cities))}
          ${card("wallet", "وسائل الدفع", "", donut(payments))}
          ${card("receipt", "أحدث الطلبات", "", table(["الفاتورة", "العميل", "الحالة", "الإجمالي"],
            recent.map((o) => [invoiceNumberOf(o, o.id), o.customer?.name || o.userEmail || "عميل",
              ORDER_LABELS[o.status] || o.status || "جديد", money(o.total)])), true)}
        </div>`,
      export: {
        title: "المبيعات والطلبات",
        kpis: [{ label: "إيراد الفترة", value: money(revenue) }, { label: "طلبات الفترة", value: orders.length },
          { label: "متوسط الطلب", value: money(avg) }],
        rows: [["الفاتورة", "العميل", "الحالة", "الإجمالي", "التاريخ"],
          ...orders.map((o) => [invoiceNumberOf(o, o.id), o.customer?.name || o.userEmail || "",
            ORDER_LABELS[o.status] || o.status || "", num(o.total), dateOf(o)?.toISOString().slice(0, 10) || ""])]
      }
    };
  };

  sections.subscriptions = () => {
    const subOrders = R(data.subOrders);
    const subRevenue = sumBy(subOrders.filter((o) => o.status !== "rejected"), (o) => o.total || o.amount || o.price);
    const byPackage = groupCount(activeSubs, (s) => s.packageName || s.planName || s.packageId || "باقة");
    const byStatus = groupCount(subs, (s) => ({ active: "نشط", expired: "منتهٍ", cancelled: "ملغي", pending: "معلق" }[s.status] || s.status || "غير معروف"));
    const ins = [];
    const pending = (data.subOrders || []).filter((o) => ["pending_verification", "pending_whatsapp"].includes(o.status)).length;
    if (pending) ins.push(`${fmt(pending)} طلب اشتراك بانتظار الاعتماد.`);
    if (byPackage[0]) ins.push(`الباقة الأكثر اشتراكًا: ${byPackage[0].label} (${fmt(byPackage[0].value)} مشتركًا نشطًا).`);
    return {
      insights: ins,
      html: `<div class="an-kpis">
          ${kpi("crown", "اشتراكات نشطة", fmt(activeSubs.length))}
          ${kpi("banknote", "إيراد اشتراكات الفترة", money(subRevenue), growthSub(growth(data.subOrders || [], days, (o) => o.total || o.amount), money))}
          ${kpi("clock", "بانتظار الاعتماد", fmt(pending))}
          ${kpi("package", "الباقات", fmt((data.packages || []).length))}
        </div>${insights(ins)}
        <div class="an-grid">
          ${card("chart-line", "طلبات الاشتراك زمنيًا", "", lineChart(timeSeries(subOrders, days)))}
          ${card("crown", "النشطة بحسب الباقة", "", donut(byPackage))}
          ${card("layers", "الاشتراكات بحسب الحالة", "", hBars(byStatus))}
          ${card("package", "الباقات وأسعارها", "", table(["الباقة", "السعر", "المدة"],
            (data.packages || []).map((p) => [p.name || p.title || "باقة", money(p.price), `${fmt(p.durationDays || p.days || 0)} يومًا`])))}
        </div>`,
      export: {
        title: "الاشتراكات",
        kpis: [{ label: "نشطة", value: activeSubs.length }, { label: "إيراد الفترة", value: money(subRevenue) }],
        rows: [["الباقة", "مشتركون نشطون"], ...byPackage.map((x) => [x.label, x.value])]
      }
    };
  };

  sections.content = () => {
    const published = books.filter((b) => b.published !== false && b.status !== "draft");
    const digital = books.filter((b) => b.hasEbook || b.ebookUrl || b.digitalFileUrl);
    const byCat = topN(groupCount(books, (b) => b.categoryName || b.category || "غير مصنف"));
    const byAuthor = topN(groupCount(books, (b) => b.authorName || "بدون مؤلف"));
    const availability = groupCount(books, (b) => ({ both: "ورقي وإلكتروني", ebook_only: "إلكتروني فقط", paper_only: "ورقي فقط", coming_soon: "قريبًا", view_only: "للاطلاع فقط" }[b.availability || b.publishState] || b.availability || "غير محدد"));
    const pricey = [...books].sort((a, b) => num(b.price) - num(a.price)).slice(0, 10);
    const ins = [];
    const noCover = books.filter((b) => !b.coverUrl && !b.imageUrl && !b.image).length;
    if (noCover) ins.push(`${fmt(noCover)} كتابًا بلا غلاف في العينة.`);
    const noDigital = published.filter((b) => !b.hasEbook && !b.ebookUrl && !b.digitalFileUrl).length;
    if (noDigital) ins.push(`${fmt(noDigital)} كتابًا منشورًا بلا ملف رقمي — أكملها قبل الإطلاق الكامل.`);
    const noPrice = published.filter((b) => !num(b.price)).length;
    if (noPrice) ins.push(`${fmt(noPrice)} كتابًا منشورًا بلا سعر.`);
    return {
      insights: ins,
      html: `<div class="an-kpis">
          ${data.books ? kpi("book-open", "الكتب", fmt(totals.books ?? books.length), `${fmt(published.length)} منشورًا في العينة`) : ""}
          ${data.books ? kpi("tablet-smartphone", "بملف رقمي", fmt(digital.length), `${pctOf(digital.length, books.length)}٪ من العينة`) : ""}
          ${data.authors ? kpi("feather", "المؤلفون", fmt(totals.authors ?? data.authors.length)) : ""}
          ${data.categories ? kpi("folder-tree", "الأقسام والفروع", fmt(totals.categories ?? data.categories.length)) : ""}
        </div>${insights(ins)}
        <div class="an-grid">
          ${data.books ? card("chart-column", "كتب جديدة زمنيًا", "", barChart(timeSeries(R(books), days))) : ""}
          ${data.books ? card("layers", "التوفر وحالة النشر", "", donut(availability)) : ""}
          ${data.books ? card("folder-tree", "الكتب بحسب القسم", "", hBars(byCat)) : ""}
          ${data.books ? card("feather", "الأكثر إصدارًا من المؤلفين", "", hBars(byAuthor)) : ""}
          ${data.books ? card("banknote", "الأعلى سعرًا", "", table(["الكتاب", "المؤلف", "السعر"],
            pricey.map((b) => [b.title || "كتاب", b.authorName || "", money(b.price)])), true) : ""}
        </div>`,
      export: {
        title: "المحتوى والمؤلفون",
        kpis: [{ label: "الكتب", value: totals.books ?? books.length }, { label: "بملف رقمي", value: digital.length }],
        rows: [["الكتاب", "المؤلف", "القسم", "السعر", "منشور", "ملف رقمي"],
          ...books.map((b) => [b.title || "", b.authorName || "", b.categoryName || b.category || "",
            num(b.price), b.published !== false ? "نعم" : "لا", (b.hasEbook || b.ebookUrl) ? "نعم" : "لا"])]
      }
    };
  };

  sections.saad = () => {
    const digital = books.filter((b) => b.hasEbook || b.ebookUrl || b.digitalFileUrl);
    const ins = [];
    if (data.books && books.length) ins.push(`جاهزية مكتبة SAAD الرقمية: ${pctOf(digital.length, books.length)}٪ من الكتب بملف رقمي.`);
    if (activeSubs.length) ins.push(`${fmt(activeSubs.length)} مشتركًا نشطًا يقرأ الآن في SAAD.`);
    return {
      insights: ins,
      html: `<div class="an-kpis">
          ${data.subscriptions ? kpi("crown", "مشتركون نشطون", fmt(activeSubs.length)) : ""}
          ${data.books ? kpi("book-open", "كتب قابلة للقراءة", fmt(digital.length), `من ${fmt(books.length)} في العينة`) : ""}
          ${data.packages ? kpi("package", "باقات SAAD", fmt(data.packages.length)) : ""}
          ${kpi("bell-ring", "إشعارات SAAD", can("app.notify") ? "مفعّلة بصلاحيتك" : "—", can("app.notify") ? "أرسل من قسم إشعارات SAAD" : "")}
        </div>${insights(ins)}
        <div class="an-grid">
          ${data.subscriptions ? card("chart-line", "اشتراكات جديدة زمنيًا", "", lineChart(timeSeries(R(subs), days))) : ""}
          ${data.books ? card("tablet-smartphone", "جاهزية المحتوى الرقمي", "", donut([
            { label: "بملف رقمي", value: digital.length },
            { label: "بلا ملف رقمي", value: Math.max(books.length - digital.length, 0) }])) : ""}
          ${card("smartphone", "عن تطبيق SAAD", "القراءة والبودكاست والمكتبة الشخصية، والاشتراك بوابة القراءة الكاملة.",
            `<div class="an-empty">تحليلات القراءة داخل التطبيق تُبنى على الاشتراكات والمحتوى الرقمي أعلاه؛
             بيانات الاستخدام التفصيلية داخل الجهاز لا تُجمع مركزيًا بعد.</div>`, true)}
        </div>`,
      export: {
        title: "تطبيق SAAD",
        kpis: [{ label: "مشتركون نشطون", value: activeSubs.length }, { label: "كتب رقمية", value: digital.length }],
        rows: [["المؤشر", "القيمة"], ["مشتركون نشطون", activeSubs.length], ["كتب بملف رقمي", digital.length]]
      }
    };
  };

  sections.customers = () => {
    const users = data.users || [];
    const buyers = groupCount(orders, (o) => o.customer?.name || o.userEmail || "عميل");
    const repeat = buyers.filter((b) => b.value > 1).length;
    const ins = [];
    if (buyers.length) ins.push(`عملاء اشتروا في الفترة: ${fmt(buyers.length)}، منهم ${fmt(repeat)} اشتروا أكثر من مرة.`);
    return {
      insights: ins,
      html: `<div class="an-kpis">
          ${data.users ? kpi("users", "عملاء مسجلون", fmt(totals.users ?? users.length)) : ""}
          ${data.orders ? kpi("shopping-bag", "مشترو الفترة", fmt(buyers.length)) : ""}
          ${data.orders ? kpi("repeat", "عملاء متكررون", fmt(repeat)) : ""}
          ${data.orders ? kpi("banknote", "متوسط إنفاق العميل", money(buyers.length ? revenue / buyers.length : 0)) : ""}
        </div>${insights(ins)}
        <div class="an-grid">
          ${data.users ? card("chart-column", "تسجيلات جديدة زمنيًا", "", barChart(timeSeries(R(users), days))) : ""}
          ${data.orders ? card("trophy", "الأكثر شراءً", "بعدد الطلبات في الفترة", hBars(topN(buyers))) : ""}
          ${data.orders ? card("map-pin", "العملاء بحسب المدينة", "", hBars(topN(groupCount(orders, (o) => o.customer?.city || o.city || "غير محدد")))) : ""}
        </div>`,
      export: {
        title: "العملاء",
        kpis: [{ label: "مسجلون", value: totals.users ?? users.length }, { label: "مشترو الفترة", value: buyers.length }],
        rows: [["العميل", "طلبات الفترة"], ...buyers.map((b) => [b.label, b.value])]
      }
    };
  };

  sections.support = () => {
    const tickets = data.tickets || [], reviews = data.reviews || [];
    const open = tickets.filter((t) => t.status !== "closed");
    const avgRating = reviews.length ? sumBy(reviews, (r) => r.rating) / reviews.length : 0;
    const ins = [];
    if (open.length) ins.push(`${fmt(open.length)} تذكرة مفتوحة تنتظر الرد.`);
    if (reviews.length) ins.push(`متوسط التقييم ${avgRating.toFixed(1)} من ٥ عبر ${fmt(reviews.length)} تقييمًا.`);
    return {
      insights: ins,
      html: `<div class="an-kpis">
          ${data.tickets ? kpi("life-buoy", "تذاكر مفتوحة", fmt(open.length), `من ${fmt(tickets.length)} في العينة`) : ""}
          ${data.tickets ? kpi("check-circle-2", "أُغلقت", fmt(tickets.length - open.length)) : ""}
          ${data.reviews ? kpi("star", "متوسط التقييم", avgRating ? avgRating.toFixed(1) : "—") : ""}
          ${data.reviews ? kpi("message-square", "التقييمات", fmt(totals.reviews ?? reviews.length)) : ""}
        </div>${insights(ins)}
        <div class="an-grid">
          ${data.tickets ? card("chart-column", "تذاكر جديدة زمنيًا", "", barChart(timeSeries(R(tickets), days))) : ""}
          ${data.tickets ? card("layers", "التذاكر بحسب الحالة", "", donut(groupCount(tickets, (t) => t.status || "مفتوحة"))) : ""}
          ${data.reviews ? card("star", "التقييمات بحسب النجوم", "", hBars(groupCount(reviews, (r) => `${fmt(r.rating)} نجوم`).sort((a, b) => b.label.localeCompare(a.label)))) : ""}
        </div>`,
      export: {
        title: "الدعم والتقييمات",
        kpis: [{ label: "تذاكر مفتوحة", value: open.length }, { label: "متوسط التقييم", value: avgRating.toFixed(1) }],
        rows: [["الحالة", "العدد"], ...groupCount(tickets, (t) => t.status || "مفتوحة").map((x) => [x.label, x.value])]
      }
    };
  };

  sections.marketing = () => {
    const coupons = data.coupons || [], events = data.events || [];
    return {
      insights: [],
      html: `<div class="an-kpis">
          ${data.coupons ? kpi("ticket-percent", "الكوبونات", fmt(coupons.length),
            `${fmt(coupons.filter((c) => c.active !== false).length)} مفعّلًا`) : ""}
          ${data.bundles ? kpi("package", "الباكجات", fmt(data.bundles.length)) : ""}
          ${data.events ? kpi("calendar-days", "الفعاليات", fmt(events.length)) : ""}
          ${data.distribution ? kpi("store", "نقاط التوزيع", fmt(data.distribution.length)) : ""}
        </div>
        <div class="an-grid">
          ${data.coupons ? card("ticket-percent", "الكوبونات", "", table(["الكوبون", "الخصم", "الاستخدام"],
            coupons.slice(0, 12).map((c) => [c.code || c.title || "كوبون",
              c.discountPercent ? `${fmt(c.discountPercent)}٪` : money(c.discountAmount || c.amount),
              fmt(c.usedCount || c.uses || 0)]))) : ""}
          ${data.distribution ? card("map-pin", "نقاط التوزيع بحسب الدولة", "",
            hBars(topN(groupCount(data.distribution, (d) => d.country || "غير محدد")))) : ""}
          ${data.events ? card("calendar-days", "الفعاليات بحسب النوع", "",
            donut(groupCount(events, (e) => e.type || e.kind || "فعالية"))) : ""}
        </div>`,
      export: {
        title: "العروض والفعاليات",
        kpis: [{ label: "كوبونات", value: coupons.length }, { label: "فعاليات", value: events.length }],
        rows: [["الكوبون", "الاستخدام"], ...coupons.map((c) => [c.code || "", num(c.usedCount || c.uses)])]
      }
    };
  };

  sections.team = () => {
    const employees = data.employees || [], tasks = data.tasks || [], audit = R(data.audit);
    const doneTasks = tasks.filter((t) => ["done", "completed"].includes(t.status)).length;
    const actors = topN(groupCount(audit, (a) => a.actorName || a.actorEmail || "موظف"));
    const ins = [];
    if (tasks.length) ins.push(`إنجاز المهام: ${pctOf(doneTasks, tasks.length)}٪ (${fmt(doneTasks)} من ${fmt(tasks.length)}).`);
    if (actors[0]) ins.push(`الأكثر نشاطًا في الفترة: ${actors[0].label} (${fmt(actors[0].value)} إجراءً مسجلًا).`);
    return {
      insights: ins,
      html: `<div class="an-kpis">
          ${data.employees ? kpi("users-round", "الموظفون", fmt(totals.employees ?? employees.length)) : ""}
          ${data.tasks ? kpi("list-checks", "المهام", fmt(tasks.length), `${fmt(doneTasks)} منجزة`) : ""}
          ${data.leaves ? kpi("calendar-days", "طلبات إجازة", fmt(data.leaves.length)) : ""}
          ${data.audit ? kpi("shield-check", "إجراءات الفترة", fmt(audit.length)) : ""}
        </div>${insights(ins)}
        <div class="an-grid">
          ${data.audit ? card("chart-column", "نشاط الفريق زمنيًا", "إجراءات مسجلة في سجل الرقابة", barChart(timeSeries(audit, days))) : ""}
          ${data.audit ? card("trophy", "الأكثر نشاطًا", "", hBars(actors)) : ""}
          ${data.tasks ? card("list-checks", "المهام بحسب الحالة", "", donut(groupCount(tasks, (t) => t.status || "مفتوحة"))) : ""}
          ${data.employees ? card("users-round", "الموظفون بحسب الدور", "",
            hBars(groupCount(employees, (e) => e.role || e.jobTitle || "موظف"))) : ""}
        </div>`,
      export: {
        title: "الفريق والموظفون",
        kpis: [{ label: "الموظفون", value: employees.length }, { label: "إجراءات الفترة", value: audit.length }],
        rows: [["الموظف", "إجراءات الفترة"], ...actors.map((a) => [a.label, a.value])]
      }
    };
  };

  sections.inventory = () => {
    const inv = data.inventory || [];
    const low = inv.filter((i) => num(i.quantity ?? i.stock) <= num(i.minQuantity ?? 5));
    const value = sumBy(inv, (i) => num(i.quantity ?? i.stock) * num(i.cost ?? i.price));
    const ins = low.length ? [`${fmt(low.length)} صنفًا عند حد التنبيه أو دونه — راجع الاستلام.`] : [];
    return {
      insights: ins,
      html: `<div class="an-kpis">
          ${kpi("package", "الأصناف", fmt(totals.inventory ?? inv.length))}
          ${kpi("alert-triangle", "منخفض المخزون", fmt(low.length))}
          ${kpi("banknote", "قيمة المخزون التقديرية", money(value))}
          ${kpi("arrow-left-right", "حركات الفترة", fmt(R(data.stockMoves).length))}
        </div>${insights(ins)}
        <div class="an-grid">
          ${card("chart-column", "حركات المخزون زمنيًا", "", barChart(timeSeries(R(data.stockMoves), days)))}
          ${card("alert-triangle", "الأصناف المنخفضة", "", table(["الصنف", "الكمية"],
            low.slice(0, 12).map((i) => [i.title || i.name || "صنف", fmt(i.quantity ?? i.stock)])))}
        </div>`,
      export: {
        title: "المخزون",
        kpis: [{ label: "الأصناف", value: inv.length }, { label: "منخفض", value: low.length }],
        rows: [["الصنف", "الكمية"], ...inv.map((i) => [i.title || i.name || "", num(i.quantity ?? i.stock)])]
      }
    };
  };

  sections.accounting = () => {
    const entries = R(data.entries);
    const income = sumBy(entries.filter((e) => ["income", "revenue", "in"].includes(e.type)), (e) => e.amount);
    const expense = sumBy(entries.filter((e) => ["expense", "out"].includes(e.type)), (e) => e.amount);
    return {
      insights: [],
      html: `<div class="an-kpis">
          ${kpi("trending-up", "دخل الفترة", money(income))}
          ${kpi("trending-down", "مصروف الفترة", money(expense))}
          ${kpi("scale", "الصافي", money(income - expense))}
          ${kpi("receipt", "قيود الفترة", fmt(entries.length))}
        </div>
        <div class="an-grid">
          ${card("chart-line", "القيود زمنيًا", "", lineChart(timeSeries(entries, days, (e) => e.amount)))}
          ${card("layers", "القيود بحسب النوع", "", donut(groupCount(entries, (e) => e.type || "قيد")))}
        </div>`,
      export: {
        title: "المحاسبة",
        kpis: [{ label: "الدخل", value: money(income) }, { label: "المصروف", value: money(expense) }],
        rows: [["النوع", "العدد"], ...groupCount(entries, (e) => e.type || "قيد").map((x) => [x.label, x.value])]
      }
    };
  };

  sections.developer = () => {
    const staff = data.staff || [], releases = data.releases || [];
    const features = AppStore.features || {};
    const on = Object.values(features).filter(Boolean).length;
    return {
      insights: [],
      html: `<div class="an-kpis">
          ${kpi("shield-check", "حسابات الفريق المصرحة", fmt(staff.length),
            `${fmt(staff.filter((s) => s.active !== false).length)} مفعّلًا`)}
          ${kpi("toggle-right", "ميزات مفعّلة", `${fmt(on)} / ${fmt(Object.keys(features).length)}`)}
          ${kpi("rocket", "إصدارات مسجلة", fmt(releases.length))}
          ${kpi("database", "مصادر بيانات الاستوديو", fmt(Object.keys(data).length))}
        </div>
        <div class="an-grid">
          ${card("users-round", "الفريق بحسب الدور", "", donut(groupCount(staff, (s) => s.role === "admin" ? "إدارة الدار" : "موظف")))}
          ${card("rocket", "أحدث الإصدارات", "", table(["الإصدار", "التاريخ"],
            releases.slice(0, 10).map((r) => [r.version || r.title || "إصدار",
              dateOf(r)?.toLocaleDateString("ar-EG") || ""])))}
        </div>`,
      export: {
        title: "المطور والنظام",
        kpis: [{ label: "حسابات مصرحة", value: staff.length }, { label: "ميزات مفعلة", value: on }],
        rows: [["الدور", "العدد"], ...groupCount(staff, (s) => s.role || "staff").map((x) => [x.label, x.value])]
      }
    };
  };

  return sections;
}

function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function render(container, ctx) {
  const sections = visibleAnalyticsSections(can, isDeveloper());
  const access = getAccessState();
  const scopeLabel = isDeveloper()
    ? "نطاقك: المطور — المشروع كاملًا"
    : access.role === "admin"
      ? "نطاقك: إدارة الدار — المشروع كاملًا ضمن صلاحياتك"
      : "نطاقك: ما يخصك بحسب صلاحياتك";
  let days = 30;
  let active = sections[0]?.id || "overview";
  let cache = null;

  const draw = async (reload = false) => {
    container.innerHTML = `
      <div class="an-wrap">
        <header class="an-head">
          <div><h2>الاستوديو التحليلي</h2>
          <p>تحليل المشروع كاملًا كليًا وجزئيًا في مكان واحد مرتب: اختر القسم والفترة، وصدّر ما تريده بالصيغة التي تناسبك.</p></div>
          <span class="an-scope">${escapeHtml(scopeLabel)}</span>
        </header>
        <div class="an-toolbar">
          <div class="an-ranges" role="group" aria-label="الفترة">
            ${ANALYTICS_RANGES.map((r) => `<button type="button" class="an-range" data-range="${r.days}"
              aria-pressed="${days === r.days}">${r.label}</button>`).join("")}
          </div>
          <button type="button" class="an-tool-btn" id="an-refresh"><i data-lucide="refresh-cw"></i>تحديث البيانات</button>
          <button type="button" class="an-tool-btn" id="an-print"><i data-lucide="printer"></i>طباعة / PDF</button>
        </div>
        <nav class="an-nav" aria-label="أقسام التحليل">
          ${sections.map((s) => `<button type="button" class="an-nav-btn" data-section="${s.id}"
            aria-pressed="${active === s.id}"><i data-lucide="${s.icon}"></i>${escapeHtml(s.label)}</button>`).join("")}
        </nav>
        <div id="an-body"><div class="an-empty">جاري تحميل بياناتك المسموحة…</div></div>
      </div>`;
    refreshIcons(container);
    container.querySelectorAll("[data-range]").forEach((b) => b.addEventListener("click", () => {
      days = Number(b.getAttribute("data-range"));
      draw();
    }));
    container.querySelectorAll("[data-section]").forEach((b) => b.addEventListener("click", () => {
      active = b.getAttribute("data-section");
      draw();
    }));
    container.querySelector("#an-refresh")?.addEventListener("click", () => draw(true));
    container.querySelector("#an-print")?.addEventListener("click", () => window.print());

    if (!cache || reload) cache = await loadData();
    const builders = buildSections(cache.data, cache.totals, days);
    const body = container.querySelector("#an-body");
    if (!body) return;
    const built = builders[active]?.() || { html: `<div class="an-empty">لا شيء هنا بعد.</div>`, export: null };
    const exportable = canExportSection(active, can, isDeveloper());
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:22px">${built.html}
      ${exportable && built.export ? `
        <section class="an-card"><h3><i data-lucide="download"></i>تصدير هذا القسم</h3>
        <p class="an-card-sub">صيغ مختلفة بحسب البيانات: جداول للتحليل، JSON للأنظمة، وتقرير أنيق للطباعة والمشاركة.</p>
        <div class="an-export"><span>الصيغة:</span>
          ${EXPORT_FORMATS.map((f) => `<button type="button" class="an-export-btn" data-export="${f.id}">${f.label}</button>`).join("")}
          <button type="button" class="an-export-btn" data-export-all="1">تقرير المشروع كاملًا (المسموح لك)</button>
        </div></section>` : ""}
      </div>`;
    refreshIcons(body);
    const stamp = new Date().toISOString().slice(0, 10);
    body.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => {
      const f = EXPORT_FORMATS.find((x) => x.id === b.getAttribute("data-export"));
      download(`safaqat-analytics-${active}-${stamp}.${f.ext}`,
        buildExport(f.id, `تحليلات ${built.export.title}`, [built.export]), f.mime);
      showToast("تم تصدير التقرير", "success");
    }));
    body.querySelector("[data-export-all]")?.addEventListener("click", () => {
      const all = sections.map((s) => builders[s.id]?.().export).filter(Boolean);
      download(`safaqat-analytics-full-${stamp}.html`,
        buildExport("html", "تقرير المشروع التحليلي الكامل", all), "text/html;charset=utf-8");
      showToast("تم تصدير تقرير المشروع كاملًا", "success");
    });
  };

  await draw();
}
