"use client";
import { useState } from "react";
import { runLiveReceipt } from "./live-esmm-actions";

export default function LiveReceipt({id, sent}: {id:string; sent:boolean}) {
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  return <form onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try { setMessage(await runLiveReceipt(id,data)); }
    catch { setMessage("Bağlantı kesildi. Sayfayı yenileyip gönderim durumunu kontrol edin."); }
    finally { setBusy(false); }
  }}>
    <input type="hidden" name="mode" value={sent ? "search" : "send"}/>
    {!sent && <label><input type="checkbox" name="confirm" required/> Bu tahsilat için önceki kesimleri, alıcıyı, dekont açıklamasını ve vergi profilini kontrol ettim. KDV %20, stopaj ve tevkifat sıfır.</label>}
    <button disabled={busy}>{busy ? "İşleniyor…" : sent ? "İşNet durumunu sorgula" : "Canlı e-SMM kes"}</button>
    <p role="status">{message}</p>
  </form>;
}
