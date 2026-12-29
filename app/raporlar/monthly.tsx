"use client";
import {useState} from "react";
import ReportExports from "./report-exports";
export type Entry={date:string,status:string,time:string,coach:string};
export type Period={id:string,student:string,name:string,guardian:string,branch:string,group:string,days:string,period:string,total:number,entries:Entry[]};
const symbols:Record<string,string>={Geldi:"✓",Gelmedi:"×",Telafi:"T",İptal:"İ"};
export default function Monthly({rows,start,options,branch}:{branch?:string,rows:Period[],start:string,options:string[]}) {
 const [q,search]=useState("");
 const [filters,set]=useState<Record<string,string>>({});
 const [open,toggle]=useState(false);
 const month=new Date(start+"T12:00Z");
 function move(n:number){
  const url=new URL(location.href);
  const next=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+n,1));
  url.searchParams.set("from",next.toISOString().slice(0,10));
  location.assign(url.href);
 }
 const fields={
  Şube:(r:Period,e:Entry)=>r.branch,Grup:(r:Period,e:Entry)=>r.group,
  Dönem:(r:Period,e:Entry)=>r.period,
  Gün:(r:Period,e:Entry)=>new Date(e.date+"T12:00Z").toLocaleDateString("tr-TR",{weekday:"long",timeZone:"UTC"}),
  Saat:(r:Period,e:Entry)=>e.time,Eğitmen:(r:Period,e:Entry)=>e.coach
 };
 const visible=rows.filter(r=>(r.name+" "+r.guardian).toLocaleLowerCase("tr").includes(q.trim().toLocaleLowerCase("tr")))
 .map(r=>({...r,entries:r.entries.filter(e=>Object.entries(fields).every(([k,f])=>!filters[k]||filters[k]===f(r,e)))})).filter(r=>r.entries.length);
 const count=(list:Entry[],status:string)=>list.filter(e=>e.status===status).length;
 const all=visible.flatMap(r=>r.entries);
 const sheet={name:"Dönem ve Yoklama",rows:[["Öğrenci","Şube / Grup","Dönem","Paket ders","Katıldı","Gelmedi","Gün · Saat · Durum · Eğitmen"],...visible.map(r=>[r.name,r.branch+" / "+r.group,r.period,r.total||"—",count(r.entries,"Geldi"),count(r.entries,"Gelmedi"),r.entries.map(e=>[e.date.slice(8),e.time,e.status,e.coach].filter(Boolean).join(" ")).join("\n")])]};
 return <main className="monthlyReport">
 <style>{`
 .monthlyReport{max-width:740px;margin:auto;padding:14px;background:#f2f6fc;color:#102449;display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
 .monthlyReport :is(button,input,select),.monthlyReport article{background:white;border:1px solid #cddbed;border-radius:14px;padding:12px;color:inherit;font-size:16px;min-width:0;max-width:100%}
 .monthlyReport h1,.monthlyReport h3{margin:0}.monthlyReport nav,.monthlyReport header,.monthlyReport aside{display:flex;align-items:center;justify-content:space-between;gap:5px}
 .monthlyReport aside{background:#102c54;color:white;padding:16px;border-radius:16px;text-align:center}
 .monthlyReport aside b{font-size:24px;flex:1}.monthlyReport aside b+b{border-left:1px solid #ffffff55}
 .monthlyReport small{display:block;font-size:13px;font-weight:400;margin-top:4px}
 .monthlyReport article{overflow-wrap:anywhere}.monthlyReport article small{color:#52647c}
 .monthlyReport section.periodRow{border-top:1px solid #dae3ef;margin-top:12px;padding-top:12px}
 .monthlyReport header{font-size:19px;font-weight:750}
 .monthlyReport .dates{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;margin-top:10px}
 .monthlyReport i{font:700 14px/1.45 system-ui;text-align:center;border-radius:8px;background:#edf1f5;padding:5px 0}
 .monthlyReport [data-state=Geldi]{color:#086437;background:#d4fae6}.monthlyReport [data-state=Gelmedi]{color:#a31927;background:#ffe2e4}
 .monthlyReport [data-state=Telafi]{background:#fff1bf;color:#805000}.monthlyReport [data-state=İptal]{background:#dbecff;color:#164e98}
 .monthlyReport .sprintOut{background:transparent;padding:0}.monthlyReport .sprintOut :is(p,span,strong){color:#102449}
 `}</style>
 <h1>Rapor Merkezi</h1>
 <select aria-label="Rapor türü" value={sheet.name} onChange={e=>location.assign("/raporlar?reportType="+encodeURIComponent(e.target.value))}>{[sheet.name,...options].map(x=><option key={x}>{x}</option>)}</select>
 {branch&&<button onClick={()=>{const url=new URL(location.href);url.searchParams.delete("branch");location.assign(url.href)}}>{branch} ×</button>}
 <nav><button aria-label="Önceki ay" onClick={()=>move(-1)}>‹</button><b>{month.toLocaleDateString("tr-TR",{month:"long",year:"numeric",timeZone:"UTC"})}</b><button aria-label="Sonraki ay" onClick={()=>move(1)}>›</button><button aria-expanded={open} onClick={()=>toggle(!open)}>Filtrele {Object.values(filters).filter(Boolean).length||""}</button></nav>
 {open&&<>{Object.entries(fields).map(([k,f])=><select key={k} aria-label={k} value={filters[k]||""} onChange={ev=>set({...filters,[k]:ev.target.value})}><option value="">{k} · Tümü</option>{Array.from(new Set(rows.flatMap(r=>r.entries.map(e=>f(r,e))))).filter(Boolean).sort().map(v=><option key={v}>{v}</option>)}</select>)}<button onClick={()=>set({})}>Filtreleri temizle</button></>}
 <input type="search" placeholder="Öğrenci veya veli ara" value={q} onChange={e=>search(e.target.value)}/>
 <aside>{[[new Set(visible.map(r=>r.student)).size,"Öğrenci"],[count(all,"Geldi"),"Katılım"],[count(all,"Gelmedi"),"Devamsızlık"]].map(([n,label])=><b key={label}>{n}<small>{label}</small></b>)}</aside>
 {!visible.length&&<p>Bu seçimde ders bulunamadı.</p>}
 {Array.from(new Set(visible.map(r=>[r.branch,r.group,r.days].filter(Boolean).join(" • ")))).map(title=><article key={title}><h3>{title}</h3><small>✓ Geldi　× Gelmedi　T Telafi　İ İptal　– Yoklama yok</small>
 {visible.filter(r=>[r.branch,r.group,r.days].filter(Boolean).join(" • ")===title).map(r=><section className="periodRow" key={r.id}>
 <header>{r.name}<b>{count(r.entries,"Geldi")}/{count(r.entries,"Geldi")+count(r.entries,"Gelmedi")}</b></header>
 <small>Dönem　{r.period} · {r.total||"—"} ders</small>
 <div className="dates">{r.entries.map((e,i)=><i key={i} data-state={e.status} title={[e.date,e.time,e.status,e.coach].join(" ")}>{e.date.slice(8)}<br/>{symbols[e.status]||"–"}</i>)}</div>
 </section>)}</article>)}
 {!!visible.length&&<ReportExports key={JSON.stringify([q,filters])} monthly sheets={[sheet]} filename={"Sprint-Yoklama-"+start.slice(0,7)}/>}
 </main>
}
