"use server";

import { assistantAccess } from "@/app/yapay-zeka/access";
import { generateAssistantText } from "@/lib/assistant/provider";
import { developmentReportBody, developmentSections } from "@/lib/attendance/development-report";

export async function polishDevelopmentDraft(input: Record<string, unknown>) {
  const access = await assistantAccess();
  if (access?.profile.role !== "coach") return { error: "Aktif eğitmen hesabı gerekiyor." };
  if (!input || typeof input !== "object" || !developmentReportBody(input)) return { error: "Üç rapor alanını doldurun." };
  const observations = Object.fromEntries(developmentSections.map(({ key }) => [key, String(input[key]).trim()]));
  try {
    const result = await generateAssistantText(
      "Türkçe veli gelişim raporunu kısa ve doğal şekilde düzenle. Yeni gözlem, isim veya beceri ekleme. Mevcut anlamı ve kesinlik derecesini koru. Yalnız düz JSON döndür: strengths, focus, goal. Her alan 900 karakterden kısa olsun.",
      JSON.stringify(observations),
    );
    const parsed = JSON.parse(result.replace(/^```(?:json)?\s*|\s*```$/g, "")) as typeof observations;
    if (!parsed || !developmentReportBody(parsed)) return { error: "Taslak düzenlenemedi. Gözlemleriniz korunuyor." };
    return { fields: { strengths: parsed.strengths, focus: parsed.focus, goal: parsed.goal } };
  } catch {
    return { error: "Taslak düzenlenemedi. Gözlemlerinizle önizlemeye devam edebilirsiniz." };
  }
}
