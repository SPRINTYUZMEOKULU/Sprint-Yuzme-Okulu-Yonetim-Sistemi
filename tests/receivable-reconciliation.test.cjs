const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const api={};
new Function("exports",ts.transpile(fs.readFileSync("app/odemeler/reconcile.ts","utf8"),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}))(api);
const active={id:"1",status:"active",enrollment_id:"a",first_name:"Test",last_name:"",remaining_payment:45.25};
const row={student_id:"1",status:"open",enrollment_id:"a",amount:50.25,paid_amount:5,obligation_type:"installment"};
test("Aynı dönem bakiyesi iki kez eklenmez, diğer dönem ve ek borç ayrılır",()=>{
 const r=api.reconcile([active],[row,{...row,enrollment_id:"b"},{...row,obligation_type:"other",status:"partially_paid"}]);
 assert.deepEqual([r.current,r.balance,r.other,r.extra,r.ledger,r.differences.length],[4525,4525,4525,4525,13575,0]);
});
test("Eksik taksit işaretlenir, pasif öğrenci ve kapalı borçlar dışarıda kalır",()=>{
 const r=api.reconcile([active,{...active,id:"2",status:"passive"}],[{...row,status:"paid"},{...row,status:"cancelled"},{...row,student_id:"2"}]);
 assert.deepEqual([r.ledger,r.balance,r.differences.length],[0,4525,1]);
});
test("Bağlantısız taksit mevcut dönem sayılmaz ve fazla ödeme negatif borç yaratmaz",()=>{
 const r=api.reconcile([{...active,enrollment_id:null}],[{...row,enrollment_id:null},{...row,paid_amount:100}]);
 assert.deepEqual([r.current,r.other],[0,4525]);
});
