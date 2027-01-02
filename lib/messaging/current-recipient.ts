"use client";
import {recipientNumber} from "./recipient-number";

export async function currentRecipient(studentId: string, previousRecipient?: string | null) {
  const response = await fetch("/api/student-message-recipient", {
    method:"POST", cache:"no-store", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({studentId,previousRecipient}),
  });
  if (response.redirected) throw new Error("Oturumunuz sona ermiş olabilir. SprintOS’a yeniden giriş yapın.");
  const result = await response.json().catch(() => { throw new Error("Telefon bilgisi alınamadı. Sayfayı yenileyip tekrar deneyin."); });
  if (!response.ok || !result.ok || !result.recipient) throw new Error(result.message || "Güncel telefon doğrulanamadı.");
  const phone=recipientNumber(result.recipient);
  if(!phone)throw Error("Geçerli WhatsApp numarası bulunamadı.");
  return phone;
}

// Reserve the window within the click gesture (including on iPhone), then resolve the current phone.
export async function openCurrentWhatsapp(studentId: string, previousRecipient: string | null, message: string, options?: { rejectChangedRecipient?: boolean; verify?: () => Promise<void> }) {
  const popup = typeof navigator!=="undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? null : window.open("about:blank", "_blank");
  if (popup) popup.opener = null;
  try {
    if (options?.verify) await options.verify();
    const recipient = await currentRecipient(studentId, previousRecipient);
    const normalizedNumber = recipientNumber(previousRecipient);
    if ((options?.rejectChangedRecipient || !!previousRecipient) && recipient !== normalizedNumber) {
      throw new Error("Kayıtlı telefon değişti. Mesajı açmadan önce kursiyerin iletişim bilgisini ve mesajı kontrol edin.");
    }
    if(typeof window.location?.pathname==="string" && message.trim() && !/şifre|sifre|password|giriş bilg|doğrulama kodu|\/odeme-belge\/|[?&](?:token|code)=/iu.test(message)){
      const payload={studentId,recipient,message,sourcePath:window.location.pathname};
      const response=await fetch("/api/whatsapp-interactions",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),keepalive:true});
      const data=await response.json();
      if(!response.ok || !data.ok || data.portalFailed || data.skipped){
        if(!window.confirm("Uygulama kopyası veya bildirimi doğrulanamadı. WhatsApp’a devam edilsin mi?"))throw Error("WhatsApp açılmadı.");
      }
    }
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
