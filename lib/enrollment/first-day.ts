import type { createClient } from "@/lib/supabase/server";
import { nextRegisteredLesson } from "./starting";
import { cancellationSummary } from "@/lib/dashboard/cancellation-summary";

type DB = Awaited<ReturnType<typeof createClient>>;
export function reminderDay(date:string,time:string,now:number) {
  const start = Date.parse(date+"T"+time+":00+03:00");
  const midnight = Date.parse(date+"T00:00:00+03:00");
  const from = midnight + (time < "12:00" ? -6 : 9)*3600000;
  return now >= from && now < start ? (now < midnight ? "Yarın" : "Bugün") : null;
}

export async function firstLessons(db:DB,org:string,only?:string,now=Date.now()) {
  const local = (days:number)=>new Date(now+10800000+days*86400000).toISOString().slice(0,10);
  const query = db.from("student_enrollments").select("id,student_id,group_id,branch_id,start_date,lesson_weekdays,created_at")
    .eq("organization_id",org).in("status",["active","scheduled"]).is("actual_started_at",null)
    .gte("start_date",local(-6)).lte("start_date",local(1));
  const result = await (only ? query.eq("student_id",only) : query);
  if(result.error) throw result.error;
  const candidates = result.data || [];
  if(!candidates.length) return [];
  const ids = candidates.map(row=>row.student_id);
  const [students,history,attendance,logs,schedules,exceptions] = await Promise.all([
    db.from("students").select("id,first_name,last_name").eq("organization_id",org).in("id",ids).eq("status","active").eq("is_deleted",false),
    db.from("student_enrollments").select("student_id,id,status").eq("organization_id",org).in("student_id",ids),
    db.from("attendance_records").select("student_id").eq("organization_id",org).in("student_id",ids).in("status",["present","absent","excused"]),
    db.from("student_activity_logs").select("student_id,activity_type,source_id,performed_at,old_value,new_value").eq("organization_id",org).in("student_id",ids).in("activity_type",["legacy_transfer_manager_confirmed","lesson_cancellation_compensation"]),
    db.from("lesson_schedules").select("id,branch_id,group_id,weekday,start_time,end_time").eq("organization_id",org).eq("is_active",true),
    db.from("lesson_session_exceptions").select("lesson_date,schedule_id,group_id,branch_id").eq("organization_id",org).gte("lesson_date",local(-6)).lte("lesson_date",local(1)).in("exception_type",["cancelled","not_held","pool_closed","frozen"])
  ]);
  for(const read of [students,history,attendance,logs,schedules,exceptions]){
    if(read.error || !read.data || read.data.length>=1000) throw new Error("İlk ders verisi eksik");
  }
  return candidates.flatMap(row=>{
    const student=students.data?.find(s=>s.id===row.student_id);
    if(!student || !row.start_date || !row.group_id ||
      history.data?.some(h=>h.student_id===student.id && h.id!==row.id && h.status!=="cancelled") ||
      attendance.data?.some(a=>a.student_id===student.id) ||
      logs.data?.some(a=>a.student_id===student.id && a.activity_type==="legacy_transfer_manager_confirmed")) return [];
    const lesson=nextRegisteredLesson((schedules.data||[]).filter(s=>s.group_id===row.group_id),row.start_date,row.start_date,row.lesson_weekdays,exceptions.data||[]);
    if(!lesson) return [];
    const day=reminderDay(lesson.date,lesson.startTime,now);
    if(!day || exceptions.data?.some(e=>e.lesson_date===lesson.date && (e.schedule_id ? e.schedule_id===lesson.scheduleId : e.group_id ? e.group_id===row.group_id : !e.branch_id || e.branch_id===row.branch_id))) return [];
    if(cancellationSummary(lesson.scheduleId,lesson.date,logs.data||[],[]).studentIds.includes(student.id)) return [];
    return [{student,row,lesson,day}];
  });
}

export function welcomeText(child:boolean,name:string,guardian:string,day:string,time:string,place:string,map:string){
  return [
    "*SPRİNT YÜZME OKULU*",
    child ? "Sayın Velimiz"+(guardian?" *"+guardian+"*":"")+"," : "Sayın Kursiyerimiz *"+name+"*,",
    child ? day+" *"+name+"* ilk yüzme dersine başlıyor. Ailece SPRİNT’e hoş geldiniz!" : day+" ilk yüzme dersinizde buluşuyoruz. SPRİNT’e hoş geldiniz!",
    "*Saat "+time+"*\n*"+place+"*"+(map?"\n"+map:""),
    "Mayo, yüzücü gözlüğü, havlu ve havuz terliğini yanınıza almayı unutmayın.",
    "*SPRİNT yüzme bonesi hediyemiz!* Ayrıca bone getirmenize gerek yok.",
    "Rahatça hazırlanabilmeniz için dersten *15 dakika önce* havuzda olmanızı rica ederiz.",
    "Herhangi bir sorunuz olursa bizimle iletişime geçebilirsiniz.\n*SPRİNT Bilgilendirme Hattı*\n0551 896 83 19",
    "Havuzda görüşmek üzere."
  ].join("\n\n");
}
