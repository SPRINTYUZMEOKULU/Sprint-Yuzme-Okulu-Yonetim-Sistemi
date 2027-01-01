const {test}=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs");
function read(file){return fs.readFileSync(file,"utf8")}
function moduleFrom(file,imports={}){
  const code=require("typescript").transpileModule(read(file),{compilerOptions:{target:7,module:1}}).outputText;
  const exports={};new Function('exports','require',code)(exports,name=>imports[name]);return exports;
}
const {confirmationText}=moduleFrom("lib/registrations/confirmation.ts",{"./directions":moduleFrom("lib/registrations/directions.ts"),"../guardian/payment-summary":moduleFrom("lib/guardian/payment-summary.ts")});
const student={id:"1",student_number:"SPR-2027-000002",first_name:"Sprint Test",last_name:"Ocak Deneme",branch_id:"b",status:"active",is_active:true};
const period={id:"p",student_id:"1",status:"active",group_id:"g",package_id:"k",start_date:"2027-01-06",planned_end_date:"2027-01-29",total_lessons:8};
const rows={plans:[{student_id:"1",group_id:"g",enrollment_id:"p",selected_weekdays:[3,5]}],members:[{student_id:"1",group_id:"g"}],branches:[{id:"b",name:"Meltem Hasan Subaşı"}],groups:[{id:"g",branch_id:"b",name:"Yetişkin Grubu",course_type:"VIP Yetişkin Yüzme Kursu"}],slots:[3,5,0].map(weekday=>({weekday,group_id:"g",start_time:"21:00",end_time:"22:00"})),coaches:[],audit:[],fees:[],extra:[],payments:[],packages:[{id:"k",name:"VIP",price:5500}],consents:[]};
test("one final confirmation with all sections",()=>{
 const body=confirmationText(student,period,rows);
 for(const label of ["Kaydınız onaylandı.","06.01.2027 Çarşamba","29.01.2027 Cuma","5.500 TL","60 dk","Havuz yol tarifi","15 dakika","https://www.google.com/maps/dir/?api=1&destination=36.887373,30.666044","8 ders","Sprint yüzücü bonesi","Sprint Yüzme Okulu"])assert.ok(body.includes(label),label);
 assert.doesNotMatch(body,/maps\\?search|Antalyaspor|PROGRAMI ONAYLIYORUM|[{}]|undefined|NaN/);
});
test("do not prepare until approval, membership and plan exist",()=>{
 for(const key of ["members","plans","slots","groups","branches"])assert.equal(confirmationText(student,period,{...rows,[key]:[]}),"");
 assert.equal(confirmationText({...student,status:"pre_registration"},period,rows),"");
 assert.equal(confirmationText(student,{...period,status:"scheduled"},rows),"");
});
test("guardian, ISO Sunday, manual due date, partial payment",()=>{
 const payment={id:"a",enrollment_id:"p",amount:1500,payment_status:"received"};
 const body=confirmationText({...student,guardian_name:"Test Veli"},{...period,payment_due_date:"2027-01-15"},{...rows,plans:[{...rows.plans[0],selected_weekdays:[7]}],payments:[payment,{...payment,cancelled_at:"y"},{...payment,payment_status:"pending"},{...payment,id:"b"}],extra:[{new_value:{payment_id:"b"}}]});
 for(const value of ["Test Veli","10.01.2027 Pazar","4.000 TL","15.01.2027","Kısmi ödeme"])assert.ok(body.includes(value),value);
});
test("registration keeps consent and integrity checks, no WhatsApp gate",()=>{
 const code=read("app/kayit-tamamlama/[id]/actions.ts");
 assert.doesNotMatch(code,/!whatsappOpened/);
 for(const value of ["!consent?.rules_accepted","confirmedMembership.error","confirmedPlan.error","approvedRequest","?completed=1#whatsapp"])assert.ok(code.includes(value));
});
test("school routes and concise text",()=>{
 const {directions}=moduleFrom("lib/registrations/directions.ts");
 assert.equal(directions("Süleyman Erol Olimpik"),"https://www.google.com/maps/dir/?api=1&destination=36.87367542421872,30.722743785720525");
 assert.equal(directions("Meltem Hasan Subaşı"),"https://www.google.com/maps/dir/?api=1&destination=36.887373,30.666044");
 assert.equal(directions("Öğretmenevi Yüzme Havuzu"),"https://www.google.com/maps/dir/?api=1&destination=36.864045,30.633857");
 assert.equal(directions("Lara City Live Hotel"),"https://www.google.com/maps/dir/?api=1&destination=36.852770,30.755090");
 assert.equal(directions("Unknown"),"");
 const body=confirmationText(student,period,rows);
 assert.ok(body.length<900);
 assert.doesNotMatch(body,/maps\/search|\/s#|\p{Extended_Pictographic}/u);
});
test("only outgoing WhatsApp receives the one-use link",async()=>{
 const original=global.window;
 try{
 global.window={location:{origin:"https://example.test"}};
 let target="";
 const {openConfirmation}=moduleFrom("lib/registrations/open-confirmation.ts",{
 "@/app/veliler/registration-access":{registrationAccess:async ids=>ids.length?{ok:true,setupPath:"/s#sample",dispatchId:"event"}:{ok:false,message:"blocked"}},
 "@/lib/messaging/current-recipient":{navigateWhatsapp:(_,url)=>target=url}
 });
 await assert.rejects(openConfirmation([],"905000000000","test",null),/blocked/);
 assert.equal(target,"");
 assert.equal(await openConfirmation(["1"],"905000000000","test",null),"event");
 assert.match(new URL(target).searchParams.get("text"),/https:\/\/example.test\/s#sample/);
 }finally{global.window=original}
});

test("card and caption travel together, cancellation does not confirm",async()=>{
 let shared, cancel=false;
 const {shareCard}=moduleFrom("lib/registrations/open-confirmation.ts",{
 "@/app/veliler/registration-access":{registrationAccess:async()=>({ok:true,setupPath:"/s#sample",dispatchId:"event"})},
 "@/lib/messaging/current-recipient":{}
 });
 const originalNav=Object.getOwnPropertyDescriptor(global,"navigator"),fetchBefore=global.fetch,win=global.window;
 try {
 global.window={location:{origin:"https://example.test"}};
 Object.defineProperty(global,"navigator",{configurable:true,value:{canShare:()=>true,share:async v=>{if(cancel)throw Error("cancel");shared=v}}});
 global.fetch=async()=>new Response(fs.readFileSync("public/sprint-onay.png"),{headers:{"Content-Type":"image/png"}});
 assert.equal(await shareCard(["1"],"905000000000","test"),"event");
 assert.equal(shared.files.length,1);
 assert.equal(shared.files[0].type,"image/png");
 assert.match(shared.text,/test[\s\S]+https:\/\/example.test\/s#sample/);
 cancel=true;
 await assert.rejects(shareCard(["1"],"905000000000","test"),/cancel/);
 }finally{global.fetch=fetchBefore;global.window=win;if(originalNav)Object.defineProperty(global,"navigator",originalNav);else delete global.navigator;}
});
