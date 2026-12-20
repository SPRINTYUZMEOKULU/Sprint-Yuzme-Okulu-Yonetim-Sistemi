"use server";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { TRIAL_POLICY_VERSION } from "@/lib/registrations/trial-policy";
import { assertTrialAvailable } from "@/lib/registrations/trial-availability";
import { isSelfRegistration } from "@/lib/guardian/registration-owner";
import { resolveContactRequest } from "@/lib/registrations/contact-request";
import { TRIAL_STATUS } from "@/lib/registrations/follow-up";
const ROLES = ["owner", "admin", "branch_manager", "registration_staff"] as const;
function text(form: FormData, key: string, max = 1000) { return String(form.get(key) || "").trim().slice(0, max); }
export async function recordCandidateFollowUp(form: FormData) {
  const profile = await requireProfile([...ROLES]);
  const supabase = await createClient();
  const studentId = text(form, "student_id", 80);
  const kind = text(form, "kind", 30);
  const { data: student, error } = await supabase.from("students").select("id,status,first_name,last_name,birth_date").eq("organization_id", profile.organization_id).eq("id", studentId).single();
  if (error || !student || (student.status !== "pre_registration" && !(kind === "contact" && student.status === "active"))) throw new Error("Bekleyen ön kayıt bulunamadı.");
  function fail(message:string):never { redirect(`/kayit-tamamlama/${studentId}?error=${encodeURIComponent(message)}`); }
  let value: Record<string, unknown>;
  let title: string;
  const note = text(form, "note");
  if (kind === "contact") {
    await resolveContactRequest(supabase,profile,studentId,note);
    revalidatePath("/on-kayitlar");revalidatePath(`/kayit-tamamlama/${studentId}`);revalidatePath(`/ogrenciler/${studentId}`);
    redirect(`/kayit-tamamlama/${studentId}?follow_up_saved=1`);
  } else if (kind === "trial") {
    const status = text(form, "trial_status", 30);
    if (!TRIAL_STATUS[status]) fail("Deneme durumu geçersiz.");
    const { data: previous, error: previousError } = await supabase.from("student_activity_logs").select("new_value").eq("organization_id", profile.organization_id).eq("student_id", studentId).eq("activity_type", "trial_lesson").order("performed_at",{ascending:false}).limit(1).maybeSingle();
    if (previousError) fail("Deneme geçmişi okunamadı.");
    if (status !== "planned" && previous?.new_value?.status !== "planned") fail("Önce bir deneme dersi planlayınız.");
    if (["attended","absent"].includes(status) && !previous?.new_value?.approved_at) fail("Okul onayı olmayan deneme dersi kabul edilmiş sayılamaz. Önce okul onayını tamamlayınız.");
    if (status === "planned") {
      if(form.get("trial_approval_confirmed") !== "on")fail("Deneme dersini SPRİNT YÜZME OKULU adına açıkça onaylayınız.");
      try {await assertTrialAvailable(supabase,profile.organization_id!,student);} catch(error) {fail(error instanceof Error?error.message:"Deneme hakkı kontrol edilemedi.");}

      const groupId = text(form,"group_id",80);
      const local = text(form,"scheduled_at",30);
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) fail("Deneme tarih ve saatini seçiniz.");
      const scheduledAt = new Date(`${local}:00+03:00`);
      if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now()) fail("Gelecekte bir deneme tarihi seçiniz.");
      const {data:group, error:groupError} = await supabase.from("training_groups").select("id,name,branch_id,is_active,course_type").eq("organization_id",profile.organization_id).eq("id",groupId).single();
      if (groupError || !group || group.is_active === false) fail("Aktif bir grup seçiniz.");
      value = {approved_at:new Date().toISOString(),approved_by:profile.id,policy_version:TRIAL_POLICY_VERSION,status, group_id:group.id, group_name:group.name, branch_id:group.branch_id, scheduled_at:scheduledAt.toISOString(), note};
    } else {
      if (note.length < 5) throw new Error("Deneme sonucunu en az 5 karakterle yazınız.");
      value = {...previous!.new_value, status, note};
    }
    title = status === "planned" ? "Deneme dersi okul tarafından onaylandı" : `Deneme dersi · ${TRIAL_STATUS[status]}`;
  } else throw new Error("İşlem türü geçersiz.");
  const {error:writeError} = await supabase.from("student_activity_logs").insert({organization_id:profile.organization_id,student_id:studentId,activity_type:"trial_lesson",title,description:note || title,new_value:value,source_type:"pre_registration_center",source_id:studentId,performed_by:profile.id,performed_at:new Date().toISOString()});
  if (writeError) throw new Error("İşlem kaydedilemedi: " + writeError.message);
  revalidatePath("/on-kayitlar"); revalidatePath("/deneme-dersleri"); revalidatePath(`/kayit-tamamlama/${studentId}`); revalidatePath(`/ogrenciler/${studentId}`);
  redirect(`/kayit-tamamlama/${studentId}?follow_up_saved=1`);
}

