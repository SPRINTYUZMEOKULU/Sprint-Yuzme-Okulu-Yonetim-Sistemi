import {buildPeriod} from "./period-calendar";
import {istanbulDate} from "@/lib/enrollment/dates";
import {formatDate,weekdayLabel} from "@/lib/guardian/data";
import GuardianNotifications from "./guardian-notifications";
import PeriodCalendar from "./period-calendar";
import GuardianOverviewCards from "./guardian-overview-cards";
import { randomUUID } from "node:crypto";
import SatisfactionSurvey from "./support-survey";
import PortalLoading from "./portal-loading";
import SprintSupport from "./sprint-support";
import UiIcon from "@/app/components/ui-icon";
import { Suspense } from "react";
import {guardianPageIdentity, loadGuardianPage, type GuardianPageQuery} from "@/lib/guardian/page-context";
import { safePortalUrl, currentDocumentConsent } from "@/lib/guardian/presentation";
import Link from "next/link";
import { EmptyGuardian, GuardianHeader, GuardianIcon } from "./guardian-ui";
import "./veli.css";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function GuardianPortal({ searchParams }: { searchParams: Promise<{ child?: string; previewGuardian?:string;view?:string }> }) {
  const query = await searchParams;
  const identity = await guardianPageIdentity(query);
  return <Suspense fallback={<PortalLoading />}>
    <GuardianOverview query={query} identity={identity} />
  </Suspense>;
}

