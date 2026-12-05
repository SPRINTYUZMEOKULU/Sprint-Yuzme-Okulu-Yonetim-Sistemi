"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icons } from "@/app/components/dashboard-icons";
import { askAssistant, type AssistantReply } from "./actions";
import { assistantReminderDraftKey } from "@/lib/assistant/message-format";
import MessageTools from "./message-tools";
import styles from "./workspace.module.css";

const modes = {
  guide: { label: "SprintOS Rehberi", note: "Bir ekranı veya işlemi bulun", icon: "assistant" },
  training: { label: "Antrenman Planı", note: "Seviyeye göre ders tasarla", icon: "calendar" },
  progress: { label: "Gelişim Raporu", note: "Gözlemleri veli raporuna dönüştür", icon: "note" },
  level: { label: "Seviye Değerlendirmesi", note: "Gözlemleri kazanımlarla karşılaştır", icon: "levels" },
  message: { label: "Mesaj Taslağı", note: "WhatsApp metni hazırla", icon: "message" },
} as const;

const examples = {
  training: ["Suya alışma ve kontrollü nefes", "Serbest stilde yan nefes", "Sırtüstü dengesi"],
  progress: ["Suya nefes vermeyi bağımsız yapıyor. Desteksiz kaymada hafif destek gerekiyor.", "Kulaç ritmini koruyor. Yan nefeste başını fazla kaldırıyor."],
  level: ["Suya nefes vermeyi bağımsız yapıyor. Kaymada hafif destek alıyor."],
  message: ["Telafi süresi yaklaşan veliler için hatırlatma hazırla.", "İlk derse katılacak veliler için kısa malzeme bilgilendirmesi hazırla."],
};

type Mode = keyof typeof modes;

