"use client";
import {useState,type ReactNode} from "react";

type Slot={day:number;time:string;excluded:string[]};
type Extra={date:string;time:string};
export function LessonMonth({start,end,today,slots,extras}:{start:string;end:string;today:string;slots:Slot[];extras:Extra[]}){
  const min=[start,...extras.map(e=>e.date)].sort()[0].slice(0,7);
  const max=[end,...extras.map(e=>e.date)].sort().at(-1)!.slice(0,7);
  const [month,setMonth]=useState(today.slice(0,7)<min?min:today.slice(0,7)>max?max:today.slice(0,7));
  const first=new Date(month+"-01T12:00:00Z");
  const offset=(first.getUTCDay()+6)%7;
  const shift=(delta:number)=>new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+delta,1)).toISOString().slice(0,7);
  const length=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const days=Array.from({length},(_,i)=>{
    const date=month+"-"+String(i+1).padStart(2,"0");
    const times=date<start||date>end?[]:slots.filter(s=>s.day===(offset+i+1)%7&&!s.excluded.includes(date)).map(s=>s.time);
    for(const item of extras)if(item.date===date)times.push("Telafi · "+item.time);
    return {date,times};
  });
  return <div className="dfCalendar">
    <h3>Ders takvimi</h3>
    <div><button type="button" disabled={month<=min} aria-label="Önceki ay" onClick={()=>setMonth(shift(-1))}>‹</button>
    <strong aria-live="polite">{first.toLocaleDateString("tr-TR",{month:"long",year:"numeric",timeZone:"UTC"})}</strong>
    <button type="button" disabled={month>=max} aria-label="Sonraki ay" onClick={()=>setMonth(shift(1))}>›</button></div>
    <section aria-label="Haftalık plana göre ders günleri">
    {["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"].map(d=><small key={d}>{d}</small>)}
    {days.map(({date,times},i)=><span key={date} style={i===0?{gridColumnStart:offset+1}:undefined} aria-current={date===today?"date":undefined} data-course={!!times.length}>{i+1}</span>)}
    </section>
    <details><summary>Program saatleri · {days.filter(d=>d.times.length).length} gün</summary>
    {days.filter(d=>d.times.length).map(d=><div key={d.date}><span>{new Date(d.date+"T12:00:00Z").toLocaleDateString("tr-TR",{day:"numeric",weekday:"long",month:"short",timeZone:"UTC"})}</span><strong>{d.times.join(" / ")}</strong></div>)}
    </details>
  </div>
}

export function HistoryFilter({children}:{children:ReactNode}){
  const [q,setQ]=useState("");
  const [count,setCount]=useState<number>();
  return <div className="dfHistory">
   <input aria-label="İşlem geçmişinde ara" type="search" placeholder="İşlem veya tarih ara" value={q} onChange={e=>{
    const query=e.currentTarget.value;
    setQ(query);
    let hits=0;
    e.currentTarget.parentElement?.querySelectorAll("article").forEach(row=>{
      const match=(row.textContent||"").toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr"));
      row.toggleAttribute("data-filtered",!match);
      if(match)hits++;
    });
    setCount(hits);
   }}/>
   {q&&<p role="status">{count} işlem bulundu</p>}
   {children}
  </div>
}
export function NoteFilters(){
 const [filter,set]=useState("");
 return <div className="dfNotes">{[["","Tümü"],["coach","Antrenör"],["finance","Ödeme"],["health","Sağlık"],["crm","Kayıt"],["general","Genel"]].map(([id,title])=>
 <button key={id} type="button" aria-pressed={filter===id} onClick={e=>{
   set(id);
   let count=0;
   e.currentTarget.closest("#notlar")?.querySelectorAll<HTMLElement>(".managedNote").forEach(note=>{
     const hidden=!!id&&note.dataset.kind!==id;
     note.toggleAttribute("data-filtered",hidden);
     if(!hidden)count++;
   });
   const info=e.currentTarget.parentElement?.querySelector("output");
   if(info)info.textContent=id?count+" not":"";
 }}>{title}</button>)}<output/></div>
}
