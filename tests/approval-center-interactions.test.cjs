const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),{JSDOM}=require('jsdom');
const dom=new JSDOM('<div id="root"></div>',{url:'https://test.invalid',pretendToBeVisual:true});Object.assign(global,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true});
const React=require('react'),{createRoot}=require('react-dom/client');
function load(file,mocks={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8').replace(/<style jsx(?: global)?>/g,'<style>'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)(n=>n in mocks?mocks[n]:require(n),m,m.exports);return m.exports;}
const Link=({children,...props})=>React.createElement('a',props,children);
const Approval=load('app/onay-merkezi/approval-center-client-v2.tsx',{'@/lib/messaging/approval-whatsapp':load('lib/messaging/approval-whatsapp.ts'),'next/link':Link,'@/lib/dates/display':{formatDisplayDateTime:()=>''}}).default;
const request=(id,date='2026-11-13T12:00:00Z')=>({id,source:'lesson_adjustment',category:'lesson',status:'pending',request_type:'individual_compensation',student_id:'child-'+id,student:{first_name:id},lesson_count:1,requested_at:date});
const response=body=>({ok:true,text:async()=>JSON.stringify(body)});
async function mount(props={}){const root=createRoot(document.getElementById('root'));await React.act(async()=>root.render(React.createElement(Approval,props)));return async()=>{await React.act(async()=>root.unmount())};}
test('only one confirmed decision can be submitted while another request is processing',async()=>{
 let finish,posts=[],complete=false;global.fetch=async(url,options)=>{if(options.method==='GET')return response({ok:true,requests:complete?[{...request('one'),status:'approved'},request('two')]:[request('one'),request('two')]});posts.push(JSON.parse(options.body));return new Promise(resolve=>finish=()=>{complete=true;resolve(response({ok:true}))});};
 const close=await mount();try{window.confirm=()=>true;window.prompt=()=>'';const buttons=[...document.querySelectorAll('.approveButton')];await React.act(async()=>{buttons[0].click();buttons[0].click();});assert.equal(posts.length,1);assert.deepEqual(posts[0],{id:'one',source:'lesson_adjustment',action:'approve',review_note:null});assert.ok([...document.querySelectorAll('.approveButton,.rejectButton')].every(button=>button.disabled));await React.act(async()=>finish());assert.equal(document.querySelectorAll('.requestCard').length,1);assert.equal(document.querySelector('.subject').textContent,'two');}finally{await close();}
});
test('cancelled decisions and viewing legacy-plan details do not submit or fabricate approval history',async()=>{let writes=0;global.fetch=async(url,options)=>{if(options.method!=='GET')writes++;return response({ok:true,requests:[{...request('old'),metadata:{dated_plan_status:'missing'}}]});};const close=await mount();try{window.confirm=()=>false;window.prompt=()=>null;await React.act(async()=>document.querySelector('.approveButton').click());await React.act(async()=>document.querySelector('.rejectButton').click());assert.equal(writes,0);assert.equal(document.querySelector('.approvalDetail h3 a').getAttribute('href'),'/ogrenciler/child-old');assert.ok(document.querySelector('.legacyPlanNotice summary'));assert.ok(document.querySelector('.requestDetails'));assert.equal(writes,0);}finally{await close();}});
test('date filters include the entire Turkey calendar day regardless of the execution timezone',async()=>{global.fetch=async()=>response({ok:true,requests:[request('start','2026-11-12T21:00:00Z'),request('last','2026-11-13T20:59:59.999Z'),request('next','2026-11-13T21:00:00Z')]});const close=await mount();try{const dates=[...document.querySelectorAll('input[type=date]')];for(const input of dates){await React.act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'2026-11-13');input.dispatchEvent(new window.Event('change',{bubbles:true}));input.dispatchEvent(new window.Event('input',{bubbles:true}));});}assert.deepEqual([...document.querySelectorAll('.subject')].map(el=>el.textContent),['start','last']);}finally{await close();}});

