"use client";
import { badgeColors, levelHue } from "@/lib/personnel/plan-colors";
import { formatDisplayDate } from "@/lib/dates/display";


import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { mergeRemoteAttendance, mergeAttendanceDraft, verifyAttendanceRows } from "@/lib/attendance/integrity";
import { registrationDaysLabel, attendanceCourseLabel } from "@/lib/attendance/presentation";
import { attendanceRoster } from "@/lib/attendance/roster";
import StudentAttendanceFollowup from "./student-attendance-followup";
import AttendanceReminderPanel from "./attendance-reminder-panel";
import DevelopmentReportButton from "./development-report-button";
import { clearAttendance, getAttendanceForDate, saveAttendance } from "./actions";

type Status="present"|"absent"|"excused"|"compensation";
type Branch={id:string;name?:string|null;short_name?:string|null};
type Group={id:string;branch_id?:string|null;name?:string|null;course_type?:string|null;primary_coach_id?:string|null};
type Schedule={makeup_date?:string|null;id:string;branch_id?:string|null;group_id?:string|null;coach_id?:string|null;weekday?:number|null;start_time?:string|null;end_time?:string|null;is_active?:boolean|null};
type Membership={student_id?:string|null;group_id?:string|null;is_active?:boolean|null};
type Student={id:string;first_name?:string|null;last_name?:string|null;birth_date?:string|null;status?:string|null;swimming_level?:string|null};
type Enrollment={id:string;start_confirmation_required?:boolean;actual_started_at?:string|null;student_id?:string|null;group_id?:string|null;total_lessons?:number|null;used_lessons?:number|null;lesson_weekdays?:number[]|null;status?:string|null;start_date?:string|null;planned_end_date?:string|null;created_at?:string|null;updated_at?:string|null};
type Compensation={student_id:string;target_group_id:string;target_schedule_id?:string|null;lesson_date:string;status:string};
type Props={
  coachDisplay: Record<string, { name: string; hue: number }>;
  baseCoachBySchedule: Record<string, string>;
  studentCoachBySchedule: Record<string, Record<string, string>>;
  levelNames: string[];
  viewerId:string;cancellations?:Record<string,string[]>;reportScope?:Record<string,string[]|null>;allowedStudentIdsBySchedule?:Record<string,string[]>;branches:Branch[];groups:Group[];schedules:Schedule[];memberships:Membership[];students:Student[];enrollments:Enrollment[];compensationLessons:Compensation[];initialBranchId?:string;initialDate?:string;initialTime?:string;initialScheduleId?:string};

const DAYS:Record<number,string>={1:"Pazartesi",2:"Salı",3:"Çarşamba",4:"Perşembe",5:"Cuma",6:"Cumartesi",7:"Pazar"};
function today(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}
function onDate(schedule:Schedule,date:string){return schedule.makeup_date ? schedule.makeup_date===date : schedule.is_active!==false&&scheduleWeekday(schedule.weekday)===weekday(date)}
function weekday(v:string){const d=new Date(`${v}T12:00:00`).getDay();return d===0?7:d}
function scheduleWeekday(v?:number|null){const d=Number(v);return d===0?7:d}
function tm(v?:string|null){return v?.slice(0,5)||"—"}
function fullName(s:Student){return `${s.first_name||""} ${s.last_name||""}`.trim()||"Kursiyer"}
function age(b?:string|null,ref?:string){if(!b)return null;const x=new Date(`${b}T12:00:00`),r=new Date(`${ref||today()}T12:00:00`);let a=r.getFullYear()-x.getFullYear();if(r.getMonth()<x.getMonth()||(r.getMonth()===x.getMonth()&&r.getDate()<x.getDate()))a--;return a>=0&&a<120?a:null}
function remaining(e?:Enrollment){return Math.max(0,Number(e?.total_lessons||0)-Number(e?.used_lessons||0))}
function attendanceKey(scheduleId:string,studentId:string){return `${scheduleId}:${studentId}`}
function groupSaveKey(groupId:string,scheduleId:string){return `${groupId}:${scheduleId}`}

