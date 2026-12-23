const test=require('node:test'), assert=require('node:assert/strict')
const read=p=>require('node:fs').readFileSync(p,'utf8')
const shell=read('app/fatura-merkezi/finance-shell.tsx')
for(const p of [
  "app/fatura-merkezi/page.tsx",
  "app/fatura-merkezi/guvenli/page.tsx",
  "app/fatura-merkezi/banka/page.tsx",
  "app/fatura-merkezi/esmm-hazirlik/page.tsx",
  "app/fatura-merkezi/esmm-test/page.tsx",
  "app/odeme-bilgileri/belgeler/paylas/[id]/page.tsx",
  "app/odeme-bilgileri/belgeler/hazirla/[id]/page.tsx",
  "app/odeme-bilgileri/belgeler/page.tsx"
]) test(p+' uses the shared menu',()=>assert.equal(read(p).split('<FinanceShell ').length,2))
test('invoice routes and active tab',()=>{
 for(const route of ['/fatura-merkezi?tab=overview','/fatura-merkezi?tab=created','/fatura-merkezi?tab=issued','/fatura-merkezi/guvenli','/fatura-merkezi/banka','/odeme-bilgileri/belgeler?tab=makbuzlar','/fatura-merkezi/esmm-hazirlik','/odemeler'])assert.ok(shell.includes('"'+route+'"'),route)
 assert.ok(shell.includes('aria-current={active===key'))
 assert.ok(read('app/fatura-merkezi/page.tsx').includes('?tab=${archive?'))
})
test('Excel button points to import',()=>{
 assert.ok(shell.includes('/fatura-merkezi/banka#excel'))
 assert.ok(read('app/fatura-merkezi/banka/page.tsx').includes('id="excel"><ImportFile'))
})
test('receipt approval checks linked payment and recipient',()=>{
 const src=read('app/odeme-bilgileri/belgeler/page.tsx')
 assert.ok(src.includes('options.some(p=>p.id===row.payment_id)'))
 assert.match(src,/canPreapprove = canMatch && verified[^;]*!missing && !hasDocument/)
})