test('approved WhatsApp drafts attach history to the selected student for a shared family phone', async () => {
  const interactions = [];
  const requests = ['one', 'two'].map(id => ({
    ...request(id),
    recipient_phone: '05050001122',
    suggested_message: 'Telafi dersiniz onaylandı.',
  }));
  global.fetch = async (url, options) => {
    if (url === '/api/whatsapp-interactions') {
      interactions.push(JSON.parse(options.body));
      return response({ ok: true });
    }
    return response({ ok: true, requests });
  };

  let cleanup;
  const SafeOpen = load('app/components/whatsapp-safe-open.tsx', {
    react: { useEffect: effect => { cleanup = effect(); } },
    '@/lib/messaging/current-recipient': {},
  }).default;
  SafeOpen();
  const close = await mount();
  try {
    window.confirm = () => true;
    window.prompt = () => '';
    for (const index of [0, 1]) {
      await React.act(async () => document.querySelectorAll('.approvalRow')[index].click());
      await React.act(async () => document.querySelector('.requestActions .approveButton').click());
      const link = document.querySelector('a[data-whatsapp-student-id]');
      assert.equal(link.dataset.whatsappStudentId, requests[index].student_id);
      link.addEventListener('click', event => event.preventDefault(), { once: true });
      await React.act(async () => link.click());
    }
    assert.deepEqual(interactions.map(item => item.studentId), ['child-one', 'child-two']);
  } finally {
    cleanup();
    await close();
  }
});

