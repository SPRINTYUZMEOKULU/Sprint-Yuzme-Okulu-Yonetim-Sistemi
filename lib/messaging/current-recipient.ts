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

/** Keep the server draft for freshness checks. Only the outgoing WhatsApp copy is edited. */
export function reviewNotice(original:string, recipient:string|null|undefined, demo=false):Promise<string|null>{
 return new Promise(resolve=>{
  const dialog=document.createElement("dialog");
  dialog.setAttribute("aria-label","Mesaj önizlemesi");
  dialog.style.cssText="width:min(94vw,540px);box-sizing:border-box;max-height:90dvh;overflow:auto;margin:auto;padding:18px;border:1px solid #d7e3f5;border-radius:18px;color:#15355b;background:white;box-shadow:0 8px 48px #10214644";
  const heading=document.createElement("h2");
  heading.textContent="Mesajı kontrol et";
  const info=document.createElement("p");
  info.textContent=demo?"Örnek mesaj · Gönderim yapılmaz":"Alıcı · "+(recipient||"Telefon yok")+" · Düzenlemeler yalnızca bu WhatsApp metnine uygulanır. Sistem kaydı değişmez.";
  const input=document.createElement("textarea");
  input.setAttribute("aria-label","Düzenlenebilir mesaj");
  input.value=original;
  input.style.cssText="display:block;width:100%;box-sizing:border-box;min-height:36dvh;padding:12px;line-height:1.5;font-size:16px;color:#12345a;background:#f4f8ff;border:1px solid #9fb4d0;border-radius:10px";
  const actions=document.createElement("div");
  actions.style.cssText="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px";
  const add=(label:string,fn:()=>void)=>{
   const btn=document.createElement("button");
   btn.type="button";btn.textContent=label;btn.onclick=fn;
   btn.style.cssText="min-height:44px;border:0;padding:10px;border-radius:10px;background:#e7effc;color:#12345a;font-weight:600;flex:auto";
   actions.append(btn);return btn;
  };
  let outgoing:string|null=null;
  add("Vazgeç",()=>dialog.close());
  add("İlk metne dön",()=>{input.value=original;check()});
  const send=add(demo?"Önizlemeyi kapat":"WhatsApp’ta aç",()=>{if(input.value.trim()){outgoing=input.value.trim();resolve(outgoing);dialog.close()}});
  send.style.background="#1854b5";send.style.color="white";
  function check(){send.disabled=!input.value.trim();send.style.opacity=send.disabled?"0.5":"1"}
  input.oninput=check;check();
  dialog.append(heading,info,input,actions);document.body.append(dialog);
  dialog.onclose=()=>{dialog.remove();resolve(outgoing)};
  dialog.showModal();
 });
}
