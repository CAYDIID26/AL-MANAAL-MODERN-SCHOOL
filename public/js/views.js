/* SchoolHub — module screens */
const VIEWS={};

/* =================== DASHBOARD =================== */
VIEWS.dashboard=v=>{
  const st=settings();
  const studs=B("students").filter(active),staff=B("staff").filter(s=>s.status!=="Left");
  const pays=B("payments"),txns=B("txns"),pr=B("payroll");
  const collected=pays.reduce((a,p)=>a+Number(p.amount||0),0);
  const dueTotal=studs.reduce((a,s)=>a+feeDue(s),0);
  const outstanding=studs.reduce((a,s)=>a+Math.max(0,feeDue(s)-feePaid(s.id)),0);
  const monthPaid=pays.filter(p=>String(p.date).slice(0,7)===thisMonth()).reduce((a,p)=>a+Number(p.amount||0),0);
  const inc=collected+txns.filter(t=>t.type==="income").reduce((a,t)=>a+Number(t.amount||0),0);
  const exp=txns.filter(t=>t.type==="expense").reduce((a,t)=>a+Number(t.amount||0),0)+pr.reduce((a,p)=>a+Number(p.net||0),0);
  const attToday=attRate(B("attendance").filter(a=>a.date===today()));
  const staffToday=B("staffAtt").find(a=>a.date===today());
  const staffPresent=staffToday?Object.values(staffToday.marks||{}).filter(x=>x==="P"||x==="L"||x==="H").length:null;
  const enq=B("frontoffice").filter(x=>x.kind==="enquiry"&&x.status!=="Converted"&&x.status!=="Closed").length;
  const leaves=B("leaves").filter(l=>l.status==="Pending").length;
  const hr=new Date().getHours();const greet=hr<12?"Good morning":hr<17?"Good afternoon":"Good evening";
  const empty=!B("classes").length&&!B("students").length;
  v.innerHTML=`
  <section class="hello"><div class="hello-id"><img class="hello-logo" src="${logo()}" alt="${esc(st.name)} logo"><div style="min-width:0"><div class="eyebrow">${esc(CUR==="all"?"All branches":branchName(CUR))} · ${esc(st.term)} · Session ${esc(st.session)}</div><div class="greet">${greet} · Welcome to</div><h2>${esc(st.name)}</h2>${SESSION?`<div class="meta" style="margin-bottom:2px">Signed in as <b style="color:#fff">${esc(SESSION.name)}</b> · ${esc(roleName())}</div>`:""}<div class="meta">${new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</div></div></div>
  <div class="hello-stats"><div><div class="hs-v">${B("classes").length}</div><div class="hs-k">Classes</div></div><div><div class="hs-v">${enq}</div><div class="hs-k">Open enquiries</div></div><div><div class="hs-v">${leaves}</div><div class="hs-k">Leave to approve</div></div><div><div class="hs-v">${branches().length}</div><div class="hs-k">Branches</div></div></div></section>
  ${empty?`<div class="panel"><div class="empty"><strong>This branch has no data yet</strong>Add classes, then admit students. Your instructor can load a sample school from System Settings.<div class="row" style="justify-content:center"><a class="btn primary" href="#aca-classes">Add a class</a><a class="btn" href="#sys-general">System Settings</a></div></div></div>`:""}
  <div class="kpis">
    <a class="kpi t-a" href="#stu-details"><span class="ic">${ico("stu")}</span><span class="k">Active students</span><span class="v">${studs.length}</span><span class="s">${studs.filter(s=>s.gender==="Female").length} female · ${studs.filter(s=>s.gender==="Male").length} male</span></a>
    <a class="kpi t-b" href="#hr-staff"><span class="ic">${ico("hr")}</span><span class="k">Staff</span><span class="v">${staff.length}</span><span class="s">${staffPresent===null?"Staff attendance not taken today":staffPresent+" present today"}</span></a>
    <a class="kpi t-c" href="#att-student"><span class="ic">${ico("att")}</span><span class="k">Student attendance today</span><span class="v">${attToday===null?"—":attToday+"%"}</span><span class="s">${attToday===null?"Not taken yet":"Present or late"}</span></a>
    <a class="kpi t-d" href="#fee-search" data-need="fee"><span class="ic">${ico("money")}</span><span class="k">Fees this month</span><span class="v">${money(monthPaid)}</span><span class="s">${money(collected)} collected this term</span></a>
    <a class="kpi t-f" href="#fee-due" data-need="fee"><span class="ic">${ico("alert")}</span><span class="k">Outstanding fees</span><span class="v">${money(outstanding)}</span><span class="s">${studs.filter(s=>feeDue(s)-feePaid(s.id)>0).length} students owe</span></a>
    <a class="kpi t-e" href="#rep-finance" data-need="inc"><span class="ic">${ico("wallet")}</span><span class="k">Net balance</span><span class="v" style="color:${inc-exp>=0?"var(--ok)":"var(--bad)"}">${money(inc-exp)}</span><span class="s">In ${money(inc)} · Out ${money(exp)}</span></a>
  </div>
  <div class="grid3">
    <div class="panel" data-need="fee"><div class="panel-h"><h2>Fee collection</h2><span class="sub-t">This term</span></div><div class="panel-b">${feeRing(dueTotal,Math.min(collected,dueTotal))}</div></div>
    <div class="panel"><div class="panel-h"><h2>Students by gender</h2><span class="sub-t">${studs.length} active</span></div><div class="panel-b">${genderDonut(studs)}</div></div>
    <div class="panel"><div class="panel-h"><h2>Attendance, last 7 days</h2><a class="btn sm" href="#att-bydate">Details</a></div><div class="panel-b chart">${weekAttendance()}</div></div>
  </div>
  <div class="grid3">
    <div class="panel span2" data-need="inc"><div class="panel-h"><h2>Income and expenses</h2><span class="sub-t">Last 6 months</span></div><div class="panel-b chart">${incomeChart()}</div></div>
    <div class="panel"><div class="panel-h"><h2>Notice board</h2><a class="btn sm" href="#com-notices">All notices</a></div>${noticeList()}</div>
  </div>
  <div class="grid3">
    <div class="panel span2"><div class="panel-h"><h2>Students per class</h2><a class="btn sm" href="#aca-classes">Classes</a></div><div class="panel-b">${barsByClass()}</div></div>
    <div class="panel"><div class="panel-h"><h2>Quick links</h2></div><div class="panel-b"><div class="quick">
      <a href="#stu-admission" data-need="stu:add">${ico("stu")}Admit student</a><a href="#fee-collect" data-need="fee:add">${ico("fee")}Collect fee</a><a href="#att-student" data-need="att">${ico("att")}Attendance</a>
      <a href="#exam-list" data-need="exam">${ico("exam")}Enter marks</a><a href="#exp-add" data-need="exp:add">${ico("exp")}Add expense</a><a href="#com-notices" data-need="com">${ico("com")}Post notice</a><a href="#usr-users" data-need="usr">${ico("key")}Users</a><a href="#fo-enquiry" data-need="fo">${ico("fo")}Enquiries</a><a href="#rep-student" data-need="rep">${ico("rep")}Reports</a></div></div></div>
  </div>
  ${branches().length>1&&perm("fee","view")&&!(SESSION&&SESSION.branchId&&SESSION.branchId!=="all")?`<div class="panel"><div class="panel-h"><h2>Branch overview</h2><a class="btn sm" href="#sys-branches">Manage branches</a></div><div class="tbl-wrap">${branchTable()}</div></div>`:""}
  <div class="panel"><div class="panel-h"><h2>Recent activity</h2><span class="sub-t">Latest entries across all modules</span></div><div class="tbl-wrap" id="activity"></div></div>`;
  renderActivity();
};
function feeRing(due,paid){
  if(!due)return `<div class="muted">Set fees in Fees Master to see collection progress.</div>`;
  const p=paid/due,R=52,C=2*Math.PI*R;
  return `<div class="ring-wrap"><svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="${Math.round(p*100)} percent collected"><circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--sunk)" stroke-width="16"/><circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--ok)" stroke-width="16" stroke-linecap="round" stroke-dasharray="${(C*p).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 70 70)"/><text x="70" y="68" text-anchor="middle" style="font-family:var(--display);font-size:26px;font-weight:700;fill:var(--fg)">${Math.round(p*100)}%</text><text x="70" y="88" text-anchor="middle" style="font-size:11px;fill:var(--muted)">collected</text></svg>
  <div class="legend"><span><i style="background:var(--ok)"></i>Collected <b>${money(paid)}</b></span><span><i style="background:var(--sunk);border:1px solid var(--line)"></i>Remaining <b>${money(due-paid)}</b></span><span class="muted">Expected ${money(due)}</span></div></div>`;
}
function genderDonut(studs){
  const f=studs.filter(s=>s.gender==="Female").length,m=studs.filter(s=>s.gender==="Male").length,t=f+m;
  if(!t)return `<div class="muted">No students yet.</div>`;
  const R=52,C=2*Math.PI*R,fl=C*f/t;
  return `<div class="ring-wrap"><svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="${f} female, ${m} male"><circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--c3)" stroke-width="16"/><circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--c4)" stroke-width="16" stroke-dasharray="${fl.toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 70 70)"/><text x="70" y="68" text-anchor="middle" style="font-family:var(--display);font-size:26px;font-weight:700;fill:var(--fg)">${t}</text><text x="70" y="88" text-anchor="middle" style="font-size:11px;fill:var(--muted)">students</text></svg>
  <div class="legend"><span><i style="background:var(--c4)"></i>Female <b>${f}</b> <span class="muted">(${Math.round(f/t*100)}%)</span></span><span><i style="background:var(--c3)"></i>Male <b>${m}</b> <span class="muted">(${Math.round(m/t*100)}%)</span></span></div></div>`;
}
function weekAttendance(){
  const days=[...Array(7)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return d.toISOString().slice(0,10);});
  const vals=days.map(d=>attRate(B("attendance").filter(a=>a.date===d)));
  if(vals.every(x=>x===null))return `<div class="muted">No attendance in the last 7 days.</div>`;
  const W=300,H=150,pl=40,pb=22,pt=8,bw=(W-pl)/7;
  const y=p=>pt+(H-pt-pb)*(1-p/100);
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Attendance rate by day">`;
  [0,50,100].forEach(g=>s+=`<line x1="${pl}" x2="${W}" y1="${y(g)}" y2="${y(g)}" stroke="var(--line)" stroke-dasharray="${g?"3 3":""}"/><text x="${pl-6}" y="${y(g)+4}" text-anchor="end">${g}%</text>`);
  vals.forEach((p,i)=>{const x=pl+i*bw+bw*.2,w=bw*.6;const lab=new Date(days[i]+"T12:00").toLocaleDateString(undefined,{weekday:"short"});
    if(p!==null)s+=`<rect x="${x}" y="${y(p)}" width="${w}" height="${y(0)-y(p)}" rx="3" fill="${p>=85?"var(--c2)":p>=70?"var(--accent)":"var(--bad)"}"><title>${days[i]}: ${p}%</title></rect>`;
    else s+=`<rect x="${x}" y="${y(0)-2}" width="${w}" height="2" fill="var(--line)"/>`;
    s+=`<text x="${x+w/2}" y="${H-6}" text-anchor="middle">${lab}</text>`;});
  return s+"</svg>";
}
function incomeChart(){
  const months=[...Array(6)].map((_,i)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-5+i);return d.toISOString().slice(0,7);});
  const inc=months.map(m=>B("payments").filter(p=>String(p.date).slice(0,7)===m).reduce((a,p)=>a+Number(p.amount||0),0)+B("txns").filter(t=>t.type==="income"&&String(t.date).slice(0,7)===m).reduce((a,t)=>a+Number(t.amount||0),0));
  const exp=months.map(m=>B("txns").filter(t=>t.type==="expense"&&String(t.date).slice(0,7)===m).reduce((a,t)=>a+Number(t.amount||0),0)+B("payroll").filter(p=>p.month===m).reduce((a,p)=>a+Number(p.net||0),0));
  const raw=Math.max(...inc,...exp);if(!raw)return `<div class="muted">No income or expenses recorded in the last 6 months.</div>`;
  const step=[10,20,50,100,200,250,500,1000,2000,5000,10000,20000,50000].find(s=>s*4>=raw)||Math.ceil(raw/4);const max=step*4;
  const W=600,H=220,pl=56,pb=26,pt=10,gw=(W-pl)/6;const y=v=>pt+(H-pt-pb)*(1-v/max);
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Income and expenses by month">`;
  for(let g=0;g<=4;g++){const val=step*g;s+=`<line x1="${pl}" x2="${W}" y1="${y(val)}" y2="${y(val)}" stroke="var(--line)" stroke-dasharray="${g?"3 3":""}"/><text x="${pl-8}" y="${y(val)+4}" text-anchor="end">${money(val)}</text>`;}
  months.forEach((m,i)=>{const x0=pl+i*gw+gw*.18,w=gw*.3;
    s+=`<rect x="${x0}" y="${y(inc[i])}" width="${w}" height="${y(0)-y(inc[i])}" rx="3" fill="var(--c2)"><title>${m} income ${money(inc[i])}</title></rect>`;
    s+=`<rect x="${x0+w+3}" y="${y(exp[i])}" width="${w}" height="${y(0)-y(exp[i])}" rx="3" fill="var(--c4)"><title>${m} expenses ${money(exp[i])}</title></rect>`;
    s+=`<text x="${pl+i*gw+gw/2}" y="${H-7}" text-anchor="middle">${new Date(m+"-15").toLocaleDateString(undefined,{month:"short"})}</text>`;});
  return s+`</svg><div class="legend" style="flex-direction:row;gap:18px;margin-top:8px"><span><i style="background:var(--c2)"></i>Income</span><span><i style="background:var(--c4)"></i>Expenses</span></div>`;
}
function noticeList(){
  const list=B("notices").filter(n=>!n.expires||n.expires>=today()).sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,4);
  if(!list.length)return `<div class="empty" style="padding:24px">No current notices.</div>`;
  return list.map(n=>`<div class="notice"><div class="row" style="gap:8px"><span class="nt">${esc(n.title)}</span><span class="chip info">${esc(n.audience||"All")}</span></div><div class="nm">${esc(n.message)}</div><div class="muted mono" style="font-size:11.5px">${esc(n.date)}</div></div>`).join("");
}
function barsByClass(){
  const cl=sortBy(B("classes"),c=>c.name+c.section);if(!cl.length)return `<div class="muted">No classes yet.</div>`;
  const rows=cl.map(c=>[className(c.id)+(CUR==="all"?` · ${branchName(brOf(c))}`:""),D.students.filter(s=>s.classId===c.id&&active(s)).length]);const max=Math.max(1,...rows.map(r=>r[1]));
  return rows.map(([n,x])=>`<div class="bar-row"><span>${esc(n)}</span><div class="bar-track"><div class="bar-fill" style="width:${x/max*100}%"></div></div><span class="num mono">${x}</span></div>`).join("");
}
function branchTable(){
  return `<table><thead><tr><th>Branch</th><th class="num">Classes</th><th class="num">Students</th><th class="num">Staff</th><th class="num">Fees collected</th><th class="num">Outstanding</th></tr></thead><tbody>${branches().map(b=>{
    const own=col=>D[col].filter(r=>brOf(r)===b.id);const st=own("students").filter(active);
    return `<tr><td><strong>${esc(b.name)}</strong> <span class="muted mono">${esc(b.code||"")}</span></td><td class="num">${own("classes").length}</td><td class="num">${st.length}</td><td class="num">${own("staff").filter(s=>s.status!=="Left").length}</td><td class="num">${money(own("payments").reduce((a,p)=>a+Number(p.amount||0),0))}</td><td class="num">${money(st.reduce((a,s)=>a+Math.max(0,feeDue(s)-feePaid(s.id)),0))}</td></tr>`;}).join("")}</tbody></table>`;
}
async function renderActivity(){
  const items=[];const P=(col,what,det)=>B(col).forEach(r=>items.push({at:r.at,by:r.by,u:r.byUser,what:typeof what==="function"?what(r):what,detail:det(r)}));
  P("students","Student admitted",r=>stuName(r));P("payments","Fee payment",r=>`${stuName(byId("students",r.studentId))} · ${money(r.amount)}`);
  P("attendance","Attendance",r=>`${className(r.classId)} · ${r.date}`);P("exams","Exam marks",r=>`${r.name} · ${r.subject} · ${className(r.classId)}`);
  P("txns",r=>r.type==="income"?"Income":"Expense",r=>`${lname(r.head)!=="—"?lname(r.head):r.head} · ${money(r.amount)}`);P("staff","Staff record",r=>r.name);
  P("notices","Notice",r=>r.title);P("frontoffice",r=>({enquiry:"Admission enquiry",visitor:"Visitor",complaint:"Complaint"}[r.kind]||"Front office"),r=>r.name);
  const top=items.filter(i=>i.at).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,8);
  const el=$("#activity");if(!el)return;
  if(!top.length){el.innerHTML=`<div class="empty">No activity yet. Entries from every module will appear here.</div>`;return;}
  const names={};const ids=[...new Set(top.map(t=>t.by).filter(Boolean))];
  const el2=$("#activity");if(!el2)return;
  el2.innerHTML=`<table><thead><tr><th>When</th><th>Module</th><th>Record</th><th>Entered by</th></tr></thead><tbody>${top.map(t=>`<tr><td class="mono muted">${new Date(t.at).toLocaleString([],{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}</td><td>${esc(t.what)}</td><td>${esc(t.detail)}</td><td class="muted">${t.u?`<span class="mono">${esc(t.u)}</span>`:(t.by&&t.by===ME()?"You":"A user")}</td></tr>`).join("")}</tbody></table>`;
}

/* =================== FRONT OFFICE =================== */
VIEWS["fo-enquiry"]=v=>crud(v,{col:"frontoffice",filter:r=>r.kind==="enquiry",fixed:{kind:"enquiry"},noun:"admission enquiry",addLabel:"Add enquiry",exportName:"admission-enquiries.csv",
  intro:"Record parents who ask about admission. When the child joins, mark the enquiry Converted and admit the student.",
  sort:r=>[...r].sort((a,b)=>String(b.date).localeCompare(String(a.date))),
  fields:[{k:"name",label:"Parent / child name",req:true},{k:"phone",label:"Phone",type:"tel",req:true},{k:"classWanted",label:"Class wanted",type:"select",opts:()=>[["","— Any —"]].concat(classOpts(false))},{k:"source",label:"Source",type:"select",opts:["Walk-in","Phone call","Facebook","Referral","Radio","Other"]},{k:"date",label:"Enquiry date",type:"date",def:today()},{k:"followup",label:"Next follow-up",type:"date"},{k:"status",label:"Status",type:"select",opts:["Active","Converted","Closed"]},{k:"note",label:"Note",type:"textarea",full:true}],
  cols:[{k:"date",label:"Date",mono:true},{k:"name",label:"Name",fmt:r=>`<strong>${esc(r.name)}</strong>`},{k:"phone",label:"Phone",mono:true},{label:"Class",fmt:r=>esc(r.classWanted?className(r.classWanted):"Any")},{k:"source",label:"Source"},{k:"followup",label:"Follow-up",mono:true},{label:"Status",fmt:r=>`<span class="chip ${r.status==="Converted"?"ok":r.status==="Closed"?"neutral":"warn"}">${esc(r.status||"Active")}</span>`}]});
VIEWS["fo-visitors"]=v=>crud(v,{col:"frontoffice",filter:r=>r.kind==="visitor",fixed:{kind:"visitor"},noun:"visitor",addLabel:"Add visitor",exportName:"visitor-book.csv",
  sort:r=>[...r].sort((a,b)=>String(b.date+b.timeIn).localeCompare(String(a.date+a.timeIn))),
  fields:[{k:"name",label:"Visitor name",req:true},{k:"phone",label:"Phone",type:"tel"},{k:"purpose",label:"Purpose",type:"select",opts:["Parent meeting","Fee payment","Admission","Delivery","Official visit","Other"]},{k:"meeting",label:"Meeting with",ph:"Principal"},{k:"date",label:"Date",type:"date",def:today()},{k:"people",label:"Number of people",type:"number",def:1},{k:"timeIn",label:"Time in",type:"time"},{k:"timeOut",label:"Time out",type:"time"}],
  cols:[{k:"date",label:"Date",mono:true},{k:"name",label:"Visitor",fmt:r=>`<strong>${esc(r.name)}</strong>`},{k:"purpose",label:"Purpose"},{k:"meeting",label:"Meeting with"},{k:"timeIn",label:"In",mono:true},{label:"Out",fmt:r=>r.timeOut?`<span class="mono">${esc(r.timeOut)}</span>`:`<span class="chip warn">Inside</span>`}]});
VIEWS["fo-complaints"]=v=>crud(v,{col:"frontoffice",filter:r=>r.kind==="complaint",fixed:{kind:"complaint"},noun:"complaint",addLabel:"Add complaint",
  sort:r=>[...r].sort((a,b)=>String(b.date).localeCompare(String(a.date))),
  fields:[{k:"name",label:"Complaint by",req:true},{k:"phone",label:"Phone",type:"tel"},{k:"type",label:"Type",type:"select",opts:["Academic","Fees","Transport","Discipline","Facilities","Other"]},{k:"date",label:"Date",type:"date",def:today()},{k:"desc",label:"Description",type:"textarea",full:true,req:true},{k:"action",label:"Action taken",type:"textarea",full:true},{k:"status",label:"Status",type:"select",opts:["Open","In progress","Resolved"]}],
  cols:[{k:"date",label:"Date",mono:true},{k:"name",label:"By",fmt:r=>`<strong>${esc(r.name)}</strong>`},{k:"type",label:"Type"},{label:"Description",fmt:r=>`<span class="muted">${esc(String(r.desc||"").slice(0,70))}</span>`},{label:"Status",fmt:r=>`<span class="chip ${r.status==="Resolved"?"ok":r.status==="In progress"?"info":"bad"}">${esc(r.status||"Open")}</span>`}]});

/* =================== STUDENT INFORMATION =================== */
let stuFilter={cls:"",q:"",cat:""};
VIEWS["stu-details"]=v=>{
  $("#topActions").innerHTML=`<button class="btn" id="expStu">Export CSV</button>${perm("stu","add")?`<a class="btn primary" href="#stu-admission" ${needBranch()?'style="pointer-events:none;opacity:.5"':""}>+ Admit student</a>`:""}`;
  let list=B("students").filter(active).filter(s=>(!stuFilter.cls||s.classId===stuFilter.cls)&&(!stuFilter.cat||s.category===stuFilter.cat)&&(!stuFilter.q||(stuName(s)+" "+s.admNo+" "+(s.guardian||"")+" "+(s.phone||"")).toLowerCase().includes(stuFilter.q.toLowerCase())));
  list=sortBy(list,s=>s.admNo||"");
  $("#expStu").onclick=()=>exportCSV("students.csv",list.map(s=>({admission_no:s.admNo,first:s.first,last:s.last,gender:s.gender,class:className(s.classId),category:lname(s.category),house:lname(s.house),guardian:s.guardian,phone:s.phone,branch:branchName(brOf(s))})));
  v.innerHTML=`${branchNote()}<div class="panel"><div class="panel-h"><div class="row grow"><input class="inp" style="max-width:260px" id="stuQ" placeholder="Search name, admission no, guardian, phone" value="${esc(stuFilter.q)}" aria-label="Search">
   <select class="inp small" id="stuC" aria-label="Class"><option value="">All classes</option>${opt(classOpts(false),stuFilter.cls)}</select>
   <select class="inp small" id="stuCat" aria-label="Category"><option value="">All categories</option>${opt(L("category").map(c=>[c.id,c.name]),stuFilter.cat)}</select></div><span class="sub-t">${list.length} students</span></div>
  ${!list.length?`<div class="empty"><strong>No students found</strong>${B("students").length?"Change the filters or search.":"Use Student Admission to enrol the first student."}</div>`:
  `<div class="tbl-wrap"><table><thead><tr><th>Adm. no</th><th>Name</th><th>Class</th>${CUR==="all"?"<th>Branch</th>":""}<th>Gender</th><th>Category</th><th>House</th><th>Guardian phone</th><th class="num">Fee balance</th><th></th></tr></thead><tbody>
  ${list.map(s=>{const bal=feeDue(s)-feePaid(s.id);return `<tr><td class="mono">${esc(s.admNo)}</td><td><a href="#" data-prof="${s.id}" style="color:inherit;font-weight:600">${esc(stuName(s))}</a></td><td>${esc(className(s.classId))}</td>${CUR==="all"?`<td>${esc(branchName(brOf(s)))}</td>`:""}<td>${esc(s.gender)}</td><td>${esc(lname(s.category))}</td><td>${esc(lname(s.house))}</td><td class="mono">${esc(s.phone)}</td><td class="num">${bal>0?`<span style="color:var(--bad)">${money(bal)}</span>`:`<span class="chip ok">Paid</span>`}</td><td style="white-space:nowrap;text-align:right"><button class="btn sm" data-edit="${s.id}" ${lock()}>Edit</button> <button class="btn sm ghost" data-dis="${s.id}" ${lock()}>Disable</button></td></tr>`;}).join("")}</tbody></table></div>`}</div>`;
  $("#stuQ").oninput=e=>{stuFilter.q=e.target.value;const p=e.target.selectionStart;render();const el=$("#stuQ");el.focus();el.setSelectionRange(p,p);};
  $("#stuC").onchange=e=>{stuFilter.cls=e.target.value;render();};
  $("#stuCat").onchange=e=>{stuFilter.cat=e.target.value;render();};
  v.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>studentModal(byId("students",b.dataset.edit)));
  v.querySelectorAll("[data-dis]").forEach(b=>b.onclick=()=>disableModal(byId("students",b.dataset.dis)));
  v.querySelectorAll("[data-prof]").forEach(a=>a.onclick=e=>{e.preventDefault();studentProfile(byId("students",a.dataset.prof));});
};
function nextAdm(){const n=D.students.map(s=>parseInt(String(s.admNo).replace(/\D/g,""))||0);return "ADM-"+String((n.length?Math.max(...n):1000)+1);}
function studentFields(s){
  const lk=k=>[["","— None —"]].concat(L(k).map(x=>[x.id,x.name]));
  return `<div class="form-sec">Student details</div>
   ${fieldHTML({k:"admNo",label:"Admission no",req:true},s.admNo)}${fieldHTML({k:"admitted",label:"Admission date",type:"date"},s.admitted)}${fieldHTML({k:"classId",label:"Class",type:"select",req:true,opts:classOpts(true)},s.classId)}
   ${fieldHTML({k:"first",label:"First name",req:true},s.first)}${fieldHTML({k:"last",label:"Last name",req:true},s.last)}${fieldHTML({k:"gender",label:"Gender",type:"select",opts:["Male","Female"]},s.gender)}
   ${fieldHTML({k:"dob",label:"Date of birth",type:"date"},s.dob)}${fieldHTML({k:"category",label:"Category",type:"select",opts:lk("category")},s.category)}${fieldHTML({k:"house",label:"House",type:"select",opts:lk("house")},s.house)}
   ${fieldHTML({k:"blood",label:"Blood group",type:"select",opts:["","A+","A−","B+","B−","AB+","AB−","O+","O−"]},s.blood)}${fieldHTML({k:"studentPhone",label:"Student phone",type:"tel"},s.studentPhone)}${fieldHTML({k:"prevSchool",label:"Previous school"},s.prevSchool)}
   <div class="form-sec">Parent / guardian</div>
   ${fieldHTML({k:"father",label:"Father name"},s.father)}${fieldHTML({k:"mother",label:"Mother name"},s.mother)}${fieldHTML({k:"guardian",label:"Guardian name",req:true},s.guardian)}
   ${fieldHTML({k:"relation",label:"Guardian relation",type:"select",opts:["Father","Mother","Uncle","Aunt","Brother","Sister","Grandparent","Other"]},s.relation)}${fieldHTML({k:"phone",label:"Guardian phone",type:"tel",req:true},s.phone)}${fieldHTML({k:"occupation",label:"Guardian occupation"},s.occupation)}
   ${fieldHTML({k:"address",label:"Home address",full:true},s.address)}`;
}
function validateStudent(fd,id){
  if(!fd.classId)return "Choose a class.";
  if(D.students.some(x=>x.admNo===fd.admNo&&x.id!==id))return "That admission number is already used.";
  return null;}
