"use client";

import { useActionState } from "react";
import { updateOperationPlan } from "./plan-actions";

export default function PlanEditor({ date, schedule, operation, value, disabled }: {
  date: string;
  schedule: string;
  operation: "note" | "lane" | "publish" | "copy";
  value?: string;
  disabled?: boolean;
}) {
  const [state, action, pending] = useActionState(updateOperationPlan, {});
  const labels = { note: "Notu kaydet", lane: "Kulvarı kaydet", publish: "Seansı Yayınla", copy: "Seansı Kopyala" };
  return <form className={`planEditor planEditor-${operation}`} action={action} aria-busy={pending}>
    <input type="hidden" name="date" value={date} />
    <input type="hidden" name="schedule" value={schedule} />
    <input type="hidden" name="operation" value={operation} />
    {operation === "note" && <label>Seans notu<textarea name="value" rows={3} maxLength={2000} defaultValue={value} disabled={disabled || pending} /></label>}
    {operation === "lane" && <label>Kulvar<input name="value" maxLength={80} defaultValue={value} placeholder="Örn. Kulvar 1" disabled={disabled || pending} /></label>}
    {operation === "copy" && <label>Hedef tarih<input type="date" name="target_date" required disabled={disabled || pending} /></label>}
    <button type="submit" disabled={disabled || pending}>{pending ? "Kaydediliyor…" : labels[operation]}</button>
    {state.error && <p role="alert">{state.error}</p>}
    {state.message && <p role="status">{state.message}</p>}
  </form>;
}
