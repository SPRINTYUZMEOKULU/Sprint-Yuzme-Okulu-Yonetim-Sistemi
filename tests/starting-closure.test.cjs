const test=require("node:test"),assert=require("node:assert/strict");
const ts=require("typescript"),fs=require("node:fs");
const api={};
Function("exports",ts.transpile(fs.readFileSync("lib/enrollment/starting.ts","utf8"),{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}))(api);
const slot={id:"s",group_id:"g",branch_id:"b",weekday:4,start_time:"19:00"};
const today="2026-12-31";
const next=(slots,exceptions)=>api.nextRegisteredLesson(slots,today,today,[4,6],exceptions);
test("starting list skips both holiday closures without moving registration",()=>{
 const sat={...slot,id:"sat",weekday:6};
 assert.equal(next([slot,sat],[{lesson_date:today,schedule_id:"s"},{lesson_date:"2027-01-02",branch_id:"b"}]).date,"2027-01-07");
});
test("a schedule closure does not cancel a sibling session or another branch",()=>{
 const later={...slot,id:"second",start_time:"20:00"};
 assert.equal(next([slot,later],[{lesson_date:today,schedule_id:"s",group_id:"g",branch_id:"b"}]).scheduleId,"second");
 assert.equal(next([slot],[{lesson_date:today,branch_id:"other"}]).date,today);
 assert.equal(next([slot],[{lesson_date:today,group_id:"g"}]).date,"2027-01-07");
});
