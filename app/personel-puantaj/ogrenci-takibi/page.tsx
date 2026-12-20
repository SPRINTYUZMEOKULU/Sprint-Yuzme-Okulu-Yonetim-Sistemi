import {TeamButton} from "../../ekip/inbox";
import Skills, {Preview} from "./skills";
import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";
import { developmentReportFields, developmentReportTitle, developmentSections } from "@/lib/attendance/development-report";
import { formatDisplayDate } from "@/lib/dates/display";
import { approveMonthlyReview, returnMonthlyReview, submitMonthlyReview } from "./actions";
import { activeCoach, attendanceStatusLabels, listCoachAttendance, monthRange, reviewRoles, todayMonth, trackingPath, validMonth } from "./data";
import "../personel-puantaj.css";
import "./tracking.css";

type ReviewRow = {
  id: string;
  student_id: string;
  body: string;
  approved_at: string | null;
  revision: number;
  return_reason: string | null;
  students: { first_name: string; last_name: string | null; is_deleted: boolean } | null;
  author: { full_name: string | null } | null;
};

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  submittedWithoutNotification: "Değerlendirme onay listesine kaydedildi. Yönetici bildirimi oluşturulamadı.",
  returned: "Değerlendirme düzeltme için eğitmene gönderildi.",
  returnedWithoutNotification: "Değerlendirme iade edildi. Eğitmen bildirimi oluşturulamadı.",
  changed: "Değerlendirmenin durumu değişti. Güncel raporu açıp tekrar kontrol edin.",
  submitted: "Değerlendirme yönetici onayı bekliyor.",
  published: "Değerlendirme veli panelinde yayımlandı.",
  publishedWithoutNotification: "Değerlendirme yayımlandı. Veli bildirimi için yeniden deneyebilirsiniz.",
  forbidden: "Bu kursiyer için değerlendirme yetkisi doğrulanamadı.",
  invalid: "Ay, öğrenci ve değerlendirme alanlarını kontrol edin.",
  error: "İşlem tamamlanamadı. Tekrar deneyin.",
};

