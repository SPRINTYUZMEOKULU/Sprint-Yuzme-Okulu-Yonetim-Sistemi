import type { SupabaseClient } from "@supabase/supabase-js";
import { createNotification } from "./create-notification";

import { currentPaymentDues, paymentDueBody } from "./current-payment-dues";

export async function runPaymentBackground(supabase: SupabaseClient, organizationId: string, today: string) {
  const dues = await currentPaymentDues(supabase, organizationId, today);
  const existing = [];
  for (let offset = 0; ; offset += 500) {
    const {data, error} = await supabase.from("system_notifications")
      .select("id,entity_id,is_read,metadata,recipient_profile_id,recipient_user_id,body").eq("organization_id",organizationId)
      .eq("event_key","payment_due").eq("is_read",false).order("id").range(offset,offset+499);
    if (error) throw error;
    existing.push(...data);
    if (data.length < 500) break;
  }
  const dueKey=(entityId:unknown,dueDate:unknown)=>`${String(entityId||"")}:${String(dueDate||"")}`;
  const activeDueKeys = new Set(Array.from(dues, ([id,item]) => dueKey(id,item.dueDate)));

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
  for (const [periodId, due] of dues) {
    const studentName = due.name;
    const body = paymentDueBody(studentName, due.amount);
    const outdated = existing.filter(row => row.entity_id === periodId && row.metadata?.payment_due_date === due.dueDate && row.body !== body);
    if (outdated.length) {
      const {error} = await supabase.from("system_notifications").update({body,message:body}).eq("organization_id",organizationId).in("id",outdated.map(row=>row.id));
      if (error) throw error;
    }
    const result = await createNotification({
      organizationId,
      category: "finance",
      eventKey: "payment_due",
      title: "Ödeme tarihi geldi",
      body,
      pushPreview: studentName || undefined,
      severity: "warning",
      priority: "high",
      studentId: due.studentId,
      sourceType: "student_enrollment",
      sourceId: periodId,
      entityType: "student_enrollment",
      entityId: periodId,
      targetPath: `/ogrenciler/${due.studentId}?bildirim=odeme`,
      metadata: { payment_due_date: due.dueDate },
      dedupeKey: `payment_due:${dueKey(periodId, due.dueDate)}`,
      push: true,
    });
    if (result.notificationIds.length) created++;
    pushSent += result.push.sent;
    pushFailed += result.push.failed;
  }
  return { created, resolved: staleIds.length, pushSent, pushFailed };
}
