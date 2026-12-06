"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";
import { attendanceRoster } from "@/lib/attendance/roster";
import { coachStudentScope } from "@/lib/attendance/coach-roster";
import { requireProfile } from "@/lib/auth/profile";
import { createNotification } from "@/lib/notifications/create-notification";
import { isLessonDate, loadPersonnelSessions, sessionClock, sessionMinutes } from "@/lib/personnel/sessions";
import { normalizeAssistantText } from "@/lib/assistant/commands";
import { saveAttendance } from "@/app/yoklama/actions";
import { assistantAccess } from "./access";
import { assistantModuleAllowed } from "./module-access";

type AttendanceMark = "present" | "absent";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function loadSessions(date: string, scheduleId?: string) {
  const clock = sessionClock();
  if (typeof date !== "string" || !isLessonDate(date) || date > clock.date) throw new Error("Bugünün tarihini veya geçmiş bir ders tarihi seçin.");
  const access = await assistantAccess();
  if (!access || access.profile.role === "guardian") throw new Error("Yoklama yetkiniz bulunmuyor.");
  const profile = await requireProfile(["owner", "admin", "branch_manager", "registration_staff", "accounting", "coach"]);
  const org = access.profile.organization_id;
  if (!(await assistantModuleAllowed(access.userId, org, access.profile.role, "attendance"))) {
    throw new Error("Yoklama modülüne erişim yetkiniz bulunmuyor.");
  }
  const { db } = access;
  const [sessions, staff] = await Promise.all([
    loadPersonnelSessions(attendanceOperationsDb(), org, date),
    profile.base_role === "coach" && !profile.is_super_user
      ? db.from("staff").select("id").eq("organization_id", org).eq("auth_user_id", profile.id).eq("is_active", true).eq("login_enabled", true).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (staff.error) throw new Error("Eğitmen kaydı doğrulanamadı.");
  const coachIds = profile.base_role === "coach" && !profile.is_super_user
    ? new Set([profile.id, staff.data?.id].filter((id): id is string => Boolean(id))) : null;
  const eligible = sessions.filter(session => (!scheduleId || scheduleId === session.id) &&
    (date < clock.date || sessionMinutes(session.start_time) <= clock.minute));
  const groups = [...new Set(eligible.map(row => row.group_id))];
  const assignments = coachIds && groups.length ? await db.from("lesson_student_assignments")
    .select("schedule_id,group_id,student_id,coach_id,is_active").eq("organization_id", org).eq("is_active", true).in("group_id", groups)
    : { data: [], error: null };
  if (assignments.error) throw new Error("Öğrenci atamaları yüklenemedi.");
  const broad = (session: typeof eligible[number]) => coachIds && (coachIds.has(session.coach_id) ||
    coachIds.has(session.group.primary_coach_id) || [...session.coaches.keys()].some(id => coachIds.has(id)));
  const visible = eligible.filter(session => !coachIds || broad(session) ||
    coachStudentScope(assignments.data || [], session.id, session.group_id, coachIds, false, [])?.length);
  return { org, db, profile, coachIds, assignments: assignments.data ?? [], sessions: visible, broad };
}

export async function listAssistantAttendanceSessions(date: string) {
  try {
    const context = await loadSessions(date);
    const sessions = context.sessions.map(session => ({
      id: session.id,
      branch: session.branch.name as string,
      shortBranch: session.branch.short_name as string | null,
      group: session.group.name as string,
      time: String(session.start_time).slice(0, 5),
    })).sort((a, b) => a.time.localeCompare(b.time) || a.group.localeCompare(b.group, "tr"));
    return { sessions };
  } catch {
    return { error: "Seanslar yüklenemedi. Tarihi, oturumunuzu ve yoklama yetkinizi kontrol edin." };
  }
}

async function loadRoster(date: string, scheduleId: string) {
  if (typeof scheduleId !== "string" || !uuid.test(scheduleId)) throw new Error("Geçerli bir seans seçin.");
  const { org, db, profile, coachIds, assignments, sessions, broad } = await loadSessions(date, scheduleId);
  const session = sessions[0];
  if (!session) throw new Error("Bu tarihte erişebileceğiniz başlamış bir seans bulunamadı.");
  const [memberships, compensation, cancellations] = await Promise.all([
    db.from("student_group_memberships").select("student_id,group_id,is_active").eq("organization_id", org)
      .eq("group_id", session.group_id).eq("is_active", true),
    db.from("student_compensation_lessons").select("student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status")
      .eq("organization_id", org).eq("target_group_id", session.group_id).eq("lesson_date", date).in("status", ["planned", "completed"]),
    attendanceOperationsDb().from("student_activity_logs").select("student_id").eq("organization_id", org)
      .eq("activity_type", "lesson_cancellation_compensation").eq("source_id", scheduleId).eq("old_value->>cancelled_lesson_date", date),
  ]);
  if (memberships.error || compensation.error || cancellations.error) throw new Error("Seans listesi doğrulanamadı.");
  const ids = [...new Set([...(memberships.data || []), ...(compensation.data || [])].map(row => row.student_id))];
  const allowed = coachIds ? coachStudentScope(assignments, scheduleId, session.group_id, coachIds, Boolean(broad(session)), ids) : undefined;
  const cancelled = new Set(cancellations.data?.map(row => row.student_id));
  const scopedIds = ids.filter(id => (!allowed || allowed.includes(id)) && !cancelled.has(id));
  const [students, enrollments, saved] = scopedIds.length ? await Promise.all([
    db.from("students").select("id,first_name,last_name,status").eq("organization_id", org).eq("is_deleted", false).in("id", scopedIds),
    db.from("student_enrollments").select("id,student_id,group_id,status,total_lessons,used_lessons,lesson_weekdays,start_date,planned_end_date,created_at,updated_at,start_confirmation_required,actual_started_at,freeze_start_date,freeze_resume_date,freeze_restart_pending")
      .eq("organization_id", org).in("status", ["active", "scheduled", "completed"]).in("student_id", scopedIds),
    db.from("attendance_records").select("student_id,status").eq("organization_id", org).eq("lesson_date", date)
      .eq("group_id", session.group_id).eq("schedule_id", scheduleId).in("student_id", scopedIds),
  ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  if (students.error || enrollments.error || saved.error) throw new Error("Seans listesi veya mevcut yoklama yüklenemedi.");
  const roster = attendanceRoster({
    students: students.data || [], enrollments: enrollments.data || [],
    memberships: session.makeup_date ? [] : memberships.data || [], compensationLessons: compensation.data || [],
  }, session.group_id, scheduleId, date, new Date(`${date}T12:00:00Z`).getUTCDay() || 7);
  const savedByStudent = new Map((saved.data || []).map(row => [row.student_id, row.status]));
  const eligible = roster.students.filter(student => {
    const enrollment = roster.enrollmentByStudent.get(student.id);
    return savedByStudent.has(student.id) || roster.compensationIds.has(student.id) ||
      (enrollment?.status === "active" && Number(enrollment.total_lessons || 0) > Number(enrollment.used_lessons || 0));
  });
  return { org, profile, session, rows: eligible.map(student => ({
    id: student.id,
    name: [student.first_name, student.last_name].filter(Boolean).join(" "),
    enrollmentId: roster.enrollmentByStudent.get(student.id)?.id || null,
    makeup: roster.compensationIds.has(student.id),
    status: (savedByStudent.get(student.id) as string | undefined) ?? null,
  })) };
}

export async function assistantAttendanceRoster(date: string, scheduleId: string) {
  try {
    const { rows } = await loadRoster(date, scheduleId);
    return { rows: rows.map(({ id, name, status, makeup }) => ({ id, name, status, makeup })) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Seans listesi yüklenemedi." };
  }
}

export async function saveAssistantAttendance(date: string, scheduleId: string, studentIds: string[], mark: AttendanceMark) {
  if (!Array.isArray(studentIds) || !studentIds.length || studentIds.length > 100 ||
      studentIds.some(id => typeof id !== "string" || !uuid.test(id)) || !["present", "absent"].includes(mark)) {
    return { ok: false, message: "Kaydedilecek kursiyerleri ve yoklama durumunu seçin." };
  }
  try {
    const { org, profile, session, rows } = await loadRoster(date, scheduleId);
    const selected = [...new Set(studentIds)].map(id => rows.find(row => row.id === id));
    if (selected.some(row => !row || (row.makeup && mark === "absent"))) {
      return { ok: false, message: "Seçili kursiyerlerden biri bu işlem için uygun değil. Seans listesini yenileyin." };
    }
    const records = selected.flatMap(row => row ? [{
      studentId: row.id,
      enrollmentId: row.makeup ? null : row.enrollmentId,
      status: row.makeup ? "compensation" as const : mark,
      coachNote: null,
    }] : []);
    const result = await saveAttendance({
      branchId: session.branch_id, groupId: session.group_id, scheduleId, coachId: session.coach_id,
      lessonDate: date, records, addOnly: true,
    });
    if (!result.ok) return { ok: false, message: result.message };

    const signature = createHash("sha256").update(records.map(record => `${record.studentId}:${record.status}`).sort().join(",")).digest("hex");
    const targetPath = `/yoklama?date=${date}&scheduleId=${scheduleId}`;
    let notified = false;
    try {
      const notification = await createNotification({
        organizationId: org, title: "Yoklama kaydedildi",
        body: `${session.group.name} · ${String(session.start_time).slice(0, 5)} · ${records.length} kursiyer · ${date}`,
        category: "attendance", notificationType: "assistant_attendance_saved", severity: "success",
        sourceType: "schedule", sourceId: scheduleId, createdBy: profile.id, recipientProfileIds: [profile.id],
        targetPath, dedupeKey: `assistant-attendance:${profile.id}:${scheduleId}:${date}:${signature}`, push: true,
      });
      notified = notification.ok;
    } catch { /* The verified attendance is saved independently of notification delivery. */ }
    revalidatePath("/bildirimler");
    return { ok: true, message: notified ? result.message : `${result.message} Bildirim iletilemedi.`, targetPath };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Yoklama kaydedilemedi." };
  }
}

export async function assistantAttendanceDate(text: string) {
  const now = sessionClock().date;
  if (typeof text !== "string" || text.length > 1800) return now;
  const date = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (date) return date;
  return /\bdun\b/.test(normalizeAssistantText(text))
    ? new Date(Date.parse(`${now}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
    : now;
}
