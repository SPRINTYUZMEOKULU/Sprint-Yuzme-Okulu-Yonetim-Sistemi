"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {Icons} from "../../components/dashboard-icons";
const shortcuts = [
  ["/","Ana Panel",Icons.dashboard],
  ["/ogrenciler","Öğrenciler",Icons.group],
  ["/on-kayitlar","Ön Kayıtlar",Icons.note],
  ["/gruplar","Gruplar",Icons.group],
  ["/yoklama","Yoklama",Icons.approval],
  ["/odemeler","Ödemeler",Icons.wallet],
  ["/kayit-yenilemeleri","Yenilemeler",Icons.calendar],
  ["/onay-merkezi","Onay Merkezi",Icons.check],
] as const;


export default function FileHeader(){
 const dialog=useRef<HTMLDialogElement>(null);
 const [query,set]=useState("");
 const links=shortcuts.filter(([,label])=>label.toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr")));
 const [mobile,setMobile]=useState(false);
 const [expanded,show]=useState(false);
 const searchButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
   const mq=matchMedia("(max-width:820px)");
   function sync(){setMobile(mq.matches);show(false)}
   sync();
   mq.addEventListener("change",sync);
   return ()=>mq.removeEventListener("change",sync);
 },[]);
 function focusSearch(){
   const field=Array.from(document.querySelectorAll<HTMLInputElement>('input[placeholder*="Öğrenci veya veli"]')).find(el=>el.getClientRects().length&&!el.disabled);
   if(!field){location.assign("/ogrenciler");return}
   field.focus({preventScroll:true});
 }
 useEffect(()=>{
   if(!expanded)return;
   function escape(e:KeyboardEvent){
     if(e.key==="Escape"&&!document.querySelector("dialog[open]")){show(false);searchButton.current?.focus()}
   }
   document.addEventListener("keydown",escape);
   return ()=>document.removeEventListener("keydown",escape);
 },[expanded]);
 function search(){
   if(!mobile){focusSearch();return}
   show(!expanded);
   if(!expanded)requestAnimationFrame(focusSearch);
 }
 function mainMenu(){
   dialog.current?.close();
   show(true);
   requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>(".sprintNav .globalMobileMenuButton")?.click());
 }
 return <div className="dfTop" data-compact={mobile&&!expanded}>
   <Link href="/ogrenciler" aria-label="Öğrencilere dön">‹</Link>
   <strong>Öğrenci dosyası</strong>
   <button type="button" ref={searchButton} aria-label={expanded?"Aramayı kapat":"Öğrenci ara"} aria-expanded={mobile?expanded:undefined} onClick={search}>
     {expanded?"×":<>
     <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></>}
   </button>
   <button type="button" aria-haspopup="dialog" aria-label="Kısayollar" onClick={()=>dialog.current?.showModal()}>•••</button>
   <dialog className="dfSheet" ref={dialog} aria-label="Kısayollar" onClose={()=>set("")}>
     <div className="dfHead"><strong>Kısayollar</strong><button type="button" aria-label="Kapat" onClick={()=>dialog.current?.close()}>×</button></div>
     <input type="search" aria-label="Kısayol ara" placeholder="Modül ara" value={query} onChange={e=>set(e.target.value)}/>
     <nav aria-label="SprintOS hızlı modül bağlantıları">
       {mobile&&!query&&<button type="button" className="dfMenu" onClick={mainMenu}><Icons.dashboard/>Ana menü</button>}
       {links.map(([href,label,Icon])=><Link href={href} key={href} prefetch={false}><Icon/>{label}</Link>)}
       {!links.length&&<p role="status">Kısayol bulunamadı.</p>}
     </nav>
   </dialog>
 </div>
}
