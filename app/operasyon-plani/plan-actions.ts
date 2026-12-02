"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/profile";
import { isLessonDate, loadPersonnelSessions } from "@/lib/personnel/sessions";
import { createClient } from "@/lib/supabase/server";

export type PlanResult = { error?: string; message?: string };

function slotKey(session: { branch_id: string; start_time: string; end_time: string }) {
  return [session.branch_id, session.start_time, session.end_time].join("|");
}

export async function updateOperationPlan(_: PlanResult, data: FormData): Promise<PlanResult> {
  const profile = await requireProfile(["owner", "admin", "branch_manager"]);
  const organizationId = profile.organization_id;
  const date = String(data.get("date") || "");
  const id = String(data.get("schedule") || "");
  const operation = String(data.get("operation") || "");
  if (!organizationId || !isLessonDate(date) || !["note", "lane", "publish", "copy"].includes(operation)) {
    return { error: "Tarih veya işlem geçersiz." };
  }

  const db = await createClient();
  try {
    const sessions = await loadPersonnelSessions(db, organizationId, date);
    const selected = sessions.find((session) => session.id === id);
    if (!selected) return { error: "Bu tarihte geçerli seans bulunamadı." };
    const { data: preferences, error: preferenceError } = await db.from("lesson_shared_session_preferences")
      .select("schedule_id,mode,lane_label").eq("organization_id", organizationId);
    if (preferenceError) throw preferenceError;
    const separate = new Set((preferences || []).filter((row) => row.mode === "separate").map((row) => row.schedule_id));
    const slotFor = (rows: typeof sessions, head: typeof selected) =>
      head.makeup_date || separate.has(head.id)
        ? [head]
        : rows.filter((row) => !row.makeup_date && !separate.has(row.id) && slotKey(row) === slotKey(head));
    const slot = slotFor(sessions, selected);
    const plans = db.from("operation_session_plans");
    const keys = (scheduleId: string, lessonDate = date) => ({
      organization_id: organizationId, schedule_id: scheduleId, lesson_date: lessonDate,
    });
    const options = { onConflict: "organization_id,schedule_id,lesson_date", defaultToNull: false };

    if (operation === "copy") {
      const targetDate = String(data.get("target_date") || "");
      if (!isLessonDate(targetDate) || targetDate === date) return { error: "Kopyalamak için farklı bir tarih seçin." };
      const [targets, saved] = await Promise.all([
        loadPersonnelSessions(db, organizationId, targetDate),
        plans.select("schedule_id,note,lane_label").eq("organization_id", organizationId)
          .eq("lesson_date", date).in("schedule_id", slot.map((row) => row.id)),
      ]);
      if (saved.error) throw saved.error;
      const targetHead = targets.find((row) => !row.makeup_date && row.group_id === selected.group_id && slotKey(row) === slotKey(selected));
      const targetSlot = targetHead ? slotFor(targets, targetHead) : [];
      const groups = new Set(slot.map((row) => row.group_id));
      if (slot.some((row) => row.makeup_date) || groups.size !== slot.length ||
        targetSlot.length !== slot.length || new Set(targetSlot.map((row) => row.group_id)).size !== groups.size ||
        targetSlot.some((row) => !groups.has(row.group_id))) {
        return { error: "Hedef tarihte aynı şube, saat ve gruplarla eşleşen bir normal seans olmalı." };
      }
      const rows = targetSlot.map((target) => {
        const source = slot.find((row) => row.group_id === target.group_id)!;
        const plan = saved.data?.find((row) => row.schedule_id === source.id);
        return {
          ...keys(target.id, targetDate),
          note: plan?.note ?? null,
          lane_label: plan?.lane_label ?? preferences?.find((row) => row.schedule_id === source.id)?.lane_label ?? null,
        };
      });
      const { error } = await plans.insert(rows);
      if (error?.code === "23505") return { error: "Hedef tarihte kayıtlı bir plan var. Kopyalama uygulanmadı." };
      if (error) throw error;
      revalidatePath("/operasyon-plani");
      return { message: "Seans notu ve kulvarlar hedef tarihe taslak olarak kopyalandı." };
    }

    const value = String(data.get("value") || "").trim();
    if (value.length > (operation === "lane" ? 80 : 2000)) return { error: "Girilen metin çok uzun." };
    const timestamp = new Date().toISOString();
    const rows = operation === "lane"
      ? [{ ...keys(selected.id), lane_label: value, published_at: null, published_by: null }]
      : operation === "note"
        ? slot.map((row) => ({ ...keys(row.id), note: value || null, published_at: null, published_by: null }))
        : slot.map((row) => ({ ...keys(row.id), published_at: timestamp, published_by: profile.id }));
    const { error } = await plans.upsert(rows, options);
    if (error) throw error;
    revalidatePath("/operasyon-plani");
    return { message: operation === "publish" ? "Seans planı yayımlandı." : "Değişiklik kaydedildi." };
  } catch (error) {
    console.error("Operation plan update failed", error);
    return { error: "Seans planı kaydedilemedi. Tekrar deneyin." };
  }
}
