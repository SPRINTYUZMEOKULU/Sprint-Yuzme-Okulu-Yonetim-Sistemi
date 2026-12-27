import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { buildCancellationHistory } from "@/lib/lesson-operations/history";
import HistoryClient from "./history-client";
export const dynamic="force-dynamic";
export default async function CancellationHistoryPage(){
 const profile=await requireProfile(["owner","admin","branch_manager","registration_staff"]);
 const db=await createClient(),org=profile.organization_id;
 if(!org)return <main>Organizasyon bilgisi bulunamadı.</main>;
 const since=new Date(Date.now()-30*86400000).toISOString();
 const [logs,messages,schedules,groups,changes,first]=await Promise.all([
  db.from("student_activity_logs").select("id,student_id,activity_type,description,old_value,new_value,source_id,performed_at").eq("organization_id",org).in("activity_type",["lesson_cancellation_compensation","lesson_cancellation_skipped"]).gte("performed_at",since).order("performed_at",{ascending:false}).limit(1000),
  db.from("message_logs").select("student_id,message_body,recipient,status,sent_at,prepared_at,metadata").eq("organization_id",org).eq("template_key","lesson_cancellation_compensation").gte("prepared_at",since).order("prepared_at",{ascending:false}).limit(1000),
  db.from("lesson_schedules").select("id,group_id,start_time,is_active,weekday,makeup_date").eq("organization_id",org),
  db.from("training_groups").select("id,name,is_active").eq("organization_id",org),
  db.from("student_activity_logs").select("student_id,old_value,new_value,source_id,performed_at").eq("organization_id",org).in("activity_type",["compensation_rescheduled","compensation_cancelled"]).gte("performed_at",since).order("performed_at",{ascending:false}).limit(1000),
  db.from("message_logs").select("id,student_id,message_body,recipient,status,metadata").eq("organization_id",org).eq("template_key","starting_lesson_cancellation").eq("channel","whatsapp").gte("prepared_at",since).order("prepared_at",{ascending:false}).limit(1000),
 ]);
 const error=logs.error||messages.error||schedules.error||groups.error||changes.error;
 if(error)return <main style={{padding:24}}><Link href="/ders-operasyonlari">Ders İptali / Telafi</Link><p role="alert">İşlem geçmişi yüklenemedi. Lütfen yeniden deneyin.</p></main>;
 const ids=[...new Set([...(logs.data||[]),...(first.data||[])].map(l=>l.student_id).filter(Boolean))];
 const eligibleStudents=new Set<string>();
 const names=new Map<string,string>();
 for(let offset=0;offset<ids.length;offset+=100){
  const students=await db.from("students").select("id,first_name,last_name,is_active,status,is_deleted").eq("organization_id",org).in("id",ids.slice(offset,offset+100));
  if(students.error)return <main style={{padding:24}}>Kursiyer adları yüklenemedi. Lütfen yeniden deneyin.</main>;
  for(const s of students.data||[])if(s.is_active&&!s.is_deleted&&s.status!=="passive")eligibleStudents.add(s.id);
  for(const s of students.data||[])names.set(s.id,`${s.first_name||""} ${s.last_name||""}`.trim());
 }
 const plans=new Map<string,{enrollmentId:string;groupId:string;groupName:string;slots?:{day:number;time:string}[];days:number[];total:number;end:string|null}>();
 let checkFailed=false;
 const firstRows=(first.data||[]).filter(m=>m.student_id&&m.status!=="cancelled");
 const keys=[...new Set(firstRows.map(m=>String((m.metadata as any)?.enrollment_id||"")).filter(id=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)))];
 for(let i=0;i<keys.length;i+=100){
   const result=await db.from("student_enrollments").select("id,student_id,group_id,start_date,total_lessons,lesson_weekdays,planned_end_date").eq("organization_id",org).eq("status","active").eq("start_confirmation_required",true).is("actual_started_at",null).eq("used_lessons",0).in("id",keys.slice(i,i+100));
   if(result.error){checkFailed=true;continue}
   for(const e of result.data||[]){
     const group=(groups.data||[]).find(g=>g.id===e.group_id&&g.is_active);
     if(!group||!eligibleStudents.has(e.student_id)||!e.total_lessons)continue;
     const slots=(schedules.data||[]).filter(s=>s.group_id===group.id&&s.is_active&&!s.makeup_date).map(s=>Number(s.weekday)||7);
     const days=[...new Set<number>((e.lesson_weekdays?.length?e.lesson_weekdays:slots).map((v:number)=>Number(v)||7))].filter(day=>slots.includes(day));
     if(!days.length)continue;
     for(const row of firstRows){
       const meta=row.metadata as any;
       if(meta?.enrollment_id===e.id&&row.student_id===e.student_id&&meta.group_id===group.id&&meta.cancelled_date===e.start_date)
         plans.set(row.id,{slots:(schedules.data||[]).filter(s=>s.group_id===group.id&&s.is_active&&!s.makeup_date).map(s=>({day:Number(s.weekday)||7,time:String(s.start_time).slice(0,5)})),enrollmentId:e.id,groupId:group.id,groupName:group.name,days,total:e.total_lessons,end:e.planned_end_date});
     }
   }
 }
 const sessions=buildCancellationHistory(logs.data||[],messages.data||[],names,new Map((schedules.data||[]).map(s=>[s.id,s])),new Map((groups.data||[]).map(g=>[g.id,g.name])),changes.data||[]);
 return <HistoryClient actor={profile.id} firstError={!!first.error||checkFailed} first={firstRows.map(m=>({plan:plans.get(m.id),id:m.id,studentId:m.student_id!,name:names.get(m.student_id!)||"Kursiyer",date:String((m.metadata as any)?.cancelled_date||""),status:m.status,body:m.message_body||"",recipient:m.recipient||""}))} sessions={sessions} truncated={(logs.data||[]).length>=1000||(messages.data||[]).length>=1000||(changes.data||[]).length>=1000}/>;
}
