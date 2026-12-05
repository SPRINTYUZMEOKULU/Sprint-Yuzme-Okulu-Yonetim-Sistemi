"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { findReceipt, readReceipt } from "./receipt-actions";

export default function ReceiptLookup({ canReadPhoto }: { canReadPhoto: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [match, setMatch] = useState<{ id: string; status: string } | null>(null);

  async function scan() {
    if (!file || pending) return;
    setPending(true); setMatch(null); setMessage("");
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const context = canvas.getContext("2d", { alpha: false });
      try {
        if (!context) throw new Error("Fotoğraf hazırlanamadı.");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      } finally {
        bitmap.close();
      }
      const image = canvas.toDataURL("image/jpeg", 0.83);
      const result = await readReceipt(image);
      if (result.error) setMessage(result.error);
      else {
        setReference(result.reference ?? ""); setAmount(result.amount ?? "");
        setMessage("Okunan alanları dekontla karşılaştırıp sorgulayın.");
      }
    } catch {
      setMessage("Fotoğraf okunamadı. Bilgileri elle girebilirsiniz.");
    } finally { setPending(false); }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setMatch(null); setMessage("");
    try {
      const result = await findReceipt(reference, amount);
      if (result.id && result.status) setMatch({ id: result.id, status: result.status });
      else setMessage(result.error ?? "Eşleşme bulunamadı.");
    } catch { setMessage("Banka hareketi sorgulanamadı."); }
    finally { setPending(false); }
  }

  return <section id="dekont-dogrula" className="invoice-card" style={{scrollMarginTop: 100}}>
    <h2>Dekont doğrula</h2>
    <p>İşlem referansını ve tutarı banka listesindeki mevcut tahsilatla karşılaştırın.</p>
    {canReadPhoto && <>
      <label>Dekont fotoğrafı <input type="file" accept="image/jpeg,image/png,image/webp" disabled={pending} onChange={event => {
        const selected = event.target.files?.[0] ?? null;
        setReference(""); setAmount(""); setMatch(null);
        setFile(selected && selected.size <= 20_000_000 ? selected : null);
        setMessage(selected && selected.size > 20_000_000 ? "20 MB altında bir görsel seçin." : "");
      }} /></label>
      <button type="button" disabled={!file || pending} onClick={() => void scan()}>Fotoğraftan alanları oku</button>
      <p>Bu düğme görseli çözümleme için yapay zekâ sağlayıcısına gönderir. Yüklemeden önce referans ve tutar dışındaki kişisel alanları kapatın.</p>
    </>}
    <form onSubmit={search}>
      <div className="invoice-grid">
        <label>İşlem referansı <input required maxLength={100} value={reference} disabled={pending} onChange={event => { setReference(event.target.value); setMatch(null); }} /></label>
        <label>Tutar (TL) <input required inputMode="decimal" maxLength={30} value={amount} disabled={pending} onChange={event => { setAmount(event.target.value); setMatch(null); }} /></label>
      </div>
      <button type="submit" disabled={pending}>{pending ? "İşleniyor…" : "Banka hareketini bul"}</button>
    </form>
    {message && <p role="status">{message}</p>}
    {match && <Link href={`/fatura-merkezi/banka?status=${match.status}&hareket=${match.id}`}>Eşleşen banka hareketini aç →</Link>}
  </section>;
}
