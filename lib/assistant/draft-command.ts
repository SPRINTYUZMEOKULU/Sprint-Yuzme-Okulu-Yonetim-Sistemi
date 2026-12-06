import { normalizeAssistantText } from "./commands";

export function assistantDraftCommand(text: string) {
  const value = normalizeAssistantText(text);
  if (/\b(?:nerede|nasil|ac|goster)\b/.test(value)) return null;
  if (/\b(?:antrenman|ders) plan\w*|\bantrenman hazirla\b/.test(value)) return "training";
  if (/\bgelisim rapor\w*/.test(value)) return "progress";
  if (/\bseviye degerlendir\w*/.test(value)) return "level";
  if (/\bmesaj\w* (?:taslag\w*|hazirla|yaz)\b/.test(value)) return "message";
  return null;
}
