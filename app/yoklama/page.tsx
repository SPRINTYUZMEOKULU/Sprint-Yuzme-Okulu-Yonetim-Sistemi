import {timed} from "@/lib/slow-operation";
import { coachBranches } from "@/lib/auth/coach-branches";
import {dayTrials} from "@/lib/attendance/day-trials";
import { attendanceRoster } from "@/lib/attendance/roster";
import { loadPublishedOperationPlan } from "@/lib/attendance/published-operation-plan";
import { formatDisplayDate } from "@/lib/dates/display";
import { isLessonDate, loadPersonnelSessions } from "@/lib/personnel/sessions";
import DevelopmentReportButton from "./development-report-button";
import Link from "next/link";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";
import { reportStudentScope } from "@/lib/attendance/development-report";
import { cleanStaffName } from "@/lib/personnel/display";
import { coachStudentScope } from "@/lib/attendance/coach-roster";
import AttendanceBackButton from "./attendance-back-button";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { filterEffectivelyActiveSchedules } from "@/lib/schedules/effective";
import QuickAttendanceClient from "./quick-attendance-client";
import "./session-attendance-nav.css";
import "./quick-attendance.css";
export const dynamic="force-dynamic";
const Icon=({name}:{name:"back"|"today"|"month"|"history"})=>{const common={width:20,height:20,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:1.9,strokeLinecap:"round" as const,strokeLinejoin:"round" as const,"aria-hidden":true};if(name==="back")return <svg {...common}><path d="M15 18l-6-6 6-6"/><path d="M9 12h10"/></svg>;if(name==="today")return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M9 15l2 2 4-4"/></svg>;if(name==="month")return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/></svg>;return <svg {...common}><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>};
async function AttendancePage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){const params=await searchParams;const todayDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());const attendanceDate=isLessonDate(params.date||"")?params.date!:todayDate;const profile=await requireProfile(["owner","admin","branch_manager","registration_staff","accounting","coach"]);const organizationId=profile.organization_id;const supabase=await createClient();if(!organizationId||!profile.is_active)return <main style={{minHeight:"100vh",padding:32,background:"#f4f7fb",color:"#10213a"}}><h1>Yoklama</h1><p>Organizasyon bilgisi bulunamadı.</p><Link href="/">← Yönetim Paneline Dön</Link></main>;
const calendarDay = new Date(`${attendanceDate}T12:00:00Z`).getUTCDay();
const [branches, groups, schedules, compensation, scope, closures] = await Promise.all([
  supabase.from("branches").select("id,name,short_name").eq("organization_id",organizationId).eq("is_active",true).order("name"),
  supabase.from("training_groups").select("id,branch_id,name,course_type,primary_coach_id,is_active").eq("organization_id",organizationId).eq("is_active",true).order("sort_order"),
  supabase.from("lesson_schedules").select("id,branch_id,group_id,coach_id,weekday,start_time,end_time,is_active,makeup_date")
    .eq("organization_id",organizationId).or(`makeup_date.eq.${attendanceDate},and(makeup_date.is.null,is_active.eq.true,weekday.in.(${calendarDay || "0,7"}))`).order("start_time"),
  supabase.from("student_compensation_lessons").select("student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status")
    .eq("organization_id",organizationId).eq("lesson_date",attendanceDate).in("status",["planned","completed"]),
  coachBranches(profile, organizationId),
  attendanceOperationsDb().from("lesson_session_exceptions").select("schedule_id,group_id,branch_id").eq("organization_id",organizationId).eq("lesson_date",attendanceDate).in("exception_type",["cancelled","not_held","pool_closed","frozen"]),
]);
const error=branches.error||groups.error||schedules.error||compensation.error||closures.error;
if(error)return <main style={{minHeight:"100vh",padding:32,background:"#f4f7fb",color:"#10213a"}}><h1>Yoklama</h1><div style={{marginTop:18,padding:18,background:"#fff",border:"1px solid #fecaca",borderRadius:14,color:"#991b1b"}}>Veriler yüklenemedi: {error.message}</div></main>;
const bookedScheduleIds = new Set((compensation.data||[]).map(row=>row.target_schedule_id));

