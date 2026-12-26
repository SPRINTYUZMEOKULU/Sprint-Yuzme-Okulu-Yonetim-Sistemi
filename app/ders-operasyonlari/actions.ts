"use server";

import { dayTrials } from "@/lib/attendance/day-trials";
import { compensationMessageDates } from "@/lib/messaging/compensation-fields";
import { loadEditedMessageBodies } from "@/lib/messaging/settings-catalog";
import { renderSprintMessage } from "@/lib/messaging/sprint-message-catalog";
import { templateFields } from "@/lib/messaging/template-fields";


import { compatibleMakeupGroups, isAdultCourse } from "@/lib/lesson-operations/course";
import { participationDays, participationWeekday } from "@/lib/lesson-operations/participation";
import { istanbulDate } from "@/lib/enrollment/dates";
import { makeupCollisionReason, missingEnrollmentReason, type CancellationOutcome } from "@/lib/lesson-operations/outcomes";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_ROLES = [
  "owner",
  "admin",
  "branch_manager",
  "registration_staff",
] as const;

type CompensationMode = "append_end" | "custom" | "reserve";

export type LessonCancellationInput = {
  groupId: string;
  scheduleId: string;
  cancelledDate: string;
  reason: string;
  description?: string;
  compensationMode: CompensationMode;
  customScheduleId?: string | null;
  customDate?: string | null;
  oneOff?: {start: string; end: string};
  prepareMessages: boolean;
};

export type PreparedCancellationMessage = {
  queueId?:string; delivery?:string; opened?:boolean; sent?:boolean; groupLabel?:string; typeLabel?:string;
  studentId: string;
  studentName: string;
  recipient: string | null;
  message: string;
  oldNormalEndDate: string | null;
  newCompensationEndDate: string | null;
  compensationDate: string | null;
};

