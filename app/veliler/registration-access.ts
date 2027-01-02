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


import { deliverPortalMessage, messageDeliveryIdPattern } from "@/lib/messaging/deliver-portal-message";
import { createClient as createAdmin } from "@supabase/supabase-js";
import { normalizePortalPhone } from "@/lib/guardian/portal-recipient";
import { portalPhoneCandidates } from "@/lib/guardian/reuse-sibling-account";

// Retry from the persisted WhatsApp receipt. Never accept a message, phone or profile from the browser.
export async function syncRegistrationReceipt(studentId:string, receiptId?:string){
 const actor=await requireProfile(["owner","admin","branch_manager","registration_staff"]);
 const org=actor.organization_id;
 const fail=(message:string)=>({ok:false,message});
 if(!org || !actor.is_active || !messageDeliveryIdPattern.test(studentId) ||
    (receiptId!==undefined && !messageDeliveryIdPattern.test(receiptId)))return fail("Yetki veya kayıt doğrulanamadı.");
 const scoped=await createClient();
 const {data:s}=await scoped.from("students").select("id,guardian_phone,guardian_name,phone,first_name,last_name")
   .eq("organization_id",org).eq("id",studentId).eq("is_deleted",false).eq("status","active").maybeSingle();
 if(!s)return fail("Aktif öğrenci bulunamadı.");
 let query=scoped.from("message_logs").select("id,recipient,message_body,metadata")
   .eq("organization_id",org).eq("student_id",studentId).eq("status","sent").eq("channel","whatsapp")
   .eq("template_key","registration").contains("metadata",{source:"registration_wizard",delivery_confirmation:"manual_confirmed"});
 if(receiptId)query=query.eq("id",receiptId);
 const {data:log}=await query.order("sent_at",{ascending:false}).limit(1).maybeSingle();
 if(!log?.message_body || log.metadata?.source_path!=="/kayit-tamamlama/"+studentId)return fail("Onaylanmış kayıt mesajı bulunamadı.");
 const phone=normalizePortalPhone(log.recipient);
 if(!phone || normalizePortalPhone(s.guardian_phone||s.phone)!==phone)return fail("Alıcı ile kayıt telefonu farklı.");
 const conflict="Veli hesabı tekil ve aktif olarak doğrulanamadı. Veli Merkezi’ni kontrol edin.";
 let contact=await portalCredentialContact({studentId});
 if(!contact.ok){
   const admin=createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
   const numbers=portalPhoneCandidates(phone);
   const [profiles,people,links]=await Promise.all([
     admin.from("profiles").select("id,full_name,is_active").eq("organization_id",org).eq("role","guardian").in("phone",numbers).limit(2),
     admin.from("guardians").select("id,auth_user_id,is_active,login_enabled").eq("organization_id",org).in("phone",numbers).limit(3),
     admin.from("guardian_students").select("guardian_id,portal_access,receives_messages,is_primary").eq("student_id",studentId)
   ]);
   if(profiles.error||people.error||links.error||profiles.data.length>1||links.data.length>1)return fail(conflict);
   const account=profiles.data[0], link=links.data[0];
   const name=(v:string|null)=>String(v||"").trim().replace(/\s+/g," ").toLocaleLowerCase("tr-TR");
   if(account && (!account.is_active || name(account.full_name)!==name(s.guardian_name||[s.first_name,s.last_name].join(" "))))return fail(conflict);
   if(link && (!link.portal_access||!link.receives_messages||!link.is_primary||!people.data.some(g=>g.id===link.guardian_id)))return fail(conflict);
   if(people.data.some(g=>g.is_active===false||g.login_enabled===false||
     (g.auth_user_id ? g.auth_user_id!==account?.id : g.id!==link?.guardian_id)))return fail(conflict);
   const [result]=await prepareGuardianAccountBatch([studentId],false);
   if(!result?.ok)return fail(conflict);
   contact=await portalCredentialContact({studentId});
 }
 if(!contact.ok || normalizePortalPhone(contact.phone)!==phone)return fail(conflict);
 const result=await deliverPortalMessage({organizationId:org,studentId,actorId:actor.id,deliveryId:log.id,
   recipientProfileId:contact.accountId,title:"Kayıt bilgilendirmesi",message:log.message_body});
 if(!result.saved)return fail("Mesaj kaydedilemedi. Portal erişimi ve mesaj iznini kontrol edin.");
 return {ok:true,message:result.failed?"Mesaj veli panelinde. Bildirim doğrulanamadı.":"Mesaj veli paneline eklendi."};
}
