/* محلل استيراد الاقتباسات الجماعي (نقي، قابل للاختبار):
   JSON مصفوفة كائنات، أو CSV/TSV بترويسة اختيارية.
   الحقول: text/author/source + textEn/authorEn/sourceEn + textTr/authorTr/sourceTr.
   بلا ترويسة يفترض هذا الترتيب نفسه. النص والكاتب إلزاميان (كقاعدة النشر القائمة). */
export const QUOTE_FIELDS = [
  "text", "author", "source",
  "textEn", "authorEn", "sourceEn",
  "textTr", "authorTr", "sourceTr",
  "tags", "categories", "taste"
];
export const QUOTE_LIST_FIELDS = ["tags", "categories"];
const ALIASES = {
  text: "text", quote: "text", "النص": "text", "المقتطف": "text", "الاقتباس": "text",
  author: "author", "الكاتب": "author", "المؤلف": "author", "اسم الكاتب": "author",
  source: "source", "المصدر": "source",
  texten: "textEn", authoren: "authorEn", sourceen: "sourceEn",
  texttr: "textTr", authortr: "authorTr", sourcetr: "sourceTr",
  "النص بالإنجليزية": "textEn", "الكاتب بالإنجليزية": "authorEn", "المصدر بالإنجليزية": "sourceEn",
  "النص بالتركية": "textTr", "الكاتب بالتركية": "authorTr", "المصدر بالتركية": "sourceTr",
  tags: "tags", "الوسوم": "tags", "وسوم": "tags",
  categories: "categories", category: "categories", "التصنيفات": "categories", "الفئات": "categories",
  taste: "taste", "الذوق": "taste"
};
export function toQuoteList(value) {
  const parts = Array.isArray(value) ? value : String(value || "").split(/[,;|،]/);
  return [...new Set(parts.map((v) => String(v).trim()).filter(Boolean))];
}

export function normalizeQuote(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw)) {
    const field = ALIASES[String(key).trim().toLowerCase()] || ALIASES[String(key).trim()];
    if (!field || value == null) continue;
    if (QUOTE_LIST_FIELDS.includes(field)) {
      const list = toQuoteList(value);
      if (list.length) out[field] = list;
    } else if (Array.isArray(value)) {
      const joined = value.map((v) => String(v).trim()).filter(Boolean).join(", ");
      if (joined) out[field] = joined;
    } else if (typeof value !== "object" && String(value).trim()) out[field] = String(value).trim();
  }
  return out;
}
export function isValidQuote(q) { return Boolean(q?.text && q?.author); }
export function quoteKey(q) {
  return `${String(q?.author || "").trim().toLowerCase()}\u0000${String(q?.text || "").trim().toLowerCase()}`;
}

/* CSV بسيط يحترم الاقتباس المزدوج والفواصل/الأسطر داخل الحقول. */
export function parseCsvRows(input, delimiter) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const text = String(input || "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export function parseQuotesImport(input) {
  const text = String(input || "").trim();
  if (!text) return { quotes: [], invalid: 0, format: "empty" };
  let rawList, format;
  if (text.startsWith("[") || text.startsWith("{")) {
    const parsed = JSON.parse(text); // يرمي عند JSON فاسد ليُعرض الخطأ للمستخدم
    rawList = Array.isArray(parsed) ? parsed : [parsed];
    format = "json";
  } else {
    const delimiter = text.includes("\t") ? "\t" : (text.includes("|") && !text.includes(",") ? "|" : ",");
    const rows = parseCsvRows(text, delimiter);
    const header = rows[0]?.map((c) => ALIASES[c.trim().toLowerCase()] || ALIASES[c.trim()] || null);
    const hasHeader = header?.includes("text") && header?.includes("author");
    const fields = hasHeader ? header : QUOTE_FIELDS;
    rawList = (hasHeader ? rows.slice(1) : rows).map((row) => {
      const obj = {};
      row.forEach((cell, i) => { if (fields[i]) obj[fields[i]] = cell; });
      return obj;
    });
    format = delimiter === "\t" ? "tsv" : "csv";
  }
  const quotes = [], seen = new Set();
  let invalid = 0, duplicates = 0;
  for (const raw of rawList) {
    const q = normalizeQuote(raw);
    if (!isValidQuote(q)) { invalid++; continue; }
    const key = quoteKey(q);
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    quotes.push(q);
  }
  return { quotes, invalid, duplicates, format };
}
