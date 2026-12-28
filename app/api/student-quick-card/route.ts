import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { studentLessonRights } from "@/lib/students/lesson-rights";
import { latestPlannedMakeupDate } from "@/lib/students/compensation-message";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const profile = await requireProfile(["owner","admin","registration_staff","branch_manager","accounting","coach"]);
  const org = profile.organization_id;
  const params = new URL(request.url).searchParams;
  const id = params.get("studentId");
  if (!org || !id || !/^[a-f0-9-]{36}$/i.test(id)) return new Response(null,{status:400});
  const db = await createClient();
  const student = await db.from("students").select("id").eq("id",id).eq("organization_id",org).eq("is_deleted",false).maybeSingle();
  if (!student.data) return new Response(null,{status:404});
  const json = (body:object)=>Response.json(body,{headers:{"Cache-Control":"private, no-store"}});
  const contacts = db.from("guardian_students").select("is_primary,receives_messages,guardians!inner(full_name,phone,whatsapp_permission)")
    .eq("student_id",id).eq("guardians.organization_id",org).eq("guardians.is_active",true).order("is_primary",{ascending:false})
    .then(({data})=>(data || []).flatMap((r:any)=>[r.guardians].flat().filter(Boolean).map(g=>({name:g.full_name,phone:g.phone,message:r.receives_messages!==false && g.whatsapp_permission!==false}))));
  if(params.has("contacts")) return json({contacts:await contacts});
  const [en,plan,makeups,logs,finance] = await Promise.all([
    db.from("student_enrollments").select("id,group_id,start_date,planned_end_date,lesson_weekdays,total_lessons,package_id")
      .eq("student_id",id).eq("status","active").order("created_at",{ascending:false}).limit(1).maybeSingle(),
    db.from("student_attendance_plans").select("enrollment_id,normal_planned_end_date,selected_weekdays")
      .eq("student_id",id).eq("is_active",true).order("created_at",{ascending:false}).limit(1).maybeSingle(),
    db.from("student_compensation_lessons").select("enrollment_id,lesson_date,status").eq("organization_id",org).eq("student_id",id),
    db.from("student_activity_logs").select("source_id,old_value,new_value").eq("organization_id",org).eq("student_id",id).eq("activity_type","lesson_cancellation_compensation"),
    profile.role==="coach"?null:db.from("student_payment_summary").select("outstanding_balance").eq("student_id",id).eq("organization_id",org).maybeSingle()
  ]);
  const base={contacts:await contacts,balance:finance?.data?.outstanding_balance};
  const e=en.data;
  if(!e) return json({...base,error:en.error?"Kayıt doğrulanamadı":"Aktif kayıt yok"});
  const [usage,schedules,pack,group]=await Promise.all([
    db.rpc("scheduled_used_lessons",{p_enrollment_id:e.id}),
    db.from("lesson_schedules").select("id,group_id,start_time,end_time,weekday,is_active,makeup_date").eq("organization_id",org).eq("group_id",e.group_id),
    e.total_lessons==null && e.package_id?db.from("course_packages").select("lesson_count").eq("id",e.package_id).maybeSingle():null,
    db.from("training_groups").select("coach:profiles!training_groups_primary_coach_id_fkey(full_name)").eq("id",e.group_id).eq("organization_id",org).maybeSingle()
  ]);
  const total=e.total_lessons??pack?.data?.lesson_count;
  if(total==null || usage.data==null || [plan,usage,schedules,makeups,logs].some(r=>r.error)) return json({...base,error:"Ders hakları doğrulanamadı"});
  const [today,time]=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul",dateStyle:"short",timeStyle:"short"}).format(new Date()).split(" ");
  const rows=(makeups.data||[]).filter(r=>r.enrollment_id===e.id);
  const rights=studentLessonRights({total:Number(total),scheduledUsed:Number(usage.data),legacyCompensation:0,enrollment:e,compensations:rows,cancellations:logs.data||[],schedules:schedules.data||[],today,time});
  const normalEnd=plan.data?.normal_planned_end_date??e.planned_end_date;
  const days:number[]=(plan.data?.selected_weekdays?.length ? plan.data.selected_weekdays : e.lesson_weekdays||[]).map((n:number)=>Number(n)||7);
  const weekdays=days.map(day=>["","Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi","Pazar"][day]).filter(Boolean).join(", ");
  let next="";
  if(rights.normal && days?.length && normalEnd && e.start_date){
    const day=new Date((today>e.start_date?today:e.start_date)+"T00:00:00Z");
    for(let i=0;i<28&&!next;i++,day.setUTCDate(day.getUTCDate()+1)){
      const date=day.toISOString().slice(0,10);
      if(date>normalEnd)break;
      const weekday=day.getUTCDay()||7;
      if(!days.includes(weekday))continue;
      const slot=(schedules.data||[]).filter(s=>s.is_active&&!s.makeup_date&&(Number(s.weekday)||7)===weekday && (date!==today||s.start_time.slice(0,5)>time)
        && !logs.data?.some(l=>l.source_id===s.id && l.old_value?.cancelled_lesson_date===date)).sort((a,b)=>a.start_time.localeCompare(b.start_time))[0];
      if(slot)next=date+" "+slot.start_time.slice(0,5);
    }
  }
  return json({...base,rights,packageSize:Number(total),normalEnd,weekdays,makeupEnd:latestPlannedMakeupDate(rows),next,coach:[group.data?.coach].flat()[0]?.full_name});
}
