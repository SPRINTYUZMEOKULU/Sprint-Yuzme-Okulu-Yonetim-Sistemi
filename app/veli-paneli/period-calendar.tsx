import { istanbulDate } from "@/lib/enrollment/dates";
import { type GuardianContext, formatDate } from "@/lib/guardian/data";
import { attendancePresentation, enrollmentAttendance } from "@/lib/guardian/presentation";
import "./period-calendar.css";

const label = (day:string,full=false)=>new Date(day+"T12:00:00Z").toLocaleDateString("tr-TR",{timeZone:"UTC",day:"numeric",month:full?"long":"short",weekday:full?"long":"short"});
const time = (s?:string)=>s?.slice(0,5)||"";
type Slot={land?:string;day:string;hour:string;status:string;kind:string;coachNames?:string;venue?:string;venueUrl?:string;end?:string};

export function buildPeriod(data:GuardianContext,today:string){
  const e=data.enrollment;
  const rows:Slot[]=[];
  const history=enrollmentAttendance(data.attendance,e);
  const schedules=data.schedules;
  const total=Number(e?.total_lessons||data.coursePackage?.lesson_count||0);
  const cancelled=data.cancelledSlots||[];
  const makeup=data.upcomingMakeups.filter(m=>!m.enrollment_id||m.enrollment_id===e?.id);
  const failed=data.issues.some(x=>/^(Ders iptalleri|Yoklama|Ders programı|Telafi programı)/.test(x));
  const start=Date.parse(e?.start_date+"T00:00:00Z");
  const paused=e?.freeze_restart_pending;
  if(!failed && !paused && Number.isFinite(start) && schedules.length && (e.planned_end_date||total>0)){
    let count=0;
    for(let offset=0;offset<730;offset++){
      const date=new Date(start+offset*86400000);
      const day=date.toISOString().slice(0,10);
      if(e.planned_end_date && day>e.planned_end_date)break;
      if(total>0 && count>=total)break;
      if(e.freeze_start_date && day>=e.freeze_start_date && (!e.freeze_resume_date||day<e.freeze_resume_date))continue;
      for(const s of schedules){
        if(Number(s.weekday)%7!==date.getUTCDay() || (total>0 && count>=total))continue;
        count++;
        const cancel=cancelled.find(c=>c.date===day && c.scheduleId===s.id);
        if(cancel){
          const moved=makeup.find(m=>m.lesson_date===cancel.target && m.target_schedule_id===cancel.targetId);
          rows.push({day,hour:time(s.start_time),kind:"cancel",status:moved?"İptal · Telafi "+formatDate(moved.lesson_date):"İptal"});
          continue;
        }
        if(history.some(h=>h.lesson_date===day && (!h.schedule_id||h.schedule_id===s.id)))continue;
        if(makeup.some(m=>m.lesson_date===day && m.target_schedule_id===s.id))continue;
        rows.push({day,hour:time(s.start_time),end:time(s.end_time),kind:day<today?"unknown":"regular",status:day<today?"Yoklama belirsiz":"Planlandı",coachNames:s.coachNames,venue:data.branch?.name});
      }
    }
  }
  for(const h of history){
    if(!h.lesson_date)continue;
    const s=schedules.find(x=>x.id===h.schedule_id);
    rows.push({day:h.lesson_date,hour:time(s?.start_time),kind:attendancePresentation(h.status).tone,status:attendancePresentation(h.status).label});
  }
  for(const m of makeup){
    if(history.some(h=>h.lesson_date===m.lesson_date && h.schedule_id && h.schedule_id===m.target_schedule_id))continue;
    rows.push({land:m.land,day:m.lesson_date,hour:time(m.schedule?.start_time),end:time(m.schedule?.end_time),kind:"makeup",status:"Telafi",venueUrl:m.venueUrl,venue:m.venue||"Şube teyidi bekleniyor"});
  }
  rows.sort((a,b)=>(a.day+a.hour).localeCompare(b.day+b.hour));
  return {rows,total,failed,paused};
}

