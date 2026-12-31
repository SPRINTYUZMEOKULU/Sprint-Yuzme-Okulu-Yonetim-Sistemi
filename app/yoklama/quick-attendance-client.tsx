"use client";
import {TeamButton} from "../ekip/inbox";
import { sprintAgeLabel } from "@/lib/sprint-age";
import type { CSSProperties } from "react";
import { formatDisplayDate } from "@/lib/dates/display";


import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { mergeRemoteAttendance, mergeAttendanceDraft } from "@/lib/attendance/integrity";
import { registrationDaysLabel, attendanceCourseLabel } from "@/lib/attendance/presentation";
import { attendanceRoster, canMarkRegular } from "@/lib/attendance/roster";
import StudentAttendanceFollowup from "./student-attendance-followup";
import AttendanceReminderPanel from "./attendance-reminder-panel";
import DevelopmentReportButton from "./development-report-button";
import { clearAttendance, getAttendanceForDate, saveAttendance } from "./actions";

type Status="present"|"absent"|"excused"|"compensation";
type Branch={id:string;name?:string|null;short_name?:string|null};
type Group={id:string;branch_id?:string|null;name?:string|null;course_type?:string|null;primary_coach_id?:string|null};
type Schedule={makeupCount?:number;makeup_date?:string|null;id:string;branch_id?:string|null;group_id?:string|null;coach_id?:string|null;weekday?:number|null;start_time?:string|null;end_time?:string|null;is_active?:boolean|null};
type Membership={student_id?:string|null;group_id?:string|null;is_active?:boolean|null};
type Student={id:string;first_name?:string|null;last_name?:string|null;birth_date?:string|null;status?:string|null;swimming_level?:string|null};
type Enrollment={id:string;normal_end_date?:string|null;start_confirmation_required?:boolean;actual_started_at?:string|null;student_id?:string|null;group_id?:string|null;total_lessons?:number|null;used_lessons?:number|null;lesson_weekdays?:number[]|null;status?:string|null;start_date?:string|null;planned_end_date?:string|null;created_at?:string|null;updated_at?:string|null};
type Compensation={student_id:string;target_group_id:string;target_schedule_id?:string|null;lesson_date:string;status:string};
type Props={
 trials?:Record<string,{id:string;name:string;status:string}[]>;
 markTrial?:boolean;
  initialRows?: {
    records: {schedule_id:string;student_id:string;status:Status}[];
    plans: Record<string,{lane_label:string|null}|null>;
  };
  initialFollowups?: Record<string,string>;
  coachDisplay: Record<string, { name: string; hue: number }>;
  baseCoachBySchedule: Record<string, string>;
  studentCoachBySchedule: Record<string, Record<string, string>>;
  viewerId:string;cancellations?:Record<string,string[]>;reportScope?:Record<string,string[]|null>;allowedStudentIdsBySchedule?:Record<string,string[]>;branches:Branch[];groups:Group[];schedules:Schedule[];memberships:Membership[];students:Student[];enrollments:Enrollment[];compensationLessons:Compensation[];initialBranchId?:string;initialDate?:string;initialTime?:string;initialScheduleId?:string};

function today(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}
function onDate(schedule:Schedule,date:string){return schedule.makeup_date ? schedule.makeup_date===date : schedule.is_active!==false&&scheduleWeekday(schedule.weekday)===weekday(date)}
function weekday(v:string){const d=new Date(`${v}T12:00:00`).getDay();return d===0?7:d}
function scheduleWeekday(v?:number|null){const d=Number(v);return d===0?7:d}
function tm(v?:string|null){return v?.slice(0,5)||"—"}
function fullName(s:Student){return `${s.first_name||""} ${s.last_name||""}`.trim()||"Kursiyer"}
function remaining(e?:Enrollment){return Math.max(0,Number(e?.total_lessons||0)-Number(e?.used_lessons||0))}
function attendanceKey(scheduleId:string,studentId:string){return `${scheduleId}:${studentId}`}
function groupSaveKey(groupId:string,scheduleId:string){return `${groupId}:${scheduleId}`}

const iconPaths = {
  calendar: "M8 2v5m8-5v5M3 10h18M5 5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm3 10h3",
  pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  people: "M16 21H3v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5zm1-7a5 5 0 0 1 4 5v2h-2M9.5 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm7 0a3.5 3.5 0 0 1 0 7",
  swim: "M2 18c2-2 4-2 6 0s4 2 6 0 4-2 8 0M5 15l5-5 5 4m-5-4 4-4h5m1 5a2 2 0 1 0-4 0 2 2 0 0 0 4 0",
  search: "m21 21-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  note: "M7 3h10a2 2 0 0 1 2 2v10l-5 6H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 6h8m-8 4h6m0 8v-5h5",
} as const;

function AttendanceIcon({name}:{name:keyof typeof iconPaths}) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={iconPaths[name]}/></svg>;
}

type AttendanceTotals = { present: number; absent: number; followup: number };

