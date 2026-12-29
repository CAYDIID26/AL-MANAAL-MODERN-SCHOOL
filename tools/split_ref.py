"""One-time conversion of the classroom app (ref.js) into the SaaS app modules."""
import re, sys
ref = open("tools/reference/ref.js").read().split("\n")
L = lambda a, b: "\n".join(ref[a-1:b])   # 1-based inclusive

def rep(s, old, new, count=1):
    assert old in s, "MISSING: " + old[:90]
    return s.replace(old, new, count)

# ---------------- core.js: helpers, icons, navigation, modal, crud, shell ----------------
core = L(90, 302)
core = rep(core, 'const settings=()=>Object.assign({name:"Al Manaal Modern School",',
                 'const settings=()=>Object.assign({name:(SCHOOL&&SCHOOL.name)||"Your School",')
core = rep(core, 'const lock=(branched=true,act="edit")=>(!CAN_WRITE||(branched&&needBranch())||!perm(curMod(),act))?"disabled":"";',
                 'const lock=(branched=true,act="edit")=>((branched&&needBranch())||!perm(curMod(),act))?"disabled":"";')
core = rep(core, '''  if(!DL){toast("File export is not available in this view.");return;}
  try{await DL.save({filename,data:csv});}catch(e){if(e&&e.code!=="declined")toast("Export was not saved.");}''',
'''  const blob=new Blob(["\\ufeff"+csv],{type:"text/csv;charset=utf-8"});const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download=filename;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);''')
# navigation: audit log route
core = rep(core, '["usr-users","Users"],["usr-roles","Roles & Permissions"]]', '["usr-users","Users"],["usr-roles","Roles & Permissions"],["usr-audit","Audit Log"]]')
core = rep(core, '["sys-general","General Setting"],["sys-branches","Branches"]]', '["sys-general","General Setting"],["sys-branches","Branches"],["sys-plan","Plan & Usage"]]')
# crud form: load/split/afterSave hooks
core = rep(core, '''  modal({title:(row?"Edit ":"Add ")+(cfg.noun||"record"),branched,body:`<div class="form-grid">${cfg.fields.map(f=>fieldHTML(f,row?row[f.k]:undefined)).join("")}</div>`,
   onSave:async fd=>{const body={...(row||{}),...fd,...(cfg.fixed||{})};cfg.fields.filter(f=>f.type==="number").forEach(f=>body[f.k]=Number(body[f.k]||0));
     if(cfg.validate){const msg=cfg.validate(body,row);if(msg){toast(msg);return false;}}
     return row?safe(()=>S.set(cfg.col,row.id,body),"Saved"):safe(()=>cfg.id?S.set(cfg.col,cfg.id(body),body):S.add(cfg.col,body),"Added");}});''',
'''  const shown=row&&cfg.load?cfg.load(row):row;
  modal({title:(row?"Edit ":"Add ")+(cfg.noun||"record"),branched,body:`<div class="form-grid">${cfg.fields.map(f=>fieldHTML(f,shown?shown[f.k]:undefined)).join("")}</div>`,
   onSave:async fd=>{let body={...(row||{}),...fd,...(cfg.fixed||{})};cfg.fields.filter(f=>f.type==="number").forEach(f=>body[f.k]=Number(body[f.k]||0));
     if(cfg.validate){const msg=cfg.validate(body,row);if(msg){toast(msg);return false;}}
     let extra=null;if(cfg.split)[body,extra]=cfg.split(body);
     return safe(async()=>{let id=row?row.id:(cfg.id?cfg.id(body):null);
       if(id)await S.set(cfg.col,id,body);else id=await S.add(cfg.col,body);
       if(cfg.afterSave)await cfg.afterSave(id,extra,body);},row?"Saved":"Added");}});''')
# render(): new gate, no local/practice banners
core = rep(core, '  if(MODE!=="loading"&&!gate())return;', '  if(!gate())return;')
core = re.sub(r'  \$\("#modePill"\)\.textContent=MODE==="shared".*?\n  if\(MODE==="local"\).*?\n',
              '  $("#modePill").textContent=SESSION&&SESSION.platform?"Platform support mode":"Live · "+(SCHOOL?(PLANS[SCHOOL.plan]||{}).name||"":"")+" plan";\n', core, flags=re.S)
