"use server";

import { revalidatePath } from "next/cache";
import { createNotification } from "@/lib/notifications/create-notification";
import { assistantReminderType, istanbulReminderTime } from "@/lib/assistant/reminder";
import { assistantAccess } from "./access";

export async function scheduleAssistantReminder(title: string, localTime: string, requestId: string, kind: "message" | "note" = "message") {
  const access = await assistantAccess();
  if (!access || (kind === "message" ? access.profile.role !== "owner" : kind !== "note" || access.profile.role === "guardian")) return { error: "Hatırlatma oluşturma yetkiniz yok." };
  if (typeof title !== "string" || typeof localTime !== "string" || typeof requestId !== "string" ||
      !title.trim() || title.length > 120 || !/^[a-f0-9-]{36}$/i.test(requestId)) {
    return { error: "Geçerli bir başlık ve tarih girin." };
  }
  const reminderAt = istanbulReminderTime(localTime);
  if (!reminderAt) return { error: "İstanbul saatine göre ileri bir tarih ve saat seçin." };

  try {
    const result = await createNotification({
      organizationId: access.profile.organization_id,
      title: kind === "message" ? "Mesaj taslağı hatırlatması" : "SprintOS not hatırlatması",
      body: title.trim(),
      category: "system",
      notificationType: assistantReminderType,
      createdBy: access.userId,
      recipientProfileIds: [access.userId],
      targetPath: kind === "message" ? `/yapay-zeka?islem=mesaj&hatirlatma=${requestId}` : "/bildirimler",
      metadata: { reminder_at: reminderAt },
      dedupeKey: `assistant-reminder:${requestId}`,
      push: false,
    });
    if (!result.ok) return { error: "Hatırlatma kaydedilemedi. Sistem bildirimi tercihlerinizi kontrol edin." };
    revalidatePath("/bildirimler");
    return { reminderAt };
  } catch {
    return { error: "Hatırlatma kaydedilemedi. Tekrar deneyin." };
  }
}
