"use client";

import { useEffect, useState } from "react";

const filename = "Sprint-On-Kayit-Formu.pdf";

export default function A4FormActions({ pdfUrl }: { pdfUrl: string }) {
  const [file, setFile] = useState<File>();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [nativeShare, setNativeShare] = useState(false);

  useEffect(() => {
    if (!navigator.share || !navigator.canShare) return;
    const controller = new AbortController();
    void fetch(pdfUrl, { signal: controller.signal }).then(async response => {
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/pdf")) return;
      const pdf = new File([await response.blob()], filename, { type: "application/pdf" });
      if (navigator.canShare({ files: [pdf] })) {
        setFile(pdf);
        setNativeShare(true);
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [pdfUrl]);

  async function share() {
    setMessage("");
    if (file && nativeShare) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    setLoading(true);
    try {
      const response = await fetch(pdfUrl);
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/pdf")) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setMessage("PDF indirildi. WhatsApp’ta belge olarak ekleyebilirsiniz.");
    } catch {
      setMessage("PDF hazırlanamadı. Biraz sonra tekrar deneyin.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="a4FormActions" aria-label="A4 ön kayıt formu">
      <strong>A4 Ön Kayıt Formu</strong>
      <div>
        <a href={pdfUrl} target="_blank" rel="noreferrer">Önizle</a>
        <button type="button" disabled={loading} onClick={share}>WhatsApp’ta Gönder</button>
        <a href={`${pdfUrl}${pdfUrl.includes("?") ? "&" : "?"}view=print`} target="_blank" rel="noreferrer">Çıktı Al</a>
      </div>
      <p role="status">{message || (nativeShare ? "Paylaşım menüsünden WhatsApp’ı seçin." : "")}</p>
    </section>
  );
}
