const test=require("node:test");
const assert=require("node:assert/strict");
const ts=require("typescript");
const fs=require("node:fs");
const api={};
new Function("exports",ts.transpileModule(fs.readFileSync("lib/students/card-contacts.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(api);
const s={id:"test",name:"Ada",guardianName:"Can",guardianPhone:"05000000000",phone:"+90 (500) 000 00 00"};
test("shared numbers retain both roles and guardian name",()=>{
 assert.deepEqual(api.people(s),[{name:"Can",role:"Veli ve öğrenci",number:"905000000000",message:true}]);
 assert.equal(api.display(api.dial("0090 500 000 00 00")),"0500 000 00 00");
});
test("linked guardian and student remain distinct and preserve message opt out",()=>{
 const rows=api.people({...s,phone:"5000000001"},[{phone:s.guardianPhone,name:"Can",message:false},{phone:"05000000002",name:"Elif",message:true}]);
 assert.deepEqual(rows.map(p=>[p.name,p.number,p.message]),[["Can","905000000000",false],["Elif","905000000002",true],["Ada","905000000001",true]]);
});
test("invalid contacts have no dial target",()=>{
 for(const raw of [null,"","0500 000","0 500 000 00 00#","tel:123","00000000000","+90500000000"])assert.equal(api.dial(raw),"");
 assert.equal(api.people({...s,phone:null,guardianPhone:null}).length,0);
});
test("matching a student's own number does not select the guardian",()=>{
 const rows=api.people({...s,phone:"05000000002",searchDigits:"5000000002"});
 assert.equal(rows[0].name,"Ada");
 assert.equal(rows[0].role,"Öğrenci");
});
test("matched linked guardian comes first and keeps the message restriction",()=>{
 const match={name:"Elif",phone:"05000000003",message:false};
 const rows=api.people({...s,matchedGuardian:match},[match]);
 assert.equal(rows.length,2);
 assert.equal(rows[0].name,"Elif");
 assert.equal(rows[0].message,false);
});