core = rep(core, '''  if(MODE==="loading"){v.innerHTML=''', '''  if(!loaded.has("roles")||!loaded.has("settings")){v.innerHTML=''')
core = re.sub(r'  if\(MODE==="shared"&&!CAN_WRITE\)v\.insertAdjacentHTML\(.*?\n', '', core)
core = rep(core, 'document.querySelector(".branch-sel").addEventListener("click"', 'document.querySelector(".branch-sel").addEventListener("click"')
assert "MODE===\"local\"" not in core and "CAN_WRITE" not in core.replace("const CAN_WRITE","")

# ---------------- views.js ----------------
views = L(303, 878)
views = rep(views, '''  if(USER&&ids.length){try{const ps=await USER.profiles(ids);ids.forEach(id=>names[id]=(ps[id]&&ps[id].name)||"");}catch(e){}}\n''', '')
views = rep(views, '(t.by&&t.by===ME?"You":esc(names[t.by]||"A user"))', '(t.by&&t.by===ME()?"You":"A user")')
# staff: salary lives in staffPay (HR only)
staff_old = re.search(r'VIEWS\["hr-staff"\]=v=>crud\(v,\{.*?\}\);\nconst VIEWS_HRCFG=\{.*?\};', views, re.S).group(0)
staff_new = '''const salaryOf=id=>(byId("staffPay",id)||{}).salary;
const STAFF_FIELDS=()=>[{k:"staffId",label:"Staff ID",req:true,def:nextStaff()},{k:"name",label:"Full name",req:true},{k:"role",label:"Role",type:"select",opts:["Teacher","Principal","Accountant","Librarian","Receptionist","Driver","Cleaner","Security"]},{k:"department",label:"Department",type:"select",opts:()=>[["","— None —"]].concat(L("department").map(x=>[x.id,x.name]))},{k:"designation",label:"Designation",type:"select",opts:()=>[["","— None —"]].concat(L("designation").map(x=>[x.id,x.name]))},{k:"gender",label:"Gender",type:"select",opts:["Male","Female"]},{k:"phone",label:"Phone",type:"tel"},{k:"email",label:"Email",type:"email"},{k:"qualification",label:"Qualification",ph:"BSc Mathematics"},{k:"salary",label:"Basic salary",type:"number"},{k:"joined",label:"Date joined",type:"date",def:today()},{k:"status",label:"Status",type:"select",opts:["Active","Left"]}];
const STAFF_CFG=()=>({col:"staff",noun:"staff member",addLabel:"Add staff",exportName:"staff.csv",sort:r=>sortBy(r,s=>s.staffId),fields:STAFF_FIELDS(),
  load:row=>({...row,salary:salaryOf(row.id)}),
  split:b=>{const {salary,...rest}=b;return [rest,{salary:Number(salary||0)}];},
  afterSave:async(id,extra)=>{if(extra&&perm("hr","edit"))await S.set("staffPay",id,{salary:extra.salary,staffDocId:id});},
  cols:[{k:"staffId",label:"Staff ID",mono:true},{label:"Name",fmt:s=>`<strong>${esc(s.name)}</strong>`},{k:"role",label:"Role"},{label:"Department",fmt:s=>esc(s.department?lname(s.department):(s.dept||"—"))},{label:"Designation",fmt:s=>esc(lname(s.designation))},{k:"phone",label:"Phone",mono:true},{label:"Salary",num:true,fmt:s=>salaryOf(s.id)==null?"—":money(salaryOf(s.id))},{label:"Status",fmt:s=>`<span class="chip ${s.status==="Left"?"neutral":"ok"}">${esc(s.status||"Active")}</span>`}],
  validate:(b,row)=>D.staff.some(s=>s.staffId===b.staffId&&(!row||s.id!==row.id))?"That staff ID is already used.":null});
VIEWS["hr-staff"]=v=>crud(v,STAFF_CFG());'''
views = views.replace(staff_old, staff_new)
views = rep(views, '${fieldHTML({k:"basic",label:"Basic",type:"number"},s0.salary)}', '${fieldHTML({k:"basic",label:"Basic",type:"number"},salaryOf(s0.id)||0)}')
views = rep(views, '<strong id="netPay">${money(s0.salary)}</strong>', '<strong id="netPay">${money(salaryOf(s0.id)||0)}</strong>')
views = rep(views, '$("#f_basic").value=byId("staff",e.target.value).salary||0;', '$("#f_basic").value=salaryOf(e.target.value)||0;')
# settings page: no practice accounts or storage-mode card
views = rep(views, '''   ${fieldHTML({k:"showDemo",label:"Practice accounts on the login page",type:"select",opts:[["Yes","Show (for class practicals)"],["No","Hide"]]},st.showDemo||"Yes")}\n''', '')
views = re.sub(r'  <div class="panel"><div class="panel-h"><h2>Data in this system</h2>.*?</p></div></div></div>`;',
 '''  <div class="panel"><div class="panel-h"><h2>Records in this school</h2><span class="chip ok">Live, secured database</span></div>
   <div class="panel-b" style="display:flex;flex-direction:column;gap:12px"><p class="muted" style="margin:0">Every change is checked by the server against the person's role, branch and the school's plan, and is written to the audit log.</p>
   <div class="tbl-wrap" style="max-height:260px;overflow-y:auto"><table><thead><tr><th>Collection</th><th class="num">Records you can see</th></tr></thead><tbody>${counts}</tbody></table></div>
   <div class="row"><button class="btn" id="sample" ${lock(false,"add")}>Load sample data</button><button class="btn danger" id="wipe" ${lock(false,"delete")}>Erase school records</button></div>
   <p class="muted" style="margin:0;font-size:12px">Sample data is fictional, for training and demonstrations. Erasing keeps settings, users, roles and the audit log.</p></div></div></div>`;''', views, flags=re.S)
