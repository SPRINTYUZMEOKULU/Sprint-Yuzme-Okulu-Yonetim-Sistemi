"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {saveRecipient} from "./staff-recipient-action";
import css from "./staff-recipient.module.css";

export default function StaffRecipient({id,version,payment,amount,initial,expand}:{id:string;version:string;payment:string;amount:number;initial:Record<string,string>;expand:boolean}){
 const router=useRouter();
 const [kind,setKind]=useState(initial.kind==="company"?"company":"individual");
 const [addr,setAddr]=useState(initial.address||"");
 const [office,setOffice]=useState(initial.office||"");
 const [notice,set]=useState("");
 const [pending,start]=useTransition();
 const company=kind==="company";
 return <details className={'bill-details '+css.box} id="elle" open={expand}>
 <summary>Alıcı bilgilerini elle gir</summary>
 <p>Öncelik güvenli formda. Bu seçeneği yalnızca alıcının bilgilerini ve yazılı onayını başka bir kanaldan aldıysanız kullanın.</p>
 <form autoComplete="off" onSubmit={e=>{
  e.preventDefault();if(pending)return;
  const data=new FormData(e.currentTarget);
  start(async()=>{try{const msg=await saveRecipient(id,version,payment,amount,data);set(msg||"Bilgiler kaydedildi. Belge kesilmedi.");if(!msg)router.refresh()}catch{set("Sonuç doğrulanamadı. Önce talebi yenileyin.")}});
 }}>
 <fieldset disabled={pending}>
 <label>Alıcı türü<select name="kind" value={kind} onChange={e=>{setKind(e.target.value);setOffice("")}}><option value="individual">Bireysel</option><option value="company">Kurumsal</option></select></label>
 <label>{company?"Unvan":"Alıcının adı soyadı"}<input key={kind} name="name" defaultValue={initial.kind===kind?initial.name:""} minLength={2} maxLength={200} required/></label>
 <label>{company?"VKN · 10 hane":"T.C. kimlik no · 11 hane"}<input name="tax" key={kind} inputMode="numeric" required pattern={company?"[0-9]{10}":"[1-9][0-9]{10}"} maxLength={company?10:11}/></label>
 <label>Vergi dairesi{!company&&" (varsa)"}<input name="office" value={office} onChange={e=>setOffice(e.target.value)} required={company} maxLength={120}/></label>
 <label>İl<input required name="city" defaultValue={initial.city} maxLength={100}/></label>
 <label>İlçe<input required name="town" defaultValue={initial.town} maxLength={100}/></label>
 <div className={css.wide}><b>Hızlı seçim</b> · Yalnızca alıcının bilgileriyle eşleşiyorsa seçin.
 <div className={css.chips}><button type="button" disabled={!!addr.trim()} onClick={()=>setAddr("Yeşilbahçe Mahallesi ")}>+ Yeşilbahçe Mahallesi</button>
 <button type="button" disabled={!!office.trim()} onClick={()=>setOffice("Üçkapılar")}>+ Üçkapılar</button></div></div>
 <label className={css.wide}>Açık adres<textarea name="address" value={addr} onChange={e=>setAddr(e.target.value)} required rows={3} placeholder="Mahalle, sokak, bina ve daire" maxLength={500}/></label>
 <label>Yazılı onay kaynağı<select required defaultValue="" name="source"><option value="">Seçin</option><option>WhatsApp</option><option>E-posta</option><option>İmzalı belge</option></select></label>
 <label>Onay zamanı (Türkiye)<input required name="when" type="datetime-local"/></label>
 <label className={css.check}><input type="checkbox" required name="confirmed"/>Alıcının bu tahsilata ait bilgilerini ve belge düzenlenmesi için verdiği yazılı onayı kontrol ettim.</label>
 <button className={"bill-link "+css.wide} type="submit">{pending?"Kaydediliyor…":"Bilgileri kaydet ve incele"}</button>
 </fieldset>
 <p role="status">{notice||"Bu işlem yalnızca alıcı bilgilerini kaydeder. Ön onay ve canlı kesim ayrı adımlardır."}</p>
 </form></details>
}
