const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs');
const {renderToStaticMarkup}=require('react-dom/server');
function load(file,imports){
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={};new Function('exports','require',code)(out,k=>imports[k]||require(k));return out;
}
const panel=load('app/veliler/guardian-portal-actions.tsx',{
 '@/lib/guardian/portal-recipient':load('lib/guardian/portal-recipient.ts',{}),
 './portal-credential-manager':{default:p=>p.phoneFix?'fix phone':'share'}
}).default;
const render=props=>renderToStaticMarkup(panel({guardianProfileId:'test',phone:'05000000000',hasGuardianRow:true,enabled:true,linkedCount:1,accessible:true,...props}));
test('disabled and unlinked account shows both steps without sharing',()=>{
 const html=render({enabled:false,linkedCount:0,accessible:false});assert.match(html,/#veli-hesabi/);assert.match(html,/#ogrenci-baglantilari/);assert.doesNotMatch(html,/share/);
});
test('disabled student permission',()=>assert.match(render({accessible:false}),/Bağlı aktif/));
test('missing canonical account',()=>assert.match(render({hasGuardianRow:false}),/Ana veli/));
test('invalid phone prompts correction',()=>assert.equal(render({phone:'123'}),'fix phone'));
test('eligible account can request link',()=>assert.equal(render({}),'share'));
for(const mode of ['opened','blocked','closed','rejected']){
 test('setup message '+mode,async()=>{
  const log=[];
  const target={closed:mode==='closed',location:{replace:()=>log.push('replace')},close:()=>log.push('close')};
  const before=global.window;
  global.window={open:()=>{log.push('open');return mode==='blocked'?null:target},location:{origin:'https://example.test',assign:()=>log.push('assign')}};
  try{
   const component=load('app/veliler/portal-credential-manager.tsx',{
    react:{useRef:()=>({current:false}),useState:v=>[v,()=>{}],useEffect:()=>{}},
    '@/lib/guardian/password':{},'@/lib/guardian/credential-draft':{},'./portal-credential-manager.css':{},
    '@/lib/guardian/portal-message':{portalSetupWhatsAppUrl:()=> 'https://example.test/draft'},
    './portal-credential-actions':{createPortalSetupLink:async()=>{log.push('verify');return {ok:mode!=='rejected',dispatchId:'test'}}}
   }).default;
   const find=n=>n?.props?.className==='credentialWhatsapp'?n:[n?.props?.children].flat().filter(Boolean).map(c=>typeof c==='object'?find(c):null).find(Boolean);
   await find(component({accountId:'test'})).props.onClick();
   assert.deepEqual(log,['open','verify',mode==='opened'?'replace':mode==='rejected'?'close':'assign']);
  }finally{global.window=before}
 });
}