VIEWS["stu-admission"]=v=>{
  if(!B("classes").length&&!needBranch()){v.innerHTML=`<div class="panel"><div class="empty"><strong>No classes in this branch</strong>Create a class before admitting students.<a class="btn primary" href="#aca-classes">Add a class</a></div></div>`;return;}
  v.innerHTML=`${branchNote()}<form class="panel" id="admForm"><div class="panel-h"><h2>Admission form</h2><span class="sub-t">Branch: ${esc(needBranch()?"choose one in the top bar":branchName(CUR))}</span></div>
  <div class="panel-b"><div class="form-grid three">${studentFields({admNo:nextAdm(),admitted:today(),gender:"Male",status:"Active",relation:"Father"})}</div></div>
  <div class="modal-f"><button type="reset" class="btn">Clear form</button><button class="btn primary" type="submit" ${lock(true,"add")}>Admit student</button></div></form>`;
  $("#admForm").onsubmit=async e=>{e.preventDefault();const fd=formData(e.target);const msg=validateStudent(fd);if(msg){toast(msg);return;}
    const ok=await safe(()=>S.add("students",{...fd,status:"Active"}),`${fd.first} ${fd.last} admitted`);if(ok){stuFilter={cls:fd.classId,q:"",cat:""};go("stu-details");}};
};
function studentModal(s){
  modal({title:"Edit student",wide:true,body:`<div class="form-grid three">${studentFields(s)}</div>`,
    onSave:async fd=>{const msg=validateStudent(fd,s.id);if(msg){toast(msg);return false;}return safe(()=>S.set("students",s.id,{...s,...fd}),"Student updated");}});
}
function disableModal(s){
  const rs=L("reason");
  modal({title:"Disable "+stuName(s),saveLabel:"Disable student",danger:true,body:`<p style="margin-top:0" class="muted">A disabled student leaves the class lists but keeps every record. You can enable them again from Disabled Students.</p><div class="form-grid">${fieldHTML({k:"reason",label:"Reason",type:"select",opts:rs.length?rs.map(r=>[r.id,r.name]):[["","No reasons defined"]]})}${fieldHTML({k:"disabledOn",label:"Date",type:"date",def:today()})}${fieldHTML({k:"disableNote",label:"Note",type:"textarea",full:true})}</div>`,
    onSave:async fd=>safe(()=>S.set("students",s.id,{...s,...fd,status:"Disabled"}),"Student disabled")});
}
function studentProfile(s){
  const paid=feePaid(s.id),due=feeDue(s),att=stuAtt(s.id),avg=stuAvg(s.id);
  const ex=D.exams.filter(e=>(e.marks||{})[s.id]!==undefined&&(e.marks||{})[s.id]!=="");
  modal({title:stuName(s),wide:true,body:`
  <div class="kpis" style="margin-bottom:16px">
   <div class="kpi t-a"><span class="ic">${ico("cls")}</span><span class="k">Class</span><span class="v" style="font-size:17px">${esc(className(s.classId))}</span></div>
   <div class="kpi t-c"><span class="ic">${ico("att")}</span><span class="k">Attendance</span><span class="v">${att===null?"—":att+"%"}</span></div>
   <div class="kpi t-b"><span class="ic">${ico("exam")}</span><span class="k">Average</span><span class="v">${avg===null?"—":avg+"%"}</span></div>
   <div class="kpi t-f"><span class="ic">${ico("fee")}</span><span class="k">Fee balance</span><span class="v" style="font-size:19px">${money(Math.max(0,due-paid))}</span></div>
  </div>
  <div class="tbl-wrap"><table><tbody>
   <tr><td class="muted">Admission no</td><td class="mono">${esc(s.admNo)}</td><td class="muted">Branch</td><td>${esc(branchName(brOf(s)))}</td></tr>
   <tr><td class="muted">Gender</td><td>${esc(s.gender)}</td><td class="muted">Date of birth</td><td>${esc(s.dob||"—")}</td></tr>
   <tr><td class="muted">Category</td><td>${esc(lname(s.category))}</td><td class="muted">House</td><td>${esc(lname(s.house))}</td></tr>
   <tr><td class="muted">Guardian</td><td>${esc(s.guardian||"—")} (${esc(s.relation||"")})</td><td class="muted">Phone</td><td class="mono">${esc(s.phone||"—")}</td></tr>
   <tr><td class="muted">Father</td><td>${esc(s.father||"—")}</td><td class="muted">Mother</td><td>${esc(s.mother||"—")}</td></tr>
   <tr><td class="muted">Address</td><td colspan="3">${esc(s.address||"—")}</td></tr></tbody></table></div>
  <h4 style="margin:16px 0 8px;font-family:var(--display)">Exam results</h4>
  ${ex.length?`<div class="tbl-wrap"><table><thead><tr><th>Exam</th><th>Subject</th><th class="num">Marks</th><th class="num">%</th><th>Grade</th></tr></thead><tbody>${ex.map(e=>{const m=Number(e.marks[s.id]),p=Math.round(m/e.max*100);return `<tr><td>${esc(e.name)}</td><td>${esc(e.subject)}</td><td class="num mono">${m} / ${e.max}</td><td class="num">${p}%</td><td>${gradeChip(p)}</td></tr>`;}).join("")}</tbody></table></div>`:`<p class="muted">No exam marks recorded.</p>`}`});
}
VIEWS["stu-disabled"]=v=>{
  const list=sortBy(B("students").filter(s=>!active(s)),s=>s.admNo);
  v.innerHTML=`${branchNote()}<div class="panel"><div class="panel-h"><h2>Disabled students</h2><span class="sub-t">${list.length} students</span></div>
  ${!list.length?`<div class="empty"><strong>No disabled students</strong>Students you disable from Student Details appear here with their reason.</div>`:
  `<div class="tbl-wrap"><table><thead><tr><th>Adm. no</th><th>Name</th><th>Class</th><th>Reason</th><th>Date</th><th>Note</th><th></th></tr></thead><tbody>${list.map(s=>`<tr><td class="mono">${esc(s.admNo)}</td><td><strong>${esc(stuName(s))}</strong></td><td>${esc(className(s.classId))}</td><td><span class="chip neutral">${esc(s.reason?lname(s.reason):(s.status||"—"))}</span></td><td class="mono">${esc(s.disabledOn||"")}</td><td class="muted">${esc(s.disableNote||"")}</td><td><button class="btn sm" data-en="${s.id}" ${lock()}>Enable</button></td></tr>`).join("")}</tbody></table></div>`}</div>`;
  v.querySelectorAll("[data-en]").forEach(b=>b.onclick=()=>{const s=byId("students",b.dataset.en);const {reason,disabledOn,disableNote,...rest}=s;safe(()=>S.set("students",s.id,{...rest,status:"Active"}),"Student enabled");});
};
let bulkCls="";
VIEWS["stu-bulkdelete"]=v=>{
  if(!bulkCls||!byId("classes",bulkCls)||!inB(byId("classes",bulkCls)))bulkCls=(classOpts(false)[0]||[""])[0];
  const list=sortBy(B("students").filter(s=>s.classId===bulkCls),s=>s.first);
  v.innerHTML=`${branchNote()}<div class="note">Bulk delete removes student records permanently, including their profile. Payments and marks already recorded stay in reports.</div>
  <div class="panel"><div class="panel-h"><select class="inp small" id="bkC" aria-label="Class">${opt(classOpts(false),bulkCls)||"<option>No classes</option>"}</select><button class="btn danger" id="bkDel" ${lock(true,"delete")}>Delete selected</button></div>
  ${!list.length?`<div class="empty">No students in this class.</div>`:`<div class="tbl-wrap"><table><thead><tr><th><input type="checkbox" id="bkAll" aria-label="Select all"></th><th>Adm. no</th><th>Name</th><th>Gender</th><th>Status</th></tr></thead><tbody>${list.map(s=>`<tr><td><input type="checkbox" class="bk" value="${s.id}" aria-label="Select ${esc(stuName(s))}"></td><td class="mono">${esc(s.admNo)}</td><td>${esc(stuName(s))}</td><td>${esc(s.gender)}</td><td><span class="chip ${active(s)?"ok":"neutral"}">${esc(s.status||"Active")}</span></td></tr>`).join("")}</tbody></table></div>`}</div>`;
  const c=$("#bkC");if(c)c.onchange=e=>{bulkCls=e.target.value;render();};
  const all=$("#bkAll");if(all)all.onchange=e=>v.querySelectorAll(".bk").forEach(x=>x.checked=e.target.checked);
  $("#bkDel").onclick=()=>{const ids=[...v.querySelectorAll(".bk:checked")].map(x=>x.value);if(!ids.length){toast("Tick the students to delete first.");return;}
    confirmBox(`Delete ${ids.length} students?`,`${ids.length} student records will be removed for everyone. This cannot be undone.`,"Delete students",async()=>{for(const id of ids)await S.del("students",id);});};
};
VIEWS["stu-categories"]=lookupPage("category","category","Group students for reporting and fee concessions, for example General, Scholarship, Orphan or Staff child.",r=>D.students.filter(s=>s.category===r.id).length);
VIEWS["stu-house"]=lookupPage("house","house","Houses split students into teams for sports and competitions.",r=>D.students.filter(s=>s.house===r.id).length);
VIEWS["stu-reasons"]=lookupPage("reason","disable reason","Reasons you can pick when disabling a student, such as Transferred, Dropped out or Graduated.",r=>D.students.filter(s=>s.reason===r.id).length);

