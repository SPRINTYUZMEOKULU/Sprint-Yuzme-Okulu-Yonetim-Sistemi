"use client";
import Resume,{recall,remember,forget} from "@/app/components/telafi-resume";

import {openCurrentWhatsapp} from "@/lib/messaging/current-recipient";
import {FirstDesk} from "../dispatch";
import Family from "../family";
import Link from "next/link";
import {useRouter} from "next/navigation";
import Desk from "../../telafi-yonetimi/desk";
import {useState,useEffect} from "react";
import {makeupCollisionReason} from "@/lib/lesson-operations/outcomes";
import type {HistorySession,HistoryStudent} from "@/lib/lesson-operations/history";
import {verifyCancellationMessage,recordCancellationMessageOpened,confirmCancellationMessageSent} from "../message-status";
import {verifyFirstDraft,prepareSavedMakeupMessages} from "../actions";
const sent=(status:string)=>["sent","delivered","read"].includes(status);
const date=(value:string)=>{
 const parsed=new Date(typeof value==="string"&&value.length===10?value+"T12:00:00+03:00":value);
 return Number.isFinite(parsed.getTime()) ? new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",day:"2-digit",month:"2-digit",year:"numeric"}).format(parsed) : "Tarih doğrulanamadı";
};
export default function HistoryClient({sessions,truncated,first,firstError,simulation=false,actor=""}:{actor?:string;simulation?:boolean;firstError:boolean;first:{plan?:{enrollmentId:string;groupId:string;groupName:string;slots?:{day:number;time:string}[];days:number[];total:number;end:string|null};id:string;studentId:string;name:string;date:string;status:string;body:string;recipient:string}[];sessions:HistorySession[];truncated:boolean}){
 const router=useRouter();
 const [editing,setEditing]=useState("");
 const [updated,setUpdated]=useState<string[]>([]);
 const [resumeReady,setResumeReady]=useState(false);
 const [expand,setExpand]=useState(simulation);
 const [later,setLater]=useState<string[]>([]);
 const [example,setExample]=useState<HistoryStudent|null>(null);
 const approveMessage=simulation?async(_input:{studentId:string;message:string})=>({ok:true,message:'Test onayı kaydedildi.'}):confirmCancellationMessageSent;
 const [checked,setChecked]=useState<string[]>([]);
 useEffect(()=>{if(simulation){setFilter("ready");return}const p=new URLSearchParams(window.location.search),f=p.get('durum')||'',d=p.get('tarih')||'';
 if(['ready','opened','missing','first','sent','processed','skipped','pending'].includes(f))setFilter(f);
 if(/^\d{4}-\d\d-\d\d$/.test(d))setSelectedDate(d);
 const saved=recall(actor,'queue');
 if(saved&&Array.isArray(saved.later)){
   const restored=sessions.flatMap(s=>s.students.map(r=>({id:s.key+'|'+r.studentId,k:messageKey(r)}))).filter(x=>saved.later.includes(x.id)).sort((a,b)=>saved.later.indexOf(a.id)-saved.later.indexOf(b.id));
   setLater(restored.map(x=>x.k));
 }
 setExpand(!!f||!!d);setResumeReady(true)},[]);

 const [selectedDate,setSelectedDate]=useState("");const [filter,setFilter]=useState("all");const [query,setQuery]=useState("");const [feedback,setFeedback]=useState("");const [busy,setBusy]=useState<string|null>(null);const [confirmed,setConfirmed]=useState<string[]>([]);
 const [rowFeedback,setRowFeedback]=useState<Record<string,string>>({});
 const messageKey=(row:HistoryStudent)=>row.studentId+(row.message||"");
 const [opened,setOpened]=useState<string[]>([]);
 const wasOpened=(row:HistoryStudent)=>row.opened||opened.includes(messageKey(row));
 const isSent=(row:HistoryStudent)=>sent(row.messageStatus)||confirmed.includes(messageKey(row));
 async function prepareSession(session:HistorySession){
  if(busy)return;
  setBusy(session.key);
  try{
   const result=await prepareSavedMakeupMessages({scheduleId:session.scheduleId,date:session.date});
   setFeedback(result.message);
   if(result.ok)router.refresh();
  }catch{setFeedback("Mesaj hazırlama işlemi doğrulanamadı. Sayfayı yenileyin.");}
  finally{setBusy(null);}
 }
 async function confirm(row:HistoryStudent){
  if(busy||!row.message||!simulation&&!window.confirm(`${row.name} için bu mesajı WhatsApp’ta gönderdiniz mi?`))return;
  setBusy(messageKey(row));
  try{const result=await approveMessage({studentId:row.studentId,message:row.message});if(result.ok){setConfirmed(prev=>[...prev,messageKey(row)]);}setFeedback(`${row.name}: ${result.message}`);}catch{setFeedback("Gönderim kaydedilemedi; tekrar deneyin.");}finally{setBusy(null);}
 }
 async function open(row:HistoryStudent){
  if(busy||!row.message || isSent(row))return;
  if(simulation){setFeedback("");setExample(row);setOpened(prev=>[...prev,messageKey(row)]);return}
  const message = row.message;
  if(!window.confirm(`${row.name} · ${row.recipient}\n\n${message}\n\nBu mesaj WhatsApp’ta açılsın mı?`))return;
  setBusy("opening:"+messageKey(row));
  setRowFeedback(prev=>({...prev,[messageKey(row)]:"WhatsApp açılıyor…"}));
  try{
   await openCurrentWhatsapp(row.studentId,row.recipient,message,{
     rejectChangedRecipient:true,
    beforeNavigate:async()=>{
     const recorded=await recordCancellationMessageOpened({studentId:row.studentId,message});
     if(!recorded.ok)throw new Error("Açma isteği kaydedilemedi. Sıra korunuyor. Tekrar deneyin.");
    },
     verify:async()=>{
      const result=await verifyCancellationMessage({studentId:row.studentId,message});
      if(!result.ok)throw new Error(result.message);
     },
   });
   setOpened(prev=>[...prev,messageKey(row)]);
   setFeedback(`${row.name} · WhatsApp açma isteği kaydedildi. Gönderimi sohbetten kontrol edin.`);
   setRowFeedback(prev=>({...prev,[messageKey(row)]:"WhatsApp açıldı. Sıra ilerledi. Onayı daha sonra verebilirsiniz."}));

  }catch(error){const text=error instanceof Error?error.message:"Güncel telefon doğrulanamadı.";setFeedback(text);setRowFeedback(prev=>({...prev,[messageKey(row)]:text}));}finally{setBusy(null);}
 }

 useEffect(()=>{
  if(!resumeReady||simulation||!actor||busy)return;
  const params=new URLSearchParams({durum:filter});if(selectedDate)params.set('tarih',selectedDate);
  const href='/ders-operasyonlari/gecmis?'+params.toString();
  const order=later.flatMap(k=>sessions.flatMap(s=>s.students.filter(r=>messageKey(r)===k&&!wasOpened(r)&&!isSent(r)).map(r=>s.key+'|'+r.studentId)));
  if(filter==='all'&&!selectedDate&&!later.length){if(location.search.includes('durum='))window.history.replaceState(null,'',location.pathname);return;}
  if(!remember(actor,'queue',href,{later:order}))setFeedback("Bu cihazda sıra saklanamadı.");
  if(location.search!=='?'+params.toString())window.history.replaceState(null,'',href);
 },[resumeReady,actor,busy,later,selectedDate,filter,opened,confirmed,simulation]);
 const visible=sessions.filter(s=>!selectedDate||s.date===selectedDate).map(session=>({...session,visible:session.students.filter(row=>(!query||`${row.name} ${session.groupName}`.toLocaleLowerCase("tr-TR").includes(query.toLocaleLowerCase("tr-TR")))&&(filter==="all"||filter==="skipped"&&row.status==="skipped"||filter==="processed"&&row.status==="processed"||filter==="pending"&&Boolean(row.message)&&!isSent(row)||filter==="ready"&&Boolean(row.message&&row.recipient)&&!isSent(row)&&!wasOpened(row)||filter==="missing"&&Boolean(row.message&&!row.recipient)&&!isSent(row)||filter==="opened"&&Boolean(row.message)&&!isSent(row)&&wasOpened(row)||filter==="sent"&&isSent(row)))})).filter(s=>s.visible.length);
 const scope=sessions.filter(s=>!selectedDate||s.date===selectedDate).flatMap(s=>s.students.filter(r=>!query||`${r.name} ${s.groupName}`.toLocaleLowerCase('tr-TR').includes(query.toLocaleLowerCase('tr-TR'))));
 const unique=(rows:HistoryStudent[])=>Array.from(new Map(rows.map(r=>[messageKey(r),r])).values());
 const pending=unique(scope.filter(r=>r.message&&r.recipient&&!isSent(r)));
 const review=pending.filter(wasOpened);
 const ready=pending.filter(r=>!wasOpened(r));
 const queue=unique(visible.flatMap(s=>s.visible).filter(r=>r.message&&r.recipient&&!isSent(r)&&!wasOpened(r))).sort((a,b)=>later.indexOf(messageKey(a))-later.indexOf(messageKey(b)));
 function switchQueue(next:string){
   setChecked([]);setFilter(next);setExpand(true);setExample(null);setFeedback('');
   if(!simulation){const url=new URL(window.location.href);url.searchParams.set('durum',next);if(selectedDate)url.searchParams.set('tarih',selectedDate);else url.searchParams.delete('tarih');window.history.replaceState(null,'',url)}
 }
 const chosen=Array.from(new Map(review.filter(r=>checked.includes(messageKey(r))).map(r=>[messageKey(r),r])).values());
 async function approve(){
 if(busy||!chosen.length||!simulation&&!window.confirm(chosen.map(r=>r.name).join(", ")+" için seçilen "+chosen.length+" mesajı WhatsApp’ta gönderdiğinizi doğruluyor musunuz? Yeniden mesaj gönderilmez."))return;
 setBusy("batch");let n=0;
 try{for(const r of chosen){const result=await approveMessage({studentId:r.studentId,message:r.message!});if(!result.ok)break;setConfirmed(prev=>[...prev,messageKey(r)]);n++}}
 finally{setBusy(null);setChecked([]);setFeedback(n+" gönderim onaylandı. "+(n<chosen.length?"Kalan mesajları geçmişten kontrol edin.":""))}
 }
 const starters=first.filter(r=>(!selectedDate||r.date===selectedDate)&&r.name.toLocaleLowerCase("tr").includes(query.toLocaleLowerCase("tr")));
 return <main translate="no" className="history"><Desk planHref={selectedDate?"/telafi-yonetimi?iptal="+encodeURIComponent(selectedDate)+"#planla":undefined} active={['ready','opened','first','missing','sent'].includes(filter)?'mesajlar':'gecmis'}/><nav aria-label="İşlem kısayolları"><Link href="/operasyon-plani">← Operasyon Planı</Link><Link href="/ders-operasyonlari">Yeni ders iptali</Link><Link href="/telafi-yonetimi">Telafi Merkezi</Link><Link href="/hazir-mesajlar">Mesaj Merkezi</Link></nav><header><span>SPRİNTOS · İŞLEM TAKİBİ</span><h1>İşlem Geçmişi / Sonuçlar</h1><p>İptal, telafi, atlanan kursiyer ve mesaj durumlarını işlemi yeniden uygulamadan görüntüleyin.</p></header>{filter!=="first"&&<section className="stats" aria-label="Filtrelenen sonuçların özeti"><div><strong>{visible.length}</strong><span>Seans</span></div><div><strong>{visible.flatMap(s=>s.visible).filter(r=>r.status==="processed").length}</strong><span>İşlem uygulandı</span></div><div><strong>{visible.flatMap(s=>s.visible).filter(r=>r.status==="skipped").length}</strong><span>İşlem uygulanmadı</span></div><div><strong>{visible.flatMap(s=>s.visible).filter(r=>r.message&&!isSent(r)).length}</strong><span>Mesaj onayı bekliyor</span></div></section>}<details className="notice"><summary>Kayıt kapsamı ve geçmiş veriler</summary><p>Son 30 günün kayıtları gösterilir. Eski işlemlerde atlanan isimler saklanmadığı için geriye dönük atlanan listesi oluşturulamaz. Yeni işlemlerde isim ve gerekçeler burada saklanır.{truncated&&" Kayıt sınırına ulaşıldı; bu görünüm en yeni 1.000 işlem/mesaj kaydıyla sınırlıdır."}</p></details><section className="filters"><button type="button" className="reset" disabled={!!busy} onClick={()=>{setSelectedDate(new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date()));setQuery("");setFilter("pending");}}>Bugün onay bekleyenler</button><button type="button" className="reset" disabled={!!busy} onClick={()=>{setQuery("");switchQueue("opened");}}>Sohbeti kontrol edilecekler</button></section><section className="filters"><label>Tarih<input type="date" value={selectedDate} onChange={e=>setSelectedDate(e.target.value)}/></label><label>Kursiyer / grup ara<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="İsim veya grup"/></label><label>Durum<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Tüm sonuçlar</option><option value="skipped">İşlem uygulanmayanlar</option><option value="processed">İşlem uygulananlar</option><option value="ready">Sırada · Açılmamış</option><option value="missing">Telefon eksik</option><option value="first">İlk ders mesajları</option><option value="pending">Mesaj onayı bekleyenler</option><option value="opened">Açılmış, onay bekleyenler</option><option value="sent">Gönderimi kaydedilenler</option></select></label><button type="button" className="reset" onClick={()=>{setSelectedDate("");setQuery("");setFilter("all");}}>Filtreleri temizle</button></section>{feedback&&<p role="status" className="notice">{feedback}</p>}<div className="tfPanel">
 {filter==="first"?<><h2>İlk dersler · {starters.length}</h2><p>Başlangıç bekleyen {starters.filter(r=>r.plan&&!updated.includes(r.id)).length} kişi · Tarih seçmek için öğrenci satırını açın.</p>{firstError&&<p role="alert">Mesajlar yüklenemedi.</p>}{starters.map(r=><details key={r.id}><summary>{r.name} · {date(r.date)} · {updated.includes(r.id)?"Güncellendi":sent(r.status)?"Onaylı":r.plan?"Başlangıç bekliyor":"Geçmiş kayıt"}</summary><Link href={'/ogrenciler/'+r.studentId}>{r.name}</Link><p>{r.recipient}</p>{!r.plan&&<p>Bu kayıt için bekleyen bir başlangıç doğrulanamadı. Eski mesajı göndermeden öğrenci dosyasını kontrol edin.</p>}
 {r.plan&&editing===r.id?<FirstDesk historyMode key={r.id} items={[{...r.plan,studentId:r.studentId,studentName:r.name,message:r.body,recipient:r.recipient}]} date={r.date} reason="İptal edilen ilk dersin başlangıcı değiştirildi." prepared={false} prepare={()=>{}} disabled={!!busy} status="" onSaved={()=>setUpdated(old=>[...old,r.id])}/>:<>
 {r.plan&&!updated.includes(r.id)&&<button disabled={!!busy} onClick={()=>setEditing(r.id)}>Başlangıç tarihini düzenle</button>}
 <p className="preview">{r.body}</p></>}
 {r.plan&&!updated.includes(r.id)&&r.status==="prepared"&&r.recipient&&<button disabled={!!busy} onClick={async()=>{if(!window.confirm(r.name+' için bu ilk ders mesajı güncel mi? WhatsApp açılsın mı?'))return;setBusy(r.id);try{await openCurrentWhatsapp(r.studentId,r.recipient,r.body,{rejectChangedRecipient:true,verify:async()=>{if(!await verifyFirstDraft(r.id,r.body,r.studentId))throw Error('Taslak güncel değil.')}});setFeedback('İlk ders sohbeti açıldı. Gönderim doğrulanmadı.')}catch{setFeedback('Taslak veya alıcı doğrulanamadı. Dosyayı kontrol edin.')}finally{setBusy(null)}}}>WhatsApp’ta aç</button>}</details>)}</>:<>
 {!simulation&&<Family disabled={!!busy} rows={queue.map(r=>({studentId:r.studentId,name:r.name,message:r.message||"",recipient:r.recipient||""}))} opened={ids=>setOpened(p=>[...p,...ids])}/>}<strong>{ready.length} sırada · {review.length} sohbet kontrol bekliyor</strong>
 {queue.length>0&&<button disabled={!!busy} onClick={()=>void open(queue[0])}>Sıradaki · {queue[0].name} →</button>}
 <button onClick={()=>setExpand(!expand)}>{expand?'Listeleri kapat':'Tüm öğrenci listelerini aç'}</button>
 {queue.length>1&&<button disabled={!!busy} onClick={()=>{const k=messageKey(queue[0]);setLater(x=>[...x.filter(i=>i!==k),k]);setFeedback(queue[0].name+" açılmadan sıranın sonuna alındı.")}}>Sona bırak</button>}
 {filter!=="ready"&&<button disabled={!!busy} onClick={()=>switchQueue("ready")}>Gönderim sırasına dön ({ready.length})</button>}
 {filter==="ready"&&!queue.length&&<p role="status">Açılmamış mesaj kalmadı. Açılan mesajlar otomatik olarak gönderildi sayılmaz.</p>}
 <button disabled={!!busy} onClick={()=>switchQueue("opened")}>Sohbet kontrolü ({review.length})</button>
 {simulation&&example&&<p role="status">Test sohbeti · {example.name} · {example.message}</p>}
 {filter==='opened'&&<><p>Yalnızca gönderdiğinizi doğruladığınız mesajları seçin.</p><button disabled={!!busy||!chosen.length} onClick={()=>void approve()}>Seçilenleri onayla · {chosen.length}</button></>}
 </>}</div>
 {filter!=="first"&&!visible.length&&<section className="card">{filter==='ready'?'Bu filtrede bekleyen gönderim yok.':'Seçilen filtrelere uygun kayıt bulunamadı.'}</section>}{visible.map(session=><details className="card" key={session.key+String(expand)} open={expand}><summary><strong>{date(session.date)} · {session.time} · {session.groupName}</strong><small>{session.visible.filter(s=>s.status==="processed").length} işlem uygulandı · {session.hasSkippedRecords?`${session.visible.filter(s=>s.status==="skipped").length} işlem uygulanmadı`:"Atlanan bilgisi kaydedilmemiş"}</small>{Array.from(new Set(session.visible.filter(s=>s.status==="skipped").map(s=>s.reason))).map(reason=><small key={reason} style={{display:"block",color:"#834500",whiteSpace:"normal"}}>• {reason}</small>)}</summary>{session.students.some(row=>!row.message&&((row.status==="processed"&&row.compensationDate)||(row.status==="skipped"&&row.reason===makeupCollisionReason)))&&<div className="actions"><button type="button" disabled={Boolean(busy)} onClick={()=>void prepareSession(session)}>{busy===session.key?"Hazırlanıyor…":"İptal ve telafi mesajlarını hazırla"}</button></div>}{session.visible.some(row=>row.message&&row.recipient&&!isSent(row)&&!wasOpened(row))&&<div className="actions">
  <button type="button" disabled={Boolean(busy)} onClick={()=>{
   const next=queue.find(r=>session.visible.some(row=>messageKey(row)===messageKey(r)));
   if(next)void open(next);
  }}>Sıradaki WhatsApp mesajını aç</button>
 </div>}{session.visible.map(row=><article key={row.studentId}><div className="rowHead">{simulation?<b>{row.name}</b>:<Link href={`/ogrenciler/${row.studentId}`}>{row.name}</Link>}<b className={row.status}>{row.status==="skipped"?"İşlem uygulanmadı":"İptal / telafi işlendi"}</b></div><p>{row.reason}</p>{row.compensationDate&&<p>Telafi tarihi: <strong>{date(row.compensationDate)}</strong></p>}{row.message&&<div className="message">{filter==='opened'&&!isSent(row)&&row.recipient&&<label><input type="checkbox" disabled={!!busy} checked={checked.includes(messageKey(row))} onChange={e=>setChecked(e.target.checked?[...checked,messageKey(row)]:checked.filter(k=>k!==messageKey(row)))}/> Gönderdim</label>}<strong>{isSent(row)?"Gönderildi · Kayıtlı":wasOpened(row)?"Daha önce açıldı · Önce sohbeti kontrol edin":"Henüz açılmadı"}</strong>{row.sentAt&&<small>Gönderim kaydı: {date(row.sentAt)}</small>}<details><summary>Mesaj içeriği ve alıcı</summary><small>{row.recipient||"Telefon bilgisi eksik"}</small><p className="preview">{row.message}</p></details>{rowFeedback[messageKey(row)]&&<p role="status">{rowFeedback[messageKey(row)]}</p>}<div className="actions">{row.recipient&&!isSent(row)&&<button disabled={Boolean(busy)} onClick={()=>open(row)}>{wasOpened(row)?"Gönderilmediyse tekrar aç":"WhatsApp’ta aç"}</button>}{row.recipient&&!isSent(row)&&<button disabled={Boolean(busy)} onClick={()=>void confirm(row)}>{busy===messageKey(row)?"Kaydediliyor…":"Gönderdim · İsteğe bağlı"}</button>}</div></div>}</article>)}</details>)}<style jsx>{`
 .history :global(nav a){display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 16px;border:1px solid #c8d9ed;border-radius:12px;background:white;color:#175ca6;text-decoration:none;font-size:14px;font-weight:750;box-sizing:border-box}.history :global(nav a:hover){background:#eaf3ff}.history :global(a:focus-visible),.history button:focus-visible,.history summary:focus-visible{outline:3px solid #2376d8;outline-offset:3px}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px}.stats div{display:grid;gap:4px;padding:16px;background:white;border:1px solid #d9e4f0;border-radius:14px}.stats strong{font-size:26px;color:#176cd8}.stats span{font-size:12px;color:#526781}.reset{align-self:end;min-height:44px;padding:10px;border:1px solid #c8d7e8;background:#f4f8fd;color:#175ca6;border-radius:10px;font-weight:700;cursor:pointer}.history nav{flex-wrap:wrap}.history summary{list-style:none;position:relative;padding-right:32px}.history summary::-webkit-details-marker{display:none}.history summary:after{content:"+";position:absolute;right:0;top:0;background:#eaf3ff;color:#176cd8;border-radius:9px;width:26px;height:26px;text-align:center;font-weight:700}details[open]>summary:after{content:"−"}.notice summary{cursor:pointer;font-weight:700}.notice p{margin-bottom:0}.filters input,.filters select{background:#fff;color:#153451;color-scheme:light;min-height:44px;box-sizing:border-box;width:100%}.rowHead{flex-wrap:wrap}.rowHead :global(a){color:#175ca6;font-weight:750;text-underline-offset:3px}@media(max-width:650px){.stats{grid-template-columns:repeat(2,1fr)}.history nav{display:grid;grid-template-columns:1fr 1fr;gap:8px}.history :global(nav a){font-size:12px;padding:10px}.filters input,.filters select{font-size:16px}.card summary strong{font-size:15px;overflow-wrap:anywhere}}
 .history{max-width:1100px;margin:auto;padding:24px;color:#153451;font-family:system-ui;background:#f5f8fc;min-height:100vh;box-sizing:border-box}.history nav{display:flex;gap:18px;margin-bottom:20px}.history header,.card,.filters{padding:20px;background:white;border:1px solid #d9e4f0;border-radius:18px;margin-bottom:16px}.history header span{color:#176cd8;font-size:12px;font-weight:800}.history h1{font-size:28px;margin:8px 0}.history p{font-size:14px;line-height:1.6}.notice{padding:16px;border:1px solid #edd29c;background:#fff9ed;border-radius:14px;margin-bottom:16px;font-size:13px;line-height:1.6}.filters{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}.filters label{display:grid;gap:7px;font-size:13px;font-weight:700}.filters input,.filters select{min-width:0;padding:12px;border:1px solid #c8d7e8;border-radius:10px;font:inherit}.card summary{cursor:pointer;line-height:1.5}.card summary small,.message small{display:block;margin-top:6px;color:#64748b}.card article{padding:18px 0;border-top:1px solid #e1e8f1;margin-top:15px}.rowHead{display:flex;gap:12px;justify-content:space-between;align-items:center}.rowHead b{font-size:11px;padding:7px 10px;border-radius:20px;background:#e8f7ee;color:#17643c}.rowHead b.skipped{background:#fff2db;color:#885819}.message{padding:14px;background:#f4f8fd;border:1px solid #d8e4f0;border-radius:12px}.message details{margin-top:10px}.preview{white-space:pre-wrap;overflow-wrap:anywhere}.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}.actions button{padding:11px 14px;border:0;border-radius:10px;background:#1268d6;color:white;font-weight:700;cursor:pointer}.actions button:disabled{opacity:.5}@media(max-width:650px){.history{padding:14px}.filters{grid-template-columns:1fr}.rowHead{align-items:flex-start}.actions button{width:100%}.history h1{font-size:24px}}
 `}</style></main>;
}