views = rep(views, 'const counts=COLS.filter(c=>c!=="settings")', 'const counts=COLS.filter(c=>c!=="settings"&&c!=="staffPay")')
views = re.sub(r'(\$\("#wipe"\)\.onclick=\(\)=>confirmBox\(")Erase all records\?",".*?","Erase everything",async\(\)=>\{for\(const c of COLS\)\{if\(c==="settings"\|\|c==="users"\|\|c==="roles"\)continue;for\(const r of \[\.\.\.D\[c\]\]\)await S\.del\(c,r\.id\);\}\},false\);',
 r'\1Erase school records?","Every branch, class, student, staff record, payment and mark you can see will be deleted. Settings, users, roles and the audit log stay. This cannot be undone.","Erase records",async()=>{for(const c of COLS){if(["settings","users","roles"].includes(c))continue;for(const r of [...D[c]])await S.del(c,r.id);}},false);', views, flags=re.S)
assert "Erase school records?" in views

# ---------------- sample.js ----------------
sample = L(879, 920)
sample = rep(sample, '    const put=(col,id,data)=>S.set(col,id,data);', '    const Q=[];const put=(col,id,data)=>{Q.push([col,id,data]);};')
sample = rep(sample, '    await ensureRoles();await seedDemoUsers();\n', '    for(const [id,,,,,b,sal] of staff)await put("staffPay",id,{salary:sal,staffDocId:id,branchId:b});\n    SEEDING=true;try{await S.setMany(Q);}finally{SEEDING=false;}\n')
sample = re.sub(r'(for\(const \[id,sid,n,r,d,b,sal\] of staff\)await put\("staff",id,\{staffId:sid,name:n,role:r,department:lk\("department",d\),designation:lk\("designation",r==="Accountant"\?"Accountant":"Teacher"\),phone:"[^"]*"\+sid\.slice\(-3\)\+"00",)salary:sal,', r'\1', sample)
assert "salary:sal,joined" not in sample, "salary still on staff"
sample = sample.replace("await put(", "put(")

open("public/js/core.js", "w").write("/* SchoolHub — helpers, navigation, forms and page shell */\n" + core + "\n")
open("public/js/views.js", "w").write("/* SchoolHub — module screens */\n" + views + "\n")
open("public/js/sample.js", "w").write("/* SchoolHub — fictional sample school for training and demos */\n" + sample + "\n")
print("ok", len(core), len(views), len(sample))
