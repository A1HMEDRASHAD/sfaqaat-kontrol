// إصلاح ربط كل كتاب بمؤلفه الحقيقي: منطق نقي قابل للاختبار.
// القاعدة: اسم المؤلف المكتوب على الكتاب (authorName) هو المرجع؛ إن اختلف
// عن اسم المؤلف المرتبط بـ authorId (مثل «غير معروف») يُعاد الربط بمؤلف
// بنفس الاسم أو يُنشأ ملف جديد له، فلا يبقى كاتب بلا أعماله ولا كتاب يتيم.

export function normalizeAuthorName(name) {
  return String(name || "")
    .normalize("NFKC")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const PLACEHOLDER = normalizeAuthorName("غير معروف");

export function planAuthorLinkFix(authors = [], books = []) {
  const byId = new Map(authors.map((a) => [a.id, a]));
  // مؤلف واحد لكل اسم مطبّع: الأبقى هو صاحب الكتب الأكثر
  const counts = new Map();
  for (const b of books) if (b.authorId) counts.set(b.authorId, (counts.get(b.authorId) || 0) + 1);
  const byName = new Map();
  const duplicates = [];
  for (const a of [...authors].sort((x, y) => (counts.get(y.id) || 0) - (counts.get(x.id) || 0))) {
    const key = normalizeAuthorName(a.name);
    if (!key) continue;
    if (byName.has(key)) duplicates.push({ fromId: a.id, fromName: a.name, toId: byName.get(key).id, toName: byName.get(key).name });
    else byName.set(key, a);
  }
  const dupTarget = new Map(duplicates.map((d) => [d.fromId, d]));

  const createNames = [];
  const relink = [];
  const finalAuthorOf = new Map(); // bookId -> authorId أو "new:<name>"
  for (const b of books) {
    const written = String(b.authorName || b.author || "").trim();
    const writtenKey = normalizeAuthorName(written);
    const linked = b.authorId ? byId.get(b.authorId) : null;
    let target = null;
    if (writtenKey && writtenKey !== PLACEHOLDER) {
      target = byName.get(writtenKey) || null;
      if (!target && !createNames.some((n) => normalizeAuthorName(n) === writtenKey)) createNames.push(written);
    } else if (linked && dupTarget.has(linked.id)) {
      target = byId.get(dupTarget.get(linked.id).toId);
    } else {
      target = linked;
    }
    const targetId = target ? target.id : writtenKey && writtenKey !== PLACEHOLDER ? `new:${written}` : b.authorId || null;
    finalAuthorOf.set(b.id, targetId);
    if (targetId && targetId !== b.authorId) {
      relink.push({ bookId: b.id, title: b.title || "", fromId: b.authorId || null, fromName: linked?.name || "", toId: target ? target.id : null, toName: target ? target.name : written });
    } else if (target && written && written !== target.name) {
      // الربط صحيح والاسم المكتوب يختلف شكلياً فقط: توحيد الاسم مع ملف المؤلف
      relink.push({ bookId: b.id, title: b.title || "", fromId: b.authorId, fromName: linked?.name || "", toId: target.id, toName: target.name, nameOnly: true });
    }
  }

  const usedIds = new Set([...finalAuthorOf.values()].filter((v) => v && !String(v).startsWith("new:")));
  const orphans = authors
    .filter((a) => !usedIds.has(a.id))
    .map((a) => ({ id: a.id, name: a.name || "", action: normalizeAuthorName(a.name) === PLACEHOLDER || dupTarget.has(a.id) ? "delete" : "hide" }));

  return { createNames, relink, duplicates, orphans };
}
