/* SchoolHub — fictional sample school for training and demos */
/* ---------- Sample data (fictional, loaded on request) ---------- */
async function loadSample(){
  return safe(async()=>{
    const Q=[];const put=(col,id,data)=>{Q.push([col,id,data]);};
    put("branches","main",{name:"Main Campus",code:"MAIN",address:"Hodan Road",phone:"615000100",head:"Mohamed Nur"});
    put("branches","north",{name:"North Campus",code:"NORTH",address:"Wadajir Street",phone:"615000200",head:"Sahra Abdi"});
    const LK=[["category",["General","Scholarship","Orphan","Staff child"]],["house",["Red House","Blue House","Green House"]],["reason",["Transferred","Dropped out","Graduated"]],["section",["A","B","C"]],["department",["Sciences","Languages","Mathematics","Finance","Administration"]],["designation",["Head Teacher","Senior Teacher","Teacher","Accountant"]],["feetype",["Tuition","Exam fee","Uniform"]],["incomehead",["Donation","Canteen sales","Government grant"]],["expensehead",["Electricity","Rent","Stationery","Maintenance","Internet"]]];
    for(const [k,names] of LK)for(const n of names)put("lookups",`${k}-${n.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`,{kind:k,name:n});
    const lk=(k,n)=>`${k}-${n.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`;
    const SUB=[["Mathematics","MTH","Theory"],["English","ENG","Theory"],["Somali","SOM","Theory"],["Science","SCI","Practical"],["Islamic Studies","ISL","Theory"],["Computer","ICT","Practical"]];
    for(const [n,c,t] of SUB)put("subjects","sub-"+c.toLowerCase(),{name:n,code:c,type:t});
    const subj=SUB.slice(0,5).map(s=>s[0]);
    const staff=[["st1","STF-101","Ahmed Warsame","Teacher","Sciences","main",350],["st2","STF-102","Hodan Ali","Teacher","Languages","main",330],["st3","STF-103","Fadumo Hassan","Accountant","Finance","main",300],["st4","STF-104","Abdirahman Yusuf","Teacher","Mathematics","north",340]];
    for(const [id,sid,n,r,d,b,sal] of staff)put("staff",id,{staffId:sid,name:n,role:r,department:lk("department",d),designation:lk("designation",r==="Accountant"?"Accountant":"Teacher"),phone:"6151"+sid.slice(-3)+"00",joined:"2025-09-01",status:"Active",branchId:b});
    const classes=[["c1","Form 1","A","st1","main"],["c2","Form 2","A","st2","main"],["c3","Form 1","A","st4","north"]];
    for(const [id,n,s,t,b] of classes)put("classes",id,{name:n,section:s,teacher:t,subjects:subj,branchId:b});
    const fm=[["c1",50,10],["c2",60,10],["c3",45,10]];
    for(const [c,t,e] of fm){const b=classes.find(x=>x[0]===c)[4];put("feeMaster",`fm-${c}-tuition`,{classId:c,typeId:lk("feetype","Tuition"),amount:t,branchId:b});put("feeMaster",`fm-${c}-exam`,{classId:c,typeId:lk("feetype","Exam fee"),amount:e,branchId:b});}
    const names=[["Abdi","Farah","Male","c1"],["Ayaan","Mohamed","Female","c1"],["Bashir","Ali","Male","c1"],["Deeqa","Hassan","Female","c2"],["Faisal","Omar","Male","c2"],["Hibo","Ahmed","Female","c2"],["Ilyas","Jama","Male","c3"],["Khadra","Isse","Female","c3"],["Liban","Yusuf","Male","c3"]];
    const cats=["General","General","Scholarship","General","Orphan","General","General","Scholarship","General"],houses=["Red House","Blue House","Green House"];
    for(let i=0;i<names.length;i++){const [f,l,g,c]=names[i];const b=classes.find(x=>x[0]===c)[4];put("students","s"+(i+1),{admNo:"ADM-"+(1001+i),first:f,last:l,gender:g,classId:c,guardian:l+" family",relation:"Father",father:l+" "+["Abdi","Hassan","Ali"][i%3],phone:"61500000"+(i+1),admitted:"2026-09-01",status:"Active",category:lk("category",cats[i]),house:lk("house",houses[i%3]),branchId:b});}
    const d=new Date();const days=[0,1,2,3,4].map(k=>{const x=new Date(d);x.setDate(d.getDate()-k);return x.toISOString().slice(0,10);});
    for(const [c,,,,b] of classes)for(const [j,dt] of days.entries()){const m={};names.forEach((s,i)=>{if(s[3]===c)m["s"+(i+1)]=(i+j)%6===0?"A":(i+j)%5===0?"L":"P";});put("attendance",`${c}_${dt}`,{classId:c,date:dt,marks:m,branchId:b});}
    for(const [c,,,,b] of classes)for(const sub of ["Mathematics","English"]){const m={};names.forEach((s,i)=>{if(s[3]===c)m["s"+(i+1)]=44+((i*17+sub.length*7)%52);});put("exams",`ex-${c}-${sub.toLowerCase()}`,{name:"Midterm",date:days[4],classId:c,subject:sub,max:100,marks:m,branchId:b});}
    const pays=[["s1",60],["s2",30],["s4",70],["s5",35],["s7",55],["s8",25]];let rc=5001;
    for(const [i,[sid,amt]] of pays.entries()){const st=names[Number(sid.slice(1))-1];const b=classes.find(x=>x[0]===st[3])[4];put("payments","p"+(i+1),{studentId:sid,amount:amt,cash:amt,discount:0,date:days[i%3],method:["Cash","EVC Plus","Zaad"][i%3],receipt:"RC-"+(rc++),feeType:lk("feetype","Tuition"),branchId:b});}
    const mAgo=k=>{const x=new Date(d.getFullYear(),d.getMonth()-k,12);return x.toISOString().slice(0,10);};
    put("txns","t1",{type:"income",head:lk("incomehead","Donation"),name:"Parents' association",amount:250,date:mAgo(1),branchId:"main"});
    put("txns","t2",{type:"expense",head:lk("expensehead","Electricity"),name:"Monthly bill",amount:85,date:days[0],branchId:"main"});
    put("txns","t3",{type:"expense",head:lk("expensehead","Stationery"),name:"Chalk and exam paper",amount:40,date:mAgo(1),branchId:"main"});
    put("txns","t4",{type:"expense",head:lk("expensehead","Rent"),name:"Building rent",amount:200,date:mAgo(2),branchId:"north"});
    const prev=new Date(d.getFullYear(),d.getMonth()-1,15).toISOString().slice(0,7);
    for(const [id,,,,,b,sal] of staff)put("payroll",`${id}_${prev}`,{staffDocId:id,month:prev,basic:sal,allowance:20,deduction:0,net:sal+20,method:"EVC Plus",branchId:b});
    put("leaves","l1",{staffDocId:"st2",type:"Sick",from:days[0],to:days[0],status:"Pending",branchId:"main"});
    put("notices","n1",{title:"Midterm results released",message:"Midterm marks are now available. Class teachers will share report cards with parents this week.",audience:"Parents",date:days[1],branchId:"main"});
    put("notices","n2",{title:"Staff meeting on Thursday",message:"All teaching staff meet in the main hall at 2:00 pm to plan the end-of-term exams.",audience:"Staff",date:days[0],branchId:"main"});
    put("frontoffice","fo1",{kind:"enquiry",name:"Hawa Abdullahi",phone:"615009911",classWanted:"c1",source:"Facebook",date:days[2],followup:days[0],status:"Active",branchId:"main"});
    put("frontoffice","fo2",{kind:"visitor",name:"Yasin Mohamud",purpose:"Parent meeting",meeting:"Class teacher",date:days[0],people:1,timeIn:"09:15",timeOut:"09:50",branchId:"main"});
    for(const [id,,,,,b,sal] of staff)put("staffPay",id,{salary:sal,staffDocId:id,branchId:b});
    SEEDING=true;try{await S.setMany(Q);}finally{SEEDING=false;}
  },"Sample school loaded");
}