/* =================== ACADEMICS =================== */
VIEWS["aca-classes"]=v=>crud(v,{col:"classes",noun:"class",addLabel:"Add class",sort:r=>sortBy(r,c=>c.name+c.section),
  intro:"A class combines a name, a section and the subjects taught. Set its fees in Fees Collection › Fees Master.",
  fields:[],cols:[{label:"Class",fmt:c=>`<strong>${esc(c.name)}</strong>`},{k:"section",label:"Section"},{label:"Class teacher",fmt:c=>esc((byId("staff",c.teacher)||{}).name||"—")},{label:"Subjects",fmt:c=>(c.subjects||[]).map(x=>`<span class="chip neutral">${esc(x)}</span>`).join(" ")||"—"},{label:"Students",num:true,fmt:c=>D.students.filter(s=>s.classId===c.id&&active(s)).length},{label:"Fees",num:true,fmt:c=>money(classFee(c.id))}],
  canDelete:c=>{const n=D.students.filter(s=>s.classId===c.id).length;return n?`Move or delete the ${n} students in this class first.`:null;},
  after:v=>{$("#crudAdd").onclick=()=>classForm();v.querySelectorAll("[data-cedit]").forEach(b=>b.onclick=()=>classForm(byId("classes",b.dataset.cedit)));}});
