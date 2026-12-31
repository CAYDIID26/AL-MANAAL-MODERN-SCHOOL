/* SchoolHub — helpers, navigation, forms and page shell */
/* ---------- Helpers ---------- */
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const DEFAULT_GRADES=[{g:"A",min:80},{g:"B",min:70},{g:"C",min:60},{g:"D",min:50},{g:"F",min:0}];
const settings=()=>Object.assign({name:(SCHOOL&&SCHOOL.name)||"Your School",session:"2026–2027",currency:"$",term:"Term 1",grades:DEFAULT_GRADES},(D.settings.find(s=>s.id==="school")||{}));
const logo=()=>settings().logo||DEFAULT_LOGO;
const money=n=>{const x=Number(n||0);return (x<0?"−":"")+settings().currency+Math.abs(x).toLocaleString(undefined,{maximumFractionDigits:2});};
const today=()=>new Date().toISOString().slice(0,10);
const thisMonth=()=>new Date().toISOString().slice(0,7);
const byId=(col,id)=>D[col].find(r=>r.id===id);
const brOf=r=>r.branchId||"main";
const inB=r=>CUR==="all"||brOf(r)===CUR;
const B=col=>D[col].filter(inB);
const L=k=>sortBy(D.lookups.filter(x=>x.kind===k),x=>x.name);
const lname=id=>(byId("lookups",id)||{}).name||"—";
const branches=()=>{const list=sortBy(D.branches,b=>b.code||b.name);if(!list.some(b=>b.id==="main"))list.unshift({id:"main",name:"Main Campus",code:"MAIN",virtual:true});return list;};
const branchName=id=>(branches().find(b=>b.id===id)||{}).name||"Main Campus";
const className=id=>{const c=byId("classes",id);return c?`${c.name}${c.section?" – "+c.section:""}`:"—";};
const stuName=s=>s?`${s.first||""} ${s.last||""}`.trim():"—";
const sortBy=(arr,f)=>[...arr].sort((a,b)=>String(f(a)).localeCompare(String(f(b)),undefined,{numeric:true}));
const grade=p=>{const gs=[...(settings().grades||DEFAULT_GRADES)].sort((a,b)=>b.min-a.min);return (gs.find(x=>p>=Number(x.min))||gs[gs.length-1]).g;};
const gradeChip=p=>{const g=grade(p);const top=(settings().grades||DEFAULT_GRADES).slice().sort((a,b)=>b.min-a.min);const i=top.findIndex(x=>x.g===g);return `<span class="chip ${i<=1?"ok":i===top.length-1?"bad":"warn"}">${esc(g)}</span>`;};
const needBranch=()=>CUR==="all";
// Outside a school (sign-in screens, platform console) forms are not tied to a role.
const lock=(branched=true,act="edit")=>MODE!=="school"?"":((branched&&needBranch())||!perm(curMod(),act))?"disabled":"";
const active=s=>s.status!=="Disabled"&&s.status!=="Left";
function toast(msg){const t=document.createElement("div");t.className="toast";t.textContent=msg;document.body.appendChild(t);setTimeout(()=>t.remove(),3000);}
function feePaid(sid){return D.payments.filter(p=>p.studentId===sid).reduce((a,p)=>a+Number(p.amount||0),0);}
function classFee(cid){const m=D.feeMaster.filter(f=>f.classId===cid);if(m.length)return m.reduce((a,f)=>a+Number(f.amount||0),0);const c=byId("classes",cid);return c?Number(c.fee||0):0;}
const feeDue=s=>classFee(s.classId);
function attRate(list){let p=0,t=0;list.forEach(a=>Object.values(a.marks||{}).forEach(v=>{t++;if(v==="P"||v==="L")p++;}));return t?Math.round(p/t*100):null;}
function stuAtt(sid){let p=0,t=0;D.attendance.forEach(a=>{const v=(a.marks||{})[sid];if(v){t++;if(v!=="A")p++;}});return t?Math.round(p/t*100):null;}
function stuAvg(sid){const xs=[];D.exams.forEach(e=>{const m=(e.marks||{})[sid];if(m!==undefined&&m!==""&&e.max)xs.push(Number(m)/Number(e.max)*100);});return xs.length?Math.round(xs.reduce((a,b)=>a+b,0)/xs.length):null;}
const branchNote=()=>needBranch()?`<div class="note">You are viewing <strong>All branches</strong>. Pick one branch in the top bar to add or change records.</div>`:"";
const classOpts=blank=>(blank?[["","— Select class —"]]:[]).concat(sortBy(B("classes"),c=>c.name+c.section).map(c=>[c.id,className(c.id)]));
const opt=(list,val)=>list.map(o=>{const [v,t]=Array.isArray(o)?o:[o,o];return `<option value="${esc(v)}" ${String(v)===String(val)?"selected":""}>${esc(t)}</option>`;}).join("");

