"use server";
import {requireProfile} from "@/lib/auth/profile";
import {documentAdmin} from "@/lib/payments/document-admin";
import {revalidatePath} from "next/cache";

export async function saveRecipient(id:string,version:string,payment:string,amount:number,form:FormData){
 const actor=await requireProfile(["owner","admin"]);
 const read=(key:string)=>String(form.get(key)||"").trim();
 if(!actor.is_active || !actor.organization_id || !["owner","admin"].includes(actor.base_role)) return "Yönetici yetkisi gerekli.";
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(read("when")) || form.get("confirmed")!=="on") return "Alıcı onayını kontrol edin.";
 const fields=Object.fromEntries(["name","kind","tax","office","address","city","town"].map(key=>[key,read(key)]));
 if(/^(\d)\1+$/.test(fields.tax))return "Tekrarlanan rakamlar kabul edilmez. Alıcıya ait numarayı girin.";
 const {data,error}=await documentAdmin().rpc("staff_receipt_recipient",{
   p_org:actor.organization_id,p_actor:actor.id,p_request:id,p_version:version,p_payment:payment,p_amount:amount,
   p_fields:fields,p_consent:read("when")+":00+03:00",p_source:read("source"),p_confirm:true
 });
 if(error)return "Kayıt doğrulanamadı. Talebi yenileyerek durumunu kontrol edin.";
 if(data==="consent")return "Bu talep için alınan yazılı onayın tarih ve saatini kontrol edin.";
 if(data==="fields")return "Kimlik, alıcı adı ve açık adresi kontrol edin. Yalnız mahalle adı yeterli değildir.";
 if(data!=="saved")return "Kayıt değişmiş veya işlem için uygun değil. Tahsilatı ve önceki belgeleri kontrol edin.";
 for(const path of ["/odeme-bilgileri/belgeler","/fatura-merkezi/guvenli","/fatura-merkezi"])revalidatePath(path);
 return "";
}
