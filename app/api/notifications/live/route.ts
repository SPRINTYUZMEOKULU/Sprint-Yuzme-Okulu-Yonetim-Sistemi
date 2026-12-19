import { currentPaymentDues, paymentDueBody } from "@/lib/notifications/current-payment-dues";
import { assistantReminderType, dueAssistantReminders } from "@/lib/assistant/reminder";
import { completedApprovalEvents } from "@/lib/notifications/completed-approvals";
import { resolveStartedRenewalNotifications } from "@/lib/enrollment/renewal-lifecycle";
import { runRegistrationBackground } from "@/lib/notifications/registration-background";
import {decorateNoteReminders} from "@/lib/notifications/note-reminder-state";
import { readSettings } from "@/lib/settings/server";
import { loadAttendanceEligibility, missingAttendanceStudents } from "@/lib/notifications/attendance-eligibility";
// @ts-nocheck
import { NextRequest, NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";

const ROLES = ["owner","admin","branch_manager","registration_staff","accounting","coach"] as const;
export const dynamic = "force-dynamic";
type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

function trClock(){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
  const get=(type:string)=>parts.find((part)=>part.type===type)?.value||"";
  return {date:`${get("year")}-${get("month")}-${get("day")}`,time:`${get("hour")}:${get("minute")}`};
}
function isoWeekday(date:string){ const n=new Date(`${date}T12:00:00+03:00`).getDay(); return n===0?7:n; }
function trTimestamp(date:string,time:string){ return new Date(`${date}T${time}:00+03:00`).getTime(); }

async function syncStartingStudentNotifications(supabase: SupabaseClient, organizationId: string) {
  const clock=trClock();
  const weekday=isoWeekday(clock.date);
  const now=Date.now();
  const [studentsResult,enrollmentsResult,attendanceResult,schedulesResult,groupsResult,existingResult]=await Promise.all([
    supabase.from("students").select("id,first_name,last_name").eq("organization_id",organizationId).eq("status","active").eq("is_deleted",false),
    supabase.from("student_enrollments").select("id,student_id,group_id,branch_id,start_date,created_at").eq("organization_id",organizationId).eq("status","active").order("created_at",{ascending:false}),
    supabase.from("attendance_records").select("student_id").eq("organization_id",organizationId),
    supabase.from("lesson_schedules").select("id,group_id,weekday,start_time,end_time").eq("organization_id",organizationId).eq("is_active",true).eq("weekday",weekday),
    supabase.from("training_groups").select("id,name").eq("organization_id",organizationId),
    supabase.from("system_notifications").select("id,entity_id,is_read,metadata").eq("organization_id",organizationId).eq("event_key","starting_students_one_hour"),
  ]);
  const error=studentsResult.error||enrollmentsResult.error||attendanceResult.error||schedulesResult.error||groupsResult.error||existingResult.error;
  if(error){ console.error("starting student notification lookup error:",error); return; }

  const activeStudents=new Map((studentsResult.data||[]).map((student:any)=>[String(student.id),student]));
  const attended=new Set((attendanceResult.data||[]).map((row:any)=>String(row.student_id)).filter(Boolean));
  const enrollmentMap=new Map<string,any>();
  for(const row of enrollmentsResult.data||[]){
    const studentId=String(row.student_id||"");
    if(studentId&&!enrollmentMap.has(studentId)) enrollmentMap.set(studentId,row);
  }
  const groupMap=new Map((groupsResult.data||[]).map((group:any)=>[String(group.id),group.name||"Grup"]));
  const schedulesByGroup=new Map<string,any[]>();
  for(const row of schedulesResult.data||[]){
    const groupId=String(row.group_id||"");
    if(!groupId) continue;
    const list=schedulesByGroup.get(groupId)||[];
    list.push(row);
    schedulesByGroup.set(groupId,list);
  }

  const slotMap=new Map<string,{time:string,count:number,names:string[],groups:Set<string>}>();
  for(const [studentId,enrollment] of enrollmentMap.entries()){
    if(!activeStudents.has(studentId)||attended.has(studentId)) continue;
    if(enrollment.start_date&&String(enrollment.start_date)>clock.date) continue;
    const groupId=String(enrollment.group_id||"");
    const schedules=(schedulesByGroup.get(groupId)||[]).sort((a:any,b:any)=>String(a.start_time||"").localeCompare(String(b.start_time||"")));
    if(!schedules.length) continue;
    const schedule=schedules[0];
    const time=String(schedule.start_time||"").slice(0,5);
    if(!time) continue;
    const lessonAt=trTimestamp(clock.date,time);
    const reminderAt=lessonAt-60*60*1000;
    if(now<reminderAt||now>=lessonAt) continue;
    const student=activeStudents.get(studentId);
    const name=`${student?.first_name||""} ${student?.last_name||""}`.trim();
    const current=slotMap.get(time)||{time,count:0,names:[],groups:new Set<string>()};
    current.count+=1;
    if(name&&current.names.length<3) current.names.push(name);
    if(groupMap.get(groupId)) current.groups.add(String(groupMap.get(groupId)));
    slotMap.set(time,current);
  }

  const existingRows=existingResult.data||[];
  const existingKeys=new Set(existingRows.map((row:any)=>String(row.entity_id||`${row.metadata?.lesson_date||""}:${row.metadata?.start_time||""}`)));
  const activeKeys=new Set([...slotMap.keys()].map((time)=>`${clock.date}:${time}`));
  const staleIds=existingRows.filter((row:any)=>!row.is_read&&!activeKeys.has(String(row.entity_id||`${row.metadata?.lesson_date||""}:${row.metadata?.start_time||""}`))).map((row:any)=>row.id);
  if(staleIds.length) await supabase.from("system_notifications").update({is_read:true,read_at:new Date().toISOString()}).eq("organization_id",organizationId).in("id",staleIds);

  const inserts=[...slotMap.values()].flatMap((slot)=>{
    const entityId=`${clock.date}:${slot.time}`;
    if(existingKeys.has(entityId)) return [];
    const noun=slot.count===1?"kursiyer":"kursiyer";
    const preview=slot.names.length?` ${slot.names.join(", ")}${slot.count>slot.names.length?" ve diğerleri":""}.`:"";
    return [{
      organization_id:organizationId,
      recipient_profile_id:null,
      recipient_user_id:null,
      notification_type:"starting_students_one_hour",
      category:"students",
      event_key:"starting_students_one_hour",
      title:`${slot.time} seansı · ${slot.count} ${noun} başlıyor`,
      body:`Bugün ${slot.time} seansında ${slot.count} ${noun} ilk dersine başlayacak.${preview}`,
      message:`Bugün ${slot.time} seansında ${slot.count} ${noun} ilk dersine başlayacak.${preview}`,
      priority:"high",
      severity:"info",
      student_id:null,
      source_type:"starting_students",
      source_id:null,
      entity_type:"starting_slot",
      entity_id:entityId,
      target_path:"/baslayacak-kursiyerler",
      is_read:false,
      push_required:false,
      push_requested:false,
      metadata:{lesson_date:clock.date,start_time:slot.time,count:slot.count,names:slot.names,groups:[...slot.groups]},
    }];
  });
  if(inserts.length){
    const {error:insertError}=await supabase.from("system_notifications").insert(inserts);
    if(insertError) console.error("starting student notification insert error:",insertError);
  }
}

// Only throttle periodic maintenance. Authentication and recipient reads always run.
const lastMaintenance = new Map<string,number>();
function maintenanceDue(key:string, periodic:boolean){
  const now=Date.now();
  if(periodic && now-(lastMaintenance.get(key)??0)<30000)return false;
  if(lastMaintenance.size>=512)for(const [k,stamp] of Array.from(lastMaintenance))if(now-stamp>=30000)lastMaintenance.delete(k);
  if(lastMaintenance.size<512)lastMaintenance.set(key,now);
  return true;
}
export async function GET(request:Request){
 try{
  const profile=await requireProfile([...ROLES]); if(!profile.organization_id) return NextResponse.json({ok:true,notifications:[]});
  const supabase=await createClient(); const manager=["owner","admin"].includes(String((profile as any).role||""));
  const maintenanceKey=[profile.organization_id,profile.id,profile.role].join(":");
  if(maintenanceDue(maintenanceKey,request.headers.get("X-Sprint-Poll")==="1")){
  const backgroundResults = await Promise.allSettled([
    resolveStartedRenewalNotifications(supabase, profile.organization_id),
    ...(["owner", "admin", "branch_manager", "registration_staff"].includes(profile.role)
      ? [runRegistrationBackground(supabase, profile.organization_id)] : []),
    syncStartingStudentNotifications(supabase,profile.organization_id),
  ]);
  for (const result of backgroundResults) {
    if (result.status === "rejected") console.error("SprintOS live notification sync:", result.reason);
  }
  if(backgroundResults.some(result=>result.status==="rejected"))lastMaintenance.delete(maintenanceKey);
  }
  const recipientFilter=`recipient_profile_id.eq.${profile.id},recipient_user_id.eq.${profile.id},and(recipient_profile_id.is.null,recipient_user_id.is.null)`;
  const since=new Date(Date.now()-48*60*60*1000).toISOString(); const nowIso=new Date().toISOString();
  const supportRequests = ["owner", "admin", "branch_manager"].includes(profile.role)
    ? supabase.from("system_notifications").select("id,title,body,message,severity,priority,event_key,target_path,created_at")
      .eq("organization_id", profile.organization_id)
      .eq("recipient_profile_id", profile.id)
      .eq("notification_type", "login_support_request")
      .eq("is_read", false)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(12)
    : Promise.resolve({ data: [], error: null });
  const [notificationResult,dueReminderResult,supportResult]=await Promise.all([
   supabase.from("system_notifications").select("id,title,body,message,severity,priority,event_key,notification_type,target_path,student_id,entity_id,source_type,source_id,metadata,created_at,is_read,recipient_profile_id,recipient_user_id").eq("organization_id",profile.organization_id).eq("is_read",false).neq("notification_type","login_support_request").or(`event_key.is.null,event_key.not.in.(${[...completedApprovalEvents,"shared_notification_task_completed","attendance_saved","attendance_completed","first_lesson_attended"].join(",")})`).or(`created_at.gte.${since},notification_type.eq.registration_note_reminder,notification_type.eq.student_note_reminder,notification_type.eq.payment_due,notification_type.eq.renewal_decision_required,notification_type.eq.registration_completion_required,notification_type.eq.starting_students_one_hour,notification_type.eq.${assistantReminderType}`).or(recipientFilter).or(dueAssistantReminders(nowIso)).order("created_at",{ascending:false}).limit(50),
   supabase.from("student_activity_logs").select("id,student_id,title,description,reminder_at,performed_by,source_type,source_id,new_value").eq("organization_id",profile.organization_id).in("activity_type",["registration_note","student_note_reminder"]).eq("reminder_completed",false).eq("performed_by",profile.id).not("reminder_at","is",null).lte("reminder_at",nowIso).order("reminder_at",{ascending:true}).limit(20),
   supportRequests,
  ]);
  if (supportResult.error) console.error("SprintOS live support requests:", supportResult.error);
  const supportNotifications = (supportResult.data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    body: row.message || row.body,
    severity: row.severity,
    priority: row.priority,
    eventKey: row.event_key,
    targetPath: row.target_path || "/bildirimler",
    createdAt: row.created_at,
  }));
  const {data,error}=notificationResult; if(error) {
    if (supportNotifications.length) return NextResponse.json({ ok: true, notifications: supportNotifications });
    return NextResponse.json({ok:false,error:error.message},{status:500});
  }
  let rows=await decorateNoteReminders(supabase,profile.organization_id,data||[]);
  rows=rows.filter((row:any)=>!row.reminderCompleted);
  const paymentRows = rows.filter(row => row.notification_type === "payment_due");
  if (paymentRows.length) {
    const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Istanbul"}).format(new Date());
    const ids = [...new Set<string>(paymentRows.map(row => String(row.student_id || "")).filter(Boolean))];
    const dues = ids.length ? await currentPaymentDues(supabase,profile.organization_id,today,ids) : new Map();
    rows = rows.filter(row => {
      if (row.notification_type !== "payment_due") return true;
      const due = dues.get(String(row.entity_id));
      if (!due || due.studentId !== row.student_id || due.dueDate !== row.metadata?.payment_due_date) return false;
      row.body = paymentDueBody(due.name,due.amount);
      return true;
    });
  }
  const attendanceWarnings=rows.filter(row=>row.event_key==="attendance_missing");
  if(attendanceWarnings.length){
    const {values:attendanceSettings}=await readSettings(supabase,profile.organization_id,"ders");
    const lessonDates=[...new Set(attendanceWarnings.map(row=>row.metadata?.lesson_date).filter(date=>typeof date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(date)))];
    const [eligibility,schedules,records]=await Promise.all([
      loadAttendanceEligibility(supabase,profile.organization_id),
      supabase.from("lesson_schedules").select("id,group_id,start_time").eq("organization_id",profile.organization_id),
      lessonDates.length ? supabase.from("attendance_records").select("student_id,schedule_id,group_id,lesson_date").eq("organization_id",profile.organization_id).in("lesson_date",lessonDates) : Promise.resolve({data:[],error:null})
    ]);
    if(schedules.error||records.error)throw new Error("Yoklama uyarıları doğrulanamadı.");
    const obsolete=new Set<string>();
    for(const row of attendanceWarnings){const schedule=(schedules.data||[]).find(s=>s.id===row.entity_id);const date=row.metadata?.lesson_date;
      if(!attendanceSettings.missing_alert_enabled || (schedule&&date&&(Date.now()<trTimestamp(date,String(schedule.start_time).slice(0,5))+Number(attendanceSettings.missing_alert_minutes)*60000 || !missingAttendanceStudents(eligibility,schedule,date,records.data||[]).length))){obsolete.add(row.id);await supabase.from("system_notifications").update({is_read:true,read_at:nowIso,metadata:{...(row.metadata||{}),resolved_reason:"cancelled_or_no_pending_attendance"}}).eq("organization_id",profile.organization_id).eq("id",row.id);}
    }rows=rows.filter(row=>!obsolete.has(row.id));
  }
  const renewalApprovalIds=rows.filter((row:any)=>row.event_key==="registration_custom_lesson_count_approved"&&row.entity_id).map((row:any)=>row.entity_id as string);
  const approvalSource=new Map<string,string>();
  if(renewalApprovalIds.length){ const {data:approvals}=await supabase.from("approval_requests").select("id,metadata").eq("organization_id",profile.organization_id).in("id",renewalApprovalIds); for(const approval of approvals||[]){ const metadata=approval.metadata&&typeof approval.metadata==="object"?approval.metadata:{}; approvalSource.set(approval.id,String((metadata as any).source||"")); } }
  const statusSourceIds=rows.filter((row:any)=>row.source_type==="student_status"&&row.source_id).map((row:any)=>String(row.source_id)); const statusRequests=new Map<string,any>();
  if(statusSourceIds.length){ const {data:statusRows}=await supabase.from("student_status_change_requests").select("id,requested_by,request_type,requested_status,new_status,status,student_id").eq("organization_id",profile.organization_id).in("id",statusSourceIds); for(const item of statusRows||[]) statusRequests.set(String(item.id),item); }
  const now=Date.now();
  const visibleRows=rows.filter((row:any)=>{ if(["registration_note_reminder","student_note_reminder"].includes(row.notification_type)){ const reminderAt=row.metadata?.reminder_at; const reminderTime=reminderAt?new Date(reminderAt).getTime():Number.NaN; if(Number.isFinite(reminderTime)&&reminderTime>now)return false; } if(manager)return true; if(row.recipient_profile_id===profile.id||row.recipient_user_id===profile.id)return true; if(row.notification_type==="payment_due"&&["branch_manager","registration_staff","accounting"].includes(String((profile as any).role||"")))return true; if(row.notification_type==="starting_students_one_hour"&&["branch_manager","registration_staff","coach"].includes(String((profile as any).role||"")))return true; if(row.notification_type==="student_status_approved"&&row.source_id){ const statusRequest=statusRequests.get(String(row.source_id)); return statusRequest?.requested_by===profile.id; } return false; });
  const scheduledNotifications=visibleRows.map((row:any)=>{ let targetPath=row.target_path||"/bildirimler"; if(row.notification_type==="registration_note_reminder"&&row.student_id)targetPath=`/ogrenciler/${row.student_id}#notlar`; if(row.notification_type==="payment_due"&&row.student_id)targetPath=`/ogrenciler/${row.student_id}?bildirim=odeme`; if(row.notification_type==="starting_students_one_hour")targetPath="/baslayacak-kursiyerler"; if(row.event_key==="registration_custom_lesson_count_approved"&&row.student_id&&row.entity_id&&approvalSource.get(row.entity_id)==="student_renewal_center")targetPath=`/ogrenciler/${row.student_id}?renewalApproval=approved`; if(row.notification_type==="student_status_approved"&&row.source_id){ const statusRequest=statusRequests.get(String(row.source_id)); const targetStatus=String(statusRequest?.requested_status||statusRequest?.new_status||""); if(targetStatus==="passive"||statusRequest?.request_type==="deactivate")targetPath=`/onay-merkezi?status=approved&archiveRequestId=${encodeURIComponent(String(row.source_id))}`; } const dedupeKey=`${row.event_key||row.notification_type||row.id}:${row.entity_id||row.source_id||row.id}:${row.metadata?.payment_due_date||row.metadata?.lesson_date||""}:${row.metadata?.start_time||""}`; return {id:row.id,dedupeKey,title:row.title||"SprintOS Bildirimi",body:row.body||row.message||"Yeni bir işlem bildirimi var.",severity:row.severity||"info",priority:row.priority||"normal",eventKey:row.event_key||null,targetPath,createdAt:row.created_at,authorName:row.authorName,authorRole:row.authorRole}; });
  const dueSourceIds=(dueReminderResult.data||[]).flatMap((item:any)=>[item.id,item.source_id].filter(Boolean));
  const handledResult=dueSourceIds.length?await supabase.from("system_notifications").select("source_id,entity_id")
    .eq("organization_id",profile.organization_id).eq("is_read",true)
    .in("notification_type",["registration_note_reminder","student_note_reminder"])
    .in("source_id",dueSourceIds).or(recipientFilter):{data:[],error:null};
  if(handledResult.error)throw new Error("Hatırlatma okundu durumu doğrulanamadı.");
  const scheduledSourceIds=new Set(visibleRows.filter((row:any)=>["registration_note","student_note","student_note_reminder"].includes(row.source_type)).flatMap((row:any)=>[row.source_id,row.entity_id].filter(Boolean).map(String)));
  for(const handled of handledResult.data||[]){if(handled.source_id)scheduledSourceIds.add(String(handled.source_id));if(handled.entity_id)scheduledSourceIds.add(String(handled.entity_id));}
  const fallbackReminders=(dueReminderResult.data||[]).filter((item:any)=>!item.new_value?.reminder_dismissed_profiles?.includes(profile.id)).filter((item:any)=>!scheduledSourceIds.has(String(item.id))&&!(item.source_type==="student_note"&&scheduledSourceIds.has(String(item.source_id)))).map((item:any)=>({id:`reminder:${item.id}`,dedupeKey:`registration_note_reminder:${item.id}`,title:item.title||"Öğrenci notu hatırlatması",body:item.description||"Takip zamanı gelen bir öğrenci notunuz var.",severity:"warning",priority:"normal",eventKey:"registration_note_reminder",targetPath:`/ogrenciler/${item.student_id}#${item.source_type==="approval_request"?"kayit-dondurma":"notlar"}`,createdAt:item.reminder_at,notification_type:item.activity_type==="registration_note"?"registration_note_reminder":"student_note_reminder",student_id:item.student_id,source_id:item.id,entity_id:item.source_type==="student_note"?item.source_id:null}));
  const fallback=await decorateNoteReminders(supabase,profile.organization_id,fallbackReminders);
  return NextResponse.json({ok:true,notifications:[...supportNotifications,...fallback.filter((row:any)=>!row.reminderCompleted),...scheduledNotifications].slice(0,12)});
 }catch(error){ return NextResponse.json({ok:false,error:error instanceof Error?error.message:"Bildirimler alınamadı."},{status:500}); }
}

