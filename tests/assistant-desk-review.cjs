const fs=require('fs'),ts=require('typescript'),assert=require('node:assert/strict')
function compile(file,source=fs.readFileSync(file,'utf8')){
const r=ts.transpileModule(source,{fileName:file,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.deepEqual(r.diagnostics.map(x=>x.messageText),[]);return r.outputText}
for(let p of ['app/yapay-zeka/voice-desk.tsx','app/yapay-zeka/operations.ts','app/yapay-zeka/workspace.tsx','app/on-kayitlar/page.tsx','app/hazir-mesajlar/page.tsx','lib/assistant/commands.ts'])compile(p)
const load=(p,m={})=>{let e={};new Function('exports','require',compile(p))(e,n=>m[n]||{});return e}
const c=load('lib/assistant/commands.ts'),ins=load('lib/assistant/insights.ts',{'./commands':c})
let auth=true,permission=true,trace=[]
const db=new Proxy({},{get:(o,k)=>k==='then'?cb=>cb({data:[{id:'abc',first_name:'Test',last_name:'Örnek'}]}):(...args)=>{trace.push([k,...args]);return db}})
const ops=load('app/yapay-zeka/operations.ts',{'./access':{assistantAccess:async()=>auth?{profile:{role:'owner',organization_id:'org'},db}:null},'./module-access':{assistantModuleAllowed:async()=>permission}})
const src=fs.readFileSync('app/yapay-zeka/voice-desk.tsx','utf8')
const body=src.slice(src.indexOf('const numbers'),src.indexOf('type Hit'))+src.slice(src.indexOf(' async function run'),src.indexOf(' function listen'))
const fn=new Function('ctx','with(ctx){'+compile('run.ts',body)+';return run}')
const recent={current:null}
async function run(input){
 let result,ctx={recent,...c,...ins,...ops,norm:c.normalizeAssistantText,seq:{current:1},feed:{},lock:{},manage:true,reports:true,clear(){},setSent(){},setRaw(){},setBusy(){},setAnswer(x){result=x},setTip(x){result=x},setSession(x){result=x},voiceReport:async k=>k,getAssistantInsight:async k=>({href:k,rows:[]}),askAssistant:async()=>({text:'guide'}),voiceStudent:async()=>[],setHits(){},setMakeup(){},setCount(){},setReason(){}}
 await fn(ctx)(input);return result
}
;(async()=>{
const q='Bugün gelen ön kayıt var ya deneme için kaydetmişti onu silebilir misin'
const panel=fs.readFileSync('app/yapay-zeka/attendance-panel.tsx','utf8')
compile('attendance-panel.tsx',panel)
assert.equal(panel.match(/void save\(/g)?.length,1)
assert.match(panel,/onClick=\{\(\) => void save/)
const a=await run(q);
recent.current.rows.push({label:'2. Test',href:'/on-kayitlar?student=def'})
assert.match((await run('Üçüncüsünü')).text,/numarası/)
assert.equal((await run('İkincisini sil')).rows[0].href,'/on-kayitlar?student=def')
assert.match(await run('1'),/listeleyin/)
await run(q); recent.current.until=0
assert.match(await run('İlkini'),/listeleyin/)
assert.match(a.text,/Deneme/);assert.match(a.rows[1].href,/filter=today/);assert.match(a.rows[0].href,/student=abc/);assert.equal(trace.find(t=>t[0]==='limit')[1],8)
assert.equal(Date.parse(trace.find(t=>t[0]==='lt')[2])-Date.parse(trace.find(t=>t[0]==='gte')[2]),86400000);assert(trace.find(t=>t[0]==='gte')[2].includes('T21:00:00'))
assert(!trace.some(t=>['update','delete','insert'].includes(t[0])))
trace=[];auth=false;assert.match(await run(q),/yetkiniz yok/);auth=true;permission=false;assert.match(await run(q),/yetkiniz yok/);assert.equal(trace.length,0);permission=true
for(const [q,expect] of [['Ön kaydı arşive kaldır','student=abc'],['Bugünkü önkayıtları listele','student=abc'],['Fatura merkezine götür','/fatura-merkezi'],['Güvenli ödeme ekranını aç','/odeme-bilgileri/belgeler'],['Bu hafta kimlerin ödemesi gerekiyor?','due'],['Bugün başlayacaklar','starting'],['Ders hakkı bitenler','ended'],['Bu hafta yapılan ödemeler','received'],['Dünkü yoklamayı kontrol et','/yoklama/gecmis'],['Ödeme sil','/odemeler']]){
let r=await run(q);assert(r.rows?.[0].href.includes(expect),q+JSON.stringify(r))}
for(let [q,expected] of [['Bugünkü yoklama alındı mı','attendance'],['Ali Kaya ödeme durumu','payment'],['Ali Kaya ne kadar borçlu?','payment'],['Bana Ali Kaya isimli öğrenciyi bulabilir misin?','search'],['Öğrenci ara Ali','search'],['Günlük operasyon özeti','daily'],])assert.equal(await run(q),expected)
assert(!c.registrationReview('ön kayıt formunu aç'));assert(!c.deskNavigation('Ali Kaya 2 telafi ekle gerekçe havuz iptali'))
assert.equal((await run('Bu nedir')).text,'guide');assert.match((await run('Dün gelen ön kayıtları göster')).text,/filtre uygulamadım/);assert(!trace.some(t=>['update','delete','insert'].includes(t[0])));console.log('PASS')})()
