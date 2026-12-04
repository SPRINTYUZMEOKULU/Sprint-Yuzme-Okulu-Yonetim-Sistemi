"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import "./level-assignment.css";

type Student = { id: string; name: string; level: string | null };

export default function LevelAssignment({ groupName, students, levels, compact = false }: {
  groupName: string;
  students: Student[];
  levels: string[];
  compact?: boolean;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [studentId, setStudentId] = useState("");
  const [level, setLevel] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const student = students.find((row) => row.id === studentId);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!student || !levels.includes(level) || pending) return;

    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/operation-student-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "level", student_ids: [student.id], level }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok || !result.appliedIds?.includes(student.id)) {
        throw new Error(result?.error || "Seviye kaydedilemedi. Tekrar deneyin.");
      }
      setSaved(`${student.name} · ${result.level} kaydedildi.`);
      dialog.current?.close();
      router.refresh();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Seviye kaydedilemedi.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" className="planLevelButton" onClick={() => {
      setStudentId(students.length === 1 ? students[0].id : "");
      setLevel("");
      setError("");
      setSaved("");
      dialog.current?.showModal();
    }}>{compact && students[0]?.level ? "Seviye değiştir" : "Seviye ata"}</button>
    {saved && <p className="planLevelStatus" role="status">{saved}</p>}
    <dialog className="planLevelDialog" aria-labelledby={titleId} ref={dialog}
      onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <form onSubmit={save} aria-busy={pending}>
        <header><h2 id={titleId}>Seviye ata</h2><p>{groupName}</p></header>
        <label>Öğrenci
          <select value={studentId} required disabled={pending} onChange={(event) => {
            setStudentId(event.target.value);
            setLevel("");
            setError("");
          }}>
            <option value="" disabled>Öğrenci seçin</option>
            {students.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>
        {student && <p>Mevcut seviye <strong>{student.level || "Atanmadı"}</strong></p>}
        <label>Yeni seviye
          <select value={level} onChange={(event) => setLevel(event.target.value)} required disabled={!student || pending}>
            <option value="" disabled>Seviye seçin</option>
            {levels.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        {error && <p className="planWarning" role="alert">{error}</p>}
        <footer>
          <button type="button" disabled={pending} onClick={() => dialog.current?.close()}>Vazgeç</button>
          <button type="submit" disabled={pending || !student || !level}>{pending ? "Kaydediliyor…" : "Seviyeyi kaydet"}</button>
        </footer>
      </form>
    </dialog>
  </>;
}