async function exportCSV(filename,rows){
  if(!rows.length){toast("Nothing to export yet.");return;}
  const head=Object.keys(rows[0]);const csv=[head.join(",")].concat(rows.map(r=>head.map(h=>`"${String(r[h]??"").replace(/"/g,'""')}"`).join(","))).join("\n");
  const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"});const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download=filename;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
  if(typeof secAudit==="function"&&MODE==="school")secAudit("export",`Exported ${rows.length} rows to ${filename}`,true);
}

/* ---------- Icons ---------- */
const I={
 dash:'<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z"/>',
 fo:'<path d="M3 21h18M5 21V8l7-4 7 4v13"/><path d="M10 21v-5h4v5"/>',
 stu:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>',
 cls:'<path d="M2 8l10-5 10 5-10 5z"/><path d="M6 10v5c2 2 10 2 12 0v-5"/>',
 att:'<path d="M5 4h14v17H5zM9 2v4M15 2v4M8 12l3 3 5-6"/>',
 exam:'<path d="M6 3h9l4 4v14H6zM9 12h6M9 16h6M9 8h3"/>',
 fee:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',
 inc:'<path d="M4 19h16M7 15l4-4 3 3 5-6"/>',
 exp:'<path d="M4 5h16M7 9l4 4 3-3 5 6"/><path d="M4 19h16"/>',
 hr:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.5-5 6.5-5s5.7 1.5 6.5 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.3 3.5 5"/>',
 com:'<path d="M4 5h16v11H8l-4 4z"/>',
 rep:'<path d="M5 20V10M12 20V4M19 20v-7"/>',
 set:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
 chev:'<path d="m9 6 6 6-6 6"/>',
 money:'<path d="M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6"/>',
 wallet:'<path d="M3 7h16v12H3zM3 7l12-3v3M16 13h2"/>',
 alert:'<path d="M12 3 2 20h20zM12 10v4M12 17h.01"/>',
 shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
 key:'<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>'
};
const ico=(k,cls="")=>`<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`;

