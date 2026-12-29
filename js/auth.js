/* =====================================================================
   SchoolHub SaaS — sign-in, permissions, platform console, users,
   roles, audit log, plan page, session timeout and start-up.
   Passwords are handled by Firebase Authentication; this file never
   sees or stores a password hash.
   ===================================================================== */

const FALLBACK_LOGO = "data:image/svg+xml;utf8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="58" fill="#14398a"/><circle cx="60" cy="60" r="50" fill="none" stroke="#e7b94d" stroke-width="4"/><path d="M28 50 60 34l32 16-32 16z" fill="#e7b94d"/><path d="M40 58v14c10 8 30 8 40 0V58L60 68z" fill="#fff"/><text x="60" y="100" text-anchor="middle" font-family="Arial" font-weight="700" font-size="14" fill="#fff">SCHOOL</text></svg>`);
const DEFAULT_LOGO = window.SCHOOL_LOGO || FALLBACK_LOGO;

/* ---------- Plans (what each subscription includes) ---------- */
const PLANS = {
  basic:    { name: "Basic",    modules: ["stu","aca","att","exam","fee","com","rep"] },
  standard: { name: "Standard", modules: ["stu","aca","att","exam","fee","com","rep","fo","inc","exp","hr"] },
  premium:  { name: "Premium",  modules: ["stu","aca","att","exam","fee","com","rep","fo","inc","exp","hr"] }
};
const ADDONS = [["fo","Front Office"],["inc","Income"],["exp","Expenses"],["hr","Human Resource"]];

/* ---------- Roles and permissions ---------- */
const MODS=[["dashboard","Dashboard"],["fo","Front Office"],["stu","Student Information"],["aca","Academics"],["att","Attendance"],["exam","Examinations"],["fee","Fees Collection"],["inc","Income"],["exp","Expenses"],["hr","Human Resource"],["com","Communicate"],["rep","Reports"],["usr","Users & Roles"],["sys","System Settings"]];
const ACTS=[["view","View"],["add","Add"],["edit","Edit"],["delete","Delete"]];
const FULL=["view","add","edit","delete"];
const PERMS=o=>Object.fromEntries(MODS.map(([k])=>[k,o[k]||[]]));
const DEFAULT_ROLES={
 "role-superadmin":{name:"Super Admin",system:true,desc:"Full access to every module and every branch of this school.",perms:PERMS(Object.fromEntries(MODS.map(([k])=>[k,FULL])))},
 "role-admin":{name:"Admin",desc:"Runs the school day to day. Can see users but not change them.",perms:PERMS({...Object.fromEntries(MODS.map(([k])=>[k,FULL])),dashboard:["view"],usr:["view"]})},
 "role-teacher":{name:"Teacher",desc:"Takes attendance, enters marks and reads student records.",perms:PERMS({dashboard:["view"],stu:["view"],aca:["view"],att:["view","add","edit"],exam:["view","add","edit"],com:["view"],rep:["view"]})},
 "role-accountant":{name:"Accountant",desc:"Collects fees and records income, expenses and payroll.",perms:PERMS({dashboard:["view"],stu:["view"],fee:FULL,inc:FULL,exp:FULL,hr:["view","add"],rep:["view"]})},
 "role-receptionist":{name:"Receptionist",desc:"Handles the front office, enquiries and new admissions.",perms:PERMS({dashboard:["view"],fo:FULL,stu:["view","add","edit"],aca:["view"],com:["view","add"]})}
};
const roleOf=u=>u&&byId("roles",u.role);
const roleName=()=>SESSION&&SESSION.platform?"Platform support":(roleOf(SESSION)||{}).name||"No role";
const isSuper=u=>!!u&&(u.platform||u.role==="role-superadmin");
const moduleOn=m=>["dashboard","usr","sys"].includes(m)||!!(SCHOOL&&(SCHOOL.modules||[]).includes(m));
function perm(mod,act){
  if(!SESSION||!SCHOOL||!moduleOn(mod))return false;
  if(isSuper(SESSION))return true;
  const r=roleOf(SESSION);return !!r&&((r.perms||{})[mod]||[]).includes(act);
}
const modOf=r=>r==="dashboard"?"dashboard":(ROUTE_META[r]&&ROUTE_META[r].gid)||"dashboard";
const curMod=()=>modOf(route());
const modName=m=>(MODS.find(x=>x[0]===m)||[0,m])[1];
const initials=n=>String(n||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
const validUsername=u=>/^[a-z0-9._-]{3,30}$/.test(u);
const validCode=c=>/^[A-Z0-9]{3,12}$/.test(c);
function passwordProblem(pw){
  if(String(pw).length<8)return "Use at least 8 characters for the password.";
  if(!/[A-Za-z]/.test(pw)||!/[0-9]/.test(pw))return "Use both letters and numbers in the password.";
  return null;
}
const loginEmail=(login,code)=>{login=String(login||"").trim().toLowerCase();return login.includes("@")?login:`${login}@${String(code).toLowerCase()}.${CFG.loginDomain}`;};
const isSyntheticEmail=e=>String(e||"").endsWith("."+CFG.loginDomain);
function authMessage(e,owner){
  const c=(e&&e.code)||"";
  if(["auth/invalid-credential","auth/wrong-password","auth/user-not-found","auth/invalid-login-credentials","auth/invalid-email"].includes(c))return owner?"Wrong email or password.":(CFG.fixedSchoolCode?"Wrong username or password.":"Wrong school code, username or password.");
  if(c==="auth/too-many-requests")return "Too many attempts. This account is locked for a short while. Try again later or reset the password.";
  if(c==="auth/user-disabled")return "This login has been disabled.";
  if(c==="auth/network-request-failed")return "No connection. Check the internet and try again.";
  if(c==="auth/email-already-in-use")return "That username or email already has an account.";
  if(c==="auth/weak-password")return "That password is too weak.";
  if(c==="auth/requires-recent-login")return "For safety, sign out and sign in again, then retry.";
  return (e&&e.message)||"Something went wrong.";
}

/* ---------- Context remembered between visits ---------- */
const CTX_KEY="schoolhub-ctx";
const getCtx=()=>{try{return JSON.parse(localStorage.getItem(CTX_KEY)||"null");}catch(e){return null;}};
const setCtx=c=>{try{c?localStorage.setItem(CTX_KEY,JSON.stringify(c)):localStorage.removeItem(CTX_KEY);}catch(e){}};
const lastCode=()=>{try{return localStorage.getItem("schoolhub-code")||"";}catch(e){return "";}};

/* ---------- Gate: sign-in screens and the platform console ---------- */
let gateMode=null,showMenu=false,loginTab="school",PLATFORM={schools:[],unsub:null};
function gate(){
  const g=$("#gate");
  if(MODE==="school"&&SESSION&&SCHOOL&&SESSION.mustChange&&!SESSION.platform){g.hidden=false;g.classList.remove("console");if(gateMode!=="mustchange"){gateMode="mustchange";g.innerHTML=mustChangeHTML();bindMustChange();}return false;}
  if(MODE==="school"&&SESSION&&SCHOOL){if(!g.hidden){g.hidden=true;g.innerHTML="";g.classList.remove("console");gateMode=null;}return true;}
  g.hidden=false;
  if(MODE==="platform"){g.classList.add("console");renderPlatform(g);gateMode="platform";return false;}
  g.classList.remove("console");
  const mode=MODE==="nocfg"?"nocfg":MODE==="auth"?"login":"wait";
  if(mode!==gateMode){gateMode=mode;g.innerHTML=gateHTML(mode);bindGate(mode);}
  return false;
}
function brandPanel(){
  return `<div class="gate-brand"><button type="button" class="icon-btn theme-btn gate-theme" data-theme-toggle></button><div class="gate-id"><img class="gate-logo" src="${DEFAULT_LOGO}" alt=""><div><h1>${esc(CFG.platformName||"SchoolHub")}</h1><div class="tag">${esc(CFG.tagline||"School management for every campus")}</div></div></div>
   <div class="gate-news"><h3>Secure by design</h3>
    <div class="gn"><b>Each school's data is sealed off</b><span>The server checks every read and write against the school, the person's role and their branch.</span></div>
    <div class="gn"><b>Every change is recorded</b><span>An audit log keeps who changed what and when, and it cannot be edited.</span></div>
    <div class="gn"><b>Sign-ins protected by Google</b><span>Passwords are stored by Firebase Authentication, with automatic lock-out after repeated failures.</span></div></div></div>`;
}
function gateHTML(mode){
  if(mode==="nocfg")return brandPanel()+`<div class="gate-form-wrap"><div class="gate-card"><h2>Setup needed</h2><p class="muted" style="margin:0">This copy of SchoolHub is not connected to a Firebase project yet. Add the project's web config to <span class="mono">js/config.js</span>.</p></div></div>`;
  if(mode==="wait")return brandPanel()+`<div class="gate-form-wrap"><div class="gate-card"><h2>Signing you in…</h2><p class="muted" style="margin:0">Checking your account and school.</p></div></div>`;
  const tabs=`<div class="tabs" role="tablist" style="margin:-6px -4px 4px"><button type="button" class="${loginTab==="school"?"on":""}" data-tab="school" role="tab">${CFG.fixedSchoolCode?"Staff & students":"School staff"}</button><button type="button" class="${loginTab==="owner"?"on":""}" data-tab="owner" role="tab">${CFG.fixedSchoolCode?"Owner":"Platform owner"}</button></div>`;
  if(loginTab==="owner")return brandPanel()+`<div class="gate-form-wrap"><form class="gate-card" id="ownerForm" autocomplete="on">${tabs}<h2>Owner sign in</h2><p class="muted" style="margin:0">For the company that runs ${esc(CFG.platformName)}: create and manage school accounts.</p>
   ${fieldHTML({k:"email",label:"Email",type:"email",req:true},CFG.ownerEmail||"")}
   <div class="field"><label for="f_pw">Password <span class="req">*</span></label><div class="pw-wrap"><input id="f_pw" name="pw" type="password" required autocomplete="current-password"><button type="button" class="pw-toggle" data-pwt="f_pw">Show</button></div></div>
   <div class="err" id="gErr" role="alert"></div><button class="btn primary block" type="submit">Sign in</button>
   <div class="row" style="justify-content:space-between"><button type="button" class="linkish" id="ownerCreate">First time? Create the owner account</button><button type="button" class="linkish" id="forgot">Forgot password?</button></div></form></div>`;
  return brandPanel()+`<div class="gate-form-wrap"><form class="gate-card" id="loginForm" autocomplete="on">${tabs}<h2>Sign in</h2><p class="muted" style="margin:0">${CFG.fixedSchoolCode?"Use the username and password your school administrator gave you.":"Use your school code and the login your school administrator gave you."}</p>
   ${CFG.fixedSchoolCode?`<input type="hidden" name="code" value="${esc(CFG.fixedSchoolCode)}">`:fieldHTML({k:"code",label:"School code",req:true,ph:"e.g. ALMANAAL"},lastCode())}
   ${(CFG.roleLogins||[]).length?`<div class="field"><label>Sign in as</label><div class="demo-btns role-pick">${CFG.roleLogins.map(r=>`<button type="button" data-user="${esc(r.user)}">${esc(r.role)}</button>`).join("")}</div></div>`:""}
   ${fieldHTML({k:"login",label:"Username or email",req:true})}
   <div class="field"><label for="f_pw">Password <span class="req">*</span></label><div class="pw-wrap"><input id="f_pw" name="pw" type="password" required autocomplete="current-password"><button type="button" class="pw-toggle" data-pwt="f_pw">Show</button></div></div>
   <label class="row" style="gap:8px;font-size:13px"><input type="checkbox" name="remember" id="f_remember"> Keep me signed in on this device</label>
   <div class="err" id="gErr" role="alert"></div>
   <button class="btn primary block" type="submit">Sign in</button>
   <button type="button" class="linkish" id="forgot" style="align-self:flex-start">Forgot password?</button></form></div>`;
}
function bindGate(mode){
  const g=$("#gate");
  g.querySelectorAll("[data-pwt]").forEach(b=>b.onclick=()=>{const i=$("#"+b.dataset.pwt);i.type=i.type==="password"?"text":"password";b.textContent=i.type==="password"?"Show":"Hide";});
  g.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{loginTab=b.dataset.tab;gateMode=null;gate();});
  const err=m=>{const e=$("#gErr");if(e)e.textContent=m||"";};
  if(mode!=="login")return;
  const busy=(f,on)=>{const b=f.querySelector("[type=submit]");b.disabled=on;b.textContent=on?"Please wait…":"Sign in";};
  const lf=$("#loginForm");
  g.querySelectorAll(".role-pick [data-user]").forEach(b=>b.onclick=()=>{g.querySelectorAll(".role-pick button").forEach(x=>x.classList.toggle("on",x===b));const i=$("#f_login");i.value=b.dataset.user;err("");const p=$("#f_pw");p.value="";p.focus();});
  if(lf)lf.onsubmit=async e=>{e.preventDefault();const fd=formData(e.target);
    if(CFG.ownerEmail&&String(fd.login||"").trim().toLowerCase()===CFG.ownerEmail.toLowerCase()){err("This is the owner account: sign in on the Owner tab.");return;}busy(e.target,true);const m=await schoolLogin(fd.code,fd.login,fd.pw,!!fd.remember);busy(e.target,false);if(m)err(m);};
  const of=$("#ownerForm");
  if(of){of.onsubmit=async e=>{e.preventDefault();const fd=formData(e.target);busy(e.target,true);const m=await ownerLogin(fd.email,fd.pw);busy(e.target,false);if(m)err(m);};
    $("#ownerCreate").onclick=()=>ownerCreateModal();}
  const fg=$("#forgot");
  if(fg)fg.onclick=async()=>{
    const f=$("#loginForm")||$("#ownerForm");const fd=formData(f);
    const email=loginTab==="owner"?fd.email:loginEmail(fd.login||"",fd.code||"X");
    if(!email||isSyntheticEmail(email)){err("Accounts that sign in with a username are reset by the school administrator. Ask them for a new password.");return;}
    try{await AUTH.sendPasswordResetEmail(email);err("");toast("If that email has an account, a reset link is on its way.");}catch(x){err(authMessage(x));}
  };
}

