import { normalizeAssistantText } from "./commands";

export function attendanceCommand(text: string) {
  const normalized = normalizeAssistantText(text);
  const status = /\b(?:gelmedi(?:ler)?|katilmadi(?:lar)?)\b/.test(normalized) ? "absent" : "present";
  const mixed = status === "absent" && /\b(?:geldi(?:ler)?|katildi(?:lar)?)\b/.test(normalized);
  let names = normalized
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b(?:saat\s+)?\d{1,2}[:.]\d{2}(?:['’](?:da|de|ta|te))?/g, " ")
    .replace(/\b(?:yoklama\w*|seans\w*|ders\w*|bugun|dun|geldi(?:ler)?|gelmedi(?:ler)?|katildi(?:lar)?|katilmadi(?:lar)?|kaydet|isle|al|ogrenciler|kursiyerler|hocam)\b/g, " ")
    .replace(/^[\s:–-]+|[\s.!?:]+$/g, "");
  const colon = names.indexOf(":");
  if (colon >= 0) names = names.slice(colon + 1);
  const time = normalized.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  return {
    status: status as "present" | "absent",
    names: names.split(/[,;\n]|\bve\b/).map(name => name.trim()).filter(Boolean),
    time: time ? `${time[1].padStart(2, "0")}:${time[2]}` : undefined,
    yesterday: /\bdun\b/.test(normalized),
    mixed,
  };
}

export function matchAttendanceNames(names: string[], roster: { id: string; name: string }[]) {
  const matched: string[] = [];
  const unresolved: string[] = [];
  for (const name of names) {
    const key = normalizeAssistantText(name).replace(/\s+/g, " ").trim();
    const options = roster.filter(student => {
      const candidate = normalizeAssistantText(student.name).replace(/\s+/g, " ").trim();
      return candidate === key || (!key.includes(" ") && candidate.split(" ")[0] === key);
    });
    if (options.length === 1) matched.push(options[0].id);
    else unresolved.push(name);
  }
  return { matched: [...new Set(matched)], unresolved };
}
