"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { assistantCommand, assistantReminderInput } from "@/lib/assistant/commands";
import { assistantEnrollments, assistantRegistrations, saveAssistantPayment } from "./operations";
import { scheduleAssistantReminder } from "./reminder-action";
import EnrollmentFreezeForm from "@/app/ogrenciler/[id]/enrollment-freeze-form";
import styles from "./workspace.module.css";

type Command = ReturnType<typeof assistantCommand>;
type Student = { id: string; name: string; branchName?: string; groupName?: string };
type Period = NonNullable<Awaited<ReturnType<typeof assistantEnrollments>>["periods"]>[number];
type Registration = NonNullable<Awaited<ReturnType<typeof assistantRegistrations>>["registrations"]>[number];
const methods = { cash: "Nakit", card: "Kart", bank_transfer: "Havale", eft: "EFT", other: "Diğer" } as const;
const formatDate = (value: string) => new Date(value.length === 10 ? value + "T12:00:00+03:00" : value)
  .toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" });

async function jsonRequest(path: string, data?: object, signal?: AbortSignal) {
  const response = await fetch(path, data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : { signal, cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || result.message || "İşlem tamamlanamadı.");
  return result;
}

function WhatsAppDraft({ initial, studentId }: { initial: string; studentId?: string }) {
  const [text, setText] = useState(initial);
  const [recipient, setRecipient] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(Boolean(studentId));
  const [opened, setOpened] = useState<{ id: string; text: string }>();
  const [confirming, setConfirming] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  function log(event: "opened" | "confirmed", draft: { id: string; text: string }) {
    return jsonRequest("/api/whatsapp-interactions", {
      studentId, recipient, message: draft.text, interactionId: draft.id, sourcePath: "/yapay-zeka",
      queueEvent: event, templateTitle: "Asistan WhatsApp mesajı",
    });
  }
  useEffect(() => {
    if (!studentId) return;
    let current = true;
    jsonRequest("/api/student-message-recipient", { studentId }).then(result => {
      if (current) setRecipient(result.recipient);
    }).catch(error => { if (current) setStatus(error.message); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [studentId]);
  return <div className={styles.stack}>
    <label>WhatsApp mesajı<textarea rows={4} value={text} onChange={event => { setText(event.target.value); setOpened(undefined); setConfirmed(false); }} disabled={confirming} /></label>
    <div className={styles.suggestions}>
      <button type="button" disabled={!text.trim()} onClick={async () => {
        try { await navigator.clipboard.writeText(text); setStatus("Mesaj kopyalandı."); }
        catch { setStatus("Metni seçerek kopyalayabilirsiniz."); }
      }}>Kopyala</button>
      {text.trim() && !loading && (!studentId || recipient) && <a className={styles.whatsapp} href={`https://wa.me/${recipient}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" onClick={() => {
        if (!studentId || confirmed) return;
        const draft = opened ?? { id: crypto.randomUUID(), text };
        setOpened(draft);
        void log("opened", draft).catch(() => setStatus("Mesaj açıldı. İşlem geçmişini kaydetmek için gönderimi onaylayın."));
      }}>WhatsApp’tan gönder</a>}
      {opened && !confirmed && <button type="button" disabled={confirming} onClick={async () => {
        setConfirming(true);
        try {
          await log("confirmed", opened);
          setConfirmed(true);
          setStatus("Gönderim onayı kursiyerin işlem geçmişine kaydedildi.");
        } catch { setStatus("Gönderim onayı kaydedilemedi. Tekrar deneyin."); }
        finally { setConfirming(false); }
      }}>{confirming ? "Kaydediliyor…" : "WhatsApp’ta gönderdim"}</button>}
    </div>
    {loading && <p role="status">Alıcı doğrulanıyor…</p>}
    {recipient && <p className={styles.note}>Alıcı: +{recipient}</p>}
    {status && <p role="status">{status}</p>}
  </div>;
}

function StudentPicker({ initial, select }: { initial: string; select: (student: Student) => void }) {
  const [query, setQuery] = useState(initial);
  const [results, setResults] = useState<Student[]>([]);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (query.trim().length < 2) { setResults([]); setStatus(""); return; }
    const controller = new AbortController();
    setResults([]);
    setStatus("Kursiyerler aranıyor…");
    const timer = setTimeout(async () => {
      try {
        const data = await jsonRequest(`/api/global-search?q=${encodeURIComponent(query.trim())}`, undefined, controller.signal);
        if (!controller.signal.aborted) { setResults(data.results); setStatus(data.results.length ? "" : "Kursiyer bulunamadı."); }
      } catch { if (!controller.signal.aborted) setStatus("Arama tamamlanamadı."); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  return <div className={styles.stack}>
    <label>Kursiyer seç<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Ad, soyad veya telefon" /></label>
    {status && <p role="status">{status}</p>}
    <div className={styles.suggestions}>{results.map(student => <button type="button" key={student.id} onClick={() => select(student)}>
      {student.name}{[student.branchName, student.groupName].filter(Boolean).length > 0 && <small>{[student.branchName, student.groupName].filter(Boolean).join(" · ")}</small>}
    </button>)}</div>
  </div>;
}

export default function CommandPanel({ command, text, contextStudent }: {
  command: Omit<Command, "kind"> & { kind: Exclude<Command["kind"], "attendance"> }; text: string; contextStudent?: Student;
}) {
  const needsStudent = ["payment", "freeze", "note"].includes(command.kind);
  const [student, setStudent] = useState<Student>();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [period, setPeriod] = useState("");
  const [amount, setAmount] = useState(command.amount?.toString() ?? "");
  const [method, setMethod] = useState(command.paymentMethod);
  const [note, setNote] = useState(text);
  const [remind, setRemind] = useState(command.reminder || command.kind === "reminder");
  const [date, setDate] = useState(assistantReminderInput(command.date, command.time, text));
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState("");
  const [noteWritten, setNoteWritten] = useState(false);
  const requestId = useRef("");
  const id = student?.id;
  const kind = command.kind;
  const titles = { payment: "Ödeme işle", freeze: "Kayıt dondurma", note: command.absence ? "Derse gelemeyeceğini bildirdi" : "Kursiyer notu", reminder: "Hatırlatma oluştur", registrations: "Son ön kayıtlar", message: "Mesaj taslağı", guide: "SprintOS rehberi" };
  const seed = text.match(/^([\p{L}]+(?:\s+[\p{L}]+){0,3}?)(?:[’']\p{L}+)?\s+(?:\d|kayd|ders|bugün|yarın|not|ödem)/iu)?.[1] || "";

  useEffect(() => {
    if (kind !== "registrations" && (!id || !["payment", "freeze"].includes(kind))) return;
    let current = true;
    setLoading(true);
    setStatus("");
    const task = kind === "registrations"
      ? assistantRegistrations().then(result => {
        if (!current) return;
        if (result.error) setStatus(result.error);
        else setRegistrations(result.registrations ?? []);
      })
      : assistantEnrollments(id!, kind === "freeze" ? "freeze" : "payment").then(result => {
        if (!current) return;
        if (result.error) setStatus(result.error);
        else {
          const available = (result.periods ?? []).filter(item => kind !== "freeze" || item.status === "active");
          setPeriods(available);
          setPeriod(available.length === 1 ? available[0].id : "");
        }
      });
    task.catch(() => { if (current) setStatus("Bilgiler yüklenemedi."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [id, kind]);

  function chooseStudent(next?: Student) {
    setStudent(next); setPeriods([]); setPeriod(""); setStatus(""); requestId.current = "";
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || saved) return;
    if (remind && !date) { setStatus("Hatırlatma için tarih ve saat seçin."); return; }
    setBusy(true); setStatus("");
    requestId.current ||= crypto.randomUUID();
    try {
      if (kind === "payment" && id && method) {
        const result = await saveAssistantPayment({ studentId: id, enrollmentId: period, amount: Number(amount), paymentMethod: method, requestId: requestId.current });
        if (!result.ok) throw new Error(result.message);
        setStatus(result.message);
      } else if (kind === "note" && id) {
        const result = await jsonRequest("/api/student-notes", { student_id: id, body: command.absence ? `${titles.note}.\n${note.trim()}` : note.trim(),
          note_type: "general", reminder_at: remind ? date : null, request_id: requestId.current });
        if (result.reminderError) {
          setNoteWritten(true);
          setStatus(result.reminderError);
          return;
        }
        setStatus(remind ? "Not ve hatırlatma kaydedildi." : "Not kursiyer dosyasına kaydedildi.");
      } else if (kind === "reminder") {
        const result = await scheduleAssistantReminder(note, date, requestId.current, "note");
        if (!result.reminderAt) throw new Error(result.error);
        setStatus(`Hatırlatma kaydedildi · ${new Date(result.reminderAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}`);
      } else return;
      setSaved(true);
    } catch (error) { setStatus(error instanceof Error ? error.message : "İşlem tamamlanamadı."); }
    finally { setBusy(false); }
  }

  return <article className={styles.reply} aria-label={titles[kind]}>
    <h2>{titles[kind]}</h2>
    <div className={styles.stack}>
      {(needsStudent || kind === "message") && !student && <>
        {contextStudent && <button type="button" onClick={() => chooseStudent(contextStudent)}>{contextStudent.name} kursiyerini seç</button>}
        {kind !== "message" ? <StudentPicker initial={seed} select={chooseStudent} /> : <details><summary>Kursiyere gönder</summary><StudentPicker initial="" select={chooseStudent} /></details>}
      </>}
      {(needsStudent || kind === "message") && student && <div className={styles.suggestions}>
        <Link href={`/ogrenciler/${student.id}`}>{student.name}</Link>
        {!saved && <button type="button" disabled={busy || noteWritten} onClick={() => chooseStudent()}>Kursiyeri değiştir</button>}
      </div>}
      {loading && <p role="status">Bilgiler yükleniyor…</p>}
      {kind === "registrations" && !loading && <>
        {registrations.length ? <ul>{registrations.map(item => <li key={item.id}>
          <Link href={`/on-kayitlar?student=${item.id}#pre-registration-center`}>{item.first_name} {item.last_name}</Link> · {formatDate(item.created_at)}
        </li>)}</ul> : !status && <p>Bekleyen ön kayıt bulunamadı.</p>}
        <Link href="/on-kayitlar">Ön Kayıt Merkezi’ni aç →</Link>
      </>}
      {id && ["payment", "freeze"].includes(kind) && !loading && !saved && <>
        {periods.length ? <label>Kayıt dönemi<select value={period} onChange={event => { setPeriod(event.target.value); requestId.current = ""; }} disabled={busy}>
          <option value="">Kayıt dönemini seçin</option>
          {periods.map(item => <option value={item.id} key={item.id}>{formatDate(item.start_date)}{item.planned_end_date ? ` – ${formatDate(item.planned_end_date)}` : ""} · {item.status === "active" ? "Aktif" : "Planlanan"}</option>)}
        </select></label> : !status && <p>Bu işlem için uygun kayıt dönemi bulunamadı.</p>}
      </>}
      {kind === "freeze" && id && !loading && !status && <EnrollmentFreezeForm key={`${id}:${period}`} studentId={id} enrollmentId={period} phone="" />}
      {!saved && ((kind === "payment" && id && period && !loading) || (kind === "note" && id) || kind === "reminder") && <form className={styles.stack} onSubmit={save}>
        {kind === "payment" ? <div className={styles.fields}>
          <label>Tutar (TL)<input type="number" value={amount} required min=".01" step=".01" disabled={busy} onChange={event => { setAmount(event.target.value); requestId.current = ""; }} /></label>
          <label>Ödeme yöntemi<select required value={method} disabled={busy} onChange={event => { setMethod(event.target.value as typeof method); requestId.current = ""; }}>
            <option value="">Yöntemi seçin</option>
            {Object.entries(methods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </div> : <>
          <label>{kind === "reminder" ? "Hatırlatma metni" : "Not"}<textarea rows={3} required value={note} maxLength={kind === "reminder" ? 120 : 3500} disabled={busy || noteWritten} onChange={event => { setNote(event.target.value); requestId.current = ""; }} /></label>
          {kind === "note" && <label className={styles.check}><input type="checkbox" checked={remind} disabled={busy || noteWritten} onChange={event => { setRemind(event.target.checked); requestId.current = ""; }} /> Hatırlatma ekle</label>}
          {remind && <label>Hatırlatma tarihi ve saati (İstanbul)<input type="datetime-local" required value={date} disabled={busy || noteWritten} onChange={event => { setDate(event.target.value); requestId.current = ""; }} /></label>}
        </>}
        <div className={styles.controls}><button type="submit" disabled={busy}>{busy ? "Kaydediliyor…" : kind === "payment" ? "Ödemeyi sisteme kaydet" : kind === "note" ? (noteWritten ? "Hatırlatmayı yeniden dene" : "Notu sisteme kaydet") : "Hatırlatmayı kaydet"}</button></div>
      </form>}
      {status && <p role="status">{status}</p>}
      {kind === "note" && saved && id && <Link href={`/ogrenciler/${id}#notlar`}>Kursiyer notlarını aç →</Link>}
      {kind === "payment" && saved && <>
        <Link href="/odemeler">Ödeme Merkezi’ni aç →</Link>
        {id && <WhatsAppDraft studentId={id} initial={`Merhaba, ${student?.name} için ${Number(amount).toLocaleString("tr-TR")} TL ödemeniz kaydedildi. Teşekkür ederiz.\nSprint Yüzme Okulu`} />}
      </>}
      {kind === "message" && <WhatsAppDraft key={id ?? "general"} studentId={id} initial={text.replace(/\s*(?:whatsapp['’]?tan\s+gönder|mesaj(?:ını|ı)?\s+gönder)[.!]?$/iu, "").trim()} />}
    </div>
  </article>;
}