/* ---------- Sign-in flows ---------- */
async function schoolLogin(code,login,pw,remember){
  code=String(code||"").trim().toUpperCase();
  if(!validCode(code))return "Enter the school code: 3 to 12 letters or digits.";
  let sid;
  try{const cs=await FS.collection("schoolCodes").doc(code).get();if(!cs.exists)return "No school uses that code.";sid=cs.data().schoolId;}
  catch(e){return authMessage(e);}
  try{
    await AUTH.setPersistence(remember?firebase.auth.Auth.Persistence.LOCAL:firebase.auth.Auth.Persistence.SESSION);
    setCtx({type:"school",sid,code});try{localStorage.setItem("schoolhub-code",code);}catch(e){}
    await AUTH.signInWithEmailAndPassword(await resolveLogin(sid,login,code),pw);
  }catch(e){setCtx(null);return authMessage(e);}
  return null;
}
// A username maps to its sign-in email through /schools/{sid}/logins/{username}
// (so an administrator can give someone a fresh login); older accounts fall back
// to username@code.domain.
async function resolveLogin(sid,login,code){
  login=String(login||"").trim().toLowerCase();
  if(login.includes("@"))return login;
  try{const d=await FS.collection("schools").doc(sid).collection("logins").doc(login).get();if(d.exists&&d.data().email)return d.data().email;}catch(e){}
  return loginEmail(login,code);
}
const loginsRef=sid=>FS.collection("schools").doc(sid).collection("logins");
async function ownerLogin(email,pw){
  try{await AUTH.setPersistence(firebase.auth.Auth.Persistence.SESSION);setCtx({type:"platform"});await AUTH.signInWithEmailAndPassword(String(email).trim(),pw);}
  catch(e){setCtx(null);return authMessage(e,true);}
  return null;
}
function ownerCreateModal(){
  if(!CFG.ownerEmail){toast("Set ownerEmail in js/config.js first.");return;}
  modal({title:"Create the owner account",branched:false,saveLabel:"Create account",body:`<p class="muted" style="margin-top:0">Only <b>${esc(CFG.ownerEmail)}</b> can become the platform owner. After creating the account, open the verification email, then sign in.</p><div class="form-grid">${pwField("opw","Password")}${pwField("opw2","Confirm password")}</div>`,
    onSave:async fd=>{const p=passwordProblem(fd.opw);if(p){toast(p);return false;}if(fd.opw!==fd.opw2){toast("The passwords do not match.");return false;}
      try{const a=secondaryAuth();const cred=await a.createUserWithEmailAndPassword(CFG.ownerEmail,fd.opw);await cred.user.sendEmailVerification();await a.signOut();
        toast("Account created. Check your email and click the verification link, then sign in.");return true;}
      catch(e){toast(authMessage(e));return false;}}});
  bindPwToggles();
}

