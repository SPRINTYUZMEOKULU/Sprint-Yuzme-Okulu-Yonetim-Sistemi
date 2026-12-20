"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import "./coach-v3.css";
type Site={id:string;name:string;time?:string};
export default function Arrival({settings=false}:{settings?:boolean}){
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
 if(!site)return msg?<small>{msg}</small>:null;
 return <div className="cv3"><div className="hubLine"><select aria-label="Havuz" disabled={busy} value={site.id} onChange={e=>{pick(e.target.value);say("")}}>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
 {site.time?<strong className="cvOK">✓ {clock(site.time)}</strong>:!settings&&<button type="button" title="Konumunuz bir kez doğrulanır" disabled={busy} onClick={()=>arrive()}>{busy?"Kontrol…":"Ben geldim"}</button>}</div>
 {settings&&<> {site&&<details><summary>Konum ve bildirim testi</summary><p>Konum testi giriş oluşturmaz. Bildirim testi yalnız kendi hesabınıza kayıtlı cihazlara gider.</p><button type="button" disabled={busy} className="alt" onClick={()=>arrive(true)}>Konumu kontrol et</button><button type="button" disabled={busy} className="alt" onClick={async()=>{wait(true);try{const r=await fetch("/api/push/test",{method:"POST"});const d=await r.json();say(d.sent?"Bildirim servisi "+d.sent+" cihaz için testi kabul etti. Telefonunuzu kontrol edin.":"Bu hesaba bildirim iletilemedi. Telefonunuzdan bildirim iznini kontrol edin.")}catch{say("Test sonucu alınamadı.")}finally{wait(false)}}}>Kendime test bildirimi gönder</button></details>}
</>}
 {msg&&<small role="status">{msg}</small>}</div>
}
function clock(t:string){return new Date(t).toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"})}
type Member={id:string;name:string;role:string;visits:{pool:string;time:string}[]};
export function TeamHub({full=false}:{full?:boolean}){
 const [team,set]=useState<Member[]|null>(null),[error,fail]=useState(false);
 useEffect(()=>{let alive=true;async function load(){if(document.hidden)return;try{const r=await fetch("/api/ekip?view=team",{cache:"no-store"});if(!r.ok)throw Error();const d=await r.json();if(alive){set(d.team);fail(false)}}catch{if(alive)fail(true)}}
 void load();const t=setInterval(load,60000);window.addEventListener("focus",load);return()=>{alive=false;clearInterval(t);window.removeEventListener("focus",load)}},[]);
 const present=team?.filter(m=>m.visits.length)||[];
 return <div className="cv3 hub"><details open={full}><summary>Bugünkü havuz girişleri <b>{error?"!":team?present.length:"…"}</b></summary>
 <small>Çıkış takibi yapılmaz.</small>
 {error?<p role="alert">Liste güncellenemedi.</p>:team&&!present.length?<p>Bugün doğrulanmış giriş yok.</p>:null}
 {!error&&present.map(m=><Link className="hubPerson" key={m.id} href={"/personel-puantaj?personel="+m.id}>{m.name}{m.visits.map(v=><small key={v.time+v.pool}>{v.pool} · {clock(v.time)}</small>)}</Link>)}
 {!full&&<details><summary>Kendi girişimi yap</summary><Arrival/></details>}
 </details>
 {full?<> <h2 style={{fontSize:18,margin:"22px 0 10px"}}>Ekip rehberi</h2><div className="hubGrid">{team?.map(m=><Link className="hubPerson" key={m.id} href={"/personel-puantaj?personel="+m.id}><b>{m.name} ›</b><small>{m.role||"Personel"}{m.visits.length?" · ✓ "+clock(m.visits[0].time):""}</small></Link>)}</div></>:<Link href="/personel-puantaj">Antrenörler ›</Link>}</div>
}