const DAY_NAMES: Record<number, string> = {
  1: "Pazartesi",
  2: "Salı",
  3: "Çarşamba",
  4: "Perşembe",
  5: "Cuma",
  6: "Cumartesi",
  7: "Pazar",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function selectedStudentIdsFromCookie(value?: string) {
  return Array.from(
    new Set(
      decodeURIComponent(String(value || ""))
        .split(",")
        .map((id) => id.trim())
        .filter((id) => UUID_RE.test(id))
    )
  ).slice(0, 200);
}

function formatDateTR(value?: string | null) {
  if (!value) return "—";
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year}`;
}

function cleanPhone(value?: string | null) {
  return (value || "").replace(/\D/g, "");
}

function nextScheduledDate(afterDate: string, isoWeekdays: number[]) {
  const selected = new Set(isoWeekdays);
  const cursor = new Date(`${afterDate}T12:00:00`);
  cursor.setDate(cursor.getDate() + 1);

  for (let i = 0; i < 370; i += 1) {
    const jsDay = cursor.getDay();
    const isoDay = jsDay === 0 ? 7 : jsDay;

    if (selected.has(isoDay)) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, "0");
      const d = String(cursor.getDate()).padStart(2, "0");
      return { date: `${y}-${m}-${d}`, weekday: isoDay };
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return null;
}

function laterDate(a?: string | null, b?: string | null) {
  if (!a) return b || null;
  if (!b) return a;
  return a >= b ? a : b;
}

export async function applyLessonCancellation(input: LessonCancellationInput) {
  const today = istanbulDate();
  const preparedMessages: PreparedCancellationMessage[] = [];
  const outcomes: CancellationOutcome[] = [];

  try {
    const profile = await requireProfile([...ALLOWED_ROLES]);
    const organizationId = profile.organization_id;

    if (!organizationId) {
      return { ok: false as const, message: "Organizasyon bilgisi bulunamadı.", preparedMessages };
    }

    if (!input.groupId || !input.scheduleId || !input.cancelledDate || !input.reason.trim()) {
      return { ok: false as const, message: "Grup, seans, iptal tarihi ve gerekçe zorunludur.", preparedMessages };
    }

    if (input.compensationMode === "custom" && ((!input.customScheduleId && !input.oneOff) || !input.customDate)) {
      return { ok: false as const, message: "Özel telafi için tarih ve seans seçilmelidir.", preparedMessages };
    }

    const cookieStore = await cookies();
    const selectedStudentIds = selectedStudentIdsFromCookie(
      cookieStore.get("sprintos-lesson-operation-students")?.value
    );

    const supabase = await createClient();

    const [groupResult, sourceScheduleResult, schedulesResult, membershipsResult] = await Promise.all([
      supabase
        .from("training_groups")
        .select("id,name,branch_id,course_type")
        .eq("organization_id", organizationId)
        .eq("id", input.groupId)
        .maybeSingle(),
      supabase
        .from("lesson_schedules")
        .select("id,group_id,branch_id,weekday,start_time,end_time,is_active")
        .eq("organization_id", organizationId)
        .eq("id", input.scheduleId)
        .eq("group_id", input.groupId)
        .maybeSingle(),
      supabase
        .from("lesson_schedules")
        .select("id,group_id,branch_id,weekday,start_time,end_time,is_active")
        .eq("organization_id", organizationId)
        .eq("group_id", input.groupId)
        .eq("is_active", true),
      supabase
        .from("student_group_memberships")
        .select("student_id")
        .eq("organization_id", organizationId)
        .eq("group_id", input.groupId)
        .eq("is_active", true),
    ]);

    const loadError = groupResult.error || sourceScheduleResult.error || schedulesResult.error || membershipsResult.error;
    if (loadError) {
      return { ok: false as const, message: `Operasyon verileri yüklenemedi: ${loadError.message}`, preparedMessages };
    }

    const group = groupResult.data;
    const sourceSchedule = sourceScheduleResult.data;
    const groupSchedules = schedulesResult.data || [];

    if (!group || !sourceSchedule) {
      return { ok: false as const, message: "Seçilen grup veya ders seansı bulunamadı.", preparedMessages };
    }

    const sourceWeekday = participationWeekday(sourceSchedule.weekday);
    const cancelledDay = new Date(`${input.cancelledDate}T12:00:00Z`).getUTCDay() || 7;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.cancelledDate) || !sourceSchedule.is_active || cancelledDay !== sourceWeekday) {
      return { ok: false as const, message: "İptal tarihi seçilen seansın gününe uygun değil.", preparedMessages };
    }
    const allMembershipStudentIds = Array.from(new Set((membershipsResult.data || []).map((row: any) => row.student_id).filter(Boolean)));
    const membershipStudentIds = selectedStudentIds.length
      ? allMembershipStudentIds.filter((id: string) => selectedStudentIds.includes(id))
      : allMembershipStudentIds;


    const addClosureNotices=async()=>{
      if(!input.prepareMessages || !sourceSchedule || !group || !organizationId)return;
      const slot={id:input.scheduleId,group_id:input.groupId,branch_id:group.branch_id||"",start_time:String(sourceSchedule.start_time)};
      const date=input.cancelledDate;
      const lookup=await dayTrials(supabase,organizationId,date);
      const people=new Map<string,{trial?:string;makeup?:string}>();
      for(const trial of lookup(slot,[],null,true))if(trial.new_value.status==="planned")people.set(trial.student_id,{trial:trial.id});
      const lessons=await supabase.from("student_compensation_lessons").select("id,student_id")
        .eq("organization_id",organizationId).eq("target_schedule_id",slot.id).eq("lesson_date",date).eq("status","planned");
      if(lessons.error)throw lessons.error;
      for(const lesson of lessons.data||[])people.set(lesson.student_id,{makeup:lesson.id});
      const ids=[...people.keys()].filter(id=>(!selectedStudentIds.length||selectedStudentIds.includes(id))&&!preparedMessages.some(m=>m.studentId===id));
      if(!ids.length)return;
      const students=await supabase.from("students").select("id,first_name,last_name,phone,guardian_phone")
        .eq("organization_id",organizationId).eq("is_deleted",false).in("id",ids);
      if(students.error)throw students.error;
      for(const student of students.data||[]){
        const previous=await supabase.from("message_logs").select("id").eq("organization_id",organizationId)
          .eq("student_id",student.id).eq("template_key","lesson_cancellation_compensation")
          .eq("metadata->>source_schedule_id",slot.id).eq("metadata->>cancelled_date",date).neq("status","cancelled").limit(1);
        if(previous.error)throw previous.error;
        if(previous.data?.length)continue;
        const info=people.get(student.id)!;
        const adult=isAdultCourse(group.course_type);
        const recipient=adult?cleanPhone(student.phone)||cleanPhone(student.guardian_phone)||null:cleanPhone(student.guardian_phone)||cleanPhone(student.phone)||null;
        const studentName=[student.first_name,student.last_name].filter(Boolean).join(" ");
        const message=`*SPRİNT YÜZME OKULU | DERS BİLGİLENDİRMESİ*\n\nDeğerli ${adult?"Kursiyerimiz":"Velimiz"},\n\n*${studentName}* için ${formatDateTR(date)} tarihinde saat ${slot.start_time.slice(0,5)} itibarıyla planlanan ${info.trial?"deneme":"telafi"} dersi *${input.reason.trim()}* nedeniyle gerçekleştirilemeyecektir.\n\n${info.trial?"Deneme dersi paketinizden düşülmez.":"Mevcut telafi hakkınız saklıdır."} Yeni tarih planlandığında size bilgi vereceğiz.\n\n*Sprint Yüzme Okulu Yönetimi*`;
        const saved=await supabase.from("message_logs").insert({organization_id:organizationId,student_id:student.id,template_key:"lesson_cancellation_compensation",
          channel:"whatsapp",recipient,subject:"Ders iptali bilgilendirmesi",message_body:message,status:"prepared",prepared_by:profile.id,
          metadata:{group_id:slot.group_id,source_schedule_id:slot.id,source_start_time:slot.start_time,cancelled_date:date,reason:input.reason.trim(),
            notice_type:info.trial?"trial_closure":"planned_makeup_closure",source_compensation_id:info.makeup,trial_id:info.trial}});
        if(saved.error)throw saved.error;
        preparedMessages.push({queueId:[date,slot.id,student.id].join("/"),groupLabel:slot.group_id,studentId:student.id,studentName,recipient,message,oldNormalEndDate:null,newCompensationEndDate:null,compensationDate:null});
      }
    }

    if (!membershipStudentIds.length) {
      await addClosureNotices();
      if(preparedMessages.length)return {ok:false as const,message:"Normal grup üyesi yok. Deneme / telafi bilgilendirmesi hazır. Mevcut hakları ayrıca planlayın.",preparedMessages,outcomes};
      return {
        ok: false as const,
        message: selectedStudentIds.length
          ? "Seçili kursiyerlerden hiçbiri seçilen grubun aktif üyesi değil. Öğrenci Merkezi'nden seçimi kontrol edin."
          : "Bu grupta aktif kursiyer bulunamadı.",
        preparedMessages,
      };
    }

    const [studentsResult, enrollmentsResult, plansResult] = await Promise.all([
      supabase
        .from("students")
        .select("id,first_name,last_name,phone,guardian_phone,status,is_deleted")
        .eq("organization_id", organizationId)
        .eq("status", "active")
        .eq("is_active", true)
        .in("id", membershipStudentIds),
      supabase
        .from("student_enrollments")
        .select("id,student_id,group_id,planned_end_date,compensation_end_date,lesson_weekdays,status,created_at,start_date,start_confirmation_required,actual_started_at")
        .eq("organization_id", organizationId)
        .eq("group_id", input.groupId)
        .eq("status", "active")
        .in("student_id", membershipStudentIds)
        .order("created_at", { ascending: false }),
      supabase
        .from("student_attendance_plans")
        .select("id,student_id,enrollment_id,group_id,selected_weekdays,normal_planned_end_date,compensation_planned_end_date,is_active")
        .eq("organization_id", organizationId)
        .eq("group_id", input.groupId)
        .eq("is_active", true)
        .in("student_id", membershipStudentIds),
    ]);

    const secondaryError = studentsResult.error || enrollmentsResult.error || plansResult.error;
    if (secondaryError) {
      return { ok: false as const, message: `Kursiyer kayıtları yüklenemedi: ${secondaryError.message}`, preparedMessages };
    }

    const enrollmentMap = new Map<string, any>();
    for (const row of enrollmentsResult.data || []) {
      if (!row.start_date || row.start_date > input.cancelledDate
        || (row.start_confirmation_required && !row.actual_started_at)
        || (row.actual_started_at && row.actual_started_at.slice(0, 10) > input.cancelledDate)) continue;
      if (!enrollmentMap.has(row.student_id)) enrollmentMap.set(row.student_id, row);
    }

    let customSchedule: any = null;
    let customGroupName: string | null = null;
    if (input.compensationMode === "custom") {
      if (input.oneOff && (!/^\d{2}:\d{2}$/.test(input.oneOff.start) || !/^\d{2}:\d{2}$/.test(input.oneOff.end)
        || input.oneOff.start >= input.oneOff.end || !input.customDate || input.customDate <= input.cancelledDate)) {
        return {ok:false as const,message:"Telafi tarihini ve başlangıç / bitiş saatlerini kontrol edin.",preparedMessages};
      }
      const targetResult = input.oneOff
        ? await supabase.rpc("ensure_one_off_makeup_session", {
          p_group: input.groupId, p_date: input.customDate, p_start: input.oneOff.start, p_end: input.oneOff.end,
        })
        : await supabase.from("lesson_schedules")
          .select("id,group_id,branch_id,weekday,start_time,end_time,is_active")
          .eq("organization_id", organizationId).eq("id", input.customScheduleId!).eq("is_active", true).maybeSingle();
      if (targetResult.error || !targetResult.data) {
        return { ok: false as const, message: "Seçilen telafi seansı bulunamadı veya aktif değil.", preparedMessages };
      }
      customSchedule = targetResult.data;
      const targetGroupResult = await supabase.from("training_groups")
        .select("id,name,branch_id,course_type,is_active").eq("organization_id", organizationId)
        .eq("id", customSchedule.group_id).eq("is_active", true).maybeSingle();
      const targetGroup = targetGroupResult.data;
      if (targetGroupResult.error || !compatibleMakeupGroups(group, targetGroup)) {
        return { ok: false as const, message: "Telafi için aynı havuzdaki uygun Çocuk, Yetişkin veya Takım / Altyapı grubunu seçin.", preparedMessages };
      }
      customGroupName = targetGroup?.name || null;
      const targetDay = new Date(`${input.customDate}T12:00:00Z`).getUTCDay() || 7;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.customDate || "") || input.customDate! <= input.cancelledDate || input.customDate! < today || targetDay !== participationWeekday(customSchedule.weekday)) {
        return { ok: false as const, message: "Telafi tarihi iptal tarihinden sonra olmalı, geçmişte kalmamalı ve seçilen seansın gününe uymalıdır.", preparedMessages };
      }
    }

    const now = new Date().toISOString();
    let processed = 0;
    let skipped = 0;
    let already = 0;
    let compensationCreated = 0;
    let collisionReserved = 0;
    let movedMakeups = 0;

    const { compensation: editedCompensation } = await loadEditedMessageBodies(supabase, organizationId, ["compensation"]);
    for (const student of studentsResult.data || []) {
      if (student.is_deleted) continue;
      const enrollment = enrollmentMap.get(student.id);
      const plan = (plansResult.data || []).find((row: any) => row.student_id === student.id && row.enrollment_id === enrollment?.id);

      if (!enrollment) {
        skipped += 1;
        outcomes.push({ studentId: student.id, studentName: `${student.first_name || ""} ${student.last_name || ""}`.trim(), groupName: group.name, status: "skipped", reason: missingEnrollmentReason((enrollmentsResult.data || []).filter(e => e.student_id === student.id), input.cancelledDate) });
        continue;
      }

      const selectedWeekdays = participationDays(plan?.selected_weekdays, enrollment.lesson_weekdays, groupSchedules.map((row: any) => row.weekday));

      // A repeated click or reopening the operation must never grant a second makeup right.
      const {data:previousOperation,error:previousError}=await supabase.from("student_activity_logs").select("id")
        .eq("organization_id",organizationId).eq("student_id",student.id)
        .eq("activity_type","lesson_cancellation_compensation").eq("source_id",input.scheduleId)
        .eq("old_value->>cancelled_lesson_date",input.cancelledDate).maybeSingle();
      if(previousOperation && !previousError){
        already++;
        outcomes.push({studentId:student.id,studentName:`${student.first_name||""} ${student.last_name||""}`.trim(),groupName:group.name,status:"already",reason:"Bu telafi zaten kayıtlı. Mesajını İşlem Geçmişi’nden hazırlayabilirsiniz."});
        continue;
      }
      if(previousError){
        skipped++;
        outcomes.push({studentId:student.id,studentName:`${student.first_name||""} ${student.last_name||""}`.trim(),groupName:group.name,status:"skipped",reason:"Önceki iptal kaydı doğrulanamadı; mükerrer telafiyi önlemek için işlem durduruldu."});
        continue;
      }

      const oldNormalEndDate = plan?.normal_planned_end_date || enrollment.planned_end_date || null;
      const currentCompensationEndDate = laterDate(laterDate(plan?.compensation_planned_end_date, enrollment.compensation_end_date), oldNormalEndDate);

      const currentMakeups = await supabase.from("student_compensation_lessons").select("id,lesson_date,target_schedule_id,status")
        .eq("organization_id",organizationId).eq("student_id",student.id).eq("enrollment_id",enrollment.id)
        .in("status",["planned","completed"]);
      const sourceMakeups=(currentMakeups.data||[]).filter(row=>row.status==="planned"&&row.lesson_date===input.cancelledDate&&row.target_schedule_id===input.scheduleId);
      const sourceMakeup=sourceMakeups[0];
      const studentLabel=`${student.first_name||""} ${student.last_name||""}`.trim();
      if(currentMakeups.error || sourceMakeups.length>1){
        skipped++;
        outcomes.push({studentId:student.id,studentName:studentLabel,groupName:group.name,status:"skipped",reason:"Kaynak telafi kaydı doğrulanamadı; kursiyer dosyasını kontrol edin."});
        continue;
      }
      if(!sourceMakeup && oldNormalEndDate && input.cancelledDate>oldNormalEndDate){
        skipped++;
        outcomes.push({studentId:student.id,studentName:studentLabel,groupName:group.name,status:"skipped",reason:"Bu tarih kayıt döneminin dışında ve bu seansta planlı telafi bulunmuyor."});
        continue;
      }
      if (!sourceMakeup && sourceWeekday && selectedWeekdays.length && !selectedWeekdays.includes(sourceWeekday)) {
        skipped += 1;
        outcomes.push({ studentId: student.id, studentName: `${student.first_name || ""} ${student.last_name || ""}`.trim(), groupName: group.name, status: "skipped", reason: `Katılım günleri (${selectedWeekdays.map(day => DAY_NAMES[day]).join(", ")}) iptal edilen ${DAY_NAMES[sourceWeekday]} seansını kapsamıyor.` });
        continue;
      }

      let mode = input.compensationMode;
      let reservedForConflict = false;
      if(sourceMakeup && mode==="reserve"){
        skipped++;
        outcomes.push({studentId:student.id,studentName:studentLabel,groupName:group.name,status:"skipped",reason:"İptal edilen ders mevcut bir telafi. Aynı hakkı taşımak için yeni tarih ve seans seçin."});
        continue;
      }

      let compensationDate: string | null = null;
      let targetScheduleId: string | null = null;
      let newCompensationEndDate = currentCompensationEndDate;

      if (input.compensationMode === "append_end") {
        const latestMakeup = (currentMakeups.data||[]).reduce<string|null>((date,row)=>laterDate(date,row.lesson_date),null);
        const baseDate = laterDate(laterDate(laterDate(currentCompensationEndDate, latestMakeup), input.cancelledDate), today)!;
        const next = nextScheduledDate(baseDate, selectedWeekdays);

        if (!next) {
          skipped += 1;
          outcomes.push({ studentId: student.id, studentName: `${student.first_name || ""} ${student.last_name || ""}`.trim(), groupName: group.name, status: "skipped", reason: "Telafi için uygun sonraki ders günü bulunamadı; katılım programını kontrol edin." });
          continue;
        }

        compensationDate = next.date;
        const candidates = groupSchedules.filter(row => participationWeekday(row.weekday) === next.weekday);
        targetScheduleId = candidates.find(row => row.id === sourceSchedule.id)?.id
          || (candidates.length === 1 ? candidates[0].id : null);
        newCompensationEndDate = compensationDate;
      }

      if (input.compensationMode === "custom") {
        compensationDate = input.customDate || null;
        targetScheduleId = customSchedule.id;
        newCompensationEndDate = laterDate(currentCompensationEndDate, compensationDate);
      }

      if (compensationDate && !targetScheduleId) {
        skipped++;
        outcomes.push({studentId:student.id,studentName:`${student.first_name||""} ${student.last_name||""}`.trim(),groupName:group.name,status:"skipped",reason:"Telafi tarihi için aktif seans bulunamadı. Önce grup programını kontrol edin."});
        continue;
      }
      if(compensationDate&&targetScheduleId){
        const {data:occupied,error:occupiedError}=await supabase.from("student_compensation_lessons").select("id")
          .eq("organization_id",organizationId).eq("student_id",student.id).eq("lesson_date",compensationDate)
          .eq("target_schedule_id",targetScheduleId).in("status",["planned","completed"]).maybeSingle();
        if(occupiedError || (occupied && (sourceMakeup || mode!=="custom"))){
          skipped++;
          outcomes.push({studentId:student.id,studentName:studentLabel,groupName:group.name,status:"skipped",reason:occupiedError?"Telafi çakışması kontrol edilemedi.":makeupCollisionReason});
          continue;
        }
        if(occupied){
          mode="reserve";
          reservedForConflict=true;
          compensationDate=null;
          targetScheduleId=null;
          newCompensationEndDate=currentCompensationEndDate;
        }

      }
      const makeup = compensationDate ? {
        target_group_id: customSchedule?.group_id || input.groupId,
        target_schedule_id: targetScheduleId,
        lesson_date: compensationDate,
        note: `Tesis/grup kaynaklı ders iptali. Kaynak ders: ${formatDateTR(input.cancelledDate)}. Gerekçe: ${input.reason.trim()}${input.description?.trim() ? ` · ${input.description.trim()}` : ""}`,
      } : null;

      const studentName = `${student.first_name || ""} ${student.last_name || ""}`.trim();
      const adult = isAdultCourse(group.course_type);
      const recipient = adult
        ? cleanPhone(student.phone) || cleanPhone(student.guardian_phone) || null
        : cleanPhone(student.guardian_phone) || cleanPhone(student.phone) || null;

      const sourceTime = `${String(sourceSchedule.start_time || "").slice(0, 5)}-${String(sourceSchedule.end_time || "").slice(0, 5)}`;
      const targetSchedule = customSchedule || groupSchedules.find(row => row.id === targetScheduleId);
      const targetTime = targetSchedule ? `${String(targetSchedule.start_time || "").slice(0, 5)}-${String(targetSchedule.end_time || "").slice(0, 5)}` : "";
      const targetDetails = [formatDateTR(compensationDate), targetTime, customGroupName || group.name].filter(Boolean).join(" · ");
      const defaultCompensationText = sourceMakeup && compensationDate
        ? `İptal edilen telafi dersiniz yeni seansa taşındı.\n\n*Yeni telafi dersi:* ${targetDetails}`
        : mode === "reserve"
        ? `İptal edilen dersinize ait telafi hakkınız saklıdır. Telafi tarihi ve saati planlandığında ayrıca tarafınıza bildirilecektir.`
        : mode === "append_end"
          ? `İptal edilen dersiniz telafi olarak sisteminize eklenmiş ve mevcut programınızın sonuna, aynı ders gün/saat düzeniniz korunarak planlanmıştır.\n\n📌 *Normal planlanan bitiş tarihi:* ${formatDateTR(oldNormalEndDate)}\n✅ *Telafi sonrası güncellenen bitiş tarihi:* ${formatDateTR(newCompensationEndDate)}\n🟣 *Telafi dersi:* ${targetDetails}`
          : `İptal edilen dersiniz telafi olarak sisteminize eklenmiştir.\n\n📌 *Normal planlanan bitiş tarihi:* ${formatDateTR(oldNormalEndDate)}\n✅ *Telafi sonrası güncellenen bitiş tarihi:* ${formatDateTR(newCompensationEndDate)}\n🟣 *Telafi dersi:* ${targetDetails}`;

      let compensationText = defaultCompensationText;
      if (editedCompensation && compensationDate && !sourceMakeup && mode !== "reserve") {
        const periodDates = compensationMessageDates(oldNormalEndDate, [
          ...(currentMakeups.data || []).filter(lesson => lesson.status === "planned"),
          { lesson_date: compensationDate, status: "planned" },
        ]);
        const fields: Record<string, string | null | undefined> = {
          ogrenci_adi: studentName,
          telafi_tarihi: formatDateTR(compensationDate),
          telafi_grubu: customGroupName || group.name,
          telafi_saati: targetTime,
          ...periodDates,
        };
        if (templateFields(editedCompensation).every(key => fields[key])) {
          compensationText = renderSprintMessage(editedCompensation, fields);
        }
      }

      const message =
        `*SPRİNT YÜZME OKULU | DERS BİLGİLENDİRMESİ*\n\n` +
        `Değerli ${adult ? "Kursiyerimiz" : "Velimiz"},\n\n` +
        `*${studentName}* için ${formatDateTR(input.cancelledDate)} tarihindeki ${sourceTime} yüzme dersimiz *${input.reason.trim()}* nedeniyle gerçekleştirilemeyecektir.\n\n` +
        `${compensationText}\n\n` +
        `Sonraki normal dersiniz mevcut programınız doğrultusunda devam edecektir.\n\n` +
        `*Sprint Yüzme Okulu Yönetimi*`;

      const activity = {
        organization_id: organizationId,
        student_id: student.id,
        activity_type: "lesson_cancellation_compensation",
        title: mode === "reserve" ? "Ders iptali · telafi hakkı saklı" : "Ders iptali · telafi planlandı",
        description:
          `${formatDateTR(input.cancelledDate)} tarihli ${sourceTime} dersi iptal edildi. ` +
          `Gerekçe: ${input.reason.trim()}. ` +
          (compensationDate
            ? `Telafi: ${formatDateTR(compensationDate)}. Normal bitiş: ${formatDateTR(oldNormalEndDate)}. Telafi sonrası bitiş: ${formatDateTR(newCompensationEndDate)}.`
            : "Telafi hakkı saklı; tarih daha sonra planlanacak."),
        old_value: {
          cancelled_lesson_date: input.cancelledDate,
          schedule_id: input.scheduleId,
          normal_planned_end_date: oldNormalEndDate,
          compensation_planned_end_date: currentCompensationEndDate,
        },
        new_value: {
          reason: input.reason.trim(),
          group_id: input.groupId,
          group_name: group.name,
          compensation_mode: mode,
          source_compensation_id: sourceMakeup?.id || null,
          compensation_date: compensationDate,
          target_schedule_id: targetScheduleId,
          compensation_planned_end_date: newCompensationEndDate,
        },
        source_type: "lesson_cancellation_operation",
        source_id: input.scheduleId,
        performed_by: profile.id,
        approved_by: profile.id,
        performed_at: now,
        approved_at: now,
      };
      const saved = await supabase.rpc("save_lesson_cancellation", {
        p_log: activity, p_makeup: makeup, p_plan_id: plan?.id || null, p_enrollment_id: enrollment.id,
        p_expected_end: enrollment.compensation_end_date || null, p_new_end: newCompensationEndDate,
      });
      if (saved.error || (makeup && !saved.data)) {
        skipped += 1;
        console.error("Ders iptali kaydedilemedi", saved.error?.code);
        const reason = saved.error?.code === "P0001" ? saved.error.message : "Telafi kaydı oluşturulamadı. Kursiyer dosyasından kontrol edin.";
        outcomes.push({ studentId: student.id, studentName, groupName: group.name, status: "skipped", reason });
        continue;
      }
      if (makeup && sourceMakeup) movedMakeups += 1;
      if (makeup && !sourceMakeup) compensationCreated += 1;
      if (reservedForConflict) collisionReserved += 1;

      let messageWarning = "";
      if (input.prepareMessages) {
        const messageInsert = await supabase.from("message_logs").insert({
          organization_id: organizationId,
          student_id: student.id,
          template_key: "lesson_cancellation_compensation",
          channel: "whatsapp",
          recipient,
          subject: "Ders İptali / Telafi Bilgilendirmesi",
          message_body: message,
          status: "prepared",
          prepared_by: profile.id,
          metadata: {
            group_id: input.groupId,
            source_schedule_id: input.scheduleId,
            cancelled_date: input.cancelledDate,
            reason: input.reason.trim(),
            target_group_id: customSchedule?.group_id || input.groupId,
            compensation_mode: mode,
            compensation_date: compensationDate,
            compensation_id: saved.data,
            target_schedule_id: targetScheduleId,
            old_normal_end_date: oldNormalEndDate,
            new_compensation_end_date: newCompensationEndDate,
            selected_operation: selectedStudentIds.length > 0,
          },
        });

        if (messageInsert.error) messageWarning = " Mesaj hazırlanamadı; kursiyer dosyasından kontrol edin.";
        else preparedMessages.push({queueId:[input.cancelledDate,input.scheduleId,student.id].join("/"),
          studentId: student.id,
          studentName,
          groupLabel:input.groupId,
          recipient,
          message,
          oldNormalEndDate,
          newCompensationEndDate,
          compensationDate,
        });
      }

      processed += 1;
      outcomes.push({ studentId: student.id, studentName, groupName: group.name, status: "processed", reason: (compensationDate ? `Telafi planlandı: ${targetDetails}` : reservedForConflict ? "Seçilen seans dolu; telafi hakkı saklandı ve yeni seans bekliyor." : "Telafi hakkı saklı; planlama bekliyor.") + messageWarning, warning: Boolean(messageWarning) });
      revalidatePath(`/ogrenciler/${student.id}`);
    }

    revalidatePath("/ogrenciler");
    const skippedRows = outcomes.filter(item => item.status === "skipped");
    const priorSkips = skippedRows.length ? await supabase.from("student_activity_logs").select("student_id,description")
      .eq("organization_id",organizationId).eq("activity_type","lesson_cancellation_skipped").eq("source_id",input.scheduleId)
      .eq("old_value->>cancelled_lesson_date",input.cancelledDate) : {data:[],error:null};
    const freshSkips=skippedRows.filter(item=>!priorSkips.data?.some(row=>row.student_id===item.studentId&&row.description===item.reason));
    const skippedHistory = freshSkips.length ? await supabase.from("student_activity_logs").insert(freshSkips.map(item => ({
      organization_id: organizationId, student_id: item.studentId,
      activity_type: "lesson_cancellation_skipped", title: "Ders iptali · işlem uygulanmadı",
      description: item.reason, old_value: {cancelled_lesson_date: input.cancelledDate, schedule_id: input.scheduleId},
      new_value: {group_id: input.groupId, group_name: group.name, reason: item.reason},
      source_type: "lesson_cancellation_operation", source_id: input.scheduleId,
      performed_by: profile.id, performed_at: now,
    }))) : {error:null};
    const conflictedIds = skippedRows.filter(item=>item.reason===makeupCollisionReason).map(item=>item.studentId);
    const conflictNotices = input.prepareMessages && !skippedHistory.error && conflictedIds.length
      ? await supabase.rpc("prepare_conflicted_cancellation_notices",{p_source:input.scheduleId,p_date:input.cancelledDate,p_students:conflictedIds})
      : null;
    let noticeWarning="";
    try { await addClosureNotices(); } catch { noticeWarning+=" Deneme ve telafi mesajlarını kontrol edin. Liste tamamlanamadı."; }
    revalidatePath("/ders-operasyonlari/gecmis");
    revalidatePath("/yoklama");
    revalidatePath("/ders-operasyonlari");
    revalidatePath("/veli-paneli");
    revalidatePath("/");

    return {
      ok: processed > 0 || already > 0,
      message: noticeWarning +
        `${processed} ${selectedStudentIds.length ? "seçili " : ""}kursiyer için ders iptali işlendi. ` +
        (input.compensationMode === "reserve"
          ? "Telafi hakları planlama bekliyor."
          : `${compensationCreated} telafi dersi oluşturuldu.`) +
        (movedMakeups ? ` ${movedMakeups} mevcut telafi yeni seansa taşındı.` : "") +
        (collisionReserved ? ` ${collisionReserved} kursiyerin telafi hakkı seans çakışması nedeniyle saklandı.` : "") +
        (already ? ` ${already} kursiyerin telafisi zaten kayıtlı.` : "") +
        (skipped ? ` ${skipped} kursiyere işlem uygulanmadı; isim ve gerekçeler aşağıda.` : "") +
        (conflictNotices?.error ? " Çakışan derslerin iptal mesajı hazırlanamadı. İşlem Geçmişi’nden tekrar deneyin." : "") +
        (conflictNotices?.data ? ` ${conflictNotices.data} iptal mesajı hazırlandı; İşlem Geçmişi’nden açabilirsiniz.` : "") +
        (skippedHistory.error ? " Atlanan kursiyerler işlem geçmişine kaydedilemedi; bu ekrandaki listeyi kontrol edin." : ""),
      processedCount: processed,
      compensationCreated,
      skippedCount: skipped,
      alreadyCount: already,
      outcomes,
      preparedMessages,
      source: {
        groupName: group.name,
        cancelledDate: input.cancelledDate,
        sourceTime: `${String(sourceSchedule.start_time || "").slice(0, 5)}-${String(sourceSchedule.end_time || "").slice(0, 5)}`,
        weekday: DAY_NAMES[sourceWeekday] || "Ders",
      },
    };
  } catch (error) {
    return {
      ok: false as const,
      message: error instanceof Error ? `Ders operasyonu tamamlanamadı: ${error.message}` : "Ders operasyonu sırasında beklenmeyen hata oluştu.",
      outcomes,
      preparedMessages,
    };
  }
}

export type StartingCancellationMessage = {
  enrollmentId:string; days:number[]; total:number; end:string|null; groupId:string;
  studentId: string;
  studentName: string;
  groupName: string;
  recipient: string | null;
  message: string;
};

export async function startingCancellationMessages(input: {
  date: string;
  groupIds: string[];
  reason: string;
  prepare?: boolean;
}) {
  const profile = await requireProfile([...ALLOWED_ROLES]);
  const organizationId = profile.organization_id;
  if (!organizationId || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, message: "Geçerli iptal tarihi seçin.", messages: [] as StartingCancellationMessage[] };
  }
  const groupIds = [...new Set(input.groupIds.filter((id) => UUID_RE.test(id)))].slice(0, 100);
  if (!groupIds.length) return { ok: true, message: "", messages: [] as StartingCancellationMessage[] };
  const supabase = await createClient();
  const [enrollments, groups, schedules] = await Promise.all([
    supabase.from("student_enrollments")
      .select("id,student_id,group_id,lesson_weekdays,total_lessons,planned_end_date")
      .eq("organization_id", organizationId).eq("status", "active")
      .eq("start_date", input.date).eq("start_confirmation_required", true)
      .is("actual_started_at", null).in("group_id", groupIds),
    supabase.from("training_groups").select("id,name,course_type,branch_id")
      .eq("organization_id", organizationId).eq("is_active", true).in("id", groupIds),
    supabase.from("lesson_schedules").select("group_id,weekday,start_time")
      .eq("organization_id", organizationId).eq("is_active", true).in("group_id", groupIds),
  ]);
  const error = enrollments.error || groups.error || schedules.error;
  if (error) return { ok: false, message: error.message, messages: [] as StartingCancellationMessage[] };
  const ids = [...new Set((enrollments.data || []).map((e) => e.student_id))];
  if (!ids.length) return { ok: true, message: "", messages: [] as StartingCancellationMessage[] };
  const students = await supabase.from("students")
    .select("id,first_name,last_name,status,is_active,is_deleted,phone,guardian_phone")
    .eq("organization_id", organizationId).in("id", ids);
  if (students.error) return { ok: false, message: students.error.message, messages: [] as StartingCancellationMessage[] };
  const cookieStore = await cookies();
  const selectedIds = selectedStudentIdsFromCookie(cookieStore.get("sprintos-lesson-operation-students")?.value);
  const weekday = new Date(`${input.date}T12:00:00Z`).getUTCDay() || 7;
  const messages: StartingCancellationMessage[] = [];
  const seen = new Set<string>();
  for (const enrollment of enrollments.data || []) {
    const student = students.data?.find((s) => s.id === enrollment.student_id);
    const group = groups.data?.find((g) => g.id === enrollment.group_id);
    const groupSessions = (schedules.data || []).filter((s) => s.group_id === enrollment.group_id && participationWeekday(s.weekday) === weekday);
    const days = enrollment.lesson_weekdays;
    if (!student || !group || !groupSessions.length || student.is_deleted || !student.is_active
      || student.status === "passive" || seen.has(student.id)
      || (selectedIds.length && !selectedIds.includes(student.id))
      || (Array.isArray(days) && days.length && !participationDays(null, days, []).includes(weekday))) continue;
    seen.add(student.id);
    const adult = isAdultCourse(group.course_type);
    const recipient = adult ? cleanPhone(student.phone) || cleanPhone(student.guardian_phone) || null
      : cleanPhone(student.guardian_phone) || cleanPhone(student.phone) || null;
    const studentName = `${student.first_name} ${student.last_name}`.trim();
    const time = [...new Set(groupSessions.map((s) => String(s.start_time).slice(0,5)))].join(" / ");
    const message = `*SPRİNT YÜZME OKULU | BAŞLANGIÇ DERSİ BİLGİLENDİRMESİ*\n\nDeğerli ${adult ? "Kursiyerimiz" : "Velimiz"},\n\n*${studentName}* için ${formatDateTR(input.date)} tarihinde saat ${time} itibarıyla başlaması planlanan ilk yüzme dersimiz *${input.reason.trim() || "ders iptali"}* nedeniyle gerçekleştirilemeyecektir.\n\nİlk dersiniz henüz başlamamıştır; bu iptal nedeniyle paketinizden ders hakkı düşülmez. Yeni başlangıç tarihiniz planlandığında ayrıca bilgilendirme yapılacaktır.\n\nAnlayışınız için teşekkür ederiz.\n*Sprint Yüzme Okulu Yönetimi*`;
    if (input.prepare) {
      const existing = await supabase.from("message_logs").select("id,status,metadata")
        .eq("organization_id", organizationId).eq("student_id", student.id)
        .eq("template_key", "starting_lesson_cancellation")
        .contains("metadata", {cancelled_date: input.date, group_id: group.id}).limit(1);
      if (existing.error) return { ok: false, message: existing.error.message, messages };
      const row = existing.data?.[0];
      const payload = {recipient, message_body: message};
      const saved = row
        ? row.status === "prepared" ? await supabase.from("message_logs").update({...payload,metadata:{...row.metadata,reason:input.reason}}).eq("status","prepared").eq("id", row.id).eq("organization_id", organizationId) : {error:null}
        : await supabase.from("message_logs").insert({organization_id: organizationId,student_id: student.id,
          template_key:"starting_lesson_cancellation",channel:"whatsapp",...payload,
          subject:"Başlangıç dersiniz iptal edildi",status:"prepared",prepared_by:profile.id,
          metadata:{cancelled_date:input.date,group_id:group.id,enrollment_id:enrollment.id,reason:input.reason,starting_student:true}});
      if (saved.error) return { ok: false, message: saved.error.message, messages };
    }
    messages.push({studentId:student.id,studentName,groupName:group.name,recipient,message,enrollmentId:enrollment.id,groupId:group.id,total:Number(enrollment.total_lessons),end:enrollment.planned_end_date,days:participationDays(null,days,(schedules.data||[]).filter(s=>s.group_id===group.id).map(s=>s.weekday))});
  }
  return {ok:true,message:input.prepare ? `${messages.length} başlangıç bilgilendirme mesajı hazırlandı.` : "",messages};
}

export async function prepareSavedMakeupMessages(input: {scheduleId: string; date: string}) {
  await requireProfile([...ALLOWED_ROLES]);
  if (!UUID_RE.test(input.scheduleId) || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return {ok:false,message:"Ders tarihi veya seansı geçersiz."};
  }
  const db = await createClient();
  const inputScope={p_source:input.scheduleId,p_date:input.date};
  const [planned,conflicted] = await Promise.all([
    db.rpc("prepare_saved_makeup_messages",inputScope),
    db.rpc("prepare_conflicted_cancellation_notices",{...inputScope,p_students:null}),
  ]);
  revalidatePath("/ders-operasyonlari/gecmis");
  const total=Number(planned.data||0)+Number(conflicted.data||0);
  if(planned.error||conflicted.error) return {ok:false,message:`${total} mesaj hazırlandı. Kalan mesajlar doğrulanamadı; sayfayı yenileyip tekrar deneyin.`};
  return {ok:true,message:total ? `${total} WhatsApp mesajı hazırlandı.` : "Hazırlanmayı bekleyen doğrulanmış mesaj bulunamadı."};

}

export async function verifyCancellationMessage(input: {studentId: string; message: string}) {
  const profile = await requireProfile([...ALLOWED_ROLES]);
  const db = await createClient();
  const stale = {ok: false, message: "Mesajın telafi bilgisi güncel değil. Öğrenci dosyasını ve işlem geçmişini kontrol edin."};
  if (!profile.organization_id || !input.studentId || !input.message) return stale;
  const entry = await db.from("message_logs").select("status,metadata")
    .eq("organization_id",profile.organization_id).eq("student_id",input.studentId)
    .eq("template_key","lesson_cancellation_compensation").eq("channel","whatsapp").eq("message_body",input.message)
    .order("prepared_at",{ascending:false}).limit(1).maybeSingle();
  if (entry.error || entry.data?.status !== "prepared") return stale;
  const details = entry.data.metadata;
  if (!details?.source_schedule_id || !details.cancelled_date) return stale;
  const activity = await db.from("student_activity_logs").select("new_value")
    .eq("organization_id",profile.organization_id).eq("student_id",input.studentId)
    .eq("activity_type","lesson_cancellation_compensation").eq("source_id",details.source_schedule_id)
    .eq("old_value->>cancelled_lesson_date",details.cancelled_date).maybeSingle();
  if(details.notice_type==="planned_makeup_closure" || details.notice_type==="trial_closure"){
    if(activity.error||activity.data)return stale;
    const slot=await db.from("lesson_schedules").select("id,group_id,branch_id,start_time").eq("organization_id",profile.organization_id)
      .eq("id",details.source_schedule_id).eq("group_id",details.group_id).maybeSingle();
    if(slot.error||!slot.data||slot.data.start_time!==details.source_start_time)return stale;
    if(details.notice_type==="trial_closure"){
      const trials=await dayTrials(db,profile.organization_id,details.cancelled_date);
      return trials(slot.data,[],null,true).some(t=>t.id===details.trial_id&&t.student_id===input.studentId&&t.new_value.status==="planned")?{ok:true,message:""}:stale;
    }
    const check=await db.from("student_compensation_lessons").select("id").eq("organization_id",profile.organization_id)
      .eq("student_id",input.studentId).eq("id",details.source_compensation_id).eq("target_schedule_id",details.source_schedule_id)
      .eq("lesson_date",details.cancelled_date).eq("status","planned").maybeSingle();
    return !check.error&&check.data?{ok:true,message:""}:stale;
  }
  if(details.notice_type==="makeup_conflict_cancellation"){
    if(activity.error||activity.data) return stale;
    const [skipped,source]=await Promise.all([
      db.from("student_activity_logs").select("id").eq("organization_id",profile.organization_id)
        .eq("student_id",input.studentId).eq("source_id",details.source_schedule_id)
        .eq("activity_type","lesson_cancellation_skipped").eq("description",makeupCollisionReason)
        .eq("old_value->>cancelled_lesson_date",details.cancelled_date).limit(1).maybeSingle(),
      db.from("lesson_schedules").select("start_time").eq("organization_id",profile.organization_id)
        .eq("id",details.source_schedule_id).maybeSingle(),
    ]);
    return !skipped.error&&skipped.data&&!source.error&&source.data?.start_time===details.source_start_time
      ? {ok:true,message:""} : stale;
  }
  if (activity.error || !activity.data) return stale;
  if (details.compensation_date) {
    const scheduleId = details.target_schedule_id || activity.data.new_value?.target_schedule_id;
    const makeupId = details.compensation_id || activity.data.new_value?.compensation_id;
    if (!scheduleId || !details.target_group_id) return stale;
    let query = db.from("student_compensation_lessons").select("id")
      .eq("organization_id",profile.organization_id).eq("student_id",input.studentId)
      .eq("lesson_date",details.compensation_date).eq("target_schedule_id",scheduleId)
      .eq("target_group_id",details.target_group_id).in("status",["planned","completed"]);
    if (makeupId) query = query.eq("id",makeupId);
    const lesson = await query.maybeSingle();
    if (lesson.error || !lesson.data) return stale;
    if (details.planned_start_time && details.planned_end_time) {
      const target = await db.from("lesson_schedules").select("start_time,end_time,is_active,makeup_date")
        .eq("organization_id",profile.organization_id).eq("id",scheduleId).maybeSingle();
      if (target.error || !target.data || (!target.data.is_active && target.data.makeup_date!==details.compensation_date)
        || target.data.start_time!==details.planned_start_time || target.data.end_time!==details.planned_end_time) return stale;
    }
  } else if (activity.data.new_value?.compensation_mode !== "reserve" || activity.data.new_value?.compensation_date) {
    return stale;
  }
  return {ok: true, message: ""};
}

export async function confirmCancellationMessageSent(input: {studentId:string;message:string}) {
  const profile=await requireProfile([...ALLOWED_ROLES]);
  if(!profile.organization_id||!input.studentId||!input.message?.trim())return {ok:false,message:"Mesaj bilgisi eksik."};
  const supabase=await createClient();
  const {data:row,error}=await supabase.from("message_logs").select("id,status,metadata")
    .eq("organization_id",profile.organization_id).eq("student_id",input.studentId)
    .eq("template_key","lesson_cancellation_compensation").eq("channel","whatsapp")
    .eq("message_body",input.message).in("status",["prepared","sent","delivered","read"])
    .order("prepared_at",{ascending:false}).limit(1).maybeSingle();
  if(error||!row)return {ok:false,message:"Hazırlanmış iptal mesajı bulunamadı. Sayfayı yenileyin."};
  if(row.status!=="prepared")return {ok:true,message:"Gönderim zaten kayıtlı."};
  const now=new Date().toISOString();
  const {data:updated,error:updateError}=await supabase.from("message_logs").update({status:"sent",sent_at:now,sent_by:profile.id,
    metadata:{...(row.metadata||{}),delivery_confirmation:"user_confirmed",confirmed_at:now,confirmed_by:profile.id}})
    .eq("organization_id",profile.organization_id).eq("id",row.id).eq("message_body",input.message).eq("status","prepared").select("id");
  if(updateError||!updated?.length)return {ok:false,message:"Gönderim kaydı güncellenemedi. Sayfayı yenileyip kontrol edin."};
  revalidatePath("/");revalidatePath("/ders-operasyonlari");revalidatePath("/ders-operasyonlari/gecmis");revalidatePath("/hazir-mesajlar");revalidatePath("/operasyon-plani");revalidatePath(`/ogrenciler/${input.studentId}`);
  return {ok:true,message:"Mesaj gönderildi olarak kaydedildi."};
}

export async function recordCancellationMessageOpened(input: {studentId:string;message:string}) {
  const profile=await requireProfile([...ALLOWED_ROLES]);
  if(!profile.organization_id||!input.studentId||!input.message?.trim())return {ok:false};
  const supabase=await createClient();
  const {data:row,error}=await supabase.from("message_logs").select("id,metadata")
    .eq("organization_id",profile.organization_id).eq("student_id",input.studentId)
    .eq("template_key","lesson_cancellation_compensation").eq("message_body",input.message).eq("status","prepared")
    .order("prepared_at",{ascending:false}).limit(1).maybeSingle();
  if(error||!row)return {ok:false};
  const result=await supabase.from("message_logs").update({metadata:{...row.metadata,delivery_confirmation:"whatsapp_opened",opened_at:new Date().toISOString()}})
    .eq("organization_id",profile.organization_id).eq("id",row.id).eq("message_body",input.message).eq("status","prepared");
  revalidatePath("/");
  return {ok:!result.error};
}

// Re-read only the selected sessions. Never replay a cancellation to edit a draft.
export async function refreshClosureDrafts(date:string, sessions:string[], reason:string, readOnly=false) {
  const profile=await requireProfile([...ALLOWED_ROLES]);
  const org=profile.organization_id;
  if(!org || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !sessions.length || sessions.length>100 ||
    !sessions.every(id=>UUID_RE.test(id)) || !["Havuz / tesis kaynaklı kapanış","Hijyen tedbiri / tesis kararı","Olumsuz hava koşulları","Teknik arıza","Resmî tatil","Yönetim kararı","Diğer"].includes(reason)) throw Error("Geçersiz seçim");
  const db=await createClient();
  const selected=selectedStudentIdsFromCookie((await cookies()).get("sprintos-lesson-operation-students")?.value);
  const result=await db.from("message_logs").select("id,student_id,message_body,metadata,recipient,status,sent_at")
    .eq("organization_id",org).eq("template_key","lesson_cancellation_compensation").eq("channel","whatsapp")
    .in("status",["prepared","sent","delivered","read"]).eq("metadata->>cancelled_date",date).in("metadata->>source_schedule_id",sessions);
  if(result.error) throw Error("Mesajlar okunamadı");
  const rows=(result.data||[]).filter(row=>!selected.length||selected.includes(row.student_id));
  const messages:PreparedCancellationMessage[]=[];
  if(!rows.length)return {messages,blocked:0};
  const names=await db.from("students").select("id,first_name,last_name").eq("organization_id",org)
    .eq("is_deleted",false).in("id",rows.map(r=>r.student_id));
  if(names.error)throw Error("İsimler okunamadı");
  const label=reason==="Hijyen tedbiri / tesis kararı"?"havuz yönetiminin aldığı hijyen tedbiri":reason;
  await Promise.all(rows.map(async row=>{
    const student=names.data?.find(s=>s.id===row.student_id);
    const meta=row.metadata;
    if(!student||!meta||!row.message_body)return;
    const sent=row.status!=="prepared"||Boolean(row.sent_at);
    const push=(message:string)=>messages.push({queueId:[meta.cancelled_date,meta.source_schedule_id,student.id].join("/"),delivery:row.status==="read"?"Okundu":row.status==="delivered"?"Teslim edildi":meta.delivery_confirmation==="user_confirmed"?"Kullanıcı onayı":"",studentId:student.id,studentName:student.first_name+" "+student.last_name,recipient:row.recipient,message,
      sent,opened:Boolean(meta.opened_at),groupLabel:meta.group_id,typeLabel:meta.notice_type==="planned_makeup_closure"?"Telafi":meta.notice_type==="trial_closure"?"Deneme":"Ders",
      oldNormalEndDate:meta.old_normal_end_date||null,newCompensationEndDate:meta.new_compensation_end_date||null,compensationDate:meta.compensation_date||null});
    if(readOnly||sent||meta.opened_at||!meta.reason){push(row.message_body);return;}
    const old=meta.reason==="Hijyen tedbiri / tesis kararı" && row.message_body.includes("*havuz yönetiminin aldığı hijyen tedbiri* nedeniyle")?"havuz yönetiminin aldığı hijyen tedbiri":meta.reason;
    const marker="*"+old+"* nedeniyle";
    if(!row.message_body.includes(marker)){push(row.message_body);return;}
    const message=row.message_body.replace(marker,"*"+label+"* nedeniyle");
    if(message!==row.message_body){
      const saved=await db.from("message_logs").update({message_body:message,metadata:{...meta,reason}})
        .eq("organization_id",org).eq("id",row.id).eq("status","prepared").is("sent_at",null)
        .is("metadata->>opened_at",null).eq("message_body",row.message_body).select("id").maybeSingle();
      if(saved.error||!saved.data)return;
    }
    push(message);
  }));
  if(!readOnly)revalidatePath("/ders-operasyonlari/gecmis");
  return {messages:messages.sort((a,b)=>a.studentName.localeCompare(b.studentName,"tr")),blocked:rows.length-messages.length};
}

export async function verifyFirstDraft(id:string,body:string,studentId:string){
 const profile=await requireProfile([...ALLOWED_ROLES]);
 const org=profile.organization_id;
 if(!org||!UUID_RE.test(id)||!UUID_RE.test(studentId))return false;
 const db=await createClient();
 const {data,error}=await db.from('message_logs').select('metadata,message_body').eq('organization_id',org).eq('id',id).eq('student_id',studentId).eq('template_key','starting_lesson_cancellation').eq('status','prepared').maybeSingle();
 const meta=data?.metadata as {group_id?:string;cancelled_date?:string}|null;
 if(error||data?.message_body!==body||!meta?.group_id||!meta.cancelled_date)return false;
 const check=await db.from('student_enrollments').select('id').eq('organization_id',org).eq('student_id',studentId).eq('group_id',meta.group_id).eq('start_date',meta.cancelled_date).eq('status','active').eq('start_confirmation_required',true).is('actual_started_at',null).limit(1);
 return !check.error&&Boolean(check.data?.length)
}

export async function checkExistingCancellations(jobs:{scheduleId:string;cancelledDate:string}[]){
 const profile=await requireProfile([...ALLOWED_ROLES]),org=profile.organization_id;
 if(!org||!Array.isArray(jobs)||!jobs.length||jobs.length>200||jobs.some(j=>!UUID_RE.test(j.scheduleId)||!/^\d{4}-\d\d-\d\d$/.test(j.cancelledDate)))return -1;
 const db=await createClient();
 let count=0;
 for(const date of new Set(jobs.map(j=>j.cancelledDate))){
 const r=await db.from('student_activity_logs').select('id',{count:'exact',head:true}).eq('organization_id',org).eq('activity_type','lesson_cancellation_compensation').eq('old_value->>cancelled_lesson_date',date).in('source_id',jobs.filter(j=>j.cancelledDate===date).map(j=>j.scheduleId));
 if(r.error||r.count===null)return -1;
 count+=r.count
 }
 return count
}
