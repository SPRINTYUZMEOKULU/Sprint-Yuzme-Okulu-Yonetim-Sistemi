import type { SupabaseClient } from "@supabase/supabase-js";
import { createNotification } from "./create-notification";

function amount(value: unknown) { const parsed = Number(value ?? 0); return Number.isFinite(parsed) ? parsed : 0; }

export async function runPaymentBackground(supabase: SupabaseClient, organizationId: string, today: string) {
  const { data: enrollments, error: enrollmentError } = await supabase.from("student_enrollments").select("id,student_id,package_id,payment_due_date,status").eq("organization_id",organizationId).eq("status","active").not("payment_due_date","is",null).lte("payment_due_date",today).order("payment_due_date",{ascending:true});
  if (enrollmentError) { throw enrollmentError; }
  const rows = enrollments || [];
  const enrollmentIds = rows.map((row:any)=>String(row.id));
  const studentIds = [...new Set(rows.map((row:any)=>String(row.student_id)).filter(Boolean))];
  const packageIds = [...new Set(rows.map((row:any)=>String(row.package_id||"")).filter(Boolean))];
  const [studentsResult,packagesResult,paymentsResult,existingResult] = await Promise.all([
    studentIds.length ? supabase.from("students").select("id,first_name,last_name").eq("organization_id",organizationId).eq("is_deleted",false).eq("status","active").in("id",studentIds) : Promise.resolve({data:[],error:null} as any),
    packageIds.length ? supabase.from("course_packages").select("id,name,price").eq("organization_id",organizationId).in("id",packageIds) : Promise.resolve({data:[],error:null} as any),
    enrollmentIds.length ? supabase.from("student_payments").select("id,enrollment_id,amount,payment_status").eq("organization_id",organizationId).in("enrollment_id",enrollmentIds).eq("payment_status","received") : Promise.resolve({data:[],error:null} as any),
    supabase.from("system_notifications").select("id,entity_id,is_read,metadata,recipient_profile_id,recipient_user_id").eq("organization_id",organizationId).eq("event_key","payment_due"),
  ]);
  if (studentsResult.error || packagesResult.error || paymentsResult.error || existingResult.error) { throw studentsResult.error || packagesResult.error || paymentsResult.error || existingResult.error; }
  const studentMap = new Map<string,any>((studentsResult.data||[]).map((row:any)=>[String(row.id),row]));
  const packageMap = new Map<string,any>((packagesResult.data||[]).map((row:any)=>[String(row.id),row]));
  const receivedByEnrollment = new Map<string,number>();
  for (const payment of paymentsResult.data||[]) { const key=String((payment as any).enrollment_id||""); receivedByEnrollment.set(key,(receivedByEnrollment.get(key)||0)+amount((payment as any).amount)); }
  const dueRows = rows.map((enrollment:any)=>{ const packageInfo=enrollment.package_id?packageMap.get(String(enrollment.package_id)):null; const total=amount(packageInfo?.price); const received=receivedByEnrollment.get(String(enrollment.id))||0; const remaining=Math.max(0,total-received); const student=studentMap.get(String(enrollment.student_id)); return {enrollment,packageInfo,student,total,received,remaining}; }).filter((item:any)=>item.student&&item.total>0&&item.remaining>0);

  const dueKey=(entityId:unknown,dueDate:unknown)=>`${String(entityId||"")}:${String(dueDate||"")}`;
  const activeDueKeys = new Set(dueRows.map((item:any)=>dueKey(item.enrollment.id,item.enrollment.payment_due_date)));
  const existing = existingResult.data || [];
  const routedKeys = new Set(existing.filter((row) => row.recipient_profile_id || row.recipient_user_id)
    .map((row) => dueKey(row.entity_id, row.metadata?.payment_due_date)));
  const staleIds = existing.filter((row) => {
    const key = dueKey(row.entity_id, row.metadata?.payment_due_date);
    return !row.is_read && (!activeDueKeys.has(key) ||
      (!row.recipient_profile_id && !row.recipient_user_id && routedKeys.has(key)));
  }).map((row) => row.id);
  if (staleIds.length) {
    const { error } = await supabase.from("system_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("organization_id", organizationId).in("id", staleIds);
    if (error) throw error;
  }
  let created = 0, pushSent = 0, pushFailed = 0;
  for (const { enrollment, student, remaining } of dueRows) {
    const studentName = [student.first_name, student.last_name].filter(Boolean).join(" ").trim();
    const result = await createNotification({
      organizationId,
      category: "finance",
      eventKey: "payment_due",
      title: "Ödeme tarihi geldi",
      body: `${studentName || "Kursiyer"} · ${remaining.toLocaleString("tr-TR")} TL ödeme bekleniyor.`,
      pushPreview: studentName || undefined,
      severity: "warning",
      priority: "high",
      studentId: enrollment.student_id,
      sourceType: "student_enrollment",
      sourceId: enrollment.id,
      entityType: "student_enrollment",
      entityId: enrollment.id,
      targetPath: `/ogrenciler/${enrollment.student_id}?bildirim=odeme`,
      metadata: { payment_due_date: enrollment.payment_due_date },
      dedupeKey: `payment_due:${dueKey(enrollment.id, enrollment.payment_due_date)}`,
      push: true,
    });
    if (result.notificationIds.length) created++;
    pushSent += result.push.sent;
    pushFailed += result.push.failed;
  }
  return { created, resolved: staleIds.length, pushSent, pushFailed };
}