/* ---------- After Firebase reports who is signed in ---------- */
async function onAuth(user){
  AUTH_USER=user;
  if(!user){stopListeners();if(PLATFORM.unsub){PLATFORM.unsub();PLATFORM.unsub=null;}SESSION=null;SCHOOL=null;IS_PLATFORM=false;MODE="auth";gateMode=null;render();return;}
  MODE="loading";gateMode=null;render();
  const ctx=getCtx()||{};
  try{
    IS_PLATFORM=(await FS.collection("platformAdmins").doc(user.uid).get()).exists;
  }catch(e){IS_PLATFORM=false;}
  try{
    if(ctx.type==="platform"){
      if(!IS_PLATFORM)await claimOwner(user);
      if(!IS_PLATFORM)return;
      enterPlatform();
    }else if(ctx.type==="support"&&IS_PLATFORM){await enterSchool(ctx.sid,true);}
    else if(ctx.type==="school"){await enterSchool(ctx.sid,false);}
    else await signOut();
  }catch(e){console.error(e);await signOut(friendlyError(e));}
}
async function claimOwner(user){
  if(!CFG.ownerEmail||user.email!==CFG.ownerEmail){await signOut("This account is not a platform owner.");return;}
  await user.reload();
  if(!AUTH.currentUser.emailVerified){await AUTH.currentUser.sendEmailVerification().catch(()=>{});await signOut("Verify your email first: we sent a new link. Then sign in again.");return;}
  await AUTH.currentUser.getIdToken(true);
  await FS.collection("platformAdmins").doc(user.uid).set({email:user.email,name:"Platform owner",createdAt:new Date().toISOString()});
  IS_PLATFORM=true;
}
async function enterSchool(sid,asPlatform){
  const sdoc=await FS.collection("schools").doc(sid).get();
  if(!sdoc.exists){await signOut("This school account no longer exists.");return;}
  SCHOOL={id:sdoc.id,...sdoc.data()};
  if(asPlatform){
    SESSION={id:AUTH_USER.uid,platform:true,name:"Platform support",username:"platform",role:"role-superadmin",branchId:"all",status:"Active"};
  }else{
    if(SCHOOL.status!=="active"){await signOut("This school's account is suspended. Contact the SchoolHub provider.");return;}
    const m=await FS.collection("schools").doc(sid).collection("members").doc(AUTH_USER.uid).get();
    if(!m.exists){await signOut("This login is not part of that school.");return;}
    SESSION={id:m.id,...m.data()};
    if(SESSION.status!=="Active"){await signOut("Your account has been disabled. Ask your school administrator.");return;}
    FS.collection("schools").doc(sid).collection("members").doc(AUTH_USER.uid).update({lastLogin:new Date().toISOString()}).catch(()=>{});
  }
  const mb=myBranch();let saved=null;try{saved=localStorage.getItem("schoolhub-branch-"+sid);}catch(e){}
  CUR=mb||saved||"all";
  MODE="school";openGroups.clear();startListeners();lastActive=Date.now();
  if(location.hash&&location.hash!=="#dashboard")location.hash="dashboard";else render();
  toast(asPlatform?`Support mode: ${SCHOOL.name}`:`Welcome, ${SESSION.name||SESSION.username}`);
}
function enterPlatform(){
  MODE="platform";lastActive=Date.now();stopListeners();SCHOOL=null;SESSION=null;
  if(PLATFORM.unsub)PLATFORM.unsub();
  PLATFORM.unsub=FS.collection("schools").onSnapshot(s=>{PLATFORM.schools=s.docs.map(d=>({id:d.id,...d.data()}));if(MODE==="platform")render();},e=>toast(friendlyError(e)));
  render();
}
async function signOut(msg){
  stopListeners();if(PLATFORM.unsub){PLATFORM.unsub();PLATFORM.unsub=null;}
  SESSION=null;SCHOOL=null;IS_PLATFORM=false;showMenu=false;setCtx(null);$("#modalRoot").innerHTML="";
  try{await AUTH.signOut();}catch(e){}
  MODE="auth";gateMode=null;history.replaceState(null,"","#dashboard");render();if(msg)toast(msg);
}
const logout=signOut;

/* ---------- Idle sign-out ---------- */
let lastActive=Date.now();
["pointerdown","keydown","touchstart","scroll"].forEach(ev=>document.addEventListener(ev,()=>{lastActive=Date.now();},{passive:true,capture:true}));
setInterval(()=>{const lim=(CFG.sessionTimeoutMinutes||30)*60000;if((MODE==="school"||MODE==="platform")&&Date.now()-lastActive>lim)signOut(`You were signed out after ${CFG.sessionTimeoutMinutes||30} minutes without activity.`);},30000);

/* ---------- User menu ---------- */
function renderUserChip(){
  const el=$("#userChip");if(!SESSION){el.innerHTML="";return;}
  const login=SESSION.platform?(AUTH_USER&&AUTH_USER.email):(SESSION.email&&!isSyntheticEmail(SESSION.email)?SESSION.email:SESSION.username);
  el.innerHTML=`<button class="user-btn" id="userBtn" aria-haspopup="true" aria-expanded="${showMenu}"><span class="avatar">${esc(initials(SESSION.name))}</span><span><span class="un">${esc(SESSION.name)}</span><span class="ur">${esc(roleName())}</span></span></button>
  ${showMenu?`<div class="user-menu" role="menu"><div class="um-h"><b>${esc(SESSION.name)}</b><span class="mono">${esc(login||"")}</span> · ${esc(roleName())}<br>${esc(SCHOOL?SCHOOL.name+" ("+SCHOOL.code+")":"")}<br>${esc(SESSION.branchId&&SESSION.branchId!=="all"?branchName(SESSION.branchId):"All branches")}</div>
   ${SESSION.platform?`<button id="umBack" role="menuitem">Back to platform console</button>`:`<button id="umPw" role="menuitem">Change password</button>`}<button id="umOut" role="menuitem">Sign out</button></div>`:""}`;
  $("#userBtn").onclick=e=>{e.stopPropagation();showMenu=!showMenu;renderUserChip();};
  if(showMenu){
    $("#umOut").onclick=()=>signOut("You have signed out.");
    const pw=$("#umPw");if(pw)pw.onclick=()=>{showMenu=false;renderUserChip();changePwModal();};
    const bk=$("#umBack");if(bk)bk.onclick=()=>{showMenu=false;setCtx({type:"platform"});enterPlatform();};
  }
}
document.addEventListener("click",e=>{if(showMenu&&!e.target.closest("#userChip")){showMenu=false;renderUserChip();}});
function pwField(k,label){return `<div class="field"><label for="f_${k}">${label} <span class="req">*</span></label><div class="pw-wrap"><input id="f_${k}" name="${k}" type="password" required autocomplete="new-password"><button type="button" class="pw-toggle" data-pwt="f_${k}">Show</button></div></div>`;}
function bindPwToggles(){document.querySelectorAll("#modalRoot [data-pwt]").forEach(b=>b.onclick=()=>{const i=$("#"+b.dataset.pwt);i.type=i.type==="password"?"text":"password";b.textContent=i.type==="password"?"Show":"Hide";});}
function changePwModal(){
  modal({title:"Change your password",branched:false,free:true,saveLabel:"Change password",body:`<div class="form-grid">${pwField("cur","Current password")}<div></div>${pwField("pw","New password")}${pwField("pw2","Confirm new password")}</div><p class="muted" style="font-size:12.5px;margin-bottom:0">At least 8 characters, with letters and numbers.</p>`,
   onSave:async fd=>{const p=passwordProblem(fd.pw);if(p){toast(p);return false;}if(fd.pw!==fd.pw2){toast("The new passwords do not match.");return false;}
     try{const u=AUTH.currentUser;await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email,fd.cur));await u.updatePassword(fd.pw);toast("Password changed");return true;}
     catch(e){toast(e.code==="auth/invalid-credential"||e.code==="auth/wrong-password"?"The current password is wrong.":authMessage(e));return false;}}});
  bindPwToggles();
}