function classForm(c){
  c=c||{subjects:D.subjects.slice(0,5).map(s=>s.name)};
  const secs=L("section").map(s=>s.name);const subs=sortBy(D.subjects,s=>s.name);
  const teachers=[["","— None —"]].concat(B("staff").filter(s=>s.role==="Teacher").map(s=>[s.id,s.name]));
  modal({title:c.id?"Edit class":"Add class",body:`<div class="form-grid">
   ${fieldHTML({k:"name",label:"Class name",req:true,ph:"Form 1"},c.name)}${fieldHTML({k:"section",label:"Section",type:"select",opts:secs.length?secs:["A","B","C"]},c.section)}
   ${fieldHTML({k:"teacher",label:"Class teacher",type:"select",opts:teachers},c.teacher)}<div></div>
   <div class="field full"><label>Subjects</label>${subs.length?`<div class="checks">${subs.map(s=>`<label><input type="checkbox" name="subjects" value="${esc(s.name)}" ${(c.subjects||[]).includes(s.name)?"checked":""}>${esc(s.name)}</label>`).join("")}</div>`:`<span class="muted">Add subjects under Academics › Subjects first.</span>`}</div></div>`,
   onSave:async fd=>{const body={...c,name:fd.name.trim(),section:fd.section,teacher:fd.teacher,subjects:[].concat(fd.subjects||[])};
     return c.id?safe(()=>S.set("classes",c.id,body),"Class updated"):safe(()=>S.add("classes",body),"Class added");}});
}
VIEWS["aca-sections"]=lookupPage("section","section","Sections divide a class into groups, for example A, B and C.",r=>D.classes.filter(c=>c.section===r.name).length);
VIEWS["aca-subjects"]=v=>crud(v,{col:"subjects",noun:"subject",addLabel:"Add subject",sort:r=>sortBy(r,s=>s.name),intro:"Subjects are shared across all branches. Tick them on each class to decide what that class studies.",
  fields:[{k:"name",label:"Subject name",req:true},{k:"code",label:"Subject code",ph:"MTH101"},{k:"type",label:"Type",type:"select",opts:["Theory","Practical"]}],
  cols:[{k:"name",label:"Subject",fmt:r=>`<strong>${esc(r.name)}</strong>`},{k:"code",label:"Code",mono:true},{label:"Type",fmt:r=>`<span class="chip ${r.type==="Practical"?"info":"neutral"}">${esc(r.type||"Theory")}</span>`},{label:"Classes",num:true,fmt:r=>D.classes.filter(c=>(c.subjects||[]).includes(r.name)).length}]});
VIEWS["aca-teachers"]=v=>{
  const cl=sortBy(B("classes"),c=>c.name+c.section);const teachers=[["","— None —"]].concat(B("staff").filter(s=>s.role==="Teacher"&&s.status!=="Left").map(s=>[s.id,s.name]));
  v.innerHTML=`${branchNote()}<div class="panel"><div class="panel-h"><h2>Class teachers</h2><span class="sub-t">Changes save as soon as you pick a teacher</span></div>
  ${!cl.length?`<div class="empty">No classes in this branch.</div>`:`<div class="tbl-wrap"><table><thead><tr><th>Class</th><th class="num">Students</th><th>Class teacher</th></tr></thead><tbody>${cl.map(c=>`<tr><td><strong>${esc(className(c.id))}</strong></td><td class="num">${D.students.filter(s=>s.classId===c.id&&active(s)).length}</td><td><select class="inp small" data-ct="${c.id}" ${lock()} aria-label="Teacher for ${esc(className(c.id))}">${opt(teachers,c.teacher||"")}</select></td></tr>`).join("")}</tbody></table></div>`}</div>`;
  v.querySelectorAll("[data-ct]").forEach(sel=>sel.onchange=()=>{const c=byId("classes",sel.dataset.ct);safe(()=>S.set("classes",c.id,{...c,teacher:sel.value}),"Class teacher saved");});
};
let promo={from:"",to:""};
VIEWS["aca-promote"]=v=>{
  const co=classOpts(false);if(!promo.from)promo.from=(co[0]||[""])[0];if(!promo.to)promo.to=(co[1]||co[0]||[""])[0];
  const list=sortBy(B("students").filter(s=>s.classId===promo.from&&active(s)),s=>s.first);
  v.innerHTML=`${branchNote()}<div class="note">At the end of the year, move students who passed into the next class. Untick anyone who repeats. Each student’s average is shown to help you decide.</div>
  <div class="panel"><div class="panel-h"><div class="row"><label class="muted" for="pF">From</label><select class="inp small" id="pF">${opt(co,promo.from)}</select><label class="muted" for="pT">To</label><select class="inp small" id="pT">${opt(co,promo.to)}</select></div><button class="btn primary" id="pGo" ${lock()}>Promote selected</button></div>
  ${!list.length?`<div class="empty">No active students in this class.</div>`:`<div class="tbl-wrap"><table><thead><tr><th><input type="checkbox" id="pAll" checked aria-label="Select all"></th><th>Adm. no</th><th>Student</th><th class="num">Average</th><th>Result</th></tr></thead><tbody>${list.map(s=>{const a=stuAvg(s.id);const pass=a===null||a>=50;return `<tr><td><input type="checkbox" class="pk" value="${s.id}" ${pass?"checked":""} aria-label="Promote ${esc(stuName(s))}"></td><td class="mono">${esc(s.admNo)}</td><td>${esc(stuName(s))}</td><td class="num">${a===null?"—":a+"%"}</td><td>${a===null?`<span class="chip neutral">No marks</span>`:pass?`<span class="chip ok">Pass</span>`:`<span class="chip bad">Repeat</span>`}</td></tr>`;}).join("")}</tbody></table></div>`}</div>`;
  $("#pF").onchange=e=>{promo.from=e.target.value;render();};$("#pT").onchange=e=>{promo.to=e.target.value;render();};
  const all=$("#pAll");if(all)all.onchange=e=>v.querySelectorAll(".pk").forEach(x=>x.checked=e.target.checked);
  $("#pGo").onclick=()=>{if(promo.from===promo.to){toast("Choose a different target class.");return;}const ids=[...v.querySelectorAll(".pk:checked")].map(x=>x.value);if(!ids.length){toast("Tick the students to promote.");return;}
    confirmBox(`Promote ${ids.length} students?`,`They move from ${esc(className(promo.from))} to ${esc(className(promo.to))}.`,"Promote",async()=>{for(const id of ids){const s=byId("students",id);await S.set("students",id,{...s,classId:promo.to});}});};
};

/* =================== ATTENDANCE =================== */
let attSel={cls:"",date:today()},attDraft=null;
VIEWS["att-student"]=v=>{
  const co=classOpts(false);if(!attSel.cls||!co.some(o=>o[0]===attSel.cls))attSel.cls=(co[0]||[""])[0];
  const docId=`${attSel.cls}_${attSel.date}`;const saved=D.attendance.find(a=>a.id===docId);
  const studs=sortBy(D.students.filter(s=>s.classId===attSel.cls&&active(s)),s=>s.first);
  if(!attDraft||attDraft.key!==docId)attDraft={key:docId,marks:{...(saved?saved.marks:{})}};
  const m=attDraft.marks;const cnt=k=>studs.filter(s=>m[s.id]===k).length;
  v.innerHTML=`${branchNote()}<div class="panel"><div class="panel-h"><div class="row"><select class="inp small" id="aC" aria-label="Class">${opt(co,attSel.cls)||"<option>No classes</option>"}</select><input type="date" class="inp small" id="aD" value="${attSel.date}" aria-label="Date"></div>
  <div class="row"><span class="chip ok">Present ${cnt("P")}</span><span class="chip bad">Absent ${cnt("A")}</span><span class="chip warn">Late ${cnt("L")}</span>${saved?`<span class="chip neutral">Saved</span>`:`<span class="chip warn">Not saved</span>`}</div></div>
  ${!studs.length?`<div class="empty"><strong>No students in this class</strong>Admit students first, then take attendance here.</div>`:`
  <div class="panel-b row" style="border-bottom:1px solid var(--line);padding-block:10px"><button class="btn sm" id="allP" ${lock()}>Mark all present</button><span class="grow"></span><button class="btn primary" id="saveAtt" ${lock()}>Save attendance</button></div>
  <div class="tbl-wrap"><table><thead><tr><th>Adm. no</th><th>Student</th><th>Status</th><th class="num">Term rate</th></tr></thead><tbody>
  ${studs.map(s=>{const r=stuAtt(s.id);return `<tr><td class="mono">${esc(s.admNo)}</td><td>${esc(stuName(s))}</td><td><div class="att-btns">${["P","A","L"].map(k=>`<button class="${k} ${m[s.id]===k?"on":""}" data-s="${s.id}" data-k="${k}" title="${{P:"Present",A:"Absent",L:"Late"}[k]}" ${lock()}>${k}</button>`).join("")}</div></td><td class="num">${r===null?"—":r+"%"}</td></tr>`;}).join("")}</tbody></table></div>`}</div>`;
  const aC=$("#aC");if(aC)aC.onchange=e=>{attSel.cls=e.target.value;attDraft=null;render();};
  $("#aD").onchange=e=>{attSel.date=e.target.value||today();attDraft=null;render();};
  v.querySelectorAll("[data-s]").forEach(b=>b.onclick=()=>{m[b.dataset.s]=b.dataset.k;render();});
  const ap=$("#allP");if(ap)ap.onclick=()=>{studs.forEach(s=>m[s.id]="P");render();};
  const sa=$("#saveAtt");if(sa)sa.onclick=async()=>{const miss=studs.filter(s=>!m[s.id]).length;if(miss){toast(`${miss} students have no mark yet.`);return;}
    const c=byId("classes",attSel.cls);const ok=await safe(()=>S.set("attendance",docId,{classId:attSel.cls,date:attSel.date,marks:m,branchId:brOf(c)}),"Attendance saved");if(ok)attDraft=null;};
};
let attDate=today();
VIEWS["att-bydate"]=v=>{
  const cl=sortBy(B("classes"),c=>c.name+c.section);
  v.innerHTML=`<div class="panel"><div class="panel-h"><input type="date" class="inp small" id="abD" value="${attDate}" aria-label="Date"><span class="sub-t">${new Date(attDate+"T12:00").toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"})}</span></div>
  ${!cl.length?`<div class="empty">No classes.</div>`:`<div class="tbl-wrap"><table><thead><tr><th>Class</th>${CUR==="all"?"<th>Branch</th>":""}<th class="num">Students</th><th class="num">Present</th><th class="num">Absent</th><th class="num">Late</th><th class="num">Rate</th><th>Status</th></tr></thead><tbody>${cl.map(c=>{const a=D.attendance.find(x=>x.id===`${c.id}_${attDate}`);const vs=a?Object.values(a.marks||{}):[];const n=k=>vs.filter(x=>x===k).length;const rate=vs.length?Math.round((n("P")+n("L"))/vs.length*100):null;
  return `<tr><td><strong>${esc(className(c.id))}</strong></td>${CUR==="all"?`<td>${esc(branchName(brOf(c)))}</td>`:""}<td class="num">${D.students.filter(s=>s.classId===c.id&&active(s)).length}</td><td class="num">${a?n("P"):"—"}</td><td class="num">${a?n("A"):"—"}</td><td class="num">${a?n("L"):"—"}</td><td class="num">${rate===null?"—":rate+"%"}</td><td>${a?`<span class="chip ok">Taken</span>`:`<a class="btn sm" href="#att-student" data-take="${c.id}">Take now</a>`}</td></tr>`;}).join("")}</tbody></table></div>`}</div>`;
  $("#abD").onchange=e=>{attDate=e.target.value||today();render();};
  v.querySelectorAll("[data-take]").forEach(a=>a.onclick=()=>{attSel={cls:a.dataset.take,date:attDate};attDraft=null;});
};
let sAttDate=today(),sAttDraft=null;
VIEWS["att-staff"]=v=>{
  if(needBranch()){v.innerHTML=branchNote();return;}
  const docId=`${CUR}_${sAttDate}`;const saved=D.staffAtt.find(a=>a.id===docId);
  const staff=sortBy(B("staff").filter(s=>s.status!=="Left"),s=>s.name);
  if(!sAttDraft||sAttDraft.key!==docId)sAttDraft={key:docId,marks:{...(saved?saved.marks:{})}};const m=sAttDraft.marks;
  const lbl={P:"Present",A:"Absent",L:"Late",H:"Half day"};
  v.innerHTML=`<div class="panel"><div class="panel-h"><input type="date" class="inp small" id="saD" value="${sAttDate}" aria-label="Date"><div class="row">${Object.keys(lbl).map(k=>`<span class="chip ${k==="P"?"ok":k==="A"?"bad":k==="L"?"warn":"info"}">${lbl[k]} ${staff.filter(s=>m[s.id]===k).length}</span>`).join("")}${saved?`<span class="chip neutral">Saved</span>`:`<span class="chip warn">Not saved</span>`}</div></div>
  ${!staff.length?`<div class="empty">Add staff in Human Resource first.</div>`:`<div class="panel-b row" style="border-bottom:1px solid var(--line);padding-block:10px"><button class="btn sm" id="sAll" ${lock()}>Mark all present</button><span class="grow"></span><button class="btn primary" id="sSave" ${lock()}>Save staff attendance</button></div>
  <div class="tbl-wrap"><table><thead><tr><th>Staff ID</th><th>Name</th><th>Role</th><th>Status</th></tr></thead><tbody>${staff.map(s=>`<tr><td class="mono">${esc(s.staffId)}</td><td>${esc(s.name)}</td><td>${esc(s.role)}</td><td><div class="att-btns">${Object.keys(lbl).map(k=>`<button class="${k} ${m[s.id]===k?"on":""}" data-s="${s.id}" data-k="${k}" title="${lbl[k]}" ${lock()}>${k}</button>`).join("")}</div></td></tr>`).join("")}</tbody></table></div>`}</div>`;
  $("#saD").onchange=e=>{sAttDate=e.target.value||today();sAttDraft=null;render();};
  v.querySelectorAll("[data-s]").forEach(b=>b.onclick=()=>{m[b.dataset.s]=b.dataset.k;render();});
  const sa=$("#sAll");if(sa)sa.onclick=()=>{staff.forEach(s=>m[s.id]="P");render();};
  const sv=$("#sSave");if(sv)sv.onclick=async()=>{const miss=staff.filter(s=>!m[s.id]).length;if(miss){toast(`${miss} staff have no mark yet.`);return;}const ok=await safe(()=>S.set("staffAtt",docId,{date:sAttDate,marks:m}),"Staff attendance saved");if(ok)sAttDraft=null;};
};

