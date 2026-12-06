"use client";

import Link from "next/link";
import { useState } from "react";
import type { InsightResult } from "./insight-actions";
import type { InsightKind } from "@/lib/assistant/insights";
import styles from "./workspace.module.css";

const titles = { due: "Bu hafta ödemesi gerekenler", received: "Bu hafta gelen ödemeler", ended: "Ders hakkı bitenler" };
const money = (amount: number) => `${amount.toLocaleString("tr-TR")} TL`;
const dateLabel = (date: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" }).format(new Date(date + "T12:00:00+03:00"));

function csvCell(value: string) {
  const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export default function InsightPanel({ kind, data }: { kind: InsightKind; data: InsightResult }) {
  const [branch, setBranch] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("");
  if ("error" in data) return <section className={styles.reply}><h2>{titles[kind]}</h2><p role="alert">{data.error}</p></section>;

  const branches = [...new Set(data.rows.flatMap(row => row.branch ? [row.branch] : []))].sort((a,b) => a.localeCompare(b,"tr"));
  const branchRows = data.rows.filter(row => !branch || row.branch === branch);
  const groups = [...new Set(branchRows.flatMap(row => row.group ? [row.group] : []))].sort((a,b) => a.localeCompare(b,"tr"));
  const rows = branchRows.filter(row => !group || row.group === group);
  const amount = rows.reduce((total,row) => total + (row.amount ?? 0), 0);
  const list = [`*Sprint Yüzme Okulu | Ders hakkı bitenler*`, [branch, group].filter(Boolean).join(" · "), `${rows.length} kursiyer`, "",
    ...rows.map((row, index) => `${index + 1}. ${[row.name, row.branch, row.group, "0 ders"].filter(Boolean).join(" · ")}`)].filter(Boolean).join("\n");
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(list)}`;

  function download() {
    const csv = [["Kursiyer", "Şube", "Grup", "Kalan ders"], ...rows.map(row => [row.name, row.branch || "", row.group || "", "0"])]
      .map(columns => columns.map(csvCell).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ders-hakki-bitenler.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className={styles.insight} aria-label={titles[kind]}>
    <header><h2>{titles[kind]}</h2>{kind !== "ended" && <p>{dateLabel(data.start)} – {dateLabel(data.last)}</p>}</header>
    {kind === "ended" && data.rows.length > 0 && <div className={styles.fields}>
      <label>Şube<select value={branch} onChange={event => { setBranch(event.target.value); setGroup(""); setStatus(""); }}>
        <option value="">Tüm şubeler</option>{branches.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label>Grup<select value={group} onChange={event => { setGroup(event.target.value); setStatus(""); }}>
        <option value="">Tüm gruplar</option>{groups.map(name => <option key={name}>{name}</option>)}
      </select></label>
    </div>}
    <div className={styles.metrics}>
      <strong>{rows.length} {kind === "received" ? "ödeme" : "kursiyer"}</strong>
      {kind !== "ended" && <strong className={kind === "due" ? styles.due : styles.received}>{money(amount)} <small>{kind === "due" ? "bekliyor" : "tahsil edildi"}</small></strong>}
    </div>
    {rows.length ? <ul className={styles.insightRows}>
      {rows.map(row => <li key={row.key}><Link href={`/ogrenciler/${row.id}`}>
        <span><strong>{row.name}</strong>{kind === "ended" && <small>{[row.branch, row.group].filter(Boolean).join(" · ")}</small>}</span>
        <span className={kind === "received" ? styles.receivedText : styles.dueText}><strong>{kind === "ended" ? "0 ders" : money(row.amount ?? 0)}</strong>{row.date && <small>{dateLabel(row.date)}</small>}</span><span aria-hidden="true">›</span>
      </Link></li>)}
    </ul> : <p>Bu filtreye uygun kayıt bulunamadı.</p>}
    {kind === "ended" && rows.length > 0 && <div className={styles.suggestions}>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(list); setStatus("Liste kopyalandı."); }
        catch { setStatus("Liste kopyalanamadı. CSV olarak indirebilirsiniz."); }
      }}>Listeyi kopyala</button>
      <button type="button" onClick={download}>CSV indir</button>
      {whatsappUrl.length <= 7500 ? <a className={styles.insightAction} href={whatsappUrl} target="_blank" rel="noopener noreferrer">Eğitmene WhatsApp’tan gönder</a> :
        <p>Liste uzun. WhatsApp için bir şube veya grup seçin.</p>}
    </div>}
    {status && <p role="status">{status}</p>}
    <Link className={styles.insightAction} href={data.href}>{kind === "ended" ? "Öğrenci Merkezi’nde aç" : kind === "due" ? "Ödeme Merkezi’nde aç" : "Tahsilatları aç"} →</Link>
  </section>;
}
