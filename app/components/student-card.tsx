"use client";
import {useState,useEffect} from "react";
import {Icons} from "./dashboard-icons";
import {people,display,type Linked,type Identity,type Contact} from "@/lib/students/card-contacts";
import "./student-card.css";

type Detail={weekdays?:string;contacts?:Linked[];rights?:{normal:number;compensation:number;total:number;used:number};packageSize?:number;normalEnd?:string;makeupEnd?:string;balance?:number;next?:string;coach?:string;error?:string};
function useDetail(id:string,contactsOnly=false){
 const [detail,set]=useState<Detail>();
 const [revision,bump]=useState(0);
 useEffect(()=>{
   if(!contactsOnly)return;
   const refresh=()=>bump(n=>n+1);
   window.addEventListener("guardian-portal-linked",refresh);
   window.addEventListener("student-profile-saved",refresh);
   return ()=>{
     window.removeEventListener("guardian-portal-linked",refresh);
     window.removeEventListener("student-profile-saved",refresh);
   };
 },[contactsOnly]);
 useEffect(()=>{
   const ctrl=new AbortController();
   set(undefined);
   fetch("/api/student-quick-card?studentId="+encodeURIComponent(id)+(contactsOnly?"&contacts=1":""),{signal:ctrl.signal,cache:"no-store"})
    .then(r=>{if(!r.ok)throw Error();return r.json()})
    .then(data=>{if(!ctrl.signal.aborted)set(data)})
    .catch(()=>{if(!ctrl.signal.aborted)set({error:"Bilgiler yüklenemedi"})});
   return ()=>ctrl.abort();
 },[id,contactsOnly,revision]);
 return detail;
}
function Phone(){
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="19" height="19" aria-hidden="true"><path d="M5 3h3l2 5-2 2q2 4 6 6l2-2 5 2v3q0 2-2 2A18 18 0 0 1 3 5q0-2 2-2Z"/></svg>
}
export function ResultRow({s,select,status}:{status:string;s:Identity & {branchName?:string|null;studentNumber?:string|null};select:()=>void}){
 const p=people(s)[0];
 return <div className="scRow"><button type="button" onClick={select}><strong>{s.name} <small>{status}</small></strong><small>{[s.branchName,s.studentNumber].filter(Boolean).join(" · ")}</small>
 {p&&<span>{p.name} · {p.role} · {display(p.number)}</span>}</button>
 {p&&<a data-student-action="" aria-label={p.name+" "+display(p.number)+" ara"} href={"tel:+"+p.number}><Phone/>Ara</a>}</div>
}
function Contacts({s,links,onMessage,onContact}:{onContact?:(p:Contact|null)=>void;s:Identity;links?:Linked[];onMessage?:(p:Contact)=>void}){
 const list=people(s,links);
 const [chosen,pick]=useState("");
 const [more,toggle]=useState(false);
 const [draft,write]=useState<string|null>(null);
 const p=chosen?list.find(item=>item.number===chosen):list[0];
 useEffect(()=>{onContact?.(p??null)},[onContact,p?.name,p?.number,p?.message,p?.role]);
 return <div className="scBox scContact" data-contact-card="">
 <div className="scLine"><Icons.child/><div><b>{p?.name||(p?p.role:s.guardianName)||"İletişim"}</b> <small>{p?.role}</small><strong>{p?display(p.number):"Geçerli telefon yok"}</strong></div>
 {(list.length>1||(!p&&list.length>0))&&<button type="button" aria-expanded={more} onClick={()=>toggle(!more)}>Kişiler ({list.length})</button>}</div>
 {more&&list.map(item=><button type="button" key={item.number} onClick={()=>{pick(item.number);toggle(false);write(null)}}>{item.name} · {item.role} · {display(item.number)}</button>)}
 <div className="scPair">{p?<a data-student-action="" href={"tel:+"+p.number} aria-label={(p.name||p.role)+" "+display(p.number)+" ara"}><Phone/>Ara</a>:<button type="button" disabled>Ara</button>}
 <button type="button" data-student-action="" disabled={!p?.message} onClick={()=>p&& (onMessage?onMessage(p):write(draft===null?"Merhaba, "+s.name+" için Sprint Yüzme Okulundan iletişime geçiyoruz.":null))}><Icons.message/>Mesaj Gönder</button></div>
 {p&&!p.message&&<small>Bu kişi için mesaj izni kapalı.</small>}
 {draft!==null&&p?.message&&<><textarea aria-label="Mesaj metni" rows={4} value={draft} onChange={e=>write(e.target.value)}/>{draft.trim()&&<a data-student-action="" href={"https://wa.me/"+p.number+"?text="+encodeURIComponent(draft)} target="_blank" rel="noopener noreferrer">WhatsApp’ta aç · {display(p.number)}</a>}</>}
 </div>
}
export function FileContacts({s,onMessage,onContact}:{onContact?:(p:Contact|null)=>void;s:Identity;onMessage:(p:Contact)=>void}){
 const data=useDetail(s.id,true);
 return <Contacts s={s} links={data?.contacts} onMessage={onMessage} onContact={onContact}/>;
}
function date(d?:string){
 return d?new Date(d.slice(0,10)+"T12:00:00Z").toLocaleDateString("tr-TR",{day:"numeric",month:"short",year:"numeric",timeZone:"Europe/Istanbul"}):"—";
}
const tiles=[["Dijital dosya","note",""],["Yoklama","approval","#yoklama"],["Ödemeler","wallet","#odeme"],["Gelişim","chart","#gelisim"],["Telafi","calendar","#ders-hareketleri"],["Tüm işlemler","dashboard","#islemler"]] as const;
export function QuickStudent({s,back,go,status,inFile}:{s:Identity&{branchName?:string|null;groupName?:string|null;age?:number|null;studentNumber?:string|null;swimmingLevel?:string|null};back:()=>void;go:(path:string)=>void;status:string;inFile?:boolean}){
 const data=useDetail(s.id);
 const r=data?.rights;
 const count=data?.packageSize||0;
 const group=s.groupName||"Grup atanmadı";
 const label=s.branchName&&group.startsWith(s.branchName)?group.slice(s.branchName.length).replace(/^[ ·–-]+/,""):group;
 const [loading,wait]=useState("");
 function open(hash:string,title:string){wait(title);go("/ogrenciler/"+encodeURIComponent(s.id)+hash)}
 return <div className="scQuick">
 {!inFile&&<> <div className="scTop"><button type="button" onClick={back}>{inFile?"‹ Geri":"‹ Sonuçlar"}</button>Hızlı kart<button type="button" aria-label="İşlem menüsü" data-student-action="" onClick={()=>open("#islemler","Tüm işlemler")}>{loading?"Açılıyor…":"•••"}</button></div>
 <div className="scHero"><div className="scLine"><b>{s.name.split(/\s+/).filter(Boolean).map(x=>x[0]).filter((_,i,a)=>!i||i===a.length-1).join("").toLocaleUpperCase("tr")}</b><div><strong>{s.name}</strong><small>{[s.age!=null?s.age+" yaş":"",s.studentNumber].filter(Boolean).join(" · ")}</small></div><em data-active={status.startsWith("Aktif")}>{status.replace(" Öğrenci","")}</em></div>
 <div><Icons.branch/>{s.branchName||"Şube atanmadı"}</div><div><Icons.clock/>Grup · {label||group}</div>{data?.weekdays&&<div><Icons.calendar/>Katılım · {data.weekdays}</div>}</div>
 <Contacts s={s} links={data?.contacts}/></>}
 {inFile&&<div className="scInlineHead"><strong>Hızlı işlemler</strong><button type="button" onClick={back}>‹ Dosyaya dön</button></div>}
 {inFile&&<div className="scTiles" aria-label="Hızlı işlemler">{tiles.slice(1,5).map(([name,icon,hash])=>{
   const Icon=Icons[icon];return <button key={name} type="button" data-student-action="" onClick={()=>open(hash,name)}><Icon/>{name}</button>
 })}</div>}
 <div className="scBox scRights" role="status">{inFile&&<strong className="scRightsTitle">Ders özeti</strong>}{r?<><div className="scStats"><div>Kalan ders<strong>{r.normal}<small> / {count}</small></strong></div><div>Telafi hakkı<strong>{r.compensation}</strong></div><div>Toplam kalan<strong>{r.total}</strong></div></div>
 <div className="scBar" aria-hidden="true">{Array.from({length:Math.min(32,count)},(_,i)=><i key={i} style={{background:i<r.used*Math.min(32,count)/count?(inFile?"#008579":"#0965ee"):"#dbe8fb"}}/>)}</div>
 <div className="scData">Normal bitiş<b>{date(data?.normalEnd)}</b></div><div className="scData">Telafi bitiş<b>{data?.makeupEnd?date(data.makeupEnd):r.compensation?"Planlanacak":"—"}</b></div></>:data?.error||"Ders hakları yükleniyor…"}</div>
 {!inFile&&<div className="scTiles">{tiles.map(([name,icon,hash])=>{const Icon=Icons[icon];return <button key={name} type="button" data-student-action="" onClick={()=>open(hash,name)}><Icon/>{loading===name?"Açılıyor…":name}</button>})}</div>}
 <div className="scBox"><div className="scLine"><b>Kurs bilgileri</b><button type="button" data-student-action="" onClick={()=>open("#duzenle","Düzenle")}>Düzenle</button></div>
 <div className="scData">Seviye<b>{s.swimmingLevel||"Değerlendirilmedi"}</b></div>
 <div className="scData">Grup eğitmeni<b>{data?.coach||"—"}</b></div>
 <div className="scData">Sıradaki normal ders<b>{data?.next?date(data.next)+" · "+data.next.slice(11):"—"}</b></div>
 {data?.balance!=null&&<div className="scData">Kalan ödeme<b>{Number(data.balance).toLocaleString("tr-TR")} ₺</b></div>}</div></div>
}


export function NextLesson({id}:{id:string}){
 const detail=useDetail(id);
 const next=detail?.next;
 return <a href="#kurs-kaydi" className="dfNext">
  <Icons.calendar/>
  <span>Sıradaki normal ders<strong>{!detail?"Yükleniyor…":detail.error?"Programı kontrol edin":next?date(next)+" · "+next.slice(11):"Planlanmış ders yok"}</strong></span>
  <span aria-hidden="true">›</span>
 </a>
}
