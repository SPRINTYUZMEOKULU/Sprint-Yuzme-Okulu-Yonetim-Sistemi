"use client";

import {useState} from "react";
import {prepareWelcome} from "./welcome-action";

export default function Welcome({studentId,enrollmentId}:{studentId:string;enrollmentId:string}){
  const [preview,setPreview]=useState<Awaited<ReturnType<typeof prepareWelcome>>>();
  const [opened,setOpened]=useState(false);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  async function run(token?:string){
    setFailed(false);setBusy(true);
    try{setPreview(await prepareWelcome(studentId,enrollmentId,token));setOpened(false);}
    catch{setFailed(true);}
    finally{setBusy(false);}
  }
  return <div style={{background:"#eff8ff",borderRadius:14,padding:12,overflowWrap:"anywhere"}}>
    {!preview?.url && preview?.note!=="İlk ders mesajı gönderildi." && <button type="button" className="primaryAction" disabled={busy} onClick={()=>run()}>İlk ders mesajını hazırla</button>}
    <div role="status">{busy?"Kontrol ediliyor…":failed?"İşlem tamamlanamadı. Tekrar deneyin.":preview?.note}</div>
    {preview?.url && <><p style={{whiteSpace:"pre-line",lineHeight:1.5}}>{preview.message}</p>
      {!opened ? <a href={preview.url} rel="noopener noreferrer" target="_blank" onClick={()=>setOpened(true)}>WhatsApp’ta aç ↗</a> :
      <button type="button" disabled={busy} onClick={()=>run(preview.token)}>Gönderdim · Kaydet</button>}
      <button type="button" disabled={busy} onClick={()=>{setPreview(undefined);setOpened(false);setFailed(false);}}>Kapat</button>
    </>}
  </div>;
}
