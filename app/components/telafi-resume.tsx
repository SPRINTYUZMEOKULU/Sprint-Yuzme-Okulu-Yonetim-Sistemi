"use client";
import {useEffect,useState} from "react";
type Kind="plan"|"queue"|"cancel";
const paths={plan:"/telafi-yonetimi",queue:"/ders-operasyonlari/gecmis",cancel:"/ders-operasyonlari"};
const labels={plan:"Telafi planı",queue:"Mesaj sırası",cancel:"Ders iptali taslağı"};
const key=(actor:string,k:Kind)=>"sprint:resume:v1:"+actor+":"+k;
export function forget(actor:string,k:Kind){try{localStorage.removeItem(key(actor,k))}catch{}}
export function recall(actor:string,k:Kind){
 if(!actor)return null;
 try{
  const d=JSON.parse(localStorage.getItem(key(actor,k))||"null");
  if(!d)return null;
  if(!Number.isFinite(d.time)||Date.now()-d.time>86400000||d.time>Date.now()+60000){forget(actor,k);return null}
  const u=new URL(d.href,location.origin);
  if(u.origin!==location.origin||u.pathname!==paths[k])return null;
  return d;
 }catch{return null}
}
export function remember(actor:string,k:Kind,href:string,data:object){
 if(!actor)return false;
 try{localStorage.setItem(key(actor,k),JSON.stringify({...data,time:Date.now(),href}));return true}catch{return false}
}
export default function Resume({actor}:{actor:string}){
 const [links,setLinks]=useState<{kind:Kind;href:string;time:number}[]>([]);
 useEffect(()=>{function refresh(){
 const rows=(Object.keys(paths) as Kind[]).flatMap(kind=>{const d=recall(actor,kind);return d?[{kind,href:String(d.href),time:Number(d.time)}]:[]});
 setLinks(rows.sort((a,b)=>b.time-a.time))}refresh();window.addEventListener("pageshow",refresh);window.addEventListener("storage",refresh);return()=>{window.removeEventListener("pageshow",refresh);window.removeEventListener("storage",refresh)}},[actor]);
 if(!links.length)return null;
 return <section style={{display:"grid",gap:8,background:"#eef5ff",padding:14,borderRadius:16,color:"#163568",marginBottom:12}}>
 <strong>Kaldığın yerden devam et</strong><small>Bu cihazda 24 saat saklanır. Açmak kayıt veya gönderim yapmaz.</small>
 {links.map(({kind,href,time})=><div key={kind} style={{display:"flex",alignItems:"center",gap:8}}>
 <a style={{flex:1,padding:"12px 0",fontWeight:700,color:"#164faa"}} href={href}>{labels[kind]} · {new Date(time).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"})} →</a>
 <button type="button" style={{minHeight:44,padding:8}} onClick={()=>{if(!confirm("Bu cihazdaki devam bilgisi silinsin mi? Kayıtlı işlemler korunur."))return;forget(actor,kind);setLinks(x=>x.filter(l=>l.kind!==kind))}}>Kaldır</button></div>)}</section>
}