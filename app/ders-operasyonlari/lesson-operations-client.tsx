"use client";
import {recall,remember,forget} from "@/app/components/telafi-resume";
import {checkExistingCancellations} from "./actions";
import Desk from "../telafi-yonetimi/desk";

import { Dispatch,FirstDesk } from "./dispatch";
import { openCurrentWhatsapp } from "@/lib/messaging/current-recipient";
import { compatibleMakeupGroups } from "@/lib/lesson-operations/course";
import { participationDays, participationWeekday } from "@/lib/lesson-operations/participation";
import type { CancellationOutcome } from "@/lib/lesson-operations/outcomes";
import { useEffect, useMemo, useRef, useState } from "react";
import {verifyCancellationMessage,recordCancellationMessageOpened,confirmCancellationMessageSent} from "./message-status";
import { refreshClosureDrafts, applyLessonCancellation, startingCancellationMessages, type StartingCancellationMessage, type PreparedCancellationMessage } from "./actions";

type Branch = { id: string; name: string };
type Group = { id: string; name: string; branch_id: string | null; course_type?: string | null };
type Schedule = {
  id: string;
  group_id: string | null;
  branch_id?: string | null;
  weekday: number | null;
  start_time: string | null;
  end_time: string | null;
  is_active?: boolean | null;
};

type Props = {
 actor?:string;
  branches: Branch[];
  groups: Group[];
  schedules: Schedule[];
  memberCounts: Record<string, number>;
  initialCancellation?: { date: string; branchId: string; schedules: Record<string, string> };
  participation: { students: {id: string; name: string}[]; memberships: {student_id: string; group_id: string}[]; enrollments: any[]; plans: any[] };
};

type CustomTarget = {date: string; scheduleId: string; start?: string; end?: string};
const newSession = "one_off";

function scheduleWarning(target: CustomTarget, members: {id: string}[], schedules: Schedule[], participation: Props["participation"]) {
  if (!target.date || !target.scheduleId || !members.length) return "";
  const day = participationWeekday(new Date(target.date + "T12:00:00Z").getUTCDay());
  const slot = schedules.find(s => s.id === target.scheduleId);
  const start = (target.scheduleId === newSession ? target.start : slot?.start_time)?.slice(0,5);
  const end = (target.scheduleId === newSession ? target.end : slot?.end_time)?.slice(0,5);
  if (!start || !end || end <= start) return "";
  const overlaps = new Set(schedules.filter(s => s.is_active !== false && s.group_id &&
    participationWeekday(s.weekday) === day && s.start_time && s.end_time &&
    s.start_time.slice(0,5) < end && start < s.end_time.slice(0,5)).map(s => s.group_id));
  const ids = new Set(members.map(m => m.id));
  const conflicts = new Set<string>();
  for (const e of participation.enrollments) {
    if (!ids.has(e.student_id) || !overlaps.has(e.group_id) || e.start_date > target.date ||
        (e.planned_end_date && e.planned_end_date < target.date) ||
        (e.start_confirmation_required && !e.actual_started_at) || e.actual_started_at?.slice(0,10) > target.date) continue;
    const plan = participation.plans.find(p => p.enrollment_id === e.id && p.student_id === e.student_id && p.group_id === e.group_id);
    if (participationDays(plan?.selected_weekdays, e.lesson_weekdays, [day]).includes(day)) conflicts.add(e.student_id);
  }
  return conflicts.size ? conflicts.size + " kursiyerin normal ders programıyla saat çakışması olabilir. Başka bir gün veya saat seçebilirsiniz." : "";
}


type Mode = "append_end" | "custom" | "reserve";

const DAY_NAMES: Record<number, string> = {
  1: "Pazartesi",
  2: "Salı",
  3: "Çarşamba",
  4: "Perşembe",
  5: "Cuma",
  6: "Cumartesi",
  7: "Pazar",
};

function formatDate(value?: string | null) {
  if (!value) return "—";
  const [y, m, d] = value.split("-");
  return y && m && d ? `${d}.${m}.${y}` : value;
}

