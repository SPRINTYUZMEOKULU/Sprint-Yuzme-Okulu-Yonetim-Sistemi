"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import "../personel-puantaj/coach-v3.css";
type Person={id:string;full_name:string;role:string;unread:number};
type Msg={id:string;body:string;mime?:string;created_at:string;read_at?:string;sender_id:string};
async function api(query:string,body?:object){
 const r=await fetch("/api/ekip"+query,{cache:"no-store",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 const d=await r.json();if(!r.ok)throw Error(d.error);return d
}
export default function Inbox(){
 const [people,set]=useState<Person[]>([]),[id,choose]=useState(""),[error,say]=useState("");
 useEffect(()=>{api("").then(d=>{set(d.contacts);choose(new URLSearchParams(location.search).get("peer")||"")}).catch(e=>say(e.message))},[]);
 const peer=people.find(p=>p.id===id);
 return <main className="cv3"><Link href="/">‹ Ana sayfa</Link>
 {peer?<Conversation key={id} peer={peer} exit={()=>{choose("");history.replaceState(null,"","/ekip");api("").then(d=>set(d.contacts)).catch(e=>say(e.message))}}/>:<>
 <h2>Kurum içi mesajlar</h2><small>Özel görüşme başlatmak için bir alıcı seçin. Mesajlar veli panelinde görünmez.</small>
 {["Yönetime mesaj gönder","Ekip"].map((group,i)=><section key={group}><b>{group}</b>{people.filter(p=>["owner","admin","branch_manager"].includes(p.role)===!i).map(p=><button type="button" key={p.id} className="alt cvRow" onClick={()=>choose(p.id)}>{p.full_name||"Personel"}<span>{p.unread?p.unread+" yeni":""} ›</span></button>)}</section>)}</>}
 <div role="alert">{error}</div></main>
}
function Conversation({peer,exit}:{peer:Person;exit:()=>void}){
 const [rows,set]=useState<Msg[]>([]),[text,edit]=useState(""),[error,say]=useState(""),[clip,voice]=useState<Blob|null>(null),[url,preview]=useState(""),[recording,record]=useState(false),[busy,wait]=useState(false);
 const rec=useRef<MediaRecorder|null>(null),alive=useRef(false),seq=useRef(0),end=useRef<HTMLDivElement>(null);
 const target="?peer="+peer.id;
 async function load(){
 const n=++seq.current;
 try{
 const {rows}=await api(target);if(n!==seq.current||!alive.current)return;set(rows);
 const ids=rows.filter((m:Msg)=>m.sender_id===peer.id&&!m.read_at).map((m:Msg)=>m.id);
 if(ids.length&&!document.hidden)await api("",{action:"read",peer:peer.id,ids});
 }catch{say("Görüşme güncellenemedi.")}
 }
 useEffect(()=>{alive.current=true;void load();const timer=setInterval(()=>{if(!document.hidden)void load()},15000);return()=>{alive.current=false;clearInterval(timer);rec.current?.stream.getTracks().forEach(t=>t.stop())}},[peer.id]);
 useEffect(()=>{end.current?.scrollIntoView({block:"nearest"})},[rows.at(-1)?.id]);
 useEffect(()=>{if(!clip){preview("");return}const u=URL.createObjectURL(clip);preview(u);return()=>URL.revokeObjectURL(u)},[clip]);
 async function start(){
 let stream:MediaStream|undefined;say("");record(true);
 try{
 if(typeof MediaRecorder==="undefined")throw Error();
 const mimeType=["audio/webm","audio/mp4","audio/ogg"].find(m=>MediaRecorder.isTypeSupported(m));if(!mimeType)throw Error();
 stream=await navigator.mediaDevices.getUserMedia({audio:true});
 if(!alive.current){stream.getTracks().forEach(t=>t.stop());return}
 const r=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:48000});rec.current=r;const parts:Blob[]=[];
 r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
 r.onstop=()=>{r.stream.getTracks().forEach(t=>t.stop());if(!alive.current)return;record(false);const b=new Blob(parts,{type:mimeType});if(b.size&&b.size<=2100000)voice(b);else say("Kayıt boş veya uzun. Daha kısa deneyin.")};
 r.onerror=()=>{r.stream.getTracks().forEach(t=>t.stop());record(false);say("Mikrofon kaydı kesildi.")};
 r.start();setTimeout(()=>{if(r.state==="recording")r.stop()},60000)
 }catch{stream?.getTracks().forEach(t=>t.stop());record(false);say("Mikrofon iznini ve tarayıcınızın ses kaydı desteğini kontrol edin.")}
 }
 async function send(transcribe=false){
 if(busy||recording||(!text.trim()&&!clip))return;wait(true);say("");
 try{
 const encoded=clip?await new Promise<string>((ok,no)=>{const f=new FileReader();f.onload=()=>ok(String(f.result).split(",")[1]);f.onerror=no;f.readAsDataURL(clip)}):null;
 const result=await api("",{action:transcribe?"transcribe":"send",peer:peer.id,text,voice:encoded,mime:clip?.type});if(transcribe){if(!result.text)throw Error();edit(result.text);voice(null);return}voice(null);edit("");await load()
 }catch{say(transcribe?"Ses yazıya çevrilemedi. Kaydınız korundu.":"Gönderim doğrulanamadı. Yeniden göndermeden önce görüşmeyi kontrol edin.")}finally{wait(false)}
 }
 return <><section><button className="alt" disabled={busy||recording} onClick={exit}>‹ Tüm görüşmeler</button><b>{peer.full_name}</b><small>Kurum içi · Yalnızca seçtiğiniz alıcıya gider.</small></section>
 {rows.map(m=><article key={m.id} className={m.sender_id===peer.id?"":"mine"}>{m.body}{m.mime&&<audio controls preload="none" src={"/api/ekip"+target+"&view=audio&id="+m.id}/>}<small>{new Date(m.created_at).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"})} {m.sender_id!==peer.id&&m.read_at?"· Okundu":""}</small></article>)}
 <div ref={end}/><section className="composer"><textarea aria-label="Mesaj" disabled={busy} maxLength={2000} value={text} onChange={e=>edit(e.target.value)} placeholder="Mesaj yaz…"/>
 {clip?<><audio controls src={url}/><button className="dark" disabled={busy||!!text} onClick={()=>{if(confirm("Sesiniz yazıya çevrilmek üzere OpenAI hizmetine gönderilecek. Başarılı olursa yalnız metin taslakta kalacak. Devam edilsin mi?"))void send(true)}}>Sprint Asistan · Yazıya çevir</button><button disabled={busy} className="alt" onClick={()=>voice(null)}>Kaydı sil</button></>:<button className="alt" disabled={busy} onClick={()=>{if(recording){if(rec.current?.state==="recording")rec.current.stop()}else void start()}}>{recording?"Kaydı bitir ve dinle":"Sesli mesaj kaydet · 60 sn"}</button>}
 <button disabled={busy||recording||(!text.trim()&&!clip)} onClick={()=>void send()}>{busy?"Gönderiliyor…":"Gönder"}</button><small role="alert">{error}</small></section></>
}