/* =================== Platform console (owner) =================== */
let platQ="";
function renderPlatform(g){
  const list=sortBy(PLATFORM.schools,s=>s.name).filter(s=>!platQ||(s.name+" "+s.code).toLowerCase().includes(platQ.toLowerCase()));
  const all=PLATFORM.schools,act=all.filter(s=>s.status==="active").length;
  const byPlan=k=>all.filter(s=>s.plan===k).length;
  g.innerHTML=`<div class="console-wrap"><header class="console-top"><div class="row" style="gap:12px"><img class="console-logo" src="${DEFAULT_LOGO}" alt=""><div><div class="crumb">Platform console</div><h1>${esc(CFG.platformName)}</h1></div></div>
   <div class="row console-user"><span class="mono">${esc(AUTH_USER?AUTH_USER.email:"")}</span><button type="button" class="icon-btn theme-btn" data-theme-toggle></button><button class="btn" id="platOut">Sign out</button></div></header>
   <main class="content" style="max-width:1200px;margin:0 auto">
   <div class="kpis"><div class="kpi t-a"><span class="ic">${ico("fo")}</span><span class="k">Schools</span><span class="v">${all.length}</span><span class="s">${act} active · ${all.length-act} suspended</span></div>
    <div class="kpi t-b"><span class="ic">${ico("rep")}</span><span class="k">Basic / Standard / Premium</span><span class="v">${byPlan("basic")} / ${byPlan("standard")} / ${byPlan("premium")}</span><span class="s">Schools on each plan</span></div>
    <div class="kpi t-c"><span class="ic">${ico("key")}</span><span class="k">Your role</span><span class="v" style="font-size:18px">Platform owner</span><span class="s">Creates schools, sets plans, gives support</span></div></div>
   <div class="panel"><div class="panel-h"><div class="row grow"><h2>Schools</h2><input class="inp" style="max-width:240px" id="platQ" placeholder="Search name or code" value="${esc(platQ)}" aria-label="Search schools"></div><div class="row">${CFG.legacyImport?`<button class="btn" id="platImport">Import classroom data</button>`:""}<button class="btn primary" id="platNew">+ New school</button></div></div>
   ${!list.length?`<div class="empty"><strong>No schools yet</strong>Create the first school account. You set its code, plan and first administrator.</div>`:
   `<div class="tbl-wrap"><table><thead><tr><th>School</th><th>Code</th><th>Plan</th><th>Modules</th><th>Status</th><th>Created</th><th></th></tr></thead><tbody>
   ${list.map(s=>`<tr><td><strong>${esc(s.name)}</strong><div class="muted" style="font-size:12px">${esc(s.contactEmail||"")}</div></td><td class="mono">${esc(s.code)}</td><td>${esc((PLANS[s.plan]||{}).name||s.plan)}</td><td class="muted" style="font-size:12px">${(s.modules||[]).length} modules</td>
    <td><span class="chip ${s.status==="active"?"ok":"bad"}">${s.status==="active"?"Active":"Suspended"}</span></td><td class="mono muted">${esc(String(s.createdAtText||"").slice(0,10))}</td>
    <td style="white-space:nowrap;text-align:right"><button class="btn sm" data-open="${s.id}">Open</button> <button class="btn sm" data-edit="${s.id}">Plan & status</button></td></tr>`).join("")}</tbody></table></div>`}</div>
   <div class="note">Opening a school puts you in <b>support mode</b>: you see and can change that school's records, and every change you make is written to its audit log under your account.</div>
   </main></div>`;
  $("#platOut").onclick=()=>signOut("You have signed out.");
  $("#platNew").onclick=()=>newSchoolModal();
  const pi=$("#platImport");if(pi)pi.onclick=()=>importModal();
  const q=$("#platQ");q.oninput=e=>{platQ=e.target.value;const p=e.target.selectionStart;render();const el=$("#platQ");el.focus();el.setSelectionRange(p,p);};
  g.querySelectorAll("[data-open]").forEach(b=>b.onclick=async()=>{setCtx({type:"support",sid:b.dataset.open});if(PLATFORM.unsub){PLATFORM.unsub();PLATFORM.unsub=null;}await enterSchool(b.dataset.open,true);});
  g.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>editSchoolModal(PLATFORM.schools.find(s=>s.id===b.dataset.edit)));
}
function newSchoolModal(){
  modal({title:"New school account",branched:false,wide:true,saveLabel:"Create school",body:`<div class="form-grid">
   <div class="form-sec">School</div>
   ${fieldHTML({k:"name",label:"School name",req:true,ph:"Al Manaal Modern School"})}${fieldHTML({k:"code",label:"School code (used to sign in)",req:true,ph:"ALMANAAL"})}
   ${fieldHTML({k:"plan",label:"Plan",type:"select",opts:Object.entries(PLANS).map(([k,p])=>[k,p.name])},"standard")}${fieldHTML({k:"contactEmail",label:"School contact email",type:"email"})}
   ${fieldHTML({k:"city",label:"City"},"Galkacyo")}${fieldHTML({k:"currency",label:"Currency",type:"select",opts:[["$","$ (US dollar)"],["Sh ","Sh (Somali shilling)"],["KSh ","KSh (Kenyan shilling)"]]})}
   <div class="form-sec">First administrator (Super Admin of this school)</div>
   ${fieldHTML({k:"adminName",label:"Full name",req:true})}${fieldHTML({k:"adminUser",label:"Username",req:true,ph:"admin"})}
   ${fieldHTML({k:"adminEmail",label:"Real email (optional, enables password reset by email)",type:"email",full:true})}
   ${pwField("pw","Password")}${pwField("pw2","Confirm password")}</div>`,
   onSave:async fd=>{
     const code=String(fd.code||"").trim().toUpperCase(),un=String(fd.adminUser||"").trim().toLowerCase();
     if(!validCode(code)){toast("The school code must be 3 to 12 letters or digits.");return false;}
     if(!validUsername(un)){toast("Usernames use 3–30 lowercase letters, digits, dots, dashes or underscores.");return false;}
     const p=passwordProblem(fd.pw);if(p){toast(p);return false;}if(fd.pw!==fd.pw2){toast("The passwords do not match.");return false;}
     try{await createSchool({...fd,code,adminUser:un});toast(`${fd.name} created. Sign-in: code ${code}, username ${un}.`);return true;}
     catch(e){console.error(e);toast(e.code&&e.code.startsWith("auth/")?authMessage(e):friendlyError(e));return false;}
   }});
  bindPwToggles();
}
async function createSchool(fd){
  const codeRef=FS.collection("schoolCodes").doc(fd.code);
  if((await codeRef.get()).exists){const e=new Error("That school code is already taken.");e.code="perm";throw e;}
  const sref=FS.collection("schools").doc();const sid=sref.id;const now=new Date().toISOString();
  // 1. Administrator login (created first so a failure leaves no half-made school).
  const email=fd.adminEmail?String(fd.adminEmail).trim().toLowerCase():loginEmail(fd.adminUser,fd.code);
  const sa=secondaryAuth();const cred=await sa.createUserWithEmailAndPassword(email,fd.pw);const adminUid=cred.user.uid;await sa.signOut();
  // 2. School, code, default roles, settings, main branch and starter lists.
  const b=FS.batch();
  b.set(sref,{name:fd.name.trim(),code:fd.code,plan:fd.plan,modules:PLANS[fd.plan].modules,status:"active",contactEmail:fd.contactEmail||"",city:fd.city||"",createdAt:serverTime(),createdAtText:now,createdBy:AUTH_USER.uid});
  b.set(codeRef,{schoolId:sid,name:fd.name.trim()});
  for(const [id,r] of Object.entries(DEFAULT_ROLES))b.set(sref.collection("roles").doc(id),r);
  b.set(sref.collection("settings").doc("school"),{name:fd.name.trim(),session:new Date().getFullYear()+"–"+(new Date().getFullYear()+1),term:"Term 1",currency:fd.currency||"$",email:fd.contactEmail||"",address:fd.city||""});
  b.set(sref.collection("branches").doc("main"),{name:"Main Campus",code:"MAIN"});
  const starter=[["section","A"],["section","B"],["feetype","Tuition"],["feetype","Exam fee"],["incomehead","Donation"],["expensehead","Electricity"],["expensehead","Rent"],["expensehead","Stationery"],["category","General"],["reason","Transferred"],["reason","Graduated"]];
  for(const [k,n] of starter)b.set(sref.collection("lookups").doc(`${k}-${n.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`),{kind:k,name:n});
  b.set(sref.collection("members").doc(adminUid),{username:fd.adminUser,name:fd.adminName.trim(),email,role:"role-superadmin",branchId:"all",status:"Active",createdAt:now,createdBy:AUTH_USER.uid});
  if(isSyntheticEmail(email))b.set(loginsRef(sid).doc(fd.adminUser),{email});
  await b.commit();
}
function editSchoolModal(s){
  if(!s)return;
  modal({title:"Plan & status: "+s.name,branched:false,saveLabel:"Save",body:`<div class="form-grid">
   ${fieldHTML({k:"name",label:"School name",req:true},s.name)}${fieldHTML({k:"plan",label:"Plan",type:"select",opts:Object.entries(PLANS).map(([k,p])=>[k,p.name])},s.plan)}
   ${fieldHTML({k:"status",label:"Status",type:"select",opts:[["active","Active"],["suspended","Suspended (nobody in the school can sign in)"]]},s.status)}${fieldHTML({k:"contactEmail",label:"Contact email",type:"email"},s.contactEmail)}
   <div class="field full"><label>Extra modules on top of the plan</label><div class="checks">${ADDONS.map(([k,t])=>`<label><input type="checkbox" name="addon" value="${k}" ${(s.modules||[]).includes(k)?"checked":""}>${esc(t)}</label>`).join("")}</div></div>
   <div class="field full"><label for="f_notes">Notes (billing, contacts)</label><textarea id="f_notes" name="notes" rows="2">${esc(s.notes||"")}</textarea></div></div>`,
   onSave:async fd=>{const add=[].concat(fd.addon||[]);const mods=[...new Set([...PLANS[fd.plan].modules,...add])];
     return safe(async()=>{const b=FS.batch();b.update(FS.collection("schools").doc(s.id),{name:fd.name.trim(),plan:fd.plan,status:fd.status,contactEmail:fd.contactEmail||"",modules:mods,notes:fd.notes||""});
       b.set(FS.collection("schoolCodes").doc(s.code),{schoolId:s.id,name:fd.name.trim()});await b.commit();},"School updated");}});
}

