"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import "./coach-v3.css";
type Site={id:string;name:string;time?:string};
export default function Arrival(){
 const [sites,set]=useState<Site[]>([]),[choice,pick]=useState(""),[busy,wait]=useState(false),[msg,say]=useState("");
 async function refresh(){
  const r=await fetch("/api/ekip?view=home",{cache:"no-store"});
  if(!r.ok)throw Error();set((await r.json()).branches);
 }
 useEffect(()=>{const update=()=>void refresh().catch(()=>say("Havuz listesi alınamadı."));update();window.addEventListener("focus",update);return ()=>window.removeEventListener("focus",update)},[]);
 const site=sites.find(s=>s.id===choice)||sites[0];
 function arrive(test=false){
  if(!site||busy)return;
  if(!navigator.geolocation){say("Konum servisi kullanılamıyor.");return}
  wait(true);say("");
  navigator.geolocation.getCurrentPosition(async ({coords})=>{
   try{
    const r=await fetch("/api/ekip",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:test?"check":"arrival",branch:site.id,latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy})});
    const data=await r.json();say(data.message||data.error);if(r.ok)await refresh();
   }catch{say("Giriş doğrulanamadı. Bağlantınızı kontrol edin.")}
   finally{wait(false)}
  },e=>{wait(false);say(e.code===1?"Telefonunuzda konum hizmetini ve bu site için konum iznini açın.":"Konum alınamadı. Tesisteyken tekrar deneyin.")},{enableHighAccuracy:true,maximumAge:0,timeout:15000});
 }
 return <div className="cv3"><section>
 <div className="cvRow"><b>{site?"Havuz girişi":"Kurum içi"}</b><Link href="/ekip">Ekip mesajları ›</Link></div>
 {site&&<><select aria-label="Havuz" disabled={busy} value={site.id} onChange={e=>{pick(e.target.value);say("")}}>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
 {site.time?<strong className="cvOK">✓ Havuz girişi doğrulandı · {new Date(site.time).toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"})}</strong>:<button type="button" disabled={busy} onClick={()=>arrive()}>{busy?"Konum doğrulanıyor…":"Ben geldim"}</button>}
 <small>Konumunuz dokunduğunuzda bir kez kontrol edilir. Yönetim havuzu ve saati görür. Varsa puantaj girişini seans kartından yapın.</small></>}
 {site&&<details><summary>Konum ve bildirim testi</summary><p>Konum testi giriş oluşturmaz. Bildirim testi yalnız kendi hesabınıza kayıtlı cihazlara gider.</p><button type="button" disabled={busy} className="alt" onClick={()=>arrive(true)}>Konumu kontrol et</button><button type="button" disabled={busy} className="alt" onClick={async()=>{wait(true);try{const r=await fetch("/api/push/test",{method:"POST"});const d=await r.json();say(d.sent?"Bildirim servisi "+d.sent+" cihaz için testi kabul etti. Telefonunuzu kontrol edin.":"Bu hesaba bildirim iletilemedi. Telefonunuzdan bildirim iznini kontrol edin.")}catch{say("Test sonucu alınamadı.")}finally{wait(false)}}}>Kendime test bildirimi gönder</button><Link href="/ayarlar/bildirimler">Bildirim ayarları ›</Link></details>}
 {msg&&<p role="status">{msg}</p>}</section></div>
}