"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import "./finance-shell.css";

const pages = [
 ["overview","Genel Bakış","/fatura-merkezi?tab=overview","M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"],
 ["secure","Güvenli Ödeme","/fatura-merkezi/guvenli","M12 3 4 6v5q0 7 8 10 8-3 8-10V6ZM8.5 12l2.5 2.5 4.5-5"],
 ["bank","Tahsilat Eşleştirme","/fatura-merkezi/banka","M2 9l10-6 10 6ZM5 12v6m7-6v6m7-6v6M2 21h20"],
 ["receipts","Makbuzlar","/odeme-bilgileri/belgeler?tab=makbuzlar","M5 3h14v18l-3-2-4 2-4-2-3 2ZM9 8h6m-6 4h6"],
 ["created","Kesilen Belgeler","/fatura-merkezi?tab=created","M14 3H5v18h14V8Zm0 0v6h5M8 14l3 3 5-5"],
 ["issued","Gönderilenler","/fatura-merkezi?tab=issued","M3 10 21 3l-7 18-3-8ZM11 13 21 3"],
 ["esmm","e-SMM Hesaplama","/fatura-merkezi/esmm-hazirlik","M5 3h14v18H5zM8 7h8M9 12h.5m5 0h.5M9 16h.5m5 0h.5"],
 ["cash","Ödeme Merkezi","/odemeler","M3 5h18v14H3zM3 10h18M7 15h3"]
] as const;

function Icon({d}:{d:string}){
 return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
}
export default function FinanceShell({active,title}:{active:typeof pages[number][0];title:string}){
 const router=useRouter();
 return <div className="finance-shell">
  <div className="finance-title">
   <Link href="/" aria-label="Ana sayfa" className="finance-logo"><img src="/sprint-logo.png" width="52" height="46" alt="SPRİNT"/></Link>
   <div><small>FATURA MERKEZİ</small><h1>{title}</h1></div>
   <button type="button" aria-label="Yenile" onClick={()=>router.refresh()}><Icon d="M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 15 3M4 13a8 8 0 0 0 15 3"/></button>
  </div>
  <Link className="finance-live" prefetch={false} href="/fatura-merkezi/guvenli?durum=makbuz"><Icon d="M5 3h14v18l-3-2-4 2-4-2-3 2ZM9 8h6m-6 4h6"/><span>Canlı e-SMM kesimi</span><Icon d="m9 6 6 6-6 6"/></Link>
  <nav aria-label="Fatura Merkezi bölümleri">{pages.map(([key,name,url,d])=>
   <Link key={key} href={url} prefetch={false} aria-current={active===key?"page":undefined}><Icon d={d}/>{name}</Link>)}</nav>
  <div className="finance-links">
   <button type="button" onClick={()=>window.history.length>1?router.back():router.push("/fatura-merkezi?tab=overview")}><Icon d="m14 6-6 6 6 6"/>Geri</button>

   <Link href="/fatura-merkezi/banka#excel"><Icon d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>Excel yükle</Link>
  </div>
 </div>;
}