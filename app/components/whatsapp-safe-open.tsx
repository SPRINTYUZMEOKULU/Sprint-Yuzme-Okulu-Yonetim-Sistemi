"use client";
import {recipientNumber} from "@/lib/messaging/recipient-number";

import { currentRecipient, navigateWhatsapp } from "@/lib/messaging/current-recipient";
import { useEffect } from "react";

function sanitizeWhatsAppText(value: string) {
  return String(value || "")
    .normalize("NFC")
    .replace(/\uFFFD/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sanitizeWhatsAppUrl(input: string | URL) {
  try {
    const url = new URL(String(input), window.location.origin);
    const host = url.hostname.toLowerCase();
    if (host !== "wa.me" && host !== "api.whatsapp.com" && host !== "web.whatsapp.com") {
      return String(input);
    }

    const value = host==="wa.me" ? decodeURIComponent(url.pathname.slice(1)) : url.searchParams.get("phone");
    const destination = recipientNumber(value);
    if(destination){
      if(host==="wa.me") url.pathname="/"+destination;
      else url.searchParams.set("phone",destination);
    }
    const text = url.searchParams.get("text");
    if (text !== null) {
      url.searchParams.set("text", sanitizeWhatsAppText(text));
    }

    return url.toString();
  } catch {
    return String(input);
  }
}

function isWhatsAppUrl(input?: string | URL | null) {
  if (!input) return false;
  try {
    const url = new URL(String(input), window.location.origin);
    return ["wa.me", "api.whatsapp.com", "web.whatsapp.com"].includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function extractStudentId() {
  const match = window.location.pathname.match(/\/(?:ogrenciler|kayit-tamamlama)\/([^/?#]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function extractWhatsAppPayload(input: string | URL) {
  try {
    const url = new URL(String(input), window.location.origin);
    const host = url.hostname.toLowerCase();
    let recipient = "";

    if (host === "wa.me") {
      recipient = url.pathname.replace(/^\/+/, "").split("/")[0] || "";
    } else {
      recipient = url.searchParams.get("phone") || "";
    }

    return {
      recipient,
      message: sanitizeWhatsAppText(url.searchParams.get("text") || ""),
    };
  } catch {
    return { recipient: "", message: "" };
  }
}

const recentlyLogged = new Map<string, number>();

function logWhatsAppInteraction(input: string | URL, studentId = extractStudentId(), approval?: { id: string; source: string }) {
  if (!isWhatsAppUrl(input)) return;
  // The ready-message queue logs explicit student IDs and delivery confirmation itself.
  if (window.location.pathname === "/hazir-mesajlar") return;

  const payload = extractWhatsAppPayload(input);
  if (!payload.message || payload.message.includes("/odeme-belge/")) return;

  const key = JSON.stringify([studentId, payload.recipient, payload.message, approval?.id, approval?.source]);
  const now = Date.now();
  const last = recentlyLogged.get(key) || 0;
  if (now - last < 5000) return;
  recentlyLogged.set(key, now);

  fetch("/api/whatsapp-interactions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      studentId,
      recipient: payload.recipient || null,
      message: payload.message,
      sourcePath: approval ? "/onay-merkezi" : `${window.location.pathname}${window.location.search}`,
      ...(approval && { queueEvent: "opened", interactionId: approval.id, approvalSource: approval.source }),
    }),
    keepalive: true,
  }).then(async response=>{
    if(!response.json)return;
    const result=await response.json();
    if(!response.ok || !result.ok || result.portalFailed || result.reason==="student_not_resolved"){
      window.alert("Uygulama kopyası doğrulanamadı. Öğrenciyi ve veli erişimini kontrol edin.");
    }
  }).catch(()=>{recentlyLogged.delete(key);window.alert("Uygulama kopyası doğrulanamadı. Bağlantınızı kontrol edin.");});
}

export default function WhatsAppSafeOpen() {
  useEffect(() => {
    const originalOpen = window.open;

    window.open = ((
      url?: string | URL,
      target?: string,
      features?: string,
    ) => {
      const safeUrl = url ? sanitizeWhatsAppUrl(url) : url;

      const studentId=extractStudentId();
      if(safeUrl&&isWhatsAppUrl(safeUrl)&&studentId&&!/şifre|sifre|doğrulama|otp|giriş bilg|giris bilg/i.test(extractWhatsAppPayload(safeUrl).message)){
        const popup=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)?null:originalOpen.call(window,"about:blank","_blank");
        if(popup)popup.opener=null;
        const payload=extractWhatsAppPayload(safeUrl);
        void currentRecipient(studentId,payload.recipient).then(recipient=>{
          if(payload.recipient && recipientNumber(payload.recipient)!==recipient)throw Error("Telefon değişti. Öğrenci dosyasını yenileyip alıcıyı kontrol edin.");
          const resolved=`https://wa.me/${recipient}?text=${encodeURIComponent(payload.message)}`;
          logWhatsAppInteraction(resolved);
          navigateWhatsapp(popup,resolved);
        }).catch(error=>{popup?.close();window.alert(error.message);});
        return popup;
      }
      if (safeUrl && isWhatsAppUrl(safeUrl)) {
        // noopener can return null even for an opened tab. Reserve a tab with
        // a usable handle, then sever its opener before navigation.
        const popup=originalOpen.call(window,"about:blank","_blank");
        if(popup)popup.opener=null;
        logWhatsAppInteraction(safeUrl);
        navigateWhatsapp(popup,String(safeUrl));
        return popup;
      }
      return originalOpen.call(window, safeUrl as string | URL | undefined, target, features);
    }) as typeof window.open;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || !isWhatsAppUrl(anchor.href)) return;

      // Authentication messages retain the separately verified account recipient.
      if(extractStudentId()&&!/şifre|sifre|doğrulama|otp|giriş bilg|giris bilg/i.test(extractWhatsAppPayload(anchor.href).message)){
        event.preventDefault();
        window.open(anchor.href,"_blank","noopener,noreferrer");
        return;
      }
      const safeHref = sanitizeWhatsAppUrl(anchor.href);
      if (safeHref !== anchor.href) anchor.href = safeHref;
      const { approvalRequestId, approvalSource, whatsappStudentId } = anchor.dataset;
      const approval = approvalRequestId && approvalSource ? { id: approvalRequestId, source: approvalSource } : undefined;
      logWhatsAppInteraction(safeHref, whatsappStudentId || extractStudentId(), approval);
    };

    document.addEventListener("click", onClick, true);

    return () => {
      document.removeEventListener("click", onClick, true);
      window.open = originalOpen;
    };
  }, []);

  return null;
}
