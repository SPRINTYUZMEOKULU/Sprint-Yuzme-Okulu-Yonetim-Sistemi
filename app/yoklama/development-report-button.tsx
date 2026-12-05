"use client";

import { useRef, useState, type FormEvent } from "react";
import { developmentReportBody, developmentSections } from "@/lib/attendance/development-report";
import { formatDisplayDate } from "@/lib/dates/display";
import { polishDevelopmentDraft } from "./development-draft";
import "./development-report.css";

export default function DevelopmentReportButton({
  studentId, studentName, scheduleId, date, disabled,
}: {
  studentId: string;
  studentName: string;
  scheduleId: string;
  date: string;
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef<string | null>(null);
  const inFlight = useRef(false);
  const [fields, setFields] = useState({ strengths: "", focus: "", goal: "" });
  const [drafting, setDrafting] = useState(false);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);
  const [needsRetry, setNeedsRetry] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!developmentReportBody(fields)) {
      setFailed(true);
      setFeedback("Her rapor alanına bir değerlendirme yazın.");
      return;
    }
    setPreview(true);
    setFeedback("");
  }

  async function prepareDraft() {
    if (drafting || !developmentReportBody(fields)) return;
    setDrafting(true);
    setFeedback("");
    setFailed(false);
    try {
      const result = await polishDevelopmentDraft(fields);
      if (result.fields) {
        setFields(result.fields);
        setFeedback("Taslak düzenlendi. Paylaşmadan önce gözlemleri kontrol edin.");
      } else {
        setFailed(true);
        setFeedback(result.error ?? "Taslak düzenlenemedi.");
      }
    } catch {
      setFailed(true);
      setFeedback("Taslak düzenlenemedi. Gözlemleriniz korunuyor.");
    } finally {
      setDrafting(false);
    }
  }

  async function publish() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setFailed(false);
    setFeedback("");
    try {
      requestId.current ??= crypto.randomUUID();
      const response = await fetch("/api/coach-development", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: requestId.current, studentId, scheduleId, lessonDate: date, ...fields }),
      });
      const data = await response.json();
      if (!response.ok || !data.saved) throw new Error(data.error || "Gelişim raporu paylaşılamadı.");
      setSent(true);
      setNeedsRetry(Boolean(data.notificationError));
      setFeedback(data.notificationError
        ? "Rapor kaydedildi. Veli bildirimi için yeniden deneyebilirsiniz."
        : data.recipientCount
          ? "Rapor Gelişim Merkezi’nde yayımlandı ve veli bildirimi oluşturuldu."
          : "Rapor kaydedildi. Bildirim alabilen bağlı veli hesabı bulunamadı.");
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error ? error.message : "Gelişim raporu paylaşılamadı.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" className="developmentTrigger" aria-haspopup="dialog" disabled={disabled} onClick={() => dialog.current?.showModal()}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="3" width="16" height="18" rx="3" />
          <path d="M8 16v-3m4 3V8m4 8v-5" />
        </svg>
        <span>{sent ? "Gelişim Raporunu Gör" : "Gelişim Raporu"}</span>
      </button>
      <dialog className="developmentDialog" ref={dialog} aria-label={`Gelişim raporu · ${studentName}`}
        onCancel={(event) => { if (saving || drafting) event.preventDefault(); }}>
        <header className="developmentHeader">
          <div>
            <h2>Gelişim raporu</h2>
            <p>{studentName} · {formatDisplayDate(date)}</p>
          </div>
          <button type="button" disabled={saving || drafting} onClick={() => dialog.current?.close()}>Kapat</button>
        </header>
        {preview ? (
          <div className="developmentForm">
            {developmentSections.map(({ key, label }) => (
              <section className="developmentPreview" key={key}>
                <h3>{label}</h3>
                <p>{fields[key]}</p>
              </section>
            ))}
            {feedback ? <p className={failed ? "developmentError" : "developmentFeedback"} role={failed ? "alert" : "status"}>{feedback}</p> : null}
            <div className="developmentActions">
              {!requestId.current ? <button type="button" disabled={saving} onClick={() => setPreview(false)}>Düzenle</button> : null}
              {(!sent || needsRetry) ? <button type="button" className="developmentPrimary" disabled={saving} onClick={() => void publish()}>
                {saving ? "Paylaşılıyor…" : needsRetry ? "Bildirimi Yeniden Dene" : "Veliyle Paylaş"}
              </button> : null}
            </div>
          </div>
        ) : (
          <form className="developmentForm" onSubmit={review}>
            {developmentSections.map(({ key, label }) => (
              <label key={key}>{label}
                <textarea required disabled={drafting} maxLength={900} value={fields[key]} onChange={(event) => setFields({ ...fields, [key]: event.target.value })} />
              </label>
            ))}
            {feedback ? <p className={failed ? "developmentError" : "developmentFeedback"} role={failed ? "alert" : "status"}>{feedback}</p> : null}
            <p>Yapay zekâ ile düzenlerken yalnızca anonim gözlemleri yazın. Bu üç alan taslağı düzenlemek için sağlayıcıya gönderilir.</p>
            <div className="developmentActions">
              <button type="button" disabled={drafting || !developmentReportBody(fields)} onClick={() => void prepareDraft()}>{drafting ? "Düzenleniyor…" : "Yapay zekâ ile düzenle"}</button>
              <button className="developmentPrimary" type="submit" disabled={drafting}>Önizle</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
