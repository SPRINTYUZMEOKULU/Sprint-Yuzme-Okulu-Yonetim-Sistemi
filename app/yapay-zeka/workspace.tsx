"use client";

import { assistantDraftRevision, assistantListFollowUp } from "@/lib/assistant/follow-up";
import Image from "next/image";
import { assistantDraftCommand } from "@/lib/assistant/draft-command";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { insightCommand, type InsightKind } from "@/lib/assistant/insights";
import { getAssistantInsight, type InsightResult } from "./insight-actions";
import InsightPanel from "./insight-panel";
import { useEffect, useRef, useState } from "react";
import { Icons } from "@/app/components/dashboard-icons";
import { askAssistant, type AssistantReply } from "./actions";
import { assistantReminderDraftKey } from "@/lib/assistant/message-format";
import VoiceDesk from "./voice-desk";
import AttendancePanel from "./attendance-panel";
import CommandPanel from "./command-panel";
import { registrationReview, assistantCommand, assistantScreen, normalizeAssistantText } from "@/lib/assistant/commands";
import MessageTools from "./message-tools";
import styles from "./workspace.module.css";

const modes = {
  command: { label: "İşlem Asistanı", note: "Komut yaz veya işlem başlat", icon: "assistant" },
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
type Insight = { kind: InsightKind; result: InsightResult; id: number; share?: boolean; coach?: string };
type PastTurn = { question: string; response?: string; list?: Extract<InsightResult, { rows: unknown }>["rows"] };

export default function AssistantWorkspace({ context, guardian, finance, owner, canDraft, aiReady, levels, userId, startMessage, canManageCompensation, reminderId, contextStudent }: {
  contextStudent?: { id: string; name: string };
  userId: string; reminderId?: string; startMessage: boolean; canManageCompensation: boolean; context: string; guardian: boolean; finance: boolean; owner: boolean; canDraft: boolean; aiReady: boolean; levels: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [insight, setInsight] = useState<Insight>();
  const [history, setHistory] = useState<PastTurn[]>([]);
  const [attachment, setAttachment] = useState<File>();
  const [submittedFile, setSubmittedFile] = useState("");
  const lastDraft = useRef<{ mode: Exclude<Mode, "command" | "guide">; text: string; minutes: number } | null>(null);
  const latestResponse = useRef<HTMLDivElement>(null);
  const [submitted, setSubmitted] = useState("");
  const [paymentView, setPaymentView] = useState("/odemeler");
  const [mode, setMode] = useState<Mode>(startMessage && owner ? "message" : guardian ? "guide" : "command");
  const tools = useRef<HTMLDetailsElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [levelId, setLevelId] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<AssistantReply | null>(null);
  const [edited, setEdited] = useState("");
  const [pending, setPending] = useState(false);
  const [command, setCommand] = useState<{ value: ReturnType<typeof assistantCommand>; text: string; id: number } | null>(null);
  const sequence = useRef(0);
  const [screen, setScreen] = useState<{href:string;name:string}>();
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    if (!owner || !reminderId) return;
    try {
      const remembered = localStorage.getItem(assistantReminderDraftKey(userId, reminderId));
      if (remembered) { setEdited(remembered); setReply({ text: remembered, copy: true }); }
    } catch { /* A reminder can still reopen the message workspace. */ }
  }, [owner, reminderId, userId]);
  useEffect(() => {
    if (submitted && !pending) latestResponse.current?.scrollIntoView({ block: "start", behavior: "auto" });
  }, [submitted, pending]);

  function resetChat() {
    setHistory([]); setQuestion(""); setSubmitted(""); setInsight(undefined); setReply(null);
    setCommand(null); setScreen(undefined); setEdited(""); setCopyStatus(""); setAttachment(undefined); setSubmittedFile("");
    setPaymentView("/odemeler"); lastDraft.current = null;
    setMode("command");
  }

  const quickPrompts = guardian
    ? ["Veli şifremi nasıl yenilerim?", "Yoklama nerede?", "Gelişim raporunu nasıl görürüm?"]
    : ["Yoklamada öğrenci görünmüyor", ...(canManageCompensation ? ["Telafi bitiş tarihini nereden kontrol ederim?"] : []), ...(finance ? ["Dekontu nasıl eşleştiririm?"] : [])];
  const shortcuts = [
    { icon: Icons.clock, label: "Vadesi gelenler", text: "Bu hafta ödemesi gerekenleri göster" },
    { icon: Icons.wallet, label: "Gelen ödemeler", text: "Bu hafta ödemesi gelenleri göster" },
    { icon: Icons.levels, label: "Ders hakkı bitenler", text: "Ders hakkı bitenleri göster" },
    { icon: Icons.calendar, label: "Bugün başlayacaklar", text: "Bugün yeni başlayacak kursiyerler kimler?" },
  ];
  const prompts = mode === "command" ? shortcuts.map(item => item.text) : mode === "guide" ? quickPrompts : examples[mode];

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(question);
  }

  async function run(question: string, share = false) {
    if (pending || !question.trim()) return;
    const previousInsight = insight;
    const file = share ? undefined : attachment;
    if (mode === "command" && submitted) {
      const past: PastTurn = { question: submitted,
        response: reply?.copy ? edited : reply?.text ?? (command ? "İşlem kartı açıldı." : screen?.name),
        list: insight && "rows" in insight.result ? insight.result.rows : undefined };
      setHistory(items => [...items.slice(-9), past]);
    }
    if (mode === "command") setQuestion("");
    setAttachment(undefined);
    setSubmittedFile(file?.name ?? "");
    setInsight(undefined);
    setSubmitted(mode === "command" ? question.trim() : "");
    setPending(true);
    setReply(null);
    setCommand(null);
    setScreen(undefined);
    setCopyStatus("");
    let nextMode = mode;
    let previousDraft: string | undefined;
    let previousMinutes: number | undefined;
    if (mode === "command") {
      const review=file?null:registrationReview(question);
      if(review && (review.today||review.closure)){
        setScreen({href:review.href,name:review.name});
        setReply({text:"Doğru başvuruyu listeden seçin. Hiçbir kayıt değiştirilmedi."});
        setPending(false);
        return;
      }
      const report = file ? null : insightCommand(question);
      if (!report && !file && previousInsight && "rows" in previousInsight.result) {
        const followUp = assistantListFollowUp(question, previousInsight.result.rows);
        if (followUp) {
          if (followUp.unresolved) setReply({ text: "Şube, grup veya seans eşleşmedi. Önceki listeden bir şube adı ya da 19.00 gibi bir saat yazın." });
          const result = followUp.unresolved ? previousInsight.result : { ...previousInsight.result, rows: followUp.rows };
          setInsight({ ...previousInsight, result, id: ++sequence.current,
            share: !followUp.unresolved && followUp.share && (previousInsight.kind === "starting" || previousInsight.kind === "ended"), coach: followUp.recipient });
          setPending(false);
          return;
        }
      }
      if (report) {
        try {
          const result = await getAssistantInsight(report);
          if (!("error" in result) && (report === "due" || report === "received")) setPaymentView(result.href);
          if (!("error" in result) && (report === "due" || report === "received") && assistantScreen(question)?.href === "/odemeler" && /\baç\b/iu.test(question)) router.push(result.href);
          else setInsight({ kind: report, result, id: ++sequence.current, share: share || /\b(?:gonder|paylas)\b/.test(normalizeAssistantText(question)) });
        } catch {
          setInsight({ kind: report, result: { error: "Liste yüklenemedi. Tekrar deneyin." }, id: ++sequence.current });
        } finally { setPending(false); }
        return;
      }
      const revision = !file && assistantDraftRevision(question) ? lastDraft.current : null;
      const draft = file ? "training" : assistantDraftCommand(question) ?? revision?.mode;
      if (revision && draft === revision.mode) {
        previousDraft = reply?.copy && edited ? edited : revision.text;
        previousMinutes = revision.minutes;
      }
      if (draft && canDraft && (draft !== "message" || owner)) {
        if (draft === "level" && !levelId) {
          setMode("level");
          setReply({ text: "Mevcut Sprint yüzme seviyesini seçin ve değerlendirme için gözlemlerinizi ekleyin." });
          setPending(false);
          return;
        }
        nextMode = draft;
      }
      const value = assistantCommand(question);
      if (nextMode === "command" && value.kind !== "guide") {
        setCommand({ value, text: question.trim(), id: ++sequence.current });
        setPending(false);
        return;
      }
      const target = assistantScreen(question);
      if (nextMode === "command" && target) {
        if (/\b(aç|git|götür)\b/iu.test(question)) router.push(target.href === "/odemeler" ? paymentView : target.href);
        else setScreen(target);
        setPending(false);
        return;
      }
    }
    try {
      const form = file ? new FormData() : undefined;
      form?.set("plan", file!);
      const requestedMinutes = Number(question.match(/\b(\d{2,3})\s*dakika/iu)?.[1]);
      const duration = requestedMinutes >= 15 && requestedMinutes <= 120 ? requestedMinutes : previousMinutes ?? minutes;
      const next = await askAssistant(nextMode === "command" ? "guide" : nextMode, question, context, levelId, nextMode === "training" ? duration : undefined, { previous: previousDraft, attachment: form });
      if (next.copy && nextMode !== "command" && nextMode !== "guide") lastDraft.current = { mode: nextMode, text: next.text, minutes: duration };
      if (file && !next.copy) { setAttachment(file); setQuestion(question); }
      setReply(next);
      setEdited(next.copy ? next.text : "");
    } catch {
      if (file) { setAttachment(file); setQuestion(question); }
      setReply({ text: "İstek tamamlanamadı. Oturumunuzu ve bağlantınızı kontrol edip tekrar deneyin." });
    } finally {
      setPending(false);
    }
  }

  return <section className={styles.card} aria-label="Asistan çalışma alanı">
    {!guardian && <header className={styles.workspaceHeader}>
      <h1><Image src="/sprint-logo.png" width={42} height={42} alt="Sprint Yüzme Okulu"/> SprintOS Asistanı</h1>
      <div className={styles.chatHeaderActions}><button type="button" disabled={pending} onClick={resetChat}>Yeni sohbet</button>
      <details className={styles.toolMenu} ref={tools}><summary>Araçlar</summary>
      <div className={styles.modes} role="group" aria-label="Asistan işlemleri">
      {(Object.keys(modes) as Mode[]).filter(key => key === "command" || key === "guide" || (canDraft && (owner || key !== "message"))).map(key => {
        const Icon = Icons[modes[key].icon];
        return <button key={key} type="button" disabled={pending} aria-pressed={key === mode}
          onClick={() => { if (tools.current) tools.current.open = false; if (mode !== key) { setMode(key); setQuestion(""); setInsight(undefined); setReply(null); setCommand(null); setScreen(undefined); setCopyStatus(""); } }}>
          <Icon width={20} height={20}/><span>{modes[key].label}<small>{modes[key].note}</small></span>
        </button>;
      })}
    </div></details></div></header>}
    {!guardian && mode === "command" && <VoiceDesk manage={canManageCompensation} reports={canManageCompensation && finance}/>}
    {mode === "command" && !submitted && <div className={styles.chatWelcome}><Icons.assistant width={23} height={23}/><div><strong>Bugün ne yapmak istersiniz?</strong><p>Bir liste isteyin, bir ekran açın veya antrenman planı hazırlatın.</p></div></div>}
    {mode === "command" && !submitted && <div className={styles.shortcutGrid} aria-label="Hızlı komutlar">
        {shortcuts.map(item => <button key={item.label} disabled={pending} type="button" onClick={() => { void run(item.text); }}><item.icon width={18} height={18} aria-hidden="true"/><span>{item.label}</span></button>)}
      </div>}
    {mode === "command" && <details className={styles.shareEntry}><summary>Eğitmene liste gönder</summary>
      <div className={styles.suggestions}>{shortcuts.slice(2).map(item => <button key={item.label} type="button" disabled={pending} onClick={() => { void run(item.text, true); }}>{item.label}</button>)}</div>
    </details>}
    {mode === "command" && history.map((turn, index) => <div key={index}>
      <p className={styles.chatQuestion}>{turn.question}</p>
      <div className={styles.reply}>{turn.list ? <details><summary>{turn.list.length} sonuç</summary>
        <ul>{turn.list.map(row => <li key={row.key}>{[row.name, row.branch, row.time].filter(Boolean).join(" · ")}</li>)}</ul>
      </details> : <p>{turn.response}</p>}</div>
    </div>)}
    <div ref={latestResponse} className={styles.latestResponse}>
    {mode === "command" && submitted && <p className={styles.chatQuestion}>{submitted}{submittedFile && <small className={styles.fileLabel}>{submittedFile}</small>}</p>}
    <div aria-live="polite">{insight && <InsightPanel key={insight.id} kind={insight.kind} data={insight.result} initialShare={insight.share} preferredCoach={insight.coach} />}{pending && mode === "command" && <p role="status">SprintOS kayıtları sorgulanıyor…</p>}</div>
    {screen && <article className={styles.reply}><Link href={screen.href}>{screen.name} ekranını aç →</Link></article>}
    {command && (command.value.kind === "attendance" ? <AttendancePanel key={command.id} text={command.text} /> : <CommandPanel key={command.id} command={{ ...command.value, kind: command.value.kind }} text={command.text} contextStudent={contextStudent} />)}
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
          {(mode === "message" || mode === "command" && lastDraft.current?.mode === "message") && <MessageTools text={edited} editor={editor} userId={userId} edit={value => {setEdited(value);setCopyStatus("");}}/>}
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
    </div></div>
    <form className={mode === "command" ? `${styles.stack} ${styles.chatComposer}` : styles.stack} onSubmit={submit} aria-busy={pending}>
      <label className={mode === "command" ? styles.srOnly : undefined} htmlFor="assistant-question">{mode === "command" ? "SprintOS’ta ne yapmak istiyorsunuz?" : mode === "guide" ? "SprintOS hakkında ne öğrenmek istiyorsunuz?" : mode === "training" ? "Dersin hedefi ne?" : "Taslağa hangi bilgileri ekleyelim?"}</label>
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
      {attachment && mode === "command" && <div className={styles.attachmentChip}><span>{attachment.name}</span><button type="button" disabled={pending} onClick={() => setAttachment(undefined)}>Kaldır</button></div>}
      <div className={mode === "command" ? styles.composer : styles.stack}>
        {mode === "command" && aiReady && <label className={styles.attachButton} title="PDF veya TXT antrenman planı ekle">＋
          <input type="file" accept=".pdf,.txt" aria-label="Antrenman planı ekle" disabled={pending} onChange={event => {
            const file = event.target.files?.[0]; event.target.value = "";
            if (file) { setAttachment(file); setQuestion(current => current || "Bu antrenman planını 45 dakikaya göre düzenle"); }
          }}/>
        </label>}
        <textarea id="assistant-question" rows={mode === "command" ? 2 : 4} value={question} disabled={pending} maxLength={1800} placeholder={mode === "command" ? "SprintOS’a bir şey sorun…" : prompts[0]} onChange={event => setQuestion(event.target.value)} />
        {mode === "command" && <button type="submit" aria-label="Komutu gönder" disabled={pending || !question.trim()}>{pending ? "…" : "➤"}</button>}
      </div>
      {mode !== "command" && <div className={styles.suggestions}>
        {prompts.map(prompt => <button key={prompt} disabled={pending} type="button" onClick={() => setQuestion(prompt)}>{prompt}</button>)}
      </div>}
      {mode !== "command" && <div className={styles.controls}>
        {mode !== "guide" && <p className={styles.note}>{aiReady ? "Anonim gözlemler yazın." : "Yapay zekâ bağlantısı hazır değil."}</p>}
        <button type="submit" disabled={pending || !question.trim() || (mode !== "guide" && !aiReady) || (mode === "level" && !levelId)}>
          {pending ? "Hazırlanıyor…" : mode === "guide" ? "Rehberde ara" : "Taslak hazırla"}
        </button>
      </div>}
      {mode === "message" && !reply && <button type="button" disabled={pending} onClick={() => {
        setEdited(question); setReply({text: question, copy: true}); setCopyStatus("");
      }}>Mesajı elle yaz</button>}
      {mode === "level" && !levels.length && <p className={styles.note}>Değerlendirme için en az bir aktif Sprint seviyesi gerekir.</p>}
    </form>
  </section>;
}
