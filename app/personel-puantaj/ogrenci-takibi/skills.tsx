"use client";
import {useState} from "react";
import "../coach-v3.css";
export default function Skills({level}:{level:string}){
 const text=level.toLocaleLowerCase("tr-TR");
 const skills=/takım|altyapı|alt yapı/.test(text)?["Teknik","Tempo","Dönüşler","Dayanıklılık"]:/ileri/.test(text)?["Serbest stil","Sırtüstü","Kurbağalama","Kelebek","Dönüşler","Çıkışlar","Dayanıklılık"]:/başlangıç/.test(text)?["Suya uyum","Nefes kontrolü","Kayma","Ayak vuruşu"]:["Nefes kontrolü","Serbest stil","Sırtüstü"];
 const [scores,set]=useState<Record<string,string>>({}),[distance,metres]=useState(""),[busy,wait]=useState(false),[status,say]=useState("");
 return <div className="cv3"><section><b>Beceri değerlendirmesi · {level||"Temel beceriler"}</b>
 {skills.map(skill=><div key={skill}><strong>{skill}</strong><div className="opts">{["Başlanmadı","Gelişiyor","İyi","Çok iyi"].map(v=><button type="button" disabled={busy} key={v} aria-pressed={scores[skill]===v} className={scores[skill]===v?"":"alt"} onClick={()=>set({...scores,[skill]:v})}>{v}</button>)}</div></div>)}
 <label>Kesintisiz yüzme (metre)<input type="number" min="1" max="20000" value={distance} disabled={busy} onChange={e=>metres(e.target.value)}/></label>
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
 inputs.forEach(t=>{t.value=d.fields[t.name]});say("Taslağı kontrol edin. Henüz paylaşılmadı.");
 }catch{say("Asistan yanıt vermedi. Değerlendirmeyi elle yazabilirsiniz.")}finally{wait(false)}
 }}>{busy?"Rapor hazırlanıyor…":"✧ Sprint Asistan ile rapor yaz"}</button>
 <small role="status">{status}</small></section></div>
}