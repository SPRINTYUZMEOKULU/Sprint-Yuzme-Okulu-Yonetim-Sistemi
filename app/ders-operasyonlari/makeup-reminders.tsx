"use client";
import { useRef, useState } from "react";
import { currentRecipient, navigateWhatsapp } from "@/lib/messaging/current-recipient";
import { loadTodayMakeupReminders, makeupReminderAction, type MakeupReminder } from "./reminder-actions";

export default function MakeupReminders({branchId,groupIds}:{branchId?:string;groupIds?:string[]}={}){
  const [rows,setRows]=useState<MakeupReminder[]>([]),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
  const [opened,setOpened]=useState<string[]>([]); const lock=useRef(false);
  async function run(task:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);try{await task();}catch(e){setStatus(e instanceof Error?e.message:"İşlem tamamlanamadı.");}finally{lock.current=false;setBusy(false);}}
  async function load(){await run(async()=>{const all=(await loadTodayMakeupReminders()).filter(r=>(!branchId||r.branchId===branchId)&&(!groupIds||groupIds.includes(r.groupId)));const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date());const eligible=all.filter(r=>!(today==="2026-12-22"&&r.branch.includes("Süleyman Erol")));setRows(eligible);setLoaded(true);setStatus(all.length>eligible.length?String(all.length-eligible.length)+" telafi havuz kapalı olduğu için hatırlatma listesinden çıkarıldı. Planlı sekmesinden yeni tarih seçin.":"");});}
  async function send(row:MakeupReminder,confirm=false){
    if(confirm&&!window.confirm(`${row.name} için hatırlatmayı WhatsApp’tan gönderdiniz mi?`))return;
    await run(async()=>{
      const popup=confirm?null:window.open("about:blank","_blank");
      if(popup)popup.opener=null;
      try{
      const fresh=await makeupReminderAction(row.id,confirm?"confirm":"prepare");
      if((branchId&&fresh.branchId!==branchId)||(groupIds&&!groupIds.includes(fresh.groupId)))throw Error("Şube veya grup değişti. Listeyi yenileyin.");
      setRows(items=>items.map(item=>item.id===fresh.id?fresh:item));
      if(fresh.sent){popup?.close();setStatus(`${fresh.name}: Gönderildi olarak kayıtlı.`);return;}
      const phone=await currentRecipient(fresh.studentId,fresh.recipient);
      navigateWhatsapp(popup,`https://wa.me/${phone}?text=${encodeURIComponent(fresh.message)}`);
      setOpened(ids=>ids.includes(fresh.messageId)?ids:[...ids,fresh.messageId]);
      setStatus(`${fresh.name}: Mesajı WhatsApp’ta gönderip ardından gönderimi onaylayın.`);
      }catch(e){popup?.close();throw e;}
    });
  }
  const next=rows.find(row=>!row.sent&&row.recipient&&!opened.includes(row.messageId));
  return <section style={{margin:"18px auto",maxWidth:1140,padding:20,border:"1px solid #bcd6f6",borderRadius:18,background:"#fff",color:"#17345c"}}>
    <h2 style={{marginTop:0}}>Bugünkü telafi hatırlatmaları</h2>
    <p>{branchId||groupIds?"Seçili şube ve grupların bugünkü telafileri gösterilir.":"Tüm şubelerin bugünkü telafileri gösterilir."} İlk planlama mesajından ayrı bir hatırlatma gönderilir.</p>
    <div style={{display:"flex",gap:10,flexWrap:"wrap"}}><button type="button" disabled={busy} onClick={()=>void load()}>{busy?"Kontrol ediliyor…":loaded?"Listeyi yenile":"Bugünkü telafileri göster"}</button>{next&&<button type="button" disabled={busy} onClick={()=>void send(next)}>Sıradaki hatırlatmayı aç</button>}</div>
    <p role="status" aria-live="polite">{status}</p>
    {loaded&&<p>{rows.length} telafi · {rows.filter(r=>r.sent).length} gönderildi{!rows.length?" · Hatırlatılacak bekleyen ders bulunamadı.":""}</p>}
    {rows.map(row=><article key={row.messageId} style={{padding:"14px 0",borderTop:"1px solid #dce5ef",overflowWrap:"anywhere"}}>
      <strong>{row.name}</strong><p>{row.time} · {row.branch}</p>
      <details><summary>Hatırlatma mesajını göster</summary><p style={{whiteSpace:"pre-wrap"}}>{row.message.replace(/\*/g,"")}</p></details>
      <p>{row.sent?"Gönderildi · Kullanıcı onaylı":!row.recipient?"Telefon eksik":opened.includes(row.messageId)?"WhatsApp açıldı · Gönderim onayı bekliyor":"Hatırlatma bekliyor"}</p>
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{!row.sent&&row.recipient&&<button type="button" disabled={busy} onClick={()=>void send(row)}>WhatsApp’ta aç</button>}{!row.sent&&opened.includes(row.messageId)&&<button type="button" disabled={busy} onClick={()=>void send(row,true)}>Gönderildi olarak kaydet</button>}<a href={`/ogrenciler/${row.studentId}`}>Kursiyer dosyası</a></div>
    </article>)}
    <style jsx>{`button{min-height:44px;padding:10px 14px;border:1px solid #1268d6;border-radius:10px;background:#1268d6;color:white;font:inherit;cursor:pointer}button:disabled{opacity:.5}p{line-height:1.5}summary{cursor:pointer;list-style:none;font-weight:600;color:#1259ad;padding:12px 0}summary::-webkit-details-marker{display:none}summary:after{content:"";display:inline-block;margin-left:12px;width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}details[open] summary:after{transform:rotate(225deg)}details p{padding:14px;background:#f0f6fe;border-radius:12px;font-size:14px}`}</style>
  </section>;
}
