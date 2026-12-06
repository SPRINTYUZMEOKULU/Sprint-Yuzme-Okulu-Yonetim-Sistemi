import { readFile } from "node:fs/promises";
import path from "node:path";
import PdfPrinter from "pdfmake";
import fonts from "pdfmake/build/vfs_fonts";
import { publicRegistrationSettings } from "@/lib/settings/public";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const title = "Yüzme Kursu Ön Kayıt Formu";
const sections = [
  { title: "Katılımcı ve iletişim bilgileri", fields: ["Öğrenci / Katılımcı adı soyadı", "Doğum tarihi", "Veli adı soyadı (varsa)", "Telefon"] },
  { title: "Kurs ve seans tercihi", fields: ["Kurs türü", "Şube", "Grup / paket", "Tercih edilen gün ve saat", "Yüzme seviyesi"] },
  { title: "Ek bilgiler", fields: ["İletişim talebi", "Ek not"] },
];
const note = "Güncel programı, sağlık beyanını ve kayıt koşullarını çevrim içi formda inceleyip başvurunuzu oradan tamamlayın.";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export async function GET(request: Request) {
  const { brand, registration } = await publicRegistrationSettings();
  if (!registration.public_enabled) {
    return new Response("Ön kayıt formu şu anda kapalı.", { status: 404 });
  }

  const url = new URL(request.url);
  const formUrl = new URL("/on-kayit", url.origin);
  for (const [key, allowed] of [["sube", ["muratpasa"]], ["kurs", ["cocuk", "yetiskin"]]] as const) {
    const value = url.searchParams.get(key);
    if (value && (allowed as readonly string[]).includes(value)) formUrl.searchParams.set(key, value);
  }
  const brandName = String(brand.display_name || "SPRİNT Yüzme Okulu");
  const headers = { "Cache-Control": "private, no-store" };

  if (url.searchParams.get("view") === "print") {
    const label = escapeHtml(brandName);
    const link = escapeHtml(formUrl.href);
    const content = sections.map(section => `<section><h2>${section.title}</h2>${section.fields.map(field => `<div class="field"><strong>${field}</strong><span></span></div>`).join("")}</section>`).join("");
    return new Response(`<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
      <style>
        @page { size: A4 portrait; margin: 15mm; }
        body { max-width: 180mm; margin: 18px auto; padding: 0 16px; color: #12264a; font: 14px/1.45 system-ui,sans-serif; }
        header { display: flex; align-items: center; gap: 16px; border-bottom: 2px solid #125eb6; padding-bottom: 12px; }
        h1 { margin: 0; font-size: 23px; } h2 { margin: 12px 0 6px; font-size: 16px; color: #125eb6; }
        .field { display: grid; grid-template-columns: minmax(110px, 42%) 1fr; gap: 10px; padding: 7px 0; }
        .field span { border-bottom: 1px solid #8393a7; } a { overflow-wrap: anywhere; }
        button { margin-bottom: 14px; padding: 10px 18px; } section { break-inside: avoid; }
        @media print { body { margin: 0; padding: 0; } button { display: none; } }
      </style>
      <button type="button" id="print">Çıktı Al</button>
      <header><img src="/sprint-logo.png" alt="" width="64" height="64" style="object-fit:contain"><div><strong>${label}</strong><h1>${title}</h1></div></header>
      <main>${content}<p>${note} <a href="${link}">${link}</a></p></main>
      <script src="/on-kayit/yazdir.js" defer></script></html>`, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  }

  const logo = await readFile(path.join(process.cwd(), "public", "sprint-logo.png"));
  const printer = new PdfPrinter({
    Roboto: {
      normal: Buffer.from(fonts["Roboto-Regular.ttf"], "base64"),
      bold: Buffer.from(fonts["Roboto-Medium.ttf"], "base64"),
    },
  });
  const doc = printer.createPdfKitDocument({
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: [42, 42, 42, 42],
    defaultStyle: { font: "Roboto", fontSize: 11, color: "#12264a" },
    info: { title, author: brandName },
    content: [
      { columns: [{ image: `data:image/png;base64,${logo.toString("base64")}`, fit: [62, 46], width: 75 }, { stack: [{ text: brandName, bold: true, color: "#125eb6" }, { text: title, bold: true, fontSize: 21 }] }], margin: [0, 0, 0, 15] },
      ...sections.flatMap(section => [
        { text: section.title, bold: true, color: "#125eb6", margin: [0, 10, 0, 5] },
        { table: { widths: [175, "*"], body: section.fields.map(field => [{ text: field, bold: true, margin: [0, 6] }, " "]) }, layout: "lightHorizontalLines" },
      ]),
      { text: note, margin: [0, 18, 0, 6] },
      { text: formUrl.href, link: formUrl.href, color: "#125eb6" },
    ],
  });
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
  return new Response(new Uint8Array(bytes), {
    headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="Sprint-On-Kayit-Formu.pdf"' },
  });
}
