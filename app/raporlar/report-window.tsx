"use client";
import Link from "next/link";
import {useState,useEffect} from "react";
import {flushSync} from "react-dom";

const preview=12;
type Props =
  | {kind:"requiredActions"; rows: Array<Record<"priority"|"subject"|"category"|"detail"|"href"|"action", string>>}
  | {kind:"assignmentRows"; rows: Array<Record<"id"|"name"|"branch"|"group"|"session"|"planned"|"assigned", string>>}
  | {kind:"lessonRows"; rows: Array<Record<"id"|"date"|"time"|"name"|"group"|"scope"|"planned"|"actual"|"status"|"note", string>>}
  | {kind:"uniqueNotes"; rows: Array<Record<"subject"|"detail"|"href", string>>}
;
function table(props:Props,limit:number){
  switch(props.kind){
    case "requiredActions": return (<div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Sıra</th><th>Öncelik</th><th>İlgili kayıt</th><th>Eksik / kontrol konusu</th><th>Yapılması gereken</th></tr></thead><tbody>{props.rows.slice(0,limit).map((r,i)=><tr key={`${r.subject}:${r.detail}`}><td>{i+1}</td><td><span className={r.priority === "Yüksek" ? "reportTag reportDanger" : "reportTag reportWarning"}>{r.priority}</span></td><td><strong>{r.subject}</strong><br/><small>{r.category}</small></td><td>{r.detail}</td><td><Link prefetch={false} className="detailLink" href={r.href}>{r.action} →</Link></td></tr>)}{!props.rows.length && <tr><td colSpan={5}>Seçilen kapsamda eksik işlem tespit edilmedi.</td></tr>}</tbody></table></div>);
    case "assignmentRows": return (<div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Öğrenci</th><th>Şube / grup</th><th>Seçili seans</th><th>Seans eğitmenleri</th><th>Öğrenci eğitmeni</th></tr></thead><tbody>{props.rows.slice(0,limit).map(r=><tr key={r.id}><td>{r.name}</td><td>{r.branch}<br/>{r.group}</td><td>{r.session}</td><td>{r.planned}</td><td>{r.assigned}</td></tr>)}</tbody></table></div>);
    case "lessonRows": return (<div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Tarih / saat</th><th>Öğrenci / grup</th><th>Mevcut plan eğitmeni</th><th>Yoklamadaki eğitmen</th><th>Yoklama</th><th>Ders notu</th></tr></thead><tbody>{props.rows.slice(0,limit).map(r=><tr key={r.id}><td>{r.date}<br/>{r.time}</td><td>{r.name}<br/>{r.group}<br/><small>{r.scope}</small></td><td>{r.planned}</td><td>{r.actual}</td><td>{r.status}</td><td>{r.note}</td></tr>)}</tbody></table></div>);
    case "uniqueNotes": return (<div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>İlgili kayıt</th><th>Kontrol notu</th><th>İşlem</th></tr></thead><tbody>{props.rows.slice(0,limit).map((n,i)=><tr key={i}><td>{n.subject}</td><td>{n.detail}</td><td><Link prefetch={false} href={n.href}>Kontrol et →</Link></td></tr>)}{!props.rows.length && <tr><td colSpan={3}>Eksik bulunmadı.</td></tr>}</tbody></table></div>);
  }
}

export default function ReportWindow(props:Props & {label:string}){
  const [count,setCount]=useState(preview);
  const [printing,setPrinting]=useState(false);
  useEffect(()=>{
    const before=()=>flushSync(()=>setPrinting(true));
    const after=()=>setPrinting(false);
    window.addEventListener("beforeprint",before);
    window.addEventListener("afterprint",after);
    return ()=>{window.removeEventListener("beforeprint",before);window.removeEventListener("afterprint",after)};
  },[]);
  const total=props.rows.length;
  const limit=printing?total:Math.min(count,total);
  return <>
    {table(props,limit)}
    {total>preview&&!printing&&<div role="group" aria-label={props.label} style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",padding:"12px 4px"}}>
      <span role="status" style={{fontSize:13,color:"#35506e",marginRight:"auto"}}>{limit} / {total} kayıt</span>
      {limit<total&&<button type="button" style={{minHeight:44,padding:"9px 13px",background:"#eef6ff",color:"#104e93",fontWeight:700,border:"1px solid #bed5ee",borderRadius:12,cursor:"pointer"}} onClick={()=>setCount(n=>n+50)}>{Math.min(50,total-limit)} kayıt daha göster</button>}
      <button type="button" style={{minHeight:44,padding:"9px 13px",background:"#eef6ff",color:"#104e93",fontWeight:700,border:"1px solid #bed5ee",borderRadius:12,cursor:"pointer"}} onClick={()=>setCount(limit<total?total:preview)}>{limit<total?"Tümünü göster":"İlk 12 kayda dön"}</button>
    </div>}
  </>;
}