const visibleSchedules = (schedules.data||[]).filter(row=>!(closures.data||[]).some((x:{schedule_id:string|null;group_id:string|null;branch_id:string|null})=>x.schedule_id?x.schedule_id===row.id:x.group_id?x.group_id===row.group_id:x.branch_id===row.branch_id)).filter(row=>!scope || scope.has(row.branch_id)).filter(row=>!row.makeup_date || bookedScheduleIds.has(row.id));
const effectiveSchedules=filterEffectivelyActiveSchedules(visibleSchedules.map(row=>row.makeup_date?{...row,is_active:true}:row),branches.data||[],groups.data||[]);
let allowedStudentIdsBySchedule:Record<string,string[]>|undefined;
let coachVisibleSchedules=effectiveSchedules;
let coachVisibleGroups=groups.data||[];
const scheduleIds = effectiveSchedules.map(row => row.id);
const groupIds = [...new Set(effectiveSchedules.map(row => row.group_id).filter(Boolean))];
const assignmentScope = `schedule_id.in.(${scheduleIds.join(",")}),and(schedule_id.is.null,group_id.in.(${groupIds.join(",")}))`;
const [staffAssignments, studentAssignments] = scheduleIds.length && groupIds.length ? await Promise.all([
  supabase.from("lesson_staff_assignments").select("schedule_id,group_id,coach_id,sort_order,is_active,assignment_role").eq("organization_id",organizationId).eq("is_active",true).or(assignmentScope).order("sort_order"),
  supabase.from("lesson_student_assignments").select("schedule_id,group_id,student_id,coach_id,is_active").eq("organization_id",organizationId).eq("is_active",true).or(assignmentScope),
]) : [{data: [], error: null}, {data: [], error: null}];
if (staffAssignments.error || studentAssignments.error) return <main><h1>Yoklama</h1><p role="alert">Eğitmen atamaları yüklenemedi.</p></main>;
const { data: coachStaff } = profile.base_role === "coach"
  ? await supabase.from("staff").select("id").eq("organization_id", organizationId).eq("auth_user_id", profile.id)
    .eq("is_active", true).eq("login_enabled", true).maybeSingle()
  : { data: null };
const requestedStaffId = params.personel;
let selectedStaff: { id: string; auth_user_id: string | null; first_name: string; last_name: string } | null = null;
if (requestedStaffId && profile.is_active && ["owner", "admin"].includes(profile.base_role)) {
  const db = attendanceOperationsDb();
  const result = await db.from("staff").select("id,auth_user_id,first_name,last_name")
    .eq("organization_id", organizationId).eq("id", requestedStaffId).eq("is_active", true).maybeSingle();
  selectedStaff = result.data;
  if (!selectedStaff) return <main><h1>Yoklama</h1><p>Personel kaydı bulunamadı.</p><Link href="/personel-puantaj">Personel Listesi</Link></main>;
}
const useOwnRoster = requestedStaffId && coachStaff?.id === requestedStaffId;
const scopedAttendance = Boolean(selectedStaff || useOwnRoster || (profile.role === "coach" && !profile.is_super_user));
const coachIds = new Set((selectedStaff ? [selectedStaff.auth_user_id, selectedStaff.id] : [profile.id, coachStaff?.id]).filter(Boolean) as string[]);
if(scopedAttendance){
  if(coachIds.size){
    const assignedRows=(staffAssignments.data||[]).filter((item:any)=>item.coach_id&&coachIds.has(item.coach_id));
    const studentAssignedRows=(studentAssignments.data||[]).filter((item:any)=>item.coach_id&&coachIds.has(item.coach_id));
    const assignedScheduleIds=new Set(assignedRows.map((item:any)=>item.schedule_id).filter(Boolean));
    const assignedGroupIds=new Set(assignedRows.filter((item:any)=>!item.schedule_id).map((item:any)=>item.group_id).filter(Boolean));
    const studentAssignedScheduleIds=new Set(studentAssignedRows.map((item:any)=>item.schedule_id).filter(Boolean));
    const studentAssignedGroupIds=new Set(studentAssignedRows.filter((item:any)=>!item.schedule_id).map((item:any)=>item.group_id).filter(Boolean));
    for(const group of groups.data||[]){if(group.primary_coach_id&&coachIds.has(group.primary_coach_id))assignedGroupIds.add(group.id)}
    coachVisibleSchedules=effectiveSchedules.filter((schedule:any)=>(schedule.coach_id&&coachIds.has(schedule.coach_id))||assignedScheduleIds.has(schedule.id)||assignedGroupIds.has(schedule.group_id)||studentAssignedScheduleIds.has(schedule.id)||studentAssignedGroupIds.has(schedule.group_id));
    if ((selectedStaff || useOwnRoster) && params.scheduleId) {
      coachVisibleSchedules = coachVisibleSchedules.filter((schedule) => schedule.id === params.scheduleId);
    }
    const visibleGroupIds=new Set(coachVisibleSchedules.map((schedule:any)=>schedule.group_id).filter(Boolean));
    coachVisibleGroups=(groups.data||[]).filter((group:any)=>visibleGroupIds.has(group.id));
  }else{
    coachVisibleSchedules=[];
    coachVisibleGroups=[];
  }
}
const selectableBranches = scopedAttendance ? (branches.data||[]).filter(branch =>
  (!selectedStaff && profile.base_role === "coach" && (!scope || scope.has(branch.id))) || coachVisibleSchedules.some(schedule => schedule.branch_id === branch.id)) : branches.data||[];
