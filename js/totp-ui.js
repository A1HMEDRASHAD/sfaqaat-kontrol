import { auth } from "./core/firebase-client.js";

import { qrSvg } from "./qr-local.js";
import { bridgeNetworkError } from "./core/bridge-client.js";
import { isNative, biometricAvailable, biometricLockEnabled, setBiometricLock, biometricAuthenticate } from "./kontrol-native.js";
const API="https://api.safaqatkitabiya.com";
const sess=()=>localStorage.getItem("sfq_totp_session")||sessionStorage.getItem("sfq_totp_session")||"";
async function token(){try{return auth.currentUser?await auth.currentUser.getIdToken():null}catch{return null}}
async function call(path,body){const t=await token();if(!t)throw new Error("سجل الدخول أولاً");const r=await fetch(API+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+t,"Content-Type":"application/json","X-Totp-Session":sess()},body:body?JSON.stringify(body):undefined}).catch(e=>{throw bridgeNetworkError(e)});const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||"تعذر الاتصال");return d}
function el(html){const d=document.createElement("div");d.innerHTML=html;return d.firstElementChild}
const btn=`background:#A3243A;color:#FFF8F4;border:0;border-radius:999px;padding:15px 20px;font-weight:800;cursor:pointer;width:100%;margin-top:10px;min-height:52px;font:inherit`;
const ghost=`${btn};background:transparent;color:inherit;border:1.5px solid var(--sfq-border,#d8c8cc)`;
const inp=``;
const row=``;
function pageHead(title,sub=""){return `<div class="ksp-head"><button type="button" class="ksp-back" data-ksp-close aria-label="رجوع">→</button><h2>${title}</h2></div>${sub?`<p class="ksp-sub">${sub}</p>`:""}`}
function overlay(inner){
  document.getElementById("kontrol-security-page")?.remove();
  const o=el(`<section id="kontrol-security-page" class="kontrol-security-page" role="dialog" aria-modal="true"><div class="ksp-wrap">${inner}</div></section>`);
  document.body.appendChild(o);
  o.querySelectorAll("[data-ksp-close]").forEach(b=>b.onclick=()=>o.remove());
  return o;
}
const wrapOf=o=>o.querySelector(".ksp-wrap");
function saveSession(d,remember){if(!d.session)return;if(remember){localStorage.setItem("sfq_totp_session",d.session);sessionStorage.removeItem("sfq_totp_session");}else{sessionStorage.setItem("sfq_totp_session",d.session);}}
const b64uToBuf=s=>{s=s.replace(/-/g,"+").replace(/_/g,"/");while(s.length%4)s+="=";const bin=atob(s);const b=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b.buffer;};
const bufToB64u=b=>{const u=new Uint8Array(b);let bin="";u.forEach(x=>bin+=String.fromCharCode(x));return btoa(bin).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
async function passkeyRegister(){
  if(!window.PublicKeyCredential)throw new Error("مفاتيح المرور غير مدعومة على هذا الجهاز/المتصفح.");
  const o=await call("/totp/passkey/register/options",{});
  const cred=await navigator.credentials.create({publicKey:{challenge:b64uToBuf(o.challenge),rp:{name:"Safaqat Kitabiya",id:location.hostname},user:{id:b64uToBuf(o.userId),name:o.userName,displayName:o.userName},pubKeyCredParams:[{type:"public-key",alg:-7},{type:"public-key",alg:-257}],authenticatorSelection:{residentKey:"preferred",userVerification:"preferred"},attestation:"none",timeout:120000,excludeCredentials:(o.exclude||[]).map(id=>({type:"public-key",id:b64uToBuf(id)}))}});
  return call("/totp/passkey/register/verify",{clientDataJSON:bufToB64u(cred.response.clientDataJSON),attestationObject:bufToB64u(cred.response.attestationObject)});
}
async function passkeyAuth(remember){
  if(!window.PublicKeyCredential)throw new Error("مفاتيح المرور غير مدعومة هنا.");
  const o=await call("/totp/passkey/auth/options",{});
  const mine=o.allow.filter(c=>c.rpId===location.hostname);
  if(!mine.length)throw new Error("مفتاح المرور مسجل على نطاق آخر؛ استخدم رمز المصادقة.");
  const cred=await navigator.credentials.get({publicKey:{challenge:b64uToBuf(o.challenge),rpId:location.hostname,allowCredentials:mine.map(c=>({type:"public-key",id:b64uToBuf(c.id)})),userVerification:"preferred",timeout:120000}});
  return call("/totp/passkey/auth/verify",{id:bufToB64u(cred.rawId),clientDataJSON:bufToB64u(cred.response.clientDataJSON),authenticatorData:bufToB64u(cred.response.authenticatorData),signature:bufToB64u(cred.response.signature),remember});
}
function downloadCodes(codes){
  const text="أكواد استعادة دار صفقات كتابية\nاحفظها في مكان آمن، كل كود يستخدم مرة واحدة:\n\n"+codes.join("\n")+"\n";
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));a.download="safaqat-recovery-codes.txt";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
async function copyText(t){try{await navigator.clipboard.writeText(t);return true}catch{const a=document.createElement("textarea");a.value=t;a.style.position="fixed";a.style.opacity="0";document.body.appendChild(a);a.select();let ok=false;try{ok=document.execCommand("copy")}catch{}a.remove();return ok}}
function authenticatorApps(){const ua=navigator.userAgent||"";const ios=/iPhone|iPad|iPod/i.test(ua);const android=/Android/i.test(ua);const samsung=/SM-|Galaxy|Samsung/i.test(ua);
 const apps=[];
 if(samsung)apps.push(["Samsung Pass — Galaxy Store","https://galaxystore.samsung.com/detail/com.samsung.android.samsungpass"]);
 if(android)apps.push(["Google Authenticator — Google Play","https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2"],["Microsoft Authenticator — Google Play","https://play.google.com/store/apps/details?id=com.azure.authenticator"]);
 if(ios)apps.push(["Google Authenticator — App Store","https://apps.apple.com/app/google-authenticator/id388497605"],["Microsoft Authenticator — App Store","https://apps.apple.com/app/microsoft-authenticator/id983156458"],["Apple Passwords — App Store","https://apps.apple.com/app/passwords/id6473799789"]);
 if(!apps.length)apps.push(["Google Authenticator — Google Play","https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2"],["Google Authenticator — App Store","https://apps.apple.com/app/google-authenticator/id388497605"],["Microsoft Authenticator","https://www.microsoft.com/security/mobile-authenticator-app"]);
 return apps.map(([n,u])=>`<a href="${u}" target="_blank" rel="noopener" style="display:block;padding:10px 12px;border:1.5px solid #d8c8cc;border-radius:999px;text-align:center;color:inherit;text-decoration:none;font-weight:700">${n}</a>`).join("");}