export async function POST(request:NextRequest){
 try{ const profile=await requireProfile([...ROLES]); const body=await request.json(); const id=String(body.id||""); if(!profile.organization_id||!id)return NextResponse.json({ok:false,error:"Bildirim bilgisi eksik."},{status:400}); const supabase=await createClient();
  if(id.startsWith("reminder:")){
    const reminderId=id.slice("reminder:".length);
    const {data:reminder,error:readError}=await supabase.from("student_activity_logs").select("id,new_value")
      .eq("organization_id",profile.organization_id).eq("id",reminderId).eq("performed_by",profile.id).maybeSingle();
    if(readError||!reminder)return NextResponse.json({ok:false,error:"Hatırlatma bulunamadı."},{status:404});
    const dismissed=Array.isArray(reminder.new_value?.reminder_dismissed_profiles)?reminder.new_value.reminder_dismissed_profiles:[];
    const {error}=await supabase.from("student_activity_logs").update({new_value:{...reminder.new_value,reminder_dismissed_profiles:[...new Set([...dismissed,profile.id])]}})
      .eq("organization_id",profile.organization_id).eq("id",reminderId).eq("performed_by",profile.id);
    if(error)return NextResponse.json({ok:false,error:error.message},{status:500});
    return NextResponse.json({ok:true});
  }
  const {error}=await supabase.from("system_notifications").update({is_read:true,read_at:new Date().toISOString()}).eq("organization_id",profile.organization_id).eq("id",id).not("notification_type","in","(payment_due,renewal_decision_required)"); if(error)return NextResponse.json({ok:false,error:error.message},{status:500}); return NextResponse.json({ok:true});
 }catch(error){ return NextResponse.json({ok:false,error:error instanceof Error?error.message:"Bildirim güncellenemedi."},{status:500}); }
}