/* =================== First sign-in: choose your own password =================== */
function mustChangeHTML(){
  return brandPanel()+`<div class="gate-form-wrap"><form class="gate-card" id="mcForm" autocomplete="off"><h2>Choose your password</h2>
   <p class="muted" style="margin:0">Welcome, <b>${esc(SESSION.name||SESSION.username)}</b>. You signed in with a password someone gave you. Choose your own now: only you will know it.</p>
   <div class="field"><label for="f_npw">New password <span class="req">*</span></label><div class="pw-wrap"><input id="f_npw" name="npw" type="password" required autocomplete="new-password"><button type="button" class="pw-toggle" data-pwt="f_npw">Show</button></div></div>
   <div class="field"><label for="f_npw2">Confirm new password <span class="req">*</span></label><div class="pw-wrap"><input id="f_npw2" name="npw2" type="password" required autocomplete="new-password"><button type="button" class="pw-toggle" data-pwt="f_npw2">Show</button></div></div>
   <p class="muted" style="font-size:12.5px;margin:0">At least 8 characters, with letters and numbers.</p>
   <div class="err" id="gErr" role="alert"></div><button class="btn primary block" type="submit">Save and continue</button>
   <button type="button" class="linkish" id="mcOut" style="align-self:flex-start">Sign out</button></form></div>`;
}
function bindMustChange(){
  const g=$("#gate");
  g.querySelectorAll("[data-pwt]").forEach(b=>b.onclick=()=>{const i=$("#"+b.dataset.pwt);i.type=i.type==="password"?"text":"password";b.textContent=i.type==="password"?"Show":"Hide";});
  $("#mcOut").onclick=()=>signOut("You have signed out.");
  $("#mcForm").onsubmit=async e=>{e.preventDefault();const fd=formData(e.target);const err=m=>{$("#gErr").textContent=m||"";};
    const p=passwordProblem(fd.npw);if(p){err(p);return;}if(fd.npw!==fd.npw2){err("The passwords do not match.");return;}
    const b=e.target.querySelector("[type=submit]");b.disabled=true;b.textContent="Saving…";
    try{await AUTH.currentUser.updatePassword(fd.npw);
      await FS.collection("schools").doc(SCHOOL.id).collection("members").doc(AUTH_USER.uid).update({mustChange:false});
      SESSION={...SESSION,mustChange:false};gateMode=null;render();toast("Password saved. Welcome!");}
    catch(x){b.disabled=false;b.textContent="Save and continue";
      if(x.code==="auth/requires-recent-login"){await signOut("For your safety, sign in again, then choose your password.");return;}
      err(x.code&&String(x.code).startsWith("auth/")?authMessage(x):friendlyError(x));}};
}

/* =================== Import the classroom (open) database =================== */
// The earlier classroom edition kept everything in top-level collections with
// open rules. The owner copies it once into /schools/<code>/..., giving every
// old user a real Firebase login that must choose its own password.
const LEGACY_COLS=["settings","branches","lookups","subjects","classes","students","staff","attendance","staffAtt","exams","payments","feeMaster","txns","payroll","leaves","frontoffice","notices","users","roles"];
function importModal(){
  modal({title:"Import classroom data",branched:false,free:true,wide:true,saveLabel:"Start import",body:`<p style="margin-top:0">Copies every record of the earlier classroom system (students, classes, attendance, exams, fees, staff, branches, users and roles) into the secured school <b class="mono">${esc(CFG.fixedSchoolCode||"ALMANAAL")}</b>. Running it again later is safe: it updates records and skips users who already have a login.</p>
   <div class="note">Old passwords cannot be carried over (they were never stored readably). Every old user gets the first password below and must choose their own at first sign-in.</div>
   <div class="form-grid">${fieldHTML({k:"classPw",label:"First password for students and staff",req:true,ph:"e.g. Manaal2027"})}${pwField("superPw","First password for Super Admin accounts")}
   <p class="full muted" style="font-size:12.5px;margin:0">Both: at least 8 characters with letters and numbers. Keep the Super Admin one to yourself.</p><div class="full" id="impOut"></div></div>`,
   onSave:async fd=>{
     for(const k of ["classPw","superPw"]){const p=passwordProblem(fd[k]);if(p){toast(p);return false;}}
     if(fd.classPw===fd.superPw){toast("Use a different password for Super Admin accounts.");return false;}
     const out=$("#impOut");const btn=document.querySelector("#mform [type=submit]");btn.disabled=true;
     const say=m=>{out.innerHTML=`<div class="note">${esc(m)}</div>`;};
     try{const r=await importLegacy(fd,say);setTimeout(()=>showImportResult(r,fd),60);return true;}
     catch(e){console.error(e);btn.disabled=false;say("Stopped: "+(e.code&&String(e.code).startsWith("auth/")?authMessage(e):(e.code==="perm"?e.message:friendlyError(e))));return false;}
   }});
  bindPwToggles();
}
async function importLegacy(fd,say){
  const code=CFG.fixedSchoolCode||"ALMANAAL",sid=code.toLowerCase(),now=new Date().toISOString();
  const L={};let total=0;
  // The classroom data may live in another Firebase project (legacyFirebase in config.js).
  let LFS=FS;
  if(CFG.legacyFirebase){const la=firebase.apps.find(a=>a.name==="legacy")||firebase.initializeApp(CFG.legacyFirebase,"legacy");LFS=la.firestore?la.firestore():firebase.firestore(la);}
  for(const c of LEGACY_COLS){say(`Reading ${c}…`);const snap=await LFS.collection(c).get();L[c]=snap.docs.map(d=>({id:d.id,...d.data()}));total+=L[c].length;}
  if(!total){const e=new Error("No classroom data was found to import.");e.code="perm";throw e;}
  // 1. The school itself (once).
  const sref=FS.collection("schools").doc(sid);
  if(!(await sref.get()).exists){
    const codeRef=FS.collection("schoolCodes").doc(code);
    if((await codeRef.get()).exists){const e=new Error("The code "+code+" already belongs to another school.");e.code="perm";throw e;}
    say("Creating the school…");
    const st=L.settings.find(x=>x.id==="school")||{};
    const b=FS.batch();
    b.set(sref,{name:st.name||CFG.platformName,code,plan:"premium",modules:PLANS.premium.modules,status:"active",contactEmail:st.email||"",city:"Galkacyo",createdAt:serverTime(),createdAtText:now,createdBy:AUTH_USER.uid,importedFrom:"classroom"});
    b.set(codeRef,{schoolId:sid,name:st.name||CFG.platformName});
    for(const [id,r] of Object.entries(DEFAULT_ROLES))b.set(sref.collection("roles").doc(id),r);
    b.set(sref.collection("branches").doc("main"),{name:"Main Campus",code:"MAIN"});
    await b.commit();
  }
  // 2. Work inside the school in support mode, so every write is audited.
  setCtx({type:"support",sid});if(PLATFORM.unsub){PLATFORM.unsub();PLATFORM.unsub=null;}
  await enterSchool(sid,true);
  const clean=r=>{const {id,by,byUser,_audit,at,salt,pwHash,demoPass,...rest}=r;if(at)rest.origAt=at;return rest;};
  const items=[];
  for(const c of ["settings","branches","lookups","subjects","classes","students","attendance","staffAtt","exams","payments","feeMaster","txns","payroll","leaves","frontoffice","notices"])
    for(const r of L[c])items.push([c,r.id,clean(r)]);
  for(const r of L.staff){const {salary,...rest}=clean(r);items.push(["staff",r.id,rest]);if(salary!=null&&salary!=="")items.push(["staffPay",r.id,{salary:Number(salary)||0,staffDocId:r.id,branchId:r.branchId||"main"}]);}
  for(const r of L.roles){if(r.id==="role-superadmin")continue;const {system,...rest}=clean(r);items.push(["roles",r.id,rest]);}
  SEEDING=true;
  try{for(let i=0;i<items.length;i+=40){say(`Copying records: ${Math.min(i+40,items.length)} of ${items.length}…`);await S.setMany(items.slice(i,i+40));}}
  finally{SEEDING=false;}
  // 3. Users: a real login each.
  const results=[],taken=new Set();
  const existing=new Set((await loginsRef(sid).get()).docs.map(d=>d.id));
  for(const [i,u] of L.users.entries()){
    say(`Creating logins: ${i+1} of ${L.users.length}…`);
    let un=cleanUsername(u.username||u.name);if(un.length<3)un=(un+"user").slice(0,8);
    let n=2;const base=un;while(taken.has(un))un=base.slice(0,26)+n++;taken.add(un);
    const sup=u.role==="role-superadmin";
    if(existing.has(un)){results.push([u.name||un,un,"Already imported",sup]);continue;}
    let email=loginEmail(un,code),nu;
    try{const sa=secondaryAuth();
      try{nu=(await sa.createUserWithEmailAndPassword(email,sup?fd.superPw:fd.classPw)).user.uid;}
      catch(e){if(e.code!=="auth/email-already-in-use")throw e;email=`${un}.m${Date.now().toString(36)}@${sid}.${CFG.loginDomain}`;nu=(await sa.createUserWithEmailAndPassword(email,sup?fd.superPw:fd.classPw)).user.uid;}
      await sa.signOut();
      SEEDING=true;try{await S.setMany([["users",nu,{username:un,email,name:u.name||un,role:u.role||"role-teacher",branchId:u.branchId||"all",status:u.status==="Disabled"?"Disabled":"Active",phone:u.phone||"",staffId:u.staffId||"",mustChange:true,legacyId:u.id,createdAt:now}]]);}finally{SEEDING=false;}
      await loginsRef(sid).doc(un).set({email});
      results.push([u.name||un,un,"Created",sup]);
    }catch(e){
      if(e.code==="auth/too-many-requests"){results.push([u.name||un,un,"Not yet: Firebase limit reached. Run the import again in an hour.",sup]);break;}
      results.push([u.name||un,un,"Failed: "+(e.code&&String(e.code).startsWith("auth/")?authMessage(e):friendlyError(e)),sup]);
    }
  }
  const counts={};for(const [c] of items)counts[c]=(counts[c]||0)+1;
  return {counts,results,records:items.length};
}
function showImportResult(r,fd){
  const ok=r.results.filter(x=>x[2]==="Created").length;
  modal({title:"Import finished",branched:false,wide:true,body:`<div class="note"><b>${r.records} records copied, ${ok} logins created.</b> Students and staff sign in with their username and the first password <span class="mono">${esc(fd.classPw)}</span>; Super Admin accounts use the Super Admin first password. Everyone chooses their own password at first sign-in.</div>
   <div class="tbl-wrap"><table><thead><tr><th>Name</th><th>Username</th><th>Result</th></tr></thead><tbody>${r.results.map(x=>`<tr><td>${esc(x[0])}${x[3]?' <span class="chip warn">Super Admin</span>':""}</td><td class="mono">${esc(x[1])}</td><td>${esc(x[2])}</td></tr>`).join("")}</tbody></table></div>
   <p class="muted" style="font-size:12.5px">Records: ${Object.entries(r.counts).map(([c,n])=>`${esc(c)} ${n}`).join(" · ")}</p>
   <button type="button" class="btn sm" id="impCopy">Copy user list</button>`});
  $("#impCopy").onclick=()=>{navigator.clipboard.writeText(r.results.map(x=>[x[0],x[1],x[2]].join("\t")).join("\n")).then(()=>toast("Copied"),()=>toast("Copy is not allowed here"));};
}

