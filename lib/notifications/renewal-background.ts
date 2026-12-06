import type { SupabaseClient } from "@supabase/supabase-js";
import { loadRenewalDecisionQueue } from "@/lib/enrollment/renewal-decision-queue";
import { createNotification } from "./create-notification";

const eventKey = "renewal_decision_required";

export async function runRenewalBackground(client: SupabaseClient, organizationId: string) {
  const queue = await loadRenewalDecisionQueue(client, organizationId);
  const pending = queue.filter((item) => !item.passiveRequestPending);
  const activeIds = new Set(pending.map((item) => item.enrollmentId));
  const { data: existing, error } = await client.from("system_notifications")
    .select("id,entity_id").eq("organization_id", organizationId)
    .eq("event_key", eventKey).eq("is_read", false);
  if (error) throw error;
  const resolved = (existing || []).filter((row) => !activeIds.has(row.entity_id)).map((row) => row.id);
  if (resolved.length) {
    const { error: updateError } = await client.from("system_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("organization_id", organizationId).in("id", resolved);
    if (updateError) throw updateError;
  }
  let created = 0, pushSent = 0, pushFailed = 0;
  for (const item of pending) {
    const result = await createNotification({
      organizationId,
      category: "preregistration",
      eventKey,
      title: item.remainingLessons === 0 ? "Ders hakkı bitti" : "Kayıt dönemi sona erdi",
      body: [item.name, item.plannedEndDate].filter(Boolean).join(" · "),
      severity: "warning",
      studentId: item.studentId,
      entityId: item.enrollmentId,
      entityType: "student_enrollment",
      targetPath: `/ogrenciler/${item.studentId}?bildirim=yenileme`,
      dedupeKey: `${eventKey}:${item.enrollmentId}`,
      push: true,
    });
    if (result.notificationIds.length) created++;
    pushSent += result.push.sent;
    pushFailed += result.push.failed;
  }
  return { created, resolved: resolved.length, pushSent, pushFailed };
}
