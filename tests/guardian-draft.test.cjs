const test=require("node:test");
const assert=require("node:assert/strict");
const {stripTypeScriptTypes}=require("node:module");
const read=p=>require("node:fs").readFileSync(p,"utf8");
const {classify,replies,signedReply}=new Function(stripTypeScriptTypes(read("lib/guardian/reply-draft.ts").replaceAll("export ",""))+";return {classify,replies,signedReply}")();
for(const [sample,expected] of [
 ["İlginiz için çok teşekkür ederim. İhtiyaç duymanız halinde yazılım alanında yardımcı olmak isterim.","support"],
 ["Çok teşekkür ederim, iyi çalışmalar.","thanks"],["Ders saatini değiştirmek istiyoruz.","schedule"],
 ["Telafi mümkün mü?","absence"],["Ödeme yaptım ama borç çıkıyor.","payment"],["Merhaba","general"],
 ["Şikâyetim için çözüm bekliyorum","complaint"]
]) test(expected,()=>assert.equal(classify(sample,"other"),expected));
test("No raw input or repeated signature",()=>{
 const sample="05550000000 test@example.org";
 const body=signedReply(replies[classify(sample,"payment")]);
 assert.doesNotMatch(body,/0555|@/);assert.equal(body.split("Yönetim Kurulu").length,2);
});
test("Preview before sending",()=>{
 assert.match(read("app/veliler/actions.ts"),/responseBody && formData.get\("response_reviewed"\)!=="yes"/);
 assert.match(read("app/veli-talepleri/management-response.tsx"),/hasText&&!review/);
});
test("Device push deferred only after durable notification",()=>{
 const s=read("lib/notifications/create-notification.ts");
 assert.ok(s.indexOf("await insert.select")>0 && s.indexOf("await insert.select")<s.indexOf("after(async"));
});
