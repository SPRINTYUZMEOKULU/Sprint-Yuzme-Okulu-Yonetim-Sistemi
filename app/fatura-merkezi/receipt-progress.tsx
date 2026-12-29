import Link from "next/link";
type Props={tracking?:{provider_report_status:string|null;last_checked_at:string|null};id:string;number:string;sent:boolean;accepted:boolean;files:boolean;detail?:boolean;unavailable?:boolean};
export default function ReceiptProgress({id,number,sent,accepted,files,detail,unavailable,tracking}:Props){
 const report=tracking?.provider_report_status;
 const failed=report&& !accepted && !["Sending","WaitingForSending"].includes(report);
 const label=report==="WaitingForSending"?"Gönderim bekliyor":report==="Sending"?"Gönderiliyor":report?.startsWith("Error")?"GİB hatası":failed?"Kontrol gerekli":"Doğrulanmadı";
 const steps=[
  ["Kesim","Numara alındı",true],
  ["GİB raporu",unavailable?"Sorgulanamadı":accepted?"Kabul edildi":label,accepted],
  ["PDF / XML",accepted?"Arşivde":files?"Dosya bağlı":unavailable?"Kontrol gerekli":"Arşiv teyitsiz",accepted],
  ["Veli paylaşımı",sent?"Gönderildi işaretli":"Gönderim kaydı yok",sent]
 ] as const;
 return <section className="issue-flow" aria-label="Makbuz takibi">
  <div className="issue-bar"><strong>{detail?number:"Makbuz takibi"}</strong>
  {!detail&&<Link href={"/odeme-bilgileri/belgeler?requestId="+id}>Ayrıntıyı aç →</Link>}</div>
  <div className="issue-grid">{steps.map(([title,value,ok])=><div key={title} data-ok={ok}><span>{title}</span><b style={title==="GİB raporu"&&failed?{color:"#a41d29"}:undefined}>{value}</b></div>)}</div>
  {tracking?.last_checked_at&&report&&<p>Son kontrol · {new Date(tracking.last_checked_at).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",dateStyle:"short",timeStyle:"short"})}</p>}
  {detail&&!accepted&&<p>{tracking?"Otomatik takip sürüyor.":"Belge numarası mevcut."} Yeniden kesmeden İşNet durumunu sorgulayabilirsiniz.</p>}
 </section>
}
