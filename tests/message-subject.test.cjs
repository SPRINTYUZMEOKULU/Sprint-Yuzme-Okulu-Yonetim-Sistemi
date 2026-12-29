const {test}=require("node:test");
const assert=require("node:assert/strict");
const ts=require("typescript");
const source=require("node:fs").readFileSync(require("node:path").join(__dirname,"../lib/messaging/message-subject.ts"),"utf8");
const api={};
new Function("exports",ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText)(api);
const title="Kayıt Tamamlandı",header="*SPRİNT YÜZME OKULU | KAYIT BİLGİLENDİRMESİ*\n\n";
const subject="Meltem Şubesi – Yılbaşı Duyurusu";
const text="Sayın Test,\n*SPRİNT YÜZME OKULU*\n_"+subject+"_\n📅 *1 Ocak Cuma*";
const template=header+"*{ogrenci_adi}* öğrencimizin kaydı başarıyla tamamlanmıştır.";
test("Previously sent announcement retains salutation, markup and dates",()=>{
 assert.deepEqual(api.portalMessage(title,header+text),{title:subject,body:text});
 assert.deepEqual(api.portalMessage(title,template),{title,body:template});
});
test("Announcement replaces stale registration subject in drafts",()=>{
 for(const body of [header+text,text]) assert.deepEqual(api.draftMessage("registration",title,body,template),{title:subject,body:text});
 assert.equal(api.draftMessage("registration",title,"Yarın ders yok.",template).title,"Genel Duyuru");
 assert.equal(api.draftMessage("general","Genel Duyuru",text,"").title,subject);
});
test("Registration and unrelated templates are preserved",()=>{
 for(const body of [template,template+" 💙",header+"Kayıt belgesi"]) assert.equal(api.portalMessage(title,body).title,title);
 assert.equal(api.draftMessage("registration",title,template+" 💙",template).title,title);
 assert.equal(api.draftMessage("payment","Ödeme",text,"").title,"Ödeme");
});
