const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
const read=file=>fs.readFileSync(file,"utf8");
const check=new Function(stripTypeScriptTypes(read("lib/payments/paid-form.ts").replace("export function","function"))+"\nreturn canCompletePaidForm")();
const paid={payment_id:"test",status:"payment_received",expires_at:new Date(Date.now()+60000).toISOString(),document_status:"not_created",customer_completed_at:null,customer_consent_at:null,document_number:null,provider_document_id:null};
test("paid form only opens for a live, incomplete, linked receipt request",()=>{
 assert.equal(check(paid),true);
 for(const patch of [{status:"cancelled"},{status:"document_pending"},{document_status:"created"},{expires_at:"invalid"},{expires_at:"2000-01-01"},{payment_id:null},{document_number:"test"},{provider_document_id:"test"},{customer_completed_at:"test"},{customer_consent_at:"test"}]) assert.equal(check({...paid,...patch}),false);
});
test("paid completion preserves payment and blocks duplicate submits",async()=>{
 const verify=new Function(stripTypeScriptTypes(
   read("lib/payments/document-state.ts").replaceAll("export ","")+"\n"+
   read("lib/payments/verified-transfer.ts").replace(/^import .*$/gm,"").replace("export async","async")
 )+"\nreturn verifiedTransfer")();
 const scope={organization_id:"org",student_id:"student",enrollment_id:"period"};
 const payment={...scope,id:"test",amount:4000,payment_status:"received",currency:"TRY",cancelled_at:null,payment_method:"eft"};
 let row={...paid,...scope,expected_amount:4000,id:"1",public_token:"demo"},writes=0;
 const db={from(table){const target=table==="student_payments"?payment:row;let match=true,change;return {select(){return this},update(v){change=v;return this},eq(k,v){match=match&&target[k]===v;return this},gt(k,v){match=match&&row[k]>v;return this},is(k,v){return this.eq(k,v)},maybeSingle(){if(!match)return {data:null};if(change){Object.assign(row,change);writes++}return {data:{...target}}}}}};
 const src=read("app/odeme-belge/[token]/actions.ts");
 const save=new Function("verifiedTransfer","admin","canCompletePaidForm","publicDocumentState","revalidatePath",stripTypeScriptTypes(src.slice(src.indexOf("function clean")).replaceAll("export async","async"))+"\nreturn saveCustomerDocumentInfo")(verify,()=>db,check,()=>"received",()=>{});
 const fd=new FormData();
 for(const [k,v] of Object.entries({recipient_type:"individual",recipient_name:"Test",tax_identity_number:"00000000000",address:"Test",city:"Test",district:"Test"}))fd.set(k,v);
 assert.equal((await save("demo",fd)).ok,false);
 fd.set("consent","on");
 for(const patch of [{cancelled_at:"2026-12-21"},{amount:2000},{student_id:"other"},{enrollment_id:"other"},{organization_id:"other"},{payment_status:"pending"}]){
   const original={...payment};
   Object.assign(payment,patch);
   assert.equal((await save("demo",fd)).ok,false);
   assert.equal(writes,0);
   Object.assign(payment,original);
 }
 assert.equal((await save("demo",fd)).ok,true);
 assert.equal(row.status,"payment_received");
 assert.equal(row.payment_id,"test");
 assert.equal((await save("demo",fd)).ok,false);
 assert.equal(writes,1);
});