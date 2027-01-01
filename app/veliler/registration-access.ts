"use server";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { loadConfirmations } from "@/lib/registrations/confirmation";
import { prepareGuardianAccountBatch } from "./ogrenciden-olustur/bulk-account-actions";
import { portalCredentialContact, createPortalSetupLink } from "./portal-credential-actions";
const digits=(s:string|null)=>String(s||"").replace(/\D/g,"").replace(/^(0090|90|0)/,"");
export async function registrationAccess(ids:string[],number:string){
 const actor=await requireProfile(["owner","admin","branch_manager","registration_staff"]);
 const org=actor.organization_id, phone=digits(number);
 if(!org || !actor.is_active || !/^5\d{9}$/.test(phone) || !Array.isArray(ids)||!ids.length||ids.length>20||ids.some(id=>!/^[-a-f0-9]{36}$/i.test(id)))throw Error("Alıcı geçersiz.");
 const db=await createClient();
 const records=await loadConfirmations(db,org,ids);
 for(const id of ids){
  const [s,c]=await Promise.all([
   db.from("students").select("phone,guardian_phone").eq("organization_id",org).eq("id",id).single(),
   db.from("registration_consents").select("registration_for,whatsapp_permission").eq("organization_id",org).eq("student_id",id).order("accepted_at",{ascending:false,nullsFirst:false}).limit(1).maybeSingle()
  ]);
  const kind=c.data?.registration_for;
  if(!records[id]||s.error||c.error||!c.data?.whatsapp_permission||!["adult","child"].includes(kind||"")||digits(kind==="child"?s.data?.guardian_phone:s.data?.phone)!==phone)return {ok:false as const,message:"Kayıt, WhatsApp izni veya telefon doğrulanamadı."};
 }
 let account="";
 for(const studentId of ids){
  let contact=await portalCredentialContact({studentId});
  if(!contact.ok){
   const existing=await db.from("guardian_students").select("guardian_id").eq("student_id",studentId).limit(1);
   if(!existing.error && existing.data?.length===0){
    await prepareGuardianAccountBatch([studentId],false);
    contact=await portalCredentialContact({studentId});
   }
  }
  if(!contact.ok)return contact;
  if(digits(contact.phone)!==phone || (account && account!==contact.accountId))return {ok:false as const,message:"Portal hesabı ve alıcı eşleşmedi. Veli Merkezi’ni kontrol edin."};
  account=contact.accountId;
 }
 const link=await createPortalSetupLink({studentId:ids[0]});
 if(!link.ok)return link;
 if(link.accountId!==account||digits(link.phone)!==phone)throw Error("Alıcı değişti.");
 return {ok:true as const,setupPath:link.setupPath,dispatchId:link.dispatchId};
}
