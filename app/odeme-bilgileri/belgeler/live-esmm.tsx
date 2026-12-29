"use client";
import { useState } from "react";
import { runLiveReceipt } from "./live-esmm-actions";

export default function LiveReceipt({id, sent}: {id:string; sent:boolean}) {
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  return <form className="receipt-step" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    if(!sent&&!window.confirm("Gerçek e-SMM düzenlenmesi için bu tahsilat İşNet’e gönderilecek. Devam edilsin mi?")) return;
    setBusy(true);
    try { setMessage(await runLiveReceipt(id,data)); }
    catch { setMessage("Bağlantı kesildi. Sayfayı yenileyip gönderim durumunu kontrol edin."); }
    finally { setBusy(false); }
  }}>
    <input type="hidden" name="mode" value={sent ? "search" : "send"}/>
    {!sent && <label><input type="checkbox" name="confirm" required/> Bu tahsilat için önceki kesimleri, alıcıyı, dekont açıklamasını ve vergi profilini kontrol ettim. KDV %20, stopaj ve tevkifat sıfır.</label>}
    <button disabled={busy}>{busy ? "İşNet yanıtı bekleniyor…" : sent ? "İşNet durumunu sorgula" : "Canlı e-SMM kes"}</button>
    <p role="status">{message || (sent?"Bu sorgu yeni makbuz oluşturmaz.":"")}</p>
  </form>;
}