const linkedSchedule = params.scheduleId
  ? coachVisibleSchedules.find(schedule => schedule.id === params.scheduleId)
  : params.grup ? coachVisibleSchedules.find(schedule => schedule.group_id === params.grup) : undefined;
if (params.grup && !params.scheduleId && !linkedSchedule) {
  return <main className="qaPage"><h1>Yoklama</h1>
    <p role="status">{formatDisplayDate(attendanceDate)} için bu grupta görüntüleyebileceğiniz bir seans yok.</p>
    <form action="/yoklama" method="get">
      <input type="hidden" name="grup" value={params.grup}/>
      <label>Ders tarihi <input type="date" name="date" defaultValue={attendanceDate} required/></label>
      <button type="submit">Seansları göster</button>
    </form><p><Link href="/gruplar">Gruplara dön</Link></p>
  </main>;
}
const branchId = linkedSchedule?.branch_id || selectableBranches.find(branch => branch.id === params.branchId)?.id
  || coachVisibleSchedules[0]?.branch_id || selectableBranches[0]?.id || "";
const branchSchedules = coachVisibleSchedules.filter(schedule => schedule.branch_id === branchId);
const atTime = (schedule?: typeof branchSchedules[number]) => schedule?.start_time?.slice(0, 5);
const time = atTime(linkedSchedule) ||
  (branchSchedules.some(schedule => atTime(schedule) === params.time) ? params.time : atTime(branchSchedules[0])) || "";
const selectedSchedules = branchSchedules.filter(schedule => atTime(schedule) === time);
const selectedGroupIds = [...new Set(selectedSchedules.map(schedule => schedule.group_id))];
const selectedCompensation = (compensation.data || []).filter(lesson => selectedSchedules.some(schedule =>
  schedule.group_id === lesson.target_group_id && (!lesson.target_schedule_id || lesson.target_schedule_id === schedule.id)));
const selectedScheduleIds = selectedSchedules.map(schedule => schedule.id);
const trialLookup=selectedSchedules.length && params.gorunum!=="gelisim" &&
  (["owner","admin"].includes(profile.base_role)||coachStaff)
  ? dayTrials(attendanceOperationsDb(),organizationId,attendanceDate).catch(()=>null) : undefined;
