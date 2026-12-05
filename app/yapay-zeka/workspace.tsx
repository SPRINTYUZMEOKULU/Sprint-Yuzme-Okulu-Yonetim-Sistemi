"use client";

import Link from "next/link";
import { useState } from "react";
import { askAssistant, type AssistantReply } from "./actions";
import styles from "./workspace.module.css";

const modes = {
  guide: { label: "SprintOS Rehberi", example: "Yoklamada öğrenci görünmüyor, neyi kontrol etmeliyim?" },
  training: { label: "Antrenman", example: "Başlangıç seviyesi için suya nefes verme odaklı 45 dakikalık bir ders taslağı hazırla." },
  progress: { label: "Gelişim Raporu", example: "Suya nefes vermeyi bağımsız yapıyor. Desteksiz kaymada çalışmaya devam ediyor." },
  level: { label: "Seviye Değerlendirmesi", example: "Kazanım gözlemleri: suya nefes vermeyi bağımsız yapıyor. Kaymada hafif destek alıyor." },
  message: { label: "Mesaj Taslağı", example: "Bu hafta telafi süresi dolacak veliler için kısa bir hatırlatma hazırla." },
} as const;

export default function AssistantWorkspace({ context, guardian, owner, canDraft, aiReady, levels }: { context: string; guardian: boolean; owner: boolean; canDraft: boolean; aiReady: boolean; levels: {id: string; name: string}[] }) {
  const [mode, setMode] = useState<keyof typeof modes>("guide");
  const [levelId, setLevelId] = useState("");
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<AssistantReply | null>(null);
  const [pending, setPending] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const example = guardian ? "Veli panelinde şifremi nasıl yenileyebilirim?" : modes[mode].example;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !question.trim()) return;
    setPending(true);
    setReply(null);
    setCopyStatus("");
    try {
      setReply(await askAssistant(mode, question, context, levelId));
    } catch {
      setReply({ text: "İstek tamamlanamadı. Oturumunuzu ve bağlantınızı kontrol edip tekrar deneyin." });
    } finally {
      setPending(false);
    }
  }

  return <section className={styles.card}>
    <div className={styles.modes} role="group" aria-label="Asistan işlemleri">
      {(Object.keys(modes) as (keyof typeof modes)[]).filter(key => key === "guide" || (canDraft && (owner || key !== "message"))).map(key => <button key={key} type="button"
        disabled={pending} aria-pressed={key === mode} onClick={() => { setMode(key); setQuestion(""); setReply(null); setCopyStatus(""); }}>
        {modes[key].label}
      </button>)}
    </div>
    <form className={styles.stack} onSubmit={submit}>
      <label htmlFor="assistant-question">{mode === "guide" ? "SprintOS hakkında ne öğrenmek istiyorsunuz?" : "Taslağa hangi bilgileri ekleyelim?"}</label>
      {mode !== "guide" && <p className={styles.note}>{aiReady ? "Yalnızca anonim gözlem ve hedefleri yazın. Girdi, taslak oluşturmak için yapay zekâ sağlayıcısına gönderilir." : "Taslak oluşturmak için yapay zekâ bağlantısının etkinleştirilmesi gerekiyor."}</p>}
      {(mode === "training" || mode === "level") && levels.length > 0 && <label>Sprint yüzme seviyesi
        <select value={levelId} disabled={pending} onChange={event => setLevelId(event.target.value)}>
          <option value="">{mode === "level" ? "Mevcut seviyeyi seçin" : "Seviyeyi metinde belirt"}</option>
          {levels.map(level => <option key={level.id} value={level.id}>{level.name}</option>)}
        </select>
      </label>}
      <textarea id="assistant-question" rows={4} value={question} maxLength={1800} placeholder={example} onChange={event => setQuestion(event.target.value)} />
      <div className={styles.controls}>
        <button type="button" disabled={pending} onClick={() => setQuestion(example)}>Örnek soruyu kullan</button>
        <button type="submit" disabled={pending || !question.trim() || (mode !== "guide" && !aiReady)}>{pending ? "Hazırlanıyor…" : mode === "guide" ? "Sor" : "Taslak hazırla"}</button>
      </div>
    </form>
    <div aria-live="polite">
      {reply && <article className={styles.reply}>
        {reply.guide ? <><h2>{reply.text}</h2><ol>{reply.guide.steps.map(step => <li key={step}>{step}</li>)}</ol><Link href={reply.guide.href}>{reply.guide.action} →</Link></> : <p>{reply.text}</p>}
        {reply.copy && <button type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(reply.text); setCopyStatus("Kopyalandı."); }
          catch { setCopyStatus("Kopyalanamadı. Taslak metnini seçerek kopyalayabilirsiniz."); }
        }}>Taslağı kopyala</button>}
        {copyStatus && <p>{copyStatus}</p>}
      </article>}
    </div>
  </section>;
}
