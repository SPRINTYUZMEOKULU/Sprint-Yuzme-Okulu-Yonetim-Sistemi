import { getVercelOidcToken, getVercelOidcTokenSync } from "@vercel/oidc";

export function assistantProviderConfigured() {
  if (process.env.OPENAI_API_KEY || process.env.AI_GATEWAY_API_KEY) return true;
  try { return Boolean(getVercelOidcTokenSync()); } catch { return false; }
}

export async function generateAssistantText(instructions: string, text: string, image?: string) {
  const directKey = process.env.OPENAI_API_KEY;
  const key = directKey || process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken();
  const base = directKey ? "https://api.openai.com/v1" : "https://ai-gateway.vercel.sh/v1";
  const response = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(18_000),
    body: JSON.stringify({
      model: directKey ? "gpt-4.1-mini" : "openai/gpt-4.1-mini",
      max_completion_tokens: 700,
      messages: [
        { role: "system", content: instructions },
        { role: "user", content: image ? [{ type: "text", text }, { type: "image_url", image_url: { url: image } }] : text },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Model çağrısı başarısız (${response.status}).`);
  const result = await response.json() as { choices?: { message?: { content?: string } }[] };
  const output = result.choices?.[0]?.message?.content?.trim();
  if (!output) throw new Error("Model boş yanıt döndürdü.");
  return output;
}