const initialAttendance = selectedScheduleIds.length ? Promise.all([
  supabase.from("attendance_records").select("schedule_id,student_id,status").eq("organization_id",organizationId)
    .eq("lesson_date",attendanceDate).in("schedule_id",selectedScheduleIds),
  Promise.all(selectedScheduleIds.map(async scheduleId => {
    const plan = await loadPublishedOperationPlan(supabase, scheduleId, attendanceDate);
    return [scheduleId, plan ?? null] as const;
  })),
]) : undefined;
const coachProfileIds = [...new Set([
  ...selectedSchedules.map(row=>row.coach_id),
  ...coachVisibleGroups.map(row=>row.primary_coach_id),
  ...(staffAssignments.data||[]).map(row=>row.coach_id),
  ...(studentAssignments.data||[]).map(row=>row.coach_id),
].filter((id):id is string=>Boolean(id)))];
const firstCancellations = selectedScheduleIds.length ? Promise.resolve(attendanceOperationsDb().from("student_activity_logs")
    .select("id,student_id,source_id,cancelled_date:old_value->>cancelled_lesson_date")
    .eq("organization_id", organizationId).eq("activity_type", "lesson_cancellation_compensation")
    .in("source_id", selectedScheduleIds).eq("old_value->>cancelled_lesson_date",attendanceDate).order("id").range(0,499)) : null;
const [attendanceStaff, attendanceProfiles, memberships] = await Promise.all([
  supabase.from("staff").select("id,auth_user_id,first_name,last_name").eq("organization_id", organizationId).eq("is_active", true),
  coachProfileIds.length ? supabase.from("profiles").select("id,full_name").eq("organization_id", organizationId).in("id",coachProfileIds) : {data:[],error:null},
  selectedGroupIds.length ? supabase.from("student_group_memberships")
  .select("student_id,group_id,is_active").eq("organization_id",organizationId).eq("is_active",true)
  .in("group_id", selectedGroupIds) : {data: [], error: null},
]);
const rosterIds = [...new Set([...(memberships.data || []).map(row => row.student_id),
  ...selectedCompensation.map(row => row.student_id)].filter(Boolean))];
