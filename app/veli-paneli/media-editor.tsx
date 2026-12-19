"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {saveMediaChoice} from "./media-action";
import MediaFields from "@/app/components/media-fields";
import {mediaSummary,mediaKeys,channels,type Choices} from "@/app/components/media";

export default function MediaEditor({studentId,initial,previous,editable,failed}:{studentId:string;initial:Choices;previous:string;editable:boolean;failed:boolean}){
 const [busy,setBusy]=useState(false),[message,notify]=useState(""),[values,update]=useState(initial),[revision,setRevision]=useState(previous);
 const router=useRouter();
 return <details className="guardianCard" style={{gridColumn:"1/-1",minWidth:0}}>
 <summary style={{cursor:"pointer",fontWeight:700,color:"#123762",lineHeight:1.6}}>Fotoğraf ve video izinleri · {failed?"Doğrulanamadı":mediaSummary(values)}</summary>
 {failed?<p>Tercihler yüklenemedi. Sayfayı yenileyin.</p>:editable?
 <form onSubmit={async e=>{
  e.preventDefault();if(busy)return;
  const form=new FormData(e.currentTarget);
  setBusy(true);notify("");
  try{
   const result=await saveMediaChoice(studentId,revision,form);
   if(!result)throw new Error();
   setRevision(result.id);update(result.values);notify("Tercihleriniz kaydedildi.");router.refresh();
  }catch{notify("Kayıt doğrulanamadı. Sayfayı yenileyerek tercihlerinizi kontrol edin.")}
  finally{setBusy(false)}
 }}>
 <fieldset disabled={busy} style={{minWidth:0,border:0,margin:0,padding:0}}>
 <MediaFields initial={initial} onUpdate={()=>notify("")}/>
 <button type="submit" style={{padding:"12px 18px",borderRadius:12,background:"#1058b7",color:"white",border:0,fontWeight:700}}>{busy?"Kaydediliyor…":"Tercihlerimi kaydet"}</button></fieldset>
 <p role="status">{message}</p></form>:<>{mediaKeys.map(k=><p key={k}>{channels[k]} · {values[k]==="yes"?"Evet":values[k]==="no"?"Hayır":"İzin alınmadı"}</p>)}<p>Değişiklik için birincil veli hesabını kullanın veya kayıt ekibiyle iletişime geçin.</p></>}
 </details>
}