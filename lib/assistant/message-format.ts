export const assistantMessageKey = (userId: string) => `sprintos-assistant-message-handoff:${userId}`;

export const assistantReminderDraftKey = (userId: string, id: string) => `sprintos-message-reminder:${userId}:${id}`;

export function formatMessage(text: string, start: number, end: number, kind: "bold" | "italic" | "bullet") {
  if (kind === "bullet") {
    const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
    const lastSelected = end > start && text[end - 1] === "\n" ? end - 1 : end;
    const nextLine = text.indexOf("\n", lastSelected);
    const lineEnd = nextLine < 0 ? text.length : nextLine;
    const lines = text.slice(lineStart, lineEnd).split("\n");
    const formatted = lines.map(line => line.startsWith("- ") ? line : "- " + line).join("\n");
    return { text: text.slice(0, lineStart) + formatted + text.slice(lineEnd), start: lineStart, end: lineStart + formatted.length };
  }
  const marker = kind === "bold" ? "*" : "_";
  const selected = text.slice(start, end);
  const content = selected || "metin";
  return { text: text.slice(0, start) + marker + content + marker + text.slice(end), start: start + 1, end: start + content.length + 1 };
}
