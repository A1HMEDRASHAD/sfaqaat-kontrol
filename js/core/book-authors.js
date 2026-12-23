/**
 * نظام المؤلف الرئيسي لمجموعة المؤلفين (أمر أحمد 2026-12-23) — موحّد
 * في الكنترول والموقع حرفيًا:
 * أول مؤلف مضاف هو الرئيسي: يظهر اسمه وخلفيته (بانره) في الكبسولة،
 * والبقية «وآخرون»، وخلف كبسولة الرئيسي تتراكب خلفيات بقية المؤلفين
 * متعددة الطبقات كاحترافية يوتيوب عند إضافة شريك/مساهم.
 * كتاب قديم بمؤلف واحد (authorId/authorName) يبقى كما هو تمامًا.
 *
 * المؤلفون المتعددون خيار اختياري نادر لا نظام مطبق دائمًا
 * (أمر أحمد 2026-12-23): الأصل مؤلف واحد لكتابه، وخيار
 * «كتاب مجموعة مؤلفين» في الإعدادات المتقدمة بصفحة نشر الكتاب
 * يفعّله (multiAuthor=true). كتاب قائم بأكثر من مؤلف يبقى
 * مجموعة كما هو دون كسر، ولو غاب الحقل.
 */
import { authorAvatarSrc, authorBannerSrc } from "./author-avatar.js";

