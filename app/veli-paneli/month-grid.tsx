"use client";
import {useState} from "react";

type Day={day:string;kind:string;status:string;hour:string};
export default function MonthGrid({rows,today}:{rows:Day[];today:string}){
  const months=[...new Set(rows.map(r=>r.day.slice(0,7)))].sort();
  const [selected,setSelected]=useState("");
  const month=months.includes(selected)?selected:months.find(m=>m>=today.slice(0,7))||months.at(-1);
  if(!month)return null;
  const index=months.indexOf(month);
  const first=new Date(month+"-01T12:00:00Z");
  const length=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const next=rows.find(r=>r.day>=today&&["regular","makeup"].includes(r.kind));
  return <section className="vCard spMonth" aria-label="Aylık ders takvimi">
    <div className="spMonths"><button type="button" disabled={!index} aria-label="Önceki ders ayı" onClick={()=>setSelected(months[index-1])}>‹</button>
    <strong aria-live="polite">{first.toLocaleDateString("tr-TR",{month:"long",year:"numeric",timeZone:"UTC"})}</strong>
    <button type="button" disabled={index===months.length-1} aria-label="Sonraki ders ayı" onClick={()=>setSelected(months[index+1])}>›</button></div>
    <div className="spDays">{["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"].map(d=><small key={d}>{d}</small>)}
    {Array.from({length},(_,i)=>{
      const day=month+"-"+String(i+1).padStart(2,"0");
      const list=rows.filter(r=>r.day===day);
      const style=i===0?{gridColumnStart:(first.getUTCDay()+6)%7+1}:undefined;
      return list.length?<a key={day} style={style} href={"#ders-"+day} aria-current={today===day?"date":undefined}
        aria-label={day+" "+list.map(r=>r.hour+" "+r.status).join(", ")}
        className={"vTag "+list[0].kind+(next?.day===day?" spNext":"")}>{i+1}</a>:<span key={day} style={style}>{i+1}</span>;
    })}</div>
  </section>;
}
