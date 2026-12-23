/* التعرف على الملصق في البحث العميق الموحد — دوال نقية قابلة للاختبار.
 * يلصق الموظف أي شيء: رقم فاتورة، معرف كتاب، اسم كاتب، رابط، أو رسالة
 * تأكيد واتساب كاملة من العميل، فنستخرج الإشارات: أكواد، روابط ومعرفاتها،
 * بريد، هاتف، ISBN، وعناوين كتب من بنود الطلب. */

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export function toLatinDigits(v = "") {
  return String(v).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

function decodeMaybe(v) {
  let out = String(v || "");
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(out.replace(/\+/g, " "));
      if (next === out) break;
      out = next;
    } catch (_) { break; }
  }
  return out;
}

const uniq = (arr) => [...new Set(arr.map((x) => String(x || "").trim()).filter(Boolean))];

export function extractPasteSignals(raw = "") {
  let text = toLatinDigits(String(raw || "")).trim();
  const urls = uniq(text.match(/https?:\/\/[^\s<>"']+/gi) || []);
  // رابط واتساب يحمل الرسالة كاملة في text= — نفكها ونعاملها كملصق
  for (const u of urls) {
    try {
      const url = new URL(u);
      const inner = url.searchParams.get("text");
      if (inner) text += `\n${decodeMaybe(inner)}`;
    } catch (_) {}
  }

  const codes = [];
  // أكواد موسومة: رقم الفاتورة: X / رقم فاتورة الاشتراك: X / رقم الطلب / التذكرة
  const labelRe = /(?:رقم\s*(?:فاتورة\s*الاشتراك|الفاتورة|فاتورة|الطلب|طلب|التذكرة|تذكرة)|invoice|order|ticket)\s*(?:رقم)?\s*[:：#-]?\s*#?\s*([A-Za-z0-9][A-Za-z0-9_-]{2,})/gi;
  for (const m of text.matchAll(labelRe)) codes.push(m[1]);
  // أكواد الدار وأي كود بهيئة SFQ-XXXX أو #CODE
  for (const m of text.matchAll(/\bSFQ[-_]?[A-Za-z0-9-]{3,}\b/gi)) codes.push(m[0]);
  // رقم الفاتورة الموحد INV-YYYYMMDD-XXXX ولو لُصق وحده بلا وسم
  for (const m of text.matchAll(/\bINV[-_][A-Za-z0-9][A-Za-z0-9_-]{3,}\b/gi)) codes.push(m[0].toUpperCase());
  for (const m of text.matchAll(/#([A-Za-z0-9][A-Za-z0-9_-]{3,})/g)) codes.push(m[1]);

  const emails = uniq(text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [])
    .map((e) => e.toLowerCase());
  const phones = uniq((text.match(/(?:\+?\d[\d\s-]{6,}\d)/g) || [])
    .map((p) => p.replace(/[^\d+]/g, ""))
    .filter((p) => p.replace(/\D/g, "").length >= 9 && p.replace(/\D/g, "").length <= 15));
  const isbns = uniq((text.match(/\b97[89][-\d]{10,}\b|\b\d{9}[\dXx]\b/g) || [])
    .map((x) => x.replace(/-/g, "")));

  // معرفات داخل الروابط: /book/ID /author/ID /order/ID ?focus= ?id= #/books/ID
  const urlIds = [];
  for (const u of urls) {
    try {
      const url = new URL(u);
      const parts = decodeMaybe(url.pathname).split("/").filter(Boolean);
      const kinds = { book: "book", books: "book", author: "author", authors: "author", order: "order", orders: "order", invoice: "order", podcast: "book", episode: "book", package: "suborder", subscription: "suborder" };
      for (let i = 0; i < parts.length - 1; i++) {
        const kind = kinds[parts[i].toLowerCase()];
        if (kind && parts[i + 1]) urlIds.push({ kind, id: parts[i + 1] });
      }
      for (const key of ["focus", "focusId", "id", "book", "author", "order"]) {
        const v = url.searchParams.get(key);
        if (v) urlIds.push({ kind: kinds[key] || "any", id: v });
      }
      const q = url.searchParams.get("q");
      if (q) codes.push(q);
      if (url.hash) {
        const hp = decodeMaybe(url.hash.replace(/^#\/?/, "")).split("/").filter(Boolean);
        for (let i = 0; i < hp.length - 1; i++) {
          const kind = kinds[hp[i].toLowerCase()];
          if (kind && hp[i + 1]) urlIds.push({ kind, id: hp[i + 1] });
        }
      }
    } catch (_) {}
  }

  // عناوين كتب من بنود الطلب: «1. العنوان × 2 — السعر»
  const itemTitles = [];
  for (const line of text.split(/\n+/)) {
    const m = line.trim().match(/^\d+\s*[.)-]\s*(.+?)\s*[×xX]\s*\d+/);
    if (m) itemTitles.push(m[1].trim());
  }
  const nameMatch = text.match(/(?:^|\n)\s*الاسم\s*[:：]\s*(.+)/);
  const isWhatsAppMessage = /رقم\s*(?:فاتورة|الفاتورة)/.test(text) && /(بنود الطلب|تأكيد طلبي|تأكيد طلب اشتراكي|فاتورة الاشتراك)/.test(text);

  return {
    text,
    codes: uniq(codes),
    emails,
    phones,
    isbns,
    urls,
    urlIds,
    itemTitles: uniq(itemTitles),
    customerName: nameMatch ? nameMatch[1].trim() : "",
    isWhatsAppMessage,
    isLongPaste: text.length > 60 || text.includes("\n") || urls.length > 0 || isWhatsAppMessage
  };
}
