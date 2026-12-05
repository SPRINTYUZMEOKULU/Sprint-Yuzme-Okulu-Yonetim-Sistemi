export const assistantReminderType = "assistant_draft_reminder";

export function istanbulReminderTime(value: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(value + ":00+03:00");
  if (!Number.isFinite(date.getTime()) || date.getTime() <= now) return null;
  const local = new Date(date.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
  return local === value ? date.toISOString() : null;
}

export function dueAssistantReminders(now: string) {
  return `notification_type.is.null,notification_type.neq.${assistantReminderType},metadata->>reminder_at.lte.${now}`;
}