/* =================== Users =================== */
let usrFilter={q:"",role:""};
VIEWS["usr-users"]=v=>{
  $("#topActions").innerHTML=`<button class="btn" id="uBulk" ${lock(false,"add")}>+ Add many</button><button class="btn primary" id="uAdd" ${lock(false,"add")}>+ Add user</button>`;$("#uAdd").onclick=()=>userForm();$("#uBulk").onclick=()=>bulkUsersModal();
  const list=sortBy(D.users.filter(u=>(!usrFilter.role||u.role===usrFilter.role)&&(!usrFilter.q||(u.name+" "+u.username+" "+(u.email||"")).toLowerCase().includes(usrFilter.q.toLowerCase()))),u=>u.username);
  v.innerHTML=`<div class="note">Each person signs in with ${CFG.fixedSchoolCode?"":`the school code <b class="mono">${esc(SCHOOL.code)}</b>, `}their username (or email) and their own password. Their <strong>role</strong> decides what they may see and change; their <strong>branch</strong> limits which campus they see. The server enforces both.</div>
  <div class="panel"><div class="panel-h"><div class="row grow"><input class="inp" style="max-width:240px" id="uQ" placeholder="Search name, username or email" value="${esc(usrFilter.q)}" aria-label="Search users"><select class="inp small" id="uR" aria-label="Role"><option value="">All roles</option>${opt(sortBy(D.roles,r=>r.name).map(r=>[r.id,r.name]),usrFilter.role)}</select></div><span class="sub-t">${list.length} users</span></div>
  ${!list.length?`<div class="empty">No users match.</div>`:`<div class="tbl-wrap"><table><thead><tr><th>User</th><th>Sign-in</th><th>Role</th><th>Branch</th><th>Last sign-in</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(u=>{const me=SESSION&&u.id===SESSION.id;return `<tr><td><div class="row" style="gap:10px;flex-wrap:nowrap"><span class="avatar" style="width:30px;height:30px;font-size:11px">${esc(initials(u.name))}</span><strong>${esc(u.name)}</strong>${me?' <span class="chip info">You</span>':""}</div></td>
   <td class="mono">${esc(u.username)}${u.email&&!isSyntheticEmail(u.email)?`<div class="muted" style="font-size:11.5px">${esc(u.email)}</div>`:""}</td><td><span class="chip ${u.role==="role-superadmin"?"warn":"neutral"}">${esc((byId("roles",u.role)||{}).name||"No role")}</span></td>
   <td>${esc(u.branchId&&u.branchId!=="all"?branchName(u.branchId):"All branches")}</td><td class="mono muted">${u.lastLogin?new Date(u.lastLogin).toLocaleString([],{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):"Never"}</td>
   <td><span class="chip ${u.status==="Disabled"?"neutral":"ok"}">${esc(u.status||"Active")}</span></td>
   <td style="white-space:nowrap;text-align:right"><button class="btn sm" data-ue="${u.id}" ${me?"disabled":lock(false)}>Edit</button> <button class="btn sm" data-up="${u.id}" ${lock(false)}>Password</button> <button class="btn sm ghost" data-ud="${u.id}" ${me?"disabled":lock(false,"delete")}>Remove</button></td></tr>`;}).join("")}</tbody></table></div>`}</div>`;
  $("#uQ").oninput=e=>{usrFilter.q=e.target.value;const p=e.target.selectionStart;render();const el=$("#uQ");el.focus();el.setSelectionRange(p,p);};
  $("#uR").onchange=e=>{usrFilter.role=e.target.value;render();};
  v.querySelectorAll("[data-ue]").forEach(b=>b.onclick=()=>userForm(byId("users",b.dataset.ue)));
  v.querySelectorAll("[data-up]").forEach(b=>b.onclick=()=>{const u=byId("users",b.dataset.up);if(SESSION&&u.id===SESSION.id)changePwModal();else resetPw(u);});
  v.querySelectorAll("[data-ud]").forEach(b=>b.onclick=()=>{const u=byId("users",b.dataset.ud);if(lastSuper(u)){toast("Keep at least one active Super Admin.");return;}
    confirmBox("Remove "+u.username+"?",`${esc(u.name)} will no longer be able to sign in to ${esc(SCHOOL.name)}. Their past changes stay in the audit log.`,"Remove user",async()=>{await S.del("users",u.id);await dropLogin(u);},false);});
};
const lastSuper=u=>u&&u.role==="role-superadmin"&&D.users.filter(x=>x.role==="role-superadmin"&&x.status!=="Disabled").length<=1;
function userForm(u){
  const isNew=!u;u=u||{status:"Active",branchId:CUR==="all"?"all":CUR};
  const roles=sortBy(D.roles,r=>r.name).filter(r=>isSuper(SESSION)||r.id!=="role-superadmin");
  const myB=myBranch();
  const branchOpts=myB?[[myB,branchName(myB)]]:[["all","All branches"]].concat(branches().map(b=>[b.id,b.name]));
  modal({title:isNew?"Add user":"Edit "+u.username,branched:false,body:`<div class="form-grid">
   ${fieldHTML({k:"name",label:"Full name",req:true},u.name)}${isNew?fieldHTML({k:"username",label:"Username",req:true,ph:"e.g. hodan.ali"}):`<div class="field"><label>Username</label><div class="inp mono" style="background:var(--sunk)">${esc(u.username)}</div></div>`}
   ${isNew?fieldHTML({k:"email",label:"Real email (optional, for password reset)",type:"email",full:true}):""}
   ${fieldHTML({k:"role",label:"Role",type:"select",req:true,opts:[["","— Select role —"]].concat(roles.map(r=>[r.id,r.name]))},u.role)}${fieldHTML({k:"branchId",label:"Branch",type:"select",opts:branchOpts},u.branchId||"all")}
   ${fieldHTML({k:"staffId",label:"Linked staff record",type:"select",opts:[["","— None —"]].concat(sortBy(D.staff,s=>s.name).map(s=>[s.id,`${s.name} (${s.staffId})`]))},u.staffId)}${fieldHTML({k:"phone",label:"Phone",type:"tel"},u.phone)}
   ${fieldHTML({k:"status",label:"Status",type:"select",opts:["Active","Disabled"]},u.status)}<div></div>
   ${isNew?pwField("pw","Password")+pwField("pw2","Confirm password")+`<label class="full row" style="gap:8px;font-size:13px"><input type="checkbox" name="mustChange" checked> Ask them to choose their own password the first time they sign in</label><p class="full muted" style="font-size:12.5px;margin:0">At least 8 characters with letters and numbers. Give it to the person privately.</p>`:""}</div>`,
   onSave:async fd=>{
     if(!fd.role){toast("Choose a role.");return false;}
     if(!isNew&&lastSuper(u)&&(fd.status==="Disabled"||fd.role!==u.role)){toast("Keep at least one active Super Admin.");return false;}
     if(!isNew)return safe(()=>S.set("users",u.id,{...u,name:fd.name.trim(),role:fd.role,branchId:fd.branchId,staffId:fd.staffId,phone:fd.phone,status:fd.status}),"User updated");
     const un=String(fd.username||"").trim().toLowerCase();
     if(!validUsername(un)){toast("Usernames use 3–30 lowercase letters, digits, dots, dashes or underscores.");return false;}
     if(D.users.some(x=>x.username===un)){toast("That username is already taken in this school.");return false;}
     const p=passwordProblem(fd.pw);if(p){toast(p);return false;}if(fd.pw!==fd.pw2){toast("The two passwords do not match.");return false;}
     const email=fd.email?String(fd.email).trim().toLowerCase():loginEmail(un,SCHOOL.code);
     let newUid;
     try{const sa=secondaryAuth();const cred=await sa.createUserWithEmailAndPassword(email,fd.pw);newUid=cred.user.uid;await sa.signOut();}
     catch(e){toast(authMessage(e));return false;}
     return safe(async()=>{await S.set("users",newUid,{username:un,email,name:fd.name.trim(),role:fd.role,branchId:fd.branchId,staffId:fd.staffId,phone:fd.phone,status:fd.status,mustChange:!!fd.mustChange,createdAt:new Date().toISOString()});
       if(isSyntheticEmail(email))await loginsRef(SCHOOL.id).doc(un).set({email});},`User added. ${signInHint(un)}`);
   }});
  bindPwToggles();
}
function resetPw(u){
  if(u.email&&!isSyntheticEmail(u.email)){
    confirmBox("Send a password reset email?",`A reset link will go to <b>${esc(u.email)}</b>. ${esc(u.name)} chooses the new password themself.`,"Send reset email",async()=>{await AUTH.sendPasswordResetEmail(u.email);},false);
    return;
  }
  if(!perm("usr","add")||!perm("usr","delete")){toast("Setting a new password needs the Add and Delete rights in Users & Roles.");return;}
  modal({title:"New password for "+u.username,branched:false,saveLabel:"Set new password",body:`<p style="margin-top:0">${esc(u.name)} keeps the same username, role and branch. They sign in with the password you set here and then choose their own.</p>
   <div class="form-grid">${pwField("pw","New password")}${pwField("pw2","Confirm new password")}</div>`,
   onSave:async fd=>{const p=passwordProblem(fd.pw);if(p){toast(p);return false;}if(fd.pw!==fd.pw2){toast("The passwords do not match.");return false;}
     try{await replaceLogin(u,fd.pw);toast(`New password set. ${signInHint(u.username)}`);return true;}
     catch(e){console.error(e);toast(e.code&&String(e.code).startsWith("auth/")?authMessage(e):friendlyError(e));return false;}}});
  bindPwToggles();
}
// Gives a username a fresh sign-in: a new Firebase login, the same member
// details under it, the old membership removed, and the username pointed at it.
async function replaceLogin(u,pw){
  const un=u.username,email=`${un}.r${Date.now().toString(36)}@${SCHOOL.code.toLowerCase()}.${CFG.loginDomain}`;
  const sa=secondaryAuth();const cred=await sa.createUserWithEmailAndPassword(email,pw);const nu=cred.user.uid;await sa.signOut();
  const {id,_audit,at,by,byUser,lastLogin,...keep}=u;
  await S.set("users",nu,{...keep,email,mustChange:true,replaces:u.id});
  await loginsRef(SCHOOL.id).doc(un).set({email});
  await S.del("users",u.id);
}
async function dropLogin(u){
  if(!u||!isSyntheticEmail(u.email))return;
  try{const r=loginsRef(SCHOOL.id).doc(u.username);const d=await r.get();if(d.exists&&d.data().email===u.email)await r.delete();}catch(e){}
}
const signInHint=un=>CFG.fixedSchoolCode?`Sign-in: username ${un}.`:`Sign-in: code ${SCHOOL.code}, username ${un}.`;
const cleanUsername=x=>String(x||"").trim().toLowerCase().replace(/[^a-z0-9._-]+/g,".").replace(/^[._-]+|[._-]+$/g,"").slice(0,30);

