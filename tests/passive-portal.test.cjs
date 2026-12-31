const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs');
function load(path,imports){
 const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{fileName:path,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={};new Function('exports','require',code)(out,k=>imports[k]||require(k));return out;
}
const lib=load('lib/guardian/passive.ts',{'@supabase/supabase-js':{}});
const active={id:'a',status:'active'},passive={id:'p',status:'passive'};
test('mixed household defaults to active; explicit passive selection does not substitute sibling',()=>{
 assert.equal(lib.choosePassive([passive,active]),null);
 assert.equal(lib.choosePassive([passive,active],'p'),passive);
 assert.equal(lib.choosePassive([passive],'other'),null);
 assert.equal(lib.choosePassive([passive]),passive);
 assert.equal(lib.choosePassive([active],'a'),null);
});
test('reactivation restores normal selection',()=>assert.equal(lib.choosePassive([{...passive,status:'active'}],'p'),null));
test('one request ID per authenticated renewal cycle',()=>{
 const id=lib.renewalId('org','user','p','');
 assert.equal(id,lib.renewalId('org','user','p',''));
 assert.notEqual(id,lib.renewalId('org','user','p','closed'));
 assert.notEqual(id,lib.renewalId('org','other','p',''));
});
async function submit(child,last,base_role='guardian'){
 const writes=[];
 const query={eq(){return query},limit:async()=>({data:last?[last]:[]})};
 const actions=load('app/veli-paneli/passive-action.ts',{
 'next/navigation':{redirect:path=>{throw Error(path)}},'next/cache':{revalidatePath(){}},
 '@/lib/auth/profile':{requireProfile:async()=>({id:'user',organization_id:'org',base_role})},
 '@/lib/guardian/passive':{...lib,directory:async()=>[passive,active],renewals:()=>query,portalDb:()=>({from:table=>({insert:async row=>{writes.push({table,row});return {error:null}}})})}
 });
 const f=new FormData();f.set('child',child);f.set('guardian_id','other');
 await assert.rejects(actions.requestRenewal(f),/veli-paneli/);
 return writes;
}
test('unauthorized child, active child and staff cannot submit',async()=>{
 for(const c of ['other','a',''])assert.equal((await submit(c)).length,0);
 assert.equal((await submit('p',null,'admin')).length,0);
});
test('open request prevents duplicate',async()=>{for(const status of lib.waiting)assert.equal((await submit('p',{status})).length,0)});
test('only a renewal request is created and the signed-in owner is used',async()=>{
 const writes=await submit('p');assert.equal(writes.length,1);
 const {table,row}=writes[0];assert.equal(table,'guardian_requests');assert.equal(row.guardian_id,'user');assert.equal(row.student_id,'p');assert.equal(row.organization_id,'org');assert.equal(row.status,'new');assert.match(row.request_number,/^VTL-R-/);
});
test('passive-only staff card replaces password action with WhatsApp notice',()=>{
 const panel=load('app/veliler/guardian-portal-actions.tsx',{'@/lib/guardian/portal-recipient':{normalizePortalPhone:()=>'+905000000000'},'./portal-credential-manager':{default:()=> 'share password'}}).default;
 const render=props=>require('react-dom/server').renderToStaticMarkup(panel({guardianProfileId:'user',hasGuardianRow:true,enabled:true,passive:true,linkedCount:0,accessible:false,...props}));
 const html=render({});
 assert.match(html,/Pasif kayıt bilgilendirmesi gönder/);assert.doesNotMatch(html,/share password/);
 assert.equal(render({linkedCount:1,accessible:true}),'share password');
});
test('read-only preview, open application and history render without exposing course records',async()=>{
 const {renderToStaticMarkup}=require('react-dom/server');
 const student={...passive,first_name:'Deniz',last_name:'Kaya'};
 const filters=[];
 const history={eq(k,v){filters.push([k,v]);return this},order(){return this},range:async()=>({data:[{id:'req',subject:'Program değişikliği',guardian_response:'Yanıt metni',created_at:'2026-12-26',status:'answered'}]})};
 let pending=false;
 const current={eq(){return this},in(){return this},limit:async()=>({data:pending?[{}]:[]})};
 const component=load('app/veli-paneli/passive-panel.tsx',{
 'next/link':{default:'a'},'@/app/ogrenciler/[id]/pending-submit-button':{default:({children})=>children},
 './passive-action':{requestRenewal:async()=>{}},'./passive.module.css':{default:{}},
 '@/lib/guardian/passive':{...lib,portalDb:()=>({from:table=>{assert.equal(table,'guardian_requests');return {select:()=>history}}}),renewals:()=>current}
 }).default;
 const render=async preview=>renderToStaticMarkup(await component({student,org:'org',user:'user',childrenList:[student],preview}));
 const html=await render();
 assert.deepEqual(filters,[['organization_id','org'],['guardian_id','user'],['student_id','p']]);
 assert.match(html,/Kayıt yenileme talebi oluştur/);assert.match(html,/Yanıt metni/);assert.match(html,/wa.me\/905518968319/);
 assert.doesNotMatch(await render('user'),/<form/);
 pending=true;
 assert.match(await render(),/Yenileme talebiniz alındı/);
});
