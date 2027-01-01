import { directions } from "@/lib/registrations/directions";
import PassivePanel,{Students} from "./passive-panel";
import {directory,choosePassive} from "@/lib/guardian/passive";
import MonthGrid from "./month-grid";
import {buildPeriod} from "./period-calendar";
import { makeupState, istanbulTime } from "@/lib/guardian/portal-sessions";
import { istanbulDate } from "@/lib/enrollment/dates";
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
  const childrenList=await directory(identity.profile).catch(()=>null);
  if(!childrenList)return <main className="guardianShell"><p role="alert">Kursiyer kayıtları kontrol edilemedi. Lütfen tekrar deneyin.</p><SprintSupport /></main>;
  const limited=choosePassive(childrenList,query.child);
  if(limited)return <PassivePanel student={limited} childrenList={childrenList} org={identity.profile.organization_id!} user={identity.profile.id} preview={identity.previewGuardian} failed={(query as {renew?:string}).renew==="error"} page={query.page}/>;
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
  const address=directions(place) || safePortalUrl(data.branch?.location_url?.includes("maps/search") ? "" : data.branch?.location_url);
  const {rows,failed,paused,total}=view==="takvim"||view==="telafi"||view==="havuz"?buildPeriod(data,istanbulDate()):{rows:[],failed:false,paused:false,total:0};
  const today=istanbulDate(),hm=istanbulTime();
  const pending=data.upcomingMakeups.filter(m=>makeupState(m.lesson_date,m.schedule?.end_time,"planned",today,hm)==="pending");
  const makeups=rows.filter(r=>r.kind==="makeup" && makeupState(r.day,r.end,"planned",today,hm)==="planned");
  const pendingCard=pending.length>0&&<section className="vCard pendingMakeup">
    <h2>Yoklama onayı bekleniyor</h2>
    {pending.map(m=><p key={m.id}><strong>{formatDate(m.lesson_date)} · {m.schedule?.start_time?.slice(0,5)||"Saat belirsiz"}</strong><br/>{m.venue}</p>)}
    <p>Bu telafiler hâlâ açık. Yoklama sonucu için okulunuza danışabilirsiniz.</p>
    <Link href={to("/veli-talepleri")}>Talepler ve yanıtlar ›</Link>
  </section>;
  const history=data.makeupHistory||[];
  const schedule=view&&<section className="vCard"><h2>Haftalık program</h2>{data.schedules.map(s=><div className="vLine" key={s.id}>{weekdayLabel(Number(s.weekday))}<b>{String(s.start_time||"").slice(0,5)} – {String(s.end_time||"").slice(0,5)}</b></div>)}{!data.schedules.length&&<p>Program henüz görünmüyor.</p>}{view!=="takvim"&&<Link className="vBtn" href={sub("takvim")}>Ders takvimini aç</Link>}</section>;
  const policy=<><section className="vCard"><h2>İki haftalık telafi dönemi</h2><p>Havuz kaynaklı iptallerde iki hafta içinde toplu telafi planlanır. Kesinleşen gün ve saat takvimde görünür.</p></section><section className="vCard"><h2>Bireysel devamsızlık</h2><p>Katılmadığınız ders hakkınızdan düşer. Bu ders için bireysel telafi yapılmaz.</p></section></>;
  const visits=makeups.map((m,i)=>{
    const mapUrl=safePortalUrl(m.venueUrl);
    const date=new Date(m.day+"T12:00:00Z").toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul",weekday:"long",day:"numeric",month:"long"});
    return <section key={i} id={makeups.findIndex(x=>x.day===m.day)===i?"ders-"+m.day:undefined} className="vHero makeupVisit">
      <small>PLANLANAN TELAFİ</small><h2>{date}</h2>
      {m.hour||"Saat bekleniyor"}{m.end&&" – "+m.end}<p>{m.venue}</p>
      {mapUrl?<a style={{color:"white",textDecoration:"underline"}} href={mapUrl} target="_blank" rel="noreferrer">Telafi havuzuna yol tarifi ↗</a>:
        <Link style={{color:"white",textDecoration:"underline"}} href={sub("destek")}>Konumu teyit et ›</Link>}
    </section>;
  });
  const agenda=rows.filter(r=>r.kind!=="makeup");
  const calendarRows=rows.filter(r=>r.kind!=="makeup"||makeups.includes(r));
  const items=[
    ["Takvim",sub("takvim"),"calendar"],["Yoklama",to("/veli-devam"),"document"],["Telafi",sub("telafi"),"swimmer"],["Gelişim",to("/veli-gelisim"),"progress"],["Kurs bilgileri",sub("kurs"),"book"],["Ödemeler",to("/veli-odemeler"),"wallet"],["Mesajlar",to("/veli-mesajlar"),"message"],["Duyurular",to("/veli-duyurular"),"bell"],["Talepler",to("/veli-talepleri"),"request"],["Havuz",sub("havuz"),"location"],["Kurallar",to("/veli-belgeler"),"document"],["Destek",sub("destek"),"message"],["Hesabım",to("/veli-hesabim"),"key"],["Bildirimler",sub("bildirim"),"bell"],["SprintOS Rehberi",to("/yapay-zeka"),"assistant"],["Kullanım rehberi",to("/portal-rehberi?from=portal"),"book"]
  ] as const;
  const grid=(ids:number[])=><div className="vTiles">{ids.map(i=>{const [label,url,icon]=items[i];return <Link key={url} href={url} prefetch={false}><GuardianIcon name={icon}/>{label}</Link>})}</div>;
  const titles:Record<string,string>={takvim:"Dönem takvimi",telafi:"Telafi dersleri",kurs:"Kurs bilgileri",havuz:"Havuz konumu",destek:"Destek",menu:"Tüm menü",bildirim:"Bildirimler"};
  if(view&&typeof view==="string"&&Object.prototype.hasOwnProperty.call(titles,view))return <main className="guardianShell vSub" data-view={view}>
    <GuardianHeader view={view} name={profile.full_name||"SPRİNT"} selectedId={selectedId} students={data.students} issues={data.issues} previewGuardian={previewGuardian}/>
    <div className="guardianContent"><h1>{titles[view]}</h1>
    {view==="menu"&&<div className="spMenu">
      <h2>Derslerim</h2>{grid([0,1,2,3,4,9])}
      <h2>İletişim</h2>{grid([6,7,8,13,11,14])}
      <h2>Hesap ve işlemler</h2>{grid([5,10,12,15])}
      {!previewGuardian&&<a className="spExit" href="/auth/signout"><GuardianIcon name="logout"/>Çıkış yap</a>}
    </div>}
    {view==="takvim"&&<><MonthGrid key={selectedId} rows={calendarRows.map(({day,kind,status,hour})=>({day,kind,status,hour}))} today={today}/>{visits}{pendingCard}<section className="vCard courseAgenda"><div className="vLine"><h2>{failed ? "Ders sayısı yüklenemedi" : total ? `${total} ders` : data.enrollment ? "Planlanmış ders yok" : "Paket tanımlanmadı"}</h2><Link href={sub("telafi")}>Telafi koşulları ›</Link></div>
      {(failed||paused)&&<p>{paused?"Dönem yeniden başlatılmayı bekliyor.":"Programın bir bölümü yüklenemedi."}</p>}
      {agenda.map((r,i)=>{
        const date=new Date(r.day+"T12:00:00Z");
        return <div className="agendaEntry" id={agenda[i-1]?.day!==r.day&&!makeups.some(m=>m.day===r.day)?"ders-"+r.day:undefined} key={i}>
          <time dateTime={r.day}><strong>{date.getUTCDate()}</strong>{date.toLocaleDateString("tr-TR",{month:"short",timeZone:"UTC"})}</time>
          <div>{date.toLocaleDateString("tr-TR",{weekday:"long",timeZone:"UTC"})}
            <small>{r.hour||"Saat bilgisi yok"}{r.hour&&r.end&&" – "+r.end}</small>
          </div>
          <b className={"vTag "+r.kind}>{r.kind==="red"?"✕ ":r.kind==="green"?"✓ ":""}{r.status}</b>
        </div>;
      })}
      {!rows.length&&<p>Henüz ders tarihi yok.</p>}</section><Link className="vBtn" href={to("/veli-devam")}>Yoklama geçmişi</Link>{schedule}</>}
    {view==="telafi"&&<><section className="vHero spRights"><small>BU DÖNEM</small><h2>{data.enrollment?.lesson_rights?.compensation != null ? `${data.enrollment.lesson_rights.compensation} telafi hakkı` : data.enrollment ? "Telafi bilgisi bekleniyor" : "Paket tanımlanmadı"}</h2>{!visits.length&&!pending.length&&<p>{failed?"Program yüklenemedi.":"Yaklaşan telafi dersi yok."}</p>}</section>{visits.length>0&&<h2>Yaklaşan telafi</h2>}{visits}{pendingCard}<Link className="vBtn" href={sub("takvim")}>Takvimde gör</Link>{history.length>0&&<section className="vCard"><h2>Tamamlanan telafiler</h2>
      {history.slice().reverse().map(h=><p key={h.id}>{formatDate(h.lesson_date)} · Tamamlandı</p>)}
      <Link href={to("/veli-devam")}>Katılım durumunu gör ›</Link>
    </section>}{policy}</>}
    {view==="kurs"&&<div className="sprintCourse">
      <style>{`
        .sprintCourse{display:grid;gap:11px;min-width:0;overflow-wrap:anywhere}
        .guardianShell .sprintCourse .vHero,.guardianShell .sprintCourse .vCard{margin:0;padding:15px 17px;min-width:0}
        .sprintCourse .vHero .packageName{display:inline-block;color:#adfff6;background:#003457ab;border:1px solid #91ffef75;border-radius:20px;font-size:12px;padding:5px 11px;font-weight:700}
        .guardianShell .sprintCourse .vHero h2{font-size:26px;letter-spacing:-.8px;margin:12px 0 1px;line-height:1.2}
        .guardianShell .sprintCourse .vHero a{display:flex;align-items:center;gap:7px;background:#061f44b8;border:1px solid #ffffff45;color:#fff;text-decoration:none;border-radius:13px;padding:10px;margin-top:13px;font-size:14px;font-weight:600;backdrop-filter:blur(8px)}
        .sprintCourse svg{flex:none}.sprintCourse .vHero a svg:last-child{margin-left:auto}
        .sprintCourse .coachLine{display:flex;gap:11px;align-items:center}
        .sprintCourse .coachLine strong,.sprintCourse .dates strong{display:block;font-size:15px;margin-top:3px}
        .sprintCourse .coachLine>span{display:grid;place-items:center;background:#e7f5ff;color:#0863c5;border-radius:14px;width:43px;height:43px;flex:none}
        .sprintCourse .vCard small{font-size:12px;color:#536985}
        .sprintCourse .dates{display:grid;grid-template-columns:1fr 1fr;gap:8px;border-top:1px solid #e1ecf5;margin-top:11px;padding-top:9px}
        .sprintCourse .dates div+div{padding-left:12px;border-left:1px solid #e1ecf5}
        .sprintCourse details{margin-top:10px;font-size:14px;line-height:1.5;color:#3e5672}
        .sprintCourse summary{cursor:pointer;color:#075cb7;font-weight:600}
        .guardianShell .sprintCourse .slots{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(132px,100%),1fr));gap:6px;margin:10px 0 13px}
        .sprintCourse .slots div{display:grid;text-align:center;border-radius:13px;overflow-wrap:anywhere;padding:10px 7px;background:#edf7ff;font-size:12px;font-weight:600;color:#195990}
        .sprintCourse .slots b{font-size:19px;color:#0b274e;line-height:1.3;margin:6px 0 0}
        .guardianShell .guardianContent .sprintCourse .vBtn{margin:0;justify-content:center}
      `}</style>
      <section className="vHero">
        <span className="packageName">{data.coursePackage?.name||"Yüzme kursu"}</span>
        <h2>{person}</h2>{data.selected.swimming_level||"Seviye henüz belirlenmedi"}
        <Link href={sub("havuz")}><UiIcon name="location" size={18}/>{place}<UiIcon name="chevronRight" size={17}/></Link>
      </section>
      <section className="vCard">
        <div className="coachLine"><span><UiIcon name="group" size={23}/></span><div><small>Ders eğitmenleri</small><strong>{data.coach?.full_name||(data.issues.some(x=>x.startsWith("Eğitmen"))?"Bilgi yüklenemedi":"Eğitmen bilgisi bekleniyor")}</strong></div></div>
        <div className="dates"><div><small>Başlangıç</small><strong>{formatDate(data.enrollment?.start_date)}</strong></div><div><small>Planlanan bitiş</small><strong>{formatDate(data.enrollment?.planned_end_date)}</strong></div></div>
        {data.group?.name&&<details><summary>Grup bilgileri</summary>{data.group.name}</details>}
      </section>
      <section className="vCard">
        <h2>Haftalık program</h2>
        {data.schedules.length?<div className="slots">{data.schedules.map(s=><div key={s.id}>{weekdayLabel(Number(s.weekday))}<b>{s.start_time?.slice(0,5)||"—"}</b><small>{s.end_time?"Bitiş "+s.end_time.slice(0,5):"Bitiş belirsiz"}</small>{s.coachNames&&<span className="slotCoach">{s.coachNames}</span>}</div>)}</div>:<p>Program henüz görünmüyor.</p>}
        <Link className="vBtn" href={sub("takvim")}>Ders takvimini aç <UiIcon name="arrowRight" size={18}/></Link>
      </section>
    </div>}
    {view==="havuz"&&<><section className="vHero vPool"><small>SPRİNT YÜZME OKULU</small><h2>{place}</h2></section><section className="vCard"><h2>Havuza ulaşım</h2>{address?<a className="vBtn" href={address} target="_blank" rel="noreferrer">Yol tarifi al</a>:<p>Konum henüz paylaşılmadı.</p>}</section>{visits}{/* The makeup venue may differ from the regular pool. */}<section className="vCard"><h2>Derse hazırlık</h2><p>Bone, gözlük, havlu ve terliğinizi yanınıza alın. Hazırlık için ders başlamadan önce tesiste olun.</p></section><Link href={sub("destek")}>Tesise ulaşım için yardım ›</Link></>}
    {view==="destek"&&<><section className="vHero"><small>SPRİNT BİLGİLENDİRME HATTI</small><h2>0551 896 83 19</h2>WhatsApp üzerinden ulaşın</section><section className="vCard"><h2>Nasıl yardımcı olabiliriz?</h2><Link className="vBtn" href={to("/veli-talepleri")}>Yönetime yaz</Link><a className="vBtn vWhats" href="https://wa.me/905518968319" target="_blank" rel="noreferrer">WhatsApp’ta görüş</a></section><h2>Sık kullanılanlar</h2>{grid([14,15,8,9,2,5,10])}</>}
    {view==="bildirim"&&<>{previewGuardian?<section className="vCard">Telefon izinleri ve kişisel bildirimler yalnızca hesap sahibine açıktır.</section>:<GuardianNotifications full/>}<Link href={to("/veli-mesajlar")}>Tüm mesajları gör ›</Link></>}
    </div></main>;
  return <main className="guardianShell aquaPortal">
    <GuardianHeader previewGuardian={previewGuardian} name={profile.full_name || "Değerli Velimiz"} issues={data.issues} students={data.students} selectedId={selectedId} />
    <div className="guardianContent guardianOverview">
      {childrenList.some(c=>c.status==="passive")&&<Students childrenList={childrenList.filter(c=>c.status==="passive")} preview={previewGuardian}/>}
      <PeriodCalendar compact requestHref={to("/veli-talepleri")} makeupHref={sub("telafi")} locationHref={sub("havuz")} data={data} name={data.guardianDisplayName || profile.full_name?.trim() || ""} />

      <GuardianOverviewCards data={data} accountId={profile.id} previewGuardian={previewGuardian} />

      {pending.length>0&&<Link className="pendingLink" href={sub("telafi")}>{pending.length} telafi için yoklama onayı bekleniyor ›</Link>}
      <section className="sprintQuick"><div className="vLine"><h2>Hızlı erişim</h2><Link href={sub("menu")}>Tüm menü ›</Link></div>{grid([1,2,3,8])}</section>
      {(unreadMessages>0||openRequests>0||pendingDocuments>0||data.issues.length>0)&&<section className="guardianFollowUps" aria-label="Takip ve bekleyen işlemler">
        {(unreadMessages>0 || data.issues.length>0) && <Link className={unreadMessages>0?"guardianAttention":""} href={`/veli-mesajlar?child=${selectedId}${previewQuery}`}><span className="guardianFollowIcon"><GuardianIcon name="message"/></span><span><strong>{data.issues.some(issue=>issue.startsWith("Mesaj"))?"Bilgi alınamadı":`${unreadMessages} okunmamış mesaj`}</strong><small>Mesajlarınızı görüntüleyin</small></span><UiIcon name="chevronRight" size={18}/></Link>}
        {(openRequests>0 || data.issues.length>0) && <Link href={`/veli-talepleri?child=${selectedId}${previewQuery}`}><span className="guardianFollowIcon"><GuardianIcon name="request"/></span><span><strong>{data.issues.some(issue=>issue.startsWith("Talep"))?"Bilgi alınamadı":`${openRequests} açık görüşme`}</strong><small>Talepler ve yönetim yanıtları</small></span><UiIcon name="chevronRight" size={18}/></Link>}
        {(pendingDocuments>0 || data.issues.length>0) && <Link href={`/veli-belgeler?child=${selectedId}${previewQuery}`}><span className="guardianFollowIcon"><GuardianIcon name="document"/></span><span><strong>{data.issues.some(issue=>issue.startsWith("Belge")||issue.startsWith("Onay"))?"Bilgi alınamadı":pendingDocuments?`${pendingDocuments} belge onay bekliyor`:data.documents.some((document:any)=>document.requires_consent)?"Belge onayları güncel":"Kurallar ve bilgilendirme"}</strong><small>Güncel kurallar ve belgeler</small></span><UiIcon name="chevronRight" size={18}/></Link>}
      </section>}



      {!previewGuardian && <SatisfactionSurvey key={selectedId} id={randomUUID()} studentId={selectedId}/>}
      <SprintSupport />
    </div>
  </main>;
}