/* =================== EXAMINATIONS =================== */
VIEWS["exam-list"]=v=>{
  $("#topActions").innerHTML=`<button class="btn primary" id="addEx" ${lock(true,"add")}>+ New exam</button>`;$("#addEx").onclick=()=>examForm();
  const list=B("exams").sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
  v.innerHTML=`${branchNote()}<div class="panel"><div class="panel-h"><h2>Exams</h2><span class="sub-t">${list.length} exams</span></div>${!list.length?`<div class="empty"><strong>No exams scheduled</strong>Create an exam for one class and subject, then enter each student’s marks.</div>`:
  `<div class="tbl-wrap"><table><thead><tr><th>Exam</th><th>Class</th><th>Subject</th><th>Date</th><th class="num">Max</th><th class="num">Entered</th><th class="num">Class avg</th><th></th></tr></thead><tbody>
  ${list.map(e=>{const st=D.students.filter(s=>s.classId===e.classId&&active(s));const ms=Object.values(e.marks||{}).filter(x=>x!==""&&x!==undefined).map(Number);const avg=ms.length?Math.round(ms.reduce((a,b)=>a+b,0)/ms.length/e.max*100):null;
  return `<tr><td style="font-weight:600">${esc(e.name)}</td><td>${esc(className(e.classId))}</td><td>${esc(e.subject)}</td><td class="mono">${esc(e.date||"")}</td><td class="num">${e.max}</td><td class="num">${ms.length}/${st.length}</td><td class="num">${avg===null?"—":avg+"% "+gradeChip(avg)}</td><td style="white-space:nowrap;text-align:right"><button class="btn sm primary" data-marks="${e.id}">Enter marks</button> <button class="btn sm ghost" data-del="${e.id}" ${lock(true,"delete")}>Delete</button></td></tr>`;}).join("")}</tbody></table></div>`}</div>`;
  v.querySelectorAll("[data-marks]").forEach(b=>b.onclick=()=>marksForm(byId("exams",b.dataset.marks)));
  v.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>confirmDel("exam and its marks",()=>S.del("exams",b.dataset.del)));
};
function examForm(){
  const co=classOpts(false);if(!co.length){toast("Create a class first.");return;}const first=byId("classes",co[0][0]);
  modal({title:"New exam",body:`<div class="form-grid">${fieldHTML({k:"name",label:"Exam",type:"select",opts:["Midterm","Final","Quiz 1","Quiz 2","Assignment","Practical"]})}${fieldHTML({k:"date",label:"Exam date",type:"date",def:today()})}
   ${fieldHTML({k:"classId",label:"Class",type:"select",opts:co},first.id)}<div class="field"><label for="f_subject">Subject</label><select id="f_subject" name="subject">${opt(first.subjects||[])}</select></div>${fieldHTML({k:"max",label:"Maximum marks",type:"number",def:100})}</div>`,
   onSave:async fd=>{if(!fd.subject){toast("This class has no subjects. Tick subjects on the class first.");return false;}return safe(()=>S.add("exams",{name:fd.name,date:fd.date,classId:fd.classId,subject:fd.subject,max:Number(fd.max||100),marks:{}}),"Exam created");}});
  $("#f_classId").onchange=e=>{const c=byId("classes",e.target.value);$("#f_subject").innerHTML=opt(c.subjects||[]);};
}
function marksForm(e){
  const st=sortBy(D.students.filter(s=>s.classId===e.classId&&active(s)),s=>s.first);
  modal({title:`${e.name} · ${e.subject} · ${className(e.classId)}`,wide:true,saveLabel:"Save marks",body:st.length?`<p class="muted" style="margin-top:0">Out of ${e.max}. Leave blank if the student was absent.</p><div class="tbl-wrap"><table><thead><tr><th>Adm. no</th><th>Student</th><th class="num">Marks</th><th>Grade</th></tr></thead><tbody>
   ${st.map(s=>{const m=(e.marks||{})[s.id];return `<tr><td class="mono">${esc(s.admNo)}</td><td>${esc(stuName(s))}</td><td class="num"><input class="mark-inp" type="number" min="0" max="${e.max}" step="0.5" name="m_${s.id}" value="${m??""}" aria-label="Marks for ${esc(stuName(s))}" ${lock()}></td><td data-g="${s.id}">${m!==undefined&&m!==""?gradeChip(m/e.max*100):""}</td></tr>`;}).join("")}</tbody></table></div>`:`<div class="empty">No students in this class.</div>`,
   onSave:async fd=>{const marks={};for(const [k,val] of Object.entries(fd)){if(!k.startsWith("m_")||val==="")continue;const n=Number(val);if(n<0||n>e.max){toast(`Marks must be between 0 and ${e.max}.`);return false;}marks[k.slice(2)]=n;}
     return safe(()=>S.set("exams",e.id,{...e,marks}),"Marks saved");}});
  document.querySelectorAll(".mark-inp").forEach(inp=>inp.oninput=()=>{const cell=document.querySelector(`[data-g="${inp.name.slice(2)}"]`);cell.innerHTML=inp.value===""?"":gradeChip(Number(inp.value)/e.max*100);});
}
VIEWS["exam-grades"]=v=>{
  const gs=[...(settings().grades||DEFAULT_GRADES)].sort((a,b)=>b.min-a.min);
  v.innerHTML=`<div class="note">Grades apply to every branch. A student gets the highest grade whose minimum percentage they reach.</div>
  <form class="panel" id="gForm"><div class="panel-h"><h2>Grading scale</h2><button type="button" class="btn sm" id="gAdd" ${lock(false)}>+ Add grade</button></div>
  <div class="tbl-wrap"><table><thead><tr><th>Grade</th><th class="num">Minimum %</th><th>Range</th><th></th></tr></thead><tbody id="gBody">${gs.map((g,i)=>gradeRow(g,i,gs)).join("")}</tbody></table></div>
  <div class="modal-f"><button class="btn primary" type="submit" ${lock(false)}>Save grading scale</button></div></form>`;
  $("#gAdd").onclick=()=>{const tb=$("#gBody");tb.insertAdjacentHTML("beforeend",gradeRow({g:"",min:0},tb.children.length,[]));};
  $("#gBody").onclick=e=>{const b=e.target.closest("[data-gdel]");if(b)b.closest("tr").remove();};
  $("#gForm").onsubmit=e=>{e.preventDefault();const rows=[...$("#gBody").querySelectorAll("tr")].map(tr=>({g:tr.querySelector("[name=g]").value.trim(),min:Number(tr.querySelector("[name=min]").value)})).filter(r=>r.g);
    if(!rows.length){toast("Keep at least one grade.");return;}if(!rows.some(r=>r.min===0)){toast("One grade must start at 0%.");return;}
    const st=settings();safe(()=>S.set("settings","school",{...st,grades:rows}),"Grading scale saved");};
};
function gradeRow(g,i,gs){const hi=i>0&&gs[i-1]?Number(gs[i-1].min)-1:100;return `<tr><td><input class="inp small" name="g" value="${esc(g.g)}" style="width:80px" aria-label="Grade"></td><td class="num"><input class="mark-inp" name="min" type="number" min="0" max="100" value="${g.min}" aria-label="Minimum percent"></td><td class="muted">${gs.length?`${g.min}–${hi}%`:"new"}</td><td><button type="button" class="btn sm ghost" data-gdel>Remove</button></td></tr>`;}
let rcSel={cls:"",sid:""};
VIEWS["exam-reportcard"]=v=>{
  const co=classOpts(false);if(!rcSel.cls||!co.some(o=>o[0]===rcSel.cls))rcSel.cls=(co[0]||[""])[0];
  const studs=sortBy(D.students.filter(s=>s.classId===rcSel.cls&&active(s)),s=>s.first);if(!studs.some(s=>s.id===rcSel.sid))rcSel.sid=(studs[0]||{}).id||"";
  const s=byId("students",rcSel.sid);let card=`<div class="empty">Choose a class with students.</div>`;
  if(s){const ex=D.exams.filter(e=>e.classId===s.classId);const subs=[...new Set(ex.map(e=>e.subject))];const names=[...new Set(ex.map(e=>e.name))];
    const ranks=studs.map(x=>({id:x.id,a:stuAvg(x.id)})).filter(x=>x.a!==null).sort((a,b)=>b.a-a.a);const pos=ranks.findIndex(x=>x.id===s.id)+1;const avg=stuAvg(s.id),att=stuAtt(s.id);const st=settings();
    card=`<div class="card-sheet"><div class="row" style="justify-content:space-between;align-items:flex-start"><div class="row" style="align-items:center;gap:14px"><img class="doc-logo" src="${logo()}" alt=""><div><div style="font-family:var(--display);font-weight:700;font-size:19px">${esc(st.name)}</div><div class="muted">${esc(branchName(brOf(s)))} · Report card · ${esc(st.term)}, ${esc(st.session)}</div></div></div><div class="mono muted">${esc(s.admNo)}</div></div>
    <div class="tbl-wrap"><table><tbody><tr><td class="muted">Student</td><td><strong>${esc(stuName(s))}</strong></td><td class="muted">Class</td><td>${esc(className(s.classId))}</td></tr><tr><td class="muted">Guardian</td><td>${esc(s.guardian||"—")}</td><td class="muted">Attendance</td><td>${att===null?"—":att+"%"}</td></tr></tbody></table></div>
    ${subs.length?`<div class="tbl-wrap"><table><thead><tr><th>Subject</th>${names.map(n=>`<th class="num">${esc(n)}</th>`).join("")}<th class="num">Average</th><th>Grade</th></tr></thead><tbody>${subs.map(sub=>{const ps=[];const cells=names.map(n=>{const e=ex.find(x=>x.subject===sub&&x.name===n);const m=e&&e.marks?e.marks[s.id]:undefined;if(m===undefined||m==="")return `<td class="num muted">—</td>`;const p=m/e.max*100;ps.push(p);return `<td class="num mono">${m}/${e.max}</td>`;}).join("");const a=ps.length?Math.round(ps.reduce((x,y)=>x+y,0)/ps.length):null;return `<tr><td>${esc(sub)}</td>${cells}<td class="num">${a===null?"—":a+"%"}</td><td>${a===null?"":gradeChip(a)}</td></tr>`;}).join("")}</tbody></table></div>`:`<p class="muted">No exams for this class yet.</p>`}
    <div class="row" style="gap:28px"><div><div class="muted" style="font-size:12px">Overall average</div><div style="font-family:var(--display);font-size:24px;font-weight:700">${avg===null?"—":avg+"%"}</div></div><div><div class="muted" style="font-size:12px">Grade</div><div style="font-family:var(--display);font-size:24px;font-weight:700">${avg===null?"—":esc(grade(avg))}</div></div><div><div class="muted" style="font-size:12px">Position in class</div><div style="font-family:var(--display);font-size:24px;font-weight:700">${pos?`${pos} of ${ranks.length}`:"—"}</div></div><div><div class="muted" style="font-size:12px">Fee balance</div><div style="font-family:var(--display);font-size:24px;font-weight:700">${money(Math.max(0,feeDue(s)-feePaid(s.id)))}</div></div></div></div>`;}
  v.innerHTML=`<div class="panel"><div class="panel-h"><div class="row"><select class="inp small" id="rcC" aria-label="Class">${opt(co,rcSel.cls)||"<option>No classes</option>"}</select><select class="inp small" id="rcS" aria-label="Student">${opt(studs.map(x=>[x.id,stuName(x)]),rcSel.sid)}</select></div></div><div class="panel-b">${card}</div></div>`;
  const c=$("#rcC");if(c)c.onchange=e=>{rcSel.cls=e.target.value;rcSel.sid="";render();};$("#rcS").onchange=e=>{rcSel.sid=e.target.value;render();};
};

