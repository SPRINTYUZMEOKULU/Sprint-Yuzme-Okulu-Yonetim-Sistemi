"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {classifyReceipt,probeReceiptService} from "./live-esmm-actions";

export function ServiceCheck(){
 const [busy,start]=useTransition();
 const [result,set]=useState("");
 return <div className="service-check">
  <button type="button" disabled={busy} onClick={()=>start(async()=>{
    try{set(await probeReceiptService())}catch{set("Sorgu tamamlanamadı. Bağlantıyı kontrol edin.")}
  })}>{busy?"Sorgulanıyor…":"İşNet bağlantısını kontrol et"}</button>
  <span role="status">{result||"Belge düzenlemeden canlı sorgu erişimini sınar."}</span>
 </div>;
}

export function ReceiptType({id,payment,amount,version}:{id:string;payment:string;amount:number;version:string}){
 const [busy,start]=useTransition();
 const [checked,check]=useState(false);
 const [result,set]=useState("");
 const router=useRouter();
 return <div className="receipt-step">
  <h3>Belge türünü doğrulayın</h3>
  <p>Bu tahsilat için mali müşavirinizin doğruladığı belge türü e-SMM ise devam edin. Farklı bir belge gerekiyorsa bu adımı kullanmayın.</p>
  <label><input type="checkbox" checked={checked} disabled={busy} onChange={e=>check(e.target.checked)}/>Alıcıyı ve tahsilatı kontrol ettim. Bu işlem için e-SMM uygun.</label>
  <button disabled={!checked||busy} type="button" onClick={()=>start(async()=>{
   try{const r=await classifyReceipt(id,payment,amount,version,checked);set(r.message);check(false);if(r.ok)router.refresh()}
   catch{set("Sonuç alınamadı. Sayfayı yenileyip belge türünü kontrol edin.")}
  })}>{busy?"Doğrulanıyor…":"Belge türünü e-SMM olarak kaydet"}</button>
  <p role="status">{result||"Yalnızca belge türü kaydedilir. İşNet’e gönderim yapılmaz."}</p>
 </div>;
}
