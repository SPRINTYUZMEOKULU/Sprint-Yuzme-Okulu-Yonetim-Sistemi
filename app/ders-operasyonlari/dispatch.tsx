"use client";
import {useEffect,useState,useMemo,useRef} from "react";
import Family from "./family";
import type {PreparedCancellationMessage as Row,StartingCancellationMessage as Start} from "./actions";
import {reviewNotice,openCurrentWhatsapp} from "@/lib/messaging/current-recipient";
import "./dispatch.css";
const fmt=(d?:string|null)=>typeof d==="string"&&d?d.split("-").reverse().join("."):"—";
const key=(r:Row)=>r.studentId+r.message;
const phone=(r:Row)=>String(r.recipient||"").replace(/\D/g,"").slice(-10);
export function Dispatch({openedFamily,plannerHref,rows,sent,opened,busy,open,confirm,feedback,starts,groups,reload}:{openedFamily?:(ids:string[])=>void;plannerHref?:string;rows:Row[];sent:string[];opened:string[];busy:boolean;open:(r:Row)=>Promise<unknown>;confirm:(r:Row)=>Promise<unknown>;feedback:string;starts:number;groups:{id:string;name:string}[];reload:()=>void}){
 const [tab,setTab]=useState("ready"),[query,setQuery]=useState(""),[filter,setFilter]=useState(""),[selected,setSelected]=useState(""),[skips,skip]=useState<string[]>([]),[opening,setOpening]=useState(false);
 const [temporary,temp]=useState(false);
 const slot=(i:Row)=>"sprintos:later:"+i.queueId;
 useEffect(()=>{
 function restore(){try{const saved=rows.filter(i=>i.queueId&&window.localStorage.getItem(slot(i))==="1").map(key);skip(saved)}catch{temp(true)}}
 restore();window.addEventListener("storage",restore);return ()=>window.removeEventListener("storage",restore)
 },[rows]);
 function defer(i:Row,on:boolean){
 skip(prev=>on?Array.from(new Set([...prev,key(i)])):prev.filter(k=>k!==key(i)));
 try{if(!i.queueId)throw Error();if(on)window.localStorage.setItem(slot(i),"1");else window.localStorage.removeItem(slot(i))}catch{temp(true)}
 }
 const done=(r:Row)=>sent.includes(key(r))||r.sent;
 const wasOpened=(i:Row)=>i.opened||opened.includes(key(i));
 const wait=rows.filter(r=>!done(r)),flag=(r:Row)=>skips.includes(key(r))&&!done(r);
 const shared=(r:Row)=>phone(r)?rows.filter(i=>phone(i)===phone(r)):[];
 const ready=(r:Row)=>!done(r)&&!!r.recipient&&!flag(r)&&!wasOpened(r);
 const visible=rows.filter(r=>(tab==="all"|| (tab==="ready"?ready(r):tab==="opened"?wasOpened(r)&&!done(r):tab==="sent"?done(r):tab==="skip"?flag(r):tab==="missing"?!r.recipient:!done(r)))&&(!filter||filter===r.groupLabel||filter==="shared"&&shared(r).length>1)&&(r.studentName+" "+r.recipient).toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr"))).sort((a,b)=>Number(flag(a))-Number(flag(b)));
 const r=visible.find(i=>key(i)===selected)||visible[0];
 const count=wait.filter(flag).length;
 const locked=busy||opening;
 function next(){const n=visible.find(v=>ready(v)&&v!==r);setSelected(n?key(n):"");if(!n&&tab==="ready"&&count)setTab("skip")}
 const state=(i:Row)=>done(i)?i.delivery||"Onaylı":!i.recipient?"Telefon eksik":flag(i)?"Atlandı":i.opened||opened.includes(key(i))?"Onay bekliyor":"Hazır";
 const active=(k:string)=>tab===k?"chosen":"";
 return <section translate="no" id="iptal-mesajlari" className="soPanel">
 <div className="soHead"><div><small>03　/　VELİ BİLGİLENDİRME</small><h2>Mesaj gönderim merkezi</h2></div><button disabled={locked} onClick={reload}>Listeyi yenile</button></div>
 <div className="soMetrics">{[["ready",rows.filter(ready).length,"Sırada"],["opened",wait.filter(wasOpened).length,"Sohbet kontrolü"],["sent",rows.length-wait.length,"Onaylı"],["start",starts,"İlk ders"],["all",rows.length,"Tüm bildirimler"]].map(([k,n,label])=><button key={k} className={active(String(k))} onClick={()=>{if(k==="start"){document.getElementById("ilk-ders")?.scrollIntoView();return}setTab(String(k));setFilter("");setQuery("");setSelected("")}}><b>{n}</b>{label}</button>)}</div>
 {openedFamily&&<Family disabled={locked} rows={visible.filter(ready).map(i=>({studentId:i.studentId,name:i.studentName,recipient:i.recipient||"",message:i.message}))} opened={openedFamily}/>}<div className="soGrid"><div className="soBlock"><div className="soBar"><input aria-label="Kursiyer ara" placeholder="İsim veya telefon ara" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Grup" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Tüm gruplar</option><option value="shared">Ortak telefon</option>{groups.filter(g=>rows.some(i=>i.groupLabel===g.id)).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
 <div className="soBar"><button className={active("pending")} onClick={()=>setTab("pending")}>Onaysız · {wait.length}</button><button className={active("skip")} onClick={()=>setTab("skip")}>Atlananlar · {count}</button><button className={active("missing")} onClick={()=>setTab("missing")}>Telefon eksik · {rows.filter(i=>!i.recipient).length}</button></div>
 <div className="soList">{visible.map(i=><button key={key(i)} className={i===r?"picked":""} onClick={()=>setSelected(key(i))}><b>{i.studentName}<small>{i.typeLabel||"Ders"} · {i.recipient||"Numara yok"}</small></b><span className={done(i)?"soGreen":"soBadge"}>{state(i)}</span></button>)}</div>
 <small>{visible.length} kayıt · {temporary?"Kalıcı saklama kapalı. Atlananlar kaybolabilir.":"Atlananlar bu cihazın tarayıcısında saklanır."}</small></div>
 <div className="soBlock">{r?<><div className="soHead"><h3>{r.studentName}</h3><a href={"/ogrenciler/"+r.studentId} target="_blank" rel="noreferrer">Dosya ↗</a></div><small>{groups.find(g=>g.id===r.groupLabel)?.name}</small>
 {shared(r).length>1&&<p className="soWarn">Ortak numara · {shared(r).map(i=>i.studentName).join(" / ")}</p>}
 <small>Normal bitiş {fmt(r.oldNormalEndDate)} · Güncel bitiş {fmt(r.newCompensationEndDate)} · Telafi {fmt(r.compensationDate)}</small>
 <div className="soBody">{r.message}</div><button type="button" onClick={async e=>{const el=e.currentTarget;try{await navigator.clipboard.writeText(r.message);el.textContent='Kopyalandı'}catch{el.textContent='Metni seçip kopyalayın'}}} key={key(r)}>Mesajı kopyala</button>
 {done(r)?<p className="soGreen">{r.delivery==="Okundu"||r.delivery==="Teslim edildi"?r.delivery:"Gönderim onaylı · Teslim doğrulanmadı"}</p>:<>
 <small>{wasOpened(r)?"Bu mesaj daha önce açıldı. Tekrar göndermeden önce WhatsApp sohbetini kontrol edin.":"WhatsApp açma isteği gönderim onayı değildir. Sohbeti kontrol edin."}</small>
 <div className="soBar"><button disabled={locked} onClick={()=>{if(flag(r)){defer(r,false);setTab("pending");setSelected(key(r))}else{defer(r,true);next()}}}>{flag(r)?"Sıraya geri al":"Sonra bak"}</button>
 <button className="soBlue" disabled={locked||!r.recipient} onClick={async()=>{if(await confirm(r)){defer(r,false);next()}}}>Gönderdim · İsteğe bağlı</button></div>
 <button className="soGreen" disabled={locked||!r.recipient} onClick={async()=>{setOpening(true);try{if(await open(r)){defer(r,false);next()}}finally{setOpening(false)}}}>{r.opened||opened.includes(key(r))?"Gönderilmediyse tekrar aç":"WhatsApp’ta aç ve ilerle"}</button></>}
 </>:<p>Bu filtrede kayıt yok. Açılanları Sohbet kontrolü bölümünden inceleyebilirsiniz.</p>}
 <p role="status">{feedback}</p><a href={plannerHref || "/telafi-yonetimi"} target="_blank" rel="noopener" style={{display:"inline-flex",alignItems:"center",gap:9,padding:"12px 16px",borderRadius:12,background:"#105dc4",color:"white",textDecoration:"none"}}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5h6m-3-3v6"/></svg>Toplu telafi planla</a><small>Yeni sekmede yalnızca kayıtlı haklar açılır. İlk ders mesajlarını ayrı hazırlayın.</small></div></div></section>
}
function dates(start:string,days:number[],limit:number,slots:Start["slots"]=[],now=new Date()){
 const out:string[]=[];const d=new Date(start+"T12:00:00Z");
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(now);
 const time=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
 const day=new Date(today+"T12:00:00Z").getUTCDay()||7;
 const available=slots.some(s=>s.day===day&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)&&s.time>time);
 if(start<today)d.setTime(new Date(today+"T12:00:00Z").getTime()-(available?86400000:0));
 if(!days.length||!Number.isFinite(+d))return out;
 for(let i=0;i<730&&out.length<limit;i++){d.setUTCDate(d.getUTCDate()+1);if(days.includes(d.getUTCDay()||7))out.push(d.toISOString().slice(0,10))}
 return out
}
export function FirstDesk({items,date,reason,prepared,prepare,disabled,status,historyMode=false,onSaved}:{historyMode?:boolean;onSaved?:()=>void;items:Start[];date:string;reason:string;prepared:boolean;prepare:()=>void;disabled:boolean;status:string}){
 const [id,pick]=useState(""),[choices,set]=useState<Record<string,string>>({}),[saved,save]=useState<Record<string,{message:string;recipient:string;end:string;start:string}>>({}),[hint,say]=useState(""),[busy,lock]=useState(false);
 const gate=useRef(false);
 const item=items.find(i=>i.enrollmentId===id)||items[0];
 const days=useMemo(()=>item?dates(date,item.days,Math.max(12,item.total+10),item.slots):[],[item,date]);
 if(!item)return <div id="ilk-ders" className="soPanel"><small>{status||"Seçili derslerde başlangıç bekleyen kayıt yok."}</small></div>;
 const k=item.enrollmentId,done=saved[k],value=choices[k]||days[0],end=days[days.indexOf(value)+item.total-1];
 async function apply(){
 if(!dates(date,item.days,10,item.slots).includes(value)){say("Seans saati geçti. Yeni bir tarih seçin.");return}
 if(gate.current||!value||!window.confirm(item.studentName+" için ilk ders "+fmt(value)+" olarak değiştirilsin mi? Paket ve bitiş tarihi yeniden hesaplanacak. Mesaj gönderilmez."))return;
 gate.current=true;lock(true);say("");
 try{const res=await fetch("/api/starting-students/reschedule",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({studentId:item.studentId,startDate:value,expectedEnrollment:k,expectedDate:date,reason})});
 const j=await res.json();if(!res.ok||!j.ok)throw Error(j.error||"Başlangıç doğrulanamadı.");
 onSaved?.();save(old=>({...old,[k]:{message:j.whatsapp.message,recipient:j.whatsapp.primaryRecipient,end:j.plannedEndDate,start:j.startDate}}));say("Başlangıç kaydedildi. Yeni mesajı kontrol edin.");
 }catch(e){say(e instanceof Error?e.message:"Kayıt durumunu kontrol edin.")}finally{gate.current=false;lock(false)}
 }
 return <section id="ilk-ders" className="soPanel"><small>04　/　İLK DERSLER</small><h2>İlk ders planlaması · {items.length}</h2><p>Henüz başlamayanlar için telafi hakkı oluşturulmaz. Her kursiyerin başlangıç tarihini ayrı seçin. İptal mesajı ve yeni tarih bildirimi ayrı hazırlanır.</p>
 <div className="soGrid"><div className="soBlock"><div className="soList">{items.map(i=><button disabled={busy} key={i.enrollmentId} className={item===i?"picked":""} onClick={()=>{pick(i.enrollmentId);say("")}}><b>{i.studentName}<small>{i.groupName}</small></b><span className="soBadge">{saved[i.enrollmentId]?"Güncellendi":fmt(choices[i.enrollmentId]||dates(date,i.days,1,i.slots)[0])}</span></button>)}</div><p>{status}</p>
 {!historyMode&&!done&&<button disabled={disabled||busy} onClick={prepare}>Başlangıç iptal mesajlarını hazırla</button>}</div>
 <div className="soBlock"><h3>{item.studentName} · {item.total} ders</h3><small>{item.groupName}</small>
 {!done&&<><label>Yeni başlangıç önerisi<select value={value||""} disabled={busy} onChange={e=>set({...choices,[k]:e.target.value})}>{days.slice(0,10).map(d=><option key={d} value={d}>{fmt(d)}</option>)}</select></label>
 <small>Mevcut bitiş {fmt(item.end)} · Tahmini bitiş {fmt(end)}. Seans uygunluğunu kontrol edin.</small>
 <button className="soBlue" disabled={!value||!end||disabled||busy} onClick={apply}>Tarihi kaydet ve mesajı yenile</button></>}
 <div className="soBody">{done?.message||item.message}</div>
 <small>{done?"Güncel başlangıç bildirimi":"Mevcut iptal taslağı · Yeni tarih kaydedilince mesaj yenilenir."}</small>
 {(!historyMode||done)&&<button className="soGreen" disabled={busy||disabled||!(done?done.recipient:prepared&&item.recipient)} onClick={async()=>{const outgoing=await reviewNotice(done?done.message:item.message,done?done.recipient:item.recipient);if(!outgoing)return;void openCurrentWhatsapp(item.studentId,done?done.recipient:item.recipient,outgoing,{rejectChangedRecipient:true}).catch(e=>say(e.message))}}>WhatsApp’ta aç</button>}
 <p role="status">{hint}</p></div></div></section>
}