test('page navigation shows the selected request and changing page size resets pagination', async () => {
  const requests = Array.from({ length: 12 }, (_, index) => request(`student-${index + 1}`));
  global.fetch = async () => response({ ok: true, requests });
  const close = await mount();
  try {
    assert.equal(document.querySelectorAll('.approvalRow').length, 10);
    await React.act(async () => document.querySelector('[aria-label="Sonraki sayfa"]').click());
    assert.equal(document.querySelectorAll('.approvalRow').length, 2);
    await React.act(async () => document.querySelectorAll('.approvalRow')[1].click());
    assert.equal(document.querySelector('.approvalDetail h3').textContent, 'student-12');
    const pageSize = document.querySelector('.approvalPagination select');
    await React.act(async () => {
      pageSize.value = '25';
      pageSize.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    assert.equal(document.querySelectorAll('.approvalRow').length, 12);
  } finally {
    await close();
  }
});

test('student request note keeps the request pending and cancellation moves it to history', async () => {
  let item = { ...request('one'), source: 'student_status', request_type: 'deactivate' };
  const submitted = [];
  global.fetch = async (_, options) => {
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      submitted.push(body);
      if (body.action === 'note') item = { ...item, staff_note: body.review_note };
      else item = { ...item, status: 'cancelled', review_note: body.review_note };
    }
    return response({ ok: true, requests: [item] });
  };
  const close = await mount({ canManageStudentRequests: true });
  const action = label => [...document.querySelectorAll('.requestActions button')].find(button => button.textContent === label);
  try {
    window.prompt = () => 'Yönetim notu';
    await React.act(async () => action('Not Ekle').click());
    assert.match(document.querySelector('.requestDetails').textContent, /Yönetim notu/);
    assert.ok(action('Talebi İptal Et'));
    window.prompt = () => 'Talep geri çekildi';
    await React.act(async () => action('Talebi İptal Et').click());
    assert.equal(document.querySelectorAll('.approvalRow').length, 0);
    const cancelledTab = [...document.querySelectorAll('.statusTabs button')].find(button => button.textContent.startsWith('İptal Edilen'));
    await React.act(async () => cancelledTab.click());
    assert.match(document.querySelector('.requestDetails').textContent, /Yönetim notu.*Talep geri çekildi/);
    assert.equal(action('Talebi İptal Et'), undefined);
    assert.deepEqual(submitted.map(body => body.action), ['note', 'cancel']);
  } finally {
    await close();
  }
});

test('activating an indebted student requires confirmation of the current balance', async () => {
  const posts = [];
  let balance = 6000;
  let approved = false;
  global.fetch = async (_, options) => {
    if (options.method === 'GET') return response({
      ok: true, requests: approved ? [] : [{
        ...request('activation'), source: 'student_status', request_type: 'activate', requested_status: 'active',
        metadata: { activation_debt: balance, activation_branch: 'Meltem', activation_group: 'Yetişkin' },
      }],
    });
    posts.push(JSON.parse(options.body));
    if (posts.length === 1) {
      balance = 5000;
      return { ...response({ ok: false, paymentRequired: true, error: 'Güncel tutarı onaylayın.' }), ok: false };
    }
    approved = true;
    return response({ ok: true, message: 'Öğrenci aktif hale getirildi.' });
  };

  const close = await mount({ canManageStudentRequests: true });
  const clickApprove = () => React.act(async () => document.querySelector('.requestActions .approveButton').click());
  try {
    assert.match(document.querySelector('.approvalDetail').textContent, /Meltem.*Yetişkin.*6\.000,00 TL/);
    await clickApprove();
    assert.equal(posts.length, 0);
    assert.equal(document.querySelector('.requestActions .approveButton').textContent, 'Borcu Açık Bırak ve Aktife Al');
    await clickApprove();
    assert.equal(posts[0].confirmed_debt, 6000);
    assert.match(document.querySelector('.approvalDetail').textContent, /5\.000,00 TL/);
    await clickApprove();
    assert.equal(posts.length, 1);
    await clickApprove();
    assert.equal(posts[1].confirmed_debt, 5000);
    assert.equal(document.querySelectorAll('.approvalRow').length, 0);
  } finally {
    await close();
  }
});

test('approved requests allow deferred WhatsApp sending and show only confirmed sends as sent', async () => {
  let item = { ...request('telafi'), status: 'approved', recipient_phone: '05050001122',
    suggested_message: 'Telafi dersiniz onaylandı.' };
  const events = [];
  global.fetch = async (url, options) => {
    if (url === '/api/whatsapp-interactions') {
      const body = JSON.parse(options.body);
      events.push(body);
      item = { ...item, whatsapp_status: 'sent' };
      return response({ ok: true, status: 'sent' });
    }
    return response({ ok: true, requests: [item] });
  };
  const detail = () => document.querySelector('.approvalDetail [aria-label="WhatsApp bilgilendirme"]');
  const close = await mount({ initialRequestId: item.id });
  try {
    assert.match(detail().textContent, /Mesaj olarak gönderilmedi/);
    const link = detail().querySelector('a');
    assert.equal(new URL(link.href).pathname, '/905050001122');
    link.addEventListener('click', event => event.preventDefault());
    await React.act(async () => link.click());
    assert.match(detail().textContent, /Gönderim onayı bekleniyor/);
    assert.equal(events.length, 0);
    window.confirm = () => true;
    await React.act(async () => detail().querySelector('button').click());
    assert.equal(events[0].interactionId, item.id);
    assert.equal(events[0].queueEvent, 'confirmed');
    assert.match(detail().textContent, /Mesaj gönderildi olarak kaydedildi/);
    assert.equal(detail().querySelector('a'), null);
  } finally { await close(); }

  const reopen = await mount({ initialRequestId: item.id });
  try {
    assert.match(detail().textContent, /Mesaj gönderildi olarak kaydedildi/);
  } finally { await reopen(); }
});

test('student file keeps the selected student when switching approval status and filtering',async()=>{
  const rows=[request('first'),request('second'),{...request('third'),status:'approved',student_id:'child-first'}];
  global.fetch=async()=>response({ok:true,requests:rows});
  const close=await mount({initialStudentId:'child-first'});
  const subjects=()=>Array.from(document.querySelectorAll('.subject'),el=>el.textContent);
  try{
    assert.deepEqual(subjects(),['first','third']);
    await React.act(async()=>document.querySelectorAll('.statusTabs button')[1].click());
    assert.deepEqual(subjects(),['first']);
    const input=document.querySelector('.searchField input');
    await React.act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'second');
      input.dispatchEvent(new window.Event('input',{bubbles:true}));
    });
    assert.deepEqual(subjects(),[]);
    await React.act(async()=>document.querySelector('.alert .approveButton').click());
    assert.deepEqual(subjects(),['first','second']);
  } finally {await close()}
});