export default async function TrackingPage({ searchParams }: {
  searchParams: Promise<{ month?: string; status?: string; pending?: string; review?: string }>;
}) {
  const profile = await requireProfile([...reviewRoles]);
  const org = profile.organization_id;
  const { month: selected, status, pending, review: focusedReview } = await searchParams;
  const month = validMonth(selected) ? selected : todayMonth();
  const coach = profile.base_role === "coach";
  if (!org || !profile.is_active || (!coach && !["owner", "admin"].includes(profile.base_role))) {
    return <main className="ppPage"><p>Bu ekran için yetkiniz bulunmuyor.</p><Link href="/personel-puantaj">Panele dön</Link></main>;
  }

  const db = attendanceOperationsDb();
  const staff = coach ? await activeCoach(db, org, profile.id) : null;
  if (coach && !staff) return <main className="ppPage"><p>Aktif eğitmen hesabı bulunamadı.</p><Link href="/personel-puantaj">Panele dön</Link></main>;
  const reviews = db.from("coach_monthly_reviews")
    .select("id, student_id, body, approved_at, revision, return_reason, students(first_name,last_name,is_deleted), author:profiles!coach_monthly_reviews_author_id_fkey(full_name)")
    .eq("organization_id", org).eq("review_month", `${month}-01`);
  if (coach) reviews.eq("author_id", profile.id);

  const [reviewResult, attendance, queue] = await Promise.all([
    reviews.order("approved_at", { ascending: true, nullsFirst: true }).order("submitted_at", { ascending: false }).returns<ReviewRow[]>(),
    staff ? listCoachAttendance(db, org, profile.id, staff.id, month) : [],
    coach ? null : db.rpc("list_missing_coach_monthly_reviews", { p_organization_id: org, p_review_month: monthRange(month).start }),
  ]);
  if (reviewResult.error || queue?.error) throw reviewResult.error || queue?.error;
  const missingReviews = (queue?.data ?? []) as Array<{ coach_id: string; student_id: string; coach_name: string; student_name: string }>;
  const history = new Map<string, typeof attendance>();
  for (const row of attendance) {
    const records = history.get(row.student_id) ?? [];
    records.push(row);
    history.set(row.student_id, records);
  }

  const studentIds = [...history.keys()];
  const roster = new Map<string, { name: string; level: string | null }>();
  const latest = new Map<string, { body: string; created_at: string }>();
  for (let start = 0; start < studentIds.length; start += 150) {
    const ids = studentIds.slice(start, start + 150);
    const [students, notes] = await Promise.all([
      db.from("students").select("id, first_name, last_name, swimming_level").eq("organization_id", org).eq("is_deleted", false).in("id", ids),
      db.from("student_notes").select("student_id,body,created_at").eq("organization_id", org).eq("author_id", profile.id)
        .eq("note_type", "coach").eq("is_guardian_visible", true).in("student_id", ids)
        .or(`target.eq.${developmentReportTitle},target.like.Aylık gelişim raporu*`)
        .order("created_at", { ascending: false }).order("id"),
    ]);
    if (students.error || notes.error) throw students.error || notes.error;
    for (const note of notes.data ?? []) if (!latest.has(note.student_id)) latest.set(note.student_id, note);
    for (const student of students.data) roster.set(student.id, { name: `${student.first_name} ${student.last_name || ""}`.trim(), level: student.swimming_level });
  }
  const archive=new Map<string,Array<{body:string;review_month:string}>>();
  if(coach&&studentIds.length){
    for(let n=0;n<studentIds.length;n+=150){
     const previous=await db.from("coach_monthly_reviews").select("student_id,body,review_month").eq("organization_id",org).eq("author_id",profile.id).in("student_id",studentIds.slice(n,n+150)).lt("review_month",month+"-01").not("approved_at","is",null).order("review_month",{ascending:false}).limit(900);
     if(previous.error)throw previous.error;
     for(const r of previous.data??[]){const rows=archive.get(r.student_id)||[]; if(rows.length<6)rows.push(r);archive.set(r.student_id,rows)}
    }
  }
  const byStudent = new Map(reviewResult.data.map((review) => [review.student_id, review]));
  const students = [...roster].sort((a, b) => a[1].name.localeCompare(b[1].name, "tr"));
  const missing = students.filter(([id]) => !byStudent.has(id) && history.get(id)?.some((row) => row.status === "present"));
  const visible = pending === "1" ? missing : students;
  const availableReviews = reviewResult.data.flatMap((review) =>
    review.students && !review.students.is_deleted ? [{ ...review, student: review.students }] : []);
  const approved=availableReviews.filter(r=>!!r.approved_at).length;
  const total=availableReviews.length+(coach?missing.length:missingReviews.length);
  const waiting = availableReviews.filter((review) => !review.approved_at && !review.return_reason).length;
  const returned = availableReviews.filter((review) => review.return_reason).length;

  return (
    <main className="ppPage">
      <section className="ppShell ppTracking">
        <header className="ppHeader">
          <h1>{coach ? "Öğrenci Takibi" : "Aylık Değerlendirme Onayları"}</h1>
          <Link className="ppBack" href="/personel-puantaj">Personel paneline dön</Link>
        </header>
        <form className="ppDateTools" action={trackingPath}>
          <label>Dönem <input type="month" name="month" defaultValue={month} max={todayMonth()} required /></label>
          <button type="submit">Göster</button>
        </form>
        {status && Object.hasOwn(messages, status) ? <p className="ppTrackNotice" role="status">{messages[status]}</p> : null}
        <div className="cv3"><section><div className="cvRow"><b>{month} · Onaylanan raporlar</b><strong>{approved} / {total}</strong></div><progress value={approved} max={total||1}/></section></div>
        <section className="ppTrackSummary" aria-label="Dönem özeti">
          {coach ? <>
            <Link href={`?month=${month}`}>{students.length} kursiyer</Link>
            <Link href={`?month=${month}&pending=1`}>{missing.length} değerlendirme eksik</Link>
          </> : null}
          <span>{waiting} onay bekliyor</span>
          {returned ? <span>{returned} düzeltme bekliyor</span> : null}
          {!coach ? <span>{missingReviews.length} değerlendirme eksik</span> : null}
        </section>
        {coach ? (
          <div className="ppTrackList">
            <p>Ders geçmişi, size bağlı veya hesabınızla kaydedilmiş yoklamalardan oluşturulur.</p>
            {visible.map(([id, { name, level }]) => {
              const records = history.get(id) ?? [];
              const attended = new Set(records.filter((row) => row.status === "present").map((row) => `${row.lesson_date}:${row.schedule_id || row.id}`)).size;
              const review = byStudent.get(id);
              const lastReport = latest.get(id);
              const past=archive.get(id)||[];
              const measure=(body?:string)=>Number(body?.match(/Kesintisiz yüzme · (\d+) m/)?.[1]||0);
              const previous=measure(past[0]?.body),current=measure(review?.body);
              const fields = review?.return_reason ? developmentReportFields(review.body) : null;
              const statusLabel = review?.approved_at ? "Yayımlandı" : review?.return_reason ? "Düzeltme bekliyor" :
                review ? "Onay bekliyor" : attended ? "Değerlendirme eksik" : "Katılım kaydı yok";
              return (
                <details key={id} id={review ? `review-${review.id}` : undefined} open={Boolean(review && focusedReview === review.id)}>
                  <summary><strong>{name}</strong><span>{level?.trim() || "Seviye atanmamış"} · {attended} katılım · {statusLabel}</span></summary>
                  <TeamButton name={name} when={month+" · Gelişim dosyası"}/>
                  <div className="cv3">{past.length>0&&<section><b>Gelişim geçmişi</b>
                  {current>0&&previous>0&&<div><b>Kesintisiz yüzme</b><p>{past[0].review_month.slice(0,7)} · {previous} m</p><progress max={Math.max(previous,current)} value={previous}/><p>{month} · {current} m</p><progress max={Math.max(previous,current)} value={current}/></div>}
                  {past.map(row=><details key={row.review_month}><summary>{row.review_month.slice(0,7)} · Onaylı karne</summary><p className="ppReviewBody">{row.body}</p></details>)}</section>}</div>
                  <details><summary>Yoklama geçmişi · {records.length} kayıt</summary><ul>{records.map((row) => <li key={row.id}>{formatDisplayDate(row.lesson_date)} · {attendanceStatusLabels[row.status] ?? "Kayıtlı"}</li>)}</ul></details>
                  {!past.length && lastReport && !review?.approved_at ? <details>
                    <summary>Son yayımladığım rapor · {formatDisplayDate(lastReport.created_at.slice(0, 10))}</summary>
                    <p className="ppReviewBody">{lastReport.body}</p>
                  </details> : null}
                  {review?.return_reason ? <p className="ppReviewReturn"><strong>İade gerekçesi</strong><br />{review.return_reason}</p> : null}
                  {review && !review.return_reason ? <p className="ppReviewBody">{review.body}</p> : attended ? (
                    <form className="ppReviewForm" action={submitMonthlyReview}>
                      <input type="hidden" name="studentId" value={id} /><input type="hidden" name="month" value={month} />
                      {fields && review ? <input type="hidden" name="revision" value={review.revision} /> : null}
                      <Skills level={level||""}/>
                      {developmentSections.map(({ key, label }) => <label key={key}>{label}<textarea name={key} defaultValue={fields?.[key]} maxLength={900} required /></label>)}
                      <Preview name={name} month={month}/>
                      <button type="submit" className="ppPrimary">{fields ? "Düzenlenmiş raporu gönder" : "Yönetici onayına gönder"}</button>
                    </form>
                  ) : null}
                </details>
              );
            })}
            {!visible.length ? <p>{pending === "1" ? "Eksik değerlendirme bulunmuyor." : "Bu dönemde eğitmen hesabınıza bağlı yoklama bulunmuyor."}</p> : null}
          </div>
        ) : (
          <div className="ppTrackList">
            {missingReviews.length ? <details>
              <summary><strong>Eksik değerlendirmeler</strong><span>{missingReviews.length} eğitmen ve kursiyer eşleşmesi</span></summary>
              <ul>{missingReviews.map((item) => <li key={`${item.coach_id}:${item.student_id}`}>{item.coach_name} · {item.student_name}</li>)}</ul>
            </details> : null}
            {availableReviews.map((review) => (
              <details key={review.id} id={`review-${review.id}`} open={focusedReview === review.id}>
                <summary><strong>{review.student.first_name} {review.student.last_name}</strong><span>{review.author?.full_name || "Eğitmen"} · {review.approved_at ? "Yayımlandı" : review.return_reason ? "Düzeltme bekliyor" : "Onay bekliyor"}</span></summary>
                <p className="ppReviewBody">{review.body}</p>
                {review.return_reason ? <p className="ppReviewReturn"><strong>İade gerekçesi</strong><br />{review.return_reason}</p> : (
                  <form action={approveMonthlyReview}>
                    <input type="hidden" name="reviewId" value={review.id} /><input type="hidden" name="month" value={month} />
                    <input type="hidden" name="revision" value={review.revision} />
                    <button type="submit" className="ppPrimary">{review.approved_at ? "Veli bildirimini yeniden dene" : "Onayla ve veli panelinde yayımla"}</button>
                  </form>
                )}
                {!review.approved_at ? <form className="ppReviewForm" action={returnMonthlyReview}>
                  <input type="hidden" name="reviewId" value={review.id} /><input type="hidden" name="month" value={month} />
                  <input type="hidden" name="revision" value={review.revision} />
                  {review.return_reason ? <input type="hidden" name="reason" value={review.return_reason} /> :
                    <label>İade gerekçesi<textarea name="reason" maxLength={600} required /></label>}
                  <button type="submit" className="ppBack">{review.return_reason ? "Eğitmen bildirimini yeniden dene" : "Düzeltmeye gönder"}</button>
                </form> : null}
              </details>
            ))}
            {!availableReviews.length ? <p>Bu döneme ait değerlendirme bulunmuyor.</p> : null}
          </div>
        )}
      </section>
    </main>
  );
}