/* =================== FEES =================== */
let feeFilter={cls:"",q:""};
VIEWS["fee-collect"]=v=>{
  const studs=sortBy(B("students").filter(active).filter(s=>(!feeFilter.cls||s.classId===feeFilter.cls)&&(!feeFilter.q||(stuName(s)+" "+s.admNo).toLowerCase().includes(feeFilter.q.toLowerCase()))),s=>s.first);
  v.innerHTML=`${branchNote()}<div class="panel"><div class="panel-h"><div class="row grow"><input class="inp" style="max-width:240px" id="fQ" placeholder="Search student or admission no" value="${esc(feeFilter.q)}" aria-label="Search"><select class="inp small" id="fC" aria-label="Class"><option value="">All classes</option>${opt(classOpts(false),feeFilter.cls)}</select></div><span class="sub-t">${studs.length} students</span></div>
  ${!studs.length?`<div class="empty">No students to bill.</div>`:`<div class="tbl-wrap"><table><thead><tr><th>Adm. no</th><th>Student</th><th>Class</th><th class="num">Fees</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th><th></th></tr></thead><tbody>
  ${studs.map(s=>{const due=feeDue(s),paid=feePaid(s.id),bal=due-paid;return `<tr><td class="mono">${esc(s.admNo)}</td><td><strong>${esc(stuName(s))}</strong></td><td>${esc(className(s.classId))}</td><td class="num">${money(due)}</td><td class="num">${money(paid)}</td><td class="num">${money(Math.max(0,bal))}</td><td>${bal<=0?`<span class="chip ok">Paid</span>`:paid?`<span class="chip warn">Partial</span>`:`<span class="chip bad">Unpaid</span>`}</td><td><button class="btn sm primary" data-pay="${s.id}" ${bal<=0?"disabled":""} ${lock(true,"add")}>Collect</button></td></tr>`;}).join("")}</tbody></table></div>`}</div>`;
  $("#fQ").oninput=e=>{feeFilter.q=e.target.value;const p=e.target.selectionStart;render();const el=$("#fQ");el.focus();el.setSelectionRange(p,p);};
  $("#fC").onchange=e=>{feeFilter.cls=e.target.value;render();};
  v.querySelectorAll("[data-pay]").forEach(b=>b.onclick=()=>feeForm(b.dataset.pay));
};
function nextReceipt(){const n=D.payments.map(p=>parseInt(String(p.receipt).replace(/\D/g,""))||0);return "RC-"+String((n.length?Math.max(...n):5000)+1);}
function feeForm(sid){
  const s=byId("students",sid);const bal=Math.max(0,feeDue(s)-feePaid(s.id));const items=D.feeMaster.filter(f=>f.classId===s.classId);
  modal({title:"Collect fee · "+stuName(s),saveLabel:"Record payment",body:`<div class="form-grid">
   <div class="full note">${esc(className(s.classId))} · Fees ${money(feeDue(s))}${items.length?` (${items.map(f=>`${esc(lname(f.typeId))} ${money(f.amount)}`).join(" + ")})`:""} · Balance <strong>${money(bal)}</strong></div>
   ${fieldHTML({k:"feeType",label:"Fee type",type:"select",opts:[["","General"]].concat(L("feetype").map(t=>[t.id,t.name]))})}${fieldHTML({k:"amount",label:"Amount ("+settings().currency+")",type:"number",req:true},bal||"")}
   ${fieldHTML({k:"discount",label:"Discount",type:"number",def:0})}${fieldHTML({k:"date",label:"Payment date",type:"date",def:today()})}
   ${fieldHTML({k:"method",label:"Payment method",type:"select",opts:["Cash","EVC Plus","Zaad","Sahal","eDahab","Bank transfer"]})}${fieldHTML({k:"receipt",label:"Receipt no"},nextReceipt())}
   ${fieldHTML({k:"note",label:"Note",full:true})}</div>`,
   onSave:async fd=>{const amt=Number(fd.amount||0)+Number(fd.discount||0);if(amt<=0){toast("Enter an amount.");return false;}if(amt>bal+0.001){toast(`Amount and discount are more than the balance of ${money(bal)}.`);return false;}
     const rec={...fd,studentId:s.id,amount:amt,cash:Number(fd.amount||0),discount:Number(fd.discount||0),branchId:brOf(s)};
     const ok=await safe(()=>S.add("payments",rec),"Payment recorded");if(ok)setTimeout(()=>receipt(rec),60);return ok;}});
}
function receipt(p){
  const s=byId("students",p.studentId)||{};const st=settings();
  modal({title:"Fee receipt",branched:false,body:`<div class="receipt"><div style="text-align:center;margin-bottom:10px"><img class="doc-logo" src="${logo()}" alt="" style="margin:0 auto 6px;display:block"><div style="font-family:var(--display);font-weight:700;font-size:16px">${esc(st.name)}</div><div class="muted">${esc(branchName(brOf(s)))} · Official fee receipt · ${esc(st.session)}</div></div>
   <div class="line"><span class="muted">Receipt no</span><span class="mono">${esc(p.receipt)}</span></div><div class="line"><span class="muted">Date</span><span class="mono">${esc(p.date)}</span></div>
   <div class="line"><span class="muted">Student</span><span>${esc(stuName(s))} (${esc(s.admNo||"")})</span></div><div class="line"><span class="muted">Class</span><span>${esc(className(s.classId))}</span></div>
   <div class="line"><span class="muted">Fee type</span><span>${esc(p.feeType?lname(p.feeType):"General")}</span></div><div class="line"><span class="muted">Method</span><span>${esc(p.method)}</span></div>
   ${Number(p.discount)?`<div class="line"><span class="muted">Discount</span><span>${money(p.discount)}</span></div>`:""}
   <div class="line" style="border-top:1px solid var(--line);margin-top:6px;padding-top:8px;font-weight:600"><span>Amount paid</span><span>${money(p.cash??p.amount)}</span></div>
   <div class="line"><span class="muted">Balance after payment</span><span>${money(Math.max(0,feeDue(s)-feePaid(s.id)))}</span></div></div>`});
}
let paySel={from:"",to:"",cls:""};
VIEWS["fee-search"]=v=>{
  let list=B("payments").filter(p=>(!paySel.from||p.date>=paySel.from)&&(!paySel.to||p.date<=paySel.to)&&(!paySel.cls||(byId("students",p.studentId)||{}).classId===paySel.cls)).sort((a,b)=>String(b.date+b.receipt).localeCompare(String(a.date+a.receipt)));
  $("#topActions").innerHTML=`<button class="btn" id="expP">Export CSV</button>`;
  $("#expP").onclick=()=>exportCSV("fee-payments.csv",list.map(p=>{const s=byId("students",p.studentId)||{};return {receipt:p.receipt,date:p.date,student:stuName(s),class:className(s.classId),fee_type:p.feeType?lname(p.feeType):"General",paid:p.cash??p.amount,discount:p.discount||0,method:p.method,branch:branchName(brOf(p))};}));
  const total=list.reduce((a,p)=>a+Number(p.cash??p.amount),0);
  v.innerHTML=`<div class="panel"><div class="panel-h"><div class="row"><label class="muted" for="psF">From</label><input type="date" class="inp small" id="psF" value="${paySel.from}"><label class="muted" for="psT">To</label><input type="date" class="inp small" id="psT" value="${paySel.to}"><select class="inp small" id="psC" aria-label="Class"><option value="">All classes</option>${opt(classOpts(false),paySel.cls)}</select></div><span class="sub-t">${list.length} payments · ${money(total)}</span></div>
  ${!list.length?`<div class="empty">No payments match.</div>`:`<div class="tbl-wrap"><table><thead><tr><th>Receipt</th><th>Date</th><th>Student</th><th>Class</th><th>Fee type</th><th>Method</th><th class="num">Paid</th><th></th></tr></thead><tbody>
  ${list.map(p=>{const s=byId("students",p.studentId);return `<tr><td class="mono">${esc(p.receipt)}</td><td class="mono">${esc(p.date)}</td><td>${esc(stuName(s))}</td><td>${esc(className((s||{}).classId))}</td><td>${esc(p.feeType?lname(p.feeType):"General")}</td><td>${esc(p.method)}</td><td class="num">${money(p.cash??p.amount)}</td><td style="white-space:nowrap;text-align:right"><button class="btn sm" data-rc="${p.id}">Receipt</button> <button class="btn sm ghost" data-del="${p.id}" ${lock(true,"delete")}>Void</button></td></tr>`;}).join("")}</tbody></table></div>`}</div>`;
  $("#psF").onchange=e=>{paySel.from=e.target.value;render();};$("#psT").onchange=e=>{paySel.to=e.target.value;render();};$("#psC").onchange=e=>{paySel.cls=e.target.value;render();};
  v.querySelectorAll("[data-rc]").forEach(b=>b.onclick=()=>receipt(byId("payments",b.dataset.rc)));
  v.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>confirmDel("payment",()=>S.del("payments",b.dataset.del)));
};
let dueCls="";
VIEWS["fee-due"]=v=>{
  const list=B("students").filter(active).filter(s=>!dueCls||s.classId===dueCls).map(s=>({s,bal:feeDue(s)-feePaid(s.id)})).filter(x=>x.bal>0).sort((a,b)=>b.bal-a.bal);
  $("#topActions").innerHTML=`<button class="btn" id="expD">Export CSV</button>`;
  $("#expD").onclick=()=>exportCSV("due-fees.csv",list.map(x=>({admission_no:x.s.admNo,student:stuName(x.s),class:className(x.s.classId),guardian:x.s.guardian,phone:x.s.phone,balance:x.bal})));
  v.innerHTML=`<div class="panel"><div class="panel-h"><select class="inp small" id="dC" aria-label="Class"><option value="">All classes</option>${opt(classOpts(false),dueCls)}</select><span class="sub-t">${list.length} students · ${money(list.reduce((a,x)=>a+x.bal,0))} due</span></div>
  ${!list.length?`<div class="empty"><strong>No fees due</strong>Every student in this view has cleared their fees.</div>`:`<div class="tbl-wrap"><table><thead><tr><th>Adm. no</th><th>Student</th><th>Class</th><th>Guardian</th><th>Phone</th><th class="num">Paid</th><th class="num">Balance</th><th></th></tr></thead><tbody>${list.map(x=>`<tr><td class="mono">${esc(x.s.admNo)}</td><td><strong>${esc(stuName(x.s))}</strong></td><td>${esc(className(x.s.classId))}</td><td>${esc(x.s.guardian)}</td><td class="mono">${esc(x.s.phone)}</td><td class="num">${money(feePaid(x.s.id))}</td><td class="num" style="color:var(--bad);font-weight:600">${money(x.bal)}</td><td><button class="btn sm" data-pay="${x.s.id}" ${lock(true,"add")}>Collect</button></td></tr>`).join("")}</tbody></table></div>`}</div>`;
  $("#dC").onchange=e=>{dueCls=e.target.value;render();};
  v.querySelectorAll("[data-pay]").forEach(b=>b.onclick=()=>feeForm(b.dataset.pay));
};
VIEWS["fee-master"]=v=>crud(v,{col:"feeMaster",noun:"fee item",addLabel:"Add fee to class",intro:"Fees Master sets what each class pays per term: add one line for each fee type. A student’s total fee is the sum of their class’s lines.",
  sort:r=>sortBy(r,f=>className(f.classId)+lname(f.typeId)),
  fields:[{k:"classId",label:"Class",type:"select",req:true,opts:()=>classOpts(true)},{k:"typeId",label:"Fee type",type:"select",req:true,opts:()=>[["","— Select —"]].concat(L("feetype").map(t=>[t.id,t.name]))},{k:"amount",label:"Amount per term",type:"number",req:true},{k:"dueDate",label:"Due date",type:"date"}],
  cols:[{label:"Class",fmt:f=>`<strong>${esc(className(f.classId))}</strong>`},{label:"Fee type",fmt:f=>esc(lname(f.typeId))},{label:"Due date",fmt:f=>`<span class="mono">${esc(f.dueDate||"—")}</span>`},{label:"Amount",num:true,fmt:f=>money(f.amount)},{label:"Class total",num:true,fmt:f=>money(classFee(f.classId))}],
  validate:(b,row)=>{if(!b.classId||!b.typeId)return "Choose a class and a fee type.";if(D.feeMaster.some(f=>f.classId===b.classId&&f.typeId===b.typeId&&(!row||f.id!==row.id)))return "This class already has that fee type.";const c=byId("classes",b.classId);b.branchId=brOf(c);return null;}});
VIEWS["fee-types"]=lookupPage("feetype","fee type","Fee types are the kinds of charges, for example Tuition, Exam fee, Uniform or Transport.",r=>D.feeMaster.filter(f=>f.typeId===r.id).length);

/* =================== INCOME & EXPENSES =================== */
function txnPage(type){
  const heads=()=>[["","— Select head —"]].concat(L(type==="income"?"incomehead":"expensehead").map(h=>[h.id,h.name]));
  return v=>crud(v,{col:"txns",filter:r=>r.type===type,fixed:{type},noun:type,addLabel:type==="income"?"Add income":"Add expense",exportName:type+".csv",
    intro:type==="income"?"Money received other than student fees, such as donations, canteen sales or grants. Fee payments are counted automatically.":"Money the school spends. Salaries from Payroll are counted automatically in reports.",
    sort:r=>[...r].sort((a,b)=>String(b.date).localeCompare(String(a.date))),
    fields:[{k:"head",label:"Head",type:"select",req:true,opts:heads},{k:"name",label:"Description",req:true,ph:type==="income"?"Parents' association":"October electricity bill"},{k:"invoice",label:"Invoice / ref no"},{k:"date",label:"Date",type:"date",def:today()},{k:"amount",label:"Amount ("+settings().currency+")",type:"number",req:true},{k:"note",label:"Note",type:"textarea",full:true}],
    cols:[{k:"date",label:"Date",mono:true},{label:"Head",fmt:r=>`<span class="chip ${type==="income"?"ok":"bad"}">${esc(lname(r.head)!=="—"?lname(r.head):r.head)}</span>`},{label:"Description",fmt:r=>esc(r.name||r.note||"")},{k:"invoice",label:"Ref",mono:true},{label:"Amount",num:true,fmt:r=>money(r.amount)}],
    validate:b=>!b.head?"Choose a head.":null,
    after:(v,rows)=>{const p=v.querySelector(".panel-h .sub-t");if(p)p.textContent+=` · ${money(rows.reduce((a,r)=>a+Number(r.amount||0),0))}`;}});
}
VIEWS["inc-add"]=txnPage("income");VIEWS["exp-add"]=txnPage("expense");
VIEWS["inc-heads"]=lookupPage("incomehead","income head","Income heads group the money you receive.",r=>D.txns.filter(t=>t.head===r.id).length);
VIEWS["exp-heads"]=lookupPage("expensehead","expense head","Expense heads group what the school spends money on.",r=>D.txns.filter(t=>t.head===r.id).length);

