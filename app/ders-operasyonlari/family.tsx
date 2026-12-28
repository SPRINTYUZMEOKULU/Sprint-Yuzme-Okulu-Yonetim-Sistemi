"use client";
import {useRef,useState} from "react";
import {reviewNotice,currentRecipient,openCurrentWhatsapp} from "@/lib/messaging/current-recipient";
import {verifyCancellationMessage,recordCancellationMessageOpened} from "./message-status";
type Entry={studentId:string;name:string;message:string;recipient:string;plan?:string;log?:string};
function number(s:string){const n=s.replace(/\D/g,"");return /^05\d{9}$/.test(n)?"9"+n:/^5\d{9}$/.test(n)?"90"+n:n}
export function families(rows:Entry[]){
 const groups=new Map<string,Entry[]>();
 for(const r of rows){
  const key=number(r.recipient||"");
  if(!/^\d{10,15}$/.test(key)||!r.message||!r.studentId)continue;
  const list=groups.get(key)||[];
  list.push(r);groups.set(key,list);
 }
 return Array.from(groups.values()).filter(a=>new Set(a.map(r=>r.studentId)).size>1)
}
async function planAction(row:Entry,action:string){
 const response=await fetch('/api/compensation-management',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:row.plan,message_id:row.log,student_id:row.studentId,expected_body:row.message})});
 const result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'Plan doğrulanamadı.');
}
export default function Family({rows,opened,refresh,disabled}:{rows:Entry[];opened?:(ids:string[])=>void;refresh?:()=>void;disabled:boolean}){
 const [selected,set]=useState<string[]>([]),[feedback,say]=useState(''),[busy,lock]=useState(false),[review,show]=useState<Entry[]>([]);
 const ref=useRef(false);
 const key=(r:Entry)=>r.studentId+'|'+r.message;
 async function run(list:Entry[],body:string,confirming=false){
  if(ref.current||disabled||list.length<2)return;
  if(!window.confirm(confirming?'Bu birleşik mesajı gerçekten gönderdiniz mi? Seçilenlerin gönderim kaydı ayrı ayrı güncellenecek.':'Seçilen öğrencilerin aynı veliye ait olduğunu ve bu numaranın tümü için doğru olduğunu doğruluyor musunuz?'))return;
  ref.current=true;lock(true);say('');
  try{
   if(confirming){
    let n=0;for(const row of list){try{await planAction(row,'confirm_sent');n++}catch{}}
    say(n+' / '+list.length+' gönderim kaydı doğrulandı. Eksik kalanları yeniden göndermeden önce kontrol edin.');show([]);refresh?.();return;
   }
   const outgoing=await reviewNotice(body,list[0].recipient);if(!outgoing)return;
   await openCurrentWhatsapp(list[0].studentId,list[0].recipient,outgoing,{rejectChangedRecipient:true,verify:async()=>{
    for(const r of list){
     if(r.plan)await planAction(r,'verify_message');
     else {const v=await verifyCancellationMessage(r);if(!v.ok)throw Error(v.message)}
     if(number(await currentRecipient(r.studentId,r.recipient))!==number(list[0].recipient))throw Error('Numaralar değişti. Listeyi yenileyin.');
    }
   }});
   set([]);
   if(list[0].plan){show(list);say('WhatsApp açıldı. Gönderimi kontrol edin.');return}
   opened?.(list.map(r=>r.studentId+r.message));
   const result=await Promise.all(list.map(r=>recordCancellationMessageOpened(r)));
   say(result.every(r=>r.ok)?'WhatsApp açıldı. Gönderilenleri Sohbet kontrolü bölümünden onaylayın.':'Bazı açılışlar kaydedilemedi. Tekrar göndermeden önce sohbeti kontrol edin.');
  }catch(e){say(e instanceof Error?e.message:'Bağlantıyı kontrol edin.')}finally{ref.current=false;lock(false)}
 }
 const groups=families(rows);
 if(!groups.length&&!feedback&&!review.length)return null;
 return <section className="tfPanel" style={{gridColumn:"1/-1",overflowWrap:"anywhere"}}>
 {feedback&&<p role="status">{feedback}</p>}
 {review.length>0&&<><strong>{review.map(r=>r.name).join(' · ')}</strong><button type="button" disabled={busy||disabled} onClick={()=>void run(review,'',true)}>Gönderdim · {review.length} kaydı onayla</button><button type="button" disabled={busy} onClick={()=>{show([]);say('Gönderim onaylanmadı.')}}>Göndermedim</button></>}
 {!review.length&&groups.length>0&&<details><summary style={{cursor:'pointer',padding:12,fontWeight:700}}>Kardeş mesajları · {groups.length} ortak numara</summary>
 <p>Yalnızca aynı veliye bağlı öğrencileri seçin. Seçilmeyenler ayrı kalır.</p>
 {groups.map(list=>{
 const chosen=list.filter(r=>selected.includes(key(r)));
 const body=['*SPRİNT YÜZME OKULU | AİLE BİLGİLENDİRMESİ*','Değerli Velimiz,',...chosen.map((r,i)=>{
 const clean=r.message.replace(/^\*SPRİNT YÜZME OKULU[^\n]*\*\n+/,'').replace(/^Değerli (Velimiz|Kursiyerimiz),\n+/,'').replace(/\n+\*Sprint Yüzme Okulu( Yönetimi)?\*$/,'').replace(/\n+Sorularınız için bu mesajı yanıtlayabilirsiniz\.$/,'');
 return (i+1)+'. '+(clean.includes(r.name)?'':'*'+r.name+'*\n')+clean;
 }),'*Sprint Yüzme Okulu Yönetimi*'].join('\n\n');
 const valid=chosen.length>1&&new Set(chosen.map(r=>r.studentId)).size===chosen.length;
 return <fieldset key={number(list[0].recipient)} style={{minWidth:0,border:'1px solid #c8d7e6',borderRadius:12}}>
 <legend>{list[0].recipient}</legend>
 {list.map((r,i)=><label key={i} style={{display:'flex',alignItems:'center',gap:10,minHeight:44}}><input type="checkbox" style={{width:20}} checked={chosen.includes(r)} disabled={busy||disabled} onChange={e=>set(e.target.checked?[...selected,key(r)]:selected.filter(x=>x!==key(r)))}/>{r.name}</label>)}
 {chosen.length>0&&<p style={{whiteSpace:'pre-wrap'}}>{body}</p>}
 {chosen.length>1&&!valid&&<p>Her öğrenci için tek mesaj seçin.</p>}
 {body.length>3000&&<p>Metin uzun. Daha az öğrenci seçin.</p>}
 <button type="button" disabled={disabled||busy||!valid||body.length>3000} onClick={()=>void run(chosen,body)}>Tek WhatsApp mesajı aç · {chosen.length}</button></fieldset>})}</details>}
 </section>
}