function AttendanceCounts({ counts, total, label }: { counts: AttendanceTotals; total: number; label: string }) {
  const cards = [
    ["present", "✓", "Geldi", counts.present],
    ["absent", "×", "Gelmedi", counts.absent],
    ["followup", "▤", "Takip", counts.followup],
    ["total", "♙", "Toplam", total],
  ] as const;

  return <div className="qaCounts" aria-label={label}>
    {cards.map(([kind, icon, title, count]) => <div key={kind} className={kind}>
      <i aria-hidden="true">{icon}</i><span>{title}<strong>{count}</strong></span>
    </div>)}
  </div>;
}

export default function QuickAttendanceClient(p:Props){
 const router=useRouter();
 const mutationVersion=useRef(0);
 const [offline,setOffline]=useState(false);
 const [storageError,setStorageError]=useState(false);
 useEffect(()=>{
   const check=()=>setOffline(!navigator.onLine);
   check();
   window.addEventListener("online",check);
   window.addEventListener("offline",check);
   return ()=>{window.removeEventListener("online",check);window.removeEventListener("offline",check)};
 },[]);
 const [syncMessage,setSyncMessage]=useState("");
 const initialDate = p.initialDate && /^\d{4}-\d{2}-\d{2}$/.test(p.initialDate) && !Number.isNaN(Date.parse(`${p.initialDate}T12:00:00`)) ? p.initialDate : today();
 const targetSchedule = p.schedules.find(s=>s.id===p.initialScheduleId && onDate(s,initialDate));
 const date=initialDate;
 const day=weekday(date);
 const initialBranch=(p.branches.some(b=>b.id===p.initialBranchId)?p.initialBranchId:"")||targetSchedule?.branch_id||p.schedules.find(s=>onDate(s,initialDate))?.branch_id||p.branches[0]?.id||"";
 const branchId=initialBranch;
 const time=p.initialTime || (targetSchedule ? tm(targetSchedule.start_time) : "");
 const [navigating,startNavigation]=useTransition();
 const [search,setSearch]=useState("");
 const [followups,setFollowups]=useState<Record<string,string>>(p.initialFollowups||{});
 const [statuses,setStatuses]=useState<Record<string,Status>>({});
 const [message,setMessage]=useState("");
 const [publishedPlans,setPublishedPlans]=useState<Record<string,{lane_label:string|null} | null>>({});
 const [loaded,setLoaded]=useState(false);
 const [loadedKey,setLoadedKey]=useState("");
 const [storedStatuses,setStoredStatuses]=useState<Record<string,Status>>({});
 const [loadAttempt,setLoadAttempt]=useState(0);
 const [refreshRequest,setRefreshRequest]=useState(0);
 const [lastSyncedAt,setLastSyncedAt]=useState<string|null>(null);
 const [syncing,setSyncing]=useState(false);
 const [legacyDraft,setLegacyDraft]=useState<Record<string,Status>>({});
 const [pending,startTransition]=useTransition();
 const [savedGroups,setSavedGroups]=useState<Record<string,boolean>>({});

 function selectSession(nextDate:string,nextBranch:string,nextTime:string){
   if(!nextDate)return;
   const params=new URLSearchParams(window.location.search);
   params.set("date",nextDate);
   params.set("branchId",nextBranch);
   params.set("time",nextTime);
   params.delete("scheduleId");
   startNavigation(()=>router.replace(`/yoklama?${params}`,{scroll:false}));
 }

 const schedulesForDay=useMemo(()=>p.schedules.filter(s=>onDate(s,date)&&(!branchId||s.branch_id===branchId)),[p.schedules,date,branchId]);
 const times=useMemo(()=>Array.from(new Set(schedulesForDay.map(s=>tm(s.start_time)))).sort(),[schedulesForDay]);
 function sessionLabel(t:string){
   const schedules=schedulesForDay.filter(s=>tm(s.start_time)===t);
   const labels=schedules.map(s=>p.groups.find(g=>g.id===s.group_id)).filter((g):g is Group=>Boolean(g)).map(attendanceCourseLabel);
   for(const s of schedules)if(s.makeupCount)labels.push(s.makeupCount>1?"Toplu telafi":"Telafi dersi");
   const end=[...new Set(schedules.map(s=>tm(s.end_time)))];
   return [t+(end.length===1&&end[0]!=="—"?" – "+end[0]:""),...new Set(labels.reverse())].join(" · ");
 }
 const schedulesAtTime=useMemo(()=>schedulesForDay.filter(s=>tm(s.start_time)===time),[schedulesForDay,time]);

 const groups=useMemo(()=>schedulesAtTime.map(schedule=>{
   const group=p.groups.find(g=>g.id===schedule.group_id);if(!group)return null;
   const {students,enrollmentByStudent,compensationIds}=attendanceRoster(schedule.makeup_date?{...p,memberships:[]}:p,group.id,schedule.id,date,day);
   const allowed=p.allowedStudentIdsBySchedule?.[schedule.id];
   const cancelled = new Set(p.cancellations?.[`${date}:${schedule.id}`]);
   return {group,schedule,students:students.filter(s=>(!schedule.makeup_date||compensationIds.has(s.id))&&!cancelled.has(s.id)&&(!allowed||allowed.includes(s.id))),enrollmentByStudent,compensationIds};
 }).filter(Boolean) as Array<{group:Group;schedule:Schedule;students:Student[];enrollmentByStudent:Map<string,Enrollment>;compensationIds:Set<string>}> ,[schedulesAtTime,p.groups,p.enrollments,p.memberships,p.compensationLessons,p.students,p.allowedStudentIdsBySchedule,p.cancellations,date,day]);

 const draftKey=`sprintos:quick-attendance:v2:${p.viewerId}:${date}:${branchId}:${time}`;
 const ready=loaded&&loadedKey===draftKey;
 useEffect(()=>{let live=true;setLoaded(false);setPublishedPlans({});setStatuses({});setStoredStatuses({});setSavedGroups({});setLegacyDraft({});setMessage("");if(!time||!groups.length){setLoadedKey(draftKey);setLoaded(true);return}
   startTransition(async()=>{
     try{
     const initialRows=loadAttempt===0 ? p.initialRows : undefined;
     const rows=initialRows ? groups.map(g=>({
       ok:true,message:"",
       records:initialRows.records.filter(row=>row.schedule_id===g.schedule.id),
       publishedPlan:initialRows.plans[g.schedule.id],
     })) : await Promise.all(groups.map(g=>getAttendanceForDate({groupId:g.group.id,scheduleId:g.schedule.id,lessonDate:date})));
     if (live) setPublishedPlans(Object.fromEntries(groups.map((group, index) =>
       [group.schedule.id, rows[index].publishedPlan || null])));
     if(!live)return;
     if(rows.some(r=>!r.ok)){setMessage(rows.find(r=>!r.ok)?.message||"Yoklama yüklenemedi.");return}
     let next:Record<string,Status>={};
     rows.forEach((r,i)=>{if(r.ok)(r.records||[]).forEach((x:any)=>next[attendanceKey(groups[i].schedule.id,x.student_id)]=x.status)});
     setStoredStatuses({...next});
     setSavedGroups(Object.fromEntries(groups.map(g=>[groupSaveKey(g.group.id,g.schedule.id),eligibleStudents(g,next).length>0&&eligibleStudents(g,next).every(s=>Boolean(next[attendanceKey(g.schedule.id,s.id)]))])));
     const allowedKeys=new Set(groups.flatMap(g=>g.students.map(s=>attendanceKey(g.schedule.id,s.id))));
     try{const raw=localStorage.getItem(draftKey);if(raw)next=mergeAttendanceDraft(next,JSON.parse(raw)?.statuses,allowedKeys)}catch{}
     try{const raw=localStorage.getItem(`sprintos:quick-attendance:${date}:${branchId}:${time}`);if(raw){const old=JSON.parse(raw)?.statuses||{};const recover:Record<string,Status>={};for(const g of groups)for(const student of g.students){const key=attendanceKey(g.schedule.id,student.id);if(!next[key]&&["present","absent","excused","compensation"].includes(old[key]))recover[key]=old[key]}setLegacyDraft(recover)}}catch{}
     setStatuses(next);setLoadedKey(draftKey);setLoaded(true);setLastSyncedAt(new Date().toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"}));
     }catch{if(live)setMessage("Yoklama sunucudan yüklenemedi. Bağlantıyı kontrol edip Tekrar Yükle’ye basın.")}
   });
   return()=>{live=false}
 },[date,branchId,time,loadAttempt]);

 useEffect(()=>{if(!ready||!time)return;try{localStorage.setItem(draftKey,JSON.stringify({statuses,savedAt:new Date().toISOString()}));setStorageError(false)}catch{setStorageError(true)}},[statuses,draftKey,ready,time]);

 useEffect(()=>{
   if(!loaded||!p.initialScheduleId)return;
   const target=document.getElementById(`seans-${p.initialScheduleId}`);
   target?.scrollIntoView({block:"start"});
 },[loaded,p.initialScheduleId]);

 const latest=useRef({statuses,storedStatuses,pending,ready,groups});
 latest.current={statuses,storedStatuses,pending,ready,groups};
 const rosterSignature=groups.map(g=>`${g.schedule.id}:${g.students.map(s=>s.id).sort().join(",")}`).join("|");
 useEffect(()=>{
   let live=true,inFlight=false;
   async function refresh(){
     const snapshot=latest.current;
     if(!live||inFlight||snapshot.pending||!snapshot.ready||document.visibilityState!=="visible")return;
     inFlight=true;
     setSyncing(true);
     const version=mutationVersion.current;
     try{
       const rows=await Promise.all(snapshot.groups.map(g=>getAttendanceForDate({groupId:g.group.id,scheduleId:g.schedule.id,lessonDate:date})));
       if(!live||latest.current.pending||version!==mutationVersion.current)return;
       setPublishedPlans(Object.fromEntries(snapshot.groups.map((group, index) =>
         [group.schedule.id, rows[index].publishedPlan || null])));
       if(rows.some(row=>!row.ok)){setSyncMessage("Güncel kayıtlar okunamadı. Mevcut seçimleriniz korunuyor.");return;}
       const remote:Record<string,Status>={};
       rows.forEach((row,i)=>{if(row.ok)for(const item of row.records||[])remote[attendanceKey(snapshot.groups[i].schedule.id,item.student_id)]=item.status as Status});
       const allowed=new Set(snapshot.groups.flatMap(g=>g.students.map(s=>attendanceKey(g.schedule.id,s.id))));
       const current=latest.current;
       const merged=mergeRemoteAttendance(current.statuses,current.storedStatuses,remote,allowed);
       const dirty=Array.from(allowed).some(key=>merged[key]!==remote[key]);
       setStatuses(merged);setStoredStatuses(remote);
       setLastSyncedAt(new Date().toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"}));
       setSavedGroups(Object.fromEntries(snapshot.groups.map(g=>[groupSaveKey(g.group.id,g.schedule.id),eligibleStudents(g,remote).length>0&&eligibleStudents(g,remote).every(s=>{const key=attendanceKey(g.schedule.id,s.id);return Boolean(remote[key])&&remote[key]===merged[key]})])));
       setSyncMessage(dirty?"Sunucu kayıtları güncellendi; kaydedilmemiş seçimleriniz korundu.":"Diğer hesapların kayıtlarıyla güncel.");
     }catch{if(live)setSyncMessage("Bağlantı kurulamadı. Mevcut seçimleriniz korunuyor.");}
     finally{inFlight=false;setSyncing(false);}
   }
   let lastRefresh=Date.now();
   const onReturn=()=>{
     if(Date.now()-lastRefresh<5000)return;
     lastRefresh=Date.now();
     void refresh();
   };
   if(refreshRequest>0)void refresh();
   window.addEventListener("focus",onReturn);
   window.addEventListener("online",onReturn);
   document.addEventListener("visibilitychange",onReturn);
   return()=>{live=false;window.removeEventListener("focus",onReturn);window.removeEventListener("online",onReturn);document.removeEventListener("visibilitychange",onReturn)};
 },[date,branchId,time,rosterSignature,refreshRequest]);

 const total=groups.reduce((n,g)=>n+eligibleStudents(g).length,0);
 const marked=groups.reduce((n,g)=>n+eligibleStudents(g).filter(s=>statuses[attendanceKey(g.schedule.id,s.id)]).length,0);

 function groupCounts(g:(typeof groups)[number], students:Student[]){
   return students.reduce((counts,s)=>{
     const status=statuses[attendanceKey(g.schedule.id,s.id)];
     if(status==="present"||status==="compensation")counts.present++;
     else if(status==="absent")counts.absent++;
     if(followups[attendanceKey(g.schedule.id,s.id)])counts.followup++;
     return counts;
   },{present:0,absent:0,followup:0});
 }

 function setStatus(g:(typeof groups)[number],s:Student,status:"present"|"absent"){
   const e=g.enrollmentByStudent.get(s.id);const isComp=g.compensationIds.has(s.id);
   if(e?.status==="scheduled"&&!isComp){setMessage("Yeni dönem henüz başlamadı. Başlangıç tarihinde yoklama otomatik açılır.");return}
   if(!canMarkRegular(e,date)&&!isComp&&!storedStatuses[attendanceKey(g.schedule.id,s.id)]){setMessage(`${fullName(s)} için ders hakkı bitmiş. Kayıt yenileme gerekiyor.`);return}
   const key=attendanceKey(g.schedule.id,s.id);const next:Status=status==="present"&&isComp?"compensation":status;
   mutationVersion.current++;
   if(statuses[key]===next){
     if(storedStatuses[key]){
       startTransition(async()=>{
         try{
           const result=await clearAttendance({studentId:s.id,groupId:g.group.id,scheduleId:g.schedule.id,lessonDate:date});
           if(!result.ok){setMessage(result.message);return}
           const verified=await getAttendanceForDate({groupId:g.group.id,scheduleId:g.schedule.id,lessonDate:date});
           if(!verified.ok||verified.records?.some(row=>row.student_id===s.id)){setMessage("Temizleme doğrulanamadı. Yeniden yükleyip kontrol edin.");return}
           setStatuses(v=>{const n={...v};delete n[key];return n});
           setStoredStatuses(v=>{const n={...v};delete n[key];return n});
           setSavedGroups(v=>({...v,[groupSaveKey(g.group.id,g.schedule.id)]:false}));
           setMessage(result.message);router.refresh();
         }catch{setMessage("Yoklama temizlenemedi. Seçiminiz korundu; yeniden deneyin.")}
       });
       return;
     }
     setStatuses(v=>{const n={...v};delete n[key];return n});
   }else setStatuses(v=>({...v,[key]:next}));
   setSavedGroups(v=>({...v,[groupSaveKey(g.group.id,g.schedule.id)]:false}));setMessage("");
 }

 function markAllPresent(g:(typeof groups)[number],students:Student[]){mutationVersion.current++;setStatuses(v=>{const n={...v};students.forEach(s=>{const e=g.enrollmentByStudent.get(s.id);if(!canMarkRegular(e,date)&&!g.compensationIds.has(s.id)&&!storedStatuses[attendanceKey(g.schedule.id,s.id)])return;n[attendanceKey(g.schedule.id,s.id)]=g.compensationIds.has(s.id)?"compensation":"present"});return n});setSavedGroups(v=>({...v,[groupSaveKey(g.group.id,g.schedule.id)]:false}))}

 function clearCardDraft(g:(typeof groups)[number], keys:string[]){
   if(!ready||pending||navigating||!keys.length)return;
   mutationVersion.current++;
   setStatuses(previous=>{
     const next={...previous};
     for(const key of keys){
       if(storedStatuses[key])next[key]=storedStatuses[key];
       else delete next[key];
     }
     return next;
   });
   const clearedKeys=new Set(keys);
   const eligible=eligibleStudents(g);
   const restored=eligible.length>0&&eligible.every(student=>{
     const key=attendanceKey(g.schedule.id,student.id);
     return Boolean(storedStatuses[key])&&(clearedKeys.has(key)||statuses[key]===storedStatuses[key]);
   });
   setSavedGroups(previous=>({...previous,[groupSaveKey(g.group.id,g.schedule.id)]:restored}));
   setMessage("Bu karttaki kaydedilmemiş seçimler temizlendi.");
 }

 function eligibleStudents(g:(typeof groups)[number],saved=storedStatuses){return g.students.filter(s=>!(!canMarkRegular(g.enrollmentByStudent.get(s.id),date)&&!g.compensationIds.has(s.id)&&!saved[attendanceKey(g.schedule.id,s.id)]))}
 function missingStudents(g:(typeof groups)[number]){return eligibleStudents(g).filter(s=>!statuses[attendanceKey(g.schedule.id,s.id)])}
 async function persistGroup(g:(typeof groups)[number]){
   mutationVersion.current++;
   try{
   const students=eligibleStudents(g);
   if(!students.length)return {ok:false,count:0,message:"Bu seansta kaydedilecek aktif ders hakkı bulunmuyor. Yoklama kaydedilmedi."};
   const r=await saveAttendance({branchId:g.schedule.branch_id||g.group.branch_id||null,groupId:g.group.id,scheduleId:g.schedule.id,coachId:g.schedule.coach_id||g.group.primary_coach_id||null,lessonDate:date,records:students.map(s=>({studentId:s.id,enrollmentId:g.enrollmentByStudent.get(s.id)?.id||null,status:statuses[attendanceKey(g.schedule.id,s.id)],coachNote:null}))});
   if(!r.ok)return r;
   // saveAttendance verifies the written rows and synchronizes lesson balances before returning success.
   setStoredStatuses(v=>({...v,...Object.fromEntries(students.map(s=>[attendanceKey(g.schedule.id,s.id),statuses[attendanceKey(g.schedule.id,s.id)]]))}));
   return r;
   }catch{return {ok:false,count:0,message:"Sunucu yanıtı alınamadı. Kaydın durumu doğrulanamadı; taslak korundu. Yeniden yükleyip kontrol edin."}}
 }
 function saveGroup(g:(typeof groups)[number]){
   if(!navigator.onLine||syncing){setMessage("Bağlantıyı ve güncel yoklamayı kontrol edin.");return;}
   if(!ready||pending)return;
   const missing=missingStudents(g);
   if(missing.length){setMessage(`${g.group.name||"Seans"}: ${missing.length} öğrencinin yoklaması işaretlenmedi.`);return}
   startTransition(async()=>{
     const r=await persistGroup(g);
     if(!r.ok){setMessage(r.message);return}
     setSavedGroups(v=>({...v,[groupSaveKey(g.group.id,g.schedule.id)]:true}));
     setMessage(`✓ ${formatDisplayDate(date)} · ${time}: ${g.group.name||"Seans"}. ${r.message}`);
   })
 }
 function saveAll(){
   if(!navigator.onLine||syncing){setMessage("Bağlantıyı ve güncel yoklamayı kontrol edin.");return;}
   if(!ready||pending)return;
   const incompleteGroups=groups.filter(g=>missingStudents(g).length>0);
   const writableGroups=groups.filter(g=>eligibleStudents(g).length>0&&missingStudents(g).length===0);
   if(!writableGroups.length){setMessage(incompleteGroups.length?`${incompleteGroups.flatMap(g=>missingStudents(g)).length} öğrencinin yoklaması işaretlenmedi. Hiçbir seans kaydedilmedi.`:"Kaydedilecek öğrenci yok. Yoklama kaydedilmedi.");return}
   startTransition(async()=>{
     const warnings:string[]=[];
     const failures:string[]=[];
     let savedCount=0;
     for(const g of writableGroups){
       const r=await persistGroup(g);
       if(!r.ok){failures.push(`${g.group.name||"Seans"}: ${r.message}`);continue}
       savedCount++;
       if(r.message.includes("İşlem günlüğü"))warnings.push(r.message);
       setSavedGroups(v=>({...v,[groupSaveKey(g.group.id,g.schedule.id)]:true}));
     }
     if(!incompleteGroups.length&&!failures.length)try{localStorage.removeItem(draftKey)}catch{}
     setMessage(`${incompleteGroups.length||failures.length?"⚠ Kısmi kayıt:":"✓"} ${formatDisplayDate(date)} · ${time}: ${savedCount} seansın yoklaması kaydedildi ve sunucudan doğrulandı. ${incompleteGroups.length?`${incompleteGroups.length} seans eksik işaretleme nedeniyle kaydedilmedi; taslakları korundu.`:""} ${failures.length?`Kaydedilemeyen seanslar: ${failures.join(" · ")}. Taslaklar korundu.`:""} ${warnings.join(" ")}`);
   })
 }

 const sessionCounts=groups.reduce((counts, group)=>{
   const current=groupCounts(group,group.students);
   return {
     present:counts.present+current.present,
     absent:counts.absent+current.absent,
     followup:counts.followup+current.followup,
   };
 },{present:0,absent:0,followup:0});
 const percent=total ? Math.round(marked/total*100) : 0;
 const controlsDisabled=pending||navigating;
 return <main className="qaRoot" aria-busy={navigating}>
   <section className="qaTop">
     <div className="sprintSessionHeading"><h1>Yoklama</h1><span>{formatDisplayDate(date)}</span></div>
     <div className="qaSelectors">
       <label><i><AttendanceIcon name="calendar"/></i><input autoComplete="off" type="date" disabled={controlsDisabled} value={date} onChange={e=>selectSession(e.target.value,branchId,time)} aria-label="Yoklama tarihi"/></label>
       <label><i><AttendanceIcon name="pin"/></i><select autoComplete="off" aria-label="Şube / Havuz" disabled={controlsDisabled} value={branchId} onChange={e=>selectSession(date,e.target.value,time)}>{!p.branches.length&&<option value="">Bu tarih için uygun şube yok</option>}{p.branches.map(b=><option key={b.id} value={b.id}>{b.name||b.short_name}</option>)}</select></label>
       <label><i><AttendanceIcon name="people"/></i><select autoComplete="off" aria-label="Ders saati" value={time} onChange={e=>selectSession(date,branchId,e.target.value)} disabled={controlsDisabled||!times.length}>{times.length?times.map(t=><option key={t} value={t}>{sessionLabel(t)}</option>):<option>Ders yok</option>}</select></label>
     </div>
     {!navigating&&groups.some(g=>g.compensationIds.size>0)&&<div className="qaMakeupLinks" aria-label="Telafi grupları">
       {groups.map(g=>{
         const count=g.students.filter(student=>g.compensationIds.has(student.id)).length;
         if(!count)return null;
         return <a key={g.schedule.id} href={"#seans-"+g.schedule.id}>{attendanceCourseLabel(g.group)} · {count>1?"Toplu telafi":"Telafi dersi"} · {count} öğrenci ↓</a>;
       })}
     </div>}
     {date!==today()&&<p className="qaDateNotice">{date>today()?"İleri tarih":"Geçmiş tarih"} · {formatDisplayDate(date)} <button type="button" disabled={controlsDisabled} onClick={()=>selectSession(today(),branchId,time)}>Bugüne dön</button></p>}
     {navigating&&<p role="status">Seans yükleniyor…</p>}
   </section>

   {ready && times.length > 0 && <section className="qaOverview" aria-labelledby="qaOverviewHeading">
     <h2 id="qaOverviewHeading">Genel Yoklama Özeti</h2>
     <AttendanceCounts counts={sessionCounts} total={total} label="Seans geneli yoklama sayıları"/>
   </section>}

   {storageError&&<div className="qaMessage" role="alert">Cihazda taslak saklanamadı. Sunucu kaydını doğrulamadan sayfayı kapatmayın.</div>}
   {offline&&<div className="qaMessage" role="status">Bağlantı yok. Seçim yapabilirsiniz. Bağlantı geldiğinde güncel listeyi kontrol edip kaydedin.</div>}
   {ready&&Object.keys(legacyDraft).length>0&&<div className="qaMessage">Bu cihazda önceki sürümden {Object.keys(legacyDraft).length} kaydedilmemiş seçim bulundu. <button onClick={()=>{setStatuses(v=>({...v,...legacyDraft}));setLegacyDraft({});setMessage("Önceki taslak getirildi. Tarihi ve seçimleri kontrol edip Kaydet'e basın.")}}>Eski Taslağı Getir</button></div>}
   {!times.length&&<div className="qaLoading">Seçilen tarih ve şubede size açık ders yok.</div>}
   {!ready&&times.length>0?<div className="qaLoading">{message||"Yoklama hazırlanıyor…"}{message&&<button onClick={()=>setLoadAttempt(v=>v+1)}>Tekrar Yükle</button>}</div>:groups.map(g=>{
     const coaches=new Map<string,Student[]>();
     for(const student of g.students){
       const coach=p.studentCoachBySchedule[g.schedule.id]?.[student.id] || p.baseCoachBySchedule[g.schedule.id] || "";
       const students=coaches.get(coach) ?? [];
       students.push(student);
       coaches.set(coach,students);
     }
     return <section id={`seans-${g.schedule.id}`} className="qaGroup" key={groupSaveKey(g.group.id,g.schedule.id)}>
       {Boolean(p.trials?.[g.schedule.id]?.length) && <TrialList key={date+":"+g.schedule.id} rows={p.trials![g.schedule.id]} date={date} scheduleId={g.schedule.id} editable={!!p.markTrial && !offline && !syncing && !controlsDisabled && ready}/>}
       {Array.from(coaches,([coach,students])=>{
         const display=p.coachDisplay[coach];
         const counts=groupCounts(g,students);
         const draftKeys=students.map(student=>attendanceKey(g.schedule.id,student.id))
           .filter(key=>statuses[key]!==storedStatuses[key]);
         const filtered=students.filter(s=>fullName(s).toLocaleLowerCase("tr-TR").includes(search.trim().toLocaleLowerCase("tr-TR")));
         return <section key={coach} className="qaCoachCard" style={{"--coach-hue":display?.hue??210} as CSSProperties}>
           <header className="qaCoachBanner"><i><AttendanceIcon name="people"/></i><div><h2>{display?.name || "Eğitmen atanmamış"}</h2><p>{attendanceCourseLabel(g.group)}{g.compensationIds.size>1?" · Toplu telafi":g.compensationIds.size?" · Telafi dersi":""} · {students.length} öğrenci</p>
             {publishedPlans[g.schedule.id] && <small className="qaPublishedPlan">{publishedPlans[g.schedule.id]?.lane_label || "Yayımlanmış plan"}</small>}
           </div></header>
           <AttendanceCounts counts={counts} total={students.length} label="Eğitmen yoklama özeti"/>
           <div className="qaToolbar">
             <label><AttendanceIcon name="search"/><input type="search" aria-label="Öğrenci ara" placeholder="Öğrenci ara…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
             <details><summary>ϟ Hızlı İşlemler</summary><div>
               <button type="button" disabled={controlsDisabled||!ready} onClick={()=>markAllPresent(g,students)}>Tümünü Geldi</button>
               <button type="button" disabled={offline||syncing||controlsDisabled||!ready||!draftKeys.length} title="Bu karttaki kaydedilmemiş seçimleri temizle" onClick={()=>clearCardDraft(g,draftKeys)}>Tümünü Temizle</button>
               <button type="button" disabled={offline||syncing||controlsDisabled||!ready||!eligibleStudents(g).length} onClick={()=>saveGroup(g)}>Bu Seansı Kaydet</button>
               <button type="button" disabled={controlsDisabled||syncing||!ready} title="Son kaydedilen yoklamayı getir, taslak seçimleri koru" onClick={()=>setRefreshRequest(v=>v+1)}>Sunucudan Güncelle</button>
             </div></details>
           </div>
           <div className="qaList">{filtered.map(s=>{
             const key=attendanceKey(g.schedule.id,s.id);
             const e=g.enrollmentByStudent.get(s.id);
             const rem=remaining(e), comp=g.compensationIds.has(s.id), cur=statuses[key];
             const expired=!canMarkRegular(e,date)&&!comp&&!storedStatuses[key];
             const nextPeriod=e?.status==="scheduled"?e:p.enrollments.filter(row=>row.student_id===s.id&&row.status==="scheduled"&&row.start_date&&row.start_date>=date).sort((a,b)=>String(a.start_date).localeCompare(String(b.start_date)))[0];
             return <article key={s.id} className={nextPeriod?"renewalPlanned":expired?"expired":rem===1&&!comp?"last":""}>
               <div className="qaStudent"><i><AttendanceIcon name="swim"/></i><div><b>{fullName(s)} <em className="sprintAge">{sprintAgeLabel(s.birth_date,date)}</em></b><span title={comp?"Telafi dersi":`Kayıt günleri: ${registrationDaysLabel(e?.lesson_weekdays)}`}>{comp?(g.compensationIds.size>1?"Toplu telafi":"Telafi dersi"):nextPeriod?"KAYIT YENİLENDİ":expired?"Ders hakkı bitti":rem<=1?"Son ders":`${rem} ders kaldı`}{cur==="excused"?" · İzinli kaydı":""}</span></div></div>
               <div className="qaButtons">
                 <div className="qaStatuses" role="group" aria-label="Yoklama durumu">
                   <button type="button" disabled={expired||controlsDisabled} className="present" aria-pressed={cur==="present"||cur==="compensation"} onClick={()=>setStatus(g,s,"present")}><span aria-hidden="true">✓</span> Geldi</button>
                   <button type="button" disabled={expired||controlsDisabled} className="absent" aria-pressed={cur==="absent"} onClick={()=>setStatus(g,s,"absent")}><span aria-hidden="true">×</span> Gelmedi</button>
                 </div>
                 <div className="qaStudentTools">
                   <StudentAttendanceFollowup studentId={s.id} studentName={fullName(s)} scheduleId={g.schedule.id} date={date} disabled={controlsDisabled} initialNoteId={followups[key]} onRecorded={noteId=>setFollowups(v=>({...v,[key]:noteId}))}/>
                   <a className="qaNote" href={`/ogrenciler/${s.id}#notlar`} aria-label={`${fullName(s)} öğrenci notları`} title="Öğrenci notları"><AttendanceIcon name="note"/></a>
                   {s.status==="active"&&date<=today()&&(p.reportScope?.[g.schedule.id]===null||p.reportScope?.[g.schedule.id]?.includes(s.id))&&<DevelopmentReportButton studentId={s.id} studentName={fullName(s)} scheduleId={g.schedule.id} date={date} disabled={controlsDisabled}/>}
                 </div>
               </div>
               <TeamButton name={fullName(s)} when={formatDisplayDate(date)+" · "+tm(g.schedule.start_time)} absent={cur==="absent"}/>
               {nextPeriod&&<div className="qaRenewalNotice">Yeni dönem · <b>{formatDisplayDate(nextPeriod.start_date!)}</b> · {remaining(nextPeriod)} ders <a href="/baslayacak-kursiyerler">Başlayacak Kursiyerler</a></div>}
             </article>;
           })}{!filtered.length&&<p className="qaLoading">Aramayla eşleşen öğrenci yok.</p>}</div>
         </section>;
       })}
       {!coaches.size&&<p className="qaLoading">{attendanceCourseLabel(g.group)} · Yoklama listesinde öğrenci yok.</p>}
       {savedGroups[groupSaveKey(g.group.id,g.schedule.id)]&&!missingStudents(g).length&&<p className="qaSaved">✓ Seans kaydedildi</p>}
     </section>;
   })}
   <AttendanceReminderPanel key={draftKey} students={[...new Map(groups.flatMap(g=>g.students).map(s=>[s.id,s])).values()]} context={`${formatDisplayDate(date)} · ${p.branches.find(b=>b.id===branchId)?.name||"Havuz"} · ${time||"Seans yok"}`} draftKey={`${draftKey}:note`}/>
   {ready&&<p className="qaSyncRow" role="status">{syncing?"Senkronize ediliyor…":syncMessage|| (lastSyncedAt ? `Son senkronizasyon ${lastSyncedAt}` : "")}</p>}
   {message&&ready&&<div className="qaMessage" role="status" aria-live="polite">{message}</div>}
   <div className="qaSticky"><div className="qaStickyInner"><div><b>{marked} / {total}</b><span>{groups.some(g=>p.trials?.[g.schedule.id]?.length)?"İşaretlenen · Deneme hariç":"İşaretlenen"}</span></div><progress value={marked} max={total||1} aria-label="Yoklama ilerlemesi"/><strong>%{percent}</strong><button disabled={offline||syncing||controlsDisabled||!ready||total===0} onClick={saveAll}>✓ {pending?"Kaydediliyor…":total===0?"Kaydedilecek öğrenci yok":"Yoklamayı Kaydet"}</button></div></div>
 </main>
}

function TrialList({rows,date,scheduleId,editable}:{rows:{id:string;name:string;status:string}[];date:string;scheduleId:string;editable:boolean}){
 const [saved,setSaved]=useState<Record<string,string>>({});
 const marked=rows.filter(t=>["attended","absent"].includes(saved[t.id]??t.status)).length;
 return <section aria-label="Deneme yoklaması">
   <p aria-live="polite"><b>Deneme yoklaması · {marked} / {rows.length}</b></p>
   {rows.map(t=><TrialRow key={t.id} trial={{...t,status:saved[t.id]??t.status}} date={date} scheduleId={scheduleId} editable={editable} onSaved={next=>setSaved(prev=>({...prev,[t.id]:next}))}/>)}
 </section>;
}
function TrialRow({trial,date,scheduleId,editable,onSaved}:{onSaved:(next:string)=>void;trial:{id:string;name:string;status:string};date:string;scheduleId:string;editable:boolean}){
 const status=trial.status;
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 async function save(next:string){
   if(!navigator.onLine){setError("Bağlantı yok. Deneme yoklaması kaydedilmedi.");return;}
   if(busy||!window.confirm(trial.name+" · Deneme dersi · "+(next==="attended"?"Geldi":"Gelmedi")+" olarak kaydedilsin mi?"))return;
   setBusy(true);setError("");
   try{
     const res=await fetch("/api/personel-puantaj",{method:"POST",signal:AbortSignal.timeout(20000),headers:{"Content-Type":"application/json"},
       body:JSON.stringify({action:"trial",lessonDate:date,scheduleId,trialId:trial.id,status:next})});
     const result=await res.json();
     if(res.ok&&result.ok)onSaved(next);
     else setError(result.error||"Tekrar deneyin.");
   }catch{setError("Sonuç doğrulanamadı. Listeyi yenileyin.")}
   finally{setBusy(false)}
 }
 return <div style={{background:"#f4f2ff",border:"1px solid #dbd4ff",padding:14,borderRadius:16,marginBottom:10}}>
   <small style={{color:"#5c36ae",fontWeight:700}}>Deneme dersi</small>
   <strong style={{display:"block",marginBlock:6}}>{trial.name}</strong>
   {status==="planned"?editable?<div style={{display:"flex",gap:8}}>
     {["attended","absent"].map((v,i)=><button type="button" key={v} disabled={busy} onClick={()=>save(v)}
       style={{background:i?"#ab2338":"#096951",color:"white",border:0,borderRadius:12,minHeight:44,flex:1}}>{i?"× Gelmedi":"✓ Geldi"}</button>)}
   </div>:<span>Planlandı</span>:<b role="status" style={{color:status==="attended"?"#096951":"#ab2338"}}>{status==="attended"?"✓ Geldi":"× Gelmedi"}</b>}
   {error&&<p role="alert">{error}</p>}
 </div>
}
