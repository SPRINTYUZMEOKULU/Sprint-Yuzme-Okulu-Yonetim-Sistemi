"use client";

export async function currentRecipient(studentId: string, previousRecipient?: string | null) {
  const response = await fetch("/api/student-message-recipient", {
    method:"POST", cache:"no-store", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({studentId,previousRecipient}),
  });
  if (response.redirected) throw new Error("Oturumunuz sona ermiş olabilir. SprintOS’a yeniden giriş yapın.");
  const result = await response.json().catch(() => { throw new Error("Telefon bilgisi alınamadı. Sayfayı yenileyip tekrar deneyin."); });
  if (!response.ok || !result.ok || !result.recipient) throw new Error(result.message || "Güncel telefon doğrulanamadı.");
  return String(result.recipient);
}

// Reserve the window within the click gesture (including on iPhone), then resolve the current phone.
export async function openCurrentWhatsapp(studentId: string, previousRecipient: string | null, message: string, options?: { rejectChangedRecipient?: boolean; verify?: () => Promise<void>; beforeNavigate?: () => Promise<void> }) {
  const popup = window.open("about:blank", "_blank");
  if (popup) popup.opener = null;
  try {
    if (options?.verify) await options.verify();
    const recipient = await currentRecipient(studentId, previousRecipient);
    const recordedNumber = (previousRecipient || "").replace(/\D/g, "").replace(/^0/, "90");
    const normalizedNumber = recordedNumber.length === 10 ? `90${recordedNumber}` : recordedNumber;
    if (options?.rejectChangedRecipient && recipient !== normalizedNumber) {
      throw new Error("Kayıtlı telefon değişti. Mesajı açmadan önce kursiyerin iletişim bilgisini ve mesajı kontrol edin.");
    }
    if(options?.beforeNavigate)await options.beforeNavigate();
    navigateWhatsapp(popup, `https://wa.me/${recipient}?text=${encodeURIComponent(message)}`);
    return recipient;
  } catch (error) { popup?.close(); throw error; }
}

// Call only with a verified WhatsApp destination. Used by explicit queues too.
export function navigateWhatsapp(popup: Window | null, url: string) {
  if (!popup || popup.closed) { window.location.assign(url); return; }
  try { popup.location.href = url; }
  catch { popup.close(); window.location.assign(url); }
}
