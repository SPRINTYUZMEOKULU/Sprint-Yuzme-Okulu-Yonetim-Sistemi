"use server";

import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { settingsAdmin } from "@/lib/settings/server";
import { createNotification } from "@/lib/notifications/create-notification";

type TaskEvent = "payment_due" | "renewal_decision_required";

export async function updateNotificationTask(
  studentId: string,
  enrollmentId: string,
  event: TaskEvent,
  operation: "status" | "claim" | "release" | "complete",
) {
  const profile = await requireProfile(["owner", "admin", "branch_manager", "registration_staff", "accounting"]);
  if (!profile.organization_id || !profile.is_active || !["payment_due", "renewal_decision_required"].includes(event)
    || (event === "renewal_decision_required" && profile.role === "accounting")
    || !["status", "claim", "release", "complete"].includes(operation)) {
    return { ok: false, message: "Bu işlem için yetkiniz bulunmuyor." };
  }
  const organizationId = profile.organization_id;
  const userClient = await createClient();
  const { data: enrollment } = await userClient.from("student_enrollments").select("id,student_id,payment_due_date")
    .eq("organization_id", organizationId).eq("id", enrollmentId).eq("student_id", studentId).maybeSingle();
  if (!enrollment) return { ok: false, message: "Kursiyerin kayıt dönemi doğrulanamadı." };

  const db = settingsAdmin();
  const taskKey = event === "payment_due" ? `${event}:${enrollment.id}:${enrollment.payment_due_date}` : `${event}:${enrollment.id}`;
  const notifications = () => {
    const query = db.from("system_notifications").select("id,recipient_profile_id,is_read")
      .eq("organization_id", organizationId).eq("event_key", event)
      .eq("student_id", studentId).eq("entity_id", enrollment.id);
    return event === "payment_due" ? query.eq("metadata->>payment_due_date", enrollment.payment_due_date) : query;
  };
  const { data: notices, error: noticeError } = await notifications();
  if (noticeError || !notices?.some((row) => row.recipient_profile_id === profile.id)) {
    return { ok: false, message: "Bu bildirim hesabınız için doğrulanamadı." };
  }

  const tasks = () => db.from("shared_notification_tasks");
  const getTask = () => tasks().select("claimed_by,completed_at").eq("organization_id", organizationId).eq("task_key", taskKey);
  if (operation === "status") {
    const { data, error } = await getTask().maybeSingle();
    if (error) return { ok: false, message: "Ortak işlem durumu alınamadı." };
    return { ok: true, completed: Boolean(data?.completed_at), mine: data?.claimed_by === profile.id, busy: Boolean(data) };
  }
  if (operation === "claim") {
    if (!notices.some((row) => row.recipient_profile_id === profile.id && !row.is_read)) {
      return { ok: false, message: "Bu işlem artık beklemiyor." };
    }
    const { error } = await tasks().insert({ organization_id: organizationId, task_key: taskKey, claimed_by: profile.id });
    if (!error) return { ok: true };
    if (error.code !== "23505") return { ok: false, message: "İşlem ayırtılamadı. Tekrar deneyin." };
    const { data } = await getTask().maybeSingle();
    return { ok: false, message: data?.completed_at
      ? "Bu bilgilendirme daha önce tamamlandı."
      : "Bu bilgilendirme şu anda işlemde." };
  }
  if (operation === "release") {
    const { error } = await tasks().delete().eq("organization_id", organizationId)
      .eq("task_key", taskKey).eq("claimed_by", profile.id).is("completed_at", null);
    return error ? { ok: false, message: "İşlem serbest bırakılamadı." } : { ok: true };
  }
  const { data: completed, error: completionError } = await db.rpc("complete_shared_notification_task", {
    p_organization_id: organizationId,
    p_task_key: taskKey,
    p_actor_id: profile.id,
    p_notification_ids: notices.map((row) => row.id),
  });
  if (completionError || !completed) return { ok: false, message: "İşlem tamamlanamadı veya daha önce tamamlandı." };

  const recipients = [...new Set(notices.flatMap((row) =>
    row.recipient_profile_id && row.recipient_profile_id !== profile.id ? [row.recipient_profile_id] : [],
  ))];
  const { data: student } = await userClient.from("students").select("first_name,last_name")
    .eq("organization_id", organizationId).eq("id", studentId).maybeSingle();
  let notificationFailed = false;
  if (recipients.length) {
    try {
      const result = await createNotification({
        organizationId,
        recipientProfileIds: recipients,
        category: event === "payment_due" ? "finance" : "preregistration",
        eventKey: "shared_notification_task_completed",
        title: "İşlem tamamlandı",
        body: `${profile.full_name || "Yetkili personel"} · ${student?.first_name || ""} ${student?.last_name || ""} · ${event === "payment_due" ? "Ödeme" : "Kayıt yenileme"} mesajı`,
        severity: "success",
        studentId,
        entityId: enrollment.id,
        entityType: "student_enrollment",
        createdBy: profile.id,
        targetPath: "/bildirimler",
        dedupeKey: `shared_notification_task_completed:${taskKey}`,
        // Keep an audit entry for other recipients without creating a second task.
        historyOnly: true,
        push: false,
      });
      notificationFailed = !result.ok || result.push.failed > 0;
    } catch {
      notificationFailed = true;
    }
  }
  return { ok: true, completed: true, message: notificationFailed
    ? "İşlem tamamlandı. Bildirim tesliminin bir bölümü doğrulanamadı."
    : "İşlem tamamlandı." };
}
