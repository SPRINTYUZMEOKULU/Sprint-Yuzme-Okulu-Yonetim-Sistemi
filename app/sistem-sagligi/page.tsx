import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { freemem, totalmem, uptime } from "node:os";
import { statfs } from "node:fs/promises";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Report = {live:Record<string,number>;checked:string|null;previous:Record<string,number>|null;jobs:Record<string,string>};
const jobs:Record<string,string>={"sprint-activate-renewals-daily":"Kayıt yenileme","sprint-background-notifications":"Bildirimler","sprint-nightly-health":"Günlük kontrol"};
const fmt=(n:number)=>n.toLocaleString("tr-TR");
export default async function Health(){
 const p=await requireProfile();
 if(p.role!=="owner"||!p.organization_id) notFound();
 const db=await createClient();
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const [{data,error},unlinked,waiting,overdue]=await Promise.all([
   db.rpc("sprint_owner_health_v1"),
   db.from("attendance_records").select("id",{count:"exact",head:true}).eq("organization_id",p.organization_id).is("enrollment_id",null),
   db.from("students").select("id",{count:"exact",head:true}).eq("organization_id",p.organization_id).eq("status","pre_registration").eq("is_deleted",false),
   db.from("student_compensation_lessons").select("id",{count:"exact",head:true}).eq("organization_id",p.organization_id).eq("status","planned").lt("lesson_date",today)
 ]);
 const checks=[
   {label:"Paket bağlantısı olmayan yoklama",result:unlinked,href:"/raporlar#telafi-kontrol"},
   {label:"Bekleyen ön kayıt · tüm tarihler",result:waiting,href:"/on-kayitlar"},
   {label:"Tarihi geçen planlı telafi",result:overdue,href:"/telafi-yonetimi"}
 ];
 const report=data as Report|null;
 const disk=await statfs(process.cwd()).catch(()=>null);
 const card={background:"#fff",border:"1px solid #dbe6ef",padding:18,borderRadius:16};
 const grid={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:12};
 return <main style={{maxWidth:1050,margin:"auto",padding:"24px 16px",color:"#133450",lineHeight:1.55}}>
 <Link href="/">← Ana sayfa</Link>
 <h1>Sistem sağlığı</h1>
 <p>SPRİNT YÜZME OKULU · {new Date().toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"})} · <a href="/sistem-sagligi">Yenile</a></p>
 {error||!report?.live?<p role="alert">Denetim verileri alınamadı. Bağlantıyı kontrol edin.</p>:<>
 <h2 id="kontrol">Günlük kontrol</h2><p>Kontenjan hesabı aktif grupların kapasitesinden geçerli dönemlerdeki öğrenci sayısını düşer. Kesin kayıt öncesinde gün ve saat uygunluğunu kontrol edin. Açık alacaklar pasif öğrencilerin açık kalemlerini de içerebilir.</p>
 <p>Son tarama {report.checked?new Date(report.checked).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"}):"bekleniyor"}. Her gece 00.15’te yenilenir.</p>
 <div style={grid}>{Object.entries(report.live).map(([k,v])=>{
 const money=k.endsWith("TL"); const prior=report.previous?.[k];
 return <article key={k} style={card}><div>{k==="Aktif öğrenci alacağı TL"?"Aktif öğrenciler · Tüm açık kalemler TL":k}</div><strong style={{display:"block",fontSize:28,color:money?"#12497a":v?"#995100":"#067761"}}>{fmt(v)}</strong>
 <small>Son taramada {prior==null?"—":fmt(prior)}</small>{k==="Aktif öğrenci alacağı TL" && <p style={{marginBottom:0}}>Tüm dönemler ve ek borçlar dahil.<br/><Link href="/odemeler?gorunum=mutabakat#mutabakat">Aktif paketlerle karşılaştır</Link></p>}</article>})}</div>
 <p>Benzer tahsilatlar son 30 günde aynı dakika, öğrenci, dönem, tutar ve yöntemle kaydedilen gruplardır. Bankayla karşılaştırın. Ödeme formları son 30 günü kapsar. Bitiş kontrolü, daha yeni dönemi veya planlı telafisi olanları dışarıda tutar.</p>
 <p><Link href="/kasa">Kasayı aç</Link> · <Link href="/ogrenciler">Öğrenciler</Link> · <Link href="/onay-merkezi">Onay merkezi</Link></p>
 <h2>Kayıt kontrolleri</h2>
 <p>Geçmiş dönemler dahildir. Paket bağlantısı olmayan bir yoklama telafiye ait olabilir. Düzenleme öncesinde ilgili dönemi kontrol edin.</p>
 <div style={grid}>{checks.map(({label,result,href})=><Link key={label} href={href} prefetch={false} style={{...card,color:"#144c78"}}>
   {label}<strong style={{display:"block",fontSize:22}}>{result.error||result.count==null?"Alınamadı":fmt(result.count)}</strong>
 </Link>)}</div>
 <h2>Son görev sonuçları</h2><div style={grid}>{Object.entries(jobs).map(([key,name])=><article key={key} style={card}>{name}<br/><b>{report.jobs?.[key]==="succeeded"?"Başarılı":report.jobs?.[key]==="failed"?"Hata":report.jobs?.[key]==="running"?"Çalışıyor":"Sonuç bekleniyor"}</b></article>)}</div></>}
 <h2>Uygulama ortamı</h2><div style={grid}>
 <div style={card}>RAM kullanımı<br/>{Math.round(100*(1-freemem()/totalmem()))}%</div>
 <div style={card}>Disk kullanımı<br/>{disk?.blocks?Math.round(100*(1-disk.bfree/disk.blocks))+"%":"Ölçülemedi"}</div>
 <div style={card}>Sistem çalışma süresi<br/>{Math.floor(uptime()/3600)} saat</div></div>
 <p>Yedekleme ve geri yükleme testi henüz doğrulanmadı.</p></main>
}