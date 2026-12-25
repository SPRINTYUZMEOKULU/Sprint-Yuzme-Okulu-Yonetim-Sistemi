import { makeupState, istanbulTime } from "@/lib/guardian/portal-sessions";
import { istanbulDate } from "@/lib/enrollment/dates";
import GuardianSectionHeading from "@/app/veli-paneli/section-heading";
import HistoryPagination from "@/app/veli-paneli/history-pagination";
import {loadGuardianPage} from "@/lib/guardian/page-context";
import { attendancePresentation } from "@/lib/guardian/presentation";
import { formatDate, weekdayLabel } from "@/lib/guardian/data";
import { EmptyGuardian, GuardianHeader, StatusPill } from "@/app/veli-paneli/guardian-ui";
import "@/app/veli-paneli/veli.css";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }:{searchParams:Promise<{child?:string;previewGuardian?:string;page?:string}>}){
 const query=await searchParams; const {profile,data,previewGuardian}=await loadGuardianPage(query,"attendance");
 const today=istanbulDate(),hm=istanbulTime();
 const count=data.attendance.length, yes=data.attendance.filter(x=>["present","compensation"].includes(x.status)).length,no=data.attendance.filter(x=>x.status==="absent").length;
 return <main className="guardianShell"><GuardianHeader previewGuardian={previewGuardian} name={profile.full_name||"Değerli Velimiz"} issues={data.issues} students={data.students} selectedId={data.selected?.id}/><div className="guardianContent vAttendance"><h1>Yoklama</h1>{count>0&&<section className="vCard vSummary"><div style={{background:"conic-gradient(#0ebca0 "+yes/count*100+"%,#e53354 0 "+(yes+no)/count*100+"%,#ffbf58 0)"}}><b>{yes}/{count}</b></div><div><h2>{data.historyHasNext||data.historyPage>1?"Bu sayfadaki kayıtlar":"Yoklama özeti"}</h2><div className="vLine">Katıldı<b>{yes}</b></div><div className="vLine">Katılmadı<b>{no}</b></div>{count>yes+no&&<div className="vLine">Diğer<b>{count-yes-no}</b></div>}</div></section>}{!data.selected?<EmptyGuardian title="Öğrenci bulunamadı" text="Öğrenci bağlantısı tamamlandığında ders kayıtları burada görünecek."/>:<>{data.enrollment && <div className="sprintPeriod portalPeriod" role="group" aria-label="Kayıt dönemi"><span>Başlangıç <strong>{data.enrollment.start_date ? formatDate(data.enrollment.start_date) : "Belirlenmedi"}</strong></span><span>Planlanan bitiş <strong>{data.enrollment.planned_end_date ? formatDate(data.enrollment.planned_end_date) : "Belirlenmedi"}</strong></span></div>}<section className="guardianCard"><div className="guardianCardHeader"><h2>Haftalık Program</h2><span>Seviye · {data.selected.swimming_level?.trim() || "Atanmadı"}</span></div>{data.enrollment?.freeze_start_date && <p className="guardianSectionLead">Dondurma başlangıcı {formatDate(data.enrollment.freeze_start_date)} · {data.enrollment.freeze_restart_pending ? "Planlanan dönüş" : "Yeniden başlama"} {formatDate(data.enrollment.freeze_resume_date)}{data.enrollment.freeze_restart_pending ? " · Yönetici kaydı yeniden başlatır" : ""}</p>}{data.schedules.length ? <ul className="lessonWeek">{data.schedules.map((lesson:any) =>
  <li key={lesson.id}><strong>{weekdayLabel(Number(lesson.weekday))}</strong><span>{String(lesson.start_time).slice(0,5)} – {String(lesson.end_time).slice(0,5)}</span></li>)}</ul>
  : <p className="lessonEmpty">{data.issues.some(issue => issue.startsWith("Ders programı") || issue.startsWith("Grup") || issue.startsWith("Kayıt")) ? "Ders programı yüklenemedi." : "Henüz ders programı tanımlanmadı."}</p>}</section>
  <section className="guardianCard" style={{marginTop:18}}>
    <div className="guardianCardHeader"><h2>Açık telafiler</h2></div>
    {data.upcomingMakeups.length ? <ul className="lessonWeek">{data.upcomingMakeups.map(lesson =>
      <li key={lesson.id}>
        <strong><time dateTime={lesson.lesson_date}>{formatDate(lesson.lesson_date)}</time></strong>
        <span>{lesson.schedule?.start_time && lesson.schedule?.end_time
          ? `${lesson.schedule.start_time.slice(0,5)} – ${lesson.schedule.end_time.slice(0,5)}`
          : "Seans saati doğrulanamadı"}</span>
        <small>{makeupState(lesson.lesson_date,lesson.schedule?.end_time,"planned",today,hm)==="pending"?"Yoklama onayı bekleniyor":"Planlandı"}</small>
      </li>)}</ul> : <p className="lessonEmpty">{data.issues.some(issue=>issue.startsWith("Telafi programı")) ? "Telafi programı yüklenemedi." : "Planlanan telafi dersi bulunmuyor."}</p>}
  </section>
  <section className="guardianCard" style={{marginTop:18}}><div className="guardianCardHeader"><h2>Son dersler</h2></div>{data.attendance.length > 0 && <ul className="lessonHistory">{data.attendance.map((record:any) => {
  const status = attendancePresentation(record.status);
  return <li key={record.id}><div><time dateTime={record.lesson_date}>{formatDate(record.lesson_date)}</time><StatusPill tone={status.tone}>{status.tone==="red"?"✕ ":status.tone==="green"?"✓ ":""}{status.label}</StatusPill></div>
    {record.coach_note && <p><strong>Eğitmen notu</strong> {record.coach_note}</p>}</li>;
 })}</ul>}<HistoryPagination path="/veli-devam" page={data.historyPage||1} hasNext={data.historyHasNext||false} child={data.selected.id} previewGuardian={previewGuardian}/>{!data.attendance.length?<p className="lessonEmpty">{data.issues.some(issue => issue.startsWith("Yoklama")) ? "Yoklama kayıtları yüklenemedi." : "Bu sayfada henüz yoklama kaydı yok."}</p>:null}</section><a href={`/veli-paneli?view=telafi&child=${data.selected.id}${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>Telafi koşullarını incele ›</a></>}</div></main>
}
