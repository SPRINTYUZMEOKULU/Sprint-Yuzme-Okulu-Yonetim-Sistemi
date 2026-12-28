"use client";

import { formatDisplayDate } from "@/lib/dates/display";
import { useEffect } from "react";

function valueOf(form: HTMLFormElement, name: string) {
  const field = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
  return field?.value?.trim() || "—";
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function dateText(value?: string | null) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? String(value)
    : formatDisplayDate(date);
}

function getCourseType() {
  const rows = Array.from(
    document.querySelectorAll<HTMLElement>("#kurs-kaydi .infoRows > div"),
  );
  const courseRow = rows.find((row) =>
    (row.querySelector("span")?.textContent || "")
      .toLocaleLowerCase("tr-TR")
      .includes("kurs türü"),
  );
  return courseRow?.querySelector("strong")?.textContent?.trim() || "";
}

function isAdultCourse() {
  const courseType = getCourseType().toLocaleLowerCase("tr-TR");
  return courseType.includes("yetişkin") || courseType.includes("adult");
}

function adaptAdultLabels(adult: boolean) {
  if (!adult) return;

  const generalPanel = document.querySelector<HTMLElement>("#duzenle.panel");
  generalPanel?.querySelectorAll<HTMLLabelElement>("form.formGrid label").forEach((label) => {
    const textNode = Array.from(label.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
    const raw = textNode?.textContent?.trim() || "";
    if (raw === "Veli Adı Soyadı" && textNode) textNode.textContent = "Yakını Adı Soyadı ";
    if (raw === "Veli Telefonu" && textNode) textNode.textContent = "Yakını Telefonu ";
    if (raw === "Veli E-postası" && textNode) textNode.textContent = "Yakını E-postası ";
  });

  const profilePanel = document.querySelector<HTMLElement>(".profileCenterPanel");
  if (!profilePanel) return;

  const title = profilePanel.querySelector<HTMLElement>("header h2");
  const intro = profilePanel.querySelector<HTMLElement>("header p");
  if (title) title.textContent = "Kursiyer Bilgi Merkezi";
  if (intro) {
    intro.textContent =
      "Kursiyer, yakını, acil durum ve portal erişimini tek merkezden yönetin.";
  }

  profilePanel.querySelectorAll<HTMLElement>(".sectionTitle strong").forEach((item) => {
    if (item.textContent?.trim() === "Veli Bilgileri") item.textContent = "Yakın Bilgileri";
  });

  profilePanel.querySelectorAll<HTMLElement>("label > span").forEach((item) => {
    const text = item.textContent?.trim();
    if (text === "Veli Adı Soyadı") item.textContent = "Yakını Adı Soyadı";
    if (text === "Veli Telefonu") item.textContent = "Yakını Telefonu";
    if (text === "Veli E-postası") item.textContent = "Yakını E-postası";
  });
}

export default function GeneralInfoSummary() {
  useEffect(() => {
    const panel = document.querySelector<HTMLElement>("#duzenle.panel");
    const form = panel?.querySelector<HTMLFormElement>("form.formGrid");
    const adultCourse = isAdultCourse();

    const toggle = panel?.querySelector<HTMLButtonElement>(".profileDisclosure button");
    const expand = (open: boolean) => toggle?.setAttribute("aria-expanded", String(open));
    const onToggle = () => expand(toggle?.getAttribute("aria-expanded") !== "true");
    const onTarget = () => {
      if (window.location.hash === "#duzenle") expand(true);
    };
    toggle?.addEventListener("click", onToggle);
    window.addEventListener("hashchange", onTarget);
    onTarget();
    adaptAdultLabels(adultCourse);
    const adultLabelTimer = window.setTimeout(() => adaptAdultLabels(adultCourse), 300);

    if (panel && form && panel.dataset.professionalSummary !== "1") {
      const rows = [
        ["Ad", "first_name", "firstName"], ["Soyad", "last_name", "lastName"],
        ["Doğum Tarihi", "birth_date", "birthDate"],
        ["Telefon", "phone", "phone"], ["E-posta", "email", "email"],
        [adultCourse ? "Yakını Adı Soyadı" : "Veli Adı Soyadı", "guardian_name", "guardianName"],
        [adultCourse ? "Yakını Telefonu" : "Veli Telefonu", "guardian_phone", "guardianPhone"],
        [adultCourse ? "Yakını E-postası" : "Veli E-postası", "guardian_email", "guardianEmail"],
        ["Acil Durum Kişisi", "emergency_contact_name", "emergencyContactName"],
        ["Acil Durum Telefonu", "emergency_contact_phone", "emergencyContactPhone"],
      ];
      const summary = document.createElement("div");
      summary.id = "profileOverview";
      summary.className = "professionalGeneralSummary";
      summary.innerHTML = `<div class="professionalSummaryHead"><button type="button" data-open-profile-center="1">Bilgileri Düzenle</button></div><div class="professionalSummaryGrid">${rows.map(([label, name, field]) => { const raw=valueOf(form,name); const value=name==="birth_date"&&raw!=="—"?dateText(raw):raw; return `<button type="button" data-open-profile-center="1" data-profile-field="${field}" aria-label="${escapeHtml(label)} düzenle"><span>${escapeHtml(label)} <i aria-hidden="true">✎</i></span><strong>${escapeHtml(value==="—"?"Bilgi ekle":value)}</strong></button>`; }).join("")}</div><button type="button" class="professionalSummaryNote" data-open-profile-center="1" data-profile-field="generalNote"><span>Genel Yönetim Notu · Düzenle</span><p>${escapeHtml(valueOf(form, "general_note"))}</p></button>`;
      const shortcuts=document.createElement("div");
      shortcuts.className="studentSettingsShortcuts";
      shortcuts.innerHTML='<a href="#kurs-kaydi" data-open-file-tab="registration" data-target-id="kurs-kaydi">Kayıt ve program</a><a href="#ders-hareketleri" data-open-file-tab="lessons" data-target-id="ders-hareketleri">Telafileri düzenle</a><a href="#saglik" data-open-file-tab="health" data-target-id="saglik">Sağlık ve beyanlar</a><a href="#odeme" data-open-file-tab="finance" data-target-id="odeme">Ödeme ve kasa</a><a href="#notlar" data-open-file-tab="notes" data-target-id="notlar">Not ve hatırlatmalar</a>';
      summary.appendChild(shortcuts);
      form.hidden = true;
      form.setAttribute("aria-hidden", "true");
      panel.appendChild(summary);
      panel.dataset.professionalSummary = "1";
      summary
        .querySelector<HTMLButtonElement>("[data-open-profile-center='1']")
        ?.addEventListener("click", () => {
          window.setTimeout(() => adaptAdultLabels(adultCourse), 50);
        });
    }

    const openProfileForMissingPhone = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
        ".smartAlertGrid a[href='#genel-bilgiler']",
      );
      if (
        !link ||
        !(link.querySelector("b")?.textContent || "").includes(
          "Telefon bilgisi eksik",
        )
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(".fileCommandActions button"),
      )
        .find((item) =>
          (item.textContent || "").includes("Bilgileri Düzenle"),
        )
        ?.click();
    };

    const syncSavedProfile=(event: Event)=>{
      const values=(event as CustomEvent<Record<string,string>>).detail;
      panel?.querySelectorAll<HTMLButtonElement>("button[data-profile-field]").forEach(button=>{
        const key=button.dataset.profileField || "";
        const raw=values?.[key] || "";
        const target=button.querySelector("strong,p");
        if(target) target.textContent=key==="birthDate"&&raw?dateText(raw):raw||"Bilgi ekle";
      });
    };
    window.addEventListener("student-profile-saved",syncSavedProfile);
    document.addEventListener("click", openProfileForMissingPhone, true);
    return () => {
      toggle?.removeEventListener("click", onToggle);
      window.removeEventListener("hashchange", onTarget);
      panel?.querySelector(".professionalGeneralSummary")?.remove();
      if(panel) delete panel.dataset.professionalSummary;
      if(form){form.hidden=false;form.removeAttribute("aria-hidden");}
      window.removeEventListener("student-profile-saved",syncSavedProfile);
      window.clearTimeout(adultLabelTimer);
      document.removeEventListener("click", openProfileForMissingPhone, true);
    };
  }, []);

  return null;
}