const [students, enrollments] = rosterIds.length ? await Promise.all([
  supabase.from("students").select("id,first_name,last_name,birth_date,status").eq("organization_id",organizationId)
    .eq("is_deleted",false).in("id",rosterIds).order("first_name"),
  supabase.from("student_enrollments").select("id,student_id,group_id,total_lessons,used_lessons,normal_end_date,lesson_weekdays,status,start_date,planned_end_date,created_at,updated_at,start_confirmation_required,actual_started_at,freeze_start_date,freeze_resume_date,freeze_restart_pending")
    .eq("organization_id",organizationId).in("student_id",rosterIds).in("status",["active","scheduled"]).order("created_at",{ascending:false}),
]) : [{data: [], error: null}, {data: [], error: null}];
if (memberships.error || students.error || enrollments.error) return <main><h1>Yoklama</h1><p role="alert">Seans öğrenci listesi yüklenemedi.</p></main>;
if (scopedAttendance) {
  const assignedRows=(staffAssignments.data||[]).filter(row=>coachIds.has(row.coach_id));
  const assignedScheduleIds=new Set(assignedRows.map(row=>row.schedule_id).filter(Boolean));
  const assignedGroupIds=new Set(assignedRows.filter(row=>!row.schedule_id).map(row=>row.group_id));
  for(const group of coachVisibleGroups) if(coachIds.has(group.primary_coach_id)) assignedGroupIds.add(group.id);
    allowedStudentIdsBySchedule={};
    for(const schedule of selectedSchedules){
      const broad=(schedule.coach_id&&coachIds.has(schedule.coach_id))||assignedScheduleIds.has(schedule.id)||assignedGroupIds.has(schedule.group_id);
      const allowed=coachStudentScope(studentAssignments.data||[],schedule.id,schedule.group_id,coachIds,Boolean(broad),(students.data||[]).map(student=>student.id));
      if(allowed)allowedStudentIdsBySchedule[schedule.id]=allowed;
    }
}
let reportScope: Record<string, string[] | null> | undefined;
if (coachStaff && profile.is_active) {
  const studentIds = (students.data || []).map((student) => student.id);
  const primaryCoaches = new Map((groups.data || []).map((group) => [group.id, group.primary_coach_id]));
  reportScope = Object.fromEntries(selectedSchedules.map((schedule) => [
    schedule.id,
    reportStudentScope(schedule, primaryCoaches.get(schedule.group_id), staffAssignments.data || [],
      studentAssignments.data || [], coachIds, studentIds) ?? null,
  ]));
}
const cancellations: Record<string, string[]> = {};
const cancellationDb = attendanceOperationsDb();
const visibleScheduleIds = selectedSchedules.map((schedule) => schedule.id);
for (let offset = 0; visibleScheduleIds.length > 0; offset += 500) {
  const result = offset===0 && firstCancellations ? await firstCancellations : await cancellationDb.from("student_activity_logs")
    .select("id,student_id,source_id,cancelled_date:old_value->>cancelled_lesson_date")
    .eq("organization_id", organizationId).eq("activity_type", "lesson_cancellation_compensation")
    .in("source_id", visibleScheduleIds).eq("old_value->>cancelled_lesson_date",attendanceDate).order("id").range(offset, offset + 499);
  if (result.error) return <main><h1>Yoklama</h1><p role="alert">İptal kayıtları doğrulanamadı. Lütfen sayfayı yenileyin.</p></main>;
  for (const row of result.data || []) {
    const permitted = row.source_id ? allowedStudentIdsBySchedule?.[row.source_id] : undefined;
    if (row.student_id && row.source_id && row.cancelled_date && (!permitted || permitted.includes(row.student_id))) {
      (cancellations[`${row.cancelled_date}:${row.source_id}`] ||= []).push(row.student_id);
    }
  }
  if ((result.data?.length || 0) < 500) break;
}
const panelDate = isLessonDate(attendanceDate) ? attendanceDate : todayDate;
const personnelPanelUrl = `/personel-puantaj?${new URLSearchParams({
  date: panelDate,
  ...(params.panel === "attendance" || params.panel === "development" ? { bolum: params.panel } : {}),
  ...(selectedStaff ? { personel: selectedStaff.id } : {}),
})}`;
if (params.gorunum === "gelisim" && (selectedStaff || profile.base_role === "coach")) {
  const session = (selectedStaff || coachStaff) && isLessonDate(attendanceDate) && attendanceDate <= todayDate
    ? (await loadPersonnelSessions(cancellationDb, organizationId, attendanceDate)).find((row) =>
        row.id === params.scheduleId && (
          [...coachIds].some((id) => row.coaches.has(id)) ||
          coachStudentScope(studentAssignments.data || [], row.id, row.group_id, coachIds, false, [])?.length
        ))
    : undefined;
  const roster = session ? attendanceRoster({
    students: students.data || [],
    enrollments: enrollments.data || [],
    memberships: session.makeup_date ? [] : memberships.data || [],
    compensationLessons: selectedCompensation,
  }, session.group_id, session.id, attendanceDate, session.weekday || 7) : null;
  const cancelled = session ? new Set(cancellations[`${attendanceDate}:${session.id}`]) : new Set<string>();
  const eligible = session && roster ? coachStudentScope(studentAssignments.data || [], session.id,
    session.group_id, coachIds, [...coachIds].some((id) => session.coaches.has(id)), roster.students.map((student) => student.id)) : undefined;
  const reportStudents = roster?.students.filter((student) => student.status === "active" &&
    !cancelled.has(student.id) && (!eligible || eligible.includes(student.id))) || [];

  return (
    <main className="saReports">
      <Link className="saReportsBack" href={personnelPanelUrl}>{selectedStaff ? "Personel paneline dön" : "Eğitmen paneline dön"}</Link>
      <header>
        <h1>Gelişim raporları</h1>
        {session ? <p>{session.group.name} · {formatDisplayDate(attendanceDate)}</p> : null}
        {selectedStaff ? <p>{selectedStaff.first_name} {selectedStaff.last_name} kendi hesabından rapor hazırlayıp veliyle paylaşabilir.</p> : null}
      </header>
      {!session ? <p>{attendanceDate > todayDate ? "Bu seansın raporları ders günü açılır." : "Bu tarih için atanmış aktif bir seans bulunamadı."}</p> :
        reportStudents.length ? <ul>
          {reportStudents.map((student) => {
            const name = `${student.first_name || ""} ${student.last_name || ""}`.trim() || "Öğrenci";
            return <li key={student.id}>
              <strong>{name}</strong>
              {!selectedStaff && coachStaff ? <DevelopmentReportButton studentId={student.id}
                studentName={name} scheduleId={session.id} date={attendanceDate} disabled={false} /> : null}
            </li>;
          })}
        </ul> : <p>Bu seans için rapor hazırlanabilecek öğrenci bulunamadı.</p>}
    </main>
  );
}
const aliases = new Map<string, string>();
const names = new Map((attendanceProfiles.data || []).filter((row) => row.full_name).map((row) => [row.id, row.full_name]));
for (const person of attendanceStaff.data || []) {
  const name = [person.first_name, person.last_name].map(cleanStaffName).filter(Boolean).join(" ");
  if (person.auth_user_id) aliases.set(person.id, person.auth_user_id);
  if (name) names.set(person.auth_user_id || person.id, name);
}
const canonical = (id: string) => aliases.get(id) || id;
const baseCoachBySchedule: Record<string, string> = {};
const studentCoachBySchedule: Record<string, Record<string, string>> = {};
const assignedIds = new Set<string>();
for (const schedule of selectedSchedules) {
  const group = coachVisibleGroups.find((row) => row.id === schedule.group_id);
  const staffRows = (staffAssignments.data || []).filter((row) => row.coach_id && (row.assignment_role || "coach") === "coach");
  const baseId = schedule.coach_id || staffRows.find((row) => row.schedule_id === schedule.id)?.coach_id
    || staffRows.find((row) => !row.schedule_id && row.group_id === schedule.group_id)?.coach_id || group?.primary_coach_id;
  if (baseId) {
    baseCoachBySchedule[schedule.id] = canonical(baseId);
    assignedIds.add(canonical(baseId));
  }
  const byStudent: Record<string, string> = {};
  const allowed = allowedStudentIdsBySchedule?.[schedule.id];
  const rows = (studentAssignments.data || []).filter((row) =>
    row.schedule_id === schedule.id || (!row.schedule_id && row.group_id === schedule.group_id));
  for (const row of rows.sort((a, b) => Number(Boolean(a.schedule_id)) - Number(Boolean(b.schedule_id)))) {
    if (!row.student_id || !row.coach_id || (allowed && !allowed.includes(row.student_id))) continue;
    byStudent[row.student_id] = canonical(row.coach_id);
    assignedIds.add(canonical(row.coach_id));
  }
  studentCoachBySchedule[schedule.id] = byStudent;
}
// The instructor identifier anchors the color across dates, branches and staff changes.
function coachHue(id: string) {
  let hash = 2166136261;
  for (const character of id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0) / 4294967296 * 360;
}
const coachDisplay = Object.fromEntries([...assignedIds].map((id) =>
  [id, { name: names.get(id) || "Eğitmen bilgisi eksik", hue: coachHue(id) }]));
