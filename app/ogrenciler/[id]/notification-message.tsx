"use client";

import { useEffect, useState } from "react";
import { openCurrentWhatsapp } from "@/lib/messaging/current-recipient";
import { updateNotificationTask } from "./notification-task-actions";

export default function NotificationMessage({ studentId, enrollmentId, event, recipient, title, message }: {
  studentId: string;
  enrollmentId: string;
  event: "payment_due" | "renewal_decision_required";
  recipient: string | null;
  title: string;
  message: string;
}) {
  const [state, setState] = useState<"loading" | "ready" | "mine" | "locked" | "completed" | "unavailable">("loading");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    let active = true;
    updateNotificationTask(studentId, enrollmentId, event, "status").then((result) => {
      if (!active) return;
      if (!result.ok) {
        setState("unavailable");
        setFeedback(result.message || "İşlem durumu alınamadı.");
      } else {
        setState(result.completed ? "completed" : result.mine ? "mine" : result.busy ? "locked" : "ready");
      }
    }).catch(() => { if (active) setState("unavailable"); });
    return () => { active = false; };
  }, [studentId, enrollmentId, event]);

  async function open() {
    setBusy(true);
    setFeedback("");
    let claimed = false;
    try {
      await openCurrentWhatsapp(studentId, recipient, message, {
        rejectChangedRecipient: true,
        verify: async () => {
          const result = await updateNotificationTask(studentId, enrollmentId, event, "claim");
          if (!result.ok) throw new Error(result.message);
          claimed = true;
        },
      });
      setState("mine");
    } catch (cause) {
      if (claimed) await updateNotificationTask(studentId, enrollmentId, event, "release").catch(() => undefined);
      setFeedback(cause instanceof Error ? cause.message : "WhatsApp açılamadı.");
    } finally {
      setBusy(false);
    }
  }

  async function finish(operation: "complete" | "release") {
    setBusy(true);
    setFeedback("");
    try {
      const result = await updateNotificationTask(studentId, enrollmentId, event, operation);
      if (!result.ok) throw new Error(result.message);
      setState(operation === "complete" ? "completed" : "ready");
      setFeedback(result.message || "");
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : "İşlem güncellenemedi.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h2>{title}</h2>
    {state === "completed" ? <p role="status">İşlem tamamlandı.</p> : <>
      <p>Hazır Mesajlar · Mesaj önizlemesi</p>
      <p style={{ whiteSpace: "pre-wrap" }}>{message}</p>
      {state === "ready" && <button className="primaryButton" type="button" disabled={busy || !recipient} onClick={open}>
        {busy ? "WhatsApp açılıyor…" : "WhatsApp’tan gönder"}
      </button>}
      {state === "mine" && <>
        <button className="primaryButton" type="button" disabled={busy} onClick={() => finish("complete")}>Gönderimi onayla</button>
        <button type="button" disabled={busy} onClick={() => finish("release")}>Göndermedim</button>
      </>}
      {state === "locked" && <p role="status">Bu bilgilendirme başka bir yetkili tarafından işleniyor.</p>}
      {state === "unavailable" && <p role="status">Ortak işlem durumu doğrulanamadı.</p>}
      {!recipient && <p>Kayıtlı telefon numarası bulunamadı.</p>}
    </>}
    {feedback && <p role="status">{feedback}</p>}
  </>;
}
