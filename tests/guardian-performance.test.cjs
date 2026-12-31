const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,imports={}){const m={exports:{}};const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText;new Function('require','exports','module',code)(n=>n in imports?imports[n]:require('./project-module.cjs')(file,n,imports),m.exports,m);return m.exports;}
const plan=load('lib/guardian/load-plan.ts'),presentation=load('lib/guardian/presentation.ts'),dates=load('lib/dates/display.ts');
function fixture(){
 const queries=[],rpcs=[];
 const rows={profiles:[{id:'parent',organization_id:'org',role:'guardian',is_active:true}],guardians:[{id:'canonical',organization_id:'org',auth_user_id:'parent',login_enabled:true,is_active:true}],guardian_students:[{guardian_id:'canonical',student_id:'child',portal_access:true}],students:[{id:'child',organization_id:'org',first_name:'Test',last_name:'Child',status:'active',is_deleted:false,branch_id:'branch'}],student_enrollments:[{id:'enrollment',organization_id:'org',student_id:'child',status:'active',group_id:'group',package_id:'package',start_date:'2026-10-01',total_lessons:12,used_lessons:0,package_price:1200}],training_groups:[{id:'group',organization_id:'org',branch_id:'branch'}],branches:[{id:'branch',organization_id:'org',name:'Branch'}],course_packages:[{id:'package',organization_id:'org',price:1200}],student_payments:[{id:'p1',organization_id:'org',student_id:'child',enrollment_id:'enrollment',amount:100,payment_status:'received'},{id:'p2',organization_id:'org',student_id:'child',enrollment_id:'enrollment',amount:200,payment_status:'received'},{id:'old',organization_id:'org',student_id:'child',enrollment_id:'old',amount:9999,payment_status:'received'}],attendance_records:Array.from({length:91},(_,i)=>({id:String(i),organization_id:'org',student_id:'child',enrollment_id:'enrollment',status:'present',lesson_date:'2026-10-01'})),guardian_documents:[{id:'doc',organization_id:'org',is_active:true,requires_consent:true,version:1,body:'LONG BODY'}],guardian_messages:[{id:'msg',organization_id:'org',guardian_id:'parent',student_id:'child',read_at:null}],guardian_requests:[{id:'req',organization_id:'org',guardian_id:'parent',student_id:'child',status:'new'}]};
 const db={from(table){const request={table,columns:'',options:{},filters:[],range:null};const q={select(columns,options){request.columns=columns;request.options=options||{};return q;},gte(k,v){request.filters.push(['gte',k,v]);return q;},eq(k,v){request.filters.push(['eq',k,v]);return q;},in(k,v){request.filters.push(['in',k,v]);return q;},is(k,v){request.filters.push(['eq',k,v]);return q;},or(v){request.filters.push(['or','',v]);return q;},not(k,operator,v){request.filters.push(['not',k,v]);return q;},order(){return q;},range(a,b){request.range=[a,b];return q;},limit(n){request.limit=n;return q;},maybeSingle:async()=>result(true),then(resolve,reject){return Promise.resolve(result(false)).then(resolve,reject);}};
 function result(single){queries.push(request);let data=rows[table]||[];for(const [op,k,v]of request.filters){if(k.startsWith('guardian_students.'))continue;if(op==='eq')data=data.filter(r=>r[k]===v);if(op==='or'&&table==='student_compensation_lessons'){
   const match=/^enrollment_id[.]eq[.]([^,]+),and[(]enrollment_id[.]is[.]null,status[.]eq[.]planned,lesson_date[.]gte[.]([0-9-]+)[)]$/.exec(v);
   assert.ok(match,v);
   data=data.filter(r=>r.enrollment_id===match[1]||(r.enrollment_id==null&&r.status==='planned'&&r.lesson_date>=match[2]));
 }if(op==='gte')data=data.filter(r=>r[k]>=v);if(op==='in')data=data.filter(r=>v.includes(r[k]));if(op==='not')data=data.filter(r=>!['resolved','rejected','archived'].includes(r[k]));}if(table==='students'&&request.columns.includes('guardian_students!inner')){
  const linkFilters=request.filters.filter(([,k])=>k.startsWith('guardian_students.'));
  data=data.filter(student=>rows.guardian_students.some(link=>link.student_id===student.id&&linkFilters.every(([,k,v])=>link[k.split('.')[1]]===v)));
 }const count=data.length;if(request.range)data=data.slice(request.range[0],request.range[1]+1);if(request.limit)data=data.slice(0,request.limit);return {data:request.options.head?null:single?data[0]||null:data,error:null,count};}return q;},rpc:async(name,args)=>{rpcs.push({name,args});return {data:2,error:null};}};
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.test';process.env.SUPABASE_SERVICE_ROLE_KEY='test-key';
 const data=load('lib/guardian/data.ts',{'./presentation':presentation,'./load-plan':plan,'@/lib/dates/display':dates,'@/lib/enrollment/dates':{istanbulDate:()=> '2026-11-26'},'@supabase/supabase-js':{createClient:()=>db},'@/lib/students/lesson-rights-context':{loadLessonRightsContext:async()=>({}),rightsForEnrollment:(_,enrollment)=>({used:enrollment.used_lessons,normal:10,compensation:1,total:11})}});
 return {data,queries,rpcs,rows};
}
test('Documents load five scoped queries, with no attendance, payments, schedule or balance RPC',async()=>{
 const f=fixture(),data=await f.data.getGuardianContext('parent','child','documents');assert.equal(data.documents[0].body,'LONG BODY');assert.deepEqual(f.queries.map(q=>q.table),['profiles','guardians','students','guardian_documents','guardian_consents']);assert.equal(f.rpcs.length,0);
});
test('Messages do not load enrollment histories, balances or payments',async()=>{
 const f=fixture(),data=await f.data.getGuardianContext('parent','child','messages');assert.equal(data.messages[0].id,'msg');assert.equal(f.queries.length,5);assert.ok(!f.queries.some(q=>['student_enrollments','attendance_records','student_payments','lesson_schedules'].includes(q.table)));assert.equal(f.rpcs.length,0);
});
test('Access checks stop after validating the canonical guardian and its own active child',async()=>{
 const f=fixture(),data=await f.data.getGuardianContext('parent','child','access');assert.equal(data.selected.id,'child');assert.equal(f.queries.length,3);assert.equal(f.rpcs.length,0);f.rows.guardian_students[0].portal_access=false;const disconnected=await f.data.getGuardianContext('parent','child','overview');assert.equal(disconnected.selected,null);assert.equal(f.rpcs.length,0);
});
test('Overview counts messages and requests without downloading bodies and computes only the selected enrollment',async()=>{
 const f=fixture(),data=await f.data.getGuardianContext('parent','child','overview');assert.equal(data.unreadMessageCount,1);assert.equal(data.openRequestCount,1);assert.equal(data.enrollment.lesson_rights.total,11);assert.deepEqual(f.rpcs,[{name:'scheduled_used_lessons',args:{p_enrollment_id:'enrollment'}}]);
 for(const table of ['guardian_messages','guardian_requests']){const q=f.queries.find(q=>q.table===table);assert.equal(q.options.head,true);assert.equal(q.options.count,'exact');}
 assert.ok(!f.queries.some(q=>q.table==='student_notes'||q.table==='announcements'));assert.ok(!f.queries.find(q=>q.table==='guardian_documents').columns.includes('body'));
 assert.ok(f.queries.find(q=>q.table==='attendance_records').filters.some(([op,,v])=>op==='or'&&v.includes('enrollment_id.eq.enrollment')));
});
test('Payment history pagination never changes the current package balance',async()=>{
 const f=fixture(),data=await f.data.getGuardianContext('parent','child','payments','1');const payment=load('lib/guardian/payment-summary.ts');assert.equal(data.paymentHistory.length,3);assert.equal(data.payments.length,2);assert.equal(payment.guardianPaymentSummary(data.enrollment,data.coursePackage,data.payments).debt,900);assert.equal(f.rpcs.length,0);
});
test('Attendance fetches forty records plus one lookahead and preserves access to all history pages',async()=>{
 const f=fixture(),first=await f.data.getGuardianContext('parent','child','attendance','1'),second=await f.data.getGuardianContext('parent','child','attendance','2'),last=await f.data.getGuardianContext('parent','child','attendance','3');assert.equal(first.attendance.length,40);assert.equal(first.historyHasNext,true);assert.equal(second.attendance[0].id,'40');assert.equal(last.attendance.length,11);assert.equal(last.historyHasNext,false);assert.equal(f.rpcs.length,0);assert.deepEqual(f.queries.filter(q=>q.table==='attendance_records').map(q=>q.range),[[0,40],[40,80],[80,120]]);
});
test('Pagination retains the child and preview identity, and invalid page numbers are bounded',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');const pager=load('app/veli-paneli/history-pagination.tsx',{'next/link':{default:({children,prefetch,...props})=>React.createElement('a',props,children)}});const html=renderToStaticMarkup(React.createElement(pager.default,{path:'/veli-devam',child:'child',previewGuardian:'parent',page:2,hasNext:true}));assert.ok(html.includes('child=child&amp;page=3&amp;previewGuardian=parent'));assert.ok(html.includes('child=child&amp;page=1&amp;previewGuardian=parent'));for(const value of ['-1','bad','1.5','0'])assert.equal(plan.guardianHistoryPage(value),1);assert.equal(plan.guardianHistoryPage('999999999'),10000);
});
test('Finance reads the same scoped extra obligations and tags only their audited receipts',async()=>{
 const f=fixture();f.rows.student_financial_obligations=[{id:'extra',organization_id:'org',student_id:'child',title:'Palet',amount:12000,paid_amount:100,status:'partially_paid'},{id:'foreign',organization_id:'other',student_id:'child',amount:999999,status:'open'}];
 f.rows.student_activity_logs=[{id:'audit',organization_id:'org',student_id:'child',activity_type:'financial_obligation_payment',new_value:{payment_id:'p1'}}];
 const data=await f.data.getGuardianContext('parent','child','payments');assert.equal(data.obligations.length,1);assert.equal(data.obligations[0].amount,12000);assert.equal(data.payments.find(row=>row.id==='p1').is_obligation_payment,true);assert.equal(data.payments.find(row=>row.id==='p2').is_obligation_payment,false);
 const finance=load('lib/guardian/payment-summary.ts');assert.equal(finance.guardianPaymentSummary(data.enrollment,data.coursePackage,data.payments).debt,1000);
});

