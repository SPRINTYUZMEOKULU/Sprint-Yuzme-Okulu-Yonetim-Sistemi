"use client";
import { monthlyPdf } from "./monthly-pdf";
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
    ...(sheet.name==="Dönem ve Yoklama" && columns.length===7 && sheet.rows.length>1 ? monthlyPdf(sheet,filename) : {}),
  }, undefined, undefined, fonts);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error("timeout")),30000);
    doc.getBlob((blob: Blob)=>{clearTimeout(timer);resolve(blob)});
  });
}

function ExportIcon({path}:{path:string}){
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}

async function createExcel(sheets:Sheet[],filename:string){
  const XLSX=await import("xlsx");
  const workbook=XLSX.utils.book_new();
  for(const sheet of sheets){
    const rows=sheet.rows.map(row=>row.map(value=>typeof value==="number"&&!Number.isFinite(value)?null:value));
    const ws=XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"]=rows[0]?.map((_,i)=>({wch:rows.reduce((w,row)=>Math.min(65,Math.max(w,String(row[i]??"").length)),15)}));
    XLSX.utils.book_append_sheet(workbook,ws,sheet.name);
  }
  const bytes=XLSX.write(workbook,{bookType:"xlsx",type:"array",compression:true});
  return new File([bytes],filename+".xlsx",{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}

async function createPdf(sheet:Sheet,filename:string,controller:AbortController){
  const timeout=window.setTimeout(()=>controller.abort(),15000);
  const name=filename+"-"+sheet.name+".pdf";
  try {
    const data=new FormData();
    data.set("report",JSON.stringify({sheet,filename}));
    data.set("format","pdf");
    const response=await fetch("/raporlar/yazdir",{method:"POST",body:data,signal:controller.signal});
    if(response.redirected||response.status>=400&&response.status<500)
      throw new Error("Rapor isteği reddedildi. Oturumu ve filtreleri kontrol edin.");
    if(!response.ok||!response.headers.get("content-type")?.includes("application/pdf"))throw new Error("PDF");
    return new File([await response.blob()],name,{type:"application/pdf"});
  } catch(err){
    if(err instanceof Error&&err.message.startsWith("Rapor isteği"))throw err;
    return new File([await localPdf(sheet,filename)],name,{type:"application/pdf"});
  } finally {window.clearTimeout(timeout);}
}

function download(file:File){
  const link=document.createElement("a");
  const url=URL.createObjectURL(file);
  link.href=url;
  link.download=file.name;
  link.target="_blank";
  link.rel="noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function FileAction({kind,sheet,sheets,filename}:{kind:"PDF"|"Excel";sheet:Sheet;sheets:Sheet[];filename:string}){
  const [ready,setReady]=useState<File|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [saveOnly,setSaveOnly]=useState(false);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>{setReady(null);setSaveOnly(false);setBusy(false);setError("");return ()=>{const c=request.current;request.current=null;c?.abort()}},[sheet,sheets]);
  const pdf=kind==="PDF";
  async function activate(){
    if(request.current)return;
    const c=new AbortController();
    request.current=c;
    setBusy(true);
    setError("");
    try{
      const file=ready??await (pdf?createPdf(sheet,filename,c):createExcel(sheets,filename));
      if(request.current!==c)return;
      if(!saveOnly&&typeof navigator.share==="function"&&navigator.canShare?.({files:[file]})){
        // A fresh tap keeps iOS user activation intact after asynchronous generation.
        if(!ready){setReady(file);return;}
        await navigator.share({files:[file],title:file.name});
        setReady(null);
      }else{
        download(file);
        setReady(null);
      }
    }catch(err){
      if(err instanceof DOMException&&err.name==="AbortError")return;
      if(ready){
        setSaveOnly(true);
        setError("Paylaşım açılamadı. Kaydetmek için tekrar dokunun.");
      }else setError(err instanceof Error&&err.message.startsWith("Rapor isteği")?err.message:kind+" hazırlanamadı. Yeniden deneyin.");
    }finally{
      if(request.current===c){request.current=null;setBusy(false)}
    }
  }
  return <div className="fileAction">
    <button className={pdf?"pdfAction":"excel"} type="button" disabled={busy} onClick={activate}>
      <ExportIcon path={pdf?"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5":"M3 4h18v16H3zM3 9h18M3 14h18M10 9v11"}/>
      {busy?(ready?"Açılıyor…":kind+" hazırlanıyor…"):saveOnly?kind+" kaydet":ready?kind+" paylaş / kaydet":kind}
    </button>
    {ready&&!busy&&!error&&<small role="status">Hazır. Paylaşmak veya kaydetmek için tekrar dokunun.</small>}
    {error&&<small role="alert">{error}</small>}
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

  return <section className="sprintOut" aria-label="Rapor çıktıları">
    <style>{`
    .sprintOut{display:grid;gap:12px;background:linear-gradient(125deg,#102443,#153e78);padding:18px;border-radius:20px;color:white;min-width:0;grid-template-columns:minmax(0,1fr)}
    .sprintOut strong{font-size:19px;color:white}
    .sprintOut label{display:grid;gap:6px;color:#deecff;font-size:13px;min-width:0}
    .sprintOut select{width:100%;min-width:0;min-height:46px;padding:10px;border-radius:11px;border:0;background:white;color:#122c50;font:bold 15px Arial}
    .monthlyReport .sprintOut{padding:0;background:none;color:#102449}
    .sprintOut .fileActions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .sprintOut .fileAction button{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:48px;height:100%;max-height:56px;padding:6px;border:0;border-radius:12px;font:600 15px/1.2 Arial;white-space:normal;background:#225fdd;color:white;cursor:pointer}
    .sprintOut .fileAction svg{flex:none}
    .sprintOut .fileAction .excel{background:#d3f8ee;color:#065549}
    .sprintOut .fileAction small{display:block;font-size:13px;line-height:1.35;margin-top:6px;color:inherit}
    .sprintOut button:disabled{opacity:.75}
    @media(max-width:380px){.sprintOut .fileAction button{font-size:13px}}
    `}</style>
    {!monthly&&<><strong>Raporu dışa aktar</strong>
    <label className="choice">Rapor türü
      <select name="reportType" form="report-filters" value={sheet.name} onChange={event => selectReport(event.target.value)}>
        <option>Dönem ve Yoklama</option>
        {sheets.map(item => <option key={item.name} value={item.name}>{item.name}{item.name === "Yönetici özeti" ? "" : ` (${Math.max(0,item.rows.length-1)} satır)`}</option>)}
      </select>
    </label></>}
    <div className="fileActions" key={sheet.name}>
      <FileAction kind="PDF" sheet={sheet} sheets={sheets} filename={filename}/>
      <FileAction kind="Excel" sheet={sheet} sheets={sheets} filename={filename}/>
    </div>
    <small>{monthly?"Seçili dönemi paylaşın veya kaydedin.":"PDF seçili raporu, Excel tüm raporları içerir."}</small>
  </section>;
}
