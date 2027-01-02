import PeriodPreview from "./period-preview";
import { sprintAge } from "@/lib/sprint-age";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { updateScheduledRenewalDate } from "./actions";
import { latestPlannedMakeupDate } from "@/lib/students/compensation-message";
import CorrectionForm from "./correction-form";
import CorrectionWhatsapp from "./correction-whatsapp";
import "./duzeltme.css";

export const dynamic = "force-dynamic";

const DAYS: Record<number, string> = { 1: "Pazartesi", 2: "Salı", 3: "Çarşamba", 4: "Perşembe", 5: "Cuma", 6: "Cumartesi", 7: "Pazar" };
const normalizeIsoWeekday = (value: unknown) => Number(value) === 0 ? 7 : Number(value);
const shortTime = (value?: string | null) => String(value || "").slice(0, 5);


export default async function ManagerCorrectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const profile = await requireProfile(["owner", "admin"]);
  const { id } = await params;
  const query = await searchParams;
  const sections = ["genel-bilgiler","kurs-kaydi","odeme","yoklama","ders-hareketleri","saglik","notlar","mesajlar","islem-gecmisi","gelisim"];
  const section = query.section && sections.includes(query.section) ? "#"+query.section : "";
  const fileHref = `/ogrenciler/${id}${query.from==="registration"?"?from=registration":""}${section}`;
  const organizationId = profile.organization_id;
  const supabase = await createClient();
  if (!organizationId) notFound();

  const [studentResult, enrollmentResult, planResult, branchesResult, groupsResult, packagesResult, schedulesResult, paymentResult] = await Promise.all([
    supabase.from("students").select("*").eq("organization_id", organizationId).eq("id", id).maybeSingle(),
    supabase.from("student_enrollments").select("*").eq("organization_id", organizationId).eq("student_id", id).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("student_attendance_plans").select("*").eq("organization_id", organizationId).eq("student_id", id).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("branches").select("id,name").eq("organization_id", organizationId).eq("is_active", true).order("name"),
    supabase.from("training_groups").select("id,name,branch_id,course_type").eq("organization_id", organizationId).eq("is_active", true).order("name"),
    supabase.from("course_packages").select("id,name,lesson_count,price").eq("organization_id", organizationId).order("name"),
    supabase.from("lesson_schedules").select("id,group_id,weekday,start_time,end_time").eq("organization_id", organizationId).eq("is_active", true).order("weekday").order("start_time"),
    supabase.from("student_payments").select("id,enrollment_id,amount,currency,payment_method,payment_status,description,received_at,cash_handover_status,cancelled_at").eq("organization_id", organizationId).eq("student_id", id).order("received_at", { ascending: false }),
  ]);

  if (!studentResult.data) notFound();
  const student = studentResult.data;
  const studentAge = sprintAge(student.birth_date);
  const {data: nextEnrollment, error: nextError} = await supabase.from("student_enrollments").select("*")
    .eq("organization_id", organizationId).eq("student_id", id).eq("status", "scheduled").maybeSingle();
  if (nextError) throw new Error("Planlanmış kayıt dönemi kontrol edilemedi.");
  if (nextEnrollment && query.period !== "active") return <main className="correctionPage"><div className="correctionShell">
    <nav className="correctionTopNav"><Link href={fileHref}>← Kursiyer Dosyasına Dön</Link><Link href={`/ogrenciler/${id}/duzeltme?period=active${section?"&section="+section.slice(1):""}${query.from==="registration"?"&from=registration":""}`}>Mevcut / Eski Dönemi Düzenle</Link></nav>
    <section className="correctionHero"><div><span>YÖNETİCİ DÜZELTME · PLANLANMIŞ YENİ DÖNEM</span><h1>{student.first_name} {student.last_name}</h1><p>Kayıt yenilendi. Yeni dönem başlangıç tarihinde otomatik aktifleşir. Bu ekran yeni dönemi gösterir; eski dönemin dersleri ve ödemeleri korunur.</p></div><aside><strong>{nextEnrollment.start_date.split("-").reverse().join("/")} – {nextEnrollment.planned_end_date.split("-").reverse().join("/")}</strong><span>{nextEnrollment.total_lessons} ders · Planlandı</span></aside></section>
    {query.error ? <p role="alert" className="correctionNotice error">{query.error}</p> : null}
    {query.scheduledSaved ? <p role="status" className="correctionNotice success">Yeni dönem tarihleri kaydedildi.</p> : null}
    <form action={updateScheduledRenewalDate} className="correctionSection dfScheduled" style={{marginTop:20,display:"grid",gap:14}}>
      <input type="hidden" name="file_section" value={section.slice(1)}/><input type="hidden" name="file_origin" value={query.from==="registration"?"registration":""}/><h2>Yeni dönem başlangıcını düzelt</h2><input type="hidden" name="student_id" value={id}/><input type="hidden" name="enrollment_id" value={nextEnrollment.id}/>
      <PeriodPreview key={nextEnrollment.id+nextEnrollment.start_date} start={nextEnrollment.start_date}
        end={nextEnrollment.planned_end_date} lessons={Number(nextEnrollment.total_lessons)}
        days={(nextEnrollment.lesson_weekdays||[]).map(normalizeIsoWeekday)}
        currentEnd={enrollmentResult.data?.planned_end_date}
        today={new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}/>
      <label>Düzeltme gerekçesi <textarea name="correction_reason" required minLength={5} maxLength={500}/></label>
      <label><input type="checkbox" name="confirmed" required/>Yalnız planlanmış yeni dönemin tarihlerini düzelttiğimi onaylıyorum.</label>
      <button type="submit">Yeni Dönem Tarihini Kaydet</button>
    </form>
  </div></main>;
  const savedEnrollment = enrollmentResult.data;
  const makeups = savedEnrollment ? await supabase.from("student_compensation_lessons")
    .select("lesson_date,status").eq("organization_id", organizationId).eq("student_id", id)
    .eq("enrollment_id", savedEnrollment.id).eq("status", "planned") : null;
  const lastMakeupDate = latestPlannedMakeupDate(makeups?.data ?? []);
  const correctionResult = savedEnrollment && query.correction &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(query.correction)
    ? await supabase.from("student_activity_logs").select("new_value,performed_at")
        .eq("id", query.correction).eq("organization_id", organizationId)
        .eq("student_id", id).eq("source_id", savedEnrollment.id)
        .eq("activity_type", "manager_data_correction").maybeSingle()
    : null;
  const savedScheduleIds = correctionResult?.data?.new_value?.program?.schedule_ids;
  const hasSavedCorrection = Array.isArray(savedScheduleIds) &&
    Date.parse(correctionResult?.data?.performed_at || "") === Date.parse(savedEnrollment?.updated_at || "") &&
    savedScheduleIds.every((scheduleId) => schedulesResult.data?.some((schedule) =>
      schedule.id === scheduleId && schedule.group_id === savedEnrollment?.group_id,
    )) &&
    ![branchesResult, groupsResult, packagesResult, schedulesResult].some((result) => result.error);
  // Yönetici düzeltmesinde yalnız aktif kayıt dönemine ait ödeme hareketini göster.
  // Eski dönem ödemesinin yanlışlıkla düzenlenmesini engeller.
  const activeEnrollmentPayment = savedEnrollment
    ? (paymentResult.data || []).find((payment) => payment.enrollment_id === savedEnrollment.id) || null
    : null;
  const savedBranch = (branchesResult.data || []).find((branch) => branch.id === savedEnrollment?.branch_id);
  const savedGroup = (groupsResult.data || []).find((group) => group.id === savedEnrollment?.group_id);
  const savedPackage = (packagesResult.data || []).find((coursePackage) => coursePackage.id === savedEnrollment?.package_id);
  const selectedDays = new Set((planResult.data?.selected_weekdays || []).map(normalizeIsoWeekday));
  const savedSessions = (schedulesResult.data || [])
    .filter((schedule) =>
      schedule.group_id === savedEnrollment?.group_id &&
      (Array.isArray(savedScheduleIds)
        ? savedScheduleIds.includes(schedule.id)
        : selectedDays.has(normalizeIsoWeekday(schedule.weekday))),
    )
    .map((schedule) => `${DAYS[normalizeIsoWeekday(schedule.weekday)] || "Ders"} ${shortTime(schedule.start_time)}-${shortTime(schedule.end_time)}`);
  const savedProgramLabel = savedSessions.length ? savedSessions.join(" · ") : (savedGroup?.name || "—");

  return (
    <main className="correctionPage">
      <div className="correctionShell">
        <div className="correctionTopNav">
          <Link href={fileHref} scroll={true}>← Öğrenci Dosyasına Dön</Link>
          <Link href="/ogrenciler">Öğrenci Merkezi</Link>
        </div>

        <section className="correctionHero">
          <div className="dfInitials" aria-hidden="true">{(student.first_name?.[0]||"")+(student.last_name?.[0]||"")}</div>
          <aside><strong>{student.first_name} {student.last_name}</strong><span>{studentAge != null ? `${studentAge} yaş` : "Yaş bilgisi yok"}{student.birth_date ? ` · Doğum: ${student.birth_date}` : ""}</span><span>Aktif kayıt: {enrollmentResult.data ? "Bulundu" : "Bulunamadı"}</span></aside>
        </section>

        {query.identitySaved === "1" ? (
          <div className="correctionNotice success">
            <strong>✓ Kimlik ve iletişim bilgileri kaydedildi.</strong>
            <span>Bilgiler öğrenci kartına işlendi ve işlem geçmişine denetim kaydı eklendi.</span>
          </div>
        ) : null}

        {hasSavedCorrection && !query.error ? (
          <div id="duzeltme-sonucu" className="correctionNotice success">
            <strong role="status">✓ Düzeltme uygulandı.</strong>
            <span>Eski ve yeni değerler öğrenci işlem geçmişine kilitli denetim kaydı olarak eklendi.</span>
            <div className="savedSummary" aria-label="Kaydedilen güncel bilgiler">
              <div><small>Şube</small><b>{savedBranch?.name || "—"}</b></div><div><small>Grup / Seanslar</small><b>{savedProgramLabel}</b></div><div><small>Paket</small><b>{savedPackage?.name || "—"}</b></div><div><small>Toplam Ders</small><b>{savedEnrollment?.total_lessons ?? "—"}</b></div><div><small>Başlangıç</small><b>{savedEnrollment?.start_date || "—"}</b></div><div><small>Planlanan Bitiş</small><b>{savedEnrollment?.planned_end_date || "—"}</b></div><div><small>Ödeme Vadesi</small><b>{savedEnrollment?.payment_due_date || "—"}</b></div>
            </div>
            <CorrectionWhatsapp
              studentName={`${student.first_name || ""} ${student.last_name || ""}`.trim()}
              studentId={id}
              branchName={savedBranch?.name}
              groupName={savedGroup?.name}
              packageName={savedPackage?.name}
              totalLessons={savedEnrollment?.total_lessons}
              startDate={savedEnrollment?.start_date}
              plannedEndDate={savedEnrollment?.planned_end_date}
              paymentDueDate={savedEnrollment?.payment_due_date}
              sessions={savedSessions}
            />
          </div>
        ) : null}

        {query.error || (query.correction && !hasSavedCorrection) ? (
          <div id="duzeltme-sonucu" role="alert" className="correctionNotice error">
            {query.error || "Kaydedilen düzeltmenin bilgileri doğrulanamadı. Sayfayı yenileyip tekrar deneyin."}
          </div>
        ) : null}
        {!enrollmentResult.data ? <div className="correctionNotice error"><strong>Aktif kayıt bulunamadı.</strong><span>Paket/program düzeltmesi için öğrencinin aktif kaydı olmalıdır.</span></div> : (
          <CorrectionForm fileSection={section.slice(1)} fromRegistration={query.from==="registration"} lastMakeupDate={lastMakeupDate} makeupDateUnavailable={Boolean(makeups?.error)} student={student} enrollment={enrollmentResult.data} attendancePlan={planResult.data || null} payment={activeEnrollmentPayment} branches={branchesResult.data || []} groups={groupsResult.data || []} packages={packagesResult.data || []} schedules={schedulesResult.data || []} />
        )}
      </div>
    </main>
  );
}

