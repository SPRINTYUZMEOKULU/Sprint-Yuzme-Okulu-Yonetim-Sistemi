const {test}=require('node:test');
const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync('app/fatura-merkezi/guvenli/progress.ts','utf8');
const progress=new Function(require('node:module').stripTypeScriptTypes(source.replaceAll('export function','function'))+';return progress')();
const base={paid:true,payment_id:"p",status:"payment_received",document_status:"not_created",expires_at:"2100-01-01",complete:false};
test("payment does not imply sending, opening or completion",()=>{
 assert.equal(progress(base).label,"Bağlantı hazır");
 assert.equal(progress({...base,sentAt:"today"}).label,"Gönderim kaydedildi");
 assert.equal(progress({...base,form_opened_at:"today"}).label,"Form açıldı");
 assert.equal(progress({...base,complete:true}).label,"Makbuz kontrolü");
 assert.equal(progress({...base,complete:true,document_number:"TEST"}).label,"Makbuz kayıtlı");
});
test("never offer a payment link for stale, mismatched, issued or locked documents",()=>{
 assert.equal(progress(base).share,true);
 for(const patch of [{expires_at:"2020-01-01"},{approval:"not_sent"},{manual:true},{paid:false},{document_number:"TEST"},{complete:true},{status:"cancelled"},{provider_document_id:"T"},{customer_completed_at:"T"}])
 assert.equal(progress({...base,...patch}).share,false);
});
