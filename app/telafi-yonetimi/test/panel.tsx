"use client";
import {useState} from "react";
type Result={before:number;after:number};
export default function TestPanel({run,swim,both}:{run:(land:boolean)=>Promise<Result|null>;swim:string;both:string}){
 const [land,setLand]=useState(true),[busy,setBusy]=useState(false),[result,setResult]=useState<Result|null|undefined>();
 async function start(){
  if(busy)return;
  setBusy(true);setResult(undefined);
  try{setResult(await run(land))}catch{setResult(null)}finally{setBusy(false)}
 }
 return <section style={{maxWidth:640,margin:"16px auto",padding:18,color:"#102e53",lineHeight:1.55}}>
 <a href="/telafi-yonetimi">← Telafi Merkezi</a>
 <h1>Test Modu</h1>
 <div style={{background:"#fff2d9",borderRadius:14,padding:14}}><strong>Kapalı test grubu</strong><br/>Gerçek öğrenci kaydı değişmez. WhatsApp mesajı gönderilmez. Deneme kayıtları işlem sonunda geri alınır.</div>
 <h2>Takım Altyapı</h2>
 <p>SPR-TEST-TELAFI · 1 örnek sporcu<br/>Sabit senaryo · 26 Aralık Cumartesi dersini 27 Aralık 2026 Pazar gününe taşıma</p>
 <label style={{display:"flex",gap:10,alignItems:"center",minHeight:48}}><input type="checkbox" style={{width:22,height:22}} disabled={busy} checked={land} onChange={e=>{setLand(e.target.checked);setResult(undefined)}}/>18.00 kara antrenmanını ekle</label>
 <h3>Mesaj önizlemesi</h3>
 <div style={{background:"#edf5ff",whiteSpace:"pre-wrap",padding:16,borderRadius:14,overflowWrap:"anywhere"}}>{(land?both:swim).split(/(\*[^*\n]+\*)/g).map((s,i)=>i%2?<strong key={i}>{s.slice(1,-1)}</strong>:s)}</div>
 <button type="button" style={{margin:"18px 0",width:"100%",border:0,borderRadius:12,padding:16,fontWeight:700,fontSize:16,color:"white",background:"#105cc4"}} disabled={busy} onClick={start}>{busy?"Kontrol ediliyor…":result?"Testi tekrarla":"Testi çalıştır"}</button>
 <div role="status" aria-live="polite">{result===null?<p>Test doğrulanamadı. Bağlantıyı ve yönetici yetkisini kontrol edin.</p>:result?<div style={{background:"#e7f8ee",borderRadius:14,padding:16}}><strong>Test başarılı</strong><ul><li>Deneme paketi ve telafi oluşturuldu.</li><li>Gönderim onayı simüle edildi. İkinci onay kaydedilmedi.</li><li>Yoklama telafiyi tamamladı. Geri alınca telafi tekrar planlandı.</li><li>Kullanılmış paket dersleri · {result.before} → {result.after}</li><li>Geçici kayıtlar geri alındı.</li></ul></div>:null}</div></section>
}