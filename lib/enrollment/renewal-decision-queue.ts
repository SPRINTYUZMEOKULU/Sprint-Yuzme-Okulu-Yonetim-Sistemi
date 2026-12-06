import type { SupabaseClient } from "@supabase/supabase-js";
import { loadLessonRightsContext, rightsForEnrollment } from "@/lib/students/lesson-rights-context";
import { enrollmentDateEnded, istanbulDate } from "@/lib/enrollment/dates";

export async function loadRenewalDecisionQueue(supabase: SupabaseClient, organizationId: string) {
  const { data: students, error: studentError } = await supabase
    .from("students")
    .select("id,first_name,last_name,student_number,status,is_deleted")
    .eq("organization_id", organizationId)
    .eq("is_deleted", false)
    .eq("status", "active");

  if (studentError) throw studentError;
  const ids = (students || []).map((s: any) => s.id);
  if (!ids.length) return [];

  const [enrollmentRes, balanceRes, requestRes, freezeRequestRes] = await Promise.all([
    supabase
      .from("student_enrollments")
      .select("id,student_id,group_id,total_lessons,used_lessons,start_date,planned_end_date,status,created_at,freeze_restart_pending,freeze_start_date")
      .eq("organization_id", organizationId)
      .in("student_id", ids)
      .in("status", ["active", "scheduled"])
      .order("created_at", { ascending: false }),
    supabase
      .from("student_lesson_balance")
      .select("student_id,compensation_lesson_balance")
      .in("student_id", ids),
    supabase
      .from("student_status_change_requests")
      .select("student_id,status,request_type,created_at")
      .eq("organization_id", organizationId)
      .in("student_id", ids)
      .eq("request_type", "deactivate")
      .eq("status", "pending"),
    supabase.from("approval_requests").select("entity_id")
      .eq("organization_id", organizationId).eq("request_type", "enrollment_freeze")
      .eq("status", "pending").in("student_id", ids),
  ]);

  const dataError = enrollmentRes.error || balanceRes.error || requestRes.error || freezeRequestRes.error;
  if (dataError) throw dataError;
  const latestEnrollment = new Map<string, any>();
  const scheduledIds = new Set((enrollmentRes.data || []).filter((row: any) => row.status === "scheduled").map((row: any) => row.student_id));
  for (const row of enrollmentRes.data || []) if (row.status === "active" && !latestEnrollment.has(row.student_id)) latestEnrollment.set(row.student_id, row);
  const balanceMap = new Map((balanceRes.data || []).map((row: any) => [row.student_id, Number(row.compensation_lesson_balance || 0)]));
  const pendingPassive = new Set((requestRes.data || []).map((row: any) => row.student_id));

  const rightsContext=await loadLessonRightsContext(supabase,organizationId,ids);
  const today = istanbulDate();
  const pendingFreezeEnrollments = new Set((freezeRequestRes.data || []).map(row => row.entity_id));
  const frozenIds = new Set((enrollmentRes.data || []).filter(row => row.status === "active" &&
    row.freeze_restart_pending && row.freeze_start_date && row.freeze_start_date <= today).map(row => row.student_id));

  const items = (students || []).flatMap((student: any) => {
    const enrollment = latestEnrollment.get(student.id);
    if (!enrollment || scheduledIds.has(student.id) || frozenIds.has(student.id) || pendingFreezeEnrollments.has(enrollment.id)) return [];
    const total = Number(enrollment.total_lessons || 0);
    const rights=rightsForEnrollment(rightsContext,enrollment,Number(balanceMap.get(student.id)||0));
    const used=rights.used;
    const remaining=rights.total;
    const endDate=rights.endDate;
    const endedByRights = total > 0 && remaining <= 0;
    const endedByDate = rights.compensation<=0 && enrollmentDateEnded(endDate, today);
    if (!endedByRights && !endedByDate) return [];
    return [{
      studentId: student.id,
      enrollmentId: enrollment.id,
      studentNumber: student.student_number || null,
      name: `${student.first_name || ""} ${student.last_name || ""}`.trim() || "Kursiyer",
      totalLessons: total,
      usedLessons: used,
      remainingLessons: remaining,
      plannedEndDate: endDate,
      reason: endedByRights ? "Ders hakkı tamamlandı" : "Kayıt dönemi sona erdi",
      passiveRequestPending: pendingPassive.has(student.id),
    }];
  });

  items.sort((a: any, b: any) => String(a.plannedEndDate || "9999-12-31").localeCompare(String(b.plannedEndDate || "9999-12-31")));
  return items;
}
