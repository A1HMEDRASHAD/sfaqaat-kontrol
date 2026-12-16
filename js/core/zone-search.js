/* بحث مناطق الشحن: منطق نقي، ذكاء عربي بلا همزات/تشكيل/تاء مربوطة. */
export function normalizeArabic(v){return String(v??"").trim().toLowerCase()
 .replace(/[\u064b-\u065f\u0670]/g,"").replace(/ـ/g,"")
 .replace(/[إأآٱ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/ؤ/g,"و").replace(/ئ/g,"ي")
 .replace(/[^\p{L}\p{N}]+/gu," ").replace(/\s+/g," ").trim();}
const bare=s=>normalizeArabic(s).replace(/(^| )ال/g,"$1").trim();
export function zoneLabel(z){return [z?.countryName||z?.country,z?.region,z?.city].filter(Boolean).join(" — ");}
export function zoneSpecificity(z){return z?.city?3:z?.region?2:z?.country?1:0;}
export function searchZones(zones,query,limit=30){
 const q=bare(query); if(!q) return [];
 const tokens=q.split(" ").filter(Boolean);
 return (zones||[]).map(z=>{
  const fields=[z.city,z.region,z.countryName,z.country,z.name].filter(Boolean).map(bare);
  const hay=fields.join(" ");
  if(!tokens.every(t=>hay.includes(t))) return null;
  let score=zoneSpecificity(z)*10;
  for(const t of tokens){
   if(fields.some(f=>f===t))score+=60;
   else if(fields.some(f=>f.startsWith(t)))score+=40;
   else if(fields.some(f=>f.split(" ").some(w=>w.startsWith(t))))score+=25;
   else score+=10;
  }
  if(bare(z.city)===q)score+=80; else if(bare(z.region)===q)score+=50;
  return {zone:z,score};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||zoneLabel(a.zone).localeCompare(zoneLabel(b.zone),"ar"))
  .slice(0,limit).map(x=>x.zone);
}
export function groupZones(zones){
 const groups=new Map();
 for(const z of zones||[]){
  const key=[z.countryName||z.country||"—",z.region||""].join("\u0001");
  if(!groups.has(key))groups.set(key,{country:z.countryName||z.country||"—",region:z.region||"",zones:[]});
  groups.get(key).zones.push(z);
 }
 return [...groups.values()];
}