/* ---------- Navigation ---------- */
const NAV=[
 {id:"dashboard",t:"Dashboard",i:"dash"},
 {g:"fo",t:"Front Office",i:"fo",items:[["fo-enquiry","Admission Enquiry"],["fo-visitors","Visitor Book"],["fo-complaints","Complaints"]]},
 {g:"stu",t:"Student Information",i:"stu",items:[["stu-details","Student Details"],["stu-admission","Student Admission"],["stu-disabled","Disabled Students"],["stu-bulkdelete","Bulk Delete"],["stu-categories","Student Categories"],["stu-house","Student House"],["stu-reasons","Disable Reason"]]},
 {g:"aca",t:"Academics",i:"cls",items:[["aca-classes","Classes"],["aca-sections","Sections"],["aca-subjects","Subjects"],["aca-teachers","Assign Class Teacher"],["aca-promote","Promote Students"]]},
 {g:"att",t:"Attendance",i:"att",items:[["att-student","Student Attendance"],["att-bydate","Attendance By Date"],["att-staff","Staff Attendance"]]},
 {g:"exam",t:"Examinations",i:"exam",items:[["exam-list","Exam List & Marks"],["exam-grades","Marks Grade"],["exam-reportcard","Report Card"]]},
 {g:"fee",t:"Fees Collection",i:"fee",items:[["fee-collect","Collect Fees"],["fee-search","Search Fees Payment"],["fee-due","Search Due Fees"],["fee-master","Fees Master"],["fee-types","Fees Type"]]},
 {g:"inc",t:"Income",i:"inc",items:[["inc-add","Add Income"],["inc-heads","Income Head"]]},
 {g:"exp",t:"Expenses",i:"exp",items:[["exp-add","Add Expense"],["exp-heads","Expense Head"]]},
 {g:"hr",t:"Human Resource",i:"hr",items:[["hr-staff","Staff Directory"],["hr-payroll","Payroll"],["hr-leave","Leave Requests"],["hr-departments","Department"],["hr-designations","Designation"]]},
 {g:"com",t:"Communicate",i:"com",items:[["com-notices","Notice Board"]]},
 {g:"rep",t:"Reports",i:"rep",items:[["rep-student","Student Report"],["rep-attendance","Attendance Report"],["rep-exam","Examination Report"],["rep-finance","Finance Report"],["rep-defaulters","Fee Defaulters"]]},
 {g:"usr",t:"Users & Roles",i:"key",items:[["usr-users","Users"],["usr-roles","Roles & Permissions"],["usr-audit","Audit Log"],["usr-security","Security"]]},
 {g:"sys",t:"System Settings",i:"set",items:[["sys-general","General Setting"],["sys-branches","Branches"],["sys-plan","Plan & Usage"]]}
];
const ROUTE_META={};NAV.forEach(n=>{if(n.id)ROUTE_META[n.id]={t:n.t,g:null};else n.items.forEach(([id,t])=>ROUTE_META[id]={t,g:n.t,gid:n.g});});
const openGroups=new Set();
function route(){const h=location.hash.slice(1);return ROUTE_META[h]?h:"dashboard";}
const go=r=>{location.hash=r;};
window.addEventListener("resize",()=>{const w=$("#modbar"),m=w&&w.querySelector(".modbar-in");if(m)m.onscroll&&m.onscroll();});
window.addEventListener("hashchange",()=>{closeRail();const m=ROUTE_META[route()];if(m.gid){openGroups.clear();openGroups.add(m.gid);}render();window.scrollTo(0,0);});

/* ---------- Modal & forms ---------- */
function modal({title,body,onSave,saveLabel="Save",wide=false,danger=false,branched=true,free=false}){
  const root=$("#modalRoot");
  root.innerHTML=`<div class="modal-bg" id="mbg"><div class="modal" role="dialog" aria-modal="true" style="${wide?"width:min(860px,100%)":""}">
  <div class="modal-h"><h3>${esc(title)}</h3><button class="btn ghost sm" id="mx" aria-label="Close">✕</button></div>
  <form id="mform"><div class="modal-b">${body}</div>
  <div class="modal-f"><button type="button" class="btn" id="mc">${onSave?"Cancel":"Close"}</button>${onSave?`<button type="submit" class="btn ${danger?"danger":"primary"}" ${free?"":lock(branched)}>${esc(saveLabel)}</button>`:""}</div></form></div></div>`;
  const close=()=>root.innerHTML="";
  $("#mx").onclick=close;$("#mc").onclick=close;
  $("#mbg").addEventListener("click",e=>{if(e.target.id==="mbg")close();});
  $("#mform").addEventListener("submit",async e=>{e.preventDefault();if(!onSave)return close();
    const fd=formData(e.target);const ok=await onSave(fd,e.target);if(ok!==false)close();});
  const first=root.querySelector(".modal-b input,.modal-b select,.modal-b textarea");if(first)first.focus();
}
function formData(form){const fd={};new FormData(form).forEach((v,k)=>{if(fd[k]!==undefined)fd[k]=[].concat(fd[k],v);else fd[k]=v;});return fd;}
function confirmBox(title,text,label,fn,branched=true){modal({title,body:`<p style="margin:0">${text}</p>`,saveLabel:label,danger:true,branched,onSave:async()=>safe(fn,"Done")});}
const confirmDel=(what,fn,branched=true)=>confirmBox("Delete "+what+"?",`This removes the ${esc(what)} for everyone using the system. It cannot be undone.`,"Delete",fn,branched);
function fieldHTML(f,val){
  const v=val??f.def??"";const id="f_"+f.k;const lab=`<label for="${id}">${esc(f.label)}${f.req?' <span class="req">*</span>':""}</label>`;
  const cls=`field ${f.full?"full":""}`;
  if(f.type==="select"){const o=typeof f.opts==="function"?f.opts():f.opts;return `<div class="${cls}">${lab}<select id="${id}" name="${f.k}" ${f.req?"required":""}>${opt(o,v)}</select></div>`;}
  if(f.type==="textarea")return `<div class="${cls}">${lab}<textarea id="${id}" name="${f.k}" rows="3" ${f.req?"required":""}>${esc(v)}</textarea></div>`;
  return `<div class="${cls}">${lab}<input id="${id}" name="${f.k}" type="${f.type||"text"}" value="${esc(v)}" ${f.req?"required":""} ${f.type==="number"?'min="0" step="0.01"':""} ${f.ph?`placeholder="${esc(f.ph)}"`:""} ${f.ac?`autocomplete="${f.ac}"`:""} ${f.attrs||""}></div>`;
}

