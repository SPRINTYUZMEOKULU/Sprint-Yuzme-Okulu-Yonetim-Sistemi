"use client";
import { useEffect, useRef, useState } from "react";

type Sheet = { name: string; rows: (string | number | null | undefined)[][] };

async function localPdf(sheet: Sheet, filename: string): Promise<Blob> {
  // @ts-expect-error pdfmake 0.2 ships its browser bundle without declarations
  const { default: maker } = await import("pdfmake/build/pdfmake");
  const { default: fonts } = await import("pdfmake/build/vfs_fonts");
  const summary = sheet.name === "Yönetici özeti";
  const columns = sheet.rows[0] || [];
  const money = (n: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(n);
  const value = (v: unknown, label: string) => typeof v === "number"
    ? /ücret|ödenen|kalan|tutar|tahsilat|taksit|borç/i.test(label) && !/ders|sayısı|adet/i.test(label) ? money(v) : String(v)
    : String(v ?? "—");
  const body = summary
    ? sheet.rows.map(row => [{ text: String(row[0]), bold: true, fillColor: "#edf3fb" }, row.slice(1).map(v => value(v, String(row[0]))).join(" · ")])
    : [columns.map(c => ({ text: String(c), bold: true, fillColor: "#eaf0fa" })), ...sheet.rows.slice(1).map(row => columns.map((c, i) => ({
        text: value(row[i], String(c)),
        color: /Süresi doldu|süresi dolmuş|Ödeme yapılmadı|Gecikmiş/.test(String(row[i])) ? "#a62020" : "#14243b",
      })))];
  if (!body.length) body.push(["Kayıt bulunamadı", ""] as never);
  const count = summary ? 2 : columns.length || 1;
  const weights = columns.map(c => /Yapılacak işlemler|Gün · Saat/.test(String(c)) ? 3 : /Öğrenci|Ek dönem/.test(String(c)) ? 1.8 : /Sıra/.test(String(c)) ? 0.5 : 1);
  const available = 841.89 - 48 - count * 7;
  const widths = summary ? [155, "*"] : count === 1 ? ["*"] : weights.map(w => available * w / weights.reduce((a, b) => a + b, 0));
  const doc = maker.createPdf({
    pageSize: "A4", pageOrientation: summary ? "portrait" : "landscape", pageMargins: [24, 28, 24, 35],
    defaultStyle: { font: "Roboto", fontSize: summary ? 10 : 7, color: "#14243b" },
    info: { title: `${sheet.name} - ${filename}`, author: "Sprint Yüzme Okulu" },
    content: [
      { text: "SPRİNT YÜZME OKULU", bold: true, color: "#2457d6", fontSize: 12, margin: [0, 0, 0, 6] },
      { text: sheet.name, bold: true, fontSize: 20, margin: [0, 0, 0, 6] },
      { text: filename, fontSize: 9, margin: [0, 0, 0, 12] },
      { table: { headerRows: summary ? 0 : 1, widths, body }, layout: {
        hLineColor: () => "#d6dfeb", vLineColor: () => "#d6dfeb", hLineWidth: () => 0.5, vLineWidth: () => 0.5,
        paddingLeft: () => 3, paddingRight: () => 3, paddingTop: () => 5, paddingBottom: () => 5,
      } },
    ],
    footer: (page: number, pages: number) => ({ text: `${new Date().toLocaleString("tr-TR")} · ${page} / ${pages}`, alignment: "right", margin: [24, 8, 24, 0], fontSize: 8, color: "#526179" }),
  }, undefined, undefined, fonts);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error("timeout")),30000);
    doc.getBlob((blob: Blob)=>{clearTimeout(timer);resolve(blob)});
  });
}

function PdfDownload({ sheet, filename }: { sheet: Sheet; filename: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => { request.current?.abort(); request.current=null; }, []);
  useEffect(() => {
    if (!file) return;
    const download = URL.createObjectURL(file);
    setUrl(download);
    return () => URL.revokeObjectURL(download);
  }, [file]);

  async function prepare() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    setBusy(true);
    setFile(null);
    setUrl("");
    setError("");
    try {
      const data = new FormData();
      data.set("report", JSON.stringify({ sheet, filename }));
      data.set("format", "pdf");
      const response = await fetch("/raporlar/yazdir", { method: "POST", body: data, signal: controller.signal });
      if (response.redirected || (response.status >= 400 && response.status < 500)) {
        throw new Error("Rapor isteği reddedildi ("+response.status+"). "+(response.redirected || [401,403].includes(response.status) ? "Oturumu ve erişimi kontrol edin." : "Filtreleri daraltıp tekrar deneyin."));
      }
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) throw new Error("PDF response");
      const pdf = await response.blob();
      setFile(new File([pdf], `${filename}-${sheet.name}.pdf`, { type: "application/pdf" }));
    } catch (err) {
      if (request.current !== controller) return;
      if (err instanceof Error && err.message.startsWith("Rapor isteği")) {
        setError(err.message);
        return;
      }
      setError("Sunucu PDF üretemedi. Dosya cihazda hazırlanıyor…");
      try {
        const pdf = await localPdf(sheet,filename);
        setFile(new File([pdf], `${filename}-${sheet.name}.pdf`, {type:"application/pdf"}));
        setError("");
      } catch {
        setError("PDF oluşturulamadı. A4 önizlemeyi veya Excel’i deneyin.");
      }
    } finally {
      window.clearTimeout(timeout);
      request.current = null;
      setBusy(false);
    }
  }

  async function share(pdf: File) {
    try {
      await navigator.share({ files: [pdf], title: sheet.name });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setError("Paylaşım açılamadı. PDF’yi indirmeyi deneyin.");
    }
  }

  return <div className="pdf">
    <button type="button" onClick={prepare} disabled={busy}>{busy ? "PDF hazırlanıyor…" : sheet.name==="Dönem ve Yoklama"?"Aylık PDF hazırla":"PDF hazırla"}</button>
    {file && url && <div className="ready">
      <p role="status"><strong>{sheet.name}</strong> PDF dosyası hazır.</p>
      <div className="actions">
        <a href={url} download={file.name}>PDF indir</a>
        {navigator.canShare?.({ files: [file] }) && <button type="button" onClick={() => void share(file)}>Paylaş / Dosyalara kaydet</button>}
      </div>
    </div>}
    {error && <span role="alert">{error}</span>}
  </div>;
}

