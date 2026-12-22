import { synonymsOf } from "./search-synonyms.js";
export function normalizeSearchText(v=""){return String(v).toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[إأآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/ؤ/g,"و").replace(/ئ/g,"ي").replace(/[^a-z0-9\u0621-\u064A]+/g," ").replace(/\s+/g," ").trim()}
export function searchTokens(q){return normalizeSearchText(q).split(" ").filter(Boolean)}
function tokenScore(field,token,weight){const f=normalizeSearchText(field);if(!f)return 0;if(f===token)return weight*3;if(f.startsWith(token))return weight*2.2;if(f.split(" ").some(w=>w.startsWith(token)))return weight*1.7;if(f.includes(token))return weight;let i=0;for(const c of f)if(c===token[i])i++;if(i===token.length&&token.length>2)return weight*.35;for(const syn of synonymsOf(token)){if(f===syn)return weight*2.4;if(f.split(" ").some(w=>w===syn||w.startsWith(syn)))return weight*1.35;if(syn.length>2&&f.includes(syn))return weight*.8}return 0}
export function scoreSearchItem(item,query){const tokens=searchTokens(query);if(!tokens.length)return 0;let total=0;const reasons=[];for(const token of tokens){let best=0,label="";for(const [name,value,weight] of item.fields||[]){const s=tokenScore(Array.isArray(value)?value.join(" "):value,token,weight);if(s>best){best=s;label=name}}if(!best)return null;total+=best;if(label&&!reasons.includes(label))reasons.push(label)}const phrase=normalizeSearchText(query);if(phrase&&normalizeSearchText(item.title).includes(phrase))total+=120;return{score:total,reasons}}
export function rankSearchItems(items,query,limit=20){return items.map(item=>{const r=scoreSearchItem(item,query);return r?{item,...r}:null}).filter(Boolean).sort((a,b)=>b.score-a.score||String(a.item.title).localeCompare(String(b.item.title),"ar")).slice(0,limit)}
export function buildSuggestions(items,query,limit=8){const q=normalizeSearchText(query);if(q.length<2)return[];const seen=new Set(),out=[];for(const item of items)for(const value of [item.title,...(item.suggestions||[])]){const text=String(value||"").trim(),n=normalizeSearchText(text);if(text&&n.includes(q)&&!seen.has(n)){seen.add(n);out.push(text);if(out.length>=limit)return out}}return out}

/* اقتراحات فورية على نمط يوتيوب: إكمال كلمات وهاشتاقات بعد حرفين.
 * items: [{title, tags?, suggestions?, popularity?}] — يعيد [{text, kind:"term"|"tag"}] */
export function buildSmartSuggestions(items, rawQuery, { limit = 7 } = {}) {
  const q = normalizeSearchText(rawQuery);
  if (q.length < 2 || !Array.isArray(items)) return [];
  const stripAl = (w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w);
  const found = new Map();
  const add = (text, kind, base, popularity) => {
    const clean = String(text || "").trim().replace(/\s+/g, " ").replace(/^#\s*/, "");
    const norm = normalizeSearchText(clean);
    if (!clean || norm.length < 2 || norm === q) return;
    const key = `${kind}:${norm}`;
    const prev = found.get(key);
    const score = base + Math.min(18, Math.log10(1 + Math.max(0, Number(popularity || 0))) * 5) + (prev ? 4 : 0);
    if (!prev || score > prev.score) found.set(key, { text: clean, kind, score });
    else prev.score += 4;
  };
  const consider = (phrase, kind, popularity) => {
    const clean = String(phrase || "").trim().replace(/\s+/g, " ");
    if (!clean) return;
    const norm = normalizeSearchText(clean);
    if (!norm) return;
    if (norm.startsWith(q)) { add(clean, kind, 100, popularity); return; }
    if (norm.includes(` ${q}`)) { add(clean, kind, 74, popularity); return; }
    // إكمال من كلمة مطابقة داخل العنوان: «ظلا» ← «الظلام» من «معركة الظلام»
    const words = clean.split(" ");
    const normWords = norm.split(" ");
    const lastTok = q.split(" ").pop();
    for (let i = 0; i < normWords.length; i++) {
      const w = normWords[i];
      if (w.startsWith(lastTok) || stripAl(w).startsWith(lastTok) || w.startsWith(stripAl(lastTok))) {
        add(words.slice(i).join(" "), kind, i === 0 ? 92 : 66, popularity);
        return;
      }
    }
  };
  for (const item of items) {
    const pop = item.popularity;
    for (const tag of item.tags || []) consider(tag, "tag", pop);
    for (const phrase of item.suggestions || []) consider(phrase, "term", pop);
    consider(item.title, "term", pop);
  }
  const all = [...found.values()].sort((a, b) => b.score - a.score || a.text.length - b.text.length);
  const tags = all.filter((s) => s.kind === "tag").slice(0, 3);
  const terms = all.filter((s) => s.kind !== "tag");
  const out = [];
  // امزج: إكمالات أولاً مع ضمان ظهور الهاشتاقات المطابقة
  for (const s of terms) { if (out.length < Math.max(1, limit - tags.length)) out.push(s); }
  for (const s of tags) out.push(s);
  for (const s of terms) { if (out.length >= limit) break; if (!out.includes(s)) out.push(s); }
  return out.slice(0, limit).map(({ text, kind }) => ({ text, kind }));
}
