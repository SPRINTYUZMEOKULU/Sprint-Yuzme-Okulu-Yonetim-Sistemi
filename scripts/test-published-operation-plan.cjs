const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { createClient } = require('@supabase/supabase-js');

const source = fs.readFileSync(path.resolve(__dirname, '../lib/attendance/published-operation-plan.ts'), 'utf8');
const output = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022}}).outputText;
const m = {exports:{}};
new Function('exports', output)(m.exports);
const {loadPublishedOperationPlan} = m.exports;

function fixture(response, errorCode=0) {
  const calls = [];
  const client = createClient('https://operations.fixture.invalid', 'synthetic-key', {
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async (url,init)=>{
      const req = new Request(url,init);
      calls.push({url:new URL(req.url),method:req.method, accept:req.headers.get('accept'), body:await req.json()});
      if (errorCode) return Response.json(response,{status:errorCode});
      if (response.length===0 && req.headers.get('accept') === 'application/vnd.pgrst.object+json') {
        return Response.json({code:'PGRST116',details:'The result contains 0 rows',message:'Cannot coerce the result to a single JSON object'},{status:406});
      }
      return Response.json(response);
    }}
  });
  return {client,calls};
}

(async ()=>{
  const params={p_schedule_id:'00000000-0000-4000-8000-000000000001',p_lesson_date:'2026-12-13'};
  const old=fixture([]);
  await old.client.rpc('get_published_operation_plan',params).maybeSingle();
  assert.equal(old.calls[0].accept,'application/vnd.pgrst.object+json');
  for (const [response,want,status] of [
    [[],null],
    [[{lane_label:'Kulvar 3'}],{lane_label:'Kulvar 3'}],
    [[{lane_label:null}],{lane_label:null}],
    [[{lane_label:'2'},{lane_label:'3'}],undefined],
    [[{lane_label:5}],undefined],
    [{code:'42501',message:'Denied'},undefined,403],
  ]) {
    const f=fixture(response,status);
    assert.deepEqual(await loadPublishedOperationPlan(f.client,params.p_schedule_id,params.p_lesson_date),want);
    assert.equal(f.calls.length,1);
    assert.equal(f.calls[0].method,'POST');
    assert.notEqual(f.calls[0].accept,'application/vnd.pgrst.object+json');
    assert.equal(f.calls[0].url.pathname,'/rest/v1/rpc/get_published_operation_plan');
    assert.equal(f.calls[0].url.searchParams.get('limit'),'2');
    assert.deepEqual(f.calls[0].body,params);
  }
  console.log('Confirmed old RPC requested a single object; array RPC preserves correct results for all 6 cases.');
})().catch(e=>{console.error(e);process.exitCode=1});