export default function LessonOperationsClient({ actor="",branches, groups, schedules, memberCounts: totalMemberCounts, participation, initialCancellation }: Props) {
  const [startingMessages, setStartingMessages] = useState<StartingCancellationMessage[]>([]);
  const [startingStatus, setStartingStatus] = useState("");
  const [startingPrepared, setStartingPrepared] = useState(false);
  const [preparingStarting, setPreparingStarting] = useState(false);
  const initialSchedules = initialCancellation?.schedules || {};
  const initialGroups = Object.keys(initialSchedules);
  const [branchId, setBranchId] = useState(initialCancellation?.branchId || "");
  const [groupId, setGroupId] = useState(initialGroups.length === 1 ? initialGroups[0] : "");
  const [groupIds, setGroupIds] = useState<string[]>(initialGroups.length > 1 ? initialGroups : []);
  const [sourceSchedules, setSourceSchedules] = useState<Record<string, string>>(initialSchedules);
  const [scheduleId, setScheduleId] = useState(initialSchedules[initialGroups[0]] || "");
  const [cancelledDate, setCancelledDate] = useState(initialCancellation?.date || "");
  const [reason, setReason] = useState("Havuz / tesis kaynaklı kapanış");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<Mode>("append_end");
  const [customTargets, setCustomTargets] = useState<Record<string, CustomTarget>>({});
  const [extraLessons,setExtraLessons]=useState<{key:string;groupId:string;cancelledDate:string;scheduleId:string;customDate:string;customScheduleId:string}[]>([]);
  const operationLock=useRef(false);
  const completedOperations = useRef(new Map<string, Awaited<ReturnType<typeof applyLessonCancellation>>>());
  const nextExtraLesson = useRef(0);
  const [prepareMessages, setPrepareMessages] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState("");
  const [outcomes, setOutcomes] = useState<CancellationOutcome[]>([]);
  const [messageFeedback, setMessageFeedback] = useState("");
  const [messageFilter, setMessageFilter] = useState<"all" | "pending" | "sent" | "missing">("all");
  const [preparedMessages, setPreparedMessages] = useState<PreparedCancellationMessage[]>([]);
  const [sentMessageKeys,setSentMessageKeys]=useState<string[]>([]);
  const [confirmingMessage,setConfirmingMessage]=useState<string|null>(null);
  const confirmationLock=useRef(false);
  async function confirmSent(item:PreparedCancellationMessage){
    if(confirmationLock.current)return;
    if(!window.confirm(`${item.studentName} için WhatsApp mesajını gönderdiniz mi? Onayınız gönderim kaydı olarak saklanır.`))return;
    confirmationLock.current=true;
    const key=item.studentId+item.message;setConfirmingMessage(key);
    try{const response=await confirmCancellationMessageSent({studentId:item.studentId,message:item.message});
      if(response.ok)setSentMessageKeys(keys=>keys.includes(key)?keys:[...keys,key]);
      setMessageFeedback(`${item.studentName}: ${response.message}`);return response.ok;
    }catch{setMessageFeedback(`${item.studentName}: Gönderim durumu kaydedilemedi. Tekrar deneyin.`);}
    finally{confirmationLock.current=false;setConfirmingMessage(null);}
  }
  const [queueIndex, setQueueIndex] = useState(0);
  const [openedStudentIds, setOpenedStudentIds] = useState<string[]>([]);

  const visibleGroups = useMemo(
    () => groups.filter((group) => !branchId || group.branch_id === branchId),
    [groups, branchId]
  );

  const groupSchedules = useMemo(
    () => schedules.filter((schedule) => schedule.group_id === groupId),
    [schedules, groupId]
  );

  const selectedGroup = groups.find((group) => group.id === groupId) || null;
  const selectedSchedule = groupSchedules.find((schedule) => schedule.id === scheduleId) || null;
  const selectedIds = groupIds.length ? groupIds : groupId ? [groupId] : [];
  const multiple = selectedIds.length > 1;
  const participatingStudents = useMemo(() => {
    const members: Record<string, {id: string; name: string}[]> = {};
    if (!cancelledDate) return members;
    const day = new Date(`${cancelledDate}T12:00:00Z`).getUTCDay() || 7;
    const seen = new Set<string>();
    for (const member of participation.memberships) {
      const key = `${member.group_id}:${member.student_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const enrollment = participation.enrollments.filter(e => e.student_id === member.student_id && e.group_id === member.group_id && e.start_date && e.start_date <= cancelledDate && (!e.start_confirmation_required || e.actual_started_at) && (!e.actual_started_at || e.actual_started_at.slice(0,10) <= cancelledDate)).sort((a,b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
      if (!enrollment) continue;
      const plan = participation.plans.find(p => p.student_id === member.student_id && p.enrollment_id === enrollment.id && p.group_id === member.group_id);
      const normalEnd=plan?.normal_planned_end_date||enrollment.planned_end_date;
      if(normalEnd&&cancelledDate>normalEnd)continue;
      const sessions = schedules.filter(s => s.group_id === member.group_id);
      if (sessions.some(s => participationWeekday(s.weekday) === day) && participationDays(plan?.selected_weekdays, enrollment.lesson_weekdays, sessions.map(s => s.weekday)).includes(day)) (members[member.group_id] ||= []).push({id: member.student_id, name: participation.students.find(s => s.id === member.student_id)?.name || "İsmi bulunamayan kursiyer"});
    }
    for (const list of Object.values(members)) list.sort((a,b) => a.name.localeCompare(b.name, "tr"));
    return members;
  }, [cancelledDate, participation, schedules]);
  const memberCounts = Object.fromEntries(Object.entries(participatingStudents).map(([id,list]) => [id,list.length]));
  const memberCount = selectedIds.reduce((sum, id) => sum + (memberCounts[id] || 0), 0);
  const dateWeekday = cancelledDate ? (new Date(`${cancelledDate}T12:00:00Z`).getUTCDay() || 7) : 0;
  const slots = schedules.filter(s=>dateWeekday && participationWeekday(s.weekday)===dateWeekday &&
    s.start_time && visibleGroups.some(g=>g.id===s.group_id));
  const times = Array.from(new Set(slots.map(s=>String(s.start_time).slice(0,5)))).sort();
  function selectTime(time:string){
    const matching=slots.filter(s=>String(s.start_time).slice(0,5)===time);
    const ids=Array.from(new Set(matching.map(s=>s.group_id).filter((id):id is string=>!!id)));
    const chosen:Record<string,string>={};
    for(const id of ids){
      const candidates=matching.filter(s=>s.group_id===id);
      if(candidates.length===1)chosen[id]=candidates[0].id;
    }
    setGroupIds(ids);setGroupId(ids[0]||"");setSourceSchedules(chosen);
    setScheduleId(chosen[ids[0]]||"");setCustomTargets({});
  }
  const startingGroupKey = [...selectedIds].sort().join(",");
  useEffect(() => {
    let cancelled = false;
    setStartingMessages([]); setStartingPrepared(false); setStartingStatus("");
    if (!cancelledDate || !startingGroupKey) return;
    setStartingStatus("Başlaması planlanan kursiyerler kontrol ediliyor…");
    void startingCancellationMessages({date:cancelledDate,groupIds:startingGroupKey.split(","),reason}).then((response) => {
      if (cancelled) return;
      setStartingMessages(response.messages);
      setStartingStatus(response.ok ? "" : `Başlangıç kontrolü yapılamadı: ${response.message}`);
    }).catch(() => {if (!cancelled) setStartingStatus("Başlangıç kontrolünde bağlantı hatası oluştu.");});
    return () => {cancelled = true;};
  }, [cancelledDate, startingGroupKey, reason]);

  async function prepareStarting() {
    setPreparingStarting(true);
    try {
      const response = await startingCancellationMessages({date:cancelledDate,groupIds:selectedIds,reason,prepare:true});
      setStartingStatus(response.message);
      setStartingMessages(response.messages);
      setStartingPrepared(response.ok);
    } catch {setStartingStatus("Mesajlar hazırlanamadı. Tekrar deneyin.");}
    finally {setPreparingStarting(false);}
  }

  function sourceFor(id: string) {
    return schedules.find((s) => s.group_id === id && s.id === (multiple ? sourceSchedules[id] : scheduleId) && participationWeekday(s.weekday) === dateWeekday)
      || (multiple ? schedules.filter((s) => s.group_id === id && participationWeekday(s.weekday) === dateWeekday).length === 1
        ? schedules.find((s) => s.group_id === id && participationWeekday(s.weekday) === dateWeekday) : undefined : undefined);
  }

  const [draftStatus,setDraftStatus]=useState("");
  async function updateDrafts(readOnly=false){
    if(operationLock.current||confirmationLock.current)return;
    const sessions=selectedIds.map(id=>sourceFor(id)?.id||"");
    if(!cancelledDate||!sessions.length||sessions.some(id=>!id)){setDraftStatus("Tarih, grup ve seans seçin.");return;}
    if(!readOnly&&!window.confirm(formatDate(cancelledDate)+" için seçili seansların açılmamış mesajları güncellensin mi? Ders ve telafi kayıtları değişmez."))return;
    operationLock.current=true;
    setSubmitting(true);
    setDraftStatus("Mesajlar kontrol ediliyor…");
    try{
      const response=await refreshClosureDrafts(cancelledDate,sessions,reason,readOnly);
      setSentMessageKeys(response.messages.filter(m=>m.sent).map(m=>m.studentId+m.message));
      setOpenedStudentIds(response.messages.filter(m=>m.opened).map(m=>m.studentId+m.message));
      setPreparedMessages(response.messages);
      setQueueIndex(0);
      setMessageFilter("all");
      setMessageFeedback("");
      setDraftStatus(response.messages.length+" güncel mesaj listelendi. "+(response.blocked?response.blocked+" mesaj açıktı veya güncellenemedi. Geçmişten kontrol edin. ":"")+"İptal tekrarlanmadı.");
      if(!readOnly&&startingMessages.length)await prepareStarting();
      if(response.messages.length) document.getElementById("iptal-mesajlari")?.scrollIntoView({behavior:"smooth"});
    }catch{setDraftStatus("Güncelleme doğrulanamadı. İşlem geçmişini kontrol edin.");}
    finally{operationLock.current=false;setSubmitting(false);}
  }

  useEffect(()=>{
    if(!multiple&&groupId&&cancelledDate){
      const options=schedules.filter(s=>s.group_id===groupId&&participationWeekday(s.weekday)===dateWeekday);
      if(options.length===1)setScheduleId(options[0].id);
    }
  },[groupId,multiple,cancelledDate,dateWeekday,schedules]);
  useEffect(()=>{setPreparedMessages([]);setMessageFeedback("");setDraftStatus("");setResult("");setOutcomes([])},[startingGroupKey,cancelledDate,branchId,scheduleId,sourceSchedules]);
  function scheduleText(schedule?: Schedule | null) {
    if (!schedule) return "—";
    return `${DAY_NAMES[participationWeekday(schedule.weekday)] || "Ders"} · ${String(schedule.start_time || "").slice(0, 5)}-${String(schedule.end_time || "").slice(0, 5)}`;
  }

  function compatibleTarget(sourceId: string, targetId: string | null) {
    const source = groups.find(g => g.id === sourceId);
    const target = groups.find(g => g.id === targetId);
    return compatibleMakeupGroups(source, target);
  }

  const existingKey=cancelledDate&&selectedIds.length&&selectedIds.every(id=>sourceFor(id))?JSON.stringify(selectedIds.map(id=>({scheduleId:sourceFor(id)!.id,cancelledDate}))):'';
  const [verified,setVerified]=useState({key:'',count:0});
  const [allowNew,setAllowNew]=useState(false);
  const existingCount=existingKey&&verified.key===existingKey?verified.count:null;
  const [resumeReady,setResumeReady]=useState(false);
  const [resumeNote,setResumeNote]=useState("");
  useEffect(()=>{
    setResumeReady(true);
    if(!actor||new URLSearchParams(location.search).has("studentIds"))return;
    const d=recall(actor,"cancel");
    if(!d||new URL(d.href,location.origin).search!==location.search||!Array.isArray(d.groupIds)||!Array.isArray(d.extraLessons))return;
    if(!branches.some(b=>b.id===d.branchId)||![...d.groupIds,d.groupId,...d.extraLessons.map((r:any)=>r.groupId)].filter(Boolean).every(id=>groups.some(g=>g.id===id&&g.branch_id===d.branchId))){
      setResumeNote("Kaydedilen grup değişmiş. Şube ve grubu yeniden seçin.");return
    }
    setBranchId(d.branchId);setGroupId(d.groupId);setGroupIds(d.groupIds);setScheduleId(d.scheduleId);setSourceSchedules(d.sourceSchedules);
    setCancelledDate(d.cancelledDate);setMode(d.mode);setCustomTargets(d.customTargets);setExtraLessons(d.extraLessons);
    nextExtraLesson.current=Math.max(0,...d.extraLessons.map((r:any)=>Number(r.key)||0));setPrepareMessages(d.prepareMessages);
    setResumeNote("Önceki seçimler geri yüklendi. İptal gerekçesini, açıklamayı ve öğrenci listesini yeniden kontrol edin.");
  },[actor]);
  useEffect(()=>{
    if(!resumeReady||!actor||submitting||!branchId||!cancelledDate)return;
    if(outcomes.length||preparedMessages.length){forget(actor,"cancel");return}
    if(!remember(actor,"cancel","/ders-operasyonlari"+location.search,{branchId,groupId,groupIds,scheduleId,sourceSchedules,cancelledDate,mode,customTargets,extraLessons,prepareMessages}))setResumeNote("Bu cihazda taslak saklanamadı.");
  },[actor,resumeReady,branchId,groupId,groupIds,scheduleId,sourceSchedules,cancelledDate,mode,customTargets,extraLessons,prepareMessages,submitting,outcomes.length,preparedMessages.length]);
  const recorded=existingCount!==null&&existingCount>0;
  const recordedUrl='/telafi-yonetimi?'+new URLSearchParams({sube:branchId,iptal:cancelledDate,gruplar:startingGroupKey}).toString();
  useEffect(()=>{
    setAllowNew(false);setVerified({key:'',count:0});
    if(!existingKey)return;
    let stale=false;
    const timer=setTimeout(()=>{void checkExistingCancellations(JSON.parse(existingKey)).then(count=>{if(!stale)setVerified({key:existingKey,count})}).catch(()=>{if(!stale)setVerified({key:existingKey,count:-1})})},220);
    return()=>{stale=true;clearTimeout(timer)};
  },[existingKey,outcomes.length]);
  async function submitOperation() {
    if(operationLock.current)return;
    if (!selectedIds.length || !cancelledDate || !reason.trim() || selectedIds.some((id) => !sourceFor(id))) {
      setResult("Grup, tarih ve gerekçe seçin; her grup için iptal tarihinin gününe uygun seansı seçin.");
      return;
    }

    const jobs = [
      ...selectedIds.map(id=>({groupId:id,scheduleId:sourceFor(id)!.id,cancelledDate,customDate:customTargets[id]?.date||null,customScheduleId:customTargets[id]?.scheduleId||null,oneOff:customTargets[id]?.scheduleId===newSession?{start:customTargets[id]?.start||"",end:customTargets[id]?.end||""}:undefined})),
      ...extraLessons.map(row=>({...row,oneOff:undefined})),
    ];
    const keys=new Set<string>(),targets=new Set<string>();
    for(const job of jobs){
      const source=schedules.find(s=>s.id===job.scheduleId&&s.group_id===job.groupId&&s.is_active!==false);
      const key=`${job.groupId}:${job.scheduleId}:${job.cancelledDate}`;
      if(!source||!job.cancelledDate||participationWeekday(source.weekday)!==(new Date(`${job.cancelledDate}T12:00:00Z`).getUTCDay()||7)||keys.has(key)){
        setResult("Her telafi için farklı bir iptal dersi ve o güne uygun kaynak seans seçin. Aynı iptal dersini iki kez ekleyemezsiniz.");return;
      }
      keys.add(key);
      if(mode==="custom"){
        const target=schedules.find(s=>s.id===job.customScheduleId&&s.is_active!==false&&compatibleTarget(job.groupId,s.group_id));
        if(job.oneOff){
          if(!job.customDate || job.customDate<=job.cancelledDate || !job.oneOff.start || !job.oneOff.end || job.oneOff.start>=job.oneOff.end){
            setResult("Tek seferlik telafi için iptalden sonraki tarihi ve geçerli başlangıç / bitiş saatini girin.");return;
          }
          continue;
        }
        const targetKey=`${job.groupId}:${job.customDate}:${job.customScheduleId}`;
        if(!target||!job.customDate||job.customDate<=job.cancelledDate||participationWeekday(target.weekday)!==(new Date(`${job.customDate}T12:00:00Z`).getUTCDay()||7)||targets.has(targetKey)){
          setResult("Her iptal dersi için ayrı, uygun bir telafi tarihi ve seansı seçin. Aynı telafi seansı iki kez eklenemez.");return;
        }
        targets.add(targetKey);
      }
    }

    if(jobs.every(job=>completedOperations.current.has(JSON.stringify({...job,mode})))){
      setResult("İptal zaten kayıtlı. Gerekçeyi değiştirdiyseniz “Bekleyen mesajları güncelle” düğmesine basın.");return;
    }

    operationLock.current=true;setSubmitting(true);
    try{
      const existing=await checkExistingCancellations(jobs.map(({scheduleId,cancelledDate})=>({scheduleId,cancelledDate})));
      if(existing<0){setResult("Mevcut işlemler doğrulanamadı. İptal uygulanmadı.");return}
      if(existing&&!window.confirm(existing+" hak önceden işlendi. Sadece listeyi görmek için İptal’e dokunun. Yeni uygun kayıtları da işlemek istiyor musunuz?")){
       setResult("İptal tekrarlanmadı. Öğrenci listesini açabilirsiniz.");return
      }
    }catch{setResult("Bağlantı kurulamadı. İptal uygulanmadı.");return}
    finally{operationLock.current=false;setSubmitting(false)}
    const warnings = mode === "custom" ? selectedIds.map(id => {
      const warning = scheduleWarning(customTargets[id] || {date:"",scheduleId:""}, participatingStudents[id] || [], schedules, participation);
      return warning ? (groups.find(g => g.id === id)?.name || "Grup") + " · " + warning : "";
    }).filter(Boolean) : [];
    const modeText =
      mode === "append_end"
        ? "telafileri kayıt sonuna ekleyip bitiş tarihlerini güncellemek"
        : mode === "custom"
          ? "telafileri seçilen özel tarih/seansa planlamak"
          : "telafi haklarını saklı tutup daha sonra planlamak";

    if (!window.confirm(`${warnings.length ? warnings.join("\n") + "\n\n" : ""}${jobs.map(job=>`${groups.find(g=>g.id===job.groupId)?.name} · ${formatDate(job.cancelledDate)} · ${scheduleText(schedules.find(s=>s.id===job.scheduleId))}${mode==="custom"?` → ${formatDate(job.customDate)} · ${(job.oneOff ? `${job.oneOff.start}–${job.oneOff.end} · Tek seferlik telafi` : scheduleText(schedules.find(s=>s.id===job.customScheduleId)))}`:""}`).join("\n")}\n\n${jobs.length} iptal dersi için ${modeText} istiyorsunuz. Devam edilsin mi?`)) {
      return;
    }

    operationLock.current=true;
    setSubmitting(true);
    setResult("Ders iptali ve telafi işlemleri uygulanıyor…");
    setOutcomes([]);
    setPreparedMessages([]);

    setMessageFeedback("");
    setMessageFilter("all");
    setQueueIndex(0);

    try {
      const messages: PreparedCancellationMessage[] = [];
      const results: string[] = [];
      const operationOutcomes: CancellationOutcome[] = [];
      for (const job of jobs) {
        const id=job.groupId;
        setResult([...results, `${results.length + 1}/${jobs.length} · ${groups.find(group => group.id === id)?.name || ""} işleniyor…`].join("\n"));
        const operationKey = JSON.stringify({...job, mode});
        const response = completedOperations.current.get(operationKey) ?? await applyLessonCancellation({
          groupId: id,
          scheduleId: job.scheduleId,
          cancelledDate:job.cancelledDate, reason, description,
          compensationMode: mode,
          customDate: mode === "custom" ? job.customDate : null,
          customScheduleId: mode === "custom" ? job.customScheduleId : null,
          oneOff: mode === "custom" ? job.oneOff : undefined,
          prepareMessages,
        }).catch(() => ({
          ok: false as const, message: "Sunucu yanıtı alınamadı. İşlem geçmişinden bu seansı kontrol edin.",
          preparedMessages: [], outcomes: [],
        }));
        if (response.ok) completedOperations.current.set(operationKey, response);
        results.push(`${formatDate(job.cancelledDate)} · ${groups.find((g) => g.id === id)?.name}: ${response.message}`);
        for(const item of response.preparedMessages||[])if(!messages.some(m=>m.studentId===item.studentId&&m.message===item.message))messages.push(item);
        operationOutcomes.push(...("outcomes" in response ? response.outcomes || [] : []));
        setOutcomes([...operationOutcomes]);
        setResult(results.join("\n"));
        setPreparedMessages([...messages]);

      }
    } catch (error) {
      console.error(error);
      setResult(previous => previous + "\nDers operasyonu sırasında bağlantı hatası oluştu.");
    } finally {
      operationLock.current=false;
      setSubmitting(false);
    }
  }

  async function openNextWhatsapp() {
    const sendable = preparedMessages.filter((item) => Boolean(item.recipient) && !sentMessageKeys.includes(item.studentId+item.message));
    if (!sendable.length) {
      setMessageFeedback("Gönderim bekleyen, telefon numarası kayıtlı mesaj kalmadı.");
      return;
    }

    const safeIndex = queueIndex >= sendable.length ? 0 : queueIndex;
    const current = sendable[safeIndex];
    if (!current.recipient) return;

    if (await openWhatsapp(current)) setQueueIndex(safeIndex + 1 >= sendable.length ? 0 : safeIndex + 1);
  }

  async function openWhatsapp(item: PreparedCancellationMessage) {
    if (operationLock.current || sentMessageKeys.includes(item.studentId + item.message)) return;
    if (!window.confirm(`${item.studentName} · ${item.recipient}\n\n${item.message}\n\nBu mesaj WhatsApp’ta açılsın mı?`)) return;
    try {
    const recipient = await openCurrentWhatsapp(item.studentId,item.recipient,item.message, { rejectChangedRecipient: true, verify: async () => {
      const check = await verifyCancellationMessage({ studentId: item.studentId, message: item.message });
      if (!check.ok) throw new Error(check.message);
    } });
    setPreparedMessages(items=>items.map(row=>row.studentId===item.studentId&&row.message===item.message?{...row,recipient}:row));
    const key = item.studentId + item.message;
    setOpenedStudentIds(ids => ids.includes(key) ? ids : [...ids, key]);
    setMessageFeedback(`${item.studentName}: WhatsApp açma isteği oluşturuldu. Gönderimi daha sonra Sohbet kontrolü bölümünde onaylayabilirsiniz.`);
    void recordCancellationMessageOpened({studentId:item.studentId,message:item.message}).then(response => {
      if (!response.ok) setMessageFeedback(`${item.studentName}: WhatsApp açma durumu kaydedilemedi. Gönderim yaptıysanız ayrıca onaylayabilirsiniz.`);
    }).catch(() => setMessageFeedback(`${item.studentName}: Bağlantı nedeniyle açılma durumu kaydedilemedi.`));
    return true;
    } catch(error) {setMessageFeedback(error instanceof Error?error.message:"Güncel telefon doğrulanamadı.");
      return false;
    }
  }

  const alreadyCount = outcomes.filter(item => item.status === "already").length;
  const skippedOutcomes = outcomes.filter(item => item.status === "skipped");
  const processedOutcomes = outcomes.filter(item => item.status === "processed");
  const warningCount = outcomes.filter(item => item.warning).length;
  const sentCount = preparedMessages.filter(item => sentMessageKeys.includes(item.studentId + item.message)).length;
  const pendingCount = preparedMessages.filter(item => item.recipient && !sentMessageKeys.includes(item.studentId+item.message)).length;
  const missingPhoneCount = preparedMessages.filter(item => !item.recipient).length;
  const visibleMessages = preparedMessages.filter(item => messageFilter === "all" || (messageFilter === "sent" ? sentMessageKeys.includes(item.studentId+item.message) : messageFilter === "missing" ? !item.recipient : Boolean(item.recipient) && !sentMessageKeys.includes(item.studentId+item.message)));

  return (
    <div className="lessonOpsShell">
      <Desk active="iptal" planHref={cancelledDate&&branchId&&startingGroupKey?recordedUrl+"#planla":undefined} locked={submitting}/><div className="tfHome"><h2>Yeni ders iptali</h2>{resumeNote&&<p role="status">{resumeNote}</p>}<p>İptal daha önce yapıldıysa tekrar kaydetmeyin. Mevcut haklar için Planla sekmesini açın.</p><a className="tfLine tfMint" href={"/ders-operasyonlari/gecmis?tarih="+cancelledDate}><span>Önceki işlemi aç<small>Öğrenci listesini ve mesajları iptali tekrarlamadan gör</small></span></a></div>














      <nav className="soSteps"><a href="#soGroups">01　Şube ve gruplar</a><a href="#soMethod">02　Telafi yöntemi</a><a href="#iptal-mesajlari">03　Mesajlar</a><a href="#ilk-ders">04　İlk dersler</a></nav>
      <section className="lessonOpsGrid" id="soGroups">
        <div className="lessonOpsCard">
          <h2>1 · İptal edilen ders</h2>
          <div className="fieldGrid">
            <label>
              <span>Şube / Havuz</span>
              <select
                value={branchId}
                disabled={submitting}
                onChange={(event) => {
                  setBranchId(event.target.value);
                  setExtraLessons([]);
                  setGroupId("");
                  setGroupIds([]);
                  setSourceSchedules({});
                  setScheduleId("");
                }}
              >
                <option value="">Şube seçin</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </label>

            <label>
              <span>İptal Tarihi</span>
              <input type="date" disabled={submitting} value={cancelledDate} onChange={(event) => {setCancelledDate(event.target.value); setGroupIds([]); setGroupId(""); setCustomTargets({}); setScheduleId(""); setSourceSchedules({});}} />
            </label>
            <div className="groupField">
              <span>Gruplar · birden fazla seçebilirsiniz</span>
              <select
                value={groupId}
                style={{ display: "none" }}
                aria-hidden="true"
                tabIndex={-1}
                disabled={!branchId}
                onChange={(event) => {
                  setGroupId(event.target.value);
                  setGroupIds(event.target.value ? [event.target.value] : []);
                  setScheduleId("");
                  setCustomTargets({});
                }}
              >
                <option value="">Grup seçin</option>
                {visibleGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name} · {cancelledDate ? `${memberCounts[group.id] || 0} programa uygun aday` : "Önce iptal tarihini seçin"}
                  </option>
                ))}
              </select>
              <div className="groupChoices">
                {branchId && times.map(time=><button key={time} type="button" disabled={submitting}
                  onClick={()=>selectTime(time)}>Yalnız {time} gruplarını seç</button>)}
                {times.length>1&&branchId&&<p>Bu gün birden fazla ders saati var. Tek saat iptal edilecekse yukarıdan o saati seçin.</p>}
                <button type="button" disabled={!branchId || submitting} onClick={() => {
                  const ids = visibleGroups.filter(g=>!dateWeekday||schedules.some(s=>s.group_id===g.id&&participationWeekday(s.weekday)===dateWeekday)).map(g=>g.id);
                  setGroupIds(selectedIds.length === ids.length && ids.every(id=>selectedIds.includes(id)) ? [] : ids);
                  setGroupId(selectedIds.length === ids.length && ids.every(id=>selectedIds.includes(id)) ? "" : ids[0] || "");
                  setScheduleId(""); setSourceSchedules({});

                }}>{dateWeekday?"Tüm saatlerdeki grupları seç / kaldır":"Tüm grupları seç / kaldır"}</button>
                {branchId && visibleGroups.map((group) => (
                  <div key={group.id}>
                  <label className="groupChoice">
                    <input aria-label={group.name} type="checkbox" disabled={submitting} checked={selectedIds.includes(group.id)} onChange={(event) => {
                      const ids = event.target.checked ? [...selectedIds, group.id] : selectedIds.filter((id) => id !== group.id);
                      setGroupIds(ids); setGroupId(ids[0] || ""); setScheduleId("");
                      if (!event.target.checked) setCustomTargets(previous => {
                        const remaining = {...previous};
                        delete remaining[group.id];
                        return remaining;
                      });
                    }} />
                    <span>{group.name}</span>
                  </label>
                  <details className="participantDetails" key={`${group.id}:${cancelledDate}`}>
                    <summary>{cancelledDate ? `${memberCounts[group.id] || 0} programa uygun aday` : "Önce iptal tarihini seçin"}<span> Listeyi aç / kapat</span></summary>
                    {(participatingStudents[group.id] || []).length ? <ol>{participatingStudents[group.id].map(student => <li key={student.id}>{student.name}</li>)}</ol> : <p>{cancelledDate ? "Seçilen gün katılacak kursiyer bulunmuyor." : "Kursiyerleri görmek için iptal tarihini seçin."}</p>}
                  </details>
                  </div>
                ))}
              </div>
            </div>

            {!multiple && <label>
              <span>İptal Edilen Seans</span>
              <select value={scheduleId} disabled={!groupId || submitting} onChange={(event) => setScheduleId(event.target.value)}>
                <option value="">Seans seçin</option>
                {groupSchedules.filter(s => !cancelledDate || participationWeekday(s.weekday) === dateWeekday).map((schedule) => (
                  <option key={schedule.id} value={schedule.id}>{scheduleText(schedule)}</option>
                ))}
              </select>
            </label>}

          </div>

          {multiple && <div className="sourcePreview">
            <strong>{selectedIds.length} grup seçili · {memberCount} programa uygun aday</strong>
            {selectedIds.map((id) => <label key={id}>
              <span>{groups.find((g) => g.id === id)?.name}</span>
              <select disabled={submitting || !cancelledDate} value={sourceFor(id)?.id || ""} onChange={(event) => setSourceSchedules((prev) => ({...prev, [id]: event.target.value}))}>
                <option value="">Tarihe uygun seans seçin</option>
                {schedules.filter((s) => s.group_id === id && participationWeekday(s.weekday) === dateWeekday).map((s) => <option key={s.id} value={s.id}>{scheduleText(s)}</option>)}
              </select>
            </label>)}
          </div>}

          <div className="fieldGrid">
            <label>
              <span>Gerekçe</span>
              <select disabled={submitting} value={reason} onChange={(event) => setReason(event.target.value)}>
                <option value="Havuz / tesis kaynaklı kapanış">Havuz / tesis kaynaklı kapanış</option>
                <option value="Hijyen tedbiri / tesis kararı">Hijyen tedbiri / tesis kararı</option>
                <option value="Olumsuz hava koşulları">Olumsuz hava koşulları</option>
                <option value="Teknik arıza">Teknik arıza</option>
                <option value="Resmî tatil">Resmî tatil</option>
                <option value="Yönetim kararı">Yönetim kararı</option>
                <option value="Diğer">Diğer</option>
              </select>
            </label>

            <label>
              <span>Açıklama / Operasyon Notu</span>
              <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="İsteğe bağlı açıklama" />
            </label>
          </div>

          {selectedGroup && selectedSchedule && (
            <div className="sourcePreview">
              <strong>{selectedGroup.name}</strong>
              <span>{scheduleText(selectedSchedule)}</span>
              <span>{memberCount} programa uygun aday · Mevcut telafiler ayrıca kontrol edilir.</span>
            </div>
          )}
{existingKey&&existingCount===null&&<p role="status">Önceki iptaller kontrol ediliyor…</p>}
{existingCount===-1&&<p role="alert">Önceki işlemler alınamadı. Bağlantıyı kontrol edin.</p>}
{recorded?<div className="tfPanel" role="status"><strong>Bu seçimde {existingCount} kayıt zaten işlendi.</strong>
<p>Yeni bir iptal oluşturmadan kayıtlı haklara tarih verin. Daha önce planlananlar için Planlı bölümünü kontrol edin.</p>
<a className="tfAction" href={recordedUrl+"#planla"}>Mevcut hakları aç ve planla →</a>
<a className="tfLine" href={'/ders-operasyonlari/gecmis?tarih='+cancelledDate}>İşlem dışı kalanları ve mesajları gör →</a>
<label><input type="checkbox" checked={allowNew} onChange={e=>setAllowNew(e.target.checked)}/> Yalnızca yeni uygun kayıtlar için iptal işlemini sürdür</label></div>:<a className="tfAction" href="#soMethod">Telafi yöntemine geç →</a>}        </div>

        <div className="lessonOpsCard">
          {startingMessages.length>0&&<a className="soJump" href="#ilk-ders">İlk ders · {startingMessages.length} kişi için ayrı mesaj ve başlangıç planla →</a>}

          <h2 id="soMethod">2 · Telafi yöntemi</h2>
          <div className="modeCards">
            <button type="button" className={mode === "append_end" ? "active" : ""} disabled={submitting} aria-pressed={mode === "append_end"} onClick={() => setMode("append_end")}>
              <strong>Kayıt sonuna otomatik ekle</strong>
              <span>Varsayılan. Öğrencinin mevcut telafili bitişinden sonraki ilk gerçek ders günü bulunur; aynı programda telafi oluşturulur.</span>
            </button>
            <button type="button" className={mode === "custom" ? "active" : ""} disabled={submitting} aria-pressed={mode === "custom"} onClick={() => setMode("custom")}>
              <strong>Farklı tarih / seans planla</strong>
              <span>Her grup için tarih seçin; aynı havuzdaki uygun Çocuk, Yetişkin veya Takım / Altyapı seansına telafi planlayın.</span>
            </button>
            <button type="button" className={mode === "reserve" ? "active" : ""} disabled={submitting} aria-pressed={mode === "reserve"} onClick={() => setMode("reserve")}>
              <strong>Hakkı saklı tut, sonra planla</strong>
              <span>Henüz tarih belli değilse iptal kaydedilir; veliye telafi hakkının saklı olduğu bildirilir.</span>
            </button>
          </div>

          {mode === "custom" && <div className="customTargets">
            {!selectedIds.length && <p>Telafi planlamak için önce grup seçin.</p>}
            {selectedIds.map(id => {
              const target = customTargets[id] || {date:"", scheduleId:""};
              const day = target.date ? new Date(`${target.date}T12:00:00Z`).getUTCDay() || 7 : 0;
              const options = schedules.filter(s => s.is_active !== false && compatibleTarget(id, s.group_id) && participationWeekday(s.weekday) === day);
              const warning = scheduleWarning(target, participatingStudents[id] || [], schedules, participation);
              return <fieldset key={id} className="customTarget">
                <legend>{groups.find(g => g.id === id)?.name}</legend>
                <div className="fieldGrid customFields">
                  <label><span>Telafi Tarihi</span><input type="date" value={target.date} disabled={submitting} onChange={event => setCustomTargets(prev => ({...prev,[id]:{date:event.target.value,scheduleId:""}}))} /></label>
                  <label><span>Telafi Grubu / Seansı</span><select value={target.scheduleId} disabled={submitting || !target.date} onChange={event => setCustomTargets(prev => ({...prev,[id]:{...target,scheduleId:event.target.value}}))}>
                    <option value="">Seans seçin</option>
                    <option value={newSession}>Tek seferlik telafi seansı oluştur</option>
                    {options.map(schedule => <option key={schedule.id} value={schedule.id}>{groups.find(g => g.id === schedule.group_id)?.name} · {scheduleText(schedule)}</option>)}
                  </select></label>
                </div>
                {target.scheduleId === newSession && <div className="fieldGrid customFields">
                  <label><span>Başlangıç saati</span><input type="time" value={target.start || ""} disabled={submitting} onChange={event => {
                    const start = event.target.value;
                    setCustomTargets(prev=>({...prev,[id]:{...target,start}}));
                  }}/></label>
                  <label><span>Bitiş saati</span><input type="time" value={target.end || ""} disabled={submitting} onChange={event => {
                    const end = event.target.value;
                    setCustomTargets(prev=>({...prev,[id]:{...target,end}}));
                  }}/></label>
                </div>}
                {warning && <div role="alert" className="startingWarning">
                  <strong>Telafi çakışması</strong>
                  <p>{warning}</p>
                  <button type="button" disabled={submitting} onClick={event => {
                    const date = event.currentTarget.closest("fieldset")?.querySelector<HTMLInputElement>('input[type="date"]');
                    setCustomTargets(prev => ({...prev, [id]: {date: "", scheduleId: ""}}));
                    date?.focus();
                  }}>Başka gün seç</button>
                </div>}
                {target.date && !options.length && target.scheduleId !== newSession && <p role="status">Bu tarihte uygun seans yok. Tek seferlik telafi seansı oluşturabilirsiniz.</p>}
              </fieldset>;
            })}
          </div>}

          <section className="customTargets" aria-label="Ek telafi dersleri">
            <h3>Birden fazla telafi dersi</h3>
            <p>Her satırı ayrı bir iptal dersiyle eşleştirin. Aynı gün arka arkaya iki farklı seans veya farklı günler seçebilirsiniz.</p>
            {extraLessons.map((row,index)=>{
              const sourceDay=row.cancelledDate?(new Date(`${row.cancelledDate}T12:00:00Z`).getUTCDay()||7):0;
              const targetDay=row.customDate?(new Date(`${row.customDate}T12:00:00Z`).getUTCDay()||7):0;
              const update=(changes:Partial<typeof row>)=>setExtraLessons(rows=>rows.map(item=>item.key===row.key?{...item,...changes}:item));
              return <fieldset key={row.key} className="customTarget" disabled={submitting}>
                <legend>Ek telafi dersi {index+1}</legend>
                <div className="fieldGrid customFields">
                  <label><span>Kaynak grup</span><select value={row.groupId} onChange={event=>update({groupId:event.target.value,scheduleId:"",customScheduleId:""})}><option value="">Grup seçin</option>{visibleGroups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
                  <label><span>İptal edilen dersin tarihi</span><input type="date" value={row.cancelledDate} onChange={event=>update({cancelledDate:event.target.value,scheduleId:""})}/></label>
                  <label><span>İptal edilen seans</span><select value={row.scheduleId} onChange={event=>update({scheduleId:event.target.value})}><option value="">Seans seçin</option>{schedules.filter(s=>s.group_id===row.groupId&&s.is_active!==false&&participationWeekday(s.weekday)===sourceDay).map(s=><option key={s.id} value={s.id}>{scheduleText(s)}</option>)}</select></label>
                  {mode==="custom"&&<><label><span>Telafi tarihi</span><input type="date" value={row.customDate} onChange={event=>update({customDate:event.target.value,customScheduleId:""})}/></label>
                  <label><span>Telafi grubu / seansı</span><select value={row.customScheduleId} onChange={event=>update({customScheduleId:event.target.value})}><option value="">Seans seçin</option>{schedules.filter(s=>s.is_active!==false&&compatibleTarget(row.groupId,s.group_id)&&participationWeekday(s.weekday)===targetDay).map(s=><option key={s.id} value={s.id}>{groups.find(g=>g.id===s.group_id)?.name} · {scheduleText(s)}</option>)}</select></label></>}
                </div>
                <button type="button" onClick={()=>setExtraLessons(rows=>rows.filter(item=>item.key!==row.key))}>Bu satırı kaldır</button>
              </fieldset>;
            })}
            <button type="button" className="addMakeupButton" disabled={submitting || extraLessons.length >= 11} onClick={() => {
              const key = String(++nextExtraLesson.current);
              setExtraLessons(rows => [...rows, {key, groupId: selectedIds.length === 1 ? selectedIds[0] : "", cancelledDate: "", scheduleId: "", customDate: "", customScheduleId: ""}]);
            }}><span aria-hidden="true">+</span> Telafi Dersi Ekle</button>
          </section>

          <label className="checkRow">
            <input type="checkbox" checked={prepareMessages} onChange={(event) => setPrepareMessages(event.target.checked)} />
            <div>
              <strong>Velilere iptal + telafi WhatsApp mesajı hazırla</strong>
              <span>Mesaj önce ders iptalini söyler; ardından gerçek telafi durumunu ve normal/güncellenen bitiş tarihlerini gösterir.</span>
            </div>
          </label>

          <div className="ruleBox">
            <strong>Sistem kuralı</strong>
            <p>
              İptal edilen tesis kaynaklı ders için normal paket hakkı düşürülmez. Kayıt sonuna ekleme seçilirse
              <b> Normal planlanan bitiş tarihi</b> değişmeden saklanır; <b>Telafi sonrası güncellenen bitiş tarihi</b>
              gerçek sonraki ders gününe taşınır. Oluşturulan telafi, o tarihte Yoklama ekranında <b>TELAFİ DERSİ</b> olarak görünür.
            </p>
          </div>

          <button type="button" className="applyButton" disabled={submitting} onClick={()=>void updateDrafts(true)}>Kayıtlı mesajları aç · İptali tekrarlama</button>
          <button type="button" className="soJump" disabled={submitting} onClick={()=>void updateDrafts()}>Bekleyen mesajları güncelle</button>
          <p role="status">{draftStatus||"Gerekçeyi değiştirdiğinizde yalnızca mesajları güncelleyin. İptali tekrar uygulamanız gerekmez."}</p>
<div className="tfPanel"><strong>İşlem özeti · {selectedIds.length} grup</strong><small>{recorded?existingCount+' kayıt işlendi':memberCount+' uygun aday'} · {cancelledDate?formatDate(cancelledDate):'Tarih seçin'} · {reason}</small>
 {selectedIds.map(id=><small key={id}>{groups.find(g=>g.id===id)?.name} · {scheduleText(sourceFor(id))}</small>)}
 {mode==='custom'&&selectedIds.map(id=>{const target=customTargets[id];return <p key={id}><b>{groups.find(g=>g.id===id)?.name}</b><br/>Yeni ders · {target?.date?formatDate(target.date):'Tarih seçin'} · {target?.scheduleId===newSession?(target.start||'Başlangıç')+'–'+(target.end||'Bitiş'):scheduleText(schedules.find(s=>s.id===target?.scheduleId))}</p>})}
 {extraLessons.map(r=><p key={r.key}>Ek ders · {formatDate(r.cancelledDate)} → {formatDate(r.customDate)} · {scheduleText(schedules.find(s=>s.id===r.customScheduleId))}</p>)}
 <p>{mode==='append_end'?'Dönem sonuna ekle':mode==='custom'?'Tarih ve seans belirle':'Hakkı sakla'}</p></div>          <button type="button" className="applyButton" aria-busy={submitting} disabled={submitting||!!existingKey&&(existingCount===null||recorded&&!allowNew)} onClick={() => void submitOperation()}>
            {submitting ? "İşlem uygulanıyor…" : recorded&&!allowNew?"İptal zaten kayıtlı":"Ders İptalini Uygula + Telafiyi İşle"}
          </button>

{result&&<div className="tfPanel"><a href={"/ders-operasyonlari/gecmis?tarih="+cancelledDate}>Öğrenci listesini tekrar aç</a><a href="#iptal-mesajlari">Gönderim sırasına geç</a></div>}          {recorded&&!allowNew&&<a className="tfAction" href={recordedUrl}>Kayıtlı hakları aç →</a>}
          {result && <div className="resultBox" role="status">{result}</div>}
          {result && (pendingCount > 0 || missingPhoneCount > 0) && (
            <div className="resultBox" role="status">
              <strong>Veli bilgilendirmesi bekliyor</strong>
              {pendingCount > 0 && <p>{pendingCount} mesajın gönderim onayı bekleniyor.</p>}
              {missingPhoneCount > 0 && <p>{missingPhoneCount} mesaj için telefon bilgisi eksik.</p>}
              <p>{[...new Set(preparedMessages.filter(item => !sentMessageKeys.includes(item.studentId + item.message))
                .map(item => item.studentName))].join(", ")}</p>
              <a href="#iptal-mesajlari">Bekleyen mesajları aç</a>
            </div>
          )}
          {outcomes.length > 0 && <div className="operationResults">
            <div className="outcomeStats"><a href="/ders-operasyonlari/gecmis">Kayıtlı telafiler ve WhatsApp mesajları →</a><strong>{processedOutcomes.length} kursiyere işlem uygulandı</strong>{alreadyCount>0&&<span>{alreadyCount} kursiyerin telafisi zaten kayıtlı</span>}<span>{skippedOutcomes.length} kursiyere işlem uygulanmadı</span>{warningCount > 0 && <span role="alert">{warningCount} kursiyerin mesajı hazırlanamadı; aşağıdaki işlem listesini kontrol edin.</span>}</div>
            {skippedOutcomes.length > 0 && <details className="outcomeDetails skippedDetails" open>
              <summary>İşlem uygulanmayan kursiyerler ({skippedOutcomes.length})</summary>
              <p>Bu listedeki kursiyerlere iptal / telafi işlemi uygulanmadı. Gerekçeyi kontrol ederek kursiyer dosyasından ilerleyebilirsiniz.</p>
              <ul>{skippedOutcomes.map((item,index) => <li key={`${item.groupName}:${item.studentId}:${index}`}><div><strong>{item.studentName || "Kursiyer"}</strong><small>{item.groupName}</small><span>{item.reason}</span></div><a href={`/ogrenciler/${item.studentId}`} target="_blank" rel="noopener noreferrer">Dosyayı aç</a></li>)}</ul>
            </details>}
            {processedOutcomes.length > 0 && <details className="outcomeDetails" open={warningCount > 0 ? true : undefined}><summary>İşlem uygulanan kursiyerler ({processedOutcomes.length})</summary><ul>{processedOutcomes.map((item,index) => <li key={`${item.groupName}:${item.studentId}:${index}`}><div><strong>{item.studentName}</strong><small>{item.groupName}</small><span>{item.reason}</span></div></li>)}</ul></details>}
          </div>}
        </div>
      </section>

      <Dispatch openedFamily={ids=>setOpenedStudentIds(p=>[...p,...ids])} plannerHref={cancelledDate && branchId && startingGroupKey
        ? "/telafi-yonetimi?" + new URLSearchParams({sube:branchId,iptal:cancelledDate,gruplar:startingGroupKey}).toString()
        : "/telafi-yonetimi"} rows={preparedMessages} sent={sentMessageKeys} opened={openedStudentIds} busy={submitting||!!confirmingMessage} open={openWhatsapp} confirm={confirmSent} feedback={messageFeedback} starts={startingMessages.length} groups={groups} reload={()=>void updateDrafts(true)}/>
      <FirstDesk key={cancelledDate+startingGroupKey} items={startingMessages} date={cancelledDate} reason={reason} prepared={startingPrepared} prepare={()=>void prepareStarting()} disabled={preparingStarting||submitting} status={startingStatus}/>

      <style jsx>{`
        .operationResults{display:grid;gap:10px;margin-top:12px}.outcomeStats{display:flex;flex-wrap:wrap;gap:8px 16px;padding:12px;background:#f3f7fc;border-radius:12px;font-size:13px}.outcomeStats span{color:#8a5713}.outcomeDetails{border:1px solid #d8e3ef;border-radius:12px;padding:12px;background:#fff}.outcomeDetails summary{cursor:pointer;font-size:13px;font-weight:800}.outcomeDetails p{font-size:12px;line-height:1.5;color:#705b3c}.outcomeDetails ul{list-style:none;padding:0;margin:8px 0 0;max-height:360px;overflow:auto}.outcomeDetails li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid #e5ebf2}.outcomeDetails li div{display:grid;gap:4px;min-width:0;overflow-wrap:anywhere}.outcomeDetails small{color:#64748b;font-size:11px}.outcomeDetails li span{font-size:12px;line-height:1.5}.outcomeDetails a{flex-shrink:0;padding:9px;border:1px solid #cadbee;border-radius:9px;text-decoration:none;color:#1268d6;font-size:12px;font-weight:800}.skippedDetails{border-color:#ebd1a0;background:#fffbf3}.messageToolbar{display:flex;gap:8px;flex-wrap:wrap;padding:16px 20px;background:#f8fafd;border-bottom:1px solid #e3ebf4}.messageToolbar button{padding:9px 12px;border:1px solid #d8e2ee;border-radius:10px;background:#fff;color:#526980;cursor:pointer;font:inherit;font-size:12px;font-weight:700}.messageToolbar button[aria-pressed=true]{background:#eaf3ff;border-color:#1268d6;color:#1260b6}.messageFeedback{padding:12px 20px;margin:0;border-bottom:1px solid #dce7f4;background:#f0f6ff;color:#214f7a;font-size:13px;line-height:1.5}.messageSendState{display:grid;gap:8px;justify-items:start}.messageSendState button{min-height:40px;border:1px solid #1268d6;border-radius:10px;padding:9px 12px;background:#1268d6;color:#fff;font-weight:700;cursor:pointer}.messageSendState .openMessage{background:#edf9f1;border-color:#bce1c9;color:#17643c}.messageSendState button:disabled,.whatsappButton:disabled{opacity:.5;cursor:default}.messagePreview{margin-top:7px;font-size:12px;color:#1260b6}.messagePreview summary{cursor:pointer}.messagePreview p{white-space:pre-wrap;overflow-wrap:anywhere;color:#314966;line-height:1.6;padding:10px;background:#f5f8fc;border-radius:10px;max-height:260px;overflow:auto}.sentFlag{line-height:1.5}.messageList article{grid-template-columns:minmax(160px,1fr) minmax(170px,1fr) minmax(160px,.9fr)}@media(max-width:900px){.messageList article{grid-template-columns:1fr}.messageSendState{justify-items:stretch}.messageSendState button{width:100%}.outcomeDetails li{align-items:flex-start}}
        .participantDetails{margin:0 4px 10px;padding:10px 12px;border:1px solid #cfdae7;border-top:0;border-radius:0 0 11px 11px;background:#fff;color:#17345c}.participantDetails summary{cursor:pointer;font-size:13px;font-weight:700;line-height:1.5}.participantDetails summary span{display:block;font-size:11px;color:#1268d6}.participantDetails ol{margin:10px 0 0;padding-left:25px;max-height:240px;overflow:auto}.participantDetails li{padding:5px;overflow-wrap:anywhere}.participantDetails p,.customTarget p{font-size:12px;line-height:1.5}.customTargets{display:grid;gap:12px;margin-top:14px}.customTarget{min-width:0;margin:0;padding:12px;border:1px solid #cfdae7;border-radius:12px}.customTarget legend{font-size:13px;font-weight:700;max-width:100%;overflow-wrap:anywhere}

        .startingWarning{padding:16px;margin-bottom:18px;border:1px solid #edbd62;border-radius:14px;background:#fff8e8;color:#704811}.startingWarning p{font-size:13px;line-height:1.5}.startingPerson{display:grid;gap:5px;padding:10px 0;border-top:1px solid #eddbb6}.startingPerson span,.startingWarning small{font-size:12px}.startingWarning button,.startingPerson a{display:block;padding:11px;border:0;border-radius:10px;background:#1268d6;color:#fff;text-decoration:none;font-weight:700;margin:8px 0}.startingWarning small{display:block}.lessonOpsShell{display:grid;gap:18px;color:#10233f}.lessonOpsHero{display:flex;justify-content:space-between;gap:20px;padding:26px;border-radius:22px;background:linear-gradient(135deg,#061f3d,#0a4f8c);color:#fff;box-shadow:0 18px 45px rgba(15,58,107,.18)}.lessonOpsHero>div:first-child{max-width:760px}.lessonOpsHero span{font-size:11px;font-weight:900;letter-spacing:.1em;color:#ffad2f}.lessonOpsHero h1{margin:7px 0 8px;font-size:30px}.lessonOpsHero p{margin:0;color:rgba(255,255,255,.82);line-height:1.6}.heroRule{min-width:260px;max-width:330px;padding:16px;border:1px solid rgba(255,255,255,.2);border-radius:16px;background:rgba(255,255,255,.08);display:grid;gap:6px}.heroRule strong{font-size:13px}.heroRule span{font-size:12px;line-height:1.5;color:#fff;letter-spacing:0}.lessonOpsGrid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.lessonOpsCard{background:#fff;border:1px solid #dce5ef;border-radius:18px;padding:20px;box-shadow:0 10px 30px rgba(22,53,88,.06)}.lessonOpsCard h2{margin:0 0 16px;font-size:20px}.fieldGrid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.fieldGrid+ .fieldGrid{margin-top:12px}.fieldGrid label,.customFields label{display:grid;gap:6px}.fieldGrid label>span{font-size:12px;font-weight:800;color:#526980}.fieldGrid select,.fieldGrid input{box-sizing:border-box;min-width:0;max-width:100%;width:100%;min-height:44px;border:1px solid #cfdaE7;border-radius:11px;padding:0 11px;background:#fff;color:#17345c;font:inherit}.sourcePreview{display:grid;gap:4px;margin-top:14px;padding:13px;border-radius:12px;background:#eef6ff;border:1px solid #cfe2f8}.sourcePreview span{font-size:12px;color:#5a718a}.modeCards{display:grid;gap:9px}.modeCards button{display:grid;gap:5px;text-align:left;padding:14px;border:1px solid #d8e2ed;border-radius:13px;background:#fff;color:#17345c;cursor:pointer}.modeCards button.active{border-color:#1671e8;background:#eef6ff;box-shadow:0 0 0 2px rgba(22,113,232,.08)}.modeCards strong{font-size:13px}.modeCards span{font-size:11px;line-height:1.5;color:#60758c}.customFields{margin-top:14px}.checkRow{display:flex;gap:10px;align-items:flex-start;margin-top:14px;padding:13px;border:1px solid #d7e5dc;border-radius:12px;background:#f2fbf6}.checkRow input{width:18px;height:18px;margin-top:2px}.checkRow strong,.checkRow span{display:block}.checkRow strong{font-size:13px;color:#15603c}.checkRow span{margin-top:4px;font-size:11px;color:#5d7467;line-height:1.45}.ruleBox{margin-top:14px;padding:14px;border-radius:12px;background:#fff8ea;border:1px solid #efd3a3}.ruleBox strong{color:#8a5713}.ruleBox p{margin:5px 0 0;font-size:12px;line-height:1.6;color:#705b3c}.applyButton{width:100%;margin-top:14px;min-height:48px;border:0;border-radius:12px;background:#1268d6;color:#fff;font-weight:900;cursor:pointer}.applyButton:disabled{opacity:.6;cursor:wait}.groupField{display:grid;gap:6px}.groupField>span{font-size:12px;font-weight:800;color:#526980}.groupChoices{display:grid;gap:8px}.fieldGrid .groupChoice{display:flex;align-items:center;gap:10px;padding:12px;border:1px solid #cfdae7;border-radius:11px;background:#f6faff}.groupChoice input{width:20px;min-height:20px;height:20px;flex-shrink:0}.groupChoice small{display:block;color:#526980;margin-top:4px}.sourcePreview label{display:grid;gap:6px}.sourcePreview select{width:100%;min-height:44px;border:1px solid #cfdae7;border-radius:11px;background:#fff}.modeCards button:disabled{opacity:.5;cursor:not-allowed}.resultBox{white-space:pre-line;margin-top:12px;padding:13px;border-radius:11px;background:#edf8f2;border:1px solid #c4e6d2;color:#17623b;font-size:13px;font-weight:800}.messageSection{padding:0;overflow:hidden}.messageHead{display:flex;justify-content:space-between;gap:16px;align-items:center;padding:20px;border-bottom:1px solid #dfe7ef}.messageHead>div>span{font-size:10px;font-weight:900;letter-spacing:.1em;color:#1671e8}.messageHead h2{margin:4px 0}.messageHead p{margin:0;color:#64748b;font-size:12px}.whatsappButton{border:0;border-radius:11px;padding:12px 14px;background:#1fa463;color:#fff;font-weight:900;cursor:pointer}.messageList{display:grid}.messageList article{display:grid;grid-template-columns:minmax(180px,1fr) 2fr auto;gap:14px;align-items:center;padding:13px 20px;border-bottom:1px solid #edf1f5}.messageList article:last-child{border-bottom:0}.messageList article>div:first-child strong,.messageList article>div:first-child span{display:block}.messageList article>div:first-child span{margin-top:3px;font-size:10px;color:#718096}.dateCompare{display:flex;gap:14px;flex-wrap:wrap}.dateCompare span{font-size:11px;color:#6a7f95}.dateCompare b{color:#17345c}.sentFlag{border-radius:999px;padding:6px 9px;background:#edf2f7;color:#64748b;font-size:10px;font-weight:900}.sentFlag.opened{background:#e1f6e9;color:#157044}@media(max-width:900px){.lessonOpsHero{flex-direction:column}.heroRule{max-width:none}.lessonOpsGrid{grid-template-columns:1fr}.fieldGrid{grid-template-columns:1fr}.messageHead{align-items:stretch;flex-direction:column}.messageList article{grid-template-columns:1fr}.whatsappButton{width:100%}}
      `}</style>
    </div>
  );
}
