const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const file=path.join(__dirname,"../app/onay-merkezi/archive-filter.ts");
function compile(){
  const ts=require("typescript");
  const out={};
  new Function("exports",ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(out);
  return out;
}
const {visibleRows}=Number(process.versions.node.split(".")[0])>=24?require(file):compile();
const rows=["İpek","Çınar","Ali"].map((first_name,i)=>({first_name,last_name:"Örnek",student_number:"50"+i,sent_at:["2026-12-30T21:00Z","2026-12-24T21:00Z","2026-12-24T20:59Z"][i]}));
const show=(q="",sort="new",days=0)=>visibleRows(rows,q,sort,days,Date.parse("2026-12-31T18:00Z")).map(r=>r.first_name);
test("İstanbul gün sınırları",()=>{assert.deepEqual(show("","new",1),["İpek"]);assert.deepEqual(show("","new",7),["İpek","Çınar"])});
test("Türkçe arama ve numara",()=>{assert.deepEqual(show("cinar ornek"),["Çınar"]);assert.deepEqual(show("İPEK"),["İpek"]);assert.deepEqual(show("502"),["Ali"]);assert.deepEqual(show("xxx"),[])});
test("dört sıralama",()=>{assert.deepEqual(show("","az"),["Ali","Çınar","İpek"]);assert.deepEqual(show("","za"),["İpek","Çınar","Ali"]);assert.deepEqual(show("","old"),show().reverse())});
