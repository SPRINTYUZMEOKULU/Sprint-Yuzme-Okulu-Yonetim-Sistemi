"use client";
import {useEffect,useRef,useState} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {fullName,visibleRows,type Row} from "./archive-filter";
import "./archive-review.css";

const api="/api/student-status-requests/finalize";
const date=new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
function Icon({kind}:{kind:"pin"|"date"|"link"|"shield"}){
 const paths={pin:"M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0",date:"M3 5h18v16H3zM7 2v6m10-6v6M3 10h18",link:"M9 15l6-6M10 6l2-2a6 6 0 0 1 8 8l-2 2M6 10l-2 2a6 6 0 0 0 8 8l2-2",shield:"M12 2l9 4v6q-1 7-9 10-8-3-9-10V6zM8 12l3 3 5-6"};
 return <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={paths[kind]}/></svg>
}
export default function ApprovedArchiveFinalizer(){
 const router=useRouter(), params=useSearchParams(), focus=params.get("archiveRequestId");
 const dialog=useRef<HTMLDialogElement>(null);
 const [items,setItems]=useState<Row[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [q,setQ]=useState(""),[sort,setSort]=useState("new"),[days,setDays]=useState(0),[selected,setSelected]=useState("");
 const rows=visibleRows(items,q,sort,days);
 function close(){
   const next=new URLSearchParams(params.toString());
   next.delete("permanentDelete");next.delete("archiveRequestId");
   router.replace("/onay-merkezi"+(next.size?"?"+next:""),{scroll:false});
 }
 async function load(){
   setBusy(true);setError("");setSelected("");
   try{
     const res=await fetch(api,{cache:"no-store"}), data=await res.json();
     if(!res.ok||!data.ok)throw Error();
     setItems(data.items);
   }catch{setItems([]);setError("Liste alınamadı. Lütfen tekrar deneyin.")}
   finally{setBusy(false)}
 }
 useEffect(()=>{const d=dialog.current!;d.showModal();void load();return ()=>d.close()},[]);
 useEffect(()=>{if(focus&&items.length)document.getElementById("archive-"+focus)?.scrollIntoView({block:"center"})},[focus,items]);
 async function remove(r:Row){
   if(busy||r.id!==selected||r.financial||!window.confirm(fullName(r)+" · "+(r.student_number||r.branch||"")+"\nÖğrenci dosyası, ders geçmişi ve öğrenciye ait bağlantılar kalıcı olarak silinecek. Veli hesapları korunacak. Bu işlem geri alınamaz. Onaylıyor musunuz?"))return;
   setBusy(true);setMessage("");setError("");
   try{
     const res=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({preview:r})});
     const data=await res.json();
     if(!res.ok||!data.ok)throw Error(data.error||"İşlem doğrulanamadı.");
     setMessage("Kayıt kalıcı olarak silindi.");await load();router.refresh();
   }catch(e){setError(e instanceof Error?e.message:"Listeyi yenileyin.");dialog.current?.scrollTo({top:0});setSelected("");setBusy(false)}
 }
 return <dialog ref={dialog} className="sprintArchive" aria-labelledby="archiveTitle" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
   <header>SPRİNTOS　/　ONAY MERKEZİ<button type="button" aria-label="Kapat" onClick={close}>×</button></header>
   <h2 id="archiveTitle">Kalıcı Silme İşlemleri</h2>
   <section>
    <h3>Onaylı pasif kayıtlar</h3>
    <form onSubmit={e=>{e.preventDefault();setSelected("");dialog.current?.querySelector("input")?.blur();dialog.current?.querySelector("[role=status]")?.scrollIntoView({block:"nearest"})}}>
     <input type="search" aria-label="Ad, soyad veya öğrenci no" placeholder="Ad, soyad veya öğrenci no" value={q} onChange={e=>{setQ(e.target.value);setSelected("")}}/>
     <button className="blue">Ara</button>
    </form>
    <select aria-label="Sıralama" value={sort} onChange={e=>{setSort(e.target.value);setSelected("")}}>
     <option value="new">En son gönderilenler</option><option value="old">En eski gönderilenler</option><option value="az">Ad · A–Z</option><option value="za">Ad · Z–A</option>
    </select>
    <nav>{["Tümü","Bugün","Son 7 gün"].map((label,i)=><button key={label} aria-pressed={days===[0,1,7][i]} onClick={()=>{setDays([0,1,7][i]);setSelected("")}}>{label}</button>)}</nav>
    <div role="status">{busy?"İşlem sürüyor…":rows.length+" kayıt"} {message}</div>
    {error&&<div role="alert">{error} <button disabled={busy} onClick={load}>Yenile</button></div>}
    {focus&&!busy&&!error&&!items.some(r=>r.id===focus)&&<p>Bildirimdeki talep artık bu listede bulunmuyor.</p>}
    {!busy&&!error&&!rows.length&&<p>Bu ölçütlere uygun kayıt yok.</p>}
    {rows.map(r=><article key={r.id} id={"archive-"+r.id} data-focus={r.id===focus}>
     <div className="person"><b>{fullName(r)[0].toLocaleUpperCase("tr")}</b><strong>{fullName(r)}</strong><small>Onaylandı</small></div>
     <p><Icon kind="date"/>Silme talebi · {r.sent_at?date.format(new Date(r.sent_at)):"Tarih yok"}</p>
     <p><Icon kind="pin"/>{r.branch||"Şube yok"} {r.student_number&&"· "+r.student_number}</p>
     <hr/><p><Icon kind="link"/>{r.guardians.length?r.guardians.length+" veli bağlantısı":"Bağlantı yok"}</p>
     <button className="review" disabled={busy} aria-expanded={selected===r.id} onClick={()=>setSelected(selected===r.id?"":r.id)}>{selected===r.id?"İncelemeyi kapat":r.guardians.length?"Bağlantıları incele　›":"Kaydı incele　›"}</button>
     {selected===r.id&&<div>{r.guardians.map(g=><p key={g.id}>{g.name||"Veli"} · {g.shared?"Ortak hesap korunacak":"Yalnızca öğrenci bağlantısı kaldırılacak"}</p>)}
      {r.financial?<p>Mali kayıt bulundu. Kalıcı silme kapalı.</p>:<><p>Ders ve yoklama geçmişi de silinir. İşlem geri alınamaz.</p><button className="remove" disabled={busy||!!error} onClick={()=>remove(r)}>Kalıcı sil</button></>}
     </div>}
    </article>)}
   </section>
   <footer><Icon kind="shield"/>Başka öğrenciye bağlı veli hesapları korunur.</footer>
 </dialog>
}
