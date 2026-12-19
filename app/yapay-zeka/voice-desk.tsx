"use client";
import {useEffect,useRef,useState} from "react";
import {normalizeAssistantText as norm} from "@/lib/assistant/commands";
import {voiceReport,voiceStudent} from "./voice-student";
import AttendancePanel from "./attendance-panel";
import Link from "next/link";

const numbers=["sifir","bir","iki","uc","dort","bes","alti","yedi","sekiz","dokuz"];
function parse(raw:string){
 const s:string=norm(raw).replace(/\bsaat (\d{1,2})\s+00\b/g,"saat $1:00").replace(/\bsaat (\d{1,2})[’']?(?:deki|daki|teki|taki|de|da|te|ta)\b/g,"saat $1").replace(/[.!?]+$/,"").trim();
 const m=s.match(/^(.+?)\s+(?:(\d+|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz)\s+)?(?:ders(?:lik)?\s+)?telafi\s+(?:ekle|ekleyelim|eklesin|tanimla)(?:\s+(?:neden|gerekce|sebep)\s+(.+))?$/);
 const q=s.match(/^(.+?)\s+(?:ders hak\w*|kalan ders\w*|kac dersi|ders sayisi)(?:\s+.*)?$/);
 if(m||q){
  const stem=(m?.[1]||q?.[1]||"").replace(/\s+icin$/,"").replace(/['’](?:nin|nun|in|un|ya|ye|a|e)$/,"").trim();
  return {kind:m?"makeup":"rights",stem,count:m?.[2]?(/^\d+$/.test(m[2])?Number(m[2]):numbers.indexOf(m[2])):1,reason:m?.[3]||""};
 }
 if(/\b(gelenler|geldi|geldiler|yoklama\w*|katildi)\b/.test(s)&&!/\b(gelmedi\w*|gelmeyen\w*|katilmadi\w*|dun|yarin|degil|haric)\b/.test(s)){
  const text=s.replace(/\bsaat\s+(on|yirmi)(?:\s+(bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz))?\b/g,(_,t,u)=>"saat "+((t==="on"?10:20)+(u?numbers.indexOf(u):0)))
    .replace(/\bsaat\s+([01]?\d|2[0-3])(?:\s+(30|15|45|bucuk))?(?![\d:.])/g,(_,hour,min)=>hour+":"+(min==="bucuk"?"30":min||"00"))
    .replace(/\b(?:bugunku|grub\w*|gelenler|gelen|olarak|isaretle\w*|yoklamada|geldi|geldiler|katildi|bugun)\b/g," ").replace(/^\s*[:,]\s*/,"").replace(/\s+/g," ").trim();
  return {kind:"attendance",text:text+" geldi"};
 }
 return null;
}
type Hit=Awaited<ReturnType<typeof voiceStudent>>[number];
export default function VoiceDesk({manage,reports,home}:{home?:boolean;manage:boolean;reports?:boolean}){
 const [answer,setAnswer]=useState<Awaited<ReturnType<typeof voiceReport>>>();
 const [raw,setRaw]=useState(""),[tip,setTip]=useState(""),[busy,setBusy]=useState(false),[listening,setListening]=useState(false);
 const [hits,setHits]=useState<Hit[]>([]),[selected,pick]=useState<Hit>(),[session,setSession]=useState("");
 const [makeup,setMakeup]=useState(false),[count,setCount]=useState(1),[reason,setReason]=useState(""),[done,setDone]=useState(false);
 const mic=useRef<any>(null),seq=useRef(0),lock=useRef(false);
 function stop(){const r=mic.current;mic.current=null;r?.abort();setListening(false);window.speechSynthesis?.cancel()}
 useEffect(()=>()=>{seq.current++;mic.current?.abort();mic.current=null;window.speechSynthesis?.cancel()},[]);
 function clear(){setAnswer(undefined);seq.current++;setTip("");setSession("");setHits([]);pick(undefined);setDone(false);setMakeup(false);window.speechSynthesis?.cancel()}
 function speak(text:string){if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){setTip("Sesli okuma desteklenmiyor.");return;}window.speechSynthesis.cancel();const msg=new SpeechSynthesisUtterance(text);msg.lang="tr-TR";window.speechSynthesis.speak(msg)}
 function choose(h:Hit,read:boolean){pick(h);if(read)speak(h.text)}
 async function run(input:string){
  if(lock.current)return;
  clear();const id=seq.current;setRaw(input);
  const phrase=norm(input).trim().replace(/[.!?]+$/,"").replace(/\s+/g," ");
  const pay=phrase.match(/^(.+?)\s+(?:odeme\w*|borc\w*|ne kadar odedi|ne kadar borcu)(?:\s+.*)?$/);
  const search=phrase.match(/^(?:ogrenci(?:yi)?|kursiyer)\s+(?:ara|bul)\s+(.+)$/)||phrase.match(/^(.+?)\s+(?:isimli ogrenciyi |ogrencisini )?(?:bul|ara)$/);
  const kind=/\bbugun\w*\b/.test(phrase)&&/bit(?:iyor|ecek|en)/.test(phrase)&&/ders|paket|donem/.test(phrase)?"ending":/^(?:bugun\w*|gunluk|operasyon).*(?:ozet|operasyon|program)/.test(phrase)?"daily":pay?"payment":search?"search":null;
  if(kind&&reports){
   setBusy(true);
   try{
    const result=await voiceReport(kind,(pay?.[1]||search?.[1]||"").replace(/(?:\s+icin|['’](?:nin|nun|in|un|yi|yu|i|u))$/,""));
    if(seq.current===id){setAnswer(result);speak(result.text)}
   }catch{setTip("Sorgu tamamlanamadı. Bağlantınızı kontrol edin.")}
   finally{setBusy(false)}
   return;
  }
  const p=parse(input);
  if(p?.kind==="attendance"&&p.text){setSession(p.text);return}
  if(!p?.stem||!manage){setTip("Komut anlaşılmadı veya bu işlem için yetkiniz yok. Örneklere bakın.");return}
  setBusy(true);
  try{
   let found=await voiceStudent(p.stem);
   if(!found.length){
    const alt=p.stem.replace(p.kind==="makeup"?/([aeiou])y[ae]$|([^aeiou])[ae]$/ : /([aeiou])n(?:in|un)$|([^aeiou])(?:in|un)$/,"$1$2");
    if(alt!==p.stem)found=await voiceStudent(alt);
    if(found.length)setTip("Ek ayrıldı. Doğru öğrenciyi seçin.");
   }else if(found.length===1&&seq.current===id)choose(found[0],p.kind==="rights");
   if(seq.current!==id)return;
   setHits(found);setMakeup(p.kind==="makeup");setCount(p.count??1);setReason(p.reason||"");
   if(!found.length)setTip("Aktif öğrenci bulunamadı. Adı ve soyadı düzeltip tekrar deneyin.");
   else if(found.length>1)setTip("Aynı isimde birden fazla öğrenci var. Numarayı kontrol edin.");
  }catch{setTip("Ders hakları doğrulanamadı. Yetkinizi ve bağlantıyı kontrol edin.")}
  finally{setBusy(false)}
 }
 function listen(){
  if(listening){stop();return}
  clear();const w=window as any,R=w.SpeechRecognition||w.webkitSpeechRecognition;
  if(!R){setTip("Ses tanıma desteklenmiyor. Klavyedeki mikrofonu veya yazılı komutu kullanın.");return}
  try{
   const r=new R();mic.current=r;r.lang="tr-TR";r.interimResults=false;r.continuous=false;
   r.onresult=(ev:any)=>{if(mic.current!==r)return;const input=ev.results[0][0].transcript.trim();mic.current=null;setListening(false);void run(input)};
   r.onerror=()=>{if(mic.current===r)setTip("Ses alınamadı. Mikrofon iznini kontrol edin veya yazın.")};
   r.onend=()=>{if(mic.current===r){mic.current=null;setListening(false)}};
   setListening(true);r.start();
  }catch{stop();setTip("Mikrofon başlatılamadı. Komutu yazabilirsiniz.")}
 }
 async function request(){
  if(lock.current||done||!selected?.eligible||!makeup||!reason.trim()||!Number.isInteger(count)||count<1||count>100)return;
  lock.current=true;setBusy(true);
  try{
   const res=await fetch("/api/lesson-adjustments",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({request_type:"individual_compensation",student_id:selected.id,branch_id:selected.branch,group_id:selected.group,lesson_count:count,reason:reason.trim(),description:"Asistan üzerinden bireysel telafi talebi"})});
   const data=await res.json();
   if(!res.ok||!data.ok){setTip(data.error||"Talep kaydedilemedi.");return}
   setDone(true);setTip(data.message||"Talep onaya gönderildi.");
  }catch{setTip("Sonuç doğrulanamadı. Yeniden denemeden önce Onay Merkezi’ni kontrol edin.")}
  finally{lock.current=false;setBusy(false)}
 }
 const btn={border:"1px solid #c7daee",borderRadius:12,padding:"10px 14px",minHeight:44,fontWeight:700,color:"#103867",background:"white",cursor:"pointer"};
 const primary={...btn,background:"#134f99",color:"white"};
 const box=useRef<HTMLDialogElement>(null);
 const desk=<details open={home} style={{borderRadius:16,background:"#eff6ff",padding:14,color:"#102e53",lineHeight:1.5,minWidth:0,overflowWrap:"anywhere"}} onToggle={e=>{if(!e.currentTarget.open)stop()}}>
 <summary style={{display:home?"none":undefined,fontWeight:750,cursor:"pointer",paddingBlock:8}}>Sesli komut · Türkçe</summary>
 <p>Bugün saat 19 grubunda gelenler Ayşe Yılmaz ve Ali Kaya</p>
 {manage&&<p>“Ali Kaya ders haklarını söyle” veya “Ali Kaya 2 telafi ekle gerekçe havuz iptali”</p>}
 {reports&&<div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
 {["Günlük operasyon özeti","Bugün kimlerin ders hakkı bitiyor?","Öğrenci ara Ali","Ali Kaya ödeme durumu"].map((v,i)=><button key={v} type="button" style={{...btn,textAlign:"left"}} disabled={busy||listening} onClick={()=>{if(i<2)void run(v);else{clear();setRaw(v)}}}>{v}</button>)}</div>}
 <small>Mikrofon tek komut dinler. Tarayıcı sesi kendi tanıma hizmetine iletebilir. Sorgu sonuçları ve ödeme bilgileri sesli okunur. İsterseniz aşağıya yazın.</small>
 <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBlock:10}}>
 <button type="button" style={primary} disabled={busy} onClick={listen}>{listening?"Dinlemeyi iptal et":"Konuş"}</button>
 <button type="button" style={btn} onClick={stop}>Sesi durdur</button></div>
 <textarea aria-label="Sesli komut metni" rows={2} style={{...btn,width:"100%",boxSizing:"border-box",fontSize:16,cursor:"text"}} value={raw} disabled={busy||listening} onChange={e=>{clear();setRaw(e.target.value)}}/>
 <button type="button" style={btn} disabled={busy||listening||!raw.trim()} onClick={()=>void run(raw)}>Komutu çalıştır</button>
 <div role="status">{busy?"İşleniyor…":listening?"Dinliyorum…":tip}</div>
 {answer&&<div aria-live="polite"><p>{answer.text}</p><button type="button" style={btn} onClick={()=>speak(answer.text)}>Tekrar dinle</button>
 {answer.rows.map((row,i)=><Link key={i} href={row.href} style={{display:"block",paddingBlock:12,borderBottom:"1px solid #cadbed",color:"#154982"}}>{row.label}</Link>)}</div>}
 {session&&<AttendancePanel text={session} previewOnly/>}
 {!selected&&hits.map(h=><button type="button" style={btn} key={h.id} onClick={()=>choose(h,!makeup)}>{h.label}</button>)}
 {selected&&<div><strong>{selected.label}</strong><p>{selected.text}</p>
 <Link href={"/ogrenciler/"+selected.id+"#ders-hareketleri"}>Ders hareketlerini aç</Link>
 <button type="button" style={btn} onClick={()=>speak(selected.text)}>Sesli oku</button>
 {makeup&&!done&&(selected.eligible?<fieldset disabled={busy} style={{border:0,minWidth:0,padding:0,display:"grid",gap:8}}>
 <legend>Telafi talebi · Dönem başlangıcı {selected.period}</legend>
 <label>Ders sayısı <input type="number" min={1} max={100} value={count||""} onChange={e=>setCount(Number(e.target.value))}/></label>
 <label>Gerekçe <input style={{width:"100%",boxSizing:"border-box"}} maxLength={250} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <button type="button" style={primary} disabled={!Number.isInteger(count)||count<1||count>100||!reason.trim()} onClick={request}>{count} ders için onaya gönder</button></fieldset>:<p>Önce aktif dönem ve başlangıç durumunu kontrol edin.</p>)}</div>}
 </details>;
 if(!home)return desk;
 return <div style={{gridColumn:"1/-1",minWidth:0,marginBlock:10}}>
 <button type="button" onClick={()=>{box.current?.showModal();if(!busy)listen()}} style={{...primary,display:"flex",alignItems:"center",gap:12,width:"100%",textAlign:"left",padding:"10px 15px",background:"linear-gradient(110deg,#092755,#07599d)",color:"white",borderRadius:16}}>
 <svg aria-hidden="true" width="42" height="42" viewBox="0 0 42 42" stroke="white" strokeWidth="2" fill="none" strokeLinecap="round"><circle cx="21" cy="21" r="20" fill="#087ecc" stroke="none"/><rect x="17" y="9" width="8" height="16" rx="4"/><path d="M12 20a9 9 0 0 0 18 0M21 29v4m-4 0h8"/></svg>
 <span>Sesli komut başlat<small style={{display:"block",fontWeight:400,color:"#deefff"}}>Tek komut dinler ve sesli yanıt verir</small></span></button>
 <dialog ref={box} aria-label="Sprint sesli asistan" onClose={()=>{stop();clear();setRaw("")}} style={{position:"fixed",margin:"auto",padding:0,width:"min(94vw,500px)",maxHeight:"88dvh",border:0,borderRadius:18,background:"#eff6ff",color:"#102e53",overflow:"auto"}}>
 <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 14px",position:"sticky",top:0,background:"#102e53",color:"white",zIndex:2}}><strong aria-live="polite">{listening?"Dinliyorum…":busy?"Kontrol ediyorum…":"Sprint Asistan"}</strong><button type="button" style={btn} onClick={()=>box.current?.close()}>Kapat</button></div>
 {desk}</dialog></div>
}
