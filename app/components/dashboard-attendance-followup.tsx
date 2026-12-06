"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icons } from "@/app/components/dashboard-icons";
import { formatDisplayDateTime } from "@/lib/dates/display";

type Item = { id: string; title: string; description: string; action_url: string };
type Note = { id: string; body: string; reminder_at: string | null; reminder_completed: boolean };
type Action = "PATCH" | "PUT" | "DELETE";

function followupTarget(href: string) {
  const match = /^\/ogrenciler\/([a-f\d-]{36})\?noteId=([a-f\d-]{36})(?:#notlar)?$/i.exec(href);
  return match ? { studentId: match[1], noteId: match[2] } : null;
}

export default function DashboardAttendanceFollowup({ item }: { item: Item }) {
  const target = followupTarget(item.action_url);
  const row = <><i><Icons.note /></i><div><strong>{item.title}</strong><span>{item.description}</span></div><b>Takibi Aç <Icons.arrow /></b></>;
  const [open, setOpen] = useState(false);
  if (!target) return <Link className="priorityRow" href="/notlar">{row}</Link>;

  return <>
    <button className="priorityRow followup-trigger" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>{row}</button>
    {open && createPortal(<FollowupDialog item={item} {...target} onClose={() => setOpen(false)} />, document.body)}
    <style jsx>{`.followup-trigger{width:100%;text-align:left;font:inherit;cursor:pointer}`}</style>
  </>;
}

function FollowupDialog({ item, studentId, noteId, onClose }: {
  item: Item; studentId: string; noteId: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const resultField = useRef<HTMLTextAreaElement>(null);
  const pending = useRef(false);
  const changed = useRef(false);
  const [note, setNote] = useState<Note | null>(null);
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const [mode, setMode] = useState<"edit" | "complete" | "delete">("edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [removed, setRemoved] = useState(false);
  const [studentName, ...kindParts] = item.title.split(" · ");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/student-notes?studentId=${studentId}&noteId=${noteId}`, { cache: "no-store", signal: request.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Takip yüklenemedi.");
        const selected = (data.notes as Note[]).find(entry => entry.id === noteId);
        if (!selected) throw new Error("Takip notu bulunamadı.");
        setNote(selected);
        setBody(selected.body);
      } catch (cause) {
        if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Takip yüklenemedi.");
      }
    }
    void load();
    return () => request.abort();
  }, [studentId, noteId]);

  useEffect(() => {
    if (mode === "complete") resultField.current?.focus();
  }, [mode]);

  async function mutate(method: Action) {
    if (pending.current || !note) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/student-notes", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: noteId, student_id: studentId, attendance_followup: true, body: body.trim(), reply: reply.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Takip işlemi kaydedilemedi.");
      changed.current = true;
      if (method === "PATCH") {
        setNote({ ...note, body: body.trim() });
        setBody(body.trim());
        setMessage("Not kaydedildi.");
      } else {
        setRemoved(true);
        setMessage(method === "DELETE" ? "Not silindi." : "Takip tamamlandı.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Takip işlemi kaydedilemedi.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (pending.current) return;
    onClose();
    if (changed.current) window.dispatchEvent(new Event("sprintos-note-completed"));
  }

  return <dialog ref={dialog} aria-label="Yoklama Takibi" onCancel={event => { event.preventDefault(); close(); }}>
    <div className="handle" aria-hidden="true" />
    <header><span>YOKLAMA TAKİBİ</span><button type="button" className="close" aria-label="Kapat" disabled={busy} onClick={close}>×</button></header>
    <h2>{studentName}</h2>
    <span className="status">{note?.reminder_completed ? "Tamamlandı" : kindParts.join(" · ") || "Açık takip"}</span>
    {note?.reminder_at && <div className="date"><span>Takip tarihi</span><strong>{formatDisplayDateTime(note.reminder_at)}</strong></div>}
    {!note && !error && <p role="status">Takip yükleniyor…</p>}
    {note && !removed && <div className="form">
      <label htmlFor="dashboard-followup-note">Takip notu</label>
      <textarea id="dashboard-followup-note" rows={4} maxLength={4000} value={body} disabled={busy || mode !== "edit" || note.reminder_completed} onChange={event => setBody(event.target.value)} />
      {!note.reminder_completed && mode === "edit" && <>
        <button type="button" disabled={busy || !body.trim() || body.trim() === note.body} onClick={() => void mutate("PATCH")}>Notu Kaydet</button>
        <button type="button" className="primary" disabled={busy} onClick={() => setMode("complete")}>Takibi Tamamla</button>
        <button type="button" className="danger" disabled={busy} onClick={() => setMode("delete")}>Notu Sil</button>
      </>}
      {mode === "complete" && <>
        <label htmlFor="dashboard-followup-result">Yapılan işlem / sonuç</label>
        <textarea ref={resultField} id="dashboard-followup-result" rows={3} maxLength={3000} value={reply} disabled={busy} onChange={event => setReply(event.target.value)} />
        <button type="button" className="primary" disabled={busy || !reply.trim()} onClick={() => void mutate("PUT")}>Kaydet ve Tamamla</button>
      </>}
      {mode === "delete" && <>
        <p>Bu not ve bağlı takip kalıcı olarak silinecek.</p>
        <button type="button" className="danger" disabled={busy} onClick={() => void mutate("DELETE")}>Evet, Notu Sil</button>
      </>}
      {mode !== "edit" && <button type="button" disabled={busy} onClick={() => { setMode("edit"); setError(""); }}>Vazgeç</button>}
    </div>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {removed && <button type="button" className="primary" onClick={close}>Kapat</button>}
    <style jsx>{`
      dialog{box-sizing:border-box;width:min(94vw,520px);max-height:85dvh;margin:auto;border:1px solid #d7e2f1;border-radius:24px;padding:20px 24px 24px;color:#10213e;background:#fff;overflow:auto}
      dialog::backdrop{background:#10213e80}
      .handle{width:44px;height:5px;border-radius:8px;background:#c0cee2;margin:0 auto 8px}
      header,.date{display:flex;justify-content:space-between;align-items:center;gap:12px}
      header span{font-size:12px;font-weight:800;letter-spacing:1px;color:#526985}
      h2{margin:0 0 10px;font-size:28px}
      .status{display:inline-block;border-radius:20px;padding:6px 11px;background:#fff1d6;color:#805000;font-weight:700}
      .date{margin:16px 0;padding:12px;border:1px solid #d7e2f1;border-radius:12px;flex-wrap:wrap}
      .form{display:grid;gap:9px;margin-top:16px}
      textarea{box-sizing:border-box;width:100%;padding:10px;border:1px solid #c4d3e7;border-radius:12px;font:inherit;color:inherit;resize:vertical;background:#f7f9fc}
      label{font-weight:750}
      button{min-height:44px;padding:8px 14px;border:1px solid #bccde5;border-radius:12px;background:#fff;color:inherit;font:inherit;font-weight:750;cursor:pointer}
      .close{border:0;padding:0;min-width:44px;font-size:24px}
      .primary{color:#fff;background:#155ce5;border-color:#155ce5}
      .danger,[role=alert]{color:#a2221a}
      .danger{border-color:#f1c8c4}
      button:disabled{opacity:.55;cursor:default}
      @media(max-width:600px){dialog{width:100%;max-width:none;margin:auto 0 0;border-radius:24px 24px 0 0;padding-bottom:calc(20px + env(safe-area-inset-bottom))}}
    `}</style>
  </dialog>;
}
