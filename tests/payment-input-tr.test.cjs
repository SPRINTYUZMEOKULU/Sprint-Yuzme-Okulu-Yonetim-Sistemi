const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('lib/payments/payment-amount.ts','utf8');
const js=require('node:module').stripTypeScriptTypes?.(source)?.replace(/export function/g,'function') || require('typescript').transpile(source,{module:require('typescript').ModuleKind.CommonJS});
const {parsePaymentAmount:parse,formatPaymentAmount:format}=new Function('exports',js+';return {parsePaymentAmount,formatPaymentAmount}')({});
for(const [raw,expected] of [['4000.50',4000.5],['4.000,50 TL',4000.5],['4,000.50',4000.5],['4.000',4000],['15000',15000],['0,01',0.01],['2.800,00',2800],['',null],['4..00',null],['4,5,0',null],['12e3',null],['1.200,999',null],['-250',-250],['4TL500',null],['2 5',null],['₺ 1.250,50',1250.50]]){
 test('TL '+raw,()=>assert.equal(parse(raw),expected));
}
test('Tutar biçimlendirme kuruşu korur',()=>{for (const n of [0.01,100,4000.5,6000,15000.99]) assert.equal(parse(format(n)),n)});
