// Only exercise loopback, no session, writes or redirect following.
const assert = require('node:assert/strict');
async function probe(path) {
  const start = performance.now();
  const r = await fetch('http://127.0.0.1:3000' + path, {
    redirect:'manual', signal:AbortSignal.timeout(5000)
  });
  await r.arrayBuffer();
  if (path === '/login') assert.equal(r.status, 200);
  else {
    assert.ok([302,303,307,308].includes(r.status), path + ' ' + r.status);
    assert.equal(new URL(r.headers.get('location'),r.url).pathname, '/login');
  }
  return performance.now()-start;
}
(async()=>{
  for (const path of ['/login','/fatura-merkezi','/odemeler','/yoklama']) {
    await probe(path);
    const samples=[];
    for(let i=0;i<10;i++) samples.push(...await Promise.all(Array.from({length:5},()=>probe(path))));
    samples.sort((a,b)=>a-b);
    console.log(path,'n=50 p50(ms)',samples[24].toFixed(1),'p95(ms)',samples[47].toFixed(1));
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