export default function QuickAttendanceClient(p:Props){
 const router=useRouter();
 const coachChip = (id?: string) => {
   const coach = id ? p.coachDisplay[id] : undefined;
   return coach && <span className="qaIdentityBadge qaCoachBadge" style={badgeColors(coach.hue, "coach")}>{coach.name}</span>;
 };
 const mutationVersion=useRef(0);
 const [syncMessage,setSyncMessage]=useState("");
 const initialDate = p.initialDate && /^\d{4}-\d{2}-\d{2}$/.test(p.initialDate) && !Number.isNaN(Date.parse(`${p.initialDate}T12:00:00`)) ? p.initialDate : today();
 const targetSchedule = p.schedules.find(s=>s.id===p.initialScheduleId && onDate(s,initialDate));
 const [date,setDate]=useState(initialDate);
 const day=weekday(date);
 const initialBranch=(p.branches.some(b=>b.id===p.initialBranchId)?p.initialBranchId:"")||targetSchedule?.branch_id||p.schedules.find(s=>onDate(s,initialDate))?.branch_id||p.branches[0]?.id||"";
 const [branchId,setBranchId]=useState(initialBranch);
 const [time,setTime]=useState(targetSchedule?tm(targetSchedule.start_time):p.initialTime||"");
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

 function changeDate(nextDate:string){
   if(!nextDate)return;
   setDate(nextDate);
   if(!p.schedules.some(s=>onDate(s,nextDate)&&s.branch_id===branchId)){
     const nextBranch=p.schedules.find(s=>onDate(s,nextDate))?.branch_id;
     if(nextBranch)setBranchId(nextBranch);
   }
 }

 const schedulesForDay=useMemo(()=>p.schedules.filter(s=>onDate(s,date)&&(!branchId||s.branch_id===branchId)),[p.schedules,date,branchId]);
 const times=useMemo(()=>Array.from(new Set(schedulesForDay.map(s=>tm(s.start_time)))).sort(),[schedulesForDay]);
 useEffect(()=>{if(!times.length)setTime("");else if(!times.includes(time))setTime(times[0])},[times,time]);
 const timeSummaries=useMemo(()=>Object.fromEntries(times.map(t=>{
   const counts=new Map<string,Set<string>>();
   for(const schedule of schedulesForDay.filter(s=>tm(s.start_time)===t)){
     const group=p.groups.find(g=>g.id===schedule.group_id);if(!group)continue;
     const kind=attendanceCourseLabel(group);
     const ids=counts.get(kind)||new Set<string>();
     const roster=attendanceRoster(schedule.makeup_date?{...p,memberships:[]}:p,group.id,schedule.id,date,day);
     const allowed=p.allowedStudentIdsBySchedule?.[schedule.id];
     const cancelled = new Set(p.cancellations?.[`${date}:${schedule.id}`]);
     for(const student of roster.students)if(!cancelled.has(student.id)&&(!allowed||allowed.includes(student.id)))ids.add(student.id);
     counts.set(kind,ids);
   }
   return [t,Array.from(counts).map(([kind,ids])=>`${kind} (${ids.size})`).join(" · ")];
 })),[times,schedulesForDay,p.groups,p.students,p.memberships,p.enrollments,p.compensationLessons,p.allowedStudentIdsBySchedule,p.cancellations,date,day]);
 const schedulesAtTime=useMemo(()=>schedulesForDay.filter(s=>tm(s.start_time)===time),[schedulesForDay,time]);

 const groups=useMemo(()=>schedulesAtTime.map(schedule=>{
   const group=p.groups.find(g=>g.id===schedule.group_id);if(!group)return null;
   const {students,enrollmentByStudent,compensationIds}=attendanceRoster(schedule.makeup_date?{...p,memberships:[]}:p,group.id,schedule.id,date,day);
   const allowed=p.allowedStudentIdsBySchedule?.[schedule.id];
   const cancelled = new Set(p.cancellations?.[`${date}:${schedule.id}`]);
   return {group,schedule,students:students.filter(s=>!cancelled.has(s.id)&&(!allowed||allowed.includes(s.id))),enrollmentByStudent,compensationIds};
 }).filter(Boolean) as Array<{group:Group;schedule:Schedule;students:Student[];enrollmentByStudent:Map<string,Enrollment>;compensationIds:Set<string>}> ,[schedulesAtTime,p.groups,p.enrollments,p.memberships,p.compensationLessons,p.students,p.allowedStudentIdsBySchedule,p.cancellations,date,day]);

 const draftKey=`sprintos:quick-attendance:v2:${p.viewerId}:${date}:${branchId}:${time}`;
 const ready=loaded&&loadedKey===draftKey;
 useEffect(()=>{let live=true;setLoaded(false);setPublishedPlans({});setStatuses({});setStoredStatuses({});setSavedGroups({});setLegacyDraft({});setMessage("");if(!time||!groups.length){setLoadedKey(draftKey);setLoaded(true);return}
   startTransition(async()=>{
     try{
     const rows=await Promise.all(groups.map(g=>getAttendanceForDate({groupId:g.group.id,scheduleId:g.schedule.id,lessonDate:date})));
     if (live) setPublishedPlans(Object.fromEntries(groups.map((group, index) =>
       [group.schedule.id, rows[index].publishedPlan || null])));
     if(!live)return;
     if(rows.some(r=>!r.ok)){setMessage(rows.find(r=>!r.ok)?.message||"Yoklama yüklenemedi.");return}
     let next:Record<string,Status>={};
     rows.forEach((r,i)=>{if(r.ok)(r.records||[]).forEach((x:any)=>next[attendanceKey(groups[i].schedule.id,x.student_id)]=x.status)});
     setStoredStatuses({...next});
     setSavedGroups(Object.fromEntries(groups.map(g=>[groupSaveKey(g.group.id,g.schedule.id),eligibleStudents(g).length>0&&eligibleStudents(g).every(s=>Boolean(next[attendanceKey(g.schedule.id,s.id)]))])));
     const allowedKeys=new Set(groups.flatMap(g=>g.students.map(s=>attendanceKey(g.schedule.id,s.id))));
     try{const raw=localStorage.getItem(draftKey);if(raw)next=mergeAttendanceDraft(next,JSON.parse(raw)?.statuses,allowedKeys)}catch{}
     try{const raw=localStorage.getItem(`sprintos:quick-attendance:${date}:${branchId}:${time}`);if(raw){const old=JSON.parse(raw)?.statuses||{};const recover:Record<string,Status>={};for(const g of groups)for(const student of g.students){const key=attendanceKey(g.schedule.id,student.id);if(!next[key]&&["present","absent","excused","compensation"].includes(old[key]))recover[key]=old[key]}setLegacyDraft(recover)}}catch{}
     setStatuses(next);setLoadedKey(draftKey);setLoaded(true);setLastSyncedAt(new Date().toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"}));
     }catch{if(live)setMessage("Yoklama sunucudan yüklenemedi. Bağlantıyı kontrol edip Tekrar Yükle’ye basın.")}
   });
   return()=>{live=false}
 },[date,branchId,time,loadAttempt]);

 useEffect(()=>{if(!ready||!time)return;try{localStorage.setItem(draftKey,JSON.stringify({statuses,savedAt:new Date().toISOString()}))}catch{}},[statuses,draftKey,ready,time]);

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
       setSavedGroups(Object.fromEntries(snapshot.groups.map(g=>[groupSaveKey(g.group.id,g.schedule.id),g.students.length>0&&g.students.every(s=>{const key=attendanceKey(g.schedule.id,s.id);return Boolean(remote[key])&&remote[key]===merged[key]})])));
       setSyncMessage(dirty?"Sunucu kayıtları güncellendi; kaydedilmemiş seçimleriniz korundu.":"Diğer hesapların kayıtlarıyla güncel.");
       // Refresh roster and counters only when there are no local edits.
       if(!dirty&&!document.activeElement?.matches("input,select,textarea"))router.refresh();
     }catch{if(live)setSyncMessage("Bağlantı kurulamadı. Mevcut seçimleriniz korunuyor.");}
     finally{inFlight=false;setSyncing(false);}
   }
   const onReturn=()=>void refresh();
   if(refreshRequest>0)void refresh();
   window.addEventListener("focus",onReturn);
   window.addEventListener("online",onReturn);
   document.addEventListener("visibilitychange",onReturn);
   const timer=window.setInterval(onReturn,30000);
   return()=>{live=false;window.clearInterval(timer);window.removeEventListener("focus",onReturn);window.removeEventListener("online",onReturn);document.removeEventListener("visibilitychange",onReturn)};
 },[date,branchId,time,rosterSignature,router,refreshRequest]);

 const total=groups.reduce((n,g)=>n+g.students.length,0);
 const marked=groups.reduce((n,g)=>n+g.students.filter(s=>statuses[attendanceKey(g.schedule.id,s.id)]).length,0);

 function groupCounts(g:(typeof groups)[number]){
   return g.students.reduce((counts,s)=>{
     const status=statuses[attendanceKey(g.schedule.id,s.id)];
     if(status==="present"||status==="compensation")counts.present++;
     else if(status==="absent")counts.absent++;
     else if(status==="excused")counts.excused++;
     else counts.unmarked++;
     return counts;
   },{present:0,absent:0,excused:0,unmarked:0});
 }

 function setStatus(g:(typeof groups)[number],s:Student,status:"present"|"absent"){
   const e=g.enrollmentByStudent.get(s.id);const rem=remaining(e);const isComp=g.compensationIds.has(s.id);
   if(e?.status==="scheduled"&&!isComp){setMessage("Yeni dönem henüz başlamadı. Başlangıç tarihinde yoklama otomatik açılır.");return}
   if(rem<=0&&!isComp&&!storedStatuses[attendanceKey(g.schedule.id,s.id)]){setMessage(`${fullName(s)} için ders hakkı bitmiş. Kayıt yenileme gerekiyor.`);return}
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

 function markAllPresent(g:(typeof groups)[number]){mutationVersion.current++;setStatuses(v=>{const n={...v};g.students.forEach(s=>{const e=g.enrollmentByStudent.get(s.id);if((e?.status==="scheduled"||remaining(e)<=0)&&!g.compensationIds.has(s.id)&&!storedStatuses[attendanceKey(g.schedule.id,s.id)])return;n[attendanceKey(g.schedule.id,s.id)]=g.compensationIds.has(s.id)?"compensation":"present"});return n});setSavedGroups(v=>({...v,[groupSaveKey(g.group.id,g.schedule.id)]:false}))}

 function eligibleStudents(g:(typeof groups)[number]){return g.students.filter(s=>!((g.enrollmentByStudent.get(s.id)?.status==="scheduled"||remaining(g.enrollmentByStudent.get(s.id))<=0)&&!g.compensationIds.has(s.id)&&!storedStatuses[attendanceKey(g.schedule.id,s.id)]))}
 function missingStudents(g:(typeof groups)[number]){return eligibleStudents(g).filter(s=>!statuses[attendanceKey(g.schedule.id,s.id)])}
 async function persistGroup(g:(typeof groups)[number]){
   mutationVersion.current++;
   try{
   const students=eligibleStudents(g);
   if(!students.length)return {ok:false,count:0,message:"Bu seansta kaydedilecek aktif ders hakkı bulunmuyor. Yoklama kaydedilmedi."};
   const r=await saveAttendance({branchId:g.schedule.branch_id||g.group.branch_id||null,groupId:g.group.id,scheduleId:g.schedule.id,coachId:g.schedule.coach_id||g.group.primary_coach_id||null,lessonDate:date,records:students.map(s=>({studentId:s.id,enrollmentId:g.enrollmentByStudent.get(s.id)?.id||null,status:statuses[attendanceKey(g.schedule.id,s.id)],coachNote:null}))});
   if(!r.ok)return r;
   const verified=await getAttendanceForDate({groupId:g.group.id,scheduleId:g.schedule.id,lessonDate:date});
   if(!verified.ok||!verifyAttendanceRows(students.map(s=>({student_id:s.id,status:statuses[attendanceKey(g.schedule.id,s.id)]})),verified.records))return {ok:false,count:0,message:"Kayıt sonucu yeniden okunamadı veya seçimlerle eşleşmedi. Taslak korundu; yenileyip kontrol edin."};
   setStoredStatuses(v=>({...v,...Object.fromEntries(students.map(s=>[attendanceKey(g.schedule.id,s.id),statuses[attendanceKey(g.schedule.id,s.id)]]))}));
   return r;
   }catch{return {ok:false,count:0,message:"Sunucu yanıtı alınamadı. Kaydın durumu doğrulanamadı; taslak korundu. Yeniden yükleyip kontrol edin."}}
 }
 function saveGroup(g:(typeof groups)[number]){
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

 return <main className="qaRoot">
   <section className="qaTop">
     <div><h1>Yoklama</h1>{syncMessage&&<small role="status">{syncMessage}</small>}</div>
     <div className="qaSelectors">
       <input autoComplete="off" type="date" disabled={pending} value={date} onChange={e=>changeDate(e.target.value)} aria-label="Yoklama tarihi"/>
       <select key={`branch:${date}:${branchId}`} autoComplete="off" aria-label="Şube / Havuz" disabled={pending} value={branchId} onChange={e=>setBranchId(e.target.value)}>{!p.branches.length&&<option value="">Atanmış şube yok</option>}{p.branches.map(b=><option key={b.id} value={b.id}>{b.short_name||b.name}</option>)}</select>
       <select key={`time:${date}:${branchId}:${time}`} autoComplete="off" aria-label="Ders saati" value={time} onChange={e=>setTime(e.target.value)} disabled={pending||!times.length}>{times.length?times.map(t=><option key={t} value={t}>{t} · {timeSummaries[t]}</option>):<option>Ders yok</option>}</select>
     </div>
     {date!==today()&&<p className="qaDateNotice">{date>today()?"İleri tarih seçili":"Geçmiş tarih seçili"}: {formatDisplayDate(date)}. Gösterilen yoklama yalnızca bu tarihe aittir. <button type="button" disabled={pending} onClick={()=>changeDate(today())}>Bugüne dön</button></p>}
     <div className="qaProgress"><b>{marked}/{total}</b><span>öğrenci işaretlendi · {Object.keys(storedStatuses).filter(key=>Boolean(storedStatuses[key])).length} sunucuda kayıtlı</span></div>
     <div className="qaSyncRow"><span role="status">{syncing?"Senkronize ediliyor…":lastSyncedAt?`Son senkronizasyon ${lastSyncedAt}`:"Sunucu bağlantısı kontrol ediliyor"}</span><button type="button" className="qaSyncButton" disabled={pending||syncing||!ready} onClick={()=>setRefreshRequest(v=>v+1)} aria-label="Sunucudaki yoklamayı güncelle">↻ Yoklamayı Güncelle</button></div>
   </section>

   {ready&&Object.keys(legacyDraft).length>0&&<div className="qaMessage">Bu cihazda önceki sürümden {Object.keys(legacyDraft).length} kaydedilmemiş seçim bulundu. Seçimleri kontrol edip kaydedebilirsiniz. <button onClick={()=>{setStatuses(v=>({...v,...legacyDraft}));setLegacyDraft({});setMessage("Önceki taslak getirildi. Tarihi ve seçimleri kontrol edip Kaydet'e basın.")}}>Eski Taslağı Getir</button></div>}
   {ready&&marked>0&&groups.some(g=>g.students.some(s=>{const k=attendanceKey(g.schedule.id,s.id);return statuses[k]!==storedStatuses[k]}))&&<div className="qaMessage" role="status">Kaydedilmemiş seçimler var. Bu cihazdaki seçimler diğer hesaplarda görünmez. İlgili seansın Kaydet düğmesine basın ve sunucu doğrulamasını bekleyin.</div>}
   <AttendanceReminderPanel key={draftKey} students={p.students} context={`${formatDisplayDate(date)} · ${p.branches.find(b=>b.id===branchId)?.name||"Havuz"} · ${time||"Seans yok"}`} draftKey={`${draftKey}:note`}/>

   {!times.length&&<div className="qaLoading">{!p.schedules.length?"Görüntüleyebileceğiniz aktif seans bulunamadı. Yöneticinizin operasyon planındaki eğitmen atamasını kontrol etmesi gerekiyor.":"Seçilen tarih ve şubede size açık ders yok. Farklı bir tarih veya şube seçebilirsiniz."}</div>}
   {!ready?<div className="qaLoading">{message||"Yoklama hazırlanıyor…"}{message&&<button onClick={()=>setLoadAttempt(v=>v+1)}>Tekrar Yükle</button>}</div>:groups.map(g=>{const counts=groupCounts(g);
     const levels=new Map<string,Map<string,Student[]>>();
     for(const student of g.students){
       const level=student.swimming_level?.trim() || "Seviye atanmamış";
       const coach=p.studentCoachBySchedule[g.schedule.id]?.[student.id] || p.baseCoachBySchedule[g.schedule.id] || "";
       const coaches=levels.get(level) ?? new Map<string,Student[]>();
       const students=coaches.get(coach) ?? [];
       students.push(student);
       coaches.set(coach,students);
       levels.set(level,coaches);
     }
     return <section id={`seans-${g.schedule.id}`} className="qaGroup" key={groupSaveKey(g.group.id,g.schedule.id)}>
     <header><div><b className="qaFacility">{p.branches.find(b=>b.id===g.schedule.branch_id)?.name||p.branches.find(b=>b.id===g.schedule.branch_id)?.short_name||"Havuz"}</b><div className="qaSessionLine"><strong>{tm(g.schedule.start_time)}–{tm(g.schedule.end_time)}</strong><span>{attendanceCourseLabel(g.group)}</span></div><span className="qaSessionDate">{formatDisplayDate(date)} · {DAYS[day]} · Seans toplamı {g.students.length} öğrenci</span>
       {publishedPlans[g.schedule.id] && <span className="qaPublishedPlan">Yayımlanmış plan{publishedPlans[g.schedule.id]?.lane_label ? ` · ${publishedPlans[g.schedule.id]?.lane_label}` : ""}</span>}
       <div className="qaCounts" role="status" aria-live="polite" aria-atomic="true" aria-label="Seans yoklama özeti"><span className="present">Geldi <strong>{counts.present}</strong></span><span className="absent">Gelmedi <strong>{counts.absent}</strong></span>{counts.excused>0&&<span className="excused">Geçmiş İzinli <strong>{counts.excused}</strong></span>}{counts.unmarked>0&&<span className="unmarked">İşaretlenmedi <strong>{counts.unmarked}</strong></span>}</div></div><button disabled={pending||!ready} onClick={()=>markAllPresent(g)}>Tümünü Geldi</button></header>
     <div className="qaList">{Array.from(levels,([level,coaches])=><details open key={level} className="qaLevel"><summary style={badgeColors(levelHue(level,p.levelNames),"level")}>{level} · {Array.from(coaches.values()).reduce((n,students)=>n+students.length,0)} öğrenci</summary>{Array.from(coaches,([coach,students])=><div key={coach}><div className="qaCoachTitle">{coachChip(coach) || "Eğitmen atanmamış"} <span className="qaCoachSize">· {students.length} öğrenci</span></div>{students.map(s=>{const key=attendanceKey(g.schedule.id,s.id);const e=g.enrollmentByStudent.get(s.id);const rem=remaining(e);const comp=g.compensationIds.has(s.id);const cur=statuses[key];const last=rem===1&&!comp;const expired=(rem<=0||e?.status==="scheduled")&&!comp&&!storedStatuses[key];const nextPeriod=e?.status==="scheduled"?e:p.enrollments.filter(row=>row.student_id===s.id&&row.status==="scheduled"&&row.start_date&&row.start_date>=date).sort((a,b)=>String(a.start_date).localeCompare(String(b.start_date)))[0];return <article key={s.id} className={nextPeriod?"renewalPlanned":expired?"expired":last?"last":""}>
       <div className="qaStudent"><b>{fullName(s)}</b><span>{age(s.birth_date,date)!==null?`${age(s.birth_date,date)} yaş · `:""}{comp?"Telafi dersi":nextPeriod?"KAYIT YENİLENDİ":expired?"DERS HAKKI BİTTİ":last?"SON DERS":`${rem} ders kaldı`}</span></div>
       <div className="qaRegistrationDays">{comp?"Bu tarih için telafi dersi":`Kayıt günleri: ${registrationDaysLabel(e?.lesson_weekdays)}`}</div>
       {nextPeriod&&<div className="qaRenewalNotice">Yeni dönem: <b>{formatDisplayDate(nextPeriod.start_date!)}</b> · {remaining(nextPeriod)} ders · Başlangıç tarihinde otomatik açılır. <a href="/baslayacak-kursiyerler">Başlayacak Kursiyerler</a></div>}
       <div className="qaButtons">
         <div className="qaStatuses" role="group" aria-label="Yoklama durumu">
           <button type="button" disabled={expired||pending} className="present" aria-pressed={cur==="present"||cur==="compensation"} onClick={()=>setStatus(g,s,"present")}>
             <span aria-hidden="true">✓</span> Geldi
           </button>
           <button type="button" disabled={expired||pending} className="absent" aria-pressed={cur==="absent"} onClick={()=>setStatus(g,s,"absent")}>
             <span aria-hidden="true">✕</span> Gelmedi
           </button>
         </div>
         <div className="qaStudentTools">
           <StudentAttendanceFollowup key={`${date}:${g.schedule.id}:${s.id}`} studentId={s.id} studentName={fullName(s)} scheduleId={g.schedule.id} date={date} disabled={pending}/>
           {s.status==="active"&&date<=today()&&
             (p.reportScope?.[g.schedule.id]===null||p.reportScope?.[g.schedule.id]?.includes(s.id))&&
             <DevelopmentReportButton key={`report:${date}:${g.schedule.id}:${s.id}`} studentId={s.id}
               studentName={fullName(s)} scheduleId={g.schedule.id} date={date} disabled={pending}/>}
         </div>
       </div>
     </article>})}</div>)}</details>)}</div>
     <div className="qaGroupSave"><div>{savedGroups[groupSaveKey(g.group.id,g.schedule.id)]?<><b>✓ Seans kaydedildi</b><span>Değişiklik yaparsanız tekrar kaydedebilirsiniz.</span></>:<><b>Bu seansın kaydı tamamlanmadı</b><span>{g.students.filter(s=>storedStatuses[attendanceKey(g.schedule.id,s.id)]).length}/{g.students.length} sunucuda kayıtlı · Seçimler kaydedilene kadar bu cihazda taslaktır.</span></>}</div><button disabled={pending||!ready||!eligibleStudents(g).length} onClick={()=>saveGroup(g)}>{pending?"Kaydediliyor…":savedGroups[groupSaveKey(g.group.id,g.schedule.id)]?"Tekrar Kaydet":"Bu Seansı Kaydet"}</button></div>
   </section>})}

   {message&&<div className="qaMessage" role="status" aria-live="polite">{message}</div>}
   <div className="qaSticky"><div><b>{marked}/{total}</b><span> işaretlendi</span></div><button disabled={pending||!ready||!groups.length} onClick={saveAll}>{pending?"Kaydediliyor…":"Yoklamayı Kaydet"}</button></div>
   <style jsx>{`
     .qaRegistrationDays{padding:0 0 8px;color:#475569;font-size:12px;font-weight:600}
     .qaDateNotice{margin:10px 0;padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1e40af;font-size:13px}
     .qaDateNotice button{margin-left:6px;border:0;background:transparent;color:#1d4ed8;font-weight:700;text-decoration:underline;cursor:pointer}
     .qaRoot{max-width:900px;margin:0 auto;padding:12px 12px 90px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#10213a}
     .qaTop,.qaGroup{background:#fff;border:1px solid #dfe7f0;border-radius:16px;box-shadow:0 5px 16px rgba(15,23,42,.04)}
     .qaTop{padding:14px;margin-bottom:10px}.qaTop small{font-size:9px;font-weight:900;color:#1769e0;letter-spacing:.12em}.qaTop h1{font-size:18px;margin:3px 0 10px}.qaSelectors{display:grid;grid-template-columns:1fr 1fr 240px;gap:7px}.qaSelectors input,.qaSelectors select{height:42px;border:1px solid #d7e2ed;border-radius:10px;background:#fff;padding:0 8px;font-size:12px}.qaProgress{display:flex;gap:6px;align-items:baseline;margin-top:9px}.qaProgress b{font-size:17px}.qaProgress span{font-size:10px;color:#72839a}
     .qaSyncRow{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px}.qaSyncRow>span{font-size:10px;color:#64748b}.qaSyncButton{border:1px solid #cbdcf3;background:#f5f9ff;color:#245db6;border-radius:9px;padding:7px 11px;font-weight:750;font-size:11px;white-space:nowrap}.qaSyncButton:disabled{opacity:.55}
     .qaGroup{scroll-margin-top:110px;margin:10px 0;overflow:hidden}.qaGroup header{padding:11px 12px;border-bottom:1px solid #edf1f5;display:flex;justify-content:space-between;align-items:center;gap:10px}.qaGroup header div{display:grid;gap:2px}.qaGroup header b{font-size:13px}.qaGroup header span{font-size:9px;color:#7a8a9c}.qaGroup header button{border:1px solid #bad5f4;background:#f4f9ff;color:#1769d2;border-radius:9px;min-height:36px;padding:0 10px;font-size:10px;font-weight:900}
     .qaGroup header>div{min-width:0;flex:1}.qaGroup header>button{flex-shrink:0}.qaGroup header .qaCounts{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}.qaGroup header .qaCounts span{display:inline-flex;align-items:center;gap:5px;padding:4px 7px;border:1px solid;border-radius:7px;font-size:10px;font-weight:750;line-height:1.3}.qaCounts strong{font-size:11px;font-variant-numeric:tabular-nums}.qaGroup header .qaCounts .present{background:#eaf9ef;border-color:#9bd8af;color:#14733a}.qaGroup header .qaCounts .absent{background:#fff0f2;border-color:#f1b6bf;color:#b42333}.qaGroup header .qaCounts .excused{background:#fff8e8;border-color:#ebd08b;color:#8a6200}.qaGroup header .qaCounts .unmarked{background:#f4f8fc;border-color:#d8e2ec;color:#53677e}
     .qaGroup .qaPublishedPlan{display:inline-block;margin:0 0 4px 6px;color:#175b42;font-weight:700}
     .qaIdentity{display:flex;flex-wrap:wrap;gap:5px;margin:5px 0}
     .qaGroup .qaIdentityBadge{display:inline-flex;border:1px solid;border-radius:999px;padding:2px 8px;font-size:.75rem;font-weight:750;line-height:1.4}
     .qaGroup .qaCoachBadge{border-radius:6px}
     .qaLevel{border:1px solid #dce6ee;border-radius:14px;overflow:hidden;margin:8px;background:white}.qaLevel summary{cursor:pointer;padding:12px 14px;font-weight:800}.qaCoachTitle{padding:10px 12px 4px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}.qaCoachSize{font-size:12px;color:#526781}.qaCoachTitle :global(.qaCoachBadge){padding:3px 8px;border-radius:7px;font-weight:700;font-size:13px}.qaList{display:grid}.qaList article{padding:11px 12px;border-bottom:1px solid #edf1f5}.qaList article:last-child{border-bottom:0}.qaList article.last{background:#fffaf0}.qaList article.expired{background:#fff1f2}.qaStudent{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:8px}.qaStudent b{font-size:13px}.qaStudent span{font-size:9px;font-weight:850;color:#607287}.last .qaStudent span{color:#a56800}.expired .qaStudent span{color:#b42333}
     .qaList article.renewalPlanned{background:#eef6ff}.renewalPlanned .qaStudent span{color:#1769d2}.qaRenewalNotice{padding:9px;margin:8px 0;background:#fff;border:1px solid #bed8f7;border-radius:9px;font-size:11px;line-height:1.5}.qaRenewalNotice a{color:#1769d2;margin-left:6px}
     .qaButtons{display:flex;flex-wrap:wrap;gap:8px 12px}
     .qaStatuses,.qaStudentTools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;flex:1 1 235px;min-width:0}
     .qaStatuses button,.qaStudentTools > :global(button){box-sizing:border-box;min-width:0;min-height:44px;padding:7px 6px;border:1px solid #d8e2ec;border-radius:10px;background:#fff;color:#38516e;font:inherit;font-size:12px;font-weight:700;line-height:1.25;cursor:pointer}
     .qaStatuses button{display:flex;align-items:center;justify-content:center;gap:6px}
     .qaStatuses button span{font-size:14px}
     .qaStatuses button.present[aria-pressed="true"]{background:#eaf9ef;border-color:#63ae80;color:#14733a}
     .qaStatuses button.absent[aria-pressed="true"]{background:#fff0f2;border-color:#d98695;color:#a82030}
     .qaStudentTools > :global(.recorded){background:#edf9f2;border-color:#b8dcca;color:#176344}
     .qaStudentTools > :global(.developmentTrigger){background:#f4f8ff;border-color:#cbdcf3;color:#245db6}
     .qaStatuses button:disabled,.qaStudentTools > :global(button:disabled){opacity:.5;cursor:default}
     .qaStatuses button:focus-visible,.qaStudentTools > :global(button:focus-visible){outline:2px solid #1769df;outline-offset:2px}
     .qaGroupSave{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:#f8fbff;border-top:1px solid #e5edf6}.qaGroupSave div{display:grid;gap:2px}.qaGroupSave b{font-size:11px}.qaGroupSave span{font-size:9px;color:#6d7d90}.qaGroupSave button{min-height:40px;border:0;border-radius:10px;background:#1769df;color:#fff;padding:0 14px;font-size:10px;font-weight:950}.qaGroupSave button:disabled{opacity:.5}
     .qaLoading,.qaMessage{margin:10px 0;padding:13px;border-radius:12px;background:#f4f8fc;border:1px solid #dce7f2;font-size:11px;font-weight:800}.qaMessage{position:sticky;bottom:78px;z-index:4;background:#fff7df;border-color:#edd18b}
     .qaSticky{position:fixed;left:0;right:0;bottom:0;z-index:20;background:rgba(255,255,255,.97);border-top:1px solid #dce5ef;padding:10px max(12px,calc((100vw - 900px)/2));display:flex;align-items:center;justify-content:space-between;gap:12px;backdrop-filter:blur(8px)}.qaSticky div{font-size:11px;color:#6d7d90}.qaSticky div b{font-size:16px;color:#10213a}.qaSticky button{min-height:48px;min-width:180px;border:0;border-radius:12px;background:#1769df;color:#fff;font-weight:950;font-size:12px}.qaSticky button:disabled{opacity:.55}
     .qaGroup header .qaFacility{font-size:18px;line-height:1.3;color:#142d50}.qaGroup header .qaSessionLine{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:6px 0}.qaSessionLine strong{border-radius:8px;background:#1565ce;color:white;padding:4px 9px;font-size:13px}.qaGroup header .qaSessionLine span,.qaGroup header .qaSessionDate{font-size:12px;color:#476078}.qaSelectors>*{min-width:0}.qaTop h1{font-size:23px}
     @media(max-width:620px){.qaRoot{padding:8px 8px 92px}.qaTop{padding:11px}.qaSelectors{grid-template-columns:1fr 1fr}.qaSelectors select:last-child{grid-column:1/-1}.qaGroup{border-radius:14px}.qaStudent{align-items:flex-start}.qaStatuses,.qaStudentTools{flex-basis:100%}.qaGroupSave{align-items:stretch;flex-direction:column}.qaGroupSave button{width:100%;min-height:44px}.qaSticky{padding:9px 10px}.qaSticky button{flex:1;min-width:0}}
   `}</style>
 </main>
}