/* ---------- Add many users at once (a class list) ---------- */
function bulkUsersModal(){
  const roles=sortBy(D.roles,r=>r.name).filter(r=>r.id!=="role-superadmin");
  const myB=myBranch();
  const branchOpts=myB?[[myB,branchName(myB)]]:[["all","All branches"]].concat(branches().map(b=>[b.id,b.name]));
  modal({title:"Add many users",branched:false,wide:true,saveLabel:"Create accounts",body:`<p style="margin-top:0">Paste one person per line: <span class="mono">Full name, username</span>. Leave out the username and one is made from the name. Everyone gets the same first password and chooses their own at first sign-in.</p>
   <div class="form-grid"><div class="field full"><label for="f_lines">People <span class="req">*</span></label><textarea id="f_lines" name="lines" rows="8" class="mono" placeholder="Hodan Ali Farah, hodan.ali&#10;Abdirahman Yusuf, abdirahman.y&#10;Sahra Mohamed"></textarea></div>
   ${fieldHTML({k:"role",label:"Role",type:"select",req:true,opts:[["","— Select role —"]].concat(roles.map(r=>[r.id,r.name]))})}${fieldHTML({k:"branchId",label:"Branch",type:"select",opts:branchOpts},CUR==="all"?(myB||"all"):CUR)}
   ${fieldHTML({k:"pw",label:"First password (same for all)",req:true,ph:"e.g. Manaal2027"})}<div class="field"><label>&nbsp;</label><div class="muted" style="font-size:12.5px">At least 8 characters with letters and numbers.</div></div>
   <div class="full" id="bulkOut"></div></div>`,
   onSave:async fd=>{
     if(!fd.role){toast("Choose a role.");return false;}
     const p=passwordProblem(fd.pw);if(p){toast(p);return false;}
     const rows=String(fd.lines||"").split(/\n/).map(l=>l.trim()).filter(Boolean).map(l=>{const [n,u]=l.split(/[,\t;]/).map(x=>(x||"").trim());return {name:n,un:cleanUsername(u||n)};}).filter(r=>r.name);
     if(!rows.length){toast("Paste at least one name.");return false;}
     if(rows.length>60){toast("Add at most 60 people at a time.");return false;}
     const out=$("#bulkOut");const btn=document.querySelector("#mform [type=submit]");btn.disabled=true;
     const taken=new Set(D.users.map(u=>u.username));const res=[];
     for(const [i,r] of rows.entries()){
       out.innerHTML=`<div class="note">Creating ${i+1} of ${rows.length}…</div>`;
       let un=r.un.length>=3?r.un:(r.un+"user").slice(0,8),n=2;while(taken.has(un))un=(r.un.slice(0,26)+n++);
       if(!validUsername(un)){res.push([r.name,un,"Skipped: username not allowed"]);continue;}
       const email=loginEmail(un,SCHOOL.code);
       try{const sa=secondaryAuth();const cred=await sa.createUserWithEmailAndPassword(email,fd.pw);const nu=cred.user.uid;await sa.signOut();
         await S.set("users",nu,{username:un,email,name:r.name,role:fd.role,branchId:fd.branchId,status:"Active",mustChange:true,createdAt:new Date().toISOString()});
         await loginsRef(SCHOOL.id).doc(un).set({email});taken.add(un);res.push([r.name,un,"Created"]);}
       catch(e){res.push([r.name,un,e.code==="auth/too-many-requests"?"Stopped: Firebase limit reached, try the rest in an hour":(e.code&&String(e.code).startsWith("auth/")?authMessage(e):friendlyError(e))]);if(e.code==="auth/too-many-requests")break;}
     }
     const ok=res.filter(x=>x[2]==="Created").length;
     out.innerHTML=`<div class="note"><b>${ok} of ${rows.length} accounts created.</b> First password: <span class="mono">${esc(fd.pw)}</span></div><div class="tbl-wrap"><table><thead><tr><th>Name</th><th>Username</th><th>Result</th></tr></thead><tbody>${res.map(x=>`<tr><td>${esc(x[0])}</td><td class="mono">${esc(x[1])}</td><td>${esc(x[2])}</td></tr>`).join("")}</tbody></table></div><button type="button" class="btn sm" id="bulkCopy" style="margin-top:8px">Copy list</button>`;
     $("#bulkCopy").onclick=()=>{navigator.clipboard.writeText(res.map(x=>x.join("\t")).join("\n")+"\nFirst password: "+fd.pw).then(()=>toast("Copied"),()=>toast("Copy is not allowed here"));};
     btn.textContent="Done";btn.disabled=false;btn.type="button";btn.onclick=()=>{$("#modalRoot").innerHTML="";};
     return false;
   }});
}

