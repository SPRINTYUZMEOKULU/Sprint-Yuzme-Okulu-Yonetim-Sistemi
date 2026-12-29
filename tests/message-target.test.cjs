const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const code=require('node:fs').readFileSync(require('node:path').join(__dirname,'../lib/messaging/target.ts'),'utf8');
const mod={exports:{}};
new Function('exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(mod.exports);
const {bestPeriod,describePeriod,realStudent,matches,suggested}=mod.exports;
const today="2026-12-29";
const base={status:"active",start_date:"2026-12-01",planned_end_date:today,total_lessons:8,used_lessons:6};
const info=patch=>describePeriod({...base,...patch},today);
test("announcement scope and live rights differ",()=>{
 assert.equal(realStudent({first_name:"Sprint",last_name:"Portal Kontrol"}),false);
 assert.equal(matches("all",undefined),true);
 assert.equal(matches("rights",undefined),false);
 assert.equal(matches("rights",info({})),true);
 assert.equal(matches("ending",info({})),true);
 assert.equal(matches("ending",info({used_lessons:5})),false);
 for(const patch of [{used_lessons:8},{planned_end_date:"2026-12-28"},{status:"completed"}]){
  assert.equal(info(patch).kind,"ended");
  assert.equal(matches("all",info(patch)),true);
 }
});
test("future, pending and frozen periods",()=>{
 assert.equal(info({start_date:"2027-01-06"}).kind,"upcoming");
 assert.equal(info({start_confirmation_required:true}).kind,"upcoming");
 assert.equal(info({freeze_restart_pending:true}).kind,"frozen");
 assert.equal(info({freeze_start_date:"2026-12-21",freeze_resume_date:"2027-01-21"}).kind,"frozen");
 assert.equal(bestPeriod([{...base,status:"scheduled"},base],today),base);
 assert.equal(suggested("general"),"all");
 assert.equal(suggested("pool_closed"),"rights");
});