async function GuardianOverview({query,identity}:{query:GuardianPageQuery & {view?:string};identity:Awaited<ReturnType<typeof guardianPageIdentity>>}) {
  const {profile,data,previewGuardian}=await loadGuardianPage(query,"overview",identity);

  if (!data.selected) {
    return <main className="guardianShell"><GuardianHeader previewGuardian={previewGuardian} name={profile.full_name || "Değerli Velimiz"} students={data.students} issues={data.issues} /><div className="guardianContent"><EmptyGuardian title="Bağlı öğrenci bulunamadı" text="Öğrenci bağlantınız yönetim tarafından tamamlandığında ders, ödeme, yoklama ve gelişim bilgileriniz otomatik olarak burada görüntülenecektir." /><SprintSupport /></div></main>;
  }

  const selectedId = data.selected.id;
  const unreadMessages=data.unreadMessageCount??data.messages.filter((m:any)=>m.kind!=="note"&&!m.read_at).length;
  const pendingDocuments=data.documents.filter((document:any)=>document.requires_consent&&!currentDocumentConsent(document,data.consents)).length;
  const openRequests=data.openRequestCount??(data.requests||[]).filter((request:any)=>!["resolved","rejected","archived"].includes(request.status)).length;
  const previewQuery=previewGuardian?`&previewGuardian=${encodeURIComponent(previewGuardian)}`:"";

  const view=query.view;
  const to=(path:string)=>path+(path.includes("?")?"&":"?")+"child="+encodeURIComponent(selectedId)+previewQuery;
  const sub=(v:string)=>to("/veli-paneli?view="+v);
  const person=data.selected.first_name+" "+data.selected.last_name;
  const place=data.branch?.name||"Şube bilgisi bekleniyor";
  const address=safePortalUrl(data.branch?.location_url);
  const {rows,failed,paused,total}=view==="takvim"||view==="telafi"?buildPeriod(data,istanbulDate()):{rows:[],failed:false,paused:false,total:0};
  const makeups=rows.filter(r=>r.kind==="makeup");
  const schedule=view&&<section className="vCard"><h2>Haftalık program</h2>{data.schedules.map(s=><div className="vLine" key={s.id}>{weekdayLabel(Number(s.weekday))}<b>{String(s.start_time||"").slice(0,5)} – {String(s.end_time||"").slice(0,5)}</b></div>)}{!data.schedules.length&&<p>Program henüz görünmüyor.</p>}<Link className="vBtn" href={sub("takvim")}>Ders takvimini aç</Link></section>;
  const policy=<><section className="vCard"><h2>İki haftalık telafi dönemi</h2><p>Havuz kaynaklı iptallerde iki hafta içinde toplu telafi planlanır. Kesinleşen gün ve saat takvimde görünür.</p></section><section className="vCard"><h2>Bireysel devamsızlık</h2><p>Katılmadığınız ders hakkınızdan düşer. Bu ders için bireysel telafi yapılmaz.</p></section></>;
  const visits=makeups.map((m,i)=><section key={i} className="vHero"><small>TOPLU TELAFİ</small><h2>{formatDate(m.day)}</h2>{m.hour||"Saat bekleniyor"}{m.end&&" – "+m.end}<p>{m.venue}</p></section>);
  const items=[
    ["Takvim",sub("takvim"),"calendar"],["Yoklama",to("/veli-devam"),"document"],["Telafi",sub("telafi"),"swimmer"],["Gelişim",to("/veli-gelisim"),"progress"],["Kurs bilgileri",sub("kurs"),"book"],["Ödemeler",to("/veli-odemeler"),"wallet"],["Mesajlar",to("/veli-mesajlar"),"message"],["Duyurular",to("/veli-duyurular"),"bell"],["Talepler",to("/veli-talepleri"),"request"],["Havuz",sub("havuz"),"location"],["Kurallar",to("/veli-belgeler"),"document"],["Destek",sub("destek"),"message"],["Hesabım",to("/veli-hesabim"),"key"],["Bildirimler",sub("bildirim"),"bell"]
  ] as const;
  const grid=(ids:number[])=><div className="vTiles">{ids.map(i=>{const [label,url,icon]=items[i];return <Link key={url} href={url} prefetch={false}><GuardianIcon name={icon}/>{label}</Link>})}</div>;
  const titles:Record<string,string>={takvim:"Dönem takvimi",telafi:"Telafi dersleri",kurs:"Kurs bilgileri",havuz:"Havuz konumu",destek:"Destek",menu:"Tüm menü",bildirim:"Bildirimler"};
  if(view&&typeof view==="string"&&Object.prototype.hasOwnProperty.call(titles,view))return <main className="guardianShell vSub">
    <GuardianHeader view={view} name={profile.full_name||"SPRİNT"} selectedId={selectedId} students={data.students} issues={data.issues} previewGuardian={previewGuardian}/>
    <div className="guardianContent"><h1>{titles[view]}</h1>
    {view==="menu"&&<>{grid(items.map((_,i)=>i))}<section className="vCard"><Link href={to("/portal-rehberi?from=portal")}>Kullanım rehberi ›</Link><br/><Link href={to("/yapay-zeka")}>SprintOS Rehberi ›</Link></section></>}
    {view==="takvim"&&<>{visits}<section className="vCard"><div className="vLine"><h2>{total||"—"} ders</h2><Link href={sub("telafi")}>Telafi koşulları ›</Link></div>
      {(failed||paused)&&<p>{paused?"Dönem yeniden başlatılmayı bekliyor.":"Programın bir bölümü yüklenemedi."}</p>}
      {rows.filter(r=>r.kind!=="makeup").map((r,i)=><div className="vLine" key={i}><span>{new Date(r.day+"T12:00:00Z").toLocaleDateString("tr-TR",{weekday:"short",day:"numeric",month:"short"})} · {r.hour||"—"}</span><b className={"vTag "+r.kind}>{r.kind==="red"?"✕ ":r.kind==="green"?"✓ ":""}{r.status}</b></div>)}
      {!rows.length&&<p>Henüz ders tarihi yok.</p>}</section>{schedule}</>}
    {view==="telafi"&&<>{visits}<section className="vCard"><h2>{data.enrollment?.lesson_rights?.compensation??"—"} telafi hakkı</h2>{!visits.length&&<p>{failed?"Program yüklenemedi.":"Planlanmış telafi görünmüyor."}</p>}<Link className="vBtn" href={sub("takvim")}>Takvimde gör</Link></section>{policy}</>}
    {view==="kurs"&&<><section className="vHero"><small>{data.coursePackage?.name}</small><h2>{person}</h2>{data.selected.swimming_level||"Seviye bekleniyor"}</section><section className="vCard">{[["Eğitmen",data.coach?.full_name],["Grup",data.group?.name],["Başlangıç",formatDate(data.enrollment?.start_date)],["Planlanan bitiş",formatDate(data.enrollment?.planned_end_date)]].map(([k,v])=><div key={k} className="vLine">{k}<b>{v||"—"}</b></div>)}</section>{schedule}<Link href={sub("havuz")}>{place} ›</Link></>}
    {view==="havuz"&&<><section className="vHero vPool"><small>SPRİNT YÜZME OKULU</small><h2>{place}</h2></section><section className="vCard"><h2>Havuza ulaşım</h2>{address?<a className="vBtn" href={address} target="_blank" rel="noreferrer">Yol tarifi al</a>:<p>Konum henüz paylaşılmadı.</p>}</section><section className="vCard"><h2>Derse hazırlık</h2><p>Bone, gözlük, havlu ve terliğinizi yanınıza alın. Hazırlık için ders başlamadan önce tesiste olun.</p></section><Link href={sub("destek")}>Tesise ulaşım için yardım ›</Link></>}
    {view==="destek"&&<><section className="vHero"><small>SPRİNT BİLGİLENDİRME HATTI</small><h2>0551 896 83 19</h2>WhatsApp üzerinden ulaşın</section><section className="vCard"><h2>Nasıl yardımcı olabiliriz?</h2><Link className="vBtn" href={to("/veli-talepleri")}>Yönetime yaz</Link><a className="vBtn vWhats" href="https://wa.me/905518968319" target="_blank" rel="noreferrer">WhatsApp’ta görüş</a></section><h2>Sık kullanılanlar</h2>{grid([2,5,9,10])}</>}
    {view==="bildirim"&&<>{previewGuardian?<section className="vCard">Telefon izinleri ve kişisel bildirimler yalnızca hesap sahibine açıktır.</section>:<GuardianNotifications full/>}<Link href={to("/veli-mesajlar")}>Tüm mesajları gör ›</Link></>}
    </div></main>;
  return <main className="guardianShell aquaPortal">
    <GuardianHeader previewGuardian={previewGuardian} name={profile.full_name || "Değerli Velimiz"} issues={data.issues} students={data.students} selectedId={selectedId} />
    <div className="guardianContent guardianOverview">
      <PeriodCalendar locationHref={sub("havuz")} data={data} name={data.guardianDisplayName || profile.full_name?.trim() || ""} />

      <GuardianOverviewCards data={data} accountId={profile.id} previewGuardian={previewGuardian} />

      <section className="sprintQuick"><div className="vLine"><h2>Hızlı erişim</h2><Link href={sub("menu")}>Tüm menü ›</Link></div>{grid([1,2,3,4])}</section>
      <section className="guardianFollowUps" aria-label="Takip ve bekleyen işlemler">
        <Link className={unreadMessages>0?"guardianAttention":""} href={`/veli-mesajlar?child=${selectedId}${previewQuery}`}><span className="guardianFollowIcon"><GuardianIcon name="message"/></span><span><strong>{data.issues.some(issue=>issue.startsWith("Mesaj"))?"Bilgi alınamadı":`${unreadMessages} okunmamış mesaj`}</strong><small>Mesajlarınızı görüntüleyin</small></span><UiIcon name="chevronRight" size={18}/></Link>
        <Link href={`/veli-talepleri?child=${selectedId}${previewQuery}`}><span className="guardianFollowIcon"><GuardianIcon name="request"/></span><span><strong>{data.issues.some(issue=>issue.startsWith("Talep"))?"Bilgi alınamadı":`${openRequests} açık görüşme`}</strong><small>Talepler ve yönetim yanıtları</small></span><UiIcon name="chevronRight" size={18}/></Link>
        <Link href={`/veli-belgeler?child=${selectedId}${previewQuery}`}><span className="guardianFollowIcon"><GuardianIcon name="document"/></span><span><strong>{data.issues.some(issue=>issue.startsWith("Belge")||issue.startsWith("Onay"))?"Bilgi alınamadı":pendingDocuments?`${pendingDocuments} belge onay bekliyor`:data.documents.some((document:any)=>document.requires_consent)?"Belge onayları güncel":"Kurallar ve bilgilendirme"}</strong><small>Güncel kurallar ve belgeler</small></span><UiIcon name="chevronRight" size={18}/></Link>
      </section>

      <section className="guardianActions">
        <Link className="guardianAction" href={`/veli-gelisim?child=${selectedId}${previewQuery}`}><span><GuardianIcon name="progress"/></span><div><strong>Gelişim Notları</strong><small>Antrenör değerlendirmeleri</small></div></Link>
        {safePortalUrl(data.branch?.location_url) ? <a className="guardianAction" href={safePortalUrl(data.branch.location_url)!} target="_blank" rel="noreferrer"><span><GuardianIcon name="location"/></span><div><strong>Havuz Konumu</strong><small>Haritada görüntüle</small></div></a> : null}
        <Link className="guardianAction" href={`/veli-odemeler?child=${selectedId}${previewQuery}`}><span><GuardianIcon name="wallet"/></span><div><strong>Ödeme Geçmişi</strong><small>Ödeme ve borç durumu</small></div></Link>
        <Link className="guardianAction" href={`/veli-duyurular?child=${selectedId}${previewQuery}`}><span><GuardianIcon name="bell"/></span><div><strong>Duyurular</strong><small>Güncel kurs bilgilendirmeleri</small></div></Link>
      </section>

      {!previewGuardian && <SatisfactionSurvey key={selectedId} id={randomUUID()} studentId={selectedId}/>}
      <SprintSupport />
    </div>
  </main>;
}
