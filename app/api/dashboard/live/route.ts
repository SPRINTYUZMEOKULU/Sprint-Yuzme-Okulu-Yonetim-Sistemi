import { currentPaymentDues } from "@/lib/notifications/current-payment-dues";
import { openStudentObligations, remainingObligation } from "@/lib/payments/student-open-debt";
import { cancellationSummary, reconcileCancellationMessages } from "@/lib/dashboard/cancellation-summary";
import { partitionAttendance } from "@/lib/dashboard/attendance-followup";
import { pastAttendance, historyStart, ATTENDANCE_HISTORY_DAYS } from "@/lib/dashboard/past-attendance";
import { dailyProgram } from "@/lib/dashboard/session-summary";
import { attendanceRoster } from "@/lib/attendance/roster";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { filterEffectivelyActiveSchedules } from "@/lib/schedules/effective";
import { awaitingEnrollmentStart, nextRegisteredLesson, lessonClosed } from "@/lib/enrollment/starting";
import { scheduleWeekdaysForDate, weekdayForDate } from "@/lib/schedules/weekday";

export const dynamic = "force-dynamic";

function turkeyDateParts() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(formatter.formatToParts(new Date()).map((part) => [part.type, part.value]));
  const iso = `${parts.year}-${parts.month}-${parts.day}`;
  return { iso, weekday: weekdayForDate(iso), month: Number(parts.month), date: Number(parts.day) };
}

function phoneForWhatsApp(value?: string | null) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("90")) return digits;
  if (digits.startsWith("0")) return `90${digits.slice(1)}`;
  if (digits.length === 10) return `90${digits}`;
  return digits;
}

