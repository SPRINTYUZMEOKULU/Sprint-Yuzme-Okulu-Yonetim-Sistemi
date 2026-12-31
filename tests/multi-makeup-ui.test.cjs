const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const {JSDOM}=require('jsdom'),React=require('react');
function load(file,mocks={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8').replace(/<style jsx>/g,'<style>'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)(n=>mocks[n]||require('./project-module.cjs')(file,n,mocks),m,m.exports);return m.exports;}
test('mounted UI plans two independent cancellations in consecutive makeup slots, prevents duplicate retry',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://example.test/ders-operasyonlari'});
 Object.assign(global,{window:dom.window,document:dom.window.document,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=require("react-dom/client");
 window.confirm=()=>true;const calls=[];
 const Component=load('app/ders-operasyonlari/lesson-operations-client.tsx',{
  '@/lib/messaging/current-recipient':{},
  '@/lib/lesson-operations/course':load('lib/lesson-operations/course.ts'),
  '@/lib/lesson-operations/participation':load('lib/lesson-operations/participation.ts'),
  './dispatch':load('app/ders-operasyonlari/dispatch.tsx',{'./dispatch.css':{},'@/lib/messaging/current-recipient':{}}),
  './actions':{startingCancellationMessages:async()=>({ok:true,messages:[]}),applyLessonCancellation:async input=>{calls.push(input);return {ok:true,message:'Saved',preparedMessages:[],outcomes:[]};}},
 }).default;
 const app=createRoot(document.getElementById('root'));
 await React.act(async()=>app.render(React.createElement(Component,{branches:[{id:'b',name:'Pool'}],groups:[{id:'g',branch_id:'b',name:'Child',course_type:'child'}],schedules:[{id:'sat',group_id:'g',weekday:6,start_time:'19:00',end_time:'20:00'},{id:'sun1',group_id:'g',weekday:7,start_time:'19:00',end_time:'20:00'},{id:'sun2',group_id:'g',weekday:7,start_time:'20:00',end_time:'21:00'}],memberCounts:{},participation:{students:[],memberships:[],enrollments:[],plans:[]}})));
 const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes(text));
 async function value(el,v){await React.act(async()=>{const proto=el.tagName==='SELECT'?window.HTMLSelectElement.prototype:window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,v);el.dispatchEvent(new window.Event('change',{bubbles:true}));el.dispatchEvent(new window.Event('input',{bubbles:true}));});}
 await value(document.querySelector('select'),'b');
 await value(document.querySelector('input[type=date]'),'2026-10-17');
 await React.act(async()=>document.querySelector('.groupChoice input').click());
 await value([...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.value==='sat')),'sat');
 await React.act(async()=>button('Farklı tarih').click());
 let field=document.querySelector('.customTarget');
 await value(field.querySelector('input'),'2026-10-25');await value(field.querySelector('select'),'sun1');
 await React.act(async()=>button('+ Telafi Dersi Ekle').click());
 const extra=document.querySelector('[aria-label="Ek telafi dersleri"] .customTarget');
 await value(extra.querySelector('input'),'2026-10-24');
 await value(extra.querySelectorAll('select')[1],'sat');
 await value(extra.querySelectorAll('input')[1],'2026-10-25');
 await value(extra.querySelectorAll('select')[2],'sun2');
 await React.act(async()=>button('Ders İptalini Uygula').click());
 assert.equal(calls.length,2,document.querySelector(".resultBox")?.textContent);assert.deepEqual(calls.map(c=>[c.cancelledDate,c.customDate,c.customScheduleId]),[['2026-10-17','2026-10-25','sun1'],['2026-10-24','2026-10-25','sun2']]);
 await React.act(async()=>button('Ders İptalini Uygula').click());assert.equal(calls.length,2);
 await React.act(async()=>app.unmount());dom.window.close();
});

test('dispatch isolates shared numbers, skipped people and confirmed messages without opening WhatsApp',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://example.test'});
 Object.assign(global,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {Dispatch,FirstDesk}=load('app/ders-operasyonlari/dispatch.tsx',{'./dispatch.css':{},'@/lib/messaging/current-recipient':{}});
 const app=require('react-dom/client').createRoot(document.getElementById('root'));
 const rows=['A','B','C'].map((studentName,i)=>({studentName,queueId:"date/session/"+i,studentId:studentName,recipient:i===1?'05550000000':'905550000000',message:'draft '+i,sent:i===2,opened:i===0}));
 const props={rows,sent:[],opened:[],busy:false,open:()=>assert.fail(),confirm:()=>assert.fail(),feedback:'',groups:[],starts:0,reload:()=>assert.fail()};
 await React.act(async()=>app.render(React.createElement(Dispatch,props)));
 assert.equal(document.querySelectorAll('.soList button').length,2);
 assert.match(document.body.textContent,/Ortak numara/);
 const click=async s=>React.act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes(s)).click());
 await click('Sonra bak');assert.equal(document.querySelector('.soBody').textContent,'draft 1');
 assert.equal(window.localStorage.getItem('sprintos:later:date/session/0'),'1');
 await React.act(async()=>app.render(null));
 await React.act(async()=>app.render(React.createElement(Dispatch,props)));
 await click('Atlananlar');assert.equal(document.querySelector('.soBody').textContent,'draft 0');
 await click('Sıraya geri al');assert.equal(window.localStorage.length,0);
 await click('Onaylı');assert.equal(document.querySelector('.soBody').textContent,'draft 2');
 assert.doesNotMatch(document.body.textContent,/Gönderdim/);
 await React.act(async()=>app.render(React.createElement(FirstDesk,{items:[{studentName:'A',enrollmentId:'a',days:[2,4],total:8}],date:'2026-12-22'})));
 assert.equal(document.querySelector('select').value,'2026-12-24');assert.match(document.body.textContent,/19.01.2027/);
 await React.act(async()=>app.unmount());dom.window.close();
});
