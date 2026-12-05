const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),React=require('react'),{JSDOM}=require('jsdom');
function load(file,mocks={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8').replace(/<style jsx>/g,'<style>'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)(n=>mocks[n]||require(n),m,m.exports);return m.exports;}
test('expired package displays planned renewal, and future preview cannot consume unstarted lessons',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://example.test/yoklama'});
 Object.assign(global,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=require('react-dom/client');const router={refresh(){},replace(){}};let writes=0;
 const Component=load('app/yoklama/quick-attendance-client.tsx',{
  '@/lib/personnel/plan-colors':load('lib/personnel/plan-colors.ts'),'@/lib/dates/display':{formatDisplayDate:v=>v},'next/navigation':{useRouter:()=>router},
  '@/lib/attendance/integrity':load('lib/attendance/integrity.ts'),'@/lib/attendance/presentation':load('lib/attendance/presentation.ts'),'@/lib/attendance/roster':load('lib/attendance/roster.ts'),
  './development-report-button':{__esModule:true,default:()=>null},'./student-attendance-followup':{__esModule:true,default:()=>null},'./attendance-reminder-panel':{__esModule:true,default:()=>null},'./actions':{getAttendanceForDate:async()=>({ok:true,records:[],publishedPlan:{lane_label:"Kulvar 2"}}),saveAttendance:async()=>{writes++;return {ok:true};}},
 }).default;
 const period={student_id:'s',group_id:'g',lesson_weekdays:[3,5],start_confirmation_required:false};
 const app=createRoot(document.getElementById('root'));
 await React.act(async()=>app.render(React.createElement(Component,{coachDisplay:{a:{name:"İrem Hoca",hue:217},b:{name:"Melisa Hoca",hue:148}},baseCoachBySchedule:{fri:"a"},studentCoachBySchedule:{fri:{s:"b"}},levelNames:["Başlangıç","İleri"],viewerId:'staff',initialFollowups:{'fri:s':'note'},initialDate:'2026-10-30',initialBranchId:'b',initialTime:'20:00',branches:[{id:'b',name:'Meltem'}],groups:[{id:'g',branch_id:'b',name:'Çocuk'}],schedules:[{id:'fri',group_id:'g',branch_id:'b',weekday:5,start_time:'20:00',end_time:'21:00'},{id:'wed',group_id:'g',branch_id:'b',weekday:3,start_time:'20:00',end_time:'21:00'}],memberships:[{student_id:'s',group_id:'g',is_active:true}],students:[{id:'s',first_name:'MukhammadSalikh',status:'active',swimming_level:'İleri'}],enrollments:[{...period,id:'new',status:'scheduled',created_at:'2026-10-30',start_date:'2026-11-04',total_lessons:8,used_lessons:0},{...period,id:'old',status:'active',created_at:'2026-09-08',start_date:'2026-09-30',total_lessons:8,used_lessons:8}],compensationLessons:[]})));
 try {
   const coaches=[...document.querySelectorAll(".qaCoachBanner h2")];
   assert.deepEqual(coaches.map(coach=>coach.textContent),["Melisa Hoca"]);
   assert.equal(document.querySelector(".qaCoachCard").style.getPropertyValue("--coach-hue"),"148");
   assert.equal(document.querySelector(".qaLevel"),null);
   assert.match(document.querySelector(".qaPublishedPlan").textContent,/Kulvar 2/);
   assert.match(document.querySelector(".qaStudent").textContent,/KAYIT YENİLENDİ/);
   assert.match(document.querySelector(".qaRenewalNotice").textContent,/2026-11-04.*8 ders/);
   assert.ok([...document.querySelectorAll(".qaStatuses button")].every(button=>button.disabled));
   const counts=section=>[...document.querySelectorAll(section+" .qaCounts strong")].map(count=>Number(count.textContent));
   assert.deepEqual(counts(".qaOverview"),[0,0,1,1]);
   assert.deepEqual(counts(".qaCoachCard"),[0,0,1,1]);
   assert.equal(document.querySelector("progress").value,0);
   assert.equal(writes,0);
 } finally {
 await React.act(async()=>app.unmount());dom.window.close();
 }
});
