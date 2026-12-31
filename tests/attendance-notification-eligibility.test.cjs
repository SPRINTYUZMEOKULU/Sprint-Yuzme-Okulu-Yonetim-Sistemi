const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(p){const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(m,m.exports,n=>load(n.slice(2)+'.ts'));return m.exports;}
const {missingAttendanceStudents}=load('lib/notifications/attendance-eligibility.ts');
const fixture=()=>({students:[{id:'a',status:'active'},{id:'b',status:'active'}],enrollments:['a','b'].map(id=>({id:'e'+id,student_id:id,group_id:'g',status:'active',lesson_weekdays:[3],start_date:'2026-10-01',total_lessons:8,used_lessons:7})),memberships:['a','b'].map(student_id=>({student_id,group_id:'g',is_active:true})),compensationLessons:[],cancellations:[]});
const schedule={id:'s',group_id:'g'};const date='2026-10-14';
test('full cancellation removes reminder; partial cancellation preserves only unaffected students',()=>{const p=fixture();p.cancellations=[{student_id:'a',source_id:'s',old_value:{cancelled_lesson_date:date}}];assert.deepEqual(missingAttendanceStudents(p,schedule,date,[]).map(s=>s.id),['b']);p.cancellations.push({student_id:'b',source_id:'s',old_value:{cancelled_lesson_date:date}});assert.deepEqual(missingAttendanceStudents(p,schedule,date,[]),[])});
test('other dates and sessions still need attendance; partial saved attendance keeps the missing student',()=>{const p=fixture();p.cancellations=[{student_id:'a',source_id:'other',old_value:{cancelled_lesson_date:date}}];assert.equal(missingAttendanceStudents(p,schedule,date,[]).length,2);assert.deepEqual(missingAttendanceStudents(p,schedule,date,[{student_id:'a',schedule_id:'s',lesson_date:date}]).map(s=>s.id),['b'])});
test('passive and pending-start students never generate reminders',()=>{const p=fixture();p.students[0].status='passive';p.enrollments[1].start_confirmation_required=true;p.enrollments[1].actual_started_at=null;assert.deepEqual(missingAttendanceStudents(p,schedule,date,[]),[])});

test('a prior-period makeup remains eligible while the renewed package awaits its future start',()=>{const p=fixture();p.enrollments[0].start_date='2026-10-22';p.enrollments[0].start_confirmation_required=true;p.compensationLessons=[{enrollment_id:'old',student_id:'a',target_group_id:'g',target_schedule_id:'s',lesson_date:date,status:'planned'}];assert.deepEqual(missingAttendanceStudents(p,schedule,date,[]).map(s=>s.id),['a','b']);p.compensationLessons[0].target_schedule_id='other';assert.deepEqual(missingAttendanceStudents(p,schedule,date,[]).map(s=>s.id),['b']);p.compensationLessons[0].target_schedule_id='s';p.students[0].status='passive';assert.deepEqual(missingAttendanceStudents(p,schedule,date,[]).map(s=>s.id),['b'])});

test('exception is scoped to a single day and schedule',()=>{
 const p=fixture();p.exceptions=[{lesson_date:date,schedule_id:'s',exception_type:'not_held'}];
 assert.equal(missingAttendanceStudents(p,schedule,date,[]).length,0);
 assert.equal(missingAttendanceStudents(p,{...schedule,id:'other'},date,[]).length,2);
});
test('separate makeup session only expects its booked students',()=>{
 const p=fixture();p.compensationLessons=[{student_id:'b',target_group_id:'g',target_schedule_id:'s',lesson_date:date,status:'planned'}];
 assert.deepEqual(missingAttendanceStudents(p,{...schedule,makeup_date:date},date,[]).map(s=>s.id),['b']);
});