/* =================== Roles =================== */
let roleSel="";
VIEWS["usr-roles"]=v=>{
  const roles=sortBy(D.roles,r=>(r.system?"0":"1")+r.name);
  if(!roles.some(r=>r.id===roleSel))roleSel=(roles[0]||{}).id||"";
  const r=byId("roles",roleSel);
  $("#topActions").innerHTML=`<button class="btn primary" id="rAdd" ${lock(false,"add")}>+ Add role</button>`;
  $("#rAdd").onclick=()=>modal({title:"Add role",branched:false,body:`<div class="form-grid">${fieldHTML({k:"name",label:"Role name",req:true,ph:"Librarian"})}${fieldHTML({k:"copy",label:"Start from",type:"select",opts:[["","No permissions"]].concat(roles.filter(x=>x.id!=="role-superadmin").map(x=>[x.id,"Copy of "+x.name]))})}${fieldHTML({k:"desc",label:"Description",full:true})}</div>`,
    onSave:async fd=>{if(D.roles.some(x=>x.name.toLowerCase()===fd.name.trim().toLowerCase())){toast("A role with that name exists.");return false;}const src=byId("roles",fd.copy);const id="role-"+fd.name.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-")+"-"+uid().slice(-3);
      const ok=await safe(()=>S.set("roles",id,{name:fd.name.trim(),desc:fd.desc,perms:src?JSON.parse(JSON.stringify(src.perms||{})):PERMS({})}),"Role added");if(ok)roleSel=id;return ok;}});
  if(!r){v.innerHTML=`<div class="panel"><div class="empty"><strong>No roles</strong>Add a role to start.</div></div>`;return;}
  const sys=r.id==="role-superadmin";const canEdit=!sys&&perm("usr","edit");
  const users=D.users.filter(u=>u.role===roleSel);
  v.innerHTML=`<div class="role-layout"><div class="panel"><div class="panel-h"><h2>Roles</h2></div><div class="role-list">${roles.map(x=>`<button class="${x.id===roleSel?"on":""}" data-role="${x.id}"><b>${esc(x.name)}</b><span>${D.users.filter(u=>u.role===x.id).length} users${x.id==="role-superadmin"?" · full access":""}</span></button>`).join("")}</div></div>
  <form class="panel" id="permForm"><div class="panel-h"><div><h2>${esc(r.name)}</h2><div class="sub-t" style="margin-top:2px">${esc(r.desc||"")}</div></div><div class="row">${!sys?`<button type="button" class="btn sm ghost" id="rDel" ${lock(false,"delete")}>Delete role</button>`:""}</div></div>
  ${sys?`<div class="panel-b"><div class="note">Super Admin always has every permission in this school, so it cannot be changed or deleted.</div></div>`:""}
  <div class="tbl-wrap"><table class="perm"><thead><tr><th>Module</th>${ACTS.map(([k,t])=>`<th class="c">${t}</th>`).join("")}<th class="c">All</th></tr></thead><tbody>
  ${MODS.map(([m,t])=>{const on=moduleOn(m);const have=sys?FULL:((r.perms||{})[m]||[]);const acts=m==="dashboard"?["view"]:FULL;return `<tr><td>${esc(t)}${on?"":' <span class="chip neutral">Not in plan</span>'}</td>${ACTS.map(([a])=>`<td class="c">${acts.includes(a)?`<input type="checkbox" name="p" value="${m}:${a}" ${have.includes(a)?"checked":""} ${canEdit?"":"disabled"} aria-label="${esc(t)} ${a}">`:""}</td>`).join("")}<td class="c">${canEdit?`<button type="button" class="btn sm ghost" data-row="${m}">All</button>`:""}</td></tr>`;}).join("")}</tbody></table></div>
  ${canEdit?`<div class="modal-f"><span class="muted grow" style="font-size:12.5px;margin-right:auto">${users.length} users get these permissions straight away.</span><button class="btn primary" type="submit">Save permissions</button></div>`:""}</form></div>`;
  v.querySelectorAll("[data-role]").forEach(b=>b.onclick=()=>{roleSel=b.dataset.role;render();});
  v.querySelectorAll("[data-row]").forEach(b=>b.onclick=()=>{const boxes=[...v.querySelectorAll(`input[value^="${b.dataset.row}:"]`)];const on=!boxes.every(x=>x.checked);boxes.forEach(x=>x.checked=on);});
  const del=$("#rDel");if(del)del.onclick=()=>{if(users.length){toast(`Move the ${users.length} users with this role to another role first.`);return;}confirmDel("role "+r.name,()=>S.del("roles",r.id),false);};
  $("#permForm").onsubmit=e=>{e.preventDefault();if(!canEdit)return;const perms=PERMS({});[...v.querySelectorAll('input[name="p"]:checked')].forEach(x=>{const [m,a]=x.value.split(":");perms[m].push(a);});
    MODS.forEach(([m])=>{if(perms[m].some(a=>a!=="view")&&!perms[m].includes("view"))perms[m].unshift("view");});
    safe(()=>S.set("roles",r.id,{...r,perms}),"Permissions saved");};
};

/* =================== Audit log =================== */
let AUDIT={rows:null,loading:false,q:"",col:"",action:""};
async function loadAudit(){
  AUDIT.loading=true;render();
  try{const s=await schoolRef().collection("audit").orderBy("at","desc").limit(500).get();AUDIT.rows=s.docs.map(d=>({id:d.id,...d.data()}));}
  catch(e){toast(friendlyError(e));AUDIT.rows=[];}
  AUDIT.loading=false;render();
}
VIEWS["usr-audit"]=v=>{
  $("#topActions").innerHTML=`<button class="btn" id="auExp">Export CSV</button><button class="btn" id="auRef">Refresh</button>`;
  $("#auRef").onclick=loadAudit;
  if(AUDIT.rows===null&&!AUDIT.loading){loadAudit();}
  const rows=(AUDIT.rows||[]).filter(a=>(!AUDIT.col||a.col===AUDIT.col)&&(!AUDIT.action||a.action===AUDIT.action)&&(!AUDIT.q||(a.username+" "+a.summary+" "+a.docId).toLowerCase().includes(AUDIT.q.toLowerCase())));
  const when=a=>a.at&&a.at.toDate?a.at.toDate():null;
  $("#auExp").onclick=()=>exportCSV("audit-log.csv",rows.map(a=>({time:when(a)?when(a).toISOString():"",user:a.username,action:a.action,collection:a.col,record:a.docId,summary:a.summary,branch:a.branchId})));
  const cols=[...new Set((AUDIT.rows||[]).map(a=>a.col))].sort();
  v.innerHTML=`<div class="note">The audit log records every create, update and delete, with the person and the server time. Nobody, including the Super Admin, can edit or delete entries.</div>
  <div class="panel"><div class="panel-h"><div class="row grow"><input class="inp" style="max-width:240px" id="auQ" placeholder="Search user, record or detail" value="${esc(AUDIT.q)}" aria-label="Search audit log">
   <select class="inp small" id="auC" aria-label="Collection"><option value="">All records</option>${opt(cols,AUDIT.col)}</select>
   <select class="inp small" id="auA" aria-label="Action"><option value="">All actions</option>${opt([["create","Created"],["update","Changed"],["delete","Deleted"]],AUDIT.action)}</select></div><span class="sub-t">${AUDIT.loading?"Loading…":rows.length+" entries (latest 500)"}</span></div>
  ${!rows.length?`<div class="empty">${AUDIT.loading?"Loading the audit log…":"No entries match."}</div>`:`<div class="tbl-wrap"><table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Record type</th><th>Detail</th><th>Branch</th></tr></thead><tbody>
  ${rows.slice(0,300).map(a=>`<tr><td class="mono muted">${when(a)?when(a).toLocaleString([],{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):"…"}</td><td class="mono">${esc(a.username)}</td><td><span class="chip ${a.action==="delete"?"bad":a.action==="create"?"ok":"info"}">${esc({create:"Created",update:"Changed",delete:"Deleted"}[a.action]||a.action)}</span></td><td>${esc(a.col)}</td><td>${esc(a.summary||a.docId)}</td><td>${esc(a.branchId==="all"?"—":branchName(a.branchId))}</td></tr>`).join("")}</tbody></table></div>`}</div>`;
  $("#auQ").oninput=e=>{AUDIT.q=e.target.value;const p=e.target.selectionStart;render();const el=$("#auQ");el.focus();el.setSelectionRange(p,p);};
  $("#auC").onchange=e=>{AUDIT.col=e.target.value;render();};$("#auA").onchange=e=>{AUDIT.action=e.target.value;render();};
};

/* =================== Plan & usage =================== */
VIEWS["sys-plan"]=v=>{
  const plan=PLANS[SCHOOL.plan]||{name:SCHOOL.plan};
  const counts=[["Students",D.students.length],["Staff",D.staff.length],["Users",D.users.length],["Classes",D.classes.length],["Payments",D.payments.length],["Branches",branches().length]];
  v.innerHTML=`<div class="grid2"><div class="panel"><div class="panel-h"><h2>Your plan</h2><span class="chip ${SCHOOL.status==="active"?"ok":"bad"}">${SCHOOL.status==="active"?"Active":"Suspended"}</span></div><div class="panel-b">
   <div style="font-family:var(--display);font-size:28px;font-weight:700">${esc(plan.name)}</div><p class="muted">School code <b class="mono">${esc(SCHOOL.code)}</b>. To change plan or add modules, contact your ${esc(CFG.platformName)} provider.</p>
   <div class="tbl-wrap"><table><thead><tr><th>Module</th><th>Included</th></tr></thead><tbody>${MODS.filter(([m])=>!["dashboard","usr","sys"].includes(m)).map(([m,t])=>`<tr><td>${esc(t)}</td><td>${moduleOn(m)?'<span class="chip ok">Included</span>':'<span class="chip neutral">Not included</span>'}</td></tr>`).join("")}</tbody></table></div></div></div>
   <div class="panel"><div class="panel-h"><h2>Usage</h2><span class="sub-t">Records you can see</span></div><div class="panel-b">${counts.map(([k,n])=>`<div class="bar-row"><span>${k}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100,n)}%"></div></div><span class="num mono">${n}</span></div>`).join("")}</div></div></div>`;
};

/* ---------- Mobile drawer and start-up ---------- */
function closeRail(){$("#rail").classList.remove("open");$("#scrim").classList.remove("open");}
$("#menuBtn").onclick=()=>{$("#rail").classList.add("open");$("#scrim").classList.add("open");};
$("#scrim").onclick=closeRail;
document.addEventListener("keydown",e=>{if(e.key==="Escape"){$("#modalRoot").innerHTML="";closeRail();}});

function boot(){
  try{connectFirebase();}catch(e){console.error(e);MODE="nocfg";render();return;}
  MODE="loading";render();
  AUTH.onAuthStateChanged(u=>{onAuth(u).catch(e=>{console.error(e);signOut(friendlyError(e));});});
}
boot();
