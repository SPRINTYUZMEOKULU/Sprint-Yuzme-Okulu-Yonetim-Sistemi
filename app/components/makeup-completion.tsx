"use client";
import {useState,useEffect,useRef,ReactNode} from "react";
import {createPortal} from "react-dom";
import {useRouter} from "next/navigation";
import {makeupNotice,Notice} from "@/lib/students/makeup-notice";
import s from "./makeup-sheet.module.css";

type Right={id:string;student_id:string;name?:string;source_date?:string;start?:string;end?:string;status:string};
type Receipt=Notice&{id:string;student:string;phone?:string;version:string;schedule?:string;day:string};
const api="/api/compensation-completion";
const fmt=(day:string)=>day.split("-").reverse().join(".");
async function request(url:string,body?:unknown){
 const res=await fetch(url,{cache:"no-store",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 const data=await res.json();
 if(!res.ok||data.ok===false)throw Error(data.error||data.message||"İşlem doğrulanamadı.");
 return data;
}
function Sheet({children,close,busy=false}:{children:ReactNode;close:()=>void;busy?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current!,prev=document.body.style.overflow;document.body.style.overflow="hidden";el.showModal();return()=>{el.close();document.body.style.overflow=prev}},[]);
 return createPortal(<dialog ref={ref} aria-label="Telafi işlemleri" className={s.sheet} onClick={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
 <div className={s.top}><button type="button" aria-label="Geri dön" disabled={busy} onClick={close}>←</button><img src="/sprint-logo.png" alt="Sprint Yüzme Okulu"/><button type="button" aria-label="Kapat" disabled={busy} onClick={close}>×</button></div>
 <div className={s.body}>{children}</div></dialog>,document.body)
}
function ReceiptView({query,close,prepared,normal,remaining,fresh=false}:{query:string;close:()=>void;prepared?:string;normal?:number;remaining?:number;fresh?:boolean}){
 const [data,setData]=useState<Receipt>(),[text,setText]=useState(""),[result,setResult]=useState(""),[sending,setSending]=useState(false),[sent,setSent]=useState(false),[reload,retry]=useState(0);
 const endpoint=api+"?"+query;
 useEffect(()=>{let live=true;setResult("");request(endpoint).then((r:Receipt)=>{if(!live)return;setData(r);setText(prepared||makeupNotice({...r,normal,remaining}).body)}).catch(()=>{if(live)setResult("Mesaj bilgileri alınamadı. Tekrar deneyin.")});return()=>{live=false}},[endpoint,reload,normal,remaining,prepared]);
 if(!data)return <div className={s.card}>{result||"Mesaj bilgileri alınıyor…"}{result&&<button type="button" onClick={()=>retry(n=>n+1)}>Tekrar dene</button>}</div>;
 const r=data,notice=makeupNotice(r);
 async function send(whatsapp:boolean){
  if(!text.trim()||sending)return;
  setSending(true);setResult("");
  const tab=whatsapp?window.open("about:blank","_blank"):null;
  if(tab)tab.opener=null;
  try{
   const now:Receipt=await request(endpoint);
   if(now.id!==r.id||now.version!==r.version||now.mark!==r.mark||now.phone!==r.phone||now.name!==r.name||now.guardian!==r.guardian||now.status!==r.status)throw Error("Kayıt değişti. Mesajı yeniden açın.");
   if(whatsapp){
    if(!tab)throw Error("WhatsApp için yeni pencereye izin verin.");
    let phone=String(r.phone||"").replace(/\D/g,"");
    if(phone.startsWith("0"))phone="90"+phone.slice(1);else if(phone.length===10)phone="90"+phone;
    if(!/^\d{10,15}$/.test(phone))throw Error("Telefon numarasını kontrol edin.");
    tab.location.href="https://wa.me/"+phone+"?text="+encodeURIComponent(text.trim());setResult("Gönderimi WhatsApp’ta tamamlayın.");return;
   }
   const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode([r.id,r.version,r.status,r.mark].join("/")));
   const deliveryId=Array.from(new Uint8Array(raw).slice(0,16),b=>b.toString(16).padStart(2,"0")).join("").replace(/^(........)(....)(....)(....)(............)$/,"$1-$2-$3-$4-$5");
   const out=await request("/api/message-center/portal",{deliveryId,title:notice.title,messages:[{studentId:r.student,message:text.trim()}]});
   if(!out.saved)throw Error("Uygulama mesajı kaydedilemedi. Alıcı hesabını kontrol edin.");
   setSent(true);setResult(out.failed?"Mesaj kaydedildi. Bazı bildirimler iletilemedi.":"Uygulama mesajı kaydedildi.");
  }catch(e){tab?.close();setResult(e instanceof Error?e.message:"Gönderim doğrulanamadı.")}finally{setSending(false)}
 }
 return <><div className={s.success}>{fresh&&<i>✓</i>}<h2>{fresh?"Telafi kaydedildi":notice.title}</h2>{r.name} · {r.date}</div>
 <section className={s.card}><h3>Mesaj önizlemesi</h3><span>Alıcı · {r.adult?r.name:r.guardian||"Kayıtlı veli"}</span>
 <textarea aria-label="Mesaj metni" className={s.preview} value={text} maxLength={4000} onChange={e=>setText(e.target.value)} rows={11}/>
 <button type="button" className={s.primary} onClick={()=>void send(false)} disabled={sending||sent||!text.trim()}>{sent?"Kaydedildi":"Uygulamadan gönder"}</button>
 <button type="button" className={s.wa} disabled={sending||!text.trim()||!r.phone} onClick={()=>void send(true)}>WhatsApp’ta aç</button>
 {!r.phone&&<small>Alıcının telefon bilgisi eksik.</small>}{result&&<p role="status">{result}</p>}</section>
 <section className={s.card}>{r.status!=="cancelled"&&<a href={"/yoklama"+(r.schedule?"?date="+r.day+"&scheduleId="+r.schedule:"/gecmis?from="+r.day+"&to="+r.day)}>Yoklamayı görüntüle <b>›</b></a>}<a href={"/ogrenciler/"+r.student+"?tab=history#islem-gecmisi"}>İşlem geçmişi <b>›</b></a></section>
 <button type="button" className={s.back} onClick={close}>Geri dön</button></>
}
export function SavedNotice({id,prepared}:{id:string;prepared?:string}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={s.trigger} onClick={()=>setOpen(true)}>Mesaj önizlemesi ›</button>{open&&<Sheet close={()=>setOpen(false)}><ReceiptView query={"receipt="+id} prepared={prepared} close={()=>setOpen(false)}/></Sheet>}</>
}
export default function MakeupCompletion({studentId,options,remaining,normal,rights,onChanged}:{studentId?:string;options?:Right[];remaining:number;normal?:number;rights?:Right[];onChanged?:()=>void}){
 const router=useRouter();
 const [open,setOpen]=useState(false),[items,setItems]=useState<Right[]>([]),[chosen,setChosen]=useState(""),[name,setName]=useState(""),[group,setGroup]=useState(""),[date,setDate]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[confirming,confirm]=useState(false),[plan,setPlan]=useState(false),[start,setStart]=useState(""),[end,setEnd]=useState(""),[marks,setMarks]=useState<Record<string,string>>({}),[done,setDone]=useState<Right[]>([]),[index,setIndex]=useState(0);
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date());
 const list=rights??items,picked=rights??list.filter(r=>r.id===chosen);
 const valid=!!picked.length&&!!date&&start&&end&&start<end&&(plan?date>=today:date<=today&&note.trim().length>=3)&&picked.every(r=>r.source_date&&r.source_date<date);
 function choose(item?:Right){setChosen(item?.id||"");setStart(item?.start||"");setEnd(item?.end||"");setDate("");setMarks({});setError("")}
 async function show(){
  setOpen(true);setDone([]);setItems([]);setIndex(0);setNote("");choose();confirm(false);setPlan(false);
  if(rights)return;
  setBusy(true);
  try{const result=await request(api+"?student="+encodeURIComponent(studentId||options?.[0]?.student_id||""));
   setName(result.name||"");setGroup(result.group||"");setItems(result.items);choose(result.items.length===1?result.items[0]:undefined);
   if(!result.items.length)setError("Bu dönemde planlanmamış telafi hakkı bulunamadı.");
  }catch{setError("Telafi bilgileri alınamadı. Lütfen tekrar deneyin.")}finally{setBusy(false)}
 }
 function close(){if(busy)return;setOpen(false);if(done.length){onChanged?.();router.refresh()}}
 async function save(){
  if(!valid||busy)return;
  setBusy(true);setError("");
  try{
   if(plan){
    const result=await request("/api/compensation-management",{action:"plan_reserved",id:chosen,lesson_date:date,one_off:{start,end},prepare_message:false});
    if(result.duplicate)throw Error("Bu hak daha önce planlandı. Listeyi yenileyin.");
   }else await request(api,{ids:picked.map(r=>r.id),date,note,start,end,marks});
   setDone(picked);document.querySelector("dialog[open][aria-label='Telafi işlemleri']")?.scrollTo(0,0);
  }catch(e){setError(e instanceof Error?e.message:"Kayıt doğrulanamadı.");confirm(false)}finally{setBusy(false)}
 }
 const after=plan?remaining:Math.max(0,remaining-picked.length);
 return <><button type="button" aria-expanded={open} className={s.trigger} onClick={e=>{e.stopPropagation();void show()}}>{rights?"Toplu telafiyi tamamla":"Düzenle"} ›</button>
 {open&&<Sheet close={close} busy={busy}>{done.length?<>{done.length>1&&<select aria-label="Alıcı seç" value={index} onChange={e=>setIndex(Number(e.target.value))}>{done.map((r,i)=><option key={r.id} value={i}>{r.name||"Kursiyer "+(i+1)}</option>)}</select>}<ReceiptView key={done[index].id} query={"reservation="+done[index].id} fresh normal={rights||plan?undefined:normal} remaining={rights||plan?undefined:after} close={close}/></>:<>
 <div><h2>{rights?"Toplu telafi":"Telafiyi düzenle"}</h2><p>{rights?rights.length+" seçili hak":name}</p></div>
 {!rights&&<div className={s.tabs}>{["Planla","Tamamla"].map((t,i)=><button key={t} type="button" disabled={busy||confirming} aria-pressed={plan===(i===0)} onClick={()=>{setPlan(i===0);setDate("");setError("")}}>{t}</button>)}</div>}
 <fieldset className={s.card} disabled={busy||confirming}>
 {!rights&&<label>İptal edilen ders<select value={chosen} onChange={e=>choose(list.find(r=>r.id===e.target.value))}><option value="">Ders seçin</option>{list.map(r=><option key={r.id} value={r.id}>{fmt(r.source_date||"")} · {r.start}</option>)}</select><small>{group}</small></label>}
 <label>Telafi tarihi<input type="date" min={plan?today:undefined} max={plan?undefined:today} value={date} onChange={e=>setDate(e.target.value)}/></label>
 <div className={s.times}><label>Başlangıç<input type="time" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Bitiş<input type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label></div>
 {!plan&&<><h3>Yoklama</h3>{picked.map(r=><div key={r.id}>{rights&&<p>{r.name||fmt(r.source_date||"")}</p>}<div className={s.tabs}>{["Geldi","Gelmedi","Girilmedi"].map((t,i)=>{const v=["present","absent","unknown"][i];return <button type="button" key={t} aria-pressed={(marks[r.id]||"unknown")===v} onClick={()=>setMarks({...marks,[r.id]:v})}>{t}</button>})}</div></div>)}
 <label>İşlem notu<textarea rows={2} maxLength={1000} placeholder="En az 3 karakter" value={note} onChange={e=>setNote(e.target.value)}/></label></>}
 <section className={s.balance}><h3>Kayıt sonrası</h3><div>{normal!=null&&<span>Normal<b>{normal} → {normal}</b></span>}<span>Telafi<b>{remaining} → {after}</b></span>{normal!=null&&<span>Toplam<b>{normal+remaining} → {normal+after}</b></span>}</div></section>
 </fieldset>
 {error&&<p className={s.error} role="alert">{error}</p>}
 {confirming&&<p role="status">{fmt(date)} · {start} – {end} · {picked.length} telafi {plan?"planlanacak":"tamamlanacak"}. Mesaj otomatik gönderilmez.</p>}
 <button type="button" className={s.primary} disabled={!valid||busy} onClick={()=>confirming?void save():confirm(true)}>{busy?"İşlem sürüyor…":confirming?"Onayla ve kaydet":"Telafiyi kaydet"}</button>
 {confirming&&<button type="button" className={s.back} disabled={busy} onClick={()=>confirm(false)}>Düzenlemeye dön</button>}
 </>}</Sheet>}</>
}
