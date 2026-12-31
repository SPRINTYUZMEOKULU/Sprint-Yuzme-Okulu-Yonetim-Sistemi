import { attendanceRoster, canMarkRegular } from "@/lib/attendance/roster";
import { cancellationSummary } from "@/lib/dashboard/cancellation-summary";
export async function loadAttendanceEligibility(client:any,organizationId:string,lessonDate?:string){
 async function read(table:string,columns:string,filter?:[string,unknown]){const rows:any[]=[];for(let offset=0;;offset+=500){let q=client.from(table).select(columns).eq("organization_id",organizationId);if(filter)q=q.eq(...filter);
 if(lessonDate && table==="lesson_session_exceptions")q=q.eq("lesson_date",lessonDate);
 if(lessonDate && table==="student_compensation_lessons")q=q.eq("lesson_date",lessonDate);
 if(lessonDate && table==="student_activity_logs")q=q.eq("old_value->>cancelled_lesson_date",lessonDate);
 if(lessonDate && table==="student_enrollments")q=q.in("status",["active","scheduled"]);
 const r=await q.order("id").range(offset,offset+499);if(r.error)throw new Error("Yoklama uygunluğu doğrulanamadı.");rows.push(...(r.data||[]));if((r.data||[]).length<500)return rows;}}
 const [students,enrollments,memberships,compensationLessons,exceptions,cancellations]=await Promise.all([
  read("students","id,status,is_deleted",["is_deleted",false]),
  read("student_enrollments","id,student_id,group_id,status,start_date,planned_end_date,normal_end_date,created_at,lesson_weekdays,total_lessons,used_lessons,start_confirmation_required,actual_started_at,freeze_start_date,freeze_resume_date,freeze_restart_pending",lessonDate?undefined:["status","active"]),
  read("student_group_memberships","id,student_id,group_id,is_active",["is_active",true]),
  read("student_compensation_lessons","id,student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status"),
  read("lesson_session_exceptions","id,schedule_id,group_id,branch_id,lesson_date,exception_type"),
  read("student_activity_logs","id,student_id,source_id,old_value,new_value",["activity_type","lesson_cancellation_compensation"])
 ]);return {students,enrollments,memberships,compensationLessons,cancellations,exceptions};
}
export function cancelledSession(exceptions:any[],schedule:any,date:string){
 return (exceptions||[]).some(x=>x.lesson_date===date&&["cancelled","not_held","pool_closed","frozen"].includes(x.exception_type)&&
  (x.schedule_id?x.schedule_id===schedule.id:x.group_id?x.group_id===schedule.group_id:Boolean(x.branch_id&&x.branch_id===schedule.branch_id)));
}
export function missingAttendanceStudents(context:Awaited<ReturnType<typeof loadAttendanceEligibility>>,schedule:any,date:string,records:any[]){
 if(cancelledSession(context.exceptions,schedule,date)||(schedule.makeup_date&&schedule.makeup_date!==date))return [];
 const day=new Date(date+'T12:00:00Z').getUTCDay()||7;
 const roster=attendanceRoster(schedule.makeup_date?{...context,memberships:[]}:context,schedule.group_id,schedule.id,date,day);
 const cancelled=new Set(cancellationSummary(schedule.id,date,context.cancellations,[]).studentIds);
 const saved=new Set(records.filter(r=>r.lesson_date===date&&(r.schedule_id===schedule.id||(!r.schedule_id&&r.group_id===schedule.group_id))).map(r=>r.student_id));
 return roster.students.filter(s=>(!schedule.makeup_date||roster.compensationIds.has(s.id))&&!cancelled.has(s.id)&&!saved.has(s.id)&&(roster.compensationIds.has(s.id)||canMarkRegular(roster.enrollmentByStudent.get(s.id),date)));
}
