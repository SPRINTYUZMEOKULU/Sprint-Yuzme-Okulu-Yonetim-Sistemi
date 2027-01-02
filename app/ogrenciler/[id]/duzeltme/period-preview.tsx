"use client";
import {useState} from "react";
import {calculatePlannedEndDate} from "./period-end";

function date(day?:string|null){
  return day?day.split("-").reverse().join("."):"—";
}
export default function PeriodPreview({start,end,lessons,days,currentEnd,today}:{
 start:string;end?:string|null;lessons:number;days:number[];currentEnd?:string|null;today:string
}){
 const [value,set]=useState(start);
 const first=currentEnd&&currentEnd>=today?new Date(Date.parse(currentEnd+"T00:00:00Z")+86400000).toISOString().slice(0,10):today;
 const valid=value&&value>=first&&lessons>0;
 const last=valid?calculatePlannedEndDate(value,lessons,days):null;
 return <>
  <div className="dfPeriod"><span>Eski dönem bitişi <b>{date(currentEnd)}</b></span>
  <span>Planlanan dönem <b>{date(start)} – {date(end)}</b></span></div>
  <label>Yeni başlangıç<input type="date" required min={first} name="start_date" value={value}
    onChange={e=>set(e.currentTarget.value)}/></label>
  <output aria-live="polite">{last?"Yeni bitiş · "+date(last)+" · "+lessons+" ders":!valid?"En erken başlangıç "+date(first):"Ders günlerinden bitiş hesaplanamadı."}</output>
  <small>Bu değişiklik yalnızca planlanmış dönemi etkiler.</small>
 </>
}
