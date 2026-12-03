"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import styles from "./reactivation-approval.module.css";

type Props = {
  studentId: string;
  debt: number;
  canRequest: boolean;
  canApprove: boolean;
  request?: { id: string; status: string; review_note: string | null } | null;
};

export default function ReactivationApproval({ studentId, debt, canRequest, canApprove, request }: Props) {
  const router = useRouter();
  const submitting = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const pendingId = request?.status === "pending" ? request.id : submittedId;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || pendingId) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason) {
      setError("Aktife alma gerekçesini yazın.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/student-status-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: studentId, request_type: "activate", reason }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok || !data.request?.id) {
        throw new Error(data.error || "Onay talebi gönderilemedi.");
      }
      if (canApprove) {
        router.push(`/onay-merkezi?status=pending&requestId=${encodeURIComponent(data.request.id)}`);
      }
      setSubmittedId(data.request.id);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Onay talebi gönderilemedi.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <section id="reactivation-approval" className={styles.card} aria-labelledby="reactivation-approval-title">
    <h2 id="reactivation-approval-title">{debt > 0
      ? `Önceki dönem borcu · ${debt.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`
      : "Aktife alma talebi"}</h2>
    {debt > 0 && <p>Kursiyer yönetici onayıyla aktife alınabilir. Yeni kayıt ve kayıt yenileme için borcun ödenmesi gerekir.</p>}
    {pendingId ? <>
      <strong className={styles.pending} role="status">Yönetici onayı bekleniyor</strong>
      {canApprove && <Link className={styles.primary} href={`/onay-merkezi?status=pending&requestId=${encodeURIComponent(pendingId)}`}>Talebi İncele</Link>}
    </> : <>
      {request?.status === "rejected" && <p role="status"><strong>Son talep reddedildi.</strong> {request.review_note}</p>}
      {canRequest && (expanded ? <form className={styles.form} onSubmit={submit}>
        <label htmlFor="reactivation-reason">Aktife alma gerekçesi</label>
        <textarea id="reactivation-reason" name="reason" rows={3} maxLength={250} required autoFocus />
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? "Gönderiliyor…" : canApprove ? "Talebi Oluştur ve İncele" : "Yönetici Onayına Gönder"}
          </button>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => { setExpanded(false); setError(""); }}>Vazgeç</button>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </form> : <button type="button" className={styles.primary} onClick={() => setExpanded(true)}>
        {canApprove ? "Aktife Alma Onayını Aç" : "Aktife Almak İçin Onaya Gönder"}
      </button>)}
    </>}
  </section>;
}