/* ---------- Generic list page (CRUD) ---------- */
function crud(v,cfg){
  const branched=BRANCHED.has(cfg.col);
  let rows=(branched?B(cfg.col):D[cfg.col]).filter(cfg.filter||(()=>true));
  if(cfg.sort)rows=cfg.sort(rows);
  $("#topActions").innerHTML=`${cfg.exportName?`<button class="btn" id="crudExp">Export CSV</button>`:""}<button class="btn primary" id="crudAdd" ${lock(branched,"add")}>+ ${esc(cfg.addLabel||"Add")}</button>`;
  $("#crudAdd").onclick=()=>crudForm(cfg);
  if(cfg.exportName)$("#crudExp").onclick=()=>exportCSV(cfg.exportName,rows.map(r=>Object.fromEntries(cfg.cols.map(c=>[c.label,c.csv?c.csv(r):(c.fmt?String(c.fmt(r)).replace(/<[^>]+>/g,""):r[c.k])]))));
  v.innerHTML=`${branched?branchNote():""}${cfg.intro?`<div class="note">${cfg.intro}</div>`:""}
  <div class="panel"><div class="panel-h"><h2>${esc(cfg.listTitle||ROUTE_META[route()].t)}</h2><span class="sub-t">${rows.length} record${rows.length===1?"":"s"}</span></div>
  ${!rows.length?`<div class="empty"><strong>${esc(cfg.emptyTitle||"Nothing here yet")}</strong>${cfg.empty||"Use the button at the top to add the first record."}</div>`:
  `<div class="tbl-wrap"><table><thead><tr>${cfg.cols.map(c=>`<th class="${c.num?"num":""}">${esc(c.label)}</th>`).join("")}<th></th></tr></thead><tbody>
  ${rows.map(r=>`<tr>${cfg.cols.map(c=>`<td class="${c.num?"num":""} ${c.mono?"mono":""}">${c.fmt?c.fmt(r):esc(r[c.k])}</td>`).join("")}<td style="white-space:nowrap;text-align:right">${cfg.rowActions?cfg.rowActions(r):""}<button class="btn sm" data-cedit="${r.id}" ${lock(branched)}>Edit</button> <button class="btn sm ghost" data-cdel="${r.id}" ${lock(branched,"delete")}>Delete</button></td></tr>`).join("")}</tbody></table></div>`}</div>`;
  v.querySelectorAll("[data-cedit]").forEach(b=>b.onclick=()=>crudForm(cfg,byId(cfg.col,b.dataset.cedit)));
  v.querySelectorAll("[data-cdel]").forEach(b=>b.onclick=()=>{const r=byId(cfg.col,b.dataset.cdel);const why=cfg.canDelete&&cfg.canDelete(r);if(why){toast(why);return;}confirmDel(cfg.noun||"record",()=>S.del(cfg.col,r.id),branched);});
  if(cfg.after)cfg.after(v,rows);
}
function crudForm(cfg,row){
  const branched=BRANCHED.has(cfg.col);
  const shown=row&&cfg.load?cfg.load(row):row;
  modal({title:(row?"Edit ":"Add ")+(cfg.noun||"record"),branched,body:`<div class="form-grid">${cfg.fields.map(f=>fieldHTML(f,shown?shown[f.k]:undefined)).join("")}</div>`,
   onSave:async fd=>{let body={...(row||{}),...fd,...(cfg.fixed||{})};cfg.fields.filter(f=>f.type==="number").forEach(f=>body[f.k]=Number(body[f.k]||0));
     if(cfg.validate){const msg=cfg.validate(body,row);if(msg){toast(msg);return false;}}
     let extra=null;if(cfg.split)[body,extra]=cfg.split(body);
     return safe(async()=>{let id=row?row.id:(cfg.id?cfg.id(body):null);
       if(id)await S.set(cfg.col,id,body);else id=await S.add(cfg.col,body);
       if(cfg.afterSave)await cfg.afterSave(id,extra,body);},row?"Saved":"Added");}});
}
function lookupPage(kind,noun,intro,usedBy){
  return v=>crud(v,{col:"lookups",filter:r=>r.kind===kind,fixed:{kind},noun,addLabel:"Add "+noun,intro,sort:r=>sortBy(r,x=>x.name),
    fields:[{k:"name",label:"Name",req:true,full:true},{k:"desc",label:"Description",type:"textarea",full:true}],
    cols:[{k:"name",label:"Name",fmt:r=>`<strong>${esc(r.name)}</strong>`},{k:"desc",label:"Description",fmt:r=>`<span class="muted">${esc(r.desc||"")}</span>`},...(usedBy?[{label:"Used by",num:true,fmt:r=>usedBy(r)}]:[])],
    validate:(b,row)=>D.lookups.some(x=>x.kind===kind&&x.name.trim().toLowerCase()===b.name.trim().toLowerCase()&&(!row||x.id!==row.id))?"That name already exists.":null});
}

