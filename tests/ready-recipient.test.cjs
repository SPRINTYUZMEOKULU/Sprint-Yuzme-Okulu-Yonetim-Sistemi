const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
function load(file) {
  const source = require("node:fs").readFileSync(require.resolve(file), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020
  }});
  const exports = {};
  new Function("exports", outputText)(exports);
  return exports;
}
const { readyAudience, readyText, brokenMessage } = load("../lib/messaging/ready-recipient.ts");
const { SPRINT_MESSAGE_TEMPLATES, renderSprintMessage } = load("../lib/messaging/sprint-message-catalog.ts");

test("Alıcı önceliği ve belirsiz kayıt", () => {
  assert.equal(readyAudience({guardian_phone:"555",phone:"444"}), "Veli");
  assert.equal(readyAudience({guardian_phone:" ",phone:"444"}), "Kursiyer");
  assert.equal(readyText("Değerli Öğrencimiz,",readyAudience()),"Merhaba,");
});
for (const t of SPRINT_MESSAGE_TEMPLATES) {
  test(t.key + " için iki alıcının hitabı", () => {
    const body = renderSprintMessage(t.body,{ogrenci_adi:"Ada", mesaj:"Değerli Öğrencimiz,\nDuyuru"});
    for (const role of ["Veli","Kursiyer"]) {
      const text = readyText(body, role);
      assert.equal(text.match(/Değerli .*?,/g)?.length, 1);
      assert.ok(text.includes(role==="Veli" ? "Değerli Velimiz," : "Değerli Kursiyerimiz,"));
      assert.equal(readyText(text,role), text);
    }
  });
}
test("İç içe duyuru ve simgeler", () => {
  const title = "*SPRİNT YÜZME OKULU | PROGRAM*";
  const text = readyText(title+"\nDeğerli Öğrencimiz,\nAda\nSPRİNT YÜZME OKULU\n🏊 Takım\nDeğerli Velilerimiz ve Sevgili Sporcularımız,\nSaat 18.00","Veli");
  assert.equal(text,title+"\nDeğerli Velimiz,\nAda\n🏊 Takım\nSaat 18.00");
  assert.equal(readyText("Sayın Kursiyerimiz, Ders bugün.","Veli"),"Değerli Velimiz,\nDers bugün.");
  assert.equal(brokenMessage(text),false);
  assert.ok(brokenMessage("� Saat"));
  assert.ok(brokenMessage("\ud800"));
});

const {addressedMessage}=load("../lib/messaging/ready-recipient.ts");
test("Kişiselleştirme ve seçilen kardeşler",()=>{
 const guardian={guardian_phone:"05550000000",guardian_name:"ayşe kaya",first_name:"Ada",last_name:"Kaya"};
 const adult={phone:"05551111111",first_name:"Can",last_name:"Kaya"};
 for(const t of SPRINT_MESSAGE_TEMPLATES){
   for(const [s,hello] of [[guardian,"Sayın Velimiz Ayşe Kaya,"],[adult,"Sayın Kursiyerimiz Can Kaya,"],[{...guardian,guardian_name:null},"Sayın Velimiz,"]]){
     const body=renderSprintMessage(t.body,{ogrenci_adi:s.first_name+" Kaya",mesaj:"Duyuru"});
     const text=addressedMessage(body,s);
     assert.ok(text.includes(hello),t.key);
     assert.equal(text.split("Sayın ").length,2);
     if(s===adult)assert.doesNotMatch(text,/öğrencimiz/i);
   }
 }
 const sibling=addressedMessage("Sayın Velimiz,\nÇocuğunuzun programı",guardian,"Veli",["Ada Kaya","Ece Kaya"]);
 assert.ok(sibling.includes("Ada Kaya ve Ece Kaya"));
 assert.ok(sibling.includes("Çocuklarınızın programı"));
});