export async function approvedTrialMessage(studentId: string) {
  const profile=await requireProfile([...ROLES]);
  const supabase=await createClient();
  const [{data:student,error:studentError},{data:trial,error:trialError},{data:consent,error:consentError}]=await Promise.all([
    supabase.from("students").select("id,first_name,last_name,birth_date,guardian_phone,phone").eq("organization_id",profile.organization_id).eq("id",studentId).maybeSingle(),
    supabase.from("student_activity_logs").select("id,new_value").eq("organization_id",profile.organization_id).eq("student_id",studentId).eq("activity_type","trial_lesson").order("performed_at",{ascending:false}).limit(1).maybeSingle(),
    supabase.from("registration_consents").select("registration_for").eq("organization_id",profile.organization_id).eq("student_id",studentId).order("accepted_at",{ascending:false}).limit(1).maybeSingle(),
  ]);
  if(studentError || trialError || consentError || !student || !trial?.new_value?.approved_at || trial.new_value.status !== "planned") return {ok:false as const,message:"Bilgilendirme yalnızca okul tarafından onaylanmış, planlanan deneme dersi için hazırlanabilir."};
  const ownAccount=isSelfRegistration(consent?.registration_for,student.birth_date);
  let phone=String((ownAccount ? student.phone : student.guardian_phone || student.phone) || "").replace(/\D/g,"");
  if(phone.startsWith("0"))phone=`90${phone.slice(1)}`;
  if(phone.length===10)phone=`90${phone}`;
  if(!/^90\d{10}$/.test(phone))return {ok:false as const,message:"Bilgilendirme telefonunu kontrol edip tamamlayınız."};
  const {createHash}=await import("node:crypto");
  const digest=createHash("sha256").update(`${profile.organization_id}|${studentId}|${trial.id}`).digest("hex").slice(0,32);
  const messageId=`${digest.slice(0,8)}-${digest.slice(8,12)}-${digest.slice(12,16)}-${digest.slice(16,20)}-${digest.slice(20)}`;
  const {data:log,error:logError}=await supabase.from("message_logs").select("status").eq("organization_id",profile.organization_id).eq("student_id",studentId).eq("id",messageId).maybeSingle();
  if(logError)return {ok:false as const,message:"Bilgilendirme geçmişi okunamadı."};
  const {data:venue}=trial.new_value.branch_id
    ? await supabase.from("branches").select("name,latitude,longitude,address").eq("organization_id",profile.organization_id).eq("id",trial.new_value.branch_id).maybeSingle()
    : {data:null};
  const at=new Date(trial.new_value.scheduled_at);
  if(!Number.isFinite(at.getTime()))return {ok:false as const,message:"Deneme dersi tarihini kontrol edin."};
  const zone="Europe/Istanbul";
  const date=at.toLocaleDateString("tr-TR",{timeZone:zone,weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const clock=(d:Date)=>d.toLocaleTimeString("tr-TR",{timeZone:zone,hour:"2-digit",minute:"2-digit"});
  const name=[student.first_name,student.last_name].filter(Boolean).join(" ");
  const pool=venue?.name || String(trial.new_value.group_name || "").split("·")[0].trim();
  const group=String(trial.new_value.group_name || "").split("·").map((x:string)=>x.trim()).filter((x:string)=>x && x!==pool && x!==clock(at)).join(" · ");
  const pin=venue?.latitude != null && venue?.longitude != null
    ? "https://www.google.com/maps/dir/?api=1&destination="+venue.latitude+","+venue.longitude : "";
  const message=[
    "🏊 *SPRİNT YÜZME OKULU*",
    ownAccount ? `Sayın Kursiyerimiz *${name}*,\nDeneme dersiniz onaylandı. Sizi havuzda ağırlamak için sabırsızlanıyoruz!` : `Sayın Velimiz,\n*${name}* için deneme dersi başvurunuz onaylandı. Sizi havuzda görmek için sabırsızlanıyoruz!`,
    `📅 *${date}*\n🕒 Ders başlangıcı *${clock(at)}*\nHazırlık için lütfen *${clock(new Date(at.getTime()-900000))}* saatinde tesiste olun.`,
    [pool && "📍 *"+pool+"*",group,venue?.address,pin && "Yol tarifi 👇",pin].filter(Boolean).join("\n"),
    "🎒 *Yanınızda getirmeniz gerekenler*\n• Mayo ve bone\n• Yüzücü gözlüğü\n• Havlu ve havuz terliği",
    "Boneniz yoksa *okulumuzdan bone talep edebilirsiniz.*",
    "Deneme dersine kişi başına bir kez katılabilirsiniz. Gelemeyecekseniz lütfen bu mesaja yanıt vererek önceden haber verin.",
    "📞 *Bilgilendirme hattı*\n0551 896 83 19"
  ].filter(Boolean).join("\n\n");
  return {ok:true as const,studentId,interactionId:trial.id,recipient:phone,message,sent:log?.status === "sent",opened:log?.status === "opened"};
}

export async function markContactRequestResolved(studentId:string) {
  const profile=await requireProfile([...ROLES]);
  const supabase=await createClient();
  try {
    const result=await resolveContactRequest(supabase,profile,studentId);
    revalidatePath("/on-kayitlar");revalidatePath(`/kayit-tamamlama/${studentId}`);revalidatePath(`/ogrenciler/${studentId}`);
    return result;
  } catch(error) {return {ok:false as const,message:error instanceof Error?error.message:"İletişim talebi kaydedilemedi."};}
}
