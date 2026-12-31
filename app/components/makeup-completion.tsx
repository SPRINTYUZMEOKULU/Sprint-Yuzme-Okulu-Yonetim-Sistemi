"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
type Right={id:string;student_id:string;source_date?:string;status:string};
export default function MakeupCompletion({studentId,options,remaining,normal,rights,onChanged}:{studentId?:string;options?:Right[];remaining:number;normal?:number;rights?:Right[];onChanged?:()=>void}){
 const router=useRouter();
 const [open,setOpen]=useState(false),[items,setItems]=useState<Right[]>([]),[chosen,setChosen]=useState(""),[date,setDate]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[confirming,setConfirming]=useState(false);
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date());
 const list=rights??options??items;
 const picked=rights??list.filter(r=>r.id===chosen);
 const valid=!!picked.length&&!!date&&date<=today&&note.trim().length>=3&&picked.every(r=>r.source_date&&r.source_date<date);
 async function toggle(){
  if(busy)return;
  setOpen(!open);setConfirming(false);setMessage("");setDate("");setNote("");
  setChosen(list.length===1?list[0].id:"");
  if(open||rights||options||!studentId)return;
  setBusy(true);setItems([]);setChosen("");
  try {
   const res=await fetch("/api/compensation-completion?student="+encodeURIComponent(studentId),{cache:"no-store"});
   const body=await res.json();
   if(!res.ok)throw new Error(body.error);
   setItems(body.items);
   setChosen(body.items.length===1?body.items[0].id:"");
   if(!body.items.length)setMessage("Bu dönemde planlanmamış telafi hakkı yok.");
  } catch(e){setMessage(e instanceof Error?e.message:"Haklar okunamadı.");}
  finally{setBusy(false);}
 }
 async function save(){
  if(!valid||busy)return;setBusy(true);setMessage("");
  try{const res=await fetch("/api/compensation-completion",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ids:picked.map(r=>r.id),date,note})});const body=await res.json();if(!res.ok)throw new Error(body.error);setOpen(false);setConfirming(false);setNote("");setDate("");setChosen("");onChanged?.();router.refresh();}
  catch(e){setMessage(e instanceof Error?e.message:"İşlem doğrulanamadı.");setConfirming(false);}finally{setBusy(false);}
 }
 return <div onClick={e=>e.stopPropagation()} style={{minWidth:0,gridColumn:open?"1 / -1":undefined}}>
 <button type="button" aria-expanded={open} onClick={()=>void toggle()} style={{border:0,background:"transparent",color:"#105ecb",font:"inherit",fontWeight:700,cursor:"pointer",padding:"4px 0"}}>{rights?"Toplu telafiyi tamamla":"Düzenle"} {open?"⌃":"⌄"}</button>
 {open&&<section aria-label="Telafi tamamlama" style={{display:"grid",gap:12,padding:14,border:"1px solid #d6e2f5",borderRadius:12,background:"#fff",color:"#15396c",textAlign:"left"}}>
 <strong>Telafi tamamlama</strong>
 {busy&&<small role="status">İşlem sürüyor…</small>}
 {!rights&&<label>Telafi hakkının kaynağı<select value={chosen} disabled={busy||confirming} onChange={e=>setChosen(e.target.value)} style={{display:"block",width:"100%"}}><option value="">İptal edilen dersi seçiniz</option>{list.map(r=><option key={r.id} value={r.id}>{r.source_date?.split("-").reverse().join(".")} – İptal edilen ders</option>)}</select></label>}
 {rights&&<small>{rights.length} seçili telafi hakkı</small>}
 <label>Gerçekleşen telafi tarihi<input type="date" max={today} value={date} disabled={busy||confirming} onChange={e=>setDate(e.target.value)} style={{display:"block",width:"100%"}}/></label>
 <label>İşlem açıklaması<textarea rows={2} maxLength={1000} value={note} disabled={busy||confirming} onChange={e=>setNote(e.target.value)} style={{display:"block",width:"100%",boxSizing:"border-box"}}/></label>
 <div>Telafi hakkı: <strong>{remaining} → {Math.max(0,remaining-picked.length)}</strong></div>
 {normal!==undefined&&<div>Normal ders hakkı: <strong>{normal} → {normal}</strong></div>}
 {message&&<p role="alert">{message}</p>}
 {confirming&&<small>Seçilen {picked.length} telafi hakkı tamamlanacak. Onaylıyor musunuz?</small>}
 <button type="button" disabled={!valid||busy} onClick={()=>confirming?void save():setConfirming(true)} style={{background:"#105ecb",color:"white",border:0,borderRadius:10,padding:12,fontWeight:700,opacity:valid&&!busy?1:.5}}>{confirming?"Onayla ve tamamla":"Telafiyi tamamla"}</button>
 {confirming&&<button type="button" disabled={busy} onClick={()=>setConfirming(false)}>Vazgeç</button>}
 </section>}</div>;
}
