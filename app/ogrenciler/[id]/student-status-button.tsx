"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export default function StudentStatusButton({ studentId, name, status, canApprove }: {
  studentId: string; name: string; status: string | null; canApprove: boolean;
}) {
  const router = useRouter();
  const dialog=useRef<HTMLDialogElement>(null);
  const [reason,setReason]=useState("");
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const active = ["active", "aktif"].includes((status || "active").toLowerCase());
  const supported = active || ["passive", "pasif"].includes((status || "").toLowerCase());

  async function changeStatus() {
    if (locked.current || !supported) return;
    if (!reason.trim()) return;
    locked.current = true;
    setBusy(true);
    setMessage("");
    try {
      let requestId = pendingId;
      if (!requestId) {
        const response = await fetch("/api/student-status-requests", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ request_type: active ? "deactivate" : "activate", student_id: studentId,
            reason: reason.trim(), old_status: status }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.error || "Durum değişikliği kaydedilemedi.");
        requestId = data.request.id;
        setPendingId(requestId);
      }
      if (canApprove) {
        const response = await fetch("/api/approval-center", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: requestId, source: "student_status", action: "approve" }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.error || "Durum değişikliği onaylanamadı.");
        setPendingId(null);
        setMessage(`Kursiyer ${active ? "pasife" : "aktife"} alındı.`);
      } else {
        setMessage("Durum değişikliği yönetici onayına gönderildi.");
      }
      dialog.current?.close();
      setReason("");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "İşlem tamamlanamadı.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  if (!supported) {
    const labels: Record<string, string> = {
      pre_registration: "Ön Kayıt",
    registration_declined: "Kayıt Gerçekleşmedi", waiting_payment: "Ödeme Bekliyor",
      waiting_approval: "Onay Bekliyor", waiting_contact: "İletişim Bekliyor",
      trial_lesson: "Deneme Dersi", frozen: "Dondurulmuş", cancelled: "İptal",
    };
    const label = labels[(status || "").toLowerCase()] || "Durum Belirsiz";
    const pendingRegistration = ["pre_registration", "waiting_payment", "waiting_approval"].includes(status || "");
    return pendingRegistration
      ? <Link className="studentStatusButton" href={`/kayit-tamamlama/${studentId}`} title="Kesin kaydı tamamla">{label} →</Link>
      : <span className="studentStatusButton">{label}</span>;
  }

  return <>
    <button type="button" className="studentStatusButton" disabled={busy || !supported || (!!pendingId && !canApprove)}
      onClick={()=>{setMessage("");dialog.current?.showModal()}} title={active ? "Pasife al" : "Aktife al"}
      aria-label={`${name}: ${active ? "aktif, pasife al" : "pasif, aktife al"}`}>
      {busy ? "Kaydediliyor…" : pendingId && !canApprove ? "Onay bekliyor" : `${active ? "Aktif" : "Pasif"} ⇄`}
    </button>
    <dialog className="dfSheet dfStatus" ref={dialog} aria-label="Kayıt durumu" onCancel={e=>{if(busy)e.preventDefault()}}>
      <div className="dfHead"><strong>Kayıt durumu</strong><button type="button" disabled={busy} aria-label="Kapat" onClick={()=>dialog.current?.close()}>×</button></div>
      <h3>{name}</h3>
      <p>{active?"Aktif → Pasif":"Pasif → Aktif"}</p>
      <form onSubmit={e=>{e.preventDefault();void changeStatus()}}>
        <label>Gerekçe<textarea required maxLength={500} rows={3} disabled={busy||!!pendingId} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Değişiklik nedenini yazın"/></label>
        {message && <p role="alert">{message}</p>}
        {pendingId && canApprove && <a href={`/onay-merkezi?requestId=${encodeURIComponent(pendingId)}`}>Bekleyen talebi incele</a>}
        <button className="dfMessage" type="submit" disabled={busy||!reason.trim()}>{busy?"İşleniyor…":canApprove?(active?"Pasife almayı onayla":"Aktife almayı onayla"):"Yönetici onayına gönder"}</button>
      </form>
    </dialog>
    {message && <span role="status">{message}</span>}
  </>;
}

