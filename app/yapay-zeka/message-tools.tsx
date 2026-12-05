"use client";

import { useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { assistantMessageKey, assistantReminderDraftKey, formatMessage } from "@/lib/assistant/message-format";
import { scheduleAssistantReminder } from "./reminder-action";
import styles from "./workspace.module.css";

export default function MessageTools({ text, edit, editor, userId }: {
  text: string; userId: string; edit: (text: string) => void; editor: RefObject<HTMLTextAreaElement | null>;
}) {
  const router = useRouter();
  const requestId = useRef("");
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [status, setStatus] = useState("");
  const [rememberDraft, setRememberDraft] = useState(true);
  const [saving, setSaving] = useState(false);

  function apply(kind: Parameters<typeof formatMessage>[3]) {
    const node = editor.current;
    if (!node) return;
    const next = formatMessage(text, node.selectionStart, node.selectionEnd, kind);
    edit(next.text);
    requestAnimationFrame(() => { node.focus(); node.setSelectionRange(next.start, next.end); });
  }

  function openMessages() {
    try {
      sessionStorage.setItem(assistantMessageKey(userId), text);
      router.push("/hazir-mesajlar#ready-message-body");
    } catch {
      setStatus("Taslak aktarılamadı. Metni kopyalayarak Hazır Mesajlar’a yapıştırabilirsiniz.");
    }
  }

  async function schedule() {
    if (saving || !title.trim() || !time) return;
    setSaving(true);
    setStatus("");
    try {
      requestId.current ||= crypto.randomUUID();
      const result = await scheduleAssistantReminder(title, time, requestId.current);
      if (result.reminderAt) {
        let draftStatus = "";
        if (rememberDraft && text.trim()) {
          try { localStorage.setItem(assistantReminderDraftKey(userId, requestId.current), text); }
          catch { draftStatus = " Bu tarayıcıda taslak saklanamadı."; }
        }
        setStatus(`Hatırlatma kaydedildi: ${new Date(result.reminderAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}.${draftStatus}`);
        setTitle(""); setTime(""); requestId.current = "";
      } else setStatus(result.error ?? "Hatırlatma kaydedilemedi.");
    } catch { setStatus("Hatırlatma kaydedilemedi."); }
    finally { setSaving(false); }
  }

  return <div className={styles.messageTools}>
    <div className={styles.suggestions} role="group" aria-label="WhatsApp biçimlendirme">
      <button type="button" onClick={() => apply("bold")}>Kalın</button>
      <button type="button" onClick={() => apply("italic")}>İtalik</button>
      <button type="button" onClick={() => apply("bullet")}>Madde işareti</button>
      {text.trim() && <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" style={{display:"inline-flex",alignItems:"center",padding:"8px 14px",borderRadius:10,background:"#146343",color:"white",textDecoration:"none"}}>WhatsApp’tan gönder</a>}
      <button type="button" disabled={!text.trim() || text.length > 12000} onClick={openMessages}>Hazır Mesajlar’a aktar</button>
    </div>
    {!!text.trim() && <section className={styles.messagePreview} aria-label="WhatsApp önizlemesi">
      <h3>WhatsApp önizlemesi</h3>
      <p>{text.split("\n").map((line, index) => <span key={index}>{line.replace(/^- /, "• ").split(/(\*[^*]+\*|_[^_]+_)/g).map((part, partIndex) =>
        /^\*[^*]+\*$/.test(part) ? <strong key={partIndex}>{part.slice(1, -1)}</strong> :
        /^_[^_]+_$/.test(part) ? <em key={partIndex}>{part.slice(1, -1)}</em> : part
      )}<br/></span>)}</p>
    </section>}
    <details>
      <summary>Bu mesajı hatırlat</summary>
      <p className={styles.note}>Seçtiğiniz saatte SprintOS içinde size hatırlatma görünür. Hatırlatmaya aşağıdaki başlık eklenir.</p>
      <div className={styles.fields}>
        <label>Hatırlatma başlığı <input value={title} maxLength={120} disabled={saving} onChange={event => {setTitle(event.target.value);requestId.current = "";}} placeholder="Örn. Cumartesi grubu telafi mesajı"/></label>
        <label>Tarih ve saat (İstanbul) <input type="datetime-local" value={time} disabled={saving} onChange={event => {setTime(event.target.value);requestId.current = "";}}/></label>
      </div>
      <label className={styles.rememberChoice}><input type="checkbox" checked={rememberDraft} disabled={saving || !text.trim()}
        onChange={event => setRememberDraft(event.target.checked)}/> Mesaj taslağını bu tarayıcıda sakla</label>
      <button type="button" disabled={saving || !title.trim() || !time} onClick={() => void schedule()}>{saving ? "Kaydediliyor…" : "Hatırlatmayı kaydet"}</button>
    </details>
    {status && <p role="status">{status}</p>}
  </div>;
}
