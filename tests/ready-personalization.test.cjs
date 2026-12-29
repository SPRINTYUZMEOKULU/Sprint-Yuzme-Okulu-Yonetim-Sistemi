const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const code=require('node:fs').readFileSync(require('node:path').join(__dirname,'../lib/messaging/ready-recipient.ts'),'utf8');
const mod={exports:{}};
new Function('exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(mod.exports);
const {nameOnlyMessage}=mod.exports;
const student={first_name:"cem",last_name:"kaya",phone:"05000000000"};
const parent={...student,guardian_phone:"05000000001",guardian_name:"ipek yılmaz"};
test("one shared text uses the correct contact without duplicating the child",()=>{
  const raw="Yarın ders var.";
  assert.equal(nameOnlyMessage(raw,parent),"Sayın İpek Yılmaz,\n\n"+raw);
  assert.equal(nameOnlyMessage(raw,student),"Sayın Cem Kaya,\n\n"+raw);
});
test("keep school banner and body, replace the existing salutation once",()=>{
  const title="*SPRİNT YÜZME OKULU | DUYURU*\n\n";
  for(const greeting of ["Değerli Velimiz,","Merhaba,","Sayın Ahmet Ak,","Merhaba Ayşe Kaya,"]){
    assert.equal(nameOnlyMessage(title+greeting+" Yarın ders var.",parent),title+"Sayın İpek Yılmaz,\n\nYarın ders var.");
  }
});
test("do not substitute the child or invalid name for a missing guardian",()=>{
  for(const guardian_name of ["","Cem Kaya","Bilinmiyor","1234"]){
    assert.equal(nameOnlyMessage("Duyuru",{...parent,guardian_name}),"Merhaba,\n\nDuyuru");
  }
});
