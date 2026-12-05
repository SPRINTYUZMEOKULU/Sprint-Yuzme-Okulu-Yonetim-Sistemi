"use server";

import { revalidatePath } from "next/cache";
import { createNotification } from "@/lib/notifications/create-notification";
import { assistantReminderType, istanbulReminderTime } from "@/lib/assistant/reminder";
import { assistantAccess } from "./access";

export async function scheduleAssistantReminder(title: string, localTime: string, requestId: string) {
  const access = await assistantAccess();
  if (!access || access.profile.role !== "owner") return { error: "Bu işlem için sistem sahibi hesabı gerekiyor." };
  if (typeof title !== "string" || typeof localTime !== "string" || typeof requestId !== "string" ||
      !title.trim() || title.length > 120 || !/^[a-f0-9-]{36}$/i.test(requestId)) {
    return { error: "Geçerli bir başlık ve tarih girin." };
  }
  const reminderAt = istanbulReminderTime(localTime);
  if (!reminderAt) return { error: "İstanbul saatine göre ileri bir tarih ve saat seçin." };

  try {
    const result = await createNotification({
      organizationId: access.profile.organization_id,
      title: "Mesaj taslağı hatırlatması",
      body: title.trim(),
      category: "system",
      notificationType: assistantReminderType,
      createdBy: access.userId,
      recipientProfileIds: [access.userId],
      targetPath: `/yapay-zeka?islem=mesaj&hatirlatma=${requestId}`,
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
