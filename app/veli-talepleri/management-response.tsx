"use client";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { signedReply } from "@/lib/guardian/reply-draft";
import { suggestReply } from "./draft";

export default function ManagementResponse({ previous,id,version }: { previous:string; id:string; version:string }) {
 const [editing,setEditing]=useState(false);
 const [body,setBody]=useState("");
 const [suggestion,setSuggestion]=useState("");
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const [review,setReview]=useState(false);
 const [slow,setSlow]=useState(false);
 const {pending}=useFormStatus();
 const original=previous.replace(/^Düzeltme\s*\n+/,"");
 const hasText=Boolean(body.trim());
 const unchanged=hasText&&body.trim()===original.trim();
 useEffect(()=>{
   if(!pending){setSlow(false);return}
   const timer=setTimeout(()=>setSlow(true),8000);
   return ()=>clearTimeout(timer);
 },[pending]);
 async function draft(brief:boolean){
   setBusy(true);setMessage("");setSuggestion("");
   try{
     const result=await suggestReply(id,version,brief);
     if(!result){setMessage("Görüşme güncellenmiş olabilir. Son mesajı kontrol edin.");return}
     const text=signedReply(result.body);
     if(hasText)setSuggestion(text);else setBody(text);
     setMessage(result.model?"Yapay zekâ taslağı hazır. Göndermeden önce kontrol edin.":"Yerel konu eşleştirmesiyle hazırlanan taslak. Göndermeden önce kontrol edin.");
   }catch{setMessage("Taslak oluşturulamadı. Mevcut metniniz korundu.")}
   finally{setBusy(false)}
 }
 return <div className="requestResponseEditor">
   <input type="hidden" name="correct_response" value={editing?"yes":""}/>
   <input type="hidden" name="response_reviewed" value={review?"yes":""}/>
   {!review && <div className="replyTools">
     <button type="button" className="guardianButton aiReply" disabled={pending||busy} onClick={()=>void draft(false)}>{busy?"Taslak hazırlanıyor…":"✦ Yapay zekâ ile yanıtla"}</button>
     <button type="button" className="guardianButton" disabled={pending||busy} onClick={()=>void draft(true)}>Kısa öneri</button>
     {previous&&<button type="button" className="guardianButton" disabled={busy||pending} onClick={()=>{
       if(hasText&&!window.confirm("Mevcut taslak değiştirilsin mi?"))return;
       setBody(editing?"":original);setEditing(!editing);setMessage("");setSuggestion("");
     }}>{editing?"Düzeltmeden vazgeç":"Son Yanıtı Düzelt"}</button>}
   </div>}
   {!review&&<small>Son veli mesajının konusu kullanılır. Yazışma ve kurum içi not yapay zekâ servisine iletilmez.</small>}
   {!review&&message&&<p role="status">{message}</p>}
   {!review&&suggestion&&<div className="replyPreview"><strong>Alternatif öneri</strong><p>{suggestion}</p>
    <button type="button" className="guardianButton" onClick={()=>{setBody(suggestion);setSuggestion("")}}>Mevcut metnin yerine kullan</button>
    <button type="button" className="guardianButton" onClick={()=>setSuggestion("")}>Vazgeç</button></div>}
   {review?<div className="replyPreview"><strong>Veliye gidecek {editing?"düzeltme":"yanıt"}</strong><p>{editing?"Düzeltme\n\n":""}{body.trim()}</p>
      <input type="hidden" name="guardian_response" value={body.trim()}/>
      <button type="button" className="guardianButton" disabled={pending} onClick={()=>setReview(false)}>Düzenle</button>
   </div>:<label>{editing?"Düzeltilmiş yanıt":"Veliye gönderilecek yeni yanıt"}
     <textarea name="guardian_response" rows={hasText?8:4} readOnly={pending||busy} maxLength={3980} value={body} onChange={e=>setBody(e.target.value)} required={editing} placeholder="Yanıt yazın veya taslak oluşturun…"/>
   </label>}
   {unchanged&&<small>Önceki yanıtla aynı metin tekrar gönderilemez.</small>}
   {editing&&<small>Düzeltme aynı görüşmeye eklenir. Önceki yanıt korunur.</small>}
   {hasText&&!review?<button key="preview" className="guardianButton primary" type="button" disabled={unchanged||pending||busy} onClick={()=>setReview(true)}>Yanıtı önizle</button>:
   <button key="save" type="submit" className="guardianButton primary" aria-busy={pending} disabled={busy||pending||unchanged||(editing&&!hasText)}>{pending?"Kaydediliyor…":review?"Onayla ve veliye gönder":"Yanıt göndermeden güncelle"}</button>}
   {slow&&<p role="status">İşlem sürüyor. Tekrar göndermeden önce <a href={"/veli-talepleri?request="+encodeURIComponent(id)} target="_blank" rel="noopener">güncel görüşmeyi kontrol edin</a>.</p>}
 </div>;
}
