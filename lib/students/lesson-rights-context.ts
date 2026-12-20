import { compensationEndDate, latestPlannedMakeupDate } from "@/lib/students/compensation-message";
import { studentLessonRights } from "@/lib/students/lesson-rights";

export async function loadLessonRightsContext(client:any,organizationId:string,studentIds?:string[]){
 // Bound URL length for PostgREST requests and avoid empty in() filters.
 const ids = studentIds ? Array.from(new Set(studentIds)) : undefined;
 const batches: (string[] | undefined)[] = [];
 if (!ids) batches.push(undefined);
 else for (let i=0;i<ids.length;i+=100) batches.push(ids.slice(i,i+100));
 async function balancesForStudents() {
  const data:any[]=[];
  for (const batch of batches) {
   if (!batch) continue;
   const result=await client.from("student_lesson_balance").select("student_id,compensation_lesson_balance").in("student_id",batch);
   if (result.error) throw new Error("Telafi bakiyesi doğrulanamadı.");
   data.push(...(result.data||[]));
  }
  return {data};
 }
 async function read(table:string,columns:string,filter?:[string,string]){
  const rows:any[]=[];
  for (const batch of batches) for(let offset=0;;offset+=500){
   let q=client.from(table).select(columns).eq("organization_id",organizationId);
   if(batch)q=q.in("student_id",batch);
   if(filter)q=q.eq(filter[0],filter[1]);
   const r=await q.order("id").range(offset,offset+499);
   if(r.error)throw new Error(`Ders ve telafi bilgileri yüklenemedi: ${r.error.message}`);
   rows.push(...(r.data||[]));if((r.data||[]).length<500)break;
  }
  return rows;
 }
 const [compensations,cancellations,schedules,balances]=await Promise.all([
  read("student_compensation_lessons","id,student_id,enrollment_id,lesson_date,status"),
  read("student_activity_logs","id,student_id,source_id,old_value,new_value",["activity_type","lesson_cancellation_compensation"]),
  client.from("lesson_schedules").select("id,group_id,start_time,end_time").eq("organization_id",organizationId),
  // This legacy view has no organization column; student IDs scope it explicitly.
  balancesForStudents()
 ]);
 if(schedules.error)throw new Error("Ders ve telafi bakiyesi doğrulanamadı.");
 const clock=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
 const part=(t:string)=>clock.find(p=>p.type===t)?.value||"";
 return {compensations,cancellations,schedules:schedules.data||[],balances:new Map<string,number>((balances.data||[]).map((b:any)=>[b.student_id,Number(b.compensation_lesson_balance||0)])),today:`${part("year")}-${part("month")}-${part("day")}`,time:`${part("hour")}:${part("minute")}`};
}
export function rightsForEnrollment(context:Awaited<ReturnType<typeof loadLessonRightsContext>>,enrollment:any,legacyCompensation?:number){
 const rights=studentLessonRights({total:Number(enrollment?.total_lessons||0),scheduledUsed:Number(enrollment?.used_lessons||0),
  legacyCompensation:legacyCompensation??context.balances.get(enrollment?.student_id)??0,enrollment,
  compensations:context.compensations.filter(c=>c.student_id===enrollment?.student_id),
  cancellations:context.cancellations.filter(c=>c.student_id===enrollment?.student_id),schedules:context.schedules,today:context.today,time:context.time});
 const periodLessons = context.compensations.filter(c =>
  c.student_id === enrollment?.student_id && Boolean(enrollment?.id) && c.enrollment_id === enrollment.id);
 const lastMakeupDate = latestPlannedMakeupDate(periodLessons);
 const plannedCompensation = periodLessons.filter(c => c.status === "planned").length;
 const endDate = compensationEndDate(enrollment?.planned_end_date, periodLessons);
 return {...rights,plannedCompensation,endDate,lastMakeupDate};
}

export function indexLessonContext(context: Awaited<ReturnType<typeof loadLessonRightsContext>>) {
  function index(rows: any[]) {
    const map = new Map<string, any[]>();
    for (const row of rows) {
      const bucket = map.get(row.student_id);
      if (bucket) bucket.push(row);
      else map.set(row.student_id, [row]);
    }
    return map;
  }
  const lessons = index(context.compensations);
  const logs = index(context.cancellations);
  return (studentId: string) => ({
    ...context,
    compensations: lessons.get(studentId) ?? [],
    cancellations: logs.get(studentId) ?? []
  });
}
