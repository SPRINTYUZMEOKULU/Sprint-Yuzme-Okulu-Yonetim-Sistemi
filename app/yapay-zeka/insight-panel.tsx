"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { normalizeAssistantText } from "@/lib/assistant/commands";
import { getAssistantCoaches, type InsightResult } from "./insight-actions";
import type { InsightKind } from "@/lib/assistant/insights";
import styles from "./workspace.module.css";

const titles = { due: "Bu hafta ödemesi gerekenler", received: "Bu hafta gelen ödemeler", ended: "Ders hakkı bitenler", starting: "Bugün başlayacaklar" };
const money = (amount: number) => `${amount.toLocaleString("tr-TR")} TL`;
const dateLabel = (date: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" }).format(new Date(date + "T12:00:00+03:00"));

function csvCell(value: string) {
  const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export default function InsightPanel({ kind, data, initialShare = false, preferredCoach }: { kind: InsightKind; data: InsightResult; initialShare?: boolean; preferredCoach?: string }) {
  const [branch, setBranch] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("");
  const [time, setTime] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [coachId, setCoachId] = useState("");
  const [coaches, setCoaches] = useState<Awaited<ReturnType<typeof getAssistantCoaches>>>([]);
  const [coachStatus, setCoachStatus] = useState("");
  const shareable = kind === "ended" || kind === "starting";
  const starting = kind === "starting";
  async function openShare() {
    dialog.current?.showModal();
    if (coaches.length) return;
    setCoachStatus("Eğitmenler yükleniyor…");
    try {
      const result = await getAssistantCoaches();
      setCoaches(result);
      if (preferredCoach) {
        const name = normalizeAssistantText(preferredCoach);
        const matches = result.filter(item => {
          const candidate = normalizeAssistantText(item.name);
          return candidate === name || candidate.startsWith(name + " ");
        });
        if (matches.length === 1) setCoachId(matches[0].id);
        else { setCoachStatus("Eğitmeni listeden seçin."); return; }
      }
      setCoachStatus(result.length ? "" : "Kayıtlı numarası olan eğitmen bulunamadı. WhatsApp’ta kişi seçebilirsiniz.");
    } catch { setCoachStatus("Eğitmen listesi yüklenemedi. WhatsApp’ta kişi seçebilirsiniz."); }
  }
  useEffect(() => { if (initialShare && dialog.current) void openShare(); }, [initialShare]);
  if ("error" in data) return <section className={styles.reply}><h2>{titles[kind]}</h2><p role="alert">{data.error}</p></section>;

  const branches = [...new Set(data.rows.flatMap(row => row.branch ? [row.branch] : []))].sort((a,b) => a.localeCompare(b,"tr"));
  const branchRows = data.rows.filter(row => !branch || row.branch === branch);
  const groups = [...new Set(branchRows.flatMap(row => row.group ? [row.group] : []))].sort((a,b) => a.localeCompare(b,"tr"));
  const groupRows = branchRows.filter(row => !group || row.group === group);
  const times = [...new Set(groupRows.flatMap(row => row.time ? [row.time] : []))].sort();
  const rows = groupRows.filter(row => !time || row.time === time);
  const amount = rows.reduce((total,row) => total + (row.amount ?? 0), 0);
  const list = [`*Sprint Yüzme Okulu | ${titles[kind]}*`, [branch, group, time].filter(Boolean).join(" · "), `${rows.length} kursiyer`, "",
    ...rows.map((row, index) => `${index + 1}. ${[row.name, row.branch, row.group, starting ? row.time : "0 ders"].filter(Boolean).join(" · ")}`)].filter(Boolean).join("\n");
  const coach = coaches.find(item => item.id === coachId);
  const message = `${coach ? `Merhaba ${coach.name} Hocam,\n\n` : ""}${list}`;
  const whatsappUrl = `https://wa.me/${coach?.phone ?? ""}?text=${encodeURIComponent(message)}`;

  function download() {
    const csv = [["Kursiyer", "Şube", "Grup", starting ? "Seans" : "Kalan ders"], ...rows.map(row => [row.name, row.branch || "", row.group || "", starting ? row.time ?? "" : "0"])]
      .map(columns => columns.map(csvCell).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = starting ? "bugun-baslayacaklar.csv" : "ders-hakki-bitenler.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className={styles.insight} aria-label={titles[kind]}>
    <header><h2>{titles[kind]}</h2>{kind !== "ended" && <p>{dateLabel(data.start)}{!starting && ` – ${dateLabel(data.last)}`}</p>}</header>
    {shareable && data.rows.length > 0 && <div className={styles.fields}>
      <label>Şube<select value={branch} onChange={event => { setBranch(event.target.value); setGroup(""); setTime(""); setStatus(""); }}>
        <option value="">Tüm şubeler</option>{branches.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label>Grup<select value={group} onChange={event => { setGroup(event.target.value); setTime(""); setStatus(""); }}>
        <option value="">Tüm gruplar</option>{groups.map(name => <option key={name}>{name}</option>)}
      </select></label>
      {starting && <label>Seans<select value={time} onChange={event => setTime(event.target.value)}><option value="">Tüm saatler</option>{times.map(value => <option key={value}>{value}</option>)}</select></label>}
    </div>}
    <div className={styles.metrics}>
      <strong>{rows.length} {kind === "received" ? "ödeme" : "kursiyer"}</strong>
      {!shareable && <strong className={kind === "due" ? styles.due : styles.received}>{money(amount)} <small>{kind === "due" ? "bekliyor" : "tahsil edildi"}</small></strong>}
    </div>
    {shareable && rows.length > 0 && <>
    <button type="button" className={styles.shareButton} onClick={() => void openShare()}>Eğitmene WhatsApp’tan gönder</button>
    <div className={styles.suggestions}>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(list); setStatus("Liste kopyalandı."); }
        catch { setStatus("Liste kopyalanamadı. CSV olarak indirebilirsiniz."); }
      }}>Listeyi kopyala</button>
      <button type="button" onClick={download}>CSV indir</button>
    </div>
    <dialog ref={dialog} className={styles.shareDialog}>
      <form method="dialog"><button type="submit">Kapat</button></form>
      <h2>Eğitmene liste gönder</h2>
      <label>Eğitmen seç<select value={coachId} onChange={event => setCoachId(event.target.value)}>
        <option value="">WhatsApp’ta kişi seç</option>
        {coaches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {coachStatus && <p role="status">{coachStatus}</p>}
      <h3>Mesaj önizlemesi</h3><p className={styles.sharePreview}>{message}</p>
      {whatsappUrl.length <= 7500 ? <a className={styles.insightAction} href={whatsappUrl} target="_blank" rel="noopener noreferrer">WhatsApp’ta aç</a> :
        <p>Liste uzun. WhatsApp için bir şube veya grup seçin.</p>}
    </dialog>
    </>}
    {rows.length ? <ul className={styles.insightRows}>
      {rows.map(row => <li key={row.key}><Link href={`/ogrenciler/${row.id}`}>
        <span><strong>{row.name}</strong>{shareable && <small>{[row.branch, row.group].filter(Boolean).join(" · ")}</small>}</span>
        <span className={kind === "received" ? styles.receivedText : styles.dueText}><strong>{kind === "ended" ? "0 ders" : starting ? row.time ?? "İlk ders" : money(row.amount ?? 0)}</strong>{row.date && <small>{dateLabel(row.date)}</small>}</span><span aria-hidden="true">›</span>
      </Link></li>)}
    </ul> : <p>Bu filtreye uygun kayıt bulunamadı.</p>}
    {status && <p role="status">{status}</p>}
    <Link className={styles.insightAction} href={data.href}>{starting ? "Başlayacak Kursiyerler’i aç" : kind === "ended" ? "Öğrenci Merkezi’nde aç" : kind === "due" ? "Ödeme Merkezi’nde aç" : "Tahsilatları aç"} →</Link>
  </section>;
}