export default function PeriodCalendar({data,name,locationHref,makeupHref,requestHref,compact=false}:{compact?:boolean;data:GuardianContext;name:string;locationHref?:string;makeupHref?:string;requestHref?:string}){
  const now=new Date();
  const today=istanbulDate();
  const hm=now.toLocaleTimeString("en-GB",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"});
  const {rows,total,failed,paused}=buildPeriod(data,today);
  const next=rows.find(r=>["makeup","regular"].includes(r.kind)&&r.hour&&(r.day>today||r.day===today&&r.hour>=hm));
  const rights=data.enrollment?.lesson_rights;
  const left=rights?.normal+rights?.compensation;
  const e=data.enrollment;
  const student=[data.selected?.first_name,data.selected?.last_name].filter(Boolean).join(" ");
  const child=/çocuk|altyapı|alt yapı/i.test(data.coursePackage?.name||"")||Boolean(data.selected?.birth_date && data.selected.birth_date>String(Number(today.slice(0,4))-18)+today.slice(4));
  const greeting=child?(name && name.toLocaleLowerCase("tr-TR")!==student.toLocaleLowerCase("tr-TR")?name:"Değerli Velimiz"):student;
  return <div className="sprintPeriodView">
    <div className="poolIntro">{!child&&<strong>Kursiyer hesabı</strong>}
      <div className="welcomeActions"><h1>Merhaba{greeting?", "+greeting:""}</h1>
      {requestHref&&<a className="newRequestLink" href={requestHref}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 1-2Z M9 10h7m-3.5-3.5v7"/></svg>Talep</a>}</div>
      {child?<span>Öğrenci · {student} / {data.coursePackage?.name||"Çocuk grubu"}</span>:data.coursePackage?.name?<span>{[data.coursePackage.name,data.branch?.name].filter(Boolean).join(" · ")}</span>:null}</div><div className="periodWelcome"><div className="poolGlass">
      <strong>{next?.kind==="makeup"?"SIRADAKİ DERS · TELAFİ":next?"Sıradaki ders":"Ders programı"}</strong>
      {next && <><b>{label(next.day,true)}</b>{next.land&&<span style={{fontWeight:700}}>{next.land} · Kara antrenmanı</span>}<span className="spWhen">{next.hour}{next.end && " – "+next.end}</span>{next.coachNames&&<span className="nextCoach">{next.coachNames}</span>}<a href={next.kind==="makeup"?makeupHref:locationHref}>{next.venue||"Havuz konumu"} ›</a></>}{!next&&<span>{!e&&!failed&&!data.issues.some(x=>x.startsWith("Kayıt"))?"Paket tanımlanmadı":paused?"Dönem donduruldu":failed?"Program yüklenemedi":"Planlanmış yeni ders yok."}</span>}</div>
    </div>
    {!compact && <section id="ders-takvimi">
      <h2>Dönem takvimi {total>0 && "· "+total+" ders"}</h2>
      {e?.start_date && <p>{formatDate(e.start_date)}{e.planned_end_date && " – "+formatDate(e.planned_end_date)}</p>}
      {Number.isFinite(left)&&total>0&&left>=0&&left<=total&&<>
        <div className="aquaStats"><div style={{background:"conic-gradient(#00bfa8 "+(100*(total-left)/total)+"%,#e1edf5 0)"}}><b>%{Math.round(100*(total-left)/total)}</b></div><div><strong>{left} ders kaldı</strong><br/>{rights.normal} normal · {rights.compensation} telafi<br/>{total-left}/{total} hak kullanıldı</div></div>
      </>}
      {failed||paused?<p>{paused?"Dönem yeniden başlatılmayı bekliyor.":"Programın bir bölümü yüklenemedi."}</p>:<p>Planlanan tarihler güncel haftalık programa göre hesaplanır.</p>}
      {rows.filter(r=>r.kind==="makeup").map((r,i)=><div className="makeupNote" key={i}>Telafi · {label(r.day,true)} {r.hour||"Saat bekleniyor"} · {r.venue}</div>)}
      {rights?.compensation>rows.filter(r=>r.kind==="makeup").length && !failed && <p>Henüz tarih gösterilmeyen telafi hakkınız var.</p>}
      <div className="periodDays">{rows.map((r,i)=><div key={i} data-next={r===next?"yes":undefined} data-kind={r.kind}>
        <b>{label(r.day)}</b> {r.hour}<span>{r.kind==="red"?"✕ ":r.kind==="green"?"✓ ":""}{r===next&&r.kind==="regular"?"Sıradaki":r.status}</span>
      </div>)}</div>
      <aside id="telafi" className="makeupPolicy"><strong>Telafi koşulları</strong><p>Havuz kaynaklı iptaller için iki haftalık telafi döneminde toplu ders planlanır. Tarih ve saat kesinleştiğinde takviminizde “Telafi” olarak görünür. Bireysel devamsızlıkta ders hakkı kullanılır ve telafi yapılmaz.</p></aside>
      {!rows.length && <p>Ders tarihleri henüz görüntülenemiyor.</p>}
    </section>}
  </div>;
}
