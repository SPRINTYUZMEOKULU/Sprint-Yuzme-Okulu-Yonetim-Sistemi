"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";

const ROLES = ["owner", "admin", "branch_manager"] as const;
const clean = (v: FormDataEntryValue | null) => String(v || "").trim();
const jsToIso = (day:number) => day === 0 ? 7 : day;

function calculateEndDate(startDate:string, lessonCount:number, weekdays:number[]) {
  if (lessonCount <= 0) return startDate;
  const selected = new Set(weekdays);
  const d = new Date(`${startDate}T12:00:00+03:00`);
  let count = 0;
  for (let guard=0; guard<730; guard++) {
    if (selected.has(jsToIso(d.getDay()))) count++;
    if (count >= lessonCount) return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    d.setDate(d.getDate()+1);
  }
  return startDate;
}

function refresh(){
  ["/tesis-sezon-yonetimi","/operasyon-plani","/ogrenciler","/yoklama","/ders-programi","/kayit-yenilemeleri"].forEach((path) => revalidatePath(path));
}

export async function closeFacility(formData:FormData){
  const profile = await requireProfile([...ROLES]);
  if(!profile.organization_id) throw new Error("Organizasyon bulunamadı.");
  const branchId=clean(formData.get("branch_id"));
  const closureDate=clean(formData.get("closure_date"));
  const estimatedOpenDate=clean(formData.get("estimated_open_date")) || null;
  const note=clean(formData.get("note")) || null;
  if(!branchId || !closureDate) throw new Error("Havuz ve kapanış tarihi zorunludur.");
  const supabase=await createClient();
  const {data:existing}=await supabase.from("facility_season_pauses").select("id").eq("organization_id",profile.organization_id).eq("branch_id",branchId).eq("status","closed").maybeSingle();
  if(existing) throw new Error("Bu tesis için zaten aktif bir kapanış bulunuyor.");
  if(clean(formData.get("confirm_branch"))!==branchId || (estimatedOpenDate && estimatedOpenDate<=closureDate)) throw Error("Şubeyi ve tarihleri kontrol edin.");
  const {data:eligible,error:studentError}=await supabase.from("students").select("id").eq("organization_id",profile.organization_id).eq("branch_id",branchId).eq("status","active").eq("is_active",true).eq("is_deleted",false);
  if(studentError||!eligible?.length)throw Error("Aktif kursiyer bulunamadı.");
  const {data:enrollments,error:enrollmentError}=await supabase.from("student_enrollments").select("id,student_id,group_id,total_lessons,used_lessons,planned_end_date").eq("organization_id",profile.organization_id).eq("branch_id",branchId).eq("status","active").in("student_id",eligible.map(s=>s.id));
  if(enrollmentError||!enrollments?.length||enrollments.length!==Number(formData.get("plan_count"))) throw Error("Plan sayısı değişti. Sayfayı yenileyin.");
  const {data:pause,error}=await supabase.from("facility_season_pauses").insert({organization_id:profile.organization_id,branch_id:branchId,status:"closed",closure_date:closureDate,estimated_open_date:estimatedOpenDate,note,created_by:profile.id}).select("id").single();
  if(error||!pause) throw error || new Error("Kapanış oluşturulamadı.");
  const snapshots=(enrollments||[]).map((e:any)=>({pause_id:pause.id,organization_id:profile.organization_id,student_id:e.student_id,enrollment_id:e.id,source_group_id:e.group_id,remaining_lessons:Math.max(0,Number(e.total_lessons||0)-Number(e.used_lessons||0)),used_lessons_at_close:Math.max(0,Number(e.used_lessons||0)),original_planned_end_date:e.planned_end_date}));
  if(snapshots.length){ const {error:snapshotError}=await supabase.from("facility_pause_student_snapshots").insert(snapshots); if(snapshotError){await supabase.from("facility_season_pauses").delete().eq("id",pause.id).eq("organization_id",profile.organization_id);throw snapshotError;} }
  await supabase.from("student_activity_logs").insert((enrollments||[]).map((e:any)=>({organization_id:profile.organization_id,student_id:e.student_id,activity_type:"facility_pause",title:"Tesis / sezon kapanışı",description:`${closureDate} tarihinden itibaren ders hakkı donduruldu. Kalan ders: ${Math.max(0,Number(e.total_lessons||0)-Number(e.used_lessons||0))}.`,new_value:{pause_id:pause.id,branch_id:branchId,closure_date:closureDate}})));
  refresh(); return {ok:true,pauseId:pause.id,affected:snapshots.length};
}

