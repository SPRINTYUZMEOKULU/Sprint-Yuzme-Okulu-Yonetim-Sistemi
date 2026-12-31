const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
function load(path) {
  const source=fs.readFileSync(path,'utf8');
  let code;
  try {const ts=require('typescript'); code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;}
  catch (error) {
    if(error.code!=='MODULE_NOT_FOUND') throw error;
    code=require('node:module').stripTypeScriptTypes(source).replace(/export (async )?function (\w+)/g,'$1function $2').replace(/export (const|let) /g,'$1 ');
    const names=[...source.matchAll(/export (?:async )?function (\w+)/g)].map(m=>m[1]);code+='\nmodule.exports={'+names.join(',')+'};';
  }
  const mod={exports:{}};new Function('module','exports',code)(mod,mod.exports);return mod.exports;
}
const {requiresStartConfirmation,chargeablePackageDebt}=load('lib/students/start-status.ts');
const {studentLessonRights}=load('lib/students/lesson-rights.ts');
const {loadStudentAttendance}=load('lib/students/attendance-summary.ts');
const {attendanceRoster}=load('lib/attendance/roster.ts');
const today='2026-12-31';
const pending={id:'e',status:'active',group_id:'g',student_id:'s',start_date:'2026-12-26',planned_end_date:'2027-01-23',start_confirmation_required:true,actual_started_at:null,lesson_weekdays:[6,0]};
test('SPR-001/002: planned, overdue pending-start or missing package never incurs new package debt',()=>{
  for (const period of [null,pending,{...pending,status:'scheduled'},{...pending,start_date:'2027-01-02'}]) assert.equal(chargeablePackageDebt(period,4000,0,today),0);
  assert.equal(requiresStartConfirmation(pending,today),true);
  assert.equal(chargeablePackageDebt({...pending,actual_started_at:'2026-12-31T10:00:00Z'},4000,500,today),3500);
  assert.equal(chargeablePackageDebt({status:'completed',start_date:'2026-11-01'},4000,500,today),3500);
});
test('SPR-003: stale counter and old reserve do not consume an unstarted renewed package',()=>{
  const rights=studentLessonRights({total:8,scheduledUsed:2,legacyCompensation:1,enrollment:pending,compensations:[{enrollment_id:'e',status:'planned'}],cancellations:[],schedules:[],today,time:'18:00'});
  assert.deepEqual(rights,{used:0,normal:8,compensation:0,total:8});
});
test('SPR-006/008: completed reservation consumes only one makeup, not another normal lesson',()=>{
 const args={total:8,scheduledUsed:3,legacyCompensation:0,enrollment:{...pending,actual_started_at:'2026-12-26'},compensations:[],cancellations:[{source_id:'a',old_value:{cancelled_lesson_date:'2026-12-26'},new_value:{compensation_mode:'reserve'}},{source_id:'b',old_value:{cancelled_lesson_date:'2026-12-27'},new_value:{compensation_mode:'reserve'}}],schedules:[{id:'a',group_id:'g',end_time:'19:00'},{id:'b',group_id:'g',end_time:'19:00'}],today,time:'18:00'};
 assert.equal(studentLessonRights(args).compensation,2);
 const normal=studentLessonRights(args).normal;
 args.cancellations[0].new_value.compensation_date='2026-12-28';
 args.compensations.push({enrollment_id:'e',status:'completed'});
 const after=studentLessonRights(args);
 assert.equal(after.compensation,1);assert.equal(after.normal,normal);
});
test('SPR-007: attendance query batches all pupils, preserves rows, and rejects partial results',async()=>{
 const ids=Array.from({length:201},(_,i)=>'s'+i);const batches=[];
 const db={from(){let selected=[];const q={select(){return q},eq(){return q},in(_,v){selected=v;batches.push(v);return q},order(){return q},async range(){return {data:selected.map(student_id=>({student_id})),error:null}}};return q}};
 const result=await loadStudentAttendance(db,'org',ids);
 assert.deepEqual(batches.map(b=>b.length),[100,100,1]);assert.equal(result.data.length,201);
 assert.deepEqual(await loadStudentAttendance(db,'org',[]),{data:[],error:null});
});
test('SPR-001/007: pending, scheduled and trial profiles cannot enter regular roster',()=>{
 const students=[{id:'s',status:'active'},{id:'trial',status:'trial_lesson'},{id:'started',status:'active'}];
 const enrollments=[pending,{...pending,id:'trial-e',student_id:'trial',start_confirmation_required:false},{...pending,id:'started-e',student_id:'started',start_confirmation_required:true,actual_started_at:'2026-12-26'}];
 const memberships=students.map(({id})=>({student_id:id,group_id:'g',is_active:true}));
 assert.deepEqual(attendanceRoster({students,enrollments,memberships,compensationLessons:[]},'g','slot','2026-12-27',7).students.map(s=>s.id),['started']);
});
test('SPR-004/005: state restored, load limit kept, existing file links are native links',()=>{
 const student=fs.readFileSync('app/ogrenciler/students-client.tsx','utf8');
 assert.match(student,/sessionStorage\.setItem\(returnKey\(\)/);assert.match(student,/useListWindow\(filteredStudents, restoredEnd\)/);
 assert.match(student,/rememberStudentList\(student\.id\)/);assert.match(student,/<Link href=\{\x60\/ogrenciler\//);
 assert.doesNotMatch(student,/onContextMenu=\{\(event\) => \{\s*if \(typeof window/);
 assert.doesNotMatch(fs.readFileSync('app/ogrenciler/layout.tsx','utf8'),/<DefaultStudentSort/);
});
test('guardian payment and reminders defer pending package, preserve advance and separate charges',()=>{
 const {guardianPaymentSummary,guardianPaymentReminder}=load('lib/guardian/payment-summary.ts');
 const advance=[{enrollment_id:'e',payment_status:'received',amount:1000}];
 const e={...pending,payment_due_date:'2026-12-29'};
 assert.deepEqual(guardianPaymentSummary(e,{price:6000},advance),{price:6000,paid:1000,debt:0,excess:0});
 assert.equal(guardianPaymentReminder(e,5000,[],null,today),null);
 assert.equal(guardianPaymentSummary({...e,actual_started_at:today,start_date:'2024-01-01'},{price:6000},advance).debt,5000);
});
test('Only matching cancellation sources are offered for the current period',()=>{
 const {periodCancellations,openReservations}=load('lib/students/lesson-rights.ts');
 const reservation=(source_id,date)=>({source_id,old_value:{cancelled_lesson_date:date},new_value:{compensation_mode:'reserve'}});
 const rows=periodCancellations({enrollment:{group_id:'team',start_date:'2026-12-19',planned_end_date:'2027-01-16'},
  schedules:[{id:'A',group_id:'team'},{id:'B',group_id:'other'}],
  cancellations:[reservation('A','2026-12-13'),reservation('A','2026-12-26'),reservation('B','2026-12-22'),reservation('A','2026-12-26')]});
 assert.deepEqual(openReservations(rows).map(r=>r.date),['2026-12-26']);
});
