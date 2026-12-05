"use server";

import { assistantAccess } from "./access";
import { findGuide, type Guide } from "@/lib/assistant/guide";

type Mode = "guide" | "training" | "progress" | "message";
export type AssistantReply = { text: string; guide?: Guide; copy?: boolean };
const draftInstructions = {
  training: "Türkçe yüzme antrenmanı taslağı üret. Verilen seviyeyi, hedefi ve süreyi kullan. Isınma, ana çalışma ve kapanışı süreleriyle ver. Toplam süreyi koru. Çocuklar için eğitmen gözetimine uygun, seviyeye uyarlanabilir çalışmalar öner.",
  progress: "Verilen gözlemlerden veliye yönelik kısa Türkçe gelişim raporu taslağı hazırla. Gözlem, üzerinde çalışılan beceri ve sonraki hedefi açıkça belirt. Öğrenci adı, sonuç veya seviye atlama kararı uydurma.",
  message: "Verilen amaç ve ayrıntılardan kısa, doğal Türkçe WhatsApp mesajı taslağı hazırla. Eksik ad, seans veya tarih alanlarını köşeli parantezle göster. Varsayılan bilgi uydurma.",
};

export async function askAssistant(mode: Mode, question: string, context: string): Promise<AssistantReply> {
  if (typeof question !== "string" || typeof context !== "string" || !question.trim() || question.length > 1800 || context.length > 180) {
    return { text: "Sorunuzu 1–1800 karakter arasında yazın." };
  }
  const access = await assistantAccess();
  if (!access) return { text: "Asistanı kullanmak için SprintOS oturumunuzu açın." };

  if (mode === "guide") {
    const guide = findGuide(question, context, access.profile.role === "guardian");
    return guide
      ? { text: guide.title, guide }
      : { text: "İlgili rehberi bulamadım. Ekran adını ve karşılaştığınız durumu yazın. Örneğin “Yoklama ekranında öğrenci görünmüyor.”" };
  }
  if (access.profile.role !== "owner" || !Object.hasOwn(draftInstructions, mode)) {
    return { text: "Yapay zekâ taslakları sistem sahibi hesabına açıktır." };
  }
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { text: "Yapay zekâ bağlantısı henüz etkinleştirilmemiş. SprintOS Rehberi ve kayıt inceleme kullanılabilir." };

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(18_000),
      body: JSON.stringify({
        model: process.env.SPRINTOS_AI_MODEL || "gpt-4.1-mini",
        instructions: `${draftInstructions[mode]} Yalnızca taslak metni döndür. İşlem yapıldığına veya sisteme kaydedildiğine dair iddiada bulunma.`,
        input: question.trim(),
        max_output_tokens: 700,
        store: false,
      }),
    });
    if (!response.ok) return { text: "Taslak şu anda hazırlanamadı. Tekrar deneyin." };
    const result = await response.json() as { output?: { content?: { type: string; text?: string }[] }[] };
    const text = result.output?.flatMap(item => item.content ?? [])
      .filter(item => item.type === "output_text").map(item => item.text ?? "").join("\n").trim();
    return text ? { text, copy: true } : { text: "Taslak oluşturulamadı. Hedefi biraz daha ayrıntılı yazıp tekrar deneyin." };
  } catch {
    return { text: "Yapay zekâ bağlantısı yanıt vermedi. Tekrar deneyin." };
  }
}