const esc = (v) => String(v ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** شارة التوثيق الصارمة: موثّق من الكنترول وبريده مضاف معًا. */
export function isVerifiedBookAuthor(author) {
  const hasEmail = String(author?.linkedEmail || "").trim() !== "" ||
    author?.hasLinkedEmail === true;
  return author?.isVerified === true && hasEmail;
}

/**
 * مؤلفو الكتاب مرتبين (الأول رئيسي) مثرَين من سجلات المؤلفين إن وُجدت
 * (الصورة والخلفية والتوثيق من وثيقة المؤلف نفسها، مصدر واحد).
 * يقبل كتابًا أو مصفوفة مؤلفين مختارة (معاينة صفحة النشر).
 */
export function normalizeBookAuthors(bookOrAuthors, records = []) {
  const raw = Array.isArray(bookOrAuthors)
    ? bookOrAuthors
    : (Array.isArray(bookOrAuthors?.authors) && bookOrAuthors.authors.length
      ? bookOrAuthors.authors
      : (bookOrAuthors?.authorId || bookOrAuthors?.authorName
        ? [{ id: bookOrAuthors.authorId || "", name: bookOrAuthors.authorName || "" }]
        : []));
  const byId = new Map((records || []).filter((r) => r?.id).map((r) => [r.id, r]));
  const seen = new Set();
  const out = [];
  for (const a of raw) {
    const id = String(a?.id || "");
    const name = String(a?.name || "").trim();
    if (!name && !id) continue;
    const key = id || name;
    if (seen.has(key)) continue;
    seen.add(key);
    const full = byId.get(id) || {};
    out.push({
      id,
      name: name || full.name || "",
      avatarUrl: a?.avatarUrl || full.avatarUrl || "",
      bannerUrl: a?.bannerUrl || full.bannerUrl || "",
      isVerified: full.id ? full.isVerified === true : a?.isVerified === true,
      hasLinkedEmail: [a?.hasLinkedEmail, full.hasLinkedEmail].includes(true) ||
        String(full.linkedEmail || "").trim() !== "",
      linkedEmail: full.linkedEmail || "",
      primary: out.length === 0
    });
  }
  return out;
}

/**
 * هل الكتاب «كتاب مجموعة مؤلفين»؟ الحقل الصريح multiAuthor،
 * أو أكثر من مؤلف قائم فعلًا (كتب سابقة للحقل لا تنكسر).
 * مصفوفة مؤلفين مختارة (معاينة النشر): أكثر من واحد.
 */
export function isMultiAuthorBook(bookOrAuthors, records = []) {
  if (Array.isArray(bookOrAuthors)) return normalizeBookAuthors(bookOrAuthors, records).length > 1;
  if (bookOrAuthors?.multiAuthor === true) return true;
  return normalizeBookAuthors(bookOrAuthors, records).length > 1;
}

/** «راوي الشمال وآخرون» عند تعدد المؤلفين، واسم الرئيسي وحده عند الواحد. */
export function primaryAuthorLabel(bookOrAuthors, records = []) {
  const authors = normalizeBookAuthors(bookOrAuthors, records);
  if (!authors.length) return "";
  return authors.length > 1 ? `${authors[0].name} وآخرون` : authors[0].name;
}

/** كل أسماء المؤلفين (بحث/SEO/عنوان) دون اختصار. */
export function allAuthorNames(bookOrAuthors, records = []) {
  return normalizeBookAuthors(bookOrAuthors, records).map((a) => a.name).filter(Boolean);
}

/* ---------- حالة نشر الكتاب (صفحة نشر الكتاب في الكنترول) ---------- */

export const BOOK_PUBLISH_STATES = {
  published: { label: "منشور", cls: "badge-success", icon: "globe" },
  coming_soon: { label: "قريبًا", cls: "badge-warning", icon: "clock" },
  preview_only: { label: "للاطلاع فقط", cls: "badge-info", icon: "eye" },
  draft: { label: "مسودة", cls: "badge-danger", icon: "file-pen" }
};

/** كتب قديمة بلا publishState تُشتق من published كما في الكنترول. */
export function bookPublishState(book) {
  if (book?.publishState && BOOK_PUBLISH_STATES[book.publishState]) return book.publishState;
  return book?.published === false ? "draft" : "published";
}

/** «قريبًا / للاطلاع فقط»: يظهران للجمهور بلا سعر وبلا شراء أبدًا. */
export function isNoPriceBook(book) {
  const s = bookPublishState(book);
  return s === "coming_soon" || s === "preview_only";
}

export function bookStateLabel(book) {
  return BOOK_PUBLISH_STATES[bookPublishState(book)].label;
}

/**
 * كبسولة المؤلف الرئيسي: خلفيتها بانر الرئيسي، وخلفها خلفيات بقية
 * المؤلفين متراكبة مزاحة (حتى 3 طبقات ظاهرة)، وصورهم متراكبة،
 * والاسم «الرئيسي وآخرون». الضغط يفتح ملف الرئيسي إن أُعطي رابط،
 * وكل المؤلفين مذكورون في title/aria-label حتى لا يضيع أحد.
 * size: "sm" بطاقات | "md" افتراضي | "lg" صفحة الكتاب.
 */
export function buildAuthorCapsuleHtml(bookOrAuthors, {
  records = [], href = "", size = "md", className = ""
} = {}) {
  const authors = normalizeBookAuthors(bookOrAuthors, records);
  if (!authors.length) return "";
  const [primary, ...rest] = authors;
  const label = rest.length ? `${primary.name} وآخرون` : primary.name;
  const allNames = authors.map((a) => a.name).join("، ");
  const verified = isVerifiedBookAuthor(primary)
    ? `<span class="verified-crimson" title="مؤلف موثّق لدى الدار"><i data-lucide="badge-check"></i></span>` : "";
  // طبقات خلفيات البقية خلف كبسولة الرئيسي (الأقرب للرئيسي أولًا)
  const layers = rest.slice(0, 3).map((a, i) => `
      <span class="author-capsule-layer" style="--layer:${i + 1};background-image:url(&quot;${esc(authorBannerSrc(a))}&quot;)" aria-hidden="true"></span>`).join("");
  const avatars = authors.slice(0, 4).map((a, i) => `
        <img class="author-capsule-avatar${i === 0 ? " is-primary" : ""}" src="${esc(authorAvatarSrc(a))}" alt="" loading="lazy" style="--i:${i}" />`).join("");
  const inner = `
    ${layers}
    <span class="author-capsule-face" style="background-image:url(&quot;${esc(authorBannerSrc(primary))}&quot;)">
      <span class="author-capsule-avatars" aria-hidden="true">${avatars}</span>
      <span class="author-capsule-name">${esc(label)}</span>
      ${verified}
      ${rest.length ? `<span class="author-capsule-count tabular-nums" aria-hidden="true">+${rest.length}</span>` : ""}
    </span>`;
  const cls = `author-capsule author-capsule-${size}${rest.length ? " is-group" : ""}${className ? ` ${className}` : ""}`;
  const title = rest.length ? `المؤلف الرئيسي ${primary.name} — وكل المؤلفين: ${allNames}` : primary.name;
  return href
    ? `<a class="${cls}" href="${esc(href)}" title="${esc(title)}" aria-label="${esc(title)}">${inner}</a>`
    : `<span class="${cls}" title="${esc(title)}" aria-label="${esc(title)}">${inner}</span>`;
}