/* ---------- Shell ---------- */
// Top navigation: one row of modules, one row of that module's pages.
// The drawer (#nav) is the same menu for phones.
const lastSub={};               // module -> page last opened in it
const navGroups=()=>NAV.filter(n=>perm(n.id?"dashboard":n.g,"view"));
const groupOf=r=>NAV.find(n=>n.id===r||(n.items&&n.items.some(([id])=>id===r)));
const subIcon={"stu-details":"stu","stu-admission":"plus","fee-collect":"money","att-student":"att","exam-list":"exam","hr-staff":"hr","hr-payroll":"wallet","usr-users":"key","usr-security":"shield","rep-finance":"rep"};
function renderNav(r){
  $("#nav").innerHTML=navGroups().map(n=>{
    if(n.id)return `<a href="#${n.id}" class="${n.id===r?"on":""}">${ico(n.i)}<span>${n.t}</span></a>`;
    const has=n.items.some(([id])=>id===r);const open=openGroups.has(n.g);
    return `<button class="grp ${has?"has-on":""}" data-g="${n.g}" aria-expanded="${open}">${ico(n.i)}<span>${n.t}</span>${ico("chev","chev")}</button>${open?`<div class="sub">${n.items.map(([id,t])=>`<a href="#${id}" class="${id===r?"on":""}">${t}</a>`).join("")}</div>`:""}`;
  }).join("");
  $("#nav").querySelectorAll("[data-g]").forEach(b=>b.onclick=()=>{const g=b.dataset.g;const was=openGroups.has(g);openGroups.clear();if(!was)openGroups.add(g);renderNav(route());});
}
// The bars are built once and then only updated, so they never jump: re-creating
// them reset their scroll position, and the page then slid them back into place.
function renderTopNav(r){
  const cur=groupOf(r);
  if(cur&&cur.g)lastSub[cur.g]=r;
  const groups=navGroups(),wrap=$("#modbar");
  const sig=groups.map(n=>n.g||n.id).join(",");
  let mb=wrap.querySelector(".modbar-in");
  if(!mb||wrap.dataset.sig!==sig){
    const keep=mb?mb.scrollLeft:0;
    wrap.innerHTML=`<button type="button" class="mod-scroll l" aria-label="Scroll modules left" tabindex="-1">${ico("chev")}</button><div class="modbar-in">${groups.map(n=>`<a href="#" class="mod" data-mod="${n.g||n.id}">${ico(n.i)}<span>${n.t}</span></a>`).join("")}</div><button type="button" class="mod-scroll r" aria-label="Scroll modules right" tabindex="-1">${ico("chev")}</button>`;
    wrap.dataset.sig=sig;mb=wrap.querySelector(".modbar-in");mb.scrollLeft=keep;
    const edges=()=>{wrap.classList.toggle("can-l",mb.scrollLeft>4);wrap.classList.toggle("can-r",mb.scrollLeft+mb.clientWidth<mb.scrollWidth-4);};
    mb.onscroll=edges;wrap._edges=edges;
    wrap.querySelector(".mod-scroll.l").onclick=()=>mb.scrollBy({left:-mb.clientWidth*.7,behavior:"smooth"});
    wrap.querySelector(".mod-scroll.r").onclick=()=>mb.scrollBy({left:mb.clientWidth*.7,behavior:"smooth"});
  }
  let act=null;
  groups.forEach((n,k)=>{const a=mb.children[k];const on=n===cur;
    a.setAttribute("href","#"+(n.id||lastSub[n.g]||n.items[0][0]));a.classList.toggle("on",on);
    if(on){a.setAttribute("aria-current","page");act=a;}else a.removeAttribute("aria-current");});
  // Move the bar only when the chosen module is not fully in sight, and without animation.
  revealIn(mb,act);
  if(wrap._edges)wrap._edges();
  const sb=$("#subbar");
  if(!cur||!cur.items){sb.hidden=true;sb.innerHTML="";sb.dataset.g="";return;}
  sb.hidden=false;
  if(sb.dataset.g!==cur.g||!sb.firstChild){
    sb.innerHTML=`<div class="subbar-in"><span class="sub-mod">${ico(cur.i)}${esc(cur.t)}</span>${cur.items.map(([id,t])=>`<a href="#${id}" class="tab" data-tab-id="${id}">${subIcon[id]&&I[subIcon[id]]?ico(subIcon[id]):""}<span>${t}</span></a>`).join("")}</div>`;
    sb.dataset.g=cur.g;
  }
  let st=null;
  sb.querySelectorAll(".tab").forEach(a=>{const on=a.dataset.tabId===r;a.classList.toggle("on",on);if(on){a.setAttribute("aria-current","page");st=a;}else a.removeAttribute("aria-current");});
  revealIn(sb,st);
}
// Scrolls a bar just enough to show the chosen item fully, without animation.
function revealIn(bar,el){
  if(!bar||!el)return;const L=el.offsetLeft,R=L+el.offsetWidth,pad=28;
  if(L<bar.scrollLeft+pad)bar.scrollTo({left:Math.max(0,L-pad),behavior:"instant"});
  else if(R>bar.scrollLeft+bar.clientWidth-pad)bar.scrollTo({left:R-bar.clientWidth+pad,behavior:"instant"});
}
// Things waiting for someone with the right to act on them.
let notifOpen=false;
function notifItems(){
  const out=[];
  if(perm("hr","view")){const n=B("leaves").filter(l=>l.status==="Pending").length;if(n)out.push({n,t:`leave request${n>1?"s":""} waiting for a decision`,href:"hr-leave",i:"hr"});}
  if(perm("fo","view")){const n=B("frontoffice").filter(x=>x.kind==="enquiry"&&x.status!=="Converted"&&x.status!=="Closed").length;if(n)out.push({n,t:`open admission enquir${n>1?"ies":"y"}`,href:"fo-enquiry",i:"fo"});}
  if(perm("fo","view")){const n=B("frontoffice").filter(x=>x.kind==="complaint"&&!/resolved|closed/i.test(x.status||"")).length;if(n)out.push({n,t:`open complaint${n>1?"s":""}`,href:"fo-complaints",i:"alert"});}
  if(perm("com","view")){const wk=new Date(Date.now()-7*864e5).toISOString().slice(0,10);const n=B("notices").filter(x=>(x.date||"")>=wk).length;if(n)out.push({n,t:`notice${n>1?"s":""} this week`,href:"com-notices",i:"com"});}
  return out;
}
function renderNotif(){
  const el=$("#notif");if(!el)return;
  if(!SESSION||MODE!=="school"){el.innerHTML="";return;}
  const items=notifItems(),total=items.reduce((a,x)=>a+x.n,0);
  el.innerHTML=`<button type="button" class="icon-btn notif-btn" id="notifBtn" aria-haspopup="true" aria-expanded="${notifOpen}" aria-label="Notifications${total?": "+total:""}" title="Notifications"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>${total?`<span class="badge">${total>99?"99+":total}</span>`:""}</button>
  ${notifOpen?`<div class="notif-menu" role="menu"><div class="um-h"><b>Notifications</b></div>${items.length?items.map(x=>`<a role="menuitem" href="#${x.href}">${ico(x.i)}<span><b>${x.n}</b> ${esc(x.t)}</span></a>`).join(""):`<div class="notif-empty">Nothing is waiting for you.</div>`}</div>`:""}`;
  $("#notifBtn").onclick=e=>{e.stopPropagation();notifOpen=!notifOpen;renderNotif();};
  el.querySelectorAll(".notif-menu a").forEach(a=>a.onclick=()=>{notifOpen=false;});
}
document.addEventListener("click",e=>{if(notifOpen&&!e.target.closest("#notif")){notifOpen=false;renderNotif();}});
function render(){
  if(!gate())return;
  const r=route(),meta=ROUTE_META[r],st=settings();
  if(meta.gid&&!openGroups.size)openGroups.add(meta.gid);
  $("#brandName").textContent=st.name.length>40?st.name.slice(0,39)+"…":st.name;
  $("#brandSub").textContent="Session "+st.session;
  $("#appName").textContent=st.name;
  $("#appSession").textContent="Session "+st.session+(st.term?" · "+st.term:"");
  if($("#brandLogo").getAttribute("src")!==logo()){$("#brandLogo").src=logo();$("#topLogo").src=logo();}
  renderNav(r);renderTopNav(r);
  const bl=branches();if(CUR!=="all"&&!bl.some(b=>b.id===CUR))CUR="main";
  const myB=SESSION&&SESSION.branchId&&SESSION.branchId!=="all"?SESSION.branchId:null;
  if(myB){CUR=myB;$("#branchSel").innerHTML=`<option value="${esc(myB)}">${esc(branchName(myB))}</option>`;$("#branchSel").disabled=true;}
  else {$("#branchSel").disabled=false;$("#branchSel").innerHTML=`<option value="all" ${CUR==="all"?"selected":""}>All branches</option>`+bl.map(b=>`<option value="${b.id}" ${b.id===CUR?"selected":""}>${esc(b.name)}</option>`).join("");}
  renderUserChip();renderNotif();
  $("#modePill").textContent=SESSION&&SESSION.platform?"Platform support mode":"Live · "+(SCHOOL?(PLANS[SCHOOL.plan]||{}).name||"":"")+" plan";
  $("#pageTitle").textContent=meta.t;
  $("#crumb").innerHTML=meta.g?`<b>${esc(meta.g)}</b><span class="sep">|</span>${esc(CUR==="all"?"All branches":branchName(CUR))}`:`<b>${esc(st.name)}</b><span class="sep">|</span>${esc(st.term||"")}`;
  document.querySelector(".pagehead").hidden=(r==="dashboard");
  document.title=meta.t+" · "+st.name;
  $("#topActions").innerHTML="";
  const v=$("#view");
  if(!loaded.has("roles")||!loaded.has("settings")){v.innerHTML=`<div class="panel"><div class="empty"><strong>Opening the school register…</strong>Loading branches, classes, students and records.</div></div>`;return;}
  if(!perm(modOf(r),"view")){
    if(r==="dashboard"){const f=NAV.find(n=>n.g&&perm(n.g,"view"));if(f){go(f.items[0][0]);return;}}
    v.innerHTML=`<div class="panel"><div class="empty"><strong>No access</strong>Your role (${esc(roleName())}) cannot open ${esc(meta.t)}. Ask the Super Admin if you need it.</div></div>`;return;}
  const fn=VIEWS[r];
  if(DIRTY_ROUTE!==r){DIRTY.clear();DIRTY_ROUTE=r;}
  const kept=captureFields(v);
  v.innerHTML="";
  const sy=window.scrollY;fn(v);window.scrollTo(0,sy);
  restoreFields(v,kept);
  v.querySelectorAll("[data-need]").forEach(el=>{const [m,a]=el.dataset.need.split(":");if(!perm(m,a||"view"))el.remove();});
}
document.querySelector(".branch-sel").addEventListener("click",()=>{if($("#branchSel").disabled&&SESSION)toast(`Your account (${SESSION.username}) works only in ${branchName(SESSION.branchId)}. Sign in as admin to switch between branches.`);});
$("#branchSel").onchange=e=>{CUR=e.target.value;try{localStorage.setItem("schoolhub-branch-"+SCHOOL.id,CUR);}catch(x){}render();toast(CUR==="all"?"Showing all branches":"Switched to "+branchName(CUR));};
$("#skipLink").onclick=()=>{const v=$("#view");v.setAttribute("tabindex","-1");v.focus();};
$("#railSearch").onsubmit=e=>{e.preventDefault();stuFilter.q=$("#railQ").value;stuFilter.cls="";if(route()==="stu-details")render();else go("stu-details");};

