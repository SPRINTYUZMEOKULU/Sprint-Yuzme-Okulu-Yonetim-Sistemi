"use client";

import { formatDisplayDateTime } from "@/lib/dates/display";
import { useEffect } from "react";

function formatRegistrationDate(value?: string | null) {
  if (!value) return "";

  try {
    return formatDisplayDateTime(new Date(value));
  } catch {
    return "";
  }
}

function registrationSourceLabel(source?: string | null) {
  if (source === "web_form") return "Ön kayıt formu";
  if (source === "excel_import") return "Excel aktarımı";
  if (source === "manual") return "Personel girişi";
  return "Ön kayıt kaydı";
}

export default function StudentHeroEnhancer() {
  useEffect(() => {
    const registrationBlock = document.querySelector<HTMLElement>(
      ".studentFilePage #notlar .registrationNotesBlock",
    );

    if (!registrationBlock) return;

    const registrationEyebrow = registrationBlock.querySelector<HTMLElement>(
      ".panelHead.compact p",
    );
    const registrationTitle = registrationBlock.querySelector<HTMLElement>(
      ".panelHead.compact h3",
    );
    const registrationEmpty = registrationBlock.querySelector<HTMLElement>(".empty");

    if (registrationEyebrow) registrationEyebrow.textContent = "KAYIT AŞAMASI NOTLARI";
    if (registrationTitle) registrationTitle.textContent = "Kesin kayıt ve personel notları";
    if (registrationEmpty) {
      registrationEmpty.textContent = "Kesin kayıt sırasında personel tarafından eklenmiş not bulunmuyor.";
    }

    if (registrationBlock.parentElement?.querySelector("[data-pre-registration-note='1']")) {
      return;
    }

    const pathMatch = window.location.pathname.match(/^\/ogrenciler\/([^/]+)/);
    const studentId = pathMatch?.[1];
    if (!studentId) return;

    let cancelled = false;

    void fetch(`/api/students/${encodeURIComponent(studentId)}/registration-note`, {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("registration-note-request-failed");
        return response.json() as Promise<{
          ok: boolean;
          note?: string | null;
          source?: string | null;
          createdAt?: string | null;
        }>;
      })
      .then((payload) => {
        if (cancelled) return;

        const block = document.createElement("section");
        block.className = "preRegistrationNoteBlock";
        block.dataset.preRegistrationNote = "1";

        const head = document.createElement("div");
        head.className = "preRegistrationNoteHead";

        const headText = document.createElement("div");
        const eyebrow = document.createElement("p");
        eyebrow.textContent = "ÖN KAYIT FORMUNDAKİ ÖĞRENCİ NOTU";
        const title = document.createElement("h3");
        title.textContent = "Kursiyer / veli tarafından iletilen not";
        headText.append(eyebrow, title);

        const badge = document.createElement("span");
        badge.className = "preRegistrationSource";
        badge.textContent = registrationSourceLabel(payload.source);
        head.append(headText, badge);

        const content = document.createElement("div");
        content.className = "preRegistrationNoteContent";

        if (payload.note?.trim()) {
          const note = document.createElement("p");
          note.textContent = payload.note.trim();
          content.appendChild(note);

          const meta = document.createElement("small");
          const date = formatRegistrationDate(payload.createdAt);
          meta.textContent = date
            ? `${registrationSourceLabel(payload.source)} • ${date}`
            : registrationSourceLabel(payload.source);
          content.appendChild(meta);
        } else {
          const empty = document.createElement("p");
          empty.className = "preRegistrationNoteEmpty";
          empty.textContent = "Ön kayıt formunda kursiyer/veli tarafından yazılmış bir not bulunmuyor.";
          content.appendChild(empty);
        }

        block.append(head, content);
        registrationBlock.parentElement?.insertBefore(block, registrationBlock);
      })
      .catch(() => {
        if (cancelled) return;

        const block = document.createElement("section");
        block.className = "preRegistrationNoteBlock";
        block.dataset.preRegistrationNote = "1";

        const eyebrow = document.createElement("p");
        eyebrow.className = "preRegistrationErrorEyebrow";
        eyebrow.textContent = "ÖN KAYIT FORMUNDAKİ ÖĞRENCİ NOTU";

        const error = document.createElement("p");
        error.className = "preRegistrationNoteEmpty";
        error.textContent = "Ön kayıt notu şu anda okunamadı.";

        block.append(eyebrow, error);
        registrationBlock.parentElement?.insertBefore(block, registrationBlock);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <style jsx global>{`
      .studentFilePage #notlar .preRegistrationNoteBlock{margin-top:26px;padding:22px 0 4px;border-top:1px solid #e4eaf2}
      .studentFilePage #notlar .preRegistrationNoteHead{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin-bottom:14px}
      .studentFilePage #notlar .preRegistrationNoteHead p,.studentFilePage #notlar .preRegistrationErrorEyebrow{margin:0 0 5px;color:#ff8a00;font-size:12px;font-weight:900;letter-spacing:.14em}
      .studentFilePage #notlar .preRegistrationNoteHead h3{margin:0;color:#102f55;font-size:20px;line-height:1.2}
      .studentFilePage #notlar .preRegistrationSource{flex:0 0 auto;padding:7px 10px;border-radius:999px;background:#fff4df;color:#9a5b00;font-size:11px;font-weight:850}
      .studentFilePage #notlar .preRegistrationNoteContent{padding:16px 18px;border:1px solid #f1d4a9;border-radius:16px;background:linear-gradient(180deg,#fffaf2 0%,#fff 100%)}
      .studentFilePage #notlar .preRegistrationNoteContent>p:not(.preRegistrationNoteEmpty){margin:0;color:#17385f;font-size:15px;line-height:1.65;white-space:pre-wrap}
      .studentFilePage #notlar .preRegistrationNoteContent small{display:block;margin-top:10px;color:#7d8da2;font-size:11.5px;font-weight:700}
      .studentFilePage #notlar .preRegistrationNoteEmpty{margin:0;color:#8a99ad;font-size:14px;line-height:1.55}
      @media(max-width:680px){.studentFilePage #notlar .preRegistrationNoteHead{display:grid}.studentFilePage #notlar .preRegistrationSource{justify-self:start}.studentFilePage #notlar .preRegistrationNoteContent{padding:14px}}
    `}</style>
  );
}