const [initialRecords, initialPlans] = await (initialAttendance || Promise.resolve([null, []] as const));
const roster = {students:students.data||[],enrollments:enrollments.data||[],memberships:memberships.data||[],compensationLessons:selectedCompensation};
const sessionStudentIds = new Map(selectedSchedules.map(schedule => [schedule.id, new Set(
  attendanceRoster(schedule.makeup_date ? {...roster,memberships:[]} : roster, schedule.group_id, schedule.id,
    attendanceDate, calendarDay || 7).students.filter(student =>
      (!allowedStudentIdsBySchedule?.[schedule.id] || allowedStudentIdsBySchedule[schedule.id].includes(student.id)) &&
      !cancellations[`${attendanceDate}:${schedule.id}`]?.includes(student.id)).map(student => student.id)
)]));
const displayedIds = [...new Set([...sessionStudentIds.values()].flatMap(ids => [...ids]))];
const followupRows = displayedIds.length ? await supabase.from("student_timeline_events").select("student_id,metadata")
  .eq("organization_id",organizationId).eq("title","Yoklama takibi oluşturuldu")
  .eq("metadata->>lesson_date",attendanceDate).in("student_id",displayedIds) : {data:[]};
const initialFollowups: Record<string,string> = {};
for (const row of followupRows.data || []) {
  const scheduleId = row.metadata?.schedule_id;
  const noteId = row.metadata?.note_id;
  if (typeof scheduleId === "string" && typeof noteId === "string" && sessionStudentIds.get(scheduleId)?.has(row.student_id)) {
    initialFollowups[`${scheduleId}:${row.student_id}`] = noteId;
  }
}
const initialRows = initialRecords?.error || !initialRecords ? undefined : {
  records: (initialRecords.data||[]).filter(row => sessionStudentIds.get(row.schedule_id)?.has(row.student_id)),
  plans: Object.fromEntries(initialPlans),
};
const trialsBySession:Record<string,{id:string;name:string;status:string}[]>={};
let trialError=false;
if(trialLookup){
  try {
    const list=await trialLookup;
    if(!list)throw Error("Deneme kontrolü başarısız");
    const manager=["owner","admin"].includes(profile.base_role)&&!selectedStaff;
    if(list.hasMatches(selectedSchedules)) for(const slot of await loadPersonnelSessions(cancellationDb,organizationId,attendanceDate)){
      if(!selectedScheduleIds.includes(slot.id))continue;
      trialsBySession[slot.id]=list(slot,studentAssignments.data||[],manager?null:coachIds,
        [...coachIds].some(id=>slot.coaches.has(id))).map(r=>({id:r.id,name:r.name,status:r.new_value.status}));
    }
  }catch{trialError=true}
}
return <div className="qaPage"><header className="qaMasthead"><h1>Yoklama</h1></header>{selectedStaff || useOwnRoster ? <div className="saTopNav" aria-label="Eğitmen öğrenci görünümü">
  <Link href={personnelPanelUrl}>Personel Paneline Dön</Link>
  {selectedStaff ? <strong>{selectedStaff.first_name} {selectedStaff.last_name} · Öğrenci listesi</strong> : null}
</div> : null}<nav className="saTopNav" aria-label="Yoklama hızlı erişim"><AttendanceBackButton><span className="saTopNavIcon"><Icon name="back"/></span><span><b>Geri</b><small>Önceki ekran</small></span></AttendanceBackButton><Link href={`/yoklama?date=${todayDate}`} className="saTopNavItem active"><span className="saTopNavIcon"><Icon name="today"/></span><span><b>Bugün</b><small>Günlük yoklama</small></span></Link><Link href="/yoklama/aylik" className="saTopNavItem"><span className="saTopNavIcon"><Icon name="month"/></span><span><b>Tüm Ay</b><small>Aylık görünüm</small></span></Link><Link href="/yoklama/gecmis" className="saTopNavItem"><span className="saTopNavIcon"><Icon name="history"/></span><span><b>Geçmiş</b><small>Ders kayıtları</small></span></Link></nav>{trialError&&<p role="alert">Deneme dersleri alınamadı. Sayfayı yenileyin.</p>}<QuickAttendanceClient trials={trialsBySession} markTrial={Boolean(coachStaff&&!selectedStaff&&profile.role==="coach"&&attendanceDate<=todayDate)} key={`${attendanceDate}:${params.branchId||""}:${params.time||""}:${linkedSchedule?.id||""}:${selectedStaff?.id||""}`} initialRows={initialRows} initialFollowups={initialFollowups} coachDisplay={coachDisplay} baseCoachBySchedule={baseCoachBySchedule} studentCoachBySchedule={studentCoachBySchedule} viewerId={selectedStaff ? `${profile.id}:${selectedStaff.id}` : profile.id} cancellations={cancellations} branches={selectableBranches} groups={coachVisibleGroups} schedules={coachVisibleSchedules.map(s=>({...s,makeupCount:new Set((compensation.data||[]).filter(c=>c.target_group_id===s.group_id&&(!c.target_schedule_id||c.target_schedule_id===s.id)&&(!allowedStudentIdsBySchedule?.[s.id]||allowedStudentIdsBySchedule[s.id].includes(c.student_id))).map(c=>c.student_id)).size}))} allowedStudentIdsBySchedule={allowedStudentIdsBySchedule} reportScope={reportScope} memberships={memberships.data||[]} students={roster.students.filter(row=>displayedIds.includes(row.id))} enrollments={roster.enrollments.filter(row=>displayedIds.includes(row.student_id))} compensationLessons={selectedCompensation} initialBranchId={branchId} initialDate={attendanceDate} initialTime={time} initialScheduleId={linkedSchedule?.id}/></div>}

export default async function MeasuredPage(props:Parameters<typeof AttendancePage>[0]) {
  return timed("attendance",()=>AttendancePage(props));
}
