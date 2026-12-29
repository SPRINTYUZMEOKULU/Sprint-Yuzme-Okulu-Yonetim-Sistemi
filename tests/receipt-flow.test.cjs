const {test}=require("node:test");
const assert=require("node:assert/strict");
const ts=require("typescript");
const fs=require("node:fs");
function load(file,imports,env={}){
 const code=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={};
 new Function("exports","require","process",code)(out,name=>imports[name],{env});
 return out;
}
function setup(fail=false){
 let state="not_sent",sends=0,queries=0;
 const rows={student_payments:{amount:"4000.00",description:"Test"},payment_document_requests:{recipient_name:"Test",tax_identity_number:"12345678901",address:"Adres",city:"Antalya",district:"Test"}};
 const db={
  from(table){return {select(){return this},eq(){return this},async single(){return {data:rows[table]}},async maybeSingle(){return {data:{payment_id:"p",issue_state:state,provider_ettn:state==="not_sent"?null:"test"}}}}},
  async rpc(name,args){
   if(name==="manager_esmm_classification")return {data:"classified"};
   if(name==="claim_live_esmm"){if(state!=="not_sent")return {error:true};state="sending";}
   if(name==="confirm_live_esmm")state="issued";
   return {};
  }
 };
 class Fake{
  async searchByEttn(){queries++;if(fail==="missing")return [];return [{DocumentNumber:"TST20260000000001"}]}
  async send(doc,reserve){await reserve();sends++;assert.equal(doc.payableAmount,"4000.00");if(fail)throw new Error("timeout");return {documentNumber:"TST20260000000001"}}
 }
 const actions=load("app/odeme-bilgileri/belgeler/live-esmm-actions.ts",{
  "node:crypto":require("node:crypto"),"next/cache":{revalidatePath(){}},
  "@/lib/auth/profile":{requireProfile:async roles=>{assert.deepEqual(roles,["owner","admin"]);return {id:"actor",organization_id:"org"}}},
  "@/lib/payments/document-admin":{documentAdmin:()=>db},
  "@/lib/invoicing/isnet-esmm-test":{IsnetEsmmLiveClient:Fake,IsnetEsmmError:class extends Error{}},
  "@/lib/invoicing/esmm-zero-deduction":load("lib/invoicing/esmm-zero-deduction.ts",{}),
  "@/lib/invoicing/retrieve-receipt":{retrieveReceipt:async()=>"arşiv"}
 },{ISNET_LIVE_ORGANIZATION_ID:"org",ISNET_LIVE_ISSUER_TAX_CODE:"1234567890"});
 return {actions,counts:()=>[sends,queries,state],run:(mode,confirm)=>actions.runLiveReceipt("id",new URLSearchParams({mode,confirm}))};
}
test("Classification requires manager confirmation and service check never sends",async()=>{
 const {actions,counts}=setup();
 assert.equal((await actions.classifyReceipt("id","p",4000,"ts",false)).ok,false);
 assert.equal((await actions.classifyReceipt("id","p",4000,"ts",true)).ok,true);
 await actions.probeReceiptService();
 assert.deepEqual(counts(),[0,1,"not_sent"]);
});
test("Explicit send only, concurrent calls cannot issue twice",async()=>{
 const {run,counts}=setup();
 await run("unknown","on");await run("send","");assert.deepEqual(counts(),[0,0,"not_sent"]);
 await Promise.all([run("send","on"),run("send","on")]);
 assert.deepEqual(counts(),[1,0,"issued"]);
});
test("Uncertain response is queried using the existing reservation",async()=>{
 const {run,counts}=setup(true);
 await run("send","on");await run("send","on");assert.deepEqual(counts(),[1,1,"issued"]);
});

test("No result keeps the reservation and never sends twice",async()=>{
 const {run,counts}=setup("missing");
 await run("send","on");await run("send","on");assert.deepEqual(counts(),[1,1,"sending"]);
 await run("search","");assert.deepEqual(counts(),[1,2,"sending"]);
});