export default function ReportExports({ sheets, filename, initialSelection, monthly }: {
  monthly?: boolean;
  sheets: Sheet[];
  filename: string;
  initialSelection?: string;
}) {
  const [selected, setSelected] = useState(initialSelection);
  const sheet = sheets.find(item => item.name === selected) ?? sheets[0];

  function selectReport(name: string) {
    if(name==="Dönem ve Yoklama"){const next=new URL(location.href);next.searchParams.set("reportType",name);location.assign(next.href);return;}
    setSelected(name);
    const url = new URL(window.location.href);
    url.searchParams.set("reportType", name);
    window.history.replaceState(window.history.state, "", url);
  }

  function printSelected() {
    // A real same-origin document avoids blank popup printing on mobile browsers.
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/raporlar/yazdir";
    form.target = "_self";
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "report";
    input.value = JSON.stringify({ sheet, filename });
    form.appendChild(input);
    const formatInput = document.createElement("input");
    formatInput.type = "hidden";
    formatInput.name = "format";
    formatInput.value = "html";
    form.appendChild(formatInput);
    const returnInput = document.createElement("input");
    returnInput.type = "hidden";
    returnInput.name = "returnTo";
    returnInput.value = window.location.pathname + window.location.search;
    form.appendChild(returnInput);
    document.body.appendChild(form);
    form.submit();
    form.remove();
  }
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function excel() {
    setBusy(true);setError("");
    try {
      const XLSX=await import("xlsx");
      const workbook=XLSX.utils.book_new();
      for(const sheet of sheets) {
        const rows=sheet.rows.map(row=>row.map(value=>typeof value === "number" && !Number.isFinite(value) ? null : value));
        const ws=XLSX.utils.aoa_to_sheet(rows);
        ws["!cols"]=rows[0]?.map((_,i)=>({wch:Math.min(65,Math.max(15,...rows.map(row=>String(row[i]??"").length)))}));
        XLSX.utils.book_append_sheet(workbook,ws,sheet.name);
      }
      XLSX.writeFile(workbook,`${filename}.xlsx`);
    } catch {setError("Excel hazırlanamadı. Lütfen yeniden deneyin.");}
    finally {setBusy(false);}
  }
  return <section className="sprintOut" aria-labelledby="report-export-heading">
    <style>{`
.sprintOut{display:grid;gap:12px;background:linear-gradient(125deg,#102443,#153e78);padding:18px;border-radius:20px;color:white;min-width:0;grid-template-columns:minmax(0,1fr)}
.sprintOut strong{font-size:19px;color:white}.sprintOut span{display:block;font-size:13px;color:#daeaff;margin-top:5px}
.sprintOut label{display:grid;gap:6px;color:#deecff;font-size:13px;min-width:0}
.sprintOut select,.sprintOut button,.sprintOut a{width:100%;min-width:0;min-height:46px;padding:10px;border-radius:11px;border:0;background:white;color:#122c50;font:bold 15px Arial;text-align:center;display:block;white-space:normal}
.sprintOut .actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sprintOut .pdf>button{background:#2569ed;color:white;font-size:16px}
.sprintOut .excel{background:#d3f8ee;color:#075845}.sprintOut p{color:white;margin:10px 0}
.sprintOut button:disabled{opacity:.7}
`}</style>
    {!monthly&&<><div><strong id="report-export-heading">Raporu dışa aktar</strong><span>PDF ve A4 önizleme seçili raporu içerir.</span></div>
    <label className="choice">Rapor türü
      <select name="reportType" form="report-filters" value={sheet.name} onChange={event => selectReport(event.target.value)}>
        <option>Dönem ve Yoklama</option>
        {sheets.map(item => <option key={item.name} value={item.name}>{item.name}{item.name === "Yönetici özeti" ? "" : ` (${Math.max(0,item.rows.length-1)} satır)`}</option>)}
      </select>
    </label></>}
    <PdfDownload key={sheet.name} sheet={sheet} filename={filename} />
    <div className="actions">
      <button type="button" onClick={printSelected}>A4 önizle</button>
      <button type="button" className="excel" onClick={excel} disabled={busy}>{busy ? "Excel hazırlanıyor…" : monthly?"Excel indir":"Excel · Tümü"}</button>
    </div>

    {error && <span role="alert">{error}</span>}
  </section>;
}
