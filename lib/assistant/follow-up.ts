import { normalizeAssistantText } from "./commands";

type ListRow = { branch?: string | null; group?: string | null; time?: string };

export function assistantListFollowUp<T extends ListRow>(question: string, rows: T[]) {
  const value = normalizeAssistantText(question);
  const share = /\b(?:gonder|paylas|hazirla)\b/.test(value) && /\b(?:bunlari|bunu|liste\w*|egitmen\w*|hoca\w*)\b/.test(value);
  const filter = /\b(?:sadece|yalnizca|filtrele|suz)\b/.test(value);
  if (!share && !filter) return null;
  const hours = value.match(/\b([01]?\d|2[0-3])[.:]([0-5]\d)\b/);
  const time = hours ? hours[1].padStart(2, "0") + ":" + hours[2] : "";
  function match(field: "branch" | "group") {
    return [...new Set(rows.map(row => row[field]).filter((name): name is string => Boolean(name)))]
      .sort((a, b) => b.length - a.length)
      .find(name => value.includes(normalizeAssistantText(name)));
  }
  const branch = match("branch");
  const group = match("group");
  const recipient = share ? question.replace(/\b(?:bunları|bunu|listeyi|hepsini)\s+/giu, "").match(/([\p{L}]+(?: +[\p{L}]+)?) +Hoca(?:['’]ya|ya)?\b/iu)?.[1] : undefined;
  return { share, recipient, rows: rows.filter(row => (!time || row.time === time) && (!branch || row.branch === branch) && (!group || row.group === group)),
    unresolved: filter && !time && !branch && !group };
}

export function assistantDraftRevision(question: string) {
  return /\b(?:duzenle|sadelestir|kisalt|uzat|uyarla|degistir|cevir|genislet)\b/.test(normalizeAssistantText(question));
}