function codesView(o,codes,title){
  wrapOf(o).innerHTML=`<h2>${title}</h2><p>احفظ أكواد الاستعادة في مكان آمن، لن تظهر مجدداً:</p><pre class="ksp-codes">${codes.join("\n")}</pre><button id="tdl" style="${btn}">تنزيل الأكواد ملفاً</button><button id="tx" style="${ghost}">حفظتها</button>`;
  o.querySelector("#tdl").onclick=()=>downloadCodes(codes);o.querySelector("#tx").onclick=()=>o.remove();
}
async function gate(){
  if(!auth.currentUser)return;
  let s;try{s=await call("/totp/status")}catch{return}
  if(!s.enabled||s.verified)return;
  const o=overlay(`<h2>التحقق بخطوتين</h2><p>أدخل رمز تطبيق المصادقة أو كوداً احتياطياً أو رمز البريد.</p><input id="tc" inputmode="numeric" autocomplete="one-time-code" class="ksp-input" placeholder="••••••"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="trem"> تذكّر هذا الجهاز 30 يوماً (جهاز موثوق)</label><p id="te" style="color:#B42318"></p><button id="tv" style="${btn}">تحقق</button>${s.passkeys?`<button id="tpk" style="${ghost}">التحقق بمفتاح مرور / بصمة</button>`:""}<button id="tem" style="${ghost}">أرسل رمزاً إلى بريدي</button>`);
  const rem=()=>o.querySelector("#trem").checked;
  o.querySelector("#tv").onclick=async()=>{try{const d=await call("/totp/verify",{code:o.querySelector("#tc").value,remember:rem()});saveSession(d,rem());o.remove()}catch(e){o.querySelector("#te").textContent=e.message}};
  o.querySelector("#tem").onclick=async()=>{try{const d=await call("/totp/email/send",{});o.querySelector("#te").style.color="#166534";o.querySelector("#te").textContent=d.message;}catch(e){o.querySelector("#te").textContent=e.message}};
  const pk=o.querySelector("#tpk");if(pk)pk.onclick=async()=>{try{const d=await passkeyAuth(rem());saveSession(d,rem());o.remove()}catch(e){o.querySelector("#te").textContent=e.message}};
}
async function panel(){
  if(!auth.currentUser){const o=overlay(`<h2>الإعدادات والأمان</h2><p>سجل الدخول أولاً.</p><button id="tx" style="${ghost}">إغلاق</button>`);o.querySelector("#tx").onclick=()=>o.remove();return}
  const s=await call("/totp/status").catch(e=>({error:e.message}));
  if(s.error){const o=overlay(`<h2>الإعدادات والأمان</h2><p>${s.error}</p><button id="tx" style="${ghost}">إغلاق</button>`);o.querySelector("#tx").onclick=()=>o.remove();return}
  const email=auth.currentUser.email||s.email||"";
  const isGoogle=(auth.currentUser.providerData||[]).some(p=>p.providerId==="google.com");
  const bioAvail = isNative() && await biometricAvailable();
  const bioOn = biometricLockEnabled();
  const o=overlay(`${pageHead("الأمان والمصادقة","حسابك وبصمتك ومفاتيح دخولك — كلها في صفحة واحدة واضحة.")}
   <div class="ksp-hero"><div class="ksp-shield" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="m9 12 2 2 4-4"/></svg></div><div><strong>${s.enabled?"حسابك محمي بالتحقق بخطوتين":"فعّل التحقق بخطوتين"}</strong><span>${s.enabled?"حتى لو عرف أحد كلمة مرورك، لن يدخل دون خطوتك الثانية.":"خطوة ثانية واحدة تحمي الكنترول كله من الدخول الغريب."}</span></div></div>
   <div class="ksp-group">الحساب</div>
   <div class="ksp-card">
    <div class="ksp-row"><div class="ksp-ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></div><div class="ksp-meta"><b>البريد الإلكتروني</b><small dir="ltr">${email}</small></div><button id="se-mail" class="ksp-btn">تغيير</button></div>
    <div class="ksp-row"><div class="ksp-ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9"/><path d="M17 6l3 3"/></svg></div><div class="ksp-meta"><b>كلمة المرور</b><small>${isGoogle?"حساب Google: تُدار كلمة المرور عند Google":"رابط إعادة تعيين إلى بريدك"}</small></div><button id="se-pass" class="ksp-btn">${isGoogle?"إدارة عند Google":"إعادة تعيين"}</button></div>
   </div>
   <div class="ksp-group">التحقق بخطوتين</div>
   <div class="ksp-card">
    <div class="ksp-row"><div class="ksp-ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 2h6"/></svg></div><div class="ksp-meta"><b>تطبيق المصادقة</b><small>${s.totpEnabled?"مفعّل — رمز يتجدد كل 30 ثانية":"غير مفعّل"}</small></div><button id="se-totp" class="ksp-btn ${s.totpEnabled?"":"primary"}">${s.totpEnabled?"إدارة":"ربط"}</button></div>
    <div class="ksp-row"><div class="ksp-ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 11a3 3 0 0 1 3 3c0 2.5-.5 4.5-1 6"/><path d="M9 14c0 3-.3 5-1 7"/><path d="M6.5 10.5A6 6 0 0 1 18 12c0 3-.2 5.5-.7 8"/></svg></div><div class="ksp-meta"><b>مفتاح مرور / بصمة</b><small>${s.passkeys?s.passkeys+" مفتاح مسجل":"غير مسجل — دخول ببصمتك دون رموز"}</small></div><button id="se-pk" class="ksp-btn">إضافة</button></div>
    <div class="ksp-row"><div class="ksp-ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></div><div class="ksp-meta"><b>رمز البريد الاحتياطي</b><small>عند فقدان تطبيق المصادقة</small></div><button id="se-em" class="ksp-btn">إرسال رمز</button></div>
    <div class="ksp-row"><div class="ksp-ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><path d="M13 13h3v3h-3zM19 19h1"/></svg></div><div class="ksp-meta"><b>أكواد الاستعادة</b><small>متبقي ${s.backupRemaining||0} — كل كود مرة واحدة</small></div><button id="se-rec" class="ksp-btn" ${s.enabled?"":"disabled"}>${s.enabled?"تجديد وتنزيل":"يُفعَّل بعد المصادقة"}</button></div>
   </div>
   <div class="ksp-group">هذا الجهاز</div>
   <div class="ksp-card">
    <div class="ksp-row"><div class="ksp-ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg></div><div class="ksp-meta"><b>قفل التطبيق بالسمات الحيوية</b><small>${isNative()?(bioAvail?"بصمة أو وجه أو رمز جهازك عند فتح التطبيق. تسجيل الخروج ينهيها فورًا.":"لا سمات حيوية مهيأة على هذا الجهاز."):"متاح في تطبيق الكنترول APK على Android — حمّله من الويب."}</small></div><button id="se-bio" class="ksp-switch" role="switch" aria-checked="${bioOn}" aria-label="قفل التطبيق بالسمات الحيوية" ${bioAvail?"":"disabled"}></button></div>
   </div>
   <p id="te" class="ksp-err"></p>`);
  const err=m=>{o.querySelector("#te").textContent=m;};
  const bioBtn=o.querySelector("#se-bio");
  if(bioBtn)bioBtn.onclick=async()=>{const next=bioBtn.getAttribute("aria-checked")!=="true";
    try{if(next)await biometricAuthenticate();await setBiometricLock(next);bioBtn.setAttribute("aria-checked",String(next));err(next?"فُعّل قفل السمات الحيوية.":"أُلغي قفل السمات الحيوية.");o.querySelector("#te").classList.add("ksp-ok");}
    catch(e){err(e.message||"تعذر التحقق");}};
  o.querySelector("#se-pass").onclick=async()=>{
    if(isGoogle){window.open("https://myaccount.google.com/signinoptions/password","_blank","noopener");return;}
    try{const m=await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");await m.sendPasswordResetEmail(auth,email);err("أُرسل رابط إعادة تعيين كلمة المرور إلى بريدك.");o.querySelector("#te").style.color="#166534";}catch(e){err(e.message);}
  };
  o.querySelector("#se-mail").onclick=()=>{
    wrapOf(o).innerHTML=`<h2>تغيير البريد الإلكتروني</h2><p>سنرسل رابط تأكيد إلى البريد الجديد.</p><input id="tmail" type="email" dir="ltr" class="ksp-input" style="letter-spacing:0;font-size:16px" placeholder="name@example.com"><p id="te" style="color:#B42318"></p><button id="tv" style="${btn}">إرسال رابط التأكيد</button><button id="tx" style="${ghost}">إلغاء</button>`;
    o.querySelector("#tx").onclick=()=>o.remove();
    o.querySelector("#tv").onclick=async()=>{const ne=o.querySelector("#tmail").value.trim();if(!ne)return;
      try{const m=await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
        if(m.verifyBeforeUpdateEmail)await m.verifyBeforeUpdateEmail(auth.currentUser,ne);else await m.updateEmail(auth.currentUser,ne);
        o.querySelector("#te").style.color="#166534";o.querySelector("#te").textContent="أُرسل رابط تأكيد إلى البريد الجديد؛ أكّده ليتم التغيير.";
      }catch(e){o.querySelector("#te").textContent="تعذر تغيير البريد: "+e.message+" (قد يلزم تسجيل دخول حديث)";}
    };
  };
  o.querySelector("#se-pk").onclick=async()=>{try{const d=await passkeyRegister();saveSession(d,false);err("سُجّل مفتاح المرور.");o.querySelector("#te").style.color="#166534";}catch(e){err(e.message);}};
  o.querySelector("#se-em").onclick=async()=>{try{const d=await call("/totp/email/send",{});err(d.message);o.querySelector("#te").style.color="#166534";}catch(e){err(e.message);}};
  const askCode=async(title,fn)=>{
    wrapOf(o).innerHTML=`<h2>${title}</h2><input id="tc" class="ksp-input" placeholder="رمز أو كود احتياطي"><p id="te" style="color:#B42318"></p><button id="tv" style="${btn}">تأكيد</button><button id="tx" style="${ghost}">إلغاء</button>`;
    o.querySelector("#tx").onclick=()=>o.remove();
    o.querySelector("#tv").onclick=async()=>{try{await fn(o.querySelector("#tc").value);}catch(e){o.querySelector("#te").textContent=e.message;}};
  };
  o.querySelector("#se-rec").onclick=()=>askCode("أكواد استعادة جديدة",async code=>{const c=await call("/totp/backup/regenerate",{code});codesView(o,c.backupCodes,"أكواد استعادة جديدة");});
  o.querySelector("#se-totp").onclick=async()=>{
    if(s.totpEnabled){askCode("تعطيل تطبيق المصادقة",async code=>{await call("/totp/disable",{code});localStorage.removeItem("sfq_totp_session");sessionStorage.removeItem("sfq_totp_session");codesView(o,[],"عُطّلت المصادقة الثنائية");});return;}
    const d=await call("/totp/enroll/start",{}).catch(e=>({error:e.message}));
    if(d.error){err(d.error);return;}
    wrapOf(o).innerHTML=`<h2>اربط تطبيق المصادقة</h2><p>اضغط فتح التطبيق، أو امسح الرمز، أو انسخ المفتاح والصقه في تطبيق المصادقة:</p><div class="ksp-qr">${qrSvg(d.otpauth)}</div><p class="ksp-secret">${d.secretFormatted}</p><button id="tcopy" style="${btn}">نسخ المفتاح</button><a href="${d.otpauth}" style="display:block;text-align:center;background:#A3243A;color:#fff;border-radius:999px;padding:12px 20px;font-weight:700;text-decoration:none;margin-top:8px">فتح في تطبيق المصادقة على هذا الجهاز</a><p style="margin:14px 0 8px;font-weight:700">ليس عندك تطبيق مصادقة؟ اختر المناسب لجهازك:</p><div style="display:grid;gap:8px">${authenticatorApps()}</div><input id="tc" inputmode="numeric" autocomplete="one-time-code" class="ksp-input" placeholder="رمز 6 أرقام"><p id="te" style="color:#B42318"></p><button id="tv" style="${btn}">تأكيد وتفعيل</button><button id="tx2" style="${ghost}">إلغاء</button>`;
    o.querySelector("#tcopy").onclick=async e=>{const ok=await copyText((d.secret||d.secretFormatted||"").replace(/\s+/g,""));e.currentTarget.textContent=ok?"تم نسخ المفتاح ✓":"تعذر النسخ — انسخه يدوياً";};
    o.querySelector("#tx2").onclick=()=>o.remove();
    o.querySelector("#tv").onclick=async()=>{try{const c=await call("/totp/enroll/confirm",{code:o.querySelector("#tc").value});saveSession(c,false);codesView(o,c.backupCodes,"تم التفعيل");}catch(e){o.querySelector("#te").textContent=e.message}};
  };
}
function boot(){
  window.SaadSecurityPanel=panel;
  document.addEventListener("click",e=>{const t=e.target.closest&&e.target.closest("[data-open-security]");if(t){e.preventDefault();panel();}});
  let last="";setInterval(()=>{const uid=auth.currentUser?.uid||"";if(uid&&uid!==last){last=uid;gate()}if(!uid)last=""},2500);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