/* ---------- Keep what people type ----------
   Live updates from other users re-draw the page. Fields the person has
   typed in keep their values, and the field they are in keeps focus.   */
const DIRTY=new Set();let DIRTY_ROUTE=null,deferredRender=false;
const FIELD_SEL="input,select,textarea";
function fieldKey(el,all){if(el.id)return "#"+el.id;if(!el.name)return null;const same=all.filter(x=>x.name===el.name);return el.name+"@"+same.indexOf(el);}
function isEditing(){const a=document.activeElement,v=$("#view");return !!(a&&v&&v.contains(a)&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName));}
function markDirty(e){const v=$("#view");if(!v||!e.target||!v.contains(e.target)||!e.target.matches||!e.target.matches(FIELD_SEL))return;if(DIRTY_ROUTE!==route()){DIRTY.clear();DIRTY_ROUTE=route();}const k=fieldKey(e.target,[...v.querySelectorAll(FIELD_SEL)]);if(k)DIRTY.add(k);}
document.addEventListener("input",markDirty,true);document.addEventListener("change",markDirty,true);
document.addEventListener("reset",e=>{const v=$("#view");if(v&&v.contains(e.target))DIRTY.clear();},true);
document.addEventListener("focusout",()=>{if(deferredRender)setTimeout(()=>{if(deferredRender&&!isEditing()){deferredRender=false;render();}},200);});
function captureFields(v){
  const all=[...v.querySelectorAll(FIELD_SEL)];if(!all.length)return null;
  const vals={};all.forEach(el=>{const k=fieldKey(el,all);if(k&&DIRTY.has(k))vals[k]=(el.type==="checkbox"||el.type==="radio")?{c:el.checked}:{v:el.value};});
  const a=document.activeElement;let focus=null,ss=null,se=null;
  if(a&&v.contains(a)&&a.matches(FIELD_SEL)){focus=fieldKey(a,all);try{ss=a.selectionStart;se=a.selectionEnd;}catch(e){}}
  return {vals,focus,ss,se};
}
function restoreFields(v,kept){
  if(!kept)return;const all=[...v.querySelectorAll(FIELD_SEL)];
  all.forEach(el=>{const k=fieldKey(el,all);const s=k&&kept.vals[k];if(!s||el.type==="file")return;if("c" in s)el.checked=s.c;else el.value=s.v;});
  if(kept.focus){const el=all.find(x=>fieldKey(x,all)===kept.focus);if(el){try{el.focus({preventScroll:true});if(kept.ss!=null&&el.setSelectionRange)el.setSelectionRange(kept.ss,kept.se);}catch(e){}}}
}
