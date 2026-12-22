"use client";

import { useMemo, useState } from "react";

type PhoneCandidate = { phone: string; label: string; source: string; role: "guardian" | "student" | "contact"; name?: string };
type PreparedLink = { url: string; requestId: string; message: string; recipient: string; expiresAt?: string };

function normalizePhone(value?: string | null) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("0090")) digits = digits.slice(2);
  if (digits.startsWith("90") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 11) return `90${digits.slice(1)}`;
  if (digits.length === 10) return `90${digits}`;
  return "";
}
function parseAmount(raw: string): number | null {
  const text = raw.trim().replace(/\s/g, "");
  if (!text) return null;
  // Accept Turkish grouping (4.000 / 4.000,50) and decimal notation
  // (4000.50 / 4000,50) without interpreting 4.000 as four lira.
  let normalized: string;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text))
    normalized = text.replace(/\./g, "").replace(",", ".");
  else if (/^\d+(?:,\d{1,2})?$/.test(text))
    normalized = text.replace(",", ".");
  else if (/^\d+(?:\.\d{1,2})?$/.test(text))
    normalized = text;
  else return NaN;
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 && value <= 10000000
    ? Math.round(value * 100) / 100 : NaN;
}

export default function SecurePaymentLink({ requestId, studentId, studentName, phoneCandidates = [] }: {
  requestId?: string; studentId: string; studentName?: string; phoneCandidates?: PhoneCandidate[];
}) {
  const phones = useMemo(() => {
    const seen = new Set<string>();
    return phoneCandidates.filter(x => {
      const normalized = normalizePhone(x.phone);
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
  }, [phoneCandidates]);
  const [phone, setPhone] = useState(() => normalizePhone(phones[0]?.phone));
  const [amount, setAmount] = useState("");
  const [manualCopy, setManualCopy] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [prepared, setPrepared] = useState<PreparedLink | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [draftOpened,setDraftOpened] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  async function prepare() {
    if (busy || confirming) return;
    if (!studentId) return setStatus("Önce kursiyer seçiniz.");
    const parsedAmount = parseAmount(amount);
    if (Number.isNaN(parsedAmount)) return setStatus("Tutarı 1.500 veya 1.500,50 biçiminde giriniz.");
    setManualCopy("");
    setBusy(true);
    setStatus("Güvenli bağlantı oluşturuluyor…");
    setPrepared(null);
    setConfirmed(false); setDraftOpened(false);
    try {
      const response = await fetch("/api/payment-document-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, requestId, expectedAmount: parsedAmount }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data?.url !== "string" || !data.url.startsWith("https://") || typeof data?.requestId !== "string")
        throw new Error(data?.message || "Bağlantı oluşturulamadı.");
      const contact = phones.find(candidate => normalizePhone(candidate.phone) === phone);
      const clean = (value?: string) => (value || "").replace(/[\\\\*_~\x60]/g, "").replace(/\s+/g, " ").trim();
      const name = clean(contact?.name);
      const student = clean(studentName);
      const greeting = name ? `Sayın ${name},` : contact?.role === "guardian" ? "Değerli velimiz," : "Merhaba,";
      const subject = student && contact?.role !== "student" ? `*${student}* için hazırlanan ödeme formuna aşağıdaki bağlantıdan ulaşabilirsiniz.` : "Size özel ödeme formuna aşağıdaki bağlantıdan ulaşabilirsiniz.";
      const message = [
        "*SPRİNT YÜZME OKULU*",
        greeting,
        data.paid ? "Ödemeniz alındı. Lütfen yalnızca belge bilgilerinizi tamamlayın." : subject,
        data.paid ? "Tekrar ödeme yapmayınız." : "Önce belge bilgilerinizi tamamlayın. IBAN ve QR kodu ardından açılır. Havale yaptıysanız tekrar ödeme yapmayın.",
        data.url,
        "Sorularınız için · 0551 896 83 19",
      ].join("\n\n");
      setPrepared({ url: data.url, requestId: data.requestId, message, recipient: phone, expiresAt: data.expiresAt });
      setStatus(data.paid ? "Ödeme alındı. Bu bağlantı yalnızca belge bilgilerini ister." : "");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Bağlantı oluşturulamadı.");
    } finally {
      setBusy(false);
    }
  }
  async function copy(value: string, label: string) {
    setManualCopy("");
    try {
      await navigator.clipboard.writeText(value);
      setStatus(`${label} kopyalandı. İstediğiniz kişiye yapıştırabilirsiniz.`);
    } catch {
      const field = document.createElement("textarea");
      field.value = value;
      field.readOnly = true;
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      try {
        field.focus();
        field.select();
        field.setSelectionRange(0, value.length);
        if (!document.execCommand("copy")) throw new Error();
        setStatus(`${label} kopyalandı.`);
      } catch {
        setManualCopy(value);
        setStatus(`${label} için aşağıdaki metni seçip Kopyala’ya dokunun.`);
      } finally {
        field.remove();
      }
    }
  }
  async function confirmSent() {
    if (!prepared?.requestId || !prepared.recipient || confirming || confirmed) return;
    setConfirming(true);
    try {
      const response = await fetch("/api/secure-payment-share-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: prepared.requestId, recipient: prepared.recipient }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok) throw new Error(data?.message || "Gönderim kaydedilemedi.");
      setConfirmed(true);
      setStatus("Personel gönderim onayı mesaj geçmişine kaydedildi. WhatsApp teslimat/onay bilgisi alınmadı.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Gönderim kaydedilemedi.");
    } finally {
      setConfirming(false);
    }
  }
  const whatsappUrl = prepared?.recipient
    ? `https://wa.me/${prepared.recipient}?text=${encodeURIComponent(prepared.message)}`
    : "";

  return <section id="secure-payment" style={{ marginTop: 16, padding: 18, border: "1px solid #b9d8ef", borderRadius: 16, background: "#f4faff" }}>
    <div style={{ fontSize: 11, fontWeight: 900, color: "#0a5da8", letterSpacing: ".08em" }}>GÜVENLİ IBAN ÖDEME AKIŞI</div>
    <h3 style={{ margin: "6px 0 5px", color: "#0c3159" }}>Ödeme bağlantısı hazırla</h3>
    <p style={{ fontSize: 12, color: "#58758f", lineHeight: 1.6 }}>
      {requestId ? "Mevcut talep paylaşılacak. Yeni ödeme oluşturulmaz." : "Alıcıyı seçin. Sistemde eşleşmiş bir ödeme varsa yalnızca belge bilgileri istenir."}
    </p>
    <div style={{ display: "grid", gap: 10 }}>
      <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 800, color: "#173a59" }}>
        WhatsApp alıcısı
        {phones.length > 0 ? <select value={phone} disabled={busy || confirming} onChange={e => { setManualCopy(""); setStatus(""); setPhone(e.target.value); setPrepared(null); setConfirmed(false); setDraftOpened(false); }} style={{ padding: 12, borderRadius: 11, border: "1px solid #cbdbe8" }}>
          {phones.map(x => <option key={normalizePhone(x.phone)} value={normalizePhone(x.phone)}>{x.label} · {x.phone}</option>)}
        </select> : <span style={{ color: "#a53b35" }}>Kayıtlı geçerli telefon yok. Bağlantıyı oluşturup manuel kopyalayabilirsiniz.</span>}
      </label>
      <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 800, color: "#173a59" }}>
        {requestId ? "Tutar mevcut talepten alınır" : "Ödenecek tutar (isteğe bağlı)"}
        <input value={amount} disabled={!!requestId || busy || confirming} onChange={e => { setManualCopy(""); setStatus(""); setAmount(e.target.value); setPrepared(null); setConfirmed(false); setDraftOpened(false); }} inputMode="decimal" placeholder="Örn. 4.000,00" style={{ padding: 12, borderRadius: 11, border: "1px solid #cbdbe8" }} />
      </label>
      <button type="button" onClick={prepare} disabled={busy || confirming} style={{ minHeight: 48, padding: 14, border: 0, borderRadius: 12, background: "#0a5da8", color: "#fff", fontWeight: 900, cursor: busy ? "wait" : "pointer" }}>
        {busy ? "Bağlantı hazırlanıyor…" : requestId ? "Mevcut bağlantıyı hazırla" : "Güvenli Ödeme Bağlantısı Oluştur"}
      </button>
    </div>
    {status ? <p role="status" aria-live="polite" style={{ marginTop: 12, fontSize: 12, fontWeight: 700, color: "#244e74" }}>{status}</p> : null}
    {prepared ? <div style={{ marginTop: 12, display: "grid", gap: 10, padding: 14, borderRadius: 12, background: "#fff", border: "1px solid #c8e1d4" }}>
      <b style={{ color: "#22613a" }}>{confirmed ? "Gönderim onayı kaydedildi" : "Bağlantı hazır"}</b>
      <input readOnly aria-label="Güvenli ödeme bağlantısı" value={prepared.url} onFocus={e => e.currentTarget.select()} style={{ minWidth: 0, padding: 10, border: "1px solid #d9e5ed", borderRadius: 8 }} />
      <a style={{ display: "inline-flex", alignItems: "center", minHeight: 44, color: "#10557b", fontWeight: 700 }} href={prepared.url+"?onizleme=1"} target="_blank" rel="noopener noreferrer">Veli formunu önizle · Açılış kaydedilmez</a>
      {manualCopy && <textarea readOnly aria-label="Kopyalanacak metin" value={manualCopy} onFocus={event => event.currentTarget.select()} rows={4} />}
      {prepared.expiresAt ? <small style={{ color: "#61788d" }}>Son geçerlilik: {new Date(prepared.expiresAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</small> : null}
      <details style={{ borderBlock: "1px solid #dae5eb", paddingBlock: 8 }}><summary style={{ cursor: "pointer", fontWeight: 700, color: "#173a59" }}>Mesaj önizlemesi</summary><p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere", lineHeight: 1.5 }}>{prepared.message}</p></details>
      {whatsappUrl ? <a href={whatsappUrl} onClick={()=>setDraftOpened(true)} target="_blank" rel="noopener noreferrer" style={{ padding: 14, borderRadius: 10, background: "#16743d", color: "white", fontWeight: 900, textAlign: "center", textDecoration: "none" }}>WhatsApp’ta taslağı aç</a> : null}
      {draftOpened && !confirmed && <strong role="status">Gönderim bekliyor · Mesajı gönderdiyseniz aşağıdan kaydedin.</strong>}
      {whatsappUrl ? <button type="button" onClick={confirmSent} disabled={confirming || confirmed} style={{ padding: 12, borderRadius: 10, border: "1px solid #a0c3ab", color: "#216a3f", background: confirmed ? "#eaf7ed" : "#fff", fontWeight: 800 }}>{confirming ? "Kaydediliyor…" : confirmed ? "✓ Gönderim kayda alındı" : "WhatsApp'ta Gönderdim · Kayda Al"}</button> : null}
      <button type="button" onClick={() => copy(prepared.url, "Bağlantı")} style={{ padding: 12, borderRadius: 10, border: "1px solid #a7c4d9", color: "#17456b", background: "#fff", fontWeight: 800 }}>Bağlantıyı Kopyala</button>
      <button type="button" onClick={() => copy(prepared.message, "Hazır mesaj")} style={{ padding: 12, borderRadius: 10, border: "1px solid #a7c4d9", color: "#17456b", background: "#fff", fontWeight: 800 }}>Mesaj Metnini Kopyala</button>
      <small style={{ color: "#63778a" }}>Taslağı açmak mesaj göndermez. WhatsApp’ta gönderin, sonra buraya dönerek gönderimi kayda alın. Bu kayıt teslimat onayı değildir.</small>
    </div> : null}
  </section>;
}
