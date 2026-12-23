const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
function load(file,imports={}){
 const source=fs.readFileSync(file,'utf8');
 const js=require('node:module').stripTypeScriptTypes ?
 require('node:module').stripTypeScriptTypes(source).replace(/^import \{ (.+?) \} from "([^"]+)";/gm,'const { $1 } = require("$2");').replace(/^export (async )?function (\w+)/gm,'exports.$2 = $1function $2') :
 require('typescript').transpileModule(source,{compilerOptions:{target:7,module:1}}).outputText;
 const m={exports:{}};
 new Function('require','exports','module',js)(n=>{assert.ok(n in imports,n);return imports[n]},m.exports,m);
 return m.exports;
}
const state=load('lib/payments/document-state.ts');
const paid=load('lib/payments/paid-form.ts');
const transfer=load('lib/payments/verified-transfer.ts',{'./document-state':state});
const flow=load('app/fatura-merkezi/guvenli/progress.ts');
const id='00000000-0000-4000-8000-000000000001';
function fixture(){
 const base={organization_id:'org',student_id:'s',enrollment_id:'e'};
 const doc={...base,id,public_token:'synthetic',payment_id:'p',expected_amount:100,status:'payment_received',document_status:'not_created',customer_completed_at:null,customer_consent_at:null,document_number:null,provider_document_id:null,form_opened_at:null,expires_at:'2099-01-01'};
 const payment={...base,id:'p',amount:100,payment_method:'eft',currency:'TRY',payment_status:'received',cancelled_at:null};
 const logs=[],tables={payment_document_requests:[doc],student_payments:[payment],students:[{id:'s',organization_id:'org',guardian_phone:'905000000000'}],guardian_students:[],pre_registrations:[],message_logs:logs};
 const db={from(name){
   const rows=tables[name];assert.ok(rows,name);
   let filter=[],patch;
   const run=()=>rows.filter(r=>filter.every(f=>f(r))).map(r=>patch?Object.assign(r,patch):r);
   const q={select(){return q},eq(k,v){filter.push(r=>r[k]===v);return q},is(k,v){return q.eq(k,v)},gt(k,v){filter.push(r=>r[k]>v);return q},lte(k,v){filter.push(r=>r[k]<=v);return q},gte(k,v){filter.push(r=>r[k]>=v);return q},in(k,v){filter.push(r=>v.includes(r[k]));return q},contains(k,v){filter.push(r=>Object.keys(v).every(key=>r[k][key]===v[key]));return q},limit(){return q},update(v){patch=v;return q},async insert(v){rows.push(v);return {error:null}},then(resolve){resolve({data:run(),error:null})},async maybeSingle(){return {data:run()[0]||null,error:null}}};return q;
 }};
 const profile={id:'staff',organization_id:'org',role:'owner'};
 const imports={'@/lib/payments/document-state':state,'@/lib/payments/paid-form':paid,'@/lib/payments/verified-transfer':transfer,'@supabase/supabase-js':{createClient:()=>db},'next/cache':{revalidatePath(){}},'next/server':{NextResponse:Response},'@/lib/auth/profile':{requireProfile:async()=>profile},'@/lib/payments/document-admin':{documentAdmin:()=>db}};
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic';
 const actions=load('app/odeme-belge/[token]/actions.ts',imports);
 const share=load('app/api/secure-payment-share-confirm/route.ts',imports);
 const send=recipient=>share.POST({json:async()=>({requestId:id,recipient})});
 const form=new FormData();
 for(const [k,v] of Object.entries({recipient_type:'company',recipient_name:'Test',tax_identity_number:'0000000000',tax_office:'Test',address:'Test',city:'Antalya',district:'Test',consent:'on'}))form.set(k,v);
 const save=()=>actions.saveCustomerDocumentInfo(doc.public_token,form);
 return {doc,payment,logs,actions,send,save,form,imports,db};
}
test('personel onayı, açılış, alıcı bilgisi, ikinci yazma engeli',async()=>{
 const {doc,logs,send,save,actions}=fixture();
 assert.equal((await send('905000000001')).status,400);
 assert.equal(logs.length,0);
 for(let i=0;i<2;i++)assert.equal((await send('905000000000')).status,200);
 assert.equal(logs.length,1);
 assert.equal(logs[0].metadata.delivery_confirmation,'manual_staff_confirmation_not_provider_receipt');
 assert.equal(doc.form_opened_at,null);
 await actions.markFormOpened(doc.public_token);
 assert.ok(doc.form_opened_at);
 assert.equal((await save()).ok,true);
 assert.equal(state.hasDocumentDetails(doc),true);
 assert.equal(doc.status,'payment_received');
 assert.equal(doc.payment_id,'p');
 assert.equal((await save()).ok,false);
 assert.equal(flow.progress({...doc,paid:true,complete:true}).share,false);
});
test('nakit, tutar farkı, iptal, süresi dolan form ve eksik onay engellenir',async()=>{
 for(const change of [x=>x.payment.payment_method='cash',x=>x.payment.amount=99,x=>x.payment.cancelled_at='2026-01-01',x=>x.doc.expires_at='2020-01-01',x=>x.form.delete('consent')]){
 const x=fixture();change(x);assert.equal((await x.save()).ok,false);assert.equal(x.doc.customer_completed_at,null);
 }
});

test('süresi dolan tahsilatta tek yenileme ve çelişkili kayıt engeli',async()=>{
 const {doc,imports}=fixture();
 doc.expires_at='2020-01-01';
 const row={...doc,paid:true,complete:false};
 const renew=load('app/fatura-merkezi/guvenli/paid-request.ts',{...imports,'./data':{paymentForms:async()=>[row]},'./progress':flow,'next/navigation':{redirect:url=>{throw Error(url)}}});
 const form=new FormData();form.set('requestId',id);
 row.mismatch='nakit';
 await assert.rejects(renew.renewExpiredForm(form),/kontrol=1/);
 assert.equal(doc.public_token,'synthetic');
 row.mismatch='';row.sentAt='2020-01-01';
 await assert.rejects(renew.renewExpiredForm(form),/odeme-bilgileri/);
 assert.notEqual(doc.public_token,'synthetic');
 assert.ok(Math.abs(Date.parse(doc.expires_at)-Date.now()-30*86400000)<5000);
 const first=doc.public_token;
 await assert.rejects(renew.renewExpiredForm(form),/kontrol=1/);
 assert.equal(doc.public_token,first);
 assert.equal(doc.payment_id,'p');
});

test('Ödeme öncesinde alıcı bilgileri ikinci kez yazılamaz',async()=>{
 const {doc,save,form}=fixture();
 Object.assign(doc,{status:'waiting_customer',payment_id:null});
 assert.equal((await save()).ok,true);
 assert.equal(doc.status,'waiting_payment');
 form.set('recipient_name','İkinci');
 assert.equal((await save()).ok,false);
 assert.equal(doc.recipient_name,'Test');
});
test('Son gün uyarısı yalnız açık ve paylaşılabilir formlarda görünür',()=>{
 const {doc}=fixture(),now=Date.now();
 const check=(remaining,patch={})=>flow.progress({...doc,paid:true,complete:false,expires_at:new Date(now+remaining).toISOString(),...patch},now).endingSoon;
 assert.equal(check(86400001),false);
 assert.equal(check(86400000),true);
 assert.equal(check(1),true);
 assert.equal(check(0),false);
 assert.equal(check(1000,{complete:true}),false);
});
