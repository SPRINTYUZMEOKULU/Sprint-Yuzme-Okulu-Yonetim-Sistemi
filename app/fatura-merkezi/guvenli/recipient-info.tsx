"use client";
import {useState} from "react";

export type RecipientField = [string,string|null];
export default function RecipientInfo({fields,open=false}:{fields:RecipientField[];open?:boolean}) {
  const [status,setStatus]=useState("");
  const available=fields.filter(([,value])=>value);
  async function copy(text:string,label:string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(label+" kopyalandı.");
    } catch {
      setStatus("Kopyalanamadı. Metni seçerek kopyalayabilirsiniz.");
    }
  }
  return <details open={open} className="recipient-info" style={{gridColumn:"1/-1",padding:12,border:"1px solid #c5deda",borderRadius:12}}>
    <summary style={{color:"#006b66",cursor:"pointer",fontWeight:700}}>Güvenli ödeme bilgilerini göster</summary>
    {available.length ? <><dl>{available.map(([label,value])=><div key={label} style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",padding:"7px 0"}}><dt>{label}</dt><dd style={{margin:0,flex:"1 1 110px",overflowWrap:"anywhere"}}>{value}</dd><button type="button" aria-label={label+" kopyala"} onClick={()=>copy(value!,label)}>Kopyala</button></div>)}</dl><button type="button" onClick={()=>copy(available.map(([label,value])=>label+": "+value).join("\n"),"Tüm bilgiler")}>Tüm bilgileri kopyala</button></>:<p>Form bilgileri henüz gönderilmedi.</p>}
    <span role="status" style={{display:"block"}}>{status}</span>
  </details>;
}
