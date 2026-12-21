"use client";
import { useState } from "react";
import Link from "next/link";

const normalize=(s:string)=>s.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i");
export default function SectionSearch({items}:{items:ReadonlyArray<{key:string;title:string;description:string}>}){
  const [term,setTerm]=useState("");
  const words=normalize(term.trim()).split(/\s+/);
  const results=items.filter(s=>words.every(w=>normalize(s.title+" "+s.description).includes(w)));
  return <div role="search" style={{margin:"12px 0",color:"#214668"}}>
    <input type="search" aria-label="Ayar bölümü ara" placeholder="Ayarlarda ara · Örneğin yoklama" value={term} onChange={e=>setTerm(e.target.value)}
      style={{display:"block",width:"100%",boxSizing:"border-box",border:"1px solid #cadced",borderRadius:12,padding:"13px 16px",fontSize:16,color:"#163854",background:"#fff"}}/>
    {term.trim() && <div style={{background:"#fff",borderRadius:12,padding:12,marginTop:6}}>
      <span role="status">{results.length ? results.length+" bölüm bulundu" : "Uygun bölüm bulunamadı."}</span>
      <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
        {results.map(s=><Link key={s.key} prefetch={false} href={"/ayarlar?bolum="+s.key} style={{padding:"13px 6px",color:"#065c92",fontWeight:700}}>{s.title}</Link>)}
      </div>
    </div>}
  </div>;
}
