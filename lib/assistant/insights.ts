import { normalizeAssistantText } from "./commands";

export type InsightKind = "due" | "received" | "ended" | "starting";

export function insightCommand(text: string): InsightKind | null {
  const value = normalizeAssistantText(text);
  if (/\b(?:isle|kaydet|dondur)\b/.test(value)) return null;
  if (/baslayacak|ilk ders\w* (?:olan|baslayacak)/.test(value) && /bugun|yeni|ilk ders/.test(value) && !/yarin|gelecek hafta/.test(value)) return "starting";
  if (/ders hak\w*\s+(?:biten|kalmayan)|(?:kalan )?ders\w*\s+(?:biten|sifir)|\b0 ders\b/.test(value)) return "ended";
  if (/\bgonder\b/.test(value)) return null;
  if (/\bvadesi gelen\w*\b/.test(value)) return "due";
  if (!/\bodeme\w*|\btahsilat\w*/.test(value)) return null;
  if (/gereken|gerekiyor|(?:vade\w*|tarih\w*)\s+gelen|bekleyen|odenmesi/.test(value)) return "due";
  if (/gelen|geldig|al[iı]nan|yapan|yapilan|odenen|tahsilat/.test(value)) return "received";
  return null;
}

export function istanbulWeek(now = new Date()) {
  const local = new Date(now.getTime() + 3 * 3600_000);
  local.setUTCDate(local.getUTCDate() - (local.getUTCDay() + 6) % 7);
  const start = local.toISOString().slice(0, 10);
  local.setUTCDate(local.getUTCDate() + 7);
  const end = local.toISOString().slice(0, 10);
  local.setUTCDate(local.getUTCDate() - 1);
  return { start, end, last: local.toISOString().slice(0, 10) };
}

export function weekPaymentDue(student: { status: string | null; remaining_payment: number; due_date: string | null }, week = istanbulWeek()) {
  return student.status === "active" && student.remaining_payment > 0 && Boolean(student.due_date &&
    student.due_date >= week.start && student.due_date < week.end);
}

export function weekPaymentReceived(payment: { payment_status: string | null; received_at: string | null }, week = istanbulWeek()) {
  if (!payment.received_at || payment.payment_status !== "received") return null;
  const time = Date.parse(payment.received_at);
  if (!Number.isFinite(time)) return null;
  const date = new Date(time + 3 * 3600_000).toISOString().slice(0, 10);
  return date >= week.start && date < week.end ? date : null;
}
