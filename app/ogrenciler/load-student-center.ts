import "server-only";
import { requiresStartConfirmation, chargeablePackageDebt } from "@/lib/students/start-status";
import { attendanceSummary, loadStudentAttendance, otherPackageMakeupCount } from "@/lib/students/attendance-summary";
import { participationDays, participationWeekday } from "@/lib/lesson-operations/participation";
import { loadLessonRightsContext, rightsForEnrollment } from "@/lib/students/lesson-rights-context";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { StudentListItem } from "./students-client";

function createFinanceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Supabase finans bağlantısı yapılandırılmamış.");
  }

  return createAdminClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type BranchRow = {
  id: string;
  name: string;
};

type GroupRow = {
  id: string;
  branch_id: string | null;
  name: string;
  course_type: string | null;
};

type PackageRow = {
  id: string;
  name: string;
  lesson_count: number | null;
  price: number | null;
};

export type ScheduleRow = {
  id: string;
  group_id: string | null;
  weekday: number | null;
  start_time: string | null;
  end_time: string | null;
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

function timeText(value?: string | null) {
  return value ? value.slice(0, 5) : "";
}

function toNumber(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function latestByStudent<T extends { student_id?: string | null }>(
  rows: T[]
) {
  const map = new Map<string, T>();

  for (const row of rows) {
    if (!row.student_id || map.has(row.student_id)) continue;
    map.set(row.student_id, row);
  }

  return map;
}

export async function loadStudentCenter(organizationId: string) {
  const supabase = await createClient();
  const financeSupabase = createFinanceClient();
  const [
    studentsResult,
    passiveCountResult,
    branchesResult,
    groupsResult,
    packagesResult,
    schedulesResult,
  ] = await Promise.all([
    supabase
      .from("students")
      .select(
        `
        id,
        first_name,
        last_name,
        student_number,
        birth_date,
        status,
        swimming_level,
        branch_id,
        phone,
        guardian_phone,
        guardian_name,
        email,
        guardian_email,
        preferred_group_id,
        preferred_package_id,
        created_at,
        is_deleted
        `
      )
      .eq("organization_id", organizationId)
      .eq("is_deleted", false)
      .or("status.neq.passive,status.is.null")
      .order("created_at", { ascending: false })
      .limit(2000),

    // Only the count is needed here; archived profiles load in their own center.
    supabase.from("students")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("is_deleted", false)
      .eq("status", "passive"),

    supabase
      .from("branches")
      .select("id,name")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name"),

    supabase
      .from("training_groups")
      .select("id,branch_id,name,course_type")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name"),

    supabase
      .from("course_packages")
      .select("id,name,lesson_count,price")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("lesson_count"),

    supabase
      .from("lesson_schedules")
      .select("id,group_id,weekday,start_time,end_time")
      .eq("organization_id", organizationId)
      .eq("is_active", true),
  ]);

  if (studentsResult.error) throw studentsResult.error;

  const students = studentsResult.data || [];
  const studentIds = students.map((student) => student.id);

  // Read-only page: calculate only the loaded enrollments below.
  // Do not run an organization-wide enrollment UPDATE on every list refresh.

  const [
    enrollmentsResult,
    membershipsResult,
    attendancePlansResult,
    paymentSummariesResult,
    studentPaymentsResult,
    compensationPlansResult,
    lastAttendanceResult,
    notesResult,
    noteRemindersResult,
    noteCompletionsResult,
  ] = studentIds.length
    ? await Promise.all([
        supabase
          .from("student_enrollments")
          .select("*")
          .in("student_id", studentIds)
          .in("status", ["active", "scheduled"])
          .order("created_at", { ascending: false }),

        supabase
          .from("student_group_memberships")
          .select("*")
          .in("student_id", studentIds)
          .eq("is_active", true)
          .order("started_at", { ascending: false }),

        supabase
          .from("student_attendance_plans")
          .select("*")
          .in("student_id", studentIds)
          .eq("is_active", true)
          .order("created_at", { ascending: false }),

        financeSupabase
          .from("student_payment_summary")
          .select("*")
          .eq("organization_id", organizationId)
          .in("student_id", studentIds),

        financeSupabase
          .from("student_payments")
          .select("student_id,enrollment_id,amount,payment_status,cancelled_at,received_at,created_at")
          .eq("organization_id", organizationId)
          .in("student_id", studentIds)
          .order("received_at", { ascending: false })
          .limit(10000),

        supabase
          .from("student_compensation_lessons")
          .select(
            "id,student_id,enrollment_id,status,lesson_date,target_group_id,target_schedule_id"
          )
          .in("student_id", studentIds)
          .eq("status", "planned")
          .order("lesson_date", { ascending: true }),

        loadStudentAttendance(supabase, organizationId, studentIds),

        supabase
          .from("student_notes")
          .select("id,student_id,note_type,target,body,created_at")
          .eq("organization_id", organizationId)
          .in("student_id", studentIds)
          .order("created_at", { ascending: false })
          .limit(5000),

        supabase
          .from("student_activity_logs")
          .select("id,student_id,source_id,reminder_at,reminder_completed")
          .eq("organization_id", organizationId)
          .in("student_id", studentIds)
          .eq("activity_type", "student_note_reminder")
          .eq("source_type", "student_note")
          .eq("reminder_completed", false)
          .not("reminder_at", "is", null)
          .order("reminder_at", { ascending: true })
          .limit(5000),
        supabase.from("student_timeline_events")
          .select("student_id,description")
          .eq("organization_id", organizationId)
          .in("student_id", studentIds)
          .eq("title", "Öğrenci notu tamamlandı"),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];

  const secondaryErrors = [
    enrollmentsResult.error,
    membershipsResult.error,
    attendancePlansResult.error,
    paymentSummariesResult.error,
    studentPaymentsResult.error,
    compensationPlansResult.error,
    lastAttendanceResult.error,
    notesResult.error,
    noteRemindersResult.error,
    noteCompletionsResult.error,
  ].filter(Boolean);

  if (secondaryErrors.length) {
    console.error(
      "Öğrenci Merkezi ek verileri kısmen yüklenemedi:",
      secondaryErrors
    );
  }

  const branches = (branchesResult.data || []) as BranchRow[];
  const groups = (groupsResult.data || []) as GroupRow[];
  const packages = (packagesResult.data || []) as PackageRow[];
  const schedules = (schedulesResult.data || []) as ScheduleRow[];

  const branchMap = new Map(
    branches.map((branch) => [branch.id, branch.name])
  );

  const groupMap = new Map(
    groups.map((group) => [group.id, group])
  );

  const packageMap = new Map(
    packages.map((coursePackage) => [
      coursePackage.id,
      coursePackage,
    ])
  );

  const scheduleMap = new Map(
    schedules.map((schedule) => [schedule.id, schedule])
  );

  const schedulesByGroup = new Map<string, ScheduleRow[]>();

  for (const schedule of schedules) {
    if (!schedule.group_id) continue;

    const current = schedulesByGroup.get(schedule.group_id) || [];
    current.push(schedule);
    schedulesByGroup.set(schedule.group_id, current);
  }

  // Keep the existing SQL consumption rules without updating archived students.
  // Bound concurrency so a larger list cannot flood the database connection pool.
  const currentEnrollments = (enrollmentsResult.data || []).filter((row: any) => row.status === "active");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  const frozenIds = new Set(currentEnrollments.filter(row => row.freeze_restart_pending && row.freeze_start_date <= today).map(row => row.student_id));
  if (passiveCountResult.error) throw new Error("Pasif öğrenci sayısı alınamadı.");
  const enrollmentMap = latestByStudent(currentEnrollments as any[]);
  // Only the newest active enrollment appears on a student's card.
  const listedEnrollments = [...enrollmentMap.values()].filter(row => !frozenIds.has(row.student_id));
  async function verifyCounters() {
    if(!listedEnrollments.length)return;
    const counts=new Map<string,number>();
    for(let start=0;start<listedEnrollments.length;start+=200){
      const batch=listedEnrollments.slice(start,start+200);
      const result=await supabase.rpc("sprint_schedule_counts",{p_org:organizationId,p_ids:batch.map(e=>e.id)});
      if(result.error||!Array.isArray(result.data))break;
      for(const row of result.data)if(Number.isInteger(row.used_count))counts.set(row.enrollment_id,row.used_count);
    }
    // Retain verified counts, including zero. Only retry missing entries.
    const missing = listedEnrollments.filter(e => !counts.has(e.id));
    for (const e of listedEnrollments) {
      if (counts.has(e.id)) e.used_lessons = counts.get(e.id)!;
    }
    if (!missing.length) return;
    let next = 0;
    async function worker() {
      while (next < missing.length) {
        const enrollment = missing[next++];
        const result = await supabase.rpc("scheduled_used_lessons", { p_enrollment_id: enrollment.id });
        if (result.error) throw new Error("Ders sayacı doğrulanamadı: " + result.error.message);
        enrollment.used_lessons = result.data;
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, missing.length) }, worker));
  }
  const [rightsContext, freezeRequests, mediaResult] = await Promise.all([
    loadLessonRightsContext(supabase, organizationId, studentIds),
    studentIds.length
      ? supabase.from("approval_requests").select("entity_id,student_id")
        .eq("organization_id", organizationId).eq("request_type", "enrollment_freeze")
        .eq("status", "pending").in("student_id", studentIds)
      : { data: [], error: null },
    financeSupabase.from("sprint_media_current").select("student_id,choices,recorded_at,source").eq("organization_id",organizationId),
    verifyCounters(),
  ]);
  const pendingFreezeEnrollments = new Set((freezeRequests.data || [])
    .filter(row => enrollmentMap.get(row.student_id)?.id === row.entity_id)
    .map(row => row.entity_id));
  const scheduledMap = latestByStudent((enrollmentsResult.data || []).filter((row:any) => row.status === "scheduled") as any[]);

  const membershipMap = latestByStudent(
    (membershipsResult.data || []) as any[]
  );

  const attendancePlanMap = latestByStudent(
    (attendancePlansResult.data || []) as any[]
  );

  const paymentSummaryMap = latestByStudent(
    (paymentSummariesResult.data || []) as any[]
  );

  // Öğrenci Merkezi ile Dijital Kursiyer Dosyası aynı finans kaynağını kullanmalı.
  // Aktif paket tahsilatını doğrudan student_payments üzerinden enrollment bazında
  // topluyoruz; böylece ödenmiş aktif paket, eski/özet view verisi nedeniyle
  // "Ödeme Bekleniyor" görünmez.
  const receivedByEnrollment = new Map<string, number>();

  for (const row of (studentPaymentsResult.data || []) as any[]) {
    if (
      !row?.enrollment_id ||
      row?.cancelled_at ||
      row?.payment_status === "cancelled"
    ) {
      continue;
    }

    const enrollmentId = String(row.enrollment_id);
    receivedByEnrollment.set(
      enrollmentId,
      (receivedByEnrollment.get(enrollmentId) || 0) + toNumber(row.amount)
    );
  }


  const plannedCompensationCount = new Map<string, number>();
  const nextCompensationMap = new Map<string, any>();

  for (const row of (compensationPlansResult.data || []) as any[]) {
    if (!row.student_id || !row.enrollment_id) continue;
    const periodKey = `${row.student_id}:${row.enrollment_id}`;
    plannedCompensationCount.set(periodKey, (plannedCompensationCount.get(periodKey) || 0) + 1);
    if (!nextCompensationMap.has(periodKey)) nextCompensationMap.set(periodKey, row);
  }

  const attendanceByStudent = new Map<string, any[]>();
  const lastAttendanceMap = new Map<string, any>();
  const lastAbsentMap = new Map<string, any>();
  const completedNoteIds = new Set<string>();
  for (const row of noteCompletionsResult.data || []) {
    const match = /^SPRINT_NOTE_COMPLETED:([a-f0-9-]{36})\n/i.exec(row.description || "");
    if (match) completedNoteIds.add(match[1]);
  }
  // Renewal events stay in history. The schedule owns their card display.
  const hiddenRenewalIds = new Set<string>();
  const noteRows = ((notesResult.data || []) as any[]).filter((row) => {
    if (row.target?.startsWith("renewal:")) {
      hiddenRenewalIds.add(String(row.id));
      return false;
    }
    return !completedNoteIds.has(String(row.id));
  });
  const latestNoteMap = latestByStudent(noteRows);
  const noteByIdMap = new Map<string, any>(
    noteRows.filter((row) => row?.id).map((row) => [String(row.id), row]),
  );
  const noteCountMap = new Map<string, number>();
  const activeReminderMap = new Map<string, any>();

  for (const row of noteRows) {
    if (!row.student_id) continue;
    noteCountMap.set(row.student_id, (noteCountMap.get(row.student_id) || 0) + 1);
  }

  for (const row of (noteRemindersResult.data || []) as any[]) {
    if (!row.student_id || completedNoteIds.has(String(row.source_id)) || hiddenRenewalIds.has(String(row.source_id)) || activeReminderMap.has(row.student_id)) continue;
    activeReminderMap.set(row.student_id, row);
  }

  for (const row of (lastAttendanceResult.data || []) as any[]) {
    if (!row.student_id) continue;

    const studentRows = attendanceByStudent.get(row.student_id);
    if (studentRows) studentRows.push(row);
    else attendanceByStudent.set(row.student_id, [row]);

    if (!lastAttendanceMap.has(row.student_id)) {
      lastAttendanceMap.set(row.student_id, row);
    }

    if (row.status === "absent" && !lastAbsentMap.has(row.student_id)) {
      lastAbsentMap.set(row.student_id, row);
    }
  }

  const permissions=new Map((mediaResult.data||[]).map(row=>[row.student_id,row] as const));
  const preparedStudents: StudentListItem[] = students.filter(student => !frozenIds.has(student.id)).map(
    (student) => {
      const enrollment = enrollmentMap.get(student.id) as any;
      const membership = membershipMap.get(student.id) as any;
      const candidatePlan = attendancePlanMap.get(student.id) as any;
      const attendancePlan = candidatePlan?.enrollment_id === enrollment?.id ? candidatePlan : null;

      const paymentSummary = paymentSummaryMap.get(student.id) as any;
      const attendanceRows = attendanceByStudent.get(student.id) ?? [];
      const lastAttendance = lastAttendanceMap.get(student.id) as any;
      const lastAbsent = lastAbsentMap.get(student.id) as any;
      const nextCompensation = nextCompensationMap.get(`${student.id}:${enrollment?.id || ""}`) as any;
      const latestNote = latestNoteMap.get(student.id) as any;
      const activeNoteReminder = activeReminderMap.get(student.id) as any;
      const reminderNote = activeNoteReminder?.source_id
        ? noteByIdMap.get(String(activeNoteReminder.source_id))
        : undefined;
      const nextCompensationSchedule = nextCompensation?.target_schedule_id
        ? scheduleMap.get(nextCompensation.target_schedule_id)
        : undefined;
      const nextCompensationGroup = nextCompensation?.target_group_id
        ? groupMap.get(nextCompensation.target_group_id)
        : undefined;

      const groupId =
        membership?.group_id ??
        enrollment?.group_id ??
        attendancePlan?.group_id ??
        student.preferred_group_id ??
        null;

      const selectedGroup = groupId
        ? groupMap.get(groupId)
        : undefined;

      const branchId =
        selectedGroup?.branch_id ??
        student.branch_id ??
        enrollment?.branch_id ??
        null;

      const packageId =
        enrollment?.package_id ??
        student.preferred_package_id ??
        null;

      const selectedPackage = packageId
        ? packageMap.get(packageId)
        : undefined;

      const normalTotal = toNumber(
        enrollment?.total_lessons ??
          selectedPackage?.lesson_count ??
          0
      );

      const rights=rightsForEnrollment(rightsContext,enrollment,toNumber(rightsContext.balances.get(student.id) ?? 0));
      const usedLessons=rights.used;
      const normalRemaining=rights.normal;
      const compensationBalance=rights.compensation;
      const totalRemaining=rights.total;

      const regularSchedules = groupId
        ? schedulesByGroup.get(groupId) || []
        : [];

      const selectedWeekdays = participationDays(
        attendancePlan?.selected_weekdays, enrollment?.lesson_weekdays,
        regularSchedules.map(schedule => schedule.weekday),
      );
      const studentSchedules = regularSchedules.filter(schedule =>
        selectedWeekdays.includes(participationWeekday(schedule.weekday)),
      );

      const scheduleText = studentSchedules
        .slice()
        .sort((a, b) => {
          const dayA = participationWeekday(a.weekday);
          const dayB = participationWeekday(b.weekday);

          if (dayA !== dayB) return dayA - dayB;

          return String(a.start_time || "").localeCompare(
            String(b.start_time || "")
          );
        })
        .map((schedule) => {
          const day =
            DAY_NAMES[participationWeekday(schedule.weekday)] || "Ders";
          const start = timeText(schedule.start_time);
          const end = timeText(schedule.end_time);

          return `• ${day} — ${start}${
            end ? `–${end}` : ""
          }`.trim();
        })
        .join("\n");

      const startDate =
        attendancePlan?.start_date ??
        enrollment?.start_date ??
        null;

      const normalEndDate =
        attendancePlan?.normal_planned_end_date ??
        enrollment?.planned_end_date ??
        null;

      const compensationEndDate = rights.endDate ?? normalEndDate;

      const activeEnrollmentId = enrollment?.id
        ? String(enrollment.id)
        : "";

      const activePackagePrice = toNumber(
        selectedPackage?.price ??
          paymentSummary?.package_total ??
          paymentSummary?.package_amount ??
          0
      );

      const activeTotalReceived = activeEnrollmentId
        ? toNumber(receivedByEnrollment.get(activeEnrollmentId))
        : toNumber(paymentSummary?.total_received ?? 0);

      const hasActivePackagePrice = activePackagePrice > 0;
      const outstandingBalance = !enrollment || requiresStartConfirmation(enrollment,today) ? 0 : hasActivePackagePrice
        ? chargeablePackageDebt(enrollment,activePackagePrice,activeTotalReceived,today)
        : toNumber(
            paymentSummary?.outstanding_balance ??
              paymentSummary?.remaining_amount ??
              paymentSummary?.balance_due ??
              0
          );

      const paymentStatus = !enrollment || requiresStartConfirmation(enrollment,today) ? "none" : hasActivePackagePrice
        ? outstandingBalance <= 0.01
          ? "paid"
          : "waiting_payment"
        : paymentSummary?.payment_status ??
          paymentSummary?.status ??
          null;

      return {
        id: student.id,
        student_number: student.student_number || null,
        media:mediaResult.error?null:{values:permissions.get(student.id)?.choices?.values||{},date:permissions.get(student.id)?.recorded_at,source:permissions.get(student.id)?.source},
        birth_date: student.birth_date || null,

        first_name: student.first_name || "",
        last_name: student.last_name || "",

        status: student.status || null,
        freeze_request_pending: pendingFreezeEnrollments.has(enrollment?.id),
        renewal_start_date: scheduledMap.get(student.id)?.start_date || null,
        renewal_end_date: scheduledMap.get(student.id)?.planned_end_date || null,
        renewal_days: Array.isArray(scheduledMap.get(student.id)?.lesson_weekdays)
          ? new Set(scheduledMap.get(student.id)?.lesson_weekdays).size : null,
        renewal_lessons: scheduledMap.get(student.id)?.total_lessons || null,
        enrollment_id: enrollment?.id || null,
        enrollment_start_date: enrollment?.start_date || null,
        start_confirmation_required: Boolean(enrollment?.start_confirmation_required),
        actual_started_at: enrollment?.actual_started_at || null,
        swimming_level: student.swimming_level || null,

        branch_id: branchId,
        branch_name: branchId
          ? branchMap.get(branchId) || null
          : null,

        group_id: groupId,
        group_name: selectedGroup?.name || null,
        course_type: selectedGroup?.course_type || null,

        package_name: selectedPackage?.name || null,
        package_lesson_count: normalTotal,

        compensation_lessons: compensationBalance,
        planned_compensation_lessons:
          plannedCompensationCount.get(`${student.id}:${enrollment?.id || ""}`) || 0,

        used_lessons: usedLessons,
        attendance_summary: lastAttendanceResult.error ? null : attendanceSummary(attendanceRows, enrollment),
        other_package_makeups: otherPackageMakeupCount(attendanceRows, enrollment),
        normal_remaining_lessons: normalRemaining,
        total_remaining_lessons: totalRemaining,
        remaining_lessons: totalRemaining,

        schedule_text: scheduleText || null,
        schedule_weekdays: studentSchedules
          .map((schedule) => participationWeekday(schedule.weekday))
          .filter((day) => Number.isInteger(day)),
        schedule_slots: studentSchedules.map((schedule) => ({
          id: schedule.id,
          weekday: participationWeekday(schedule.weekday),
          start_time: schedule.start_time || null,
          end_time: schedule.end_time || null,
        })),

        start_date: startDate,
        normal_end_date: normalEndDate,
        compensation_end_date: compensationEndDate,
        last_makeup_date: rights.lastMakeupDate,
        end_date: compensationEndDate,

        phone: student.phone || null,
        guardian_phone: student.guardian_phone || null,
        guardian_name: student.guardian_name || null,
        email: student.email || null,
        guardian_email: student.guardian_email || null,

        payment_status: paymentStatus,
        payment_total_received: activeTotalReceived,
        payment_package_outstanding: outstandingBalance,
        payment_extra_outstanding: toNumber(
          paymentSummary?.extra_outstanding ?? 0
        ),
        payment_outstanding: outstandingBalance,
        last_payment_at:
          paymentSummary?.last_payment_at ?? null,

        last_attendance_date:
          lastAttendance?.lesson_date ?? null,
        last_attendance_status:
          lastAttendance?.status ?? null,
        last_absent_date:
          lastAbsent?.lesson_date ?? null,

        next_compensation_date:
          nextCompensation?.lesson_date ?? null,
        next_compensation_group:
          nextCompensationGroup?.name ?? null,
        next_compensation_start_time:
          nextCompensationSchedule?.start_time ?? null,
        next_compensation_end_time:
          nextCompensationSchedule?.end_time ?? null,

        latest_note_id: latestNote?.id ?? null,
        latest_note_body: latestNote?.body ?? null,
        latest_note_type: latestNote?.note_type ?? null,
        latest_note_created_at: latestNote?.created_at ?? null,
        note_count: noteCountMap.get(student.id) || 0,
        active_note_reminder_at: activeNoteReminder?.reminder_at ?? null,
        active_note_reminder_id: activeNoteReminder?.id ?? null,
        active_note_reminder_note_body: reminderNote?.body ?? null,
        active_note_reminder_note_id: reminderNote?.id ?? null,

        created_at: student.created_at || null,
      };
    }
  );

  return { preparedStudents, branches, groups, schedules, passiveCount: (passiveCountResult.count ?? 0) + frozenIds.size,
    lessonRightsIncomplete: Boolean(enrollmentsResult.error || branchesResult.error || freezeRequests.error) };
}