test('A fresh guardian page reflects saved attendance and schedule changes for the linked child',async()=>{
 const f=fixture();
 f.rows.lesson_schedules=[{id:'slot',organization_id:'org',group_id:'group',weekday:2,start_time:'19:00',end_time:'20:00',is_active:true}];
 const first=await f.data.getGuardianContext('parent','child','attendance');
 assert.equal(first.schedules[0].start_time,'19:00');
 f.rows.lesson_schedules[0]={...f.rows.lesson_schedules[0],start_time:'18:00'};
 f.rows.attendance_records[0]={...f.rows.attendance_records[0],status:'absent',coach_note:'Güncellendi'};
 const next=await f.data.getGuardianContext('parent','child','attendance');
 assert.equal(next.schedules[0].start_time,'18:00');
 assert.equal(next.attendance[0].status,'absent');
 assert.equal(next.attendance[0].coach_note,'Güncellendi');
 f.rows.guardian_students[0].portal_access=false;
 const revoked=await f.data.getGuardianContext('parent','child','attendance');
 assert.equal(revoked.selected,null);
 assert.deepEqual(revoked.attendance,[]);
});

test('Guardian calendar shows only upcoming planned makeups for the linked child',async()=>{
 const f=fixture();
 const lesson={id:'makeup',organization_id:'org',student_id:'child',lesson_date:'2026-11-29',status:'planned',schedule:{organization_id:'org',is_active:true,start_time:'19:00',end_time:'20:00'}};
 f.rows.student_compensation_lessons=[lesson,{...lesson,id:'another-child',student_id:'another'},{...lesson,id:'old',lesson_date:'2026-11-25'},{...lesson,id:'cancelled',status:'cancelled'}];
 const data=await f.data.getGuardianContext('parent','child','attendance');
 assert.deepEqual(data.upcomingMakeups,[{...lesson,venue:undefined,venueUrl:undefined}]);
});
