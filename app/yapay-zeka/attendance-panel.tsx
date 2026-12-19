"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { attendanceCommand, matchAttendanceNames } from "@/lib/assistant/attendance-command";
import { normalizeAssistantText } from "@/lib/assistant/commands";
import { assistantAttendanceDate, assistantAttendanceRoster, listAssistantAttendanceSessions, saveAssistantAttendance } from "./attendance-actions";
import styles from "./workspace.module.css";

type Session = NonNullable<Awaited<ReturnType<typeof listAssistantAttendanceSessions>>["sessions"]>[number];
type Row = NonNullable<Awaited<ReturnType<typeof assistantAttendanceRoster>>["rows"]>[number];

export default function AttendancePanel({ text, previewOnly=false }: { text: string; previewOnly?:boolean }) {
  const command = attendanceCommand(text);
  const [date, setDate] = useState("");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [scheduleId, setScheduleId] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [unresolved, setUnresolved] = useState<string[]>([]);
  const [mark, setMark] = useState(command.status);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [resultUrl, setResultUrl] = useState("");
  const autoSave = useRef(Boolean(!previewOnly && command.time && command.names.length && !command.mixed && !text.includes("?")));
  const dateChanged = useRef(false);

  useEffect(() => {
    let current = true;
    assistantAttendanceDate(text).then(value => { if (current) setDate(value); }).catch(() => {
      if (current) { setStatus("Ders tarihi belirlenemedi. Tarihi seçin."); setLoading(false); }
    });
    return () => { current = false; };
  }, [text]);

  useEffect(() => {
    if (!date) return;
    let current = true;
    setLoading(true);
    setStatus("");
    listAssistantAttendanceSessions(date).then(result => {
      if (!current) return;
      if (result.error) { setStatus(result.error); return; }
      const options = result.sessions ?? [];
      setSessions(options);
      const requestedTime = attendanceCommand(text).time;
      const timed = requestedTime ? options.filter(row => row.time === requestedTime) : options;
      const normalized = normalizeAssistantText(text);
      const byName = timed.filter(row => [row.branch, row.shortBranch, row.group].some(label => {
        const name = normalizeAssistantText(label ?? "").trim();
        return name.length >= 4 && normalized.includes(name);
      }));
      const candidates = byName.length ? byName : timed;
      if (candidates.length === 1) setScheduleId(candidates[0].id);
      else {
        autoSave.current = false;
        if (!options.length) setStatus("Bu tarihte başlayıp erişebildiğiniz seans bulunamadı.");
        else if (requestedTime && !timed.length) setStatus("Belirtilen saatte uygun seans bulunamadı. Listeden bir seans seçin.");
        else setStatus("Birden fazla seans var. Şube ve grubu seçin.");
      }
    }).catch(() => { if (current) setStatus("Seanslar yüklenemedi."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [date, text]);

  async function save(id: string, selectedIds: string[], statusToSave: "present" | "absent") {
    setBusy(true);
    setStatus("");
    try {
      const result = await saveAssistantAttendance(date, id, selectedIds, statusToSave);
      setStatus(result.message);
      if (result.ok && result.targetPath) {
        setResultUrl(result.targetPath);
        window.dispatchEvent(new Event("sprintos-attendance-saved"));
      }
    } catch { setStatus("Yoklama sonucu doğrulanamadı. Tekrar deneyin."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!date || !scheduleId) return;
    let current = true;
    setLoading(true);
    setStatus("");
    assistantAttendanceRoster(date, scheduleId).then(result => {
      if (!current) return;
      if (result.error) { setStatus(result.error); return; }
      const list = result.rows ?? [];
      const parsed = attendanceCommand(text);
      const { matched, unresolved: unknown } = matchAttendanceNames(parsed.names, list);
      setRows(list);
      setSelected(matched);
      setUnresolved(unknown);
      if (parsed.mixed) {
        setStatus("Komutta birden fazla yoklama durumu var. Bir durum ve o duruma ait kursiyerleri seçin.");
        setSelected([]);
      } else if (!list.length) setStatus("Bu seansta yoklama alınabilecek kursiyer bulunamadı.");
      if (autoSave.current && !dateChanged.current && matched.length && !unknown.length) {
        autoSave.current = false;
        void save(scheduleId, matched, parsed.status);
      }
    }).catch(() => { if (current) setStatus("Kursiyer listesi yüklenemedi."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
    // Only a new date or session reloads the roster.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, scheduleId, text]);

  function reset() {
    autoSave.current = false;
    setRows([]);
    setSelected([]);
    setUnresolved([]);
    setResultUrl("");
    setStatus("");
  }

  const labels: Record<string, string> = { present: "Geldi", absent: "Gelmedi", excused: "Takip", compensation: "Telafi" };

  return <article className={styles.reply} aria-label="Yoklama işlemi">
    <h2>Yoklama</h2>
    <div className={styles.stack}>
      <div className={styles.fields}>
        <label>Ders tarihi<input type="date" value={date} disabled={busy} onChange={event => {
          dateChanged.current = true; reset(); setScheduleId(""); setSessions([]); setDate(event.target.value);
        }} /></label>
        <label>Seans<select value={scheduleId} disabled={!sessions.length || busy || loading} onChange={event => {
          reset(); setScheduleId(event.target.value);
        }}>
          <option value="">Seans seçin</option>
          {sessions.map(session => <option key={session.id} value={session.id}>{session.time} · {session.branch} · {session.group}</option>)}
        </select></label>
      </div>
      {loading && <p role="status">Seans ve kursiyerler doğrulanıyor…</p>}
      {busy && <p role="status">Yoklama kaydediliyor…</p>}
      {status && <p role="status">{status}</p>}
      {resultUrl && <Link href={resultUrl}>Kaydedilen seansı aç →</Link>}
      {!resultUrl && rows.length > 0 && <>
        {unresolved.length > 0 && <p>Eşleşmeyen veya birden fazla kişiye ait isimler: {unresolved.join(", ")}. Listeden kontrol edin.</p>}
        <label>Yoklama durumu<select value={mark} disabled={busy} onChange={event => setMark(event.target.value as "present" | "absent")}>
          <option value="present">Geldi</option><option value="absent">Gelmedi</option>
        </select></label>
        <fieldset className={styles.roster} disabled={busy || loading}>
          <legend>Kursiyerler</legend>
          {rows.map(row => <label key={row.id} className={styles.check}>
            <input type="checkbox" checked={selected.includes(row.id)} onChange={event => setSelected(previous =>
              event.target.checked ? [...previous, row.id] : previous.filter(id => id !== row.id))}/>
            <span>{row.name}{row.makeup ? " · Telafi" : ""}{row.status ? ` · Kayıtlı: ${labels[row.status] ?? row.status}` : ""}</span>
          </label>)}
        </fieldset>
        <button type="button" disabled={busy || loading || !selected.length} onClick={() => void save(scheduleId, selected, mark)}>
          {selected.length} kursiyerin yoklamasını kaydet
        </button>
      </>}
      {!resultUrl && <Link href="/yoklama">Yoklama ekranını aç →</Link>}
    </div>
  </article>;
}