export async function GET() {
  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
    "registration_staff",
    "accounting",
    "coach",
  ]);

  if (!profile.organization_id) {
    return NextResponse.json({ ok: false, error: "Kurum bilgisi bulunamadı." }, { status: 400 });
  }

  const supabase = await createClient();
  const today = turkeyDateParts();

  let studentFollowupQuery=supabase.from("alerts").select("id,title,description,action_url,created_at").eq("organization_id",profile.organization_id).eq("alert_type","attendance_reminder").eq("source_table","student_notes").in("status",["open","in_progress"]).order("created_at",{ascending:false}).limit(20);
  if(profile.role==="coach"&&!profile.is_super_user)studentFollowupQuery=studentFollowupQuery.eq("assigned_to",profile.id);
  const [branchesResult, groupsResult, schedulesResult, enrollmentsResult, attendanceResult, attendanceEverResult, transferStartedResult, studentsResult, approvalsResult, cashResult, alertsResult, preregResult, celebrationsResult, membershipsResult, compensationResult, reminderNotesResult, studentFollowupsResult, lessonApprovalsResult, startPeriodsResult, closedSlots] = await Promise.all([
    supabase.from("branches").select("id,name,is_active").eq("organization_id", profile.organization_id).eq("is_active", true),
    supabase.from("training_groups").select("id,branch_id,name,is_active").eq("organization_id", profile.organization_id).eq("is_active", true),
    supabase.from("lesson_schedules").select("id,branch_id,group_id,coach_id,weekday,start_time,end_time,is_active").eq("organization_id", profile.organization_id).in("weekday", scheduleWeekdaysForDate(today.iso)).eq("is_active", true).order("start_time"),
    supabase.from("student_enrollments").select("id,student_id,branch_id,group_id,start_date,planned_end_date,payment_due_date,created_at,updated_at,lesson_weekdays,total_lessons,used_lessons,status,start_confirmation_required,actual_started_at,freeze_start_date,freeze_resume_date,freeze_restart_pending").eq("organization_id", profile.organization_id).eq("status", "active").order("created_at", { ascending: false }),
    supabase.from("attendance_records").select("id,student_id,group_id,schedule_id,status,lesson_date,coach_note").eq("organization_id", profile.organization_id).eq("lesson_date", today.iso),
    supabase.from("attendance_records").select("student_id,enrollment_id,lesson_date,status")
      .eq("organization_id", profile.organization_id).in("status", ["present", "absent", "excused"]),
    supabase.from("student_activity_logs").select("student_id").eq("organization_id", profile.organization_id).eq("activity_type", "legacy_transfer_manager_confirmed"),
    supabase.from("students").select("id,first_name,last_name,birth_date,phone,guardian_phone,guardian_name,branch_id,status").eq("organization_id", profile.organization_id).eq("is_deleted", false),
    supabase.from("approval_requests").select("id", { count: "exact", head: true }).eq("organization_id", profile.organization_id).eq("status", "pending"),
    supabase.from("student_payments").select("id", { count: "exact", head: true }).eq("organization_id", profile.organization_id).eq("cash_handover_status", "handoff_pending"),
    supabase.from("alerts").select("id", { count: "exact", head: true }).eq("organization_id", profile.organization_id).eq("status", "open"),
    supabase.from("students").select("id", { count: "exact", head: true }).eq("organization_id", profile.organization_id).eq("status", "pre_registration"),
    supabase.from("birthday_celebrations").select("id,student_id,celebration_year,status,sent_at,sent_by").eq("organization_id", profile.organization_id).eq("celebration_year", Number(today.iso.slice(0, 4))).eq("status", "sent"),
    supabase.from("student_group_memberships").select("student_id,group_id,is_active").eq("organization_id", profile.organization_id).eq("is_active", true),
    supabase.from("student_compensation_lessons").select("student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status").eq("organization_id", profile.organization_id).in("status", ["planned", "completed"]).eq("lesson_date", today.iso),
    supabase.from("alerts").select("id,title,description,status,created_at")
      .eq("organization_id", profile.organization_id).eq("alert_type", "attendance_reminder")
      .like("description", `${today.iso} · %`).order("created_at", { ascending: false }),
    studentFollowupQuery,
    supabase.from("lesson_adjustment_requests").select("id",{count:"exact",head:true}).eq("organization_id",profile.organization_id).eq("status","pending"),
    // Scheduled renewals belong to the starting list, never to the active attendance roster.
    supabase.from("student_enrollments")
      .select("id,status,lesson_weekdays,student_id,group_id,start_date,created_at,start_confirmation_required,actual_started_at")
      .eq("organization_id", profile.organization_id).in("status", ["active", "scheduled"])
      .order("created_at", { ascending: false }),
    supabase.from("lesson_session_exceptions").select("lesson_date,schedule_id,group_id,branch_id")
      .eq("organization_id",profile.organization_id).eq("lesson_date",today.iso).in("exception_type",["cancelled","not_held","pool_closed","frozen"]),
  ]);

  const pastStart = historyStart(today.iso);
  async function readHistory(table: string, columns: string, dateColumn: string) {
    const rows: any[] = [];
    for (let offset = 0; ; offset += 1000) {
      const response = await supabase.from(table).select(columns)
        .eq("organization_id", profile.organization_id).gte(dateColumn, pastStart).lt(dateColumn, today.iso)
        .order("id").range(offset, offset + 999);
      if (response.error) return { data: [], error: response.error };
      rows.push(...(response.data || []));
      if ((response.data || []).length < 1000) return { data: rows, error: null };
    }
  }
  const [historySchedules, historyRecords, historyClosures, historyFollowups, historyMakeups] = await Promise.all([
    supabase.from("lesson_schedules").select("id,branch_id,group_id,weekday,start_time,end_time,is_active,created_at")
      .eq("organization_id", profile.organization_id).eq("is_active", true),
    readHistory("attendance_records", "id,student_id,group_id,schedule_id,lesson_date,status", "lesson_date"),
    readHistory("calendar_events", "id,event_date,event_type,status,start_time,end_time", "event_date"),
    readHistory("student_compensation_lessons","id,student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status","lesson_date"),
    readHistory("attendance_followups", "id,branch_id,lesson_date,start_time,status,updated_at", "lesson_date"),
  ]);
  async function readCancellationData(table: string, columns: string, dateColumn: string, kindColumn: string, kind: string) {
    const rows: any[] = [];
    for (let offset=0; ; offset+=1000) {
      const result=await supabase.from(table).select(columns).eq("organization_id",profile.organization_id)
        .eq(kindColumn,kind).gte(dateColumn,pastStart).lte(dateColumn,today.iso).order("id").range(offset,offset+999);
      if(result.error)return {data:[],error:result.error};
      rows.push(...(result.data||[]));
      if((result.data||[]).length<1000)return {data:rows,error:null};
    }
  }
  const [cancellationsResult,cancellationMessagesResult]=await Promise.all([
    readCancellationData("student_activity_logs","id,student_id,source_id,old_value,new_value,performed_at","old_value->>cancelled_lesson_date","activity_type","lesson_cancellation_compensation"),
    readCancellationData("message_logs","id,student_id,status,metadata,message_body","metadata->>cancelled_date","template_key","lesson_cancellation_compensation")
  ]);
  const capturedMessages: any[] = [];
  for(let offset=0; ; offset+=1000) {
    const result=await supabase.from("message_logs").select("id,student_id,message_body,metadata")
      .eq("organization_id",profile.organization_id).contains("metadata",{source:"global_whatsapp_capture",source_path:"/ders-operasyonlari",delivery_confirmation:"whatsapp_opened"})
      .gte("prepared_at",`${pastStart}T00:00:00+03:00`).order("id").range(offset,offset+999);
    if(result.error) break;
    capturedMessages.push(...(result.data||[]));
    if((result.data||[]).length<1000) break;
  }
  const cancellationMessages = reconcileCancellationMessages(cancellationMessagesResult.data, capturedMessages);
  const historyAvailable = !cancellationsResult.error && !historySchedules.error && !historyRecords.error && !historyClosures.error && !historyFollowups.error && !historyMakeups.error;

  const rosterError = closedSlots.error || cancellationsResult.error || branchesResult.error || groupsResult.error || schedulesResult.error || membershipsResult.error || compensationResult.error || studentsResult.error || enrollmentsResult.error || attendanceResult.error;
  if (rosterError) return NextResponse.json({ ok: false, error: "Yoklama özeti yüklenemedi." }, { status: 500 });

  const branches = branchesResult.data || [];
  const groups = groupsResult.data || [];
  const schedules = filterEffectivelyActiveSchedules(
    schedulesResult.data || [],
    branchesResult.data || [],
    groupsResult.data || []
  ).filter(slot=>!lessonClosed(slot,today.iso,closedSlots.data||[]));
  const enrollments = enrollmentsResult.data || [];
  const attendance = attendanceResult.data || [];
  const rosterStudents = studentsResult.data || [];
  const students = rosterStudents.filter((student) => student.status === "active");

  const branchMap = new Map(branches.map((row) => [row.id, row.name]));
  const groupMap = new Map(groups.map((row) => [row.id, row.name]));
  const attendanceByStudent = new Map<string, NonNullable<typeof attendanceEverResult.data>>();
  for (const row of attendanceEverResult.data || []) {
    const key = String(row.student_id);
    const records = attendanceByStudent.get(key) ?? [];
    records.push(row);
    attendanceByStudent.set(key, records);
  }
  const transferStarted = new Set((transferStartedResult.data || []).map((row: any) => String(row.student_id)).filter(Boolean));
  const latestEnrollmentByStudent = new Map<string, any>();

  for (const enrollment of enrollments) {
    const studentId = String(enrollment.student_id || "");
    if (studentId && !latestEnrollmentByStudent.has(studentId)) latestEnrollmentByStudent.set(studentId, enrollment);
  }

  const groupSessions = schedules.map((schedule) => {
    const roster = attendanceRoster({students: rosterStudents, enrollments, memberships: membershipsResult.data || [], compensationLessons: compensationResult.data || []}, schedule.group_id || "", schedule.id, today.iso, today.weekday);
    const enrolled = new Set(roster.students.map((student) => student.id));
    const recorded = new Set(
      attendance
        .filter((row) => row.schedule_id === schedule.id || (!row.schedule_id && row.group_id === schedule.group_id))
        .map((row) => row.student_id)
        .filter((studentId) => enrolled.has(studentId))
    );
    const studentCount = enrolled.size;
    const attendanceCount = recorded.size;
    const blockedCount = roster.students.filter((student) => {
      const enrollment = roster.enrollmentByStudent.get(student.id);
      return !recorded.has(student.id) && !roster.compensationIds.has(student.id)
        && Math.max(0, Number(enrollment?.total_lessons || 0) - Number(enrollment?.used_lessons || 0)) <= 0;
    }).length;
    const cancellation = cancellationSummary(schedule.id,today.iso,cancellationsResult.data,cancellationMessages);
    const missingCount = roster.students.filter(student=>!cancellation.studentIds.includes(student.id) && !recorded.has(student.id) && (roster.compensationIds.has(student.id) || Number(roster.enrollmentByStudent.get(student.id)?.total_lessons||0)>Number(roster.enrollmentByStudent.get(student.id)?.used_lessons||0))).length;
    const attendanceComplete = attendanceCount > 0 && missingCount === 0;
    const records = attendance.filter((row) => recorded.has(row.student_id)
      && (row.schedule_id === schedule.id || (!row.schedule_id && row.group_id === schedule.group_id)));
    const statusByStudent = new Map(records.map((row) => [row.student_id, row.status]));
    const statusCounts = { present: 0, absent: 0, excused: 0 };
    for (const status of statusByStudent.values()) {
      if (status === "present" || status === "compensation") statusCounts.present++;
      else if (status === "absent") statusCounts.absent++;
      else if (status === "excused") statusCounts.excused++;
    }

    const branchName = branchMap.get(schedule.branch_id || "") || "Şube";
    const startTime = String(schedule.start_time || "").slice(0, 5);
    const context = `${today.iso} · ${branchName} · ${startTime}`;
    const notes = (reminderNotesResult.data || [])
      .filter((note) => String(note.description || "").split("\n")[0].trim() === context)
      .map((note) => ({ id: note.id, title: note.title, text: String(note.description || "").split("\n").slice(1).join("\n").trim(), status: note.status }));
    for (const row of records) {
      if (!row.coach_note?.trim()) continue;
      const student = rosterStudents.find((student) => student.id === row.student_id);
      notes.push({ id: `attendance-${row.id}`, title: student ? `${student.first_name || ""} ${student.last_name || ""}`.trim() : "Öğrenci yoklama notu", text: row.coach_note.trim(), status: "saved" });
    }

    return {
      cancellation,
      id: schedule.id,
      branchId: schedule.branch_id,
      branchName: branchMap.get(schedule.branch_id || "") || "Şube",
      groupId: schedule.group_id,
      groupName: groupMap.get(schedule.group_id || "") || "Grup",
      startTime: String(schedule.start_time || "").slice(0, 5),
      endTime: String(schedule.end_time || "").slice(0, 5),
      studentStates: roster.students.map((student) => {
        const enrollment = roster.enrollmentByStudent.get(student.id);
        return { id: student.id, status: statusByStudent.get(student.id) || null, blocked: !roster.compensationIds.has(student.id) && Math.max(0, Number(enrollment?.total_lessons || 0) - Number(enrollment?.used_lessons || 0)) <= 0 };
      }),
      studentCount,
      attendanceCount,
      attendanceComplete,
      missingCount,
      blockedCount,
      statusCounts,
      notes,
      notesAvailable: !reminderNotesResult.error,
    };
  });

  const {sessions,program} = dailyProgram(groupSessions);

  const celebrationMap = new Map((celebrationsResult.data || []).map((row: any) => [row.student_id, row]));

  const birthdays = students
    .filter((student) => {
      if (!student.birth_date) return false;
      const [, month, day] = String(student.birth_date).split("-").map(Number);
      return month === today.month && day === today.date;
    })
    .map((student) => {
      const birthYear = Number(String(student.birth_date).slice(0, 4));
      const currentYear = Number(today.iso.slice(0, 4));
      const phone = phoneForWhatsApp(student.guardian_phone || student.phone);
      const fullName = `${student.first_name || ""} ${student.last_name || ""}`.trim();
      const message = `🎂 *SPRİNT YÜZME OKULU*\n\nSevgili ${fullName}, doğum gününü kutluyor; sağlık, mutluluk ve başarı dolu nice güzel yaşlar diliyoruz. 🏊‍♂️🎉\n\n*Sprint Yüzme Okulu*`;
      const celebration = celebrationMap.get(student.id) as any;
      return {
        id: student.id,
        name: fullName,
        age: Number.isFinite(birthYear) ? Math.max(0, currentYear - birthYear) : null,
        branchName: branchMap.get(student.branch_id || "") || "",
        whatsappUrl: phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : null,
        celebrated: Boolean(celebration),
        celebratedAt: celebration?.sent_at || null,
        celebratedBy: celebration?.sent_by || null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));

  const pendingAttendance = sessions.filter((session) => session.missingCount > 0).length;

  // Başlangıç onayı bekleyen güncel dönem, eski yoklama ve aktarım geçmişinden
  // bağımsızdır. Başlatılmış dönemler bu sayaçtan çıkarılır.
  const scheduleByGroup = new Map<string, any[]>();
  for (const schedule of schedules) {
    const groupId = String(schedule.group_id || "");
    if (!groupId) continue;
    const rows = scheduleByGroup.get(groupId) || [];
    rows.push(schedule);
    scheduleByGroup.set(groupId, rows);
  }

  const startsAvailable = !startPeriodsResult.error && !attendanceEverResult.error && !transferStartedResult.error;
  const startPeriods = new Map<string, NonNullable<typeof startPeriodsResult.data>[number]>();
  for (const period of startPeriodsResult.data ?? []) {
    const key = String(period.student_id);
    if (!startPeriods.has(key)) startPeriods.set(key, period);
  }
  const beginningToday: Array<{studentId:string;name:string}> = [];
  for (const student of startsAvailable ? students : []) {
    const studentId = String(student.id);
    const period = startPeriods.get(studentId);
    if (!period?.group_id || (period.start_date && period.start_date > today.iso)) continue;
    if (!awaitingEnrollmentStart(period, today.iso, attendanceByStudent.get(studentId) ?? [], transferStarted.has(studentId))) continue;
    const slots = scheduleByGroup.get(String(period.group_id));
    if (!slots?.length) continue;
    const next = nextRegisteredLesson(slots, period.start_date, today.iso, period.lesson_weekdays);
    if (next?.date === today.iso) {
      beginningToday.push({studentId, name: [student.first_name, student.last_name].filter(Boolean).join(" ")});
    }
  }
  const todayStartingStudents = beginningToday.length;

  const history = partitionAttendance(historyAvailable ? pastAttendance({today:today.iso,
      schedules:filterEffectivelyActiveSchedules(historySchedules.data||[],branches,groups),
      students:rosterStudents,enrollments,memberships:membershipsResult.data||[],
      compensationLessons:historyMakeups.data,records:historyRecords.data||[],cancellations:cancellationsResult.data,closures:(historyClosures.data||[]).filter(row=>row.event_type==="pool_closure"&&row.status!=="cancelled"),branches,groups}) : [],
    (historyFollowups.data || []).map(row => ({ date: row.lesson_date, branchId: row.branch_id, time: String(row.start_time).slice(0, 5), status: row.status, updatedAt: row.updated_at })));

  // Financial reminders share this already-polled dashboard response; no new endpoint or cron.
  // Finance records must never be disclosed to coach-only profiles.
  const canViewFinance = ["owner", "admin", "branch_manager", "registration_staff", "accounting"].includes(profile.role);
  const dueItems: Array<{id:string;studentId:string;name:string;amount:number;kind:"installment"|"obligation"}> = [];
  let paymentDueAvailable = canViewFinance;
  if (canViewFinance) {
    try {
      const [dues, obligations] = await Promise.all([
        currentPaymentDues(supabase,profile.organization_id,today.iso),
        supabase.from("student_financial_obligations").select("id,student_id,title,obligation_type,amount,paid_amount,status")
          .eq("organization_id",profile.organization_id).eq("due_date",today.iso).not("status","in","(paid,cancelled,canceled)"),
      ]);
      if (obligations.error) throw obligations.error;
      for (const [id, due] of dues) {
        if (due.dueDate === today.iso) dueItems.push({id,studentId:due.studentId,name:due.name,amount:due.amount,kind:"installment"});
      }
      const names = new Map((studentsResult.data || []).filter(row => row.status === "active")
        .map(row => [row.id,[row.first_name,row.last_name].filter(Boolean).join(" ")]));
      for (const row of openStudentObligations(obligations.data || [])) {
        const name = names.get(row.student_id);
        if (name) dueItems.push({id:row.id,studentId:row.student_id,name,amount:remainingObligation(row),kind:"obligation"});
      }
    } catch (error) {
      console.error("Dashboard payment due read:",error);
      paymentDueAvailable = false;
    }
  }
  // Enrollment dates are operational follow-ups, NOT proof of an unpaid invoice.
  // Use the latest active period per student to avoid counting old renewed periods.
  const activeStudentNames = new Map((studentsResult.data || [])
    .filter(student => student.status === "active")
    .map(student => [String(student.id), [student.first_name, student.last_name].filter(Boolean).join(" ")]));
  const endingToday: Array<{studentId:string;name:string}> = [];
  for (const [studentId, enrollment] of latestEnrollmentByStudent) {
    const name = activeStudentNames.get(studentId);
    if (!name) continue;
    if (enrollment.planned_end_date === today.iso) endingToday.push({studentId,name});
  }
  const manualDueReview: Array<{studentId:string;name:string}> = [];
  const dueStudentCount = new Set(dueItems.map(item => item.studentId)).size;
  const dueTotal = dueItems.reduce((sum, item) => sum + item.amount, 0);
  const duePreview = Array.from(new Map(dueItems.map(item => [item.studentId, {studentId:item.studentId,name:item.name}])).values());

  return NextResponse.json({
    ok: true,
    startsAvailable,
    incompleteTasks: Boolean(approvalsResult.error || lessonApprovalsResult.error || cashResult.error ||
      alertsResult.error || preregResult.error || studentFollowupsResult.error),
    date: today.iso,
    program,
    sessions,
    studentFollowups: {available:!studentFollowupsResult.error,items:studentFollowupsResult.data||[]},
    cancellationMessagesAvailable: !cancellationMessagesResult.error,
    birthdays,
    paymentDue: {failed:canViewFinance && !paymentDueAvailable,available:paymentDueAvailable,count:dueStudentCount,total:dueTotal,preview:duePreview},
    registrationFollowups: canViewFinance ? {endingToday,beginningToday,manualDueReview} : null,
    pastAttendance: history.pending,
    closedPastAttendance: history.closed,
    canManagePastAttendance: ["owner", "admin", "branch_manager", "registration_staff"].includes(profile.role) || profile.is_super_user,
    historyAvailable,
    historyDays: ATTENDANCE_HISTORY_DAYS,
    summary: {
      todayLessons: program.slots,
      pendingAttendance,
      birthdays: birthdays.length,
      pendingApprovals: (approvalsResult.count || 0) + (lessonApprovalsResult.count || 0),
      pendingCash: cashResult.count || 0,
      openAlerts: alertsResult.count || 0,
      preRegistrations: preregResult.count || 0,
      todayStartingStudents,
    },
  });
}
