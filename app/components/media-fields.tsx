"use client";
import {useState} from "react";
import {channels,mediaKeys,notice,authority,type Choices} from "./media";
export default function MediaFields({initial={},onUpdate}:{initial?:Choices;onUpdate?:(v:Choices)=>void}){
 const [values,set]=useState<Choices>(initial);
 const all=(v:"yes"|"no")=>mediaKeys.every(k=>values[k]===v);
 function choose(v:"yes"|"no"){
  const next:Choices={};
  for(const k of mediaKeys)next[k]=v;
  set(next);onUpdate?.(next);
 }
 function update(k:keyof Choices,v:"yes"|"no"){
  const next={...values,[k]:v};
  if(k==="capture"&&v==="no")for(const key of mediaKeys)next[key]="no";
  set(next);onUpdate?.(next);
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
.sprintMedia label:has(input:disabled){opacity:.45}
.sprintMedia .quickMedia{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0 6px}
.sprintMedia .quickMedia button{box-sizing:border-box!important;min-width:0!important;width:100%!important;padding:8px 2px!important;min-height:44px!important;font:600 14px/1.25 system-ui!important;white-space:normal!important;background:white!important;color:#123968!important;border:1px solid #afc8e2!important;border-radius:11px!important;cursor:pointer}
.sprintMedia .quickMedia button[aria-pressed=true]{background:#1058b7!important;color:white!important;border-color:#1058b7!important}
.sprintMedia details.mediaMore{margin:0;padding:0;border:none;background:transparent}
.sprintMedia details.mediaMore summary{cursor:pointer;color:#1557a1;font:500 13px/1.5 system-ui;padding:5px 0}`}</style>
 <legend>Fotoğraf ve video · İsteğe bağlı</legend>
 <p>Kendiniz veya yasal temsilcisi olduğunuz çocuk için çekime ve SPRİNT’in tanıtım için web sitesinde, Instagram’da, Facebook’ta, Google’da ve ücretli reklamlarda paylaşım yapmasına izin veriyor musunuz?</p>
 <div className="quickMedia">{(["yes","no"] as const).map(v=><button key={v} type="button" aria-pressed={all(v)} onClick={()=>choose(v)}>{v==="yes"?"İzin veriyorum":"İzin vermiyorum"}</button>)}</div>
 {values.capture==="yes"&&<input type="hidden" name="mediaAuthority" value="yes"/>}
 <details className="mediaMore"><summary>{!all("yes")&&!all("no")&&Object.keys(values).length?"Özel seçim · ":""}Ayrıntılar ve kanal tercihleri</summary><p>{notice}</p><p>{authority}</p>
 <p>Paylaşım için önce çekime izin verin. Çekime “Hayır” dediğinizde tüm kullanım izinleri kapanır.</p>
 {mediaKeys.map(k=><div className="mediaRow" role="group" aria-label={channels[k]} key={k}><strong>{channels[k]}</strong>
 {(["yes","no"] as const).map(v=><label key={v}><input type="radio" name={"media_"+k} value={v} disabled={v==="yes"&&k!=="capture"&&values.capture!=="yes"} checked={values[k]===v} onChange={()=>update(k,v)}/>{v==="yes"?"Evet":"Hayır"}</label>)}</div>)}
 <button type="button" style={{border:0,background:"transparent",color:"#16539d",padding:"10px 0",fontSize:14}} onClick={()=>{set({});onUpdate?.({})}}>Seçimleri temizle</button>
 </details></fieldset>
}