export default function AssistantWorkspace({ context, guardian, finance, owner, canDraft, aiReady, levels, userId, startMessage, canManageCompensation, reminderId }: {
  userId: string; reminderId?: string; startMessage: boolean; canManageCompensation: boolean; context: string; guardian: boolean; finance: boolean; owner: boolean; canDraft: boolean; aiReady: boolean; levels: { id: string; name: string }[];
}) {
  const [mode, setMode] = useState<Mode>(startMessage && owner ? "message" : "guide");
  const editor = useRef<HTMLTextAreaElement>(null);
  const [levelId, setLevelId] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<AssistantReply | null>(null);
  const [edited, setEdited] = useState("");
  const [pending, setPending] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    if (!owner || !reminderId) return;
    try {
      const remembered = localStorage.getItem(assistantReminderDraftKey(userId, reminderId));
      if (remembered) { setEdited(remembered); setReply({ text: remembered, copy: true }); }
    } catch { /* A reminder can still reopen the message workspace. */ }
  }, [owner, reminderId, userId]);
  const quickPrompts = guardian
    ? ["Veli şifremi nasıl yenilerim?", "Yoklama nerede?", "Gelişim raporunu nasıl görürüm?"]
    : ["Yoklamada öğrenci görünmüyor", ...(canManageCompensation ? ["Telafi bitiş tarihini nereden kontrol ederim?"] : []), ...(finance ? ["Dekontu nasıl eşleştiririm?"] : [])];
  const prompts = mode === "guide" ? quickPrompts : examples[mode];

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !question.trim()) return;
    setPending(true);
    setReply(null);
    setCopyStatus("");
    try {
      const next = await askAssistant(mode, question, context, levelId, mode === "training" ? minutes : undefined);
      setReply(next);
      setEdited(next.copy ? next.text : "");
    } catch {
      setReply({ text: "İstek tamamlanamadı. Oturumunuzu ve bağlantınızı kontrol edip tekrar deneyin." });
    } finally {
      setPending(false);
    }
  }

  return <section className={styles.card} aria-label="Asistan çalışma alanı">
    {canDraft && <div className={styles.modes} role="group" aria-label="Asistan işlemleri">
      {(Object.keys(modes) as Mode[]).filter(key => owner || key !== "message").map(key => {
        const Icon = Icons[modes[key].icon];
        return <button key={key} type="button" disabled={pending} aria-pressed={key === mode}
          onClick={() => { if (mode !== key) { setMode(key); setQuestion(""); setReply(null); setCopyStatus(""); } }}>
          <Icon width={20} height={20}/><span>{modes[key].label}<small>{modes[key].note}</small></span>
        </button>;
      })}
    </div>}
    <form className={styles.stack} onSubmit={submit} aria-busy={pending}>
      <label htmlFor="assistant-question">{mode === "guide" ? "SprintOS hakkında ne öğrenmek istiyorsunuz?" : mode === "training" ? "Dersin hedefi ne?" : "Taslağa hangi bilgileri ekleyelim?"}</label>
      <div className={styles.fields}>
        {(mode === "training" || mode === "level") && levels.length > 0 && <label>Sprint yüzme seviyesi
          <select value={levelId} required={mode === "level"} disabled={pending} onChange={event => setLevelId(event.target.value)}>
            <option value="">{mode === "level" ? "Mevcut seviyeyi seçin" : "Seviyeyi metinde belirt"}</option>
            {levels.map(level => <option key={level.id} value={level.id}>{level.name}</option>)}
          </select>
        </label>}
        {mode === "training" && <label>Ders süresi
          <select value={minutes} disabled={pending} onChange={event => setMinutes(Number(event.target.value))}>
            {[30, 45, 60, 75, 90].map(value => <option key={value} value={value}>{value} dakika</option>)}
          </select>
        </label>}
      </div>
      <textarea id="assistant-question" rows={4} value={question} disabled={pending} maxLength={1800} placeholder={prompts[0]} onChange={event => setQuestion(event.target.value)} />
      <div className={styles.suggestions} aria-label="Örnek sorular">
        {prompts.map(prompt => <button key={prompt} disabled={pending} type="button" onClick={() => setQuestion(prompt)}>{prompt}</button>)}
      </div>
      <div className={styles.controls}>
        {mode !== "guide" && <p className={styles.note}>{aiReady ? "Anonim gözlemler yazın. Taslak yapay zekâ sağlayıcısıyla hazırlanır." : "Yapay zekâ bağlantısı hazır değil."}</p>}
        <button type="submit" disabled={pending || !question.trim() || (mode !== "guide" && !aiReady) || (mode === "level" && !levelId)}>
          {pending ? "Hazırlanıyor…" : mode === "guide" ? "Rehberde ara" : "Taslak hazırla"}
        </button>
      </div>
      {mode === "message" && !reply && <button type="button" disabled={pending} onClick={() => {
        setEdited(question); setReply({text: question, copy: true}); setCopyStatus("");
      }}>Mesajı elle yaz</button>}
      {mode === "level" && !levels.length && <p className={styles.note}>Değerlendirme için en az bir aktif Sprint seviyesi gerekir.</p>}
    </form>
    <div aria-live="polite">
      {reply && <article className={styles.reply}>
        {reply.guide ? <>
          <h2>{reply.text}</h2><ol>{reply.guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
          <Link href={reply.guide.href}>{reply.guide.action} →</Link>
          {!!reply.related?.length && <div className={styles.related}>
            <h3>İlgili işlemler</h3>
            {reply.related.map(guide => <Link key={guide.href} href={guide.href}>{guide.title} →</Link>)}
          </div>}
        </> : reply.copy ? <>
          <label htmlFor="assistant-draft">Düzenlenebilir taslak</label>
          <textarea ref={editor} id="assistant-draft" rows={10} value={edited} onChange={event => { setEdited(event.target.value); setCopyStatus(""); }}/>
          {mode === "message" && <MessageTools text={edited} editor={editor} userId={userId} edit={value => {setEdited(value);setCopyStatus("");}}/>}
          <div className={styles.controls}>
            <button type="button" disabled={!edited.trim()} onClick={async () => {
              try { await navigator.clipboard.writeText(edited); setCopyStatus("Düzenlenen taslak kopyalandı."); }
              catch { setCopyStatus("Kopyalanamadı. Metni seçerek kopyalayabilirsiniz."); }
            }}>Taslağı kopyala</button>
            {edited !== reply.text && <button type="button" onClick={() => { setEdited(reply.text); setCopyStatus(""); }}>İlk taslağa dön</button>}
            {copyStatus && <p role="status">{copyStatus}</p>}
          </div>
        </> : <p>{reply.text}</p>}
      </article>}
    </div>
  </section>;
}
