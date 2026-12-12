const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(n=>mocks[n]||require(n),m,m.exports);return m.exports;}
function setup(){
 const tables={students:[{id:'s',organization_id:'org',first_name:'Test',preferred_package_id:'p',preferred_group_id:'g',phone:'05051112233'}],student_enrollments:[{id:'old',organization_id:'org',student_id:'s',status:'active',package_id:'p',group_id:'g',lesson_weekdays:[3,5]}],course_packages:[{id:'p',organization_id:'org',is_active:true,lesson_count:8,name:'8 Ders',price:4000}],training_groups:[{id:'g',organization_id:'org',is_active:true,name:'Test',branch_id:'b'}],branches:[{id:'b',organization_id:'org',name:'Pool'}],lesson_schedules:[{id:'wed',organization_id:'org',group_id:'g',is_active:true,weekday:3,start_time:'20:00',end_time:'21:00'},{id:'fri',organization_id:'org',group_id:'g',is_active:true,weekday:5,start_time:'20:00',end_time:'21:00'}],student_notes:[],system_notifications:[],student_contact_logs:[],message_logs:[]};
 const writes=[];
 const client={from(table){const filters=[];let payload,single=false;const q={select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},order(){return q},limit(){return q},single(){single=true;return q},maybeSingle(){single=true;return q},insert(p){payload=p;return q},then(resolve){if(payload){
   if(table==='system_notifications')assert.ok(payload.notification_type,'required notification_type');
   if(table==='student_contact_logs'){assert.equal(payload.created_by,undefined);assert.equal(payload.metadata,undefined);assert.equal(payload.handled_by,'staff');}
   const row={...payload,id:table==='student_enrollments'?'new':'log'};tables[table].push(row);writes.push({table,payload});return Promise.resolve({data:single?row:[row],error:null}).then(resolve);
  }const rows=(tables[table]||[]).filter(r=>filters.every(f=>f(r)));return Promise.resolve({data:single?rows[0]||null:rows,error:null}).then(resolve)}};return q;},rpc:async()=>{tables.student_enrollments.find(r=>r.id==='new').status='scheduled';return {data:{ok:true,status:'scheduled'},error:null};}};
 const notifications=[];
 const route=load('app/api/student-renewals/route.ts',{
  '@/lib/notifications/publish-event':{async publishEventNotification(event){
   notifications.push(event.notification_type);
   return {error:null};
  }},
  '@/lib/messaging/settings-catalog':{loadEditedMessageBodies:async()=>({})},'@/lib/messaging/sprint-message-catalog':load('lib/messaging/sprint-message-catalog.ts'),'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status||200})}},'@/lib/students/registration-payment-hold':{registrationPaymentDue:async()=>0},'@/lib/auth/profile':{requireProfile:async()=>({id:'staff',organization_id:'org'})},'@/lib/supabase/server':{createClient:async()=>client},'@/lib/enrollment/dates':load('lib/enrollment/dates.ts'),'@/lib/enrollment/renewal-presentation':load('lib/enrollment/renewal-presentation.ts'),'@/lib/enrollment/renewal-lifecycle':load('lib/enrollment/renewal-lifecycle.ts')});
 return {tables,writes,notifications,post:()=>route.POST({json:async()=>({studentId:'s',packageId:'p',startDate:'2099-11-04'})}),get:()=>route.GET({nextUrl:new URL('https://example.test/api?studentId=s')})};
}
test('repeated renewal returns the existing period without another enrollment, payment or notification',async()=>{const s=setup();const first=await s.post();assert.equal(first.status,200);assert.equal(first.body.ok,true);assert.equal(first.body.warnings.length,0);assert.deepEqual(s.notifications,['registration_renewed']);
 const count=s.writes.length;const second=await s.post();assert.equal(second.status,409);assert.equal(second.body.alreadyScheduled,true);assert.equal(s.writes.length,count);
 assert.deepEqual(s.notifications,['registration_renewed']);
 assert.equal(s.tables.student_enrollments.length,2);assert.equal(s.tables.student_notes.length,1);assert.match(s.tables.student_notes[0].body,/Yeni kayıt yapıldı/);const get=await s.get();assert.equal(get.body.scheduledEnrollment.id,'new');assert.equal(get.body.scheduledEnrollment.total_lessons,8);});
