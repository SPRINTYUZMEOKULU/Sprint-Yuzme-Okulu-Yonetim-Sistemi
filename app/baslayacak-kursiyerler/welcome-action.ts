"use server";

import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { firstLessons,welcomeText } from "@/lib/enrollment/first-day";
import { whatsappInteractionId } from "@/lib/messaging/whatsapp-interaction-id";

function normalize(raw:string|null){
  const n=(raw||"").replace(/\D/g,"").replace(/^(0090|90|0)/,"");
  return /^5\d{9}$/.test(n) ? "90"+n : "";
}

export async function prepareWelcome(studentId:string,enrollmentId:string,confirmToken?:string):Promise<{note:string;url?:string;message?:string;token?:string}>{
  const profile=await requireProfile(["owner","admin","branch_manager","registration_staff"]);
  const org=profile.organization_id;
  if(!profile.is_active || !org || !/^[a-f0-9-]{36}$/i.test(studentId)) return {note:"İşlem yetkisi yok."};
  const db=await createClient();
  const match=(await firstLessons(db,org,studentId)).find(x=>x.row.id===enrollmentId);
  if(!match) return {note:"İlk ders zamanı veya kayıt durumu değişti. Listeyi yenileyin."};
  const {row,lesson,day,student}=match;
  const [contact,consent,branch,logs]=await Promise.all([
    db.from("students").select("guardian_name,guardian_phone,phone").eq("organization_id",org).eq("id",studentId).single(),
    db.from("registration_consents").select("registration_for,whatsapp_permission").eq("organization_id",org).eq("student_id",studentId).order("accepted_at",{ascending:false,nullsFirst:false}).limit(1).maybeSingle(),
    db.from("branches").select("name,latitude,longitude").eq("organization_id",org).eq("id",row.branch_id).single(),
    db.from("message_logs").select("template_key,recipient,sent_at").eq("organization_id",org).eq("student_id",studentId).eq("channel","whatsapp").eq("status","sent").in("template_key",["registration","registration_completed","welcome","first_lesson_welcome"])
  ]);
  if(contact.error || consent.error || branch.error || logs.error || !contact.data || !branch.data?.name) return {note:"İletişim veya şube bilgileri doğrulanamadı."};
  if(logs.data?.some(l=>l.template_key==="first_lesson_welcome")) return {note:"İlk ders mesajı gönderildi."};
  const permission=consent.data;
  if(!permission?.whatsapp_permission || !["adult","child"].includes(permission.registration_for)) return {note:"WhatsApp izni veya alıcı türü doğrulanamadı."};
  const child=permission.registration_for==="child";
  const recipient=normalize(child?contact.data.guardian_phone:contact.data.phone);
  if(!recipient) return {note:child?"Veli telefonunu kontrol edin.":"Kursiyer telefonunu kontrol edin."};
  if(!logs.data?.some(l=>normalize(l.recipient)===recipient && Date.parse(l.sent_at)>=Date.parse(row.created_at))) return {note:"Önce bu numaraya kayıt mesajının gönderildiğini teyit edin."};
  const {name,latitude,longitude}=branch.data;
  const map=latitude!=null && longitude!=null ? "https://www.google.com/maps/search/?api=1&query="+latitude+","+longitude : "";
  const message=welcomeText(child,[student.first_name,student.last_name].filter(Boolean).join(" "),contact.data.guardian_name?.trim()||"",day,lesson.startTime,name,map);
  const token=whatsappInteractionId(org,studentId,JSON.stringify([row.id,recipient,lesson.date,message]));
  if(!confirmToken) return {note:"",message,token,url:"https://wa.me/"+recipient+"?text="+encodeURIComponent(message)};
  if(token!==confirmToken) return {note:"Bilgiler değişti. Gönderim kaydedilmedi, mesajı kontrol edin."};
  const now=new Date().toISOString();
  const {error}=await db.from("message_logs").upsert({
    id:whatsappInteractionId(org,studentId,"first_lesson_welcome:"+row.id),
    organization_id:org,student_id:studentId,channel:"whatsapp",template_key:"first_lesson_welcome",
    recipient,subject:"İlk ders hatırlatması",message_body:message,status:"sent",
    prepared_by:profile.id,prepared_at:now,sent_by:profile.id,sent_at:now,
    metadata:{delivery_confirmation:"manual_confirmed",confirmed_by:profile.id,confirmed_at:now,enrollment_id:row.id,lesson_date:lesson.date,source_path:"/baslayacak-kursiyerler"}
  },{onConflict:"id",ignoreDuplicates:true});
  if(error) throw new Error("Gönderim kaydedilemedi");
  return {note:"İlk ders mesajı gönderildi."};
}
