"use client";
import {useState} from "react";
import "../coach-v3.css";
export default function Skills({level}:{level:string}){
 const text=level.toLocaleLowerCase("tr-TR");
 const skills=/takım|altyapı|alt yapı/.test(text)?["Teknik","Tempo","Dönüşler","Dayanıklılık"]:/ileri/.test(text)?["Serbest stil","Sırtüstü","Kurbağalama","Kelebek","Dönüşler","Çıkışlar","Dayanıklılık"]:/başlangıç/.test(text)?["Suya uyum","Nefes kontrolü","Kayma","Ayak vuruşu"]:["Nefes kontrolü","Serbest stil","Sırtüstü"];
 const [scores,set]=useState<Record<string,string>>({}),[distance,metres]=useState(""),[busy,wait]=useState(false),[status,say]=useState("");
 return <div className="cv3"><section><b>Beceri değerlendirmesi · {level||"Temel beceriler"}</b>
 <details><summary>Seviye kriterleri</summary><p>Başlanmadı · Henüz çalışılmadı<br/>Gelişiyor · Destekle uyguluyor<br/>İyi · Bağımsız uyguluyor<br/>Çok iyi · Tekniği tutarlı biçimde sürdürüyor</p></details>
 {skills.map(skill=><div key={skill}><strong>{skill}</strong><div className="opts">{["Başlanmadı","Gelişiyor","İyi","Çok iyi"].map(v=><button type="button" disabled={busy} key={v} aria-pressed={scores[skill]===v} className={scores[skill]===v?"":"alt"} onClick={()=>{const next={...scores};if(next[skill]===v)delete next[skill];else next[skill]=v;set(next)}}>{v}</button>)}</div></div>)}
 <label>Kesintisiz yüzme (metre)<input type="number" min="1" max="20000" value={distance} disabled={busy} onChange={e=>metres(e.target.value)}/></label>
 <button type="button" className="alt" disabled={busy||(!distance&&!Object.keys(scores).length)} onClick={e=>{
 const t=e.currentTarget.form?.elements.namedItem("strengths") as HTMLTextAreaElement;if(!t)return;
 if(distance&&(!Number.isInteger(Number(distance))||Number(distance)<1||Number(distance)>20000))return say("Metre değerini kontrol edin.");
 const lines=[distance?"Kesintisiz yüzme · "+Number(distance)+" m":"",...Object.entries(scores).map(([k,v])=>k+" · "+v)].filter(Boolean);
 const next=[t.value.split("\n").filter(x=>!skills.concat("Kesintisiz yüzme").some(k=>x.startsWith(k+" · "))).join("\n").trim(),...lines].filter(Boolean).join("\n");
 if(next.length>900)return say("Gözlem metnini kısaltın.");t.value=next;say("Ölçümler gözlem alanına eklendi. Önizlemeden kontrol edin.")
 }}>Ölçümleri karneye ekle</button>
 <small>Yalnızca seçilen beceriler ve mesafe Sprint Asistan’a aktarılır. Aşağıdaki raporu kontrol ederek yönetime gönderin.</small>
 <button type="button" className="dark" disabled={busy||!Object.keys(scores).length} onClick={async e=>{
 const form=e.currentTarget.form;if(!form)return;
 const inputs=["strengths","focus","goal"].map(k=>form.elements.namedItem(k) as HTMLTextAreaElement);
 if(inputs.some(t=>t.value.trim())&&!confirm("Mevcut rapor metni taslakla değiştirilsin mi?"))return;
 const before=inputs.map(t=>t.value);wait(true);say("");
 try{
 const r=await fetch("/api/ekip",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"draft",scores:Object.entries(scores).map(([skill,value])=>({skill,value})),distance})});
 const d=await r.json();if(!r.ok||!d.fields)throw Error();
 if(inputs.some((t,i)=>t.value!==before[i]))return say("Yazdığınız değişiklikler korundu.");
 inputs.forEach(t=>{t.value=d.fields[t.name]});say("Taslak hazır. Sayısal sonuçlar için Ölçümleri karneye ekle seçeneğini kullanın.");
 }catch{say("Asistan yanıt vermedi. Değerlendirmeyi elle yazabilirsiniz.")}finally{wait(false)}
 }}>{busy?"Rapor hazırlanıyor…":"✧ Sprint Asistan ile rapor yaz"}</button>
 <small role="status">{status}</small></section></div>
}
export function Preview({name,month}:{name:string;month:string}){
 const [report,set]=useState<string[]>([]);
 return <div className="cv3"><button className="alt" type="button" onClick={e=>{
 const form=e.currentTarget.form;if(!form||!form.reportValidity())return;
 set(["strengths","focus","goal"].map(n=>(form.elements.namedItem(n) as HTMLTextAreaElement).value.trim()));
 e.currentTarget.parentElement?.querySelector("dialog")?.showModal();
 }}>Veli önizlemesini aç</button>
 <dialog className="cvDialog"><div className="cv3 cvInbox"><div className="cvCover"><small>{month} · VELİ ÖNİZLEMESİ</small><h2>{name}</h2>Gelişim karnesi</div>
 {report.map((r,i)=><section key={i}><b>{["Gözlem ve kazanımlar","Geliştirilecek beceriler","Sonraki ders hedefi"][i]}</b><div style={{whiteSpace:"pre-wrap"}}>{r}</div></section>)}
 <p>Rapor yönetici onayından sonra paylaşılır. Kurum içi mesajlar veliye gösterilmez.</p>
 <button type="button" onClick={e=>e.currentTarget.closest("dialog")?.close()}>Değerlendirmeye dön</button></div></dialog></div>
}