export async function startFacility(formData:FormData){
  const profile=await requireProfile([...ROLES]); if(!profile.organization_id) throw new Error("Organizasyon bulunamadı.");
  const pauseId=clean(formData.get("pause_id")); const startDate=clean(formData.get("start_date")); const targetBranchId=clean(formData.get("target_branch_id")); const targetGroupId=clean(formData.get("target_group_id"));
  if(!pauseId||!startDate||!targetGroupId) throw new Error("Kapanış, START tarihi ve hedef grup zorunludur.");
  const supabase=await createClient();
  const {data:pause}=await supabase.from("facility_season_pauses").select("*").eq("id",pauseId).eq("organization_id",profile.organization_id).eq("status","closed").maybeSingle(); if(!pause) throw new Error("Aktif kapanış bulunamadı.");
  if(pause.branch_id!==clean(formData.get("branch_id"))||startDate<pause.closure_date)throw Error("Kaynak şube veya tarih geçersiz.");
  const {data:validTarget}=await supabase.from("training_groups").select("id").eq("organization_id",profile.organization_id).eq("branch_id",targetBranchId||pause.branch_id).eq("id",targetGroupId).eq("is_active",true).maybeSingle();
  if(!validTarget)throw Error("Şube ve grup eşleşmiyor.");
  const {data:schedules,error:scheduleError}=await supabase.from("lesson_schedules").select("weekday").eq("organization_id",profile.organization_id).eq("group_id",targetGroupId).eq("is_active",true); if(scheduleError) throw scheduleError;
  const weekdays=Array.from(new Set((schedules||[]).map((s:any)=>Number(s.weekday)).filter((n:number)=>n>=1&&n<=7))); if(!weekdays.length) throw new Error("Hedef grubun aktif ders programı yok.");
  const {data:snapshots,error:snapshotError}=await supabase.from("facility_pause_student_snapshots").select("*,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false).eq("pause_id",pauseId).eq("organization_id",profile.organization_id); if(snapshotError) throw snapshotError;
  for(const row of snapshots||[]){
    const endDate=calculateEndDate(startDate,Number(row.remaining_lessons||0),weekdays);
    const {error}=await supabase.from("student_enrollments").update({group_id:targetGroupId,branch_id:targetBranchId||pause.branch_id,start_date:startDate,planned_end_date:endDate,normal_end_date:endDate,lesson_weekdays:weekdays.map((d:number)=>d===7?0:d),weekly_frequency:weekdays.length,used_lessons:row.used_lessons_at_close,updated_at:new Date().toISOString()}).eq("id",row.enrollment_id).eq("organization_id",profile.organization_id); if(error) throw error;
    await supabase.from("students").update({branch_id:targetBranchId||pause.branch_id,preferred_group_id:targetGroupId,updated_at:new Date().toISOString()}).eq("id",row.student_id).eq("organization_id",profile.organization_id).eq("status","active").eq("is_active",true).eq("is_deleted",false);
    await supabase.from("facility_pause_student_snapshots").update({resumed_at:startDate,target_group_id:targetGroupId,new_planned_end_date:endDate}).eq("id",row.id);
    await supabase.from("student_activity_logs").insert({organization_id:profile.organization_id,student_id:row.student_id,activity_type:targetBranchId&&targetBranchId!==pause.branch_id?"facility_transfer_start":"facility_start",title:targetBranchId&&targetBranchId!==pause.branch_id?"Aktar + START":"Tesis START",description:`${row.remaining_lessons} kalan ders ${startDate} tarihinden itibaren yeniden planlandı. Yeni bitiş: ${endDate}.`,old_value:{branch_id:pause.branch_id,group_id:row.source_group_id},new_value:{branch_id:targetBranchId||pause.branch_id,group_id:targetGroupId,start_date:startDate,planned_end_date:endDate}});
  }
  // Finish the pause interval for any students who became inactive after closure.
  // Do not move their group, restart their package or change their balances.
  const {error:intervalError}=await supabase.from("facility_pause_student_snapshots").update({resumed_at:startDate}).eq("organization_id",profile.organization_id).eq("pause_id",pauseId).is("resumed_at",null);
  if(intervalError)throw intervalError;
  const transferred=Boolean(targetBranchId&&targetBranchId!==pause.branch_id);
  const {error:pauseError}=await supabase.from("facility_season_pauses").update({status:transferred?"transferred":"started",actual_start_date:startDate,target_branch_id:targetBranchId||pause.branch_id,target_group_id:targetGroupId,started_by:profile.id,updated_at:new Date().toISOString()}).eq("id",pauseId).eq("organization_id",profile.organization_id); if(pauseError) throw pauseError;
  refresh(); return {ok:true,affected:(snapshots||[]).length};
}

export async function shortBreak(branch:string,first:string,reopen:string,reason:string,token:string|null){
 await requireProfile([...ROLES]);
 const db=await createClient();
 const {data,error}=await db.rpc("sprint_short_break_v1",{b:branch,first_day:first,reopen,why:reason.trim(),expected:token});
 if(error)return {error:error.code==="P0001"?error.message:"Plan okunamadı. İşlem geçmişini kontrol edin.",plan:null};
 if(data.applied){
   refresh();
   ["/","/telafi-yonetimi","/veli","/egitmen","/raporlar","/hazir-mesajlar"].forEach(path=>revalidatePath(path));
 }
 return {error:"",plan:data};
}
