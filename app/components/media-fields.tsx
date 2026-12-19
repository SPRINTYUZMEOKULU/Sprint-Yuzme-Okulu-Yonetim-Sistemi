"use client";
import {useState} from "react";
import {channels,mediaKeys,notice,authority,type Choices} from "./media";
export default function MediaFields({initial={},onUpdate}:{initial?:Choices;onUpdate?:(v:Choices)=>void}){
 const [values,set]=useState<Choices>(initial);
 const [confirmed,confirm]=useState(false);
 function update(k:keyof Choices,v:"yes"|"no"){
  const next={...values,[k]:v};
  if(k==="capture"&&v==="no")for(const key of mediaKeys)next[key]="no";
  confirm(false);set(next);onUpdate?.(next);
 }
 return <fieldset className="sprintMedia">
 <style>{`.sprintMedia{margin:18px 0 8px;min-width:0;padding:14px;border:1px solid #cddff1;border-radius:16px;background:#f7fbff;color:#133562}
.sprintMedia legend{font-size:16px;font-weight:700;padding:0 5px}
.sprintMedia p{font:400 14px/1.5 system-ui;color:#385474;margin:6px 0}
.sprintMedia .mediaRow{display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding:9px 0;border-top:1px solid #dce7f2}
.sprintMedia .mediaRow strong{flex:1 1 180px;font-size:14px}
.sprintMedia .mediaRow label,.sprintMedia label.mediaConfirm{display:flex!important;align-items:center;flex-direction:row!important;justify-content:flex-start;gap:6px;margin:0!important;padding:6px!important;font-size:14px!important;cursor:pointer;min-height:42px;color:#163357}
.sprintMedia input[type=radio],.sprintMedia input[type=checkbox]{display:block!important;appearance:auto!important;position:static!important;opacity:1!important;width:18px!important;min-width:18px!important;max-width:18px!important;height:18px!important;min-height:18px!important;margin:0!important;padding:0!important;accent-color:#075cc3}
.sprintMedia label:has(input:checked){background:#dfedf9;border-radius:10px}
.sprintMedia label:has(input:disabled){opacity:.45}`}</style>
 <legend>Görsel izinleri · İsteğe bağlı</legend><p>{notice}</p>
 <p>Paylaşım için önce çekime izin verin. Çekime “Hayır” dediğinizde tüm kullanım izinleri kapanır.</p>
 {mediaKeys.map(k=><div className="mediaRow" role="group" aria-label={channels[k]} key={k}><strong>{channels[k]}</strong>
 {(["yes","no"] as const).map(v=><label key={v}><input type="radio" name={"media_"+k} value={v} disabled={v==="yes"&&k!=="capture"&&values.capture!=="yes"} checked={values[k]===v} onChange={()=>update(k,v)}/>{v==="yes"?"Evet":"Hayır"}</label>)}</div>)}
 {values.capture==="yes"&&<label className="mediaConfirm"><input type="checkbox" required name="mediaAuthority" value="yes" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>{authority}</label>}
 <button type="button" style={{border:0,background:"transparent",color:"#16539d",padding:"10px 0",fontSize:14}} onClick={()=>{confirm(false);set({});onUpdate?.({})}}>Seçimleri temizle</button>
 </fieldset>
}