/* =================== HUMAN RESOURCE =================== */
function nextStaff(){const n=D.staff.map(s=>parseInt(String(s.staffId).replace(/\D/g,""))||0);return "STF-"+String((n.length?Math.max(...n):100)+1);}
const salaryOf=id=>(byId("staffPay",id)||{}).salary;
const STAFF_FIELDS=()=>[{k:"staffId",label:"Staff ID",req:true,def:nextStaff()},{k:"name",label:"Full name",req:true},{k:"role",label:"Role",type:"select",opts:["Teacher","Principal","Accountant","Librarian","Receptionist","Driver","Cleaner","Security"]},{k:"department",label:"Department",type:"select",opts:()=>[["","— None —"]].concat(L("department").map(x=>[x.id,x.name]))},{k:"designation",label:"Designation",type:"select",opts:()=>[["","— None —"]].concat(L("designation").map(x=>[x.id,x.name]))},{k:"gender",label:"Gender",type:"select",opts:["Male","Female"]},{k:"phone",label:"Phone",type:"tel"},{k:"email",label:"Email",type:"email"},{k:"qualification",label:"Qualification",ph:"BSc Mathematics"},{k:"salary",label:"Basic salary",type:"number"},{k:"joined",label:"Date joined",type:"date",def:today()},{k:"status",label:"Status",type:"select",opts:["Active","Left"]}];
const STAFF_CFG=()=>({col:"staff",noun:"staff member",addLabel:"Add staff",exportName:"staff.csv",sort:r=>sortBy(r,s=>s.staffId),fields:STAFF_FIELDS(),
  load:row=>({...row,salary:salaryOf(row.id)}),
  split:b=>{const {salary,...rest}=b;return [rest,{salary:Number(salary||0)}];},
  afterSave:async(id,extra)=>{if(extra&&perm("hr","edit"))await S.set("staffPay",id,{salary:extra.salary,staffDocId:id});},
  cols:[{k:"staffId",label:"Staff ID",mono:true},{label:"Name",fmt:s=>`<strong>${esc(s.name)}</strong>`},{k:"role",label:"Role"},{label:"Department",fmt:s=>esc(s.department?lname(s.department):(s.dept||"—"))},{label:"Designation",fmt:s=>esc(lname(s.designation))},{k:"phone",label:"Phone",mono:true},{label:"Salary",num:true,fmt:s=>salaryOf(s.id)==null?"—":money(salaryOf(s.id))},{label:"Status",fmt:s=>`<span class="chip ${s.status==="Left"?"neutral":"ok"}">${esc(s.status||"Active")}</span>`}],
  validate:(b,row)=>D.staff.some(s=>s.staffId===b.staffId&&(!row||s.id!==row.id))?"That staff ID is already used.":null});
VIEWS["hr-staff"]=v=>crud(v,STAFF_CFG());
VIEWS["hr-payroll"]=v=>{
  $("#topActions").innerHTML=`<button class="btn primary" id="payAdd" ${lock(true,"add")}>+ Pay salary</button>`;$("#payAdd").onclick=()=>payForm();
  const list=B("payroll").sort((a,b)=>String(b.month).localeCompare(String(a.month)));const month=thisMonth();
  const unpaid=B("staff").filter(s=>s.status!=="Left"&&!D.payroll.some(p=>p.staffDocId===s.id&&p.month===month));
  v.innerHTML=`${branchNote()}<div class="note">${unpaid.length?`${unpaid.length} staff not yet paid for ${month}: ${unpaid.map(s=>esc(s.name)).join(", ")}.`:`Everyone has been paid for ${month}.`}</div>
  <div class="panel"><div class="panel-h"><h2>Payslips</h2><span class="sub-t">${list.length} payslips · ${money(list.reduce((a,p)=>a+Number(p.net||0),0))}</span></div>${!list.length?`<div class="empty">No payslips yet.</div>`:`<div class="tbl-wrap"><table><thead><tr><th>Month</th><th>Staff</th><th class="num">Basic</th><th class="num">Allowance</th><th class="num">Deduction</th><th class="num">Net pay</th><th>Method</th><th></th></tr></thead><tbody>
  ${list.map(p=>`<tr><td class="mono">${esc(p.month)}</td><td>${esc((byId("staff",p.staffDocId)||{}).name||"—")}</td><td class="num">${money(p.basic)}</td><td class="num">${money(p.allowance)}</td><td class="num">${money(p.deduction)}</td><td class="num" style="font-weight:600">${money(p.net)}</td><td>${esc(p.method||"Cash")}</td><td><button class="btn sm ghost" data-del="${p.id}" ${lock(true,"delete")}>Delete</button></td></tr>`).join("")}</tbody></table></div>`}</div>`;
  v.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>confirmDel("payslip",()=>S.del("payroll",b.dataset.del)));
};
function payForm(){
  const st=B("staff").filter(s=>s.status!=="Left");if(!st.length){toast("Add staff first.");return;}const s0=st[0];
  modal({title:"Pay salary",saveLabel:"Generate payslip",body:`<div class="form-grid">${fieldHTML({k:"staffDocId",label:"Staff",type:"select",full:true,opts:st.map(s=>[s.id,`${s.name} (${s.role})`])},s0.id)}${fieldHTML({k:"month",label:"Month",type:"month",def:thisMonth()})}${fieldHTML({k:"method",label:"Method",type:"select",opts:["Cash","EVC Plus","Zaad","Bank transfer"]})}
   ${fieldHTML({k:"basic",label:"Basic",type:"number"},salaryOf(s0.id)||0)}${fieldHTML({k:"allowance",label:"Allowance",type:"number",def:0})}${fieldHTML({k:"deduction",label:"Deduction",type:"number",def:0})}<div class="full note">Net pay: <strong id="netPay">${money(salaryOf(s0.id)||0)}</strong></div></div>`,
   onSave:async fd=>{const id=`${fd.staffDocId}_${fd.month}`;if(byId("payroll",id)){toast("This person is already paid for that month.");return false;}const b=Number(fd.basic||0),a=Number(fd.allowance||0),d=Number(fd.deduction||0);
     return safe(()=>S.set("payroll",id,{staffDocId:fd.staffDocId,month:fd.month,method:fd.method,basic:b,allowance:a,deduction:d,net:b+a-d}),"Payslip generated");}});
  const upd=()=>{$("#netPay").textContent=money(Number($("#f_basic").value||0)+Number($("#f_allowance").value||0)-Number($("#f_deduction").value||0));};
  ["f_basic","f_allowance","f_deduction"].forEach(i=>$("#"+i).oninput=upd);$("#f_staffDocId").onchange=e=>{$("#f_basic").value=salaryOf(e.target.value)||0;upd();};
}
VIEWS["hr-leave"]=v=>crud(v,{col:"leaves",noun:"leave request",addLabel:"Add leave request",sort:r=>[...r].sort((a,b)=>String(b.from).localeCompare(String(a.from))),
  fields:[{k:"staffDocId",label:"Staff",type:"select",req:true,full:true,opts:()=>B("staff").filter(s=>s.status!=="Left").map(s=>[s.id,s.name])},{k:"type",label:"Leave type",type:"select",opts:["Sick","Annual","Maternity","Emergency","Unpaid"]},{k:"status",label:"Status",type:"select",opts:["Pending","Approved","Rejected"]},{k:"from",label:"From",type:"date",def:today()},{k:"to",label:"To",type:"date",def:today()},{k:"reason",label:"Reason",type:"textarea",full:true}],
  cols:[{label:"Staff",fmt:l=>`<strong>${esc((byId("staff",l.staffDocId)||{}).name||"—")}</strong>`},{k:"type",label:"Type"},{k:"from",label:"From",mono:true},{k:"to",label:"To",mono:true},{label:"Days",num:true,fmt:l=>Math.max(1,Math.round((new Date(l.to)-new Date(l.from))/864e5)+1)},{label:"Status",fmt:l=>`<span class="chip ${l.status==="Approved"?"ok":l.status==="Rejected"?"bad":"warn"}">${esc(l.status||"Pending")}</span>`}],
  rowActions:l=>l.status==="Pending"?`<button class="btn sm" data-ap="${l.id}" ${lock()}>Approve</button> <button class="btn sm" data-rj="${l.id}" ${lock()}>Reject</button> `:"",
  validate:b=>b.to<b.from?"The end date is before the start date.":null,
  after:v=>{const setL=(id,status)=>{const l=byId("leaves",id);safe(()=>S.set("leaves",id,{...l,status}),"Leave "+status.toLowerCase());};
    v.querySelectorAll("[data-ap]").forEach(b=>b.onclick=()=>setL(b.dataset.ap,"Approved"));v.querySelectorAll("[data-rj]").forEach(b=>b.onclick=()=>setL(b.dataset.rj,"Rejected"));}});
VIEWS["hr-departments"]=lookupPage("department","department","Departments group staff, for example Sciences, Languages, Finance or Administration.",r=>D.staff.filter(s=>s.department===r.id).length);
VIEWS["hr-designations"]=lookupPage("designation","designation","Designations are job titles, for example Head Teacher, Senior Teacher or Accountant.",r=>D.staff.filter(s=>s.designation===r.id).length);

/* =================== COMMUNICATE =================== */
VIEWS["com-notices"]=v=>crud(v,{col:"notices",noun:"notice",addLabel:"Post notice",sort:r=>[...r].sort((a,b)=>String(b.date).localeCompare(String(a.date))),
  intro:"Notices appear on the dashboard until their expiry date.",
  fields:[{k:"title",label:"Title",req:true,full:true},{k:"message",label:"Message",type:"textarea",req:true,full:true},{k:"audience",label:"Audience",type:"select",opts:["All","Students","Parents","Staff"]},{k:"date",label:"Notice date",type:"date",def:today()},{k:"expires",label:"Expires on",type:"date"}],
  cols:[{k:"date",label:"Date",mono:true},{label:"Title",fmt:n=>`<strong>${esc(n.title)}</strong><div class="muted" style="font-size:12px">${esc(String(n.message||"").slice(0,90))}</div>`},{label:"Audience",fmt:n=>`<span class="chip info">${esc(n.audience||"All")}</span>`},{label:"Status",fmt:n=>n.expires&&n.expires<today()?`<span class="chip neutral">Expired</span>`:`<span class="chip ok">Showing</span>`}]});

/* =================== REPORTS =================== */
VIEWS["rep-student"]=v=>{
  const studs=B("students");const cl=sortBy(B("classes"),c=>c.name+c.section);
  const cnt=(f)=>studs.filter(f).length;
  v.innerHTML=`<div class="panel"><div class="panel-h"><h2>Students by class</h2><span class="sub-t">${cnt(active)} active · ${studs.length-cnt(active)} disabled</span></div>
  ${!cl.length?`<div class="empty">No classes.</div>`:`<div class="tbl-wrap"><table><thead><tr><th>Class</th>${CUR==="all"?"<th>Branch</th>":""}<th class="num">Male</th><th class="num">Female</th><th class="num">Active</th><th class="num">Disabled</th></tr></thead><tbody>${cl.map(c=>`<tr><td><strong>${esc(className(c.id))}</strong></td>${CUR==="all"?`<td>${esc(branchName(brOf(c)))}</td>`:""}<td class="num">${cnt(s=>s.classId===c.id&&active(s)&&s.gender==="Male")}</td><td class="num">${cnt(s=>s.classId===c.id&&active(s)&&s.gender==="Female")}</td><td class="num">${cnt(s=>s.classId===c.id&&active(s))}</td><td class="num">${cnt(s=>s.classId===c.id&&!active(s))}</td></tr>`).join("")}</tbody></table></div>`}</div>
  <div class="grid2"><div class="panel"><div class="panel-h"><h2>By category</h2></div><div class="panel-b">${groupBars(studs.filter(active),s=>s.category?lname(s.category):"No category")}</div></div>
  <div class="panel"><div class="panel-h"><h2>By house</h2></div><div class="panel-b">${groupBars(studs.filter(active),s=>s.house?lname(s.house):"No house")}</div></div></div>`;
};
function groupBars(list,key){const g={};list.forEach(x=>{const k=key(x);g[k]=(g[k]||0)+1;});const e=Object.entries(g).sort((a,b)=>b[1]-a[1]);if(!e.length)return `<div class="muted">No data.</div>`;const max=Math.max(...e.map(x=>x[1]));
  return e.map(([k,n])=>`<div class="bar-row"><span>${esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${n/max*100}%"></div></div><span class="num mono">${n}</span></div>`).join("");}
VIEWS["rep-attendance"]=v=>{
  const rows=sortBy(B("classes"),c=>c.name+c.section).map(c=>[className(c.id),attRate(D.attendance.filter(a=>a.classId===c.id))]);
  const low=B("students").filter(active).map(s=>({s,r:stuAtt(s.id)})).filter(x=>x.r!==null&&x.r<75).sort((a,b)=>a.r-b.r);
  v.innerHTML=`<div class="grid2"><div class="panel"><div class="panel-h"><h2>Attendance rate by class</h2></div><div class="panel-b">${rows.map(([n,r])=>`<div class="bar-row"><span>${esc(n)}</span><div class="bar-track"><div class="bar-fill ${r>=85?"ok":r!==null&&r<70?"bad":""}" style="width:${r||0}%"></div></div><span class="num mono">${r===null?"—":r+"%"}</span></div>`).join("")||`<p class="muted">No classes.</p>`}</div></div>
  <div class="panel"><div class="panel-h"><h2>Students below 75%</h2><span class="sub-t">${low.length} students</span></div>${low.length?`<div class="tbl-wrap"><table><thead><tr><th>Student</th><th>Class</th><th>Guardian phone</th><th class="num">Rate</th></tr></thead><tbody>${low.map(x=>`<tr><td>${esc(stuName(x.s))}</td><td>${esc(className(x.s.classId))}</td><td class="mono">${esc(x.s.phone)}</td><td class="num"><span class="chip bad">${x.r}%</span></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">Every student with records is at 75% or above.</div>`}</div></div>`;
};
VIEWS["rep-exam"]=v=>{
  const rows=[];B("exams").forEach(e=>{const ms=Object.values(e.marks||{}).filter(x=>x!==""&&x!==undefined).map(Number);if(!ms.length)return;const pct=ms.map(m=>m/e.max*100);rows.push({e,avg:Math.round(pct.reduce((a,b)=>a+b,0)/pct.length),top:Math.round(Math.max(...pct)),pass:Math.round(pct.filter(p=>p>=50).length/pct.length*100)});});
  const ranks=B("students").filter(active).map(s=>({s,avg:stuAvg(s.id)})).filter(r=>r.avg!==null).sort((a,b)=>b.avg-a.avg).slice(0,10);
  v.innerHTML=`<div class="grid2"><div class="panel"><div class="panel-h"><h2>Exam results</h2></div>${rows.length?`<div class="tbl-wrap"><table><thead><tr><th>Exam</th><th>Class</th><th class="num">Avg</th><th class="num">Top</th><th class="num">Pass</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.e.name)} · ${esc(r.e.subject)}</td><td>${esc(className(r.e.classId))}</td><td class="num">${r.avg}%</td><td class="num">${r.top}%</td><td class="num">${r.pass}%</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">No marks entered yet.</div>`}</div>
  <div class="panel"><div class="panel-h"><h2>Top 10 students</h2></div>${ranks.length?`<div class="tbl-wrap"><table><thead><tr><th class="num">#</th><th>Student</th><th>Class</th><th class="num">Average</th><th>Grade</th></tr></thead><tbody>${ranks.map((r,i)=>`<tr><td class="num mono">${i+1}</td><td>${esc(stuName(r.s))}</td><td>${esc(className(r.s.classId))}</td><td class="num">${r.avg}%</td><td>${gradeChip(r.avg)}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">No ranked students yet.</div>`}</div></div>`;
};
VIEWS["rep-finance"]=v=>{
  const months={};const add=(m,k,x)=>{if(!m)return;months[m]=months[m]||{inc:0,exp:0};months[m][k]+=Number(x||0);};
  B("payments").forEach(p=>add(String(p.date).slice(0,7),"inc",p.cash??p.amount));B("txns").forEach(t=>add(String(t.date).slice(0,7),t.type==="income"?"inc":"exp",t.amount));B("payroll").forEach(p=>add(p.month,"exp",p.net));
  const ks=Object.keys(months).sort();
  const heads={};B("txns").filter(t=>t.type==="expense").forEach(t=>{const k=lname(t.head)!=="—"?lname(t.head):t.head;heads[k]=(heads[k]||0)+Number(t.amount);});heads["Salaries"]=B("payroll").reduce((a,p)=>a+Number(p.net),0);
  const hk=Object.entries(heads).filter(h=>h[1]>0).sort((a,b)=>b[1]-a[1]);const hmax=Math.max(1,...hk.map(h=>h[1]));
  const ti=ks.reduce((a,k)=>a+months[k].inc,0),te=ks.reduce((a,k)=>a+months[k].exp,0);
  v.innerHTML=`<div class="panel"><div class="panel-h"><h2>Income vs expenses</h2><span class="sub-t">Last 6 months</span></div><div class="panel-b chart">${incomeChart()}</div></div>
  <div class="grid2"><div class="panel"><div class="panel-h"><h2>Monthly statement</h2><span class="sub-t">Net ${money(ti-te)}</span></div>${ks.length?`<div class="tbl-wrap"><table><thead><tr><th>Month</th><th class="num">Income</th><th class="num">Expenses</th><th class="num">Net</th></tr></thead><tbody>${ks.reverse().map(k=>`<tr><td class="mono">${k}</td><td class="num">${money(months[k].inc)}</td><td class="num">${money(months[k].exp)}</td><td class="num" style="color:${months[k].inc-months[k].exp>=0?"var(--ok)":"var(--bad)"}">${money(months[k].inc-months[k].exp)}</td></tr>`).join("")}<tr><td><strong>Total</strong></td><td class="num"><strong>${money(ti)}</strong></td><td class="num"><strong>${money(te)}</strong></td><td class="num"><strong>${money(ti-te)}</strong></td></tr></tbody></table></div>`:`<div class="empty">No money recorded yet.</div>`}</div>
  <div class="panel"><div class="panel-h"><h2>Spending by head</h2></div><div class="panel-b">${hk.length?hk.map(([h,x])=>`<div class="bar-row"><span>${esc(h)}</span><div class="bar-track"><div class="bar-fill" style="width:${x/hmax*100}%"></div></div><span class="num mono">${money(x)}</span></div>`).join(""):`<p class="muted">No spending recorded yet.</p>`}</div></div></div>`;
};
VIEWS["rep-defaulters"]=v=>{dueCls="";VIEWS["fee-due"](v);};

/* =================== SYSTEM SETTINGS =================== */
VIEWS["sys-general"]=v=>{
  const st=settings();const counts=COLS.filter(c=>c!=="settings"&&c!=="staffPay").map(c=>`<tr><td>${c}</td><td class="num mono">${D[c].length}</td></tr>`).join("");
  v.innerHTML=`<div class="grid2">
  <div class="panel"><div class="panel-h"><h2>School profile</h2></div><form class="panel-b" id="setForm"><div class="form-grid">
   ${fieldHTML({k:"name",label:"School name",req:true,full:true},st.name)}${fieldHTML({k:"session",label:"Academic session"},st.session)}${fieldHTML({k:"term",label:"Current term",type:"select",opts:["Term 1","Term 2","Term 3"]},st.term)}
   ${fieldHTML({k:"currency",label:"Currency symbol",type:"select",opts:[["$","$ (US dollar)"],["Sh ","Sh (Somali shilling)"],["KSh ","KSh (Kenyan shilling)"]]},st.currency)}${fieldHTML({k:"phone",label:"School phone",type:"tel"},st.phone)}
   ${fieldHTML({k:"email",label:"School email",type:"email"},st.email)}${fieldHTML({k:"address",label:"Address"},st.address)}
   <div class="field full"><label for="logoFile">School logo</label><div class="row"><img class="logo-prev" id="logoPrev" src="${logo()}" alt="Current logo"><div style="display:flex;flex-direction:column;gap:6px"><input type="file" id="logoFile" accept="image/*" ${lock(false)}><span class="muted" style="font-size:12px">PNG or JPG. It is resized to fit the sidebar, dashboard, receipts and report cards.</span>${st.logo?`<button type="button" class="btn sm" id="logoReset" ${lock(false)}>Use the original logo</button>`:""}</div></div></div>
   <div class="full"><button class="btn primary" type="submit" ${lock(false)}>Save settings</button></div></div></form></div>
  <div class="panel"><div class="panel-h"><h2>Records in this school</h2><span class="chip ok">Live, secured database</span></div>
   <div class="panel-b" style="display:flex;flex-direction:column;gap:12px"><p class="muted" style="margin:0">Every change is checked by the server against the person's role, branch and the school's plan, and is written to the audit log.</p>
   <div class="tbl-wrap" style="max-height:260px;overflow-y:auto"><table><thead><tr><th>Collection</th><th class="num">Records you can see</th></tr></thead><tbody>${counts}</tbody></table></div>
   <div class="row"><button class="btn" id="sample" ${lock(false,"add")}>Load sample data</button><button class="btn danger" id="wipe" ${lock(false,"delete")}>Erase school records</button></div>
   <p class="muted" style="margin:0;font-size:12px">Sample data is fictional, for training and demonstrations. Erasing keeps settings, users, roles and the audit log.</p></div></div></div>`;
  let newLogo=null;
  $("#logoFile").onchange=e=>{const f=e.target.files[0];if(!f)return;const img=new Image();const r=new FileReader();
    r.onload=()=>{img.onload=()=>{const c=document.createElement("canvas");const S2=256;c.width=S2;c.height=S2;const k=Math.min(S2/img.width,S2/img.height);const w=img.width*k,h=img.height*k;c.getContext("2d").drawImage(img,(S2-w)/2,(S2-h)/2,w,h);
      newLogo=c.toDataURL("image/webp",0.85);if(!newLogo.startsWith("data:image/webp"))newLogo=c.toDataURL("image/png");$("#logoPrev").src=newLogo;toast("Logo ready. Press Save settings to keep it.");};img.onerror=()=>toast("That file is not an image I can read.");img.src=r.result;};r.readAsDataURL(f);};
  const lr=$("#logoReset");if(lr)lr.onclick=()=>{const {logo:_l,...rest}=st;safe(()=>S.set("settings","school",rest),"Original logo restored");};
  $("#setForm").onsubmit=e=>{e.preventDefault();const fd=formData(e.target);delete fd.logoFile;const body={...st,...fd};if(newLogo)body.logo=newLogo;safe(()=>S.set("settings","school",body),"Settings saved");};
  $("#sample").onclick=()=>modal({title:"Load sample school?",branched:false,body:`<p style="margin:0">Adds fictional branches, classes, students, staff, attendance, exams, fees and notices for practice. Records with the same sample IDs are replaced.</p>`,saveLabel:"Load sample",onSave:async()=>loadSample()});
  $("#wipe").onclick=()=>confirmBox("Erase school records?","Every branch, class, student, staff record, payment and mark you can see will be deleted. Settings, users, roles and the audit log stay. This cannot be undone.","Erase records",async()=>{for(const c of COLS){if(["settings","users","roles"].includes(c))continue;for(const r of [...D[c]])await S.del(c,r.id);}},false);
};
VIEWS["sys-branches"]=v=>{
  const list=branches();
  $("#topActions").innerHTML=`<button class="btn primary" id="brAdd" ${lock(false,"add")}>+ Add branch</button>`;$("#brAdd").onclick=()=>branchForm();
  v.innerHTML=`<div class="note">Each branch (campus) keeps its own classes, students, staff, attendance, exams and money. Subjects, fee types, grades and other lists are shared. Switch branch from the top bar, or choose All branches for a combined view.</div>
  <div class="panel"><div class="panel-h"><h2>Branches</h2><span class="sub-t">${list.length} branches</span></div><div class="tbl-wrap"><table><thead><tr><th>Code</th><th>Branch</th><th>Address</th><th>Phone</th><th>Head of branch</th><th class="num">Students</th><th class="num">Staff</th><th></th></tr></thead><tbody>
  ${list.map(b=>{const n=col=>D[col].filter(r=>brOf(r)===b.id).length;return `<tr><td class="mono">${esc(b.code||"")}</td><td><strong>${esc(b.name)}</strong>${b.id===CUR?' <span class="chip ok">Current</span>':""}</td><td>${esc(b.address||"—")}</td><td class="mono">${esc(b.phone||"—")}</td><td>${esc(b.head||"—")}</td><td class="num">${D.students.filter(s=>brOf(s)===b.id&&active(s)).length}</td><td class="num">${n("staff")}</td><td style="white-space:nowrap;text-align:right"><button class="btn sm" data-sw="${b.id}">Switch</button> <button class="btn sm" data-be="${b.id}" ${lock(false)}>Edit</button> ${b.id==="main"?"":`<button class="btn sm ghost" data-bd="${b.id}" ${lock(false,"delete")}>Delete</button>`}</td></tr>`;}).join("")}</tbody></table></div></div>`;
  v.querySelectorAll("[data-sw]").forEach(b=>b.onclick=()=>{CUR=b.dataset.sw;try{localStorage.setItem("schoolhub-branch",CUR);}catch(e){}render();toast("Switched to "+branchName(CUR));});
  v.querySelectorAll("[data-be]").forEach(b=>b.onclick=()=>branchForm(branches().find(x=>x.id===b.dataset.be)));
  v.querySelectorAll("[data-bd]").forEach(b=>b.onclick=()=>{const id=b.dataset.bd;const used=[...BRANCHED].reduce((a,c)=>a+D[c].filter(r=>brOf(r)===id).length,0);if(used){toast(`This branch still holds ${used} records. Move or delete them first.`);return;}confirmDel("branch",()=>S.del("branches",id),false);});
};
function branchForm(b){
  const isNew=!b;b=b||{};
  modal({title:isNew?"Add branch":"Edit branch",branched:false,body:`<div class="form-grid">${fieldHTML({k:"name",label:"Branch name",req:true,ph:"North Campus"},b.name)}${fieldHTML({k:"code",label:"Branch code",req:true,ph:"NTH"},b.code)}${fieldHTML({k:"address",label:"Address",full:true},b.address)}${fieldHTML({k:"phone",label:"Phone",type:"tel"},b.phone)}${fieldHTML({k:"email",label:"Email",type:"email"},b.email)}${fieldHTML({k:"head",label:"Head of branch",full:true},b.head)}</div>`,
   onSave:async fd=>{const code=fd.code.trim().toUpperCase();if(branches().some(x=>(x.code||"").toUpperCase()===code&&x.id!==b.id)){toast("That branch code is already used.");return false;}
     const id=isNew?code.toLowerCase().replace(/[^a-z0-9]/g,"")||uid():b.id;if(isNew&&branches().some(x=>x.id===id)){toast("Choose a different branch code.");return false;}
     const {virtual,...rest}=b;return safe(()=>S.set("branches",id,{...rest,...fd,code}),isNew?"Branch added":"Branch updated");}});
}

