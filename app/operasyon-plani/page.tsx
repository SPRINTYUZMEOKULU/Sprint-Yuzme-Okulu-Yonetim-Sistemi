import "./session-assignment.css";
import "./daily-plan.css";
import { cleanStaffName } from "@/lib/personnel/display";
import { formatDisplayDate } from "@/lib/dates/display";
import Link from "next/link";
import { revalidatePath } from "next/cache";

import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { filterEffectivelyActiveSchedules } from "@/lib/schedules/effective";

import { Icons } from "@/app/components/dashboard-icons";
import UstGezinme from "@/app/components/UstGezinme";
import OperationStudentManager, {
  type OperationStudentRow,
} from "./operation-student-manager";
import StudentAssignmentSelect from "./student-assignment-select";
import SessionAssignmentForm from "./session-assignment-form";
import { attendanceRoster } from "@/lib/attendance/roster";
import { isLessonDate, loadPersonnelSessions } from "@/lib/personnel/sessions";
import SessionRosterPrintButton from "./session-roster-print-button";

export const dynamic = "force-dynamic";

/* =========================================================
   SABİTLER
========================================================= */

const GUNLER: Record<number, string> = {
  1: "Pazartesi",
  2: "Salı",
  3: "Çarşamba",
  4: "Perşembe",
  5: "Cuma",
  6: "Cumartesi",
  7: "Pazar",
};

type SearchParams = {
  yoklama?: string;
  tarih?: string;
  atama?: string;
  personel?: string;
  seans?: string;
  sube?: string;
  saat?: string;
  egitmen?: string;
  grup?: string;
  seviye?: string;
  yas?: string;
  gorunum?: string;
  kapsam?: string;
};

/* =========================================================
   YARDIMCI FONKSİYONLAR
========================================================= */

function bugunIstanbul() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function gunNo(tarih: string) {
  const d = new Date(`${tarih}T12:00:00+03:00`);

  const jsDay = d.getDay();

  return jsDay === 0 ? 7 : jsDay;
}

function dateForWeekday(baseDate: string, targetWeekday: number) {
  const base = new Date(`${baseDate}T12:00:00+03:00`);
  const baseWeekday = gunNo(baseDate);
  const mondayOffset = 1 - baseWeekday;
  const targetOffset = targetWeekday - 1;
  const result = new Date(base);
  result.setDate(base.getDate() + mondayOffset + targetOffset);

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(result);
}

function displayWeekday(value: number) {
  return Number(value) === 0 ? 7 : Number(value);
}

function enrollmentWeekday(value: number) {
  // student_enrollments.lesson_weekdays Postgres DOW kullanır: Pazar=0.
  // Operasyon ekranında Pazar 7 olarak gösterildiği için yalnız bu noktada normalize edilir.
  return Number(value) === 7 ? 0 : Number(value);
}

function enrollmentIncludesScheduleDay(enrollment: any, scheduleWeekday: number) {
  const days = Array.isArray(enrollment?.lesson_weekdays)
    ? enrollment.lesson_weekdays.map(Number)
    : [];

  // Eski kayıtlarda lesson_weekdays boş olabilir. Geriye dönük uyumluluk için
  // bu kayıtlar grup programını kullanmaya devam eder.
  if (!days.length) return true;

  return days.includes(enrollmentWeekday(scheduleWeekday));
}

function enrollmentDaysText(enrollment: any) {
  const rawDays: number[] = Array.isArray(enrollment?.lesson_weekdays)
    ? enrollment.lesson_weekdays.map((day: unknown) => Number(day))
    : [];
  const days: number[] = Array.from(new Set<number>(rawDays));

  if (!days.length) return "Grup programı";

  const uiDays: number[] = days
    .map((day) => (day === 0 ? 7 : day))
    .sort((a, b) => a - b);

  return `${uiDays.length} gün · ${uiDays
    .map((day) => GUNLER[day] || "Ders")
    .join(" + ")}`;
}

function ageOnDate(birthDate?: string | null, referenceDate?: string | null) {
  if (!birthDate) return null;

  const birth = new Date(`${birthDate.slice(0, 10)}T12:00:00+03:00`);
  const ref = referenceDate
    ? new Date(`${referenceDate.slice(0, 10)}T12:00:00+03:00`)
    : new Date();

  if (Number.isNaN(birth.getTime()) || Number.isNaN(ref.getTime())) return null;

  let age = ref.getFullYear() - birth.getFullYear();
  const monthDiff = ref.getMonth() - birth.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < birth.getDate())) {
    age -= 1;
  }

  return age >= 0 ? age : null;
}

function ageMatchesFilter(age: number | null, filter?: string) {
  if (!filter) return true;
  if (age === null) return false;

  if (filter === "3-5") return age >= 3 && age <= 5;
  if (filter === "6-8") return age >= 6 && age <= 8;
  if (filter === "9-11") return age >= 9 && age <= 11;
  if (filter === "12-14") return age >= 12 && age <= 14;
  if (filter === "15+") return age >= 15;

  return true;
}

function saatGoster(value?: string | null) {
  if (!value) return "—";

  return value.slice(0, 5);
}

function adSoyad(student: any) {
  return `${student?.first_name || ""} ${student?.last_name || ""}`.trim();
}

function initials(name?: string | null) {
  const clean = (name || "Eğitmen").trim();

  const parts = clean.split(/\s+/);

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

type CoachNames = {
  groupCoachName: string | null;
  sessionCoachName: string | null;
  backupCoachName: string | null;
};

function CoachLabels({ groupCoachName, sessionCoachName, backupCoachName }: CoachNames) {
  return (
    <span style={coachLabelsStyle}>
      <span>
        {sessionCoachName || groupCoachName
          ? <>Ana eğitmen <strong>{sessionCoachName || groupCoachName}</strong></>
          : <strong className="opUnassignedCoach">Ana eğitmen eksik</strong>}
      </span>
      {backupCoachName && (
        <span>Yedek eğitmen: <strong>{backupCoachName}</strong></span>
      )}
    </span>
  );
}

async function kulvarKaydet(formData: FormData) {
  "use server";
  const profile = await requireProfile(["owner", "admin"]);
  const organizationId = profile.organization_id;
  if (!organizationId) throw new Error("Organizasyon bulunamadı.");
  const scheduleId = String(formData.get("schedule_id") || "");
  const laneLabel = String(formData.get("lane_label") || "").trim();
  if (!scheduleId || laneLabel.length > 80) throw new Error("Kulvar bilgisi geçersiz.");
  const supabase = await createClient();
  const { data: schedule, error: scheduleError } = await supabase
    .from("lesson_schedules")
    .select("id,branch_id")
    .eq("id", scheduleId)
    .eq("organization_id", organizationId)
    .single();
  if (scheduleError || !schedule) throw new Error("Seans bulunamadı.");
  const { data: existing, error: readError } = await supabase
    .from("lesson_shared_session_preferences")
    .select("mode")
    .eq("organization_id", organizationId)
    .eq("schedule_id", scheduleId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  const { error } = await supabase.from("lesson_shared_session_preferences").upsert({
    organization_id: organizationId,
    schedule_id: scheduleId,
    mode: existing?.mode || "auto",
    lane_label: laneLabel || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "organization_id,schedule_id" });
  if (error) throw new Error("Kulvar kaydedilemedi: " + error.message);
  revalidatePath("/operasyon-plani");
}

/* =========================================================
   PERSONEL ATAMA
========================================================= */

async function personelAta(formData: FormData) {
  "use server";

  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
  ]);

  const organizationId = profile.organization_id;

  if (!organizationId) {
    throw new Error("Organizasyon bilgisi bulunamadı.");
  }

  const scheduleId = String(
    formData.get("schedule_id") || ""
  );

  const coachId = String(
    formData.get("coach_id") || ""
  );

  const assignmentRole = String(
    formData.get("assignment_role") || "coach"
  );

  if (!["coach", "backup"].includes(assignmentRole)) {
    throw new Error("Eğitmen rolü geçersiz.");
  }

  if (!scheduleId || !coachId) {
    throw new Error(
      "Ders seansı ve eğitmen seçilmelidir."
    );
  }

  const supabase = await createClient();

  const { error } = await supabase.rpc("set_session_coach", {
    p_schedule_id: scheduleId,
    p_coach_id: coachId,
    p_assignment_role: assignmentRole,
  });

  if (error) {
    throw new Error(`Personel atanamadı: ${error.message}`);
  }

  revalidatePath("/gruplar");
  revalidatePath("/personel-puantaj");
  revalidatePath("/operasyon-plani");
  revalidatePath("/yoklama");
  revalidatePath("/");
}

async function saveFocusedAssignment(_: { error?: string; saved?: boolean }, formData: FormData) {
  "use server";
  try {
    await personelAta(formData);
    return { saved: true };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Atama kaydedilemedi. Tekrar deneyin." };
  }
}

async function loadAssignmentRoster(db: Awaited<ReturnType<typeof createClient>>, organizationId: string,
  session: Awaited<ReturnType<typeof loadPersonnelSessions>>[number], date: string, daily = false) {
  const [memberships, enrollments, assignments, makeups, attendance, cancellations] = await Promise.all([
    db.from("student_group_memberships").select("student_id,group_id,is_active")
      .eq("organization_id", organizationId).eq("group_id", session.group_id).eq("is_active", true),
    db.from("student_enrollments").select("id,student_id,group_id,status,start_date,planned_end_date,lesson_weekdays,created_at,updated_at,start_confirmation_required,actual_started_at,freeze_start_date,freeze_resume_date,freeze_restart_pending")
      .eq("organization_id", organizationId).eq("group_id", session.group_id).in("status", ["active", "scheduled"]),
    db.from("lesson_student_assignments").select("schedule_id,student_id,coach_id")
      .eq("organization_id", organizationId).eq("group_id", session.group_id).eq("is_active", true)
      .or(`schedule_id.eq.${session.id},schedule_id.is.null`),
    daily ? db.from("student_compensation_lessons").select("student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status")
      .eq("organization_id", organizationId).eq("target_group_id", session.group_id).eq("lesson_date", date)
      .in("status", ["planned", "completed"]).or(`target_schedule_id.eq.${session.id},target_schedule_id.is.null`)
      : Promise.resolve({ data: [], error: null }),
    daily ? db.from("attendance_records").select("student_id,status")
      .eq("organization_id", organizationId).eq("schedule_id", session.id).eq("lesson_date", date)
      : Promise.resolve({ data: [], error: null }),
    daily ? db.from("student_activity_logs").select("student_id")
      .eq("organization_id", organizationId).eq("activity_type", "lesson_cancellation_compensation")
      .eq("source_id", session.id).eq("old_value->>cancelled_lesson_date", date)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (memberships.error || enrollments.error || assignments.error || makeups.error || attendance.error || cancellations.error) return null;
  const statuses = new Map((attendance.data || []).map((row) => [row.student_id, row.status]));
  const ids = [...new Set([
    ...(session.makeup_date ? [] : memberships.data || []).map((row) => row.student_id),
    ...(makeups.data || []).map((row) => row.student_id),
    ...statuses.keys(),
  ])];
  if (!ids.length) return [];
  const students = await db.from("students").select("id,first_name,last_name,student_number,status,swimming_level")
    .eq("organization_id", organizationId).eq("is_deleted", false).in("id", ids);
  if (students.error) return null;
  const currentEnrollmentIds = new Set((enrollments.data || []).map((row) => row.id));
  const sourceIds = [...new Set((makeups.data || []).map((row) => row.enrollment_id).filter((id) => id && !currentEnrollmentIds.has(id)))];
  const sources = sourceIds.length ? await db.from("student_enrollments").select("id,student_id,group_id,status,start_date,start_confirmation_required,actual_started_at,freeze_start_date,freeze_resume_date,freeze_restart_pending")
    .eq("organization_id", organizationId).in("id", sourceIds) : { data: [], error: null };
  if (sources.error) return null;
  const roster = attendanceRoster({
    students: students.data || [],
    enrollments: [...(sources.data || []), ...(enrollments.data || [])],
    memberships: session.makeup_date ? [] : memberships.data || [],
    compensationLessons: makeups.data || [],
  }, session.group_id, session.id, date, gunNo(date));
  const cancelledIds = new Set((cancellations.data || []).map((row) => row.student_id));
  const rosterIds = new Set(roster.students.filter((student) => !cancelledIds.has(student.id)).map((student) => student.id));
  const memberIds = new Set((memberships.data || []).map((member) => member.student_id));
  const frozenIds = new Set((enrollments.data || []).filter((enrollment) =>
    enrollment.freeze_start_date && date >= enrollment.freeze_start_date &&
    (enrollment.freeze_restart_pending || (enrollment.freeze_resume_date && date < enrollment.freeze_resume_date)) &&
    enrollmentIncludesScheduleDay(enrollment, gunNo(date))
  ).map((enrollment) => enrollment.student_id));
  const registrationState = (student: { id: string; status: string }) =>
    student.status === "passive" ? "Pasif" : frozenIds.has(student.id) ? "Donduruldu" : null;
  return (students.data || []).filter((student) => rosterIds.has(student.id) || statuses.has(student.id) ||
      (daily && !session.makeup_date && memberIds.has(student.id) && registrationState(student)))
    .sort((a, b) => adSoyad(a).localeCompare(adSoyad(b), "tr")).map((student) => {
    const rows = (assignments.data || []).filter((row) => row.student_id === student.id);
    const own = rows.find((row) => row.schedule_id === session.id);
    const group = rows.find((row) => !row.schedule_id);
    return { ...student, ownCoachId: own?.coach_id || "", groupCoachId: group?.coach_id || "",
      attendanceStatus: statuses.get(student.id), makeup: roster.compensationIds.has(student.id),
      registrationState: registrationState(student), expected: rosterIds.has(student.id) && !registrationState(student) };
  });
}

const attendanceLabels: Record<string, string> = { present: "Geldi", compensation: "Geldi · Telafi", absent: "Gelmedi", excused: "İzinli" };

async function DailyPlan({ organizationId, date, branchId, onlyPresent }: { organizationId: string; date: string; branchId?: string; onlyPresent: boolean }) {
  const db = await createClient();
  const [sessionsResult, branches, profiles, staff] = await Promise.all([
    loadPersonnelSessions(db, organizationId, date).catch(() => null),
    db.from("branches").select("id,name,short_name").eq("organization_id", organizationId).eq("is_active", true).order("name"),
    db.from("profiles").select("id,full_name").eq("organization_id", organizationId),
    db.from("staff").select("id,first_name,last_name,auth_user_id").eq("organization_id", organizationId).eq("is_active", true),
  ]);
  const sessions = (sessionsResult || []).filter((session) => !branchId || session.branch_id === branchId)
    .sort((a, b) => a.start_time.localeCompare(b.start_time) || a.group.name.localeCompare(b.group.name, "tr"));
  const coachNames = new Map<string, string>((profiles.data || []).filter((coach) => coach.full_name).map((coach) => [coach.id, coach.full_name]));
  for (const person of staff.data || []) {
    const name = [person.first_name, person.last_name].map(cleanStaffName).filter(Boolean).join(" ");
    if (name) coachNames.set(person.id, name);
    if (name && person.auth_user_id && !coachNames.has(person.auth_user_id)) coachNames.set(person.auth_user_id, name);
  }
  const resolveCoach = (id: string) => coachNames.get(id) || "Eğitmen bilgisi eksik";
  const cards = await Promise.all(sessions.map(async (session) => ({
    session, students: await loadAssignmentRoster(db, organizationId, session, date, true),
  })));
  const hasError = sessionsResult === null || Boolean(branches.error || profiles.error || staff.error);
  return <>
    <UstGezinme />
    <main className="opDay">
      <header className="opDayHeader">
        <div><h1>Günlük Gruplar</h1><p>{GUNLER[gunNo(date)]} · {formatDisplayDate(date)}</p></div>
        <nav aria-label="Plan görünümleri">
          <Link href={`/operasyon-plani?kapsam=gun&tarih=${date}`}>Operasyon Planı</Link>
          <Link href={`/operasyon-plani?kapsam=tumu&tarih=${date}`}>Öğrenci yönetimi</Link>
        </nav>
      </header>
      <form className="opDayFilters" action="/operasyon-plani">
        <input type="hidden" name="kapsam" value="gruplar" />
        <label>Ders tarihi<input required name="tarih" type="date" defaultValue={date} /></label>
        <label>Şube<select name="sube" defaultValue={branchId || ""}>
          <option value="">Tüm şubeler</option>
          {(branches.data || []).map((branch) => <option key={branch.id} value={branch.id}>{branch.short_name || branch.name}</option>)}
        </select></label>
        <label>Öğrenciler<select name="yoklama" defaultValue={onlyPresent ? "gelen" : ""}>
          <option value="">Tüm öğrenciler</option>
          <option value="gelen">Sadece gelenler</option>
        </select></label>
        <button type="submit">Planı göster</button>
      </form>
      {hasError && <p role="alert">Planın bazı bilgileri yüklenemedi. Sayfayı yenileyip tekrar deneyin.</p>}
      {!hasError && !cards.length && <p className="opDayEmpty">Bu tarih ve şube için planlanan ders yok.</p>}
      <div className="opDayGrid">
        {cards.map(({ session, students }) => {
          const coaches = [...session.coaches].filter(([, role]) => role === "coach").map(([id]) => resolveCoach(id));
          const mainCoach = [...new Set(coaches)].join(", ");
          const groupName = String(session.group.name).split(" · ").filter((part) =>
            part !== session.branch.name && part !== session.branch.short_name && !/^\d{2}:\d{2}$/.test(part)).join(" · ");
          const presentStudents = students?.filter((student) =>
            student.attendanceStatus === "present" || student.attendanceStatus === "compensation");
          const pausedStudents = students?.filter((student) => student.registrationState);
          const visibleStudents = onlyPresent ? presentStudents : students?.filter((student) => !student.registrationState);
          const studentRows = (rows: NonNullable<typeof students>) => <ul className="opDayStudents">{rows.map((student) => {
            const coachIds = [...new Set([student.ownCoachId, student.groupCoachId].filter(Boolean))];
            const individual = coachIds.length ? [...new Set(coachIds.map(resolveCoach))].join(", ") : null;
            return <li key={student.id}>
              <div><Link href={`/ogrenciler/${student.id}`}>{adSoyad(student)}</Link>
                {individual && individual !== mainCoach && <small>{individual}</small>}
              </div>
              <span className="opDayRegistration">{student.registrationState || (student.expected ? "Devam ediyor" : "Geçmiş kayıt")}</span>
              <span className={`opDayStatus opDayStatus-${student.attendanceStatus || "pending"}`}>
                {attendanceLabels[student.attendanceStatus] || (student.registrationState ? "—" : student.makeup ? "Telafi planlandı" : "Yoklama bekliyor")}
              </span>
            </li>;
          })}</ul>;
          return <article key={session.id} className="opDayCard">
            <header>
              <p className="opDayTime">{saatGoster(session.start_time)}–{saatGoster(session.end_time)} · {session.branch.short_name || session.branch.name}</p>
              <h2>{groupName || session.group.name}{session.makeup_date ? " · Telafi seansı" : ""}</h2>
              <p className="opDayCoach">{mainCoach ? `Ana eğitmen · ${mainCoach}` : "Ana eğitmen eksik"}</p>
              {students && <p className="opDayCounts">{students.filter((student) => student.expected).length} devam eden <span>{presentStudents?.length ?? 0} geldi</span></p>}
            </header>
            {students === null ? <p className="opDayEmpty" role="alert">Öğrenci listesi yüklenemedi.</p>
              : !visibleStudents?.length ? <p className="opDayEmpty">{onlyPresent ? "Bu seansta geldi olarak kaydedilen öğrenci yok." : "Bu seansta öğrenci görünmüyor."}</p>
              : <><div className="opDayColumnNames" aria-hidden="true"><span>Öğrenci</span><span>Kayıt durumu</span><span>Yoklama</span></div>{studentRows(visibleStudents)}</>}
            {!onlyPresent && !!pausedStudents?.length && <details className="opDayPaused">
              <summary>Pasif ve dondurulanlar ({pausedStudents.length})</summary>
              {studentRows(pausedStudents)}
            </details>}
            <footer>
              {!session.makeup_date && <Link href={`/operasyon-plani?atama=1&tarih=${date}&seans=${session.id}`}>Eğitmen ata</Link>}
              <Link href={`/yoklama?date=${date}&scheduleId=${session.id}`}>Yoklamayı aç</Link>
              {!session.makeup_date && <Link href={`/operasyon-plani?kapsam=gun&tarih=${date}&seans=${session.id}#seans-plani`}>Grup işlemleri</Link>}
            </footer>
          </article>;
        })}
      </div>
    </main>
  </>;
}

async function FocusedAssignment({ params, organizationId, date }: {
  params: SearchParams;
  organizationId: string;
  date: string;
}) {
  await requireProfile(["owner", "admin", "branch_manager"]);
  const db = await createClient();
  const returnParams = new URLSearchParams({ date });
  if (params.personel) returnParams.set("personel", params.personel);
  const assignmentParams = new URLSearchParams({ atama: "1", tarih: date });
  if (params.personel) assignmentParams.set("personel", params.personel);
  const assignmentUrl = `/operasyon-plani?${assignmentParams}`;
  const [dailyResult, coachResult, staffResult] = await Promise.allSettled([
    loadPersonnelSessions(db, organizationId, date),
    db.from("profiles").select("id,full_name,email").eq("organization_id", organizationId)
      .eq("is_active", true).in("role", ["coach", "admin", "branch_manager"]).order("full_name"),
    db.from("staff").select("id,auth_user_id,first_name,last_name").eq("organization_id", organizationId).eq("is_active", true),
  ]);

  const sessions = dailyResult.status === "fulfilled" ? dailyResult.value : [];
  const coaches = coachResult.status === "fulfilled" ? coachResult.value.data || [] : [];
  const staff = staffResult.status === "fulfilled" ? staffResult.value.data || [] : [];
  const loadFailed = dailyResult.status === "rejected" ||
    coachResult.status === "rejected" || Boolean(coachResult.value.error) ||
    staffResult.status === "rejected" || Boolean(staffResult.value.error);
  const person = staff.find((row) => row.id === params.personel);
  const selected = sessions.find((session) => session.id === params.seans);
  const personName = [person?.first_name, person?.last_name].map(cleanStaffName).filter(Boolean).join(" ");
  const nameById = new Map<string, string>();
  for (const coach of coaches) nameById.set(coach.id, coach.full_name || coach.email || "Eğitmen");
  for (const row of staff) {
    const name = [row.first_name, row.last_name].map(cleanStaffName).filter(Boolean).join(" ");
    if (!name) continue;
    nameById.set(row.id, name);
    if (row.auth_user_id) nameById.set(row.auth_user_id, name);
  }
  const regularSessions = sessions.filter((session) => !session.makeup_date && session.is_active)
    .sort((a, b) => a.start_time.localeCompare(b.start_time) || a.group.name.localeCompare(b.group.name, "tr"));
  const selectedAssignable = selected && regularSessions.some((session) => session.id === selected.id);
  const roster = selected && selectedAssignable ? await loadAssignmentRoster(db, organizationId, selected, date) : null;
  const coachOptions = coaches.map((coach) => ({ value: coach.id, label: nameById.get(coach.id) || "Eğitmen" }));
  const sessionLabel = (session: (typeof sessions)[number]) =>
    `${session.start_time.slice(0, 5)}–${session.end_time.slice(0, 5)} · ${session.branch.short_name || session.branch.name} · ${session.group.name}`;
  const roleNames = (role: string) => selected
    ? [...selected.coaches].filter(([, assignedRole]) => assignedRole === role)
        .map(([id]) => nameById.get(id) || "Eğitmen kaydı eşleşmedi").join(", ") || "Atanmamış"
    : "Atanmamış";

  return (
    <>
      <UstGezinme />
      <main className="opAssignmentPage">
        <nav aria-label="Atama bağlantıları">
          <Link href={`/personel-puantaj?${returnParams}`}>← Personel ekranına dön</Link>
          <Link href={`/operasyon-plani?tarih=${date}&kapsam=gun`}>Günlük operasyon planı</Link>
        </nav>
        <section className="opAssignmentCard">
          <h1>Eğitmen ataması</h1>
          <p>{[formatDisplayDate(date), personName].filter(Boolean).join(" · ")}</p>
          {loadFailed ? <p role="alert">Seans veya personel listesi yüklenemedi. <Link href={assignmentUrl}>Tekrar deneyin</Link>.</p> : (
            <>
              <form className="opAssignmentFields opAssignmentDate" action="/operasyon-plani">
                <input type="hidden" name="atama" value="1" />
                {params.personel ? <input type="hidden" name="personel" value={params.personel} /> : null}
                <label>Ders tarihi<input type="date" name="tarih" defaultValue={date} required /></label>
                <button type="submit">Seansları göster</button>
              </form>
              <form className="opAssignmentFields" action="/operasyon-plani">
                <input type="hidden" name="atama" value="1" />
                <input type="hidden" name="tarih" value={date} />
                {params.personel ? <input type="hidden" name="personel" value={params.personel} /> : null}
                <label>Seans
                  <select name="seans" required defaultValue={selectedAssignable ? selected.id : ""} disabled={!regularSessions.length}>
                    <option value="">Seçilen günün seansları</option>
                    {regularSessions.map((session) => <option key={session.id} value={session.id}>{sessionLabel(session)}</option>)}
                  </select>
                </label>
                <button type="submit" disabled={!regularSessions.length}>Seansı aç</button>
              </form>
              {!regularSessions.length ? <p>Bu tarihte eğitmen atanabilecek normal seans bulunmuyor.</p>
                : params.seans && !selectedAssignable ? <p role="status">Bu seans, seçilen tarihte normal seans olarak atamaya açık değil.</p> : null}
              {selected && selectedAssignable ? (
                <section className="opAssignmentDetails">
                  <h2>{sessionLabel(selected)}</h2>
                  <dl><div><dt>Ana eğitmen</dt><dd>{roleNames("coach")}</dd></div><div><dt>Yedek eğitmen</dt><dd>{roleNames("backup")}</dd></div></dl>
                  {person && !coaches.some((coach) => coach.id === person.auth_user_id) ? <p>Bu personel için atamaya uygun aktif bir kullanıcı hesabı bulunamadı.</p> : null}
                  <SessionAssignmentForm key={selected.id} action={saveFocusedAssignment} scheduleId={selected.id}
                    coaches={coaches.map((coach) => ({ id: coach.id, name: nameById.get(coach.id) || "Eğitmen" }))}
                    selectedCoachId={person?.auth_user_id || ""} />
                  <section className="opAssignmentRoster" aria-labelledby="assignment-roster-title">
                    <header>
                      <h3 id="assignment-roster-title">Seans öğrencileri</h3>
                      {roster && <span>{roster.length} öğrenci</span>}
                    </header>
                    {roster === null ? <p role="alert">Öğrenci listesi yüklenemedi. Sayfayı yenileyip tekrar deneyin.</p>
                      : roster.length === 0 ? <p>Bu tarihte seansa kayıtlı normal ders öğrencisi bulunmuyor.</p>
                      : <ul>{roster.map((student) => {
                        const name = adSoyad(student);
                        const assignedIds = [...new Set([student.ownCoachId, student.groupCoachId].filter(Boolean))];
                        const effectiveCoach = assignedIds.length
                          ? assignedIds.map((id) => nameById.get(id) || "Eğitmen kaydı eşleşmedi").join(", ")
                          : roleNames("coach");
                        return <li key={student.id}>
                          <div className="opAssignmentStudent">
                            <Link href={`/ogrenciler/${student.id}`}>{name}</Link>
                            <small>{[student.student_number && `No. ${student.student_number}`, student.swimming_level].filter(Boolean).join(" · ")}</small>
                            <span className="opAssignmentStudentCoach">{effectiveCoach}</span>
                          </div>
                          <StudentAssignmentSelect
                            action={ogrenciAta}
                            name="coach_id"
                            value={student.ownCoachId}
                            label={`${name} için seans eğitmeni`}
                            emptyLabel={"Öğrenciye özel seans ataması yok"}
                            options={coachOptions}
                            fields={{ schedule_id: selected.id, student_id: student.id, group_id: selected.group_id, branch_id: selected.branch_id }}
                          />
                        </li>;
                      })}</ul>}
                  </section>
                </section>
              ) : null}
            </>
          )}
        </section>
      </main>
    </>
  );
}

/* =========================================================
   PERSONELİ SEANSTAN ÇIKAR
========================================================= */

async function personelCikar(formData: FormData) {
  "use server";

  await requireProfile([
    "owner",
    "admin",
    "branch_manager",
  ]);

  const assignmentId = String(
    formData.get("assignment_id") || ""
  );

  if (!assignmentId) return;

  const supabase = await createClient();

  const { error } = await supabase
    .from("lesson_staff_assignments")
    .update({
      is_active: false,
      updated_at: new Date().toISOString(),
    })
    .eq("id", assignmentId);

  if (error) {
    throw new Error(
      `Personel çıkarılamadı: ${error.message}`
    );
  }

  revalidatePath("/operasyon-plani");
  revalidatePath("/yoklama");
  revalidatePath("/");
}

/* =========================================================
   GRUP ATA
========================================================= */

async function grupAta(formData: FormData) {
  "use server";

  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
  ]);

  const organizationId = profile.organization_id;

  if (!organizationId) {
    throw new Error("Organizasyon bilgisi bulunamadı.");
  }

  const scheduleId = String(
    formData.get("schedule_id") || ""
  );

  const groupId = String(
    formData.get("group_id") || ""
  );

  if (!scheduleId || !groupId) {
    throw new Error("Grup seçilmelidir.");
  }

  const supabase = await createClient();

  const { data: group, error: groupError } =
    await supabase
      .from("training_groups")
      .select("id,branch_id")
      .eq("id", groupId)
      .eq("organization_id", organizationId)
      .single();

  if (groupError || !group) {
    throw new Error(
      "Seçilen grup bulunamadı."
    );
  }

  const { error } = await supabase
    .from("lesson_schedules")
    .update({
      group_id: groupId,
      branch_id: group.branch_id,
    })
    .eq("id", scheduleId)
    .eq("organization_id", organizationId);

  if (error) {
    throw new Error(
      `Grup atanamadı: ${error.message}`
    );
  }

  revalidatePath("/operasyon-plani");
  revalidatePath("/yoklama");
  revalidatePath("/");
}

/* =========================================================
   ÖĞRENCİ → EĞİTMEN ATAMA
========================================================= */

async function ogrenciAta(formData: FormData) {
  "use server";

  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
  ]);

  const organizationId = profile.organization_id;

  if (!organizationId) {
    throw new Error("Organizasyon bilgisi bulunamadı.");
  }

  const scheduleId = String(
    formData.get("schedule_id") || ""
  );

  const studentId = String(
    formData.get("student_id") || ""
  );

  const coachId =
    String(formData.get("coach_id") || "") || null;

  const groupId =
    String(formData.get("group_id") || "") || null;

  const branchId =
    String(formData.get("branch_id") || "") || null;

  if (!scheduleId || !studentId) {
    throw new Error(
      "Seans ve öğrenci bilgisi eksik."
    );
  }

  const supabase = await createClient();

  const [scheduleResult, studentResult, coachResult] = await Promise.all([
    supabase.from("lesson_schedules").select("id,group_id,branch_id").eq("organization_id", organizationId).eq("id", scheduleId).eq("is_active", true).single(),
    supabase.from("students").select("id").eq("organization_id", organizationId).eq("id", studentId).eq("is_deleted", false).single(),
    coachId ? supabase.from("profiles").select("id").eq("organization_id", organizationId).eq("id", coachId).eq("is_active", true).in("role", ["coach", "admin", "branch_manager"]).single() : Promise.resolve({data: null, error: null}),
  ]);
  if (scheduleResult.error || studentResult.error || coachResult.error || !scheduleResult.data || !studentResult.data) {
    throw new Error("Seans, öğrenci veya eğitmen doğrulanamadı. Atama kaydedilmedi.");
  }
  if (scheduleResult.data.group_id !== groupId || scheduleResult.data.branch_id !== branchId) {
    throw new Error("Seans bilgileri değişmiş. Sayfayı yenileyip tekrar deneyin.");
  }

  const { error } = await supabase
    .from("lesson_student_assignments")
    .upsert(
      {
        organization_id: organizationId,
        branch_id: branchId,
        schedule_id: scheduleId,
        group_id: groupId,
        student_id: studentId,
        coach_id: coachId,
        assignment_type: "session",
        is_active: true,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "schedule_id,student_id",
      }
    );

  if (error) {
    throw new Error(
      `Öğrenci atanamadı: ${error.message}`
    );
  }

  const { data: verified, error: verifyError } = await supabase
    .from("lesson_student_assignments").select("coach_id,is_active")
    .eq("organization_id", organizationId).eq("schedule_id", scheduleId).eq("student_id", studentId).single();
  if (verifyError || !verified || verified.coach_id !== coachId || verified.is_active !== true) {
    throw new Error("Eğitmen ataması doğrulanamadı. Seçiminiz korunuyor; yeniden deneyin.");
  }

  revalidatePath(`/ogrenciler/${studentId}`);
  revalidatePath("/operasyon-plani");
  revalidatePath("/personel-puantaj");
  revalidatePath("/yoklama");
  revalidatePath("/");
}

/* =========================================================
   ÖĞRENCİ → SEVİYE ATAMA
========================================================= */

async function ogrenciSeviyeAta(formData: FormData) {
  "use server";

  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
  ]);

  const organizationId = profile.organization_id;
  if (!organizationId) {
    throw new Error("Organizasyon bilgisi bulunamadı.");
  }

  const studentId = String(formData.get("student_id") || "");
  const levelName = String(formData.get("level") || "").trim().slice(0, 100);

  if (!studentId || !levelName) {
    throw new Error("Öğrenci ve seviye seçilmelidir.");
  }

  const supabase = await createClient();

  const { data: existingLevel, error: lookupError } = await supabase
    .from("swimming_levels")
    .select("id,name,is_active")
    .eq("organization_id", organizationId)
    .eq("name", levelName)
    .limit(1)
    .maybeSingle();

  if (lookupError) {
    throw new Error(`Seviye doğrulanamadı: ${lookupError.message}`);
  }

  const levelRow = existingLevel;
  if (!levelRow || !levelRow.is_active) {
    throw new Error("Aktif bir seviye seçin. Seviyeler Ayarlar > Seviye Yönetimi ekranından yönetilir.");
  }

  const { data: updatedStudent, error: studentLevelError } = await supabase
    .from("students")
    .update({ swimming_level: levelRow.name })
    .eq("organization_id", organizationId)
    .eq("id", studentId).select("id,swimming_level").single();

  if (studentLevelError || !updatedStudent || updatedStudent.swimming_level !== levelRow.name) {
    throw new Error(`Öğrenci seviyesi güncellenemedi: ${studentLevelError?.message || "Kayıt doğrulanamadı"}`);
  }

  const { error: membershipLevelError } = await supabase
    .from("student_group_memberships")
    .update({ level_id: levelRow.id })
    .eq("organization_id", organizationId)
    .eq("student_id", studentId)
    .eq("is_active", true);

  if (membershipLevelError) {
    throw new Error(`Grup üyeliği seviyesi güncellenemedi: ${membershipLevelError.message}`);
  }

  const [studentCheck, membershipCheck] = await Promise.all([
    supabase.from("students").select("swimming_level").eq("organization_id", organizationId).eq("id", studentId).single(),
    supabase.from("student_group_memberships").select("level_id").eq("organization_id", organizationId).eq("student_id", studentId).eq("is_active", true),
  ]);
  if (studentCheck.error || membershipCheck.error || studentCheck.data?.swimming_level !== levelRow.name || membershipCheck.data?.some((row: any) => row.level_id !== levelRow.id)) {
    throw new Error("Seviye kaydı tüm ekranlar için doğrulanamadı. Yeniden deneyin.");
  }

  await supabase.from("student_timeline_events").insert({
    organization_id: organizationId,
    student_id: studentId,
    event_type: "level_updated",
    title: "Yüzme seviyesi güncellendi",
    description: levelRow.name,
    created_by: profile.id,
  });

  revalidatePath("/operasyon-plani");
  revalidatePath("/yoklama");
  revalidatePath("/");
  revalidatePath(`/ogrenciler/${studentId}`);
}

/* =========================================================
   ORTAK SEANS / AYRI TUT TERCİHİ
========================================================= */

async function ortakSeansModuAyarla(formData: FormData) {
  "use server";

  const profile = await requireProfile(["owner", "admin", "branch_manager"]);
  const organizationId = profile.organization_id;

  if (!organizationId) {
    throw new Error("Organizasyon bilgisi bulunamadı.");
  }

  const scheduleId = String(formData.get("schedule_id") || "");
  const mode = String(formData.get("mode") || "auto");

  if (!scheduleId || !["auto", "shared", "separate"].includes(mode)) {
    throw new Error("Ortak seans tercihi geçersiz.");
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from("lesson_shared_session_preferences")
    .upsert(
      {
        organization_id: organizationId,
        schedule_id: scheduleId,
        mode,
        created_by: profile.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,schedule_id" }
    );

  if (error) {
    throw new Error(`Ortak seans tercihi kaydedilemedi: ${error.message}`);
  }

  revalidatePath("/operasyon-plani");
  revalidatePath("/yoklama");
  revalidatePath("/");
}

/* =========================================================
   ANA SAYFA
========================================================= */

export default async function OperasyonPlaniPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
    "registration_staff",
    "accounting",
    "coach",
  ]);

  const organizationId =
    profile.organization_id;

  if (!organizationId) {
    return (
      <main style={pageStyle}>
        <div style={containerStyle}>
          <h1>Operasyon Planı</h1>

          <div style={errorStyle}>
            Kullanıcının organizasyon bilgisi bulunamadı.
          </div>
        </div>
      </main>
    );
  }

  const params =
    (await searchParams) || {};

  const selectedDate =
    params.tarih && isLessonDate(params.tarih) ? params.tarih : bugunIstanbul();

  if (params.atama === "1") {
    return <FocusedAssignment params={params} organizationId={organizationId} date={selectedDate} />;
  }

  if ((params.kapsam === "gruplar" || (params.kapsam === "gun" && params.yoklama === "gelen")) &&
    ["owner", "admin", "branch_manager"].includes(profile.role) &&
    !params.seans && !params.gorunum && !params.grup && !params.saat && !params.egitmen && !params.yas && !params.seviye) {
    return <DailyPlan organizationId={organizationId} date={selectedDate} branchId={params.sube} onlyPresent={params.yoklama === "gelen"} />;
  }

  const selectedWeekday =
    gunNo(selectedDate);

  const supabase = await createClient();

  /* =======================================================
     GERÇEK VERİLER
  ======================================================= */

  const [
    branchesResult,
    groupsResult,
    schedulesResult,
    coachesResult,
    studentsResult,
    membershipsResult,
    enrollmentsResult,
    staffAssignmentsResult,
    studentAssignmentsResult,
    sharedPreferencesResult,
    levelsResult,
  ] = await Promise.all([
    supabase
      .from("branches")
      .select(
        "id,organization_id,name,short_name,is_active"
      )
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name"),

    supabase
      .from("training_groups")
      .select(
        "id,organization_id,branch_id,level_id,name,course_type,capacity,primary_coach_id,is_active"
      )
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name"),

    supabase
      .from("lesson_schedules")
      .select(
        "id,organization_id,branch_id,group_id,coach_id,weekday,start_time,end_time,is_active"
      )
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("weekday")
      .order("start_time"),

    supabase
      .from("profiles")
      .select(
        "id,organization_id,branch_id,full_name,email,phone,role,is_active"
      )
      .eq("organization_id", organizationId)
      // Eğitmen kaynağı merkezi profiles tablosudur. Bazı eğitmen hesapları
      // yönetici yetkisi de taşıyabildiği için yalnızca role=coach filtresi
      // operasyon ekranında eksik liste üretiyordu.
      .in("role", ["coach", "admin", "branch_manager"])
      .eq("is_active", true)
      .order("full_name"),

    supabase
      .from("students")
      .select(
        "id,first_name,last_name,student_number,birth_date,swimming_level,medical_note,general_note,guardian_name,guardian_phone,phone,status"
      )
      .eq("organization_id", organizationId)
      .eq("is_deleted", false)
      .eq("status", "active")
      .order("first_name"),

    supabase
      .from("student_group_memberships")
      .select(
        "id,organization_id,student_id,group_id,level_id,started_at,ended_at,is_active"
      )
      .eq("organization_id", organizationId)
      .eq("is_active", true),

    supabase
      .from("student_enrollments")
      .select(
        "id,organization_id,student_id,group_id,lesson_weekdays,total_lessons,used_lessons,start_date,planned_end_date,status"
      )
      .eq("organization_id", organizationId)
      .eq("status", "active"),

    supabase
      .from("lesson_staff_assignments")
      .select(
        "id,organization_id,branch_id,schedule_id,group_id,coach_id,assignment_role,lane_label,sort_order,is_active"
      )
      .eq("organization_id", organizationId)
      .eq("is_active", true),

    supabase
      .from("lesson_student_assignments")
      .select(
        "id,organization_id,branch_id,schedule_id,group_id,student_id,coach_id,assignment_type,note,is_active"
      )
      .eq("organization_id", organizationId)
      .eq("is_active", true),

    supabase
      .from("lesson_shared_session_preferences")
      .select("schedule_id,mode,lane_label")
      .eq("organization_id", organizationId),

    supabase.from("swimming_levels").select("id,name").eq("organization_id", organizationId).eq("is_active", true).order("sort_order").order("name"),
  ]);

  const criticalError =
    branchesResult.error ||
    groupsResult.error ||
    schedulesResult.error ||
    coachesResult.error ||
    studentsResult.error ||
    membershipsResult.error ||
    enrollmentsResult.error ||
    studentAssignmentsResult.error ||
    staffAssignmentsResult.error ||
    levelsResult.error;

  if (criticalError) {
    return (
      <main style={pageStyle}>
        <div style={containerStyle}>
          <Link href="/" style={backButtonStyle}>
            ← Ana Sayfa
          </Link>

          <h1>Operasyon Planı</h1>

          <div style={errorStyle}>
            Veriler yüklenemedi:{" "}
            {criticalError.message}
          </div>
        </div>
      </main>
    );
  }

  const branches =
    branchesResult.data || [];

  const groups =
    groupsResult.data || [];

  const rawSchedules = schedulesResult.data || [];

  const coaches =
    coachesResult.data || [];

  const students =
    studentsResult.data || [];

  const memberships =
    membershipsResult.data || [];

  const enrollments =
    enrollmentsResult.data || [];

  const staffAssignments =
    staffAssignmentsResult.data || [];

  const studentAssignments =
    studentAssignmentsResult.data || [];

  const sharedPreferences =
    sharedPreferencesResult.data || [];

  const sharedPreferenceMap = new Map(
    sharedPreferences.map((item: any) => [item.schedule_id, item])
  );

  const sharedModeOf = (scheduleId?: string | null) =>
    String(sharedPreferenceMap.get(scheduleId || "")?.mode || "auto");

  /* =======================================================
     HARİTALAR
  ======================================================= */

  const branchMap = new Map(
    branches.map((item: any) => [
      item.id,
      item,
    ])
  );

  const groupMap = new Map(
    groups.map((item: any) => [
      item.id,
      item,
    ])
  );

  // Operasyonun tek doğruluk kuralı:
  // aktif şube + aktif grup + aktif seans.
  const allSchedules = filterEffectivelyActiveSchedules(
    rawSchedules,
    branches,
    groups
  );

  const planScope = params.kapsam || "hafta";

  const schedules =
    planScope === "hafta"
      ? allSchedules
      : allSchedules.filter(
          (schedule: any) =>
            displayWeekday(schedule.weekday) === selectedWeekday
        );

  // Legacy personnel records may use staff.id while newer assignments use
  // profiles.id. Resolve both identifiers without modifying existing records.
  const { data: staffDirectory, error: staffDirectoryError } = await supabase
    .from("staff")
    .select("id,auth_user_id,first_name,last_name,email,is_active")
    .eq("organization_id", organizationId)
    .eq("is_active", true);

  const coachMap = new Map<string, any>(
    coaches.map((item: any) => [String(item.id), item])
  );

  if (!staffDirectoryError) {
    for (const staff of staffDirectory || []) {
      const profileCoach = staff.auth_user_id
        ? coachMap.get(String(staff.auth_user_id))
        : null;
      const staffCoach = profileCoach || {
        id: staff.id,
        full_name: [staff.first_name, staff.last_name].filter(Boolean).join(" ").trim() || null,
        email: staff.email || null,
      };
      // Keep the profile record as the canonical display entry when present.
      coachMap.set(String(staff.id), staffCoach);
      if (staff.auth_user_id && !coachMap.has(String(staff.auth_user_id))) {
        coachMap.set(String(staff.auth_user_id), staffCoach);
      }
    }
  }

  function coachName(id?: string | null): string | null {
    if (!id) return null;
    const coach = coachMap.get(id);
    return coach?.full_name || coach?.email || "İsim bilgisi bulunamadı";
  }

  function scheduleCoaches(schedule: { id: string; group_id: string; coach_id?: string | null }) {
    const assignments = staffAssignments
      .filter((assignment) => assignment.schedule_id === schedule.id)
      .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
    const groupCoachId = groupMap.get(schedule.group_id)?.primary_coach_id;
    const sessionCoachId =
      assignments.find((assignment) => assignment.assignment_role === "coach")?.coach_id ||
      schedule.coach_id;
    const backupCoachId =
      assignments.find((assignment) => assignment.assignment_role === "backup")?.coach_id;

    const sameCoach = sessionCoachId === groupCoachId || Boolean(
      sessionCoachId && groupCoachId && coachMap.get(sessionCoachId) &&
      coachMap.get(sessionCoachId) === coachMap.get(groupCoachId)
    );

    return {
      groupCoachName: coachName(groupCoachId),
      sessionCoachName: sameCoach ? null : coachName(sessionCoachId),
      primaryCoachName: coachName(sessionCoachId || groupCoachId),
      backupCoachName: coachName(backupCoachId),
    };
  }

  const studentMap = new Map(
    students.map((item: any) => [
      item.id,
      item,
    ])
  );

  /* =======================================================
     FİLTRE SEÇENEKLERİ
  ======================================================= */

  const uniqueTimes = Array.from(
    new Set(
      schedules.map(
        (item: any) =>
          item.start_time?.slice(0, 5) || ""
      )
    )
  )
    .filter(Boolean)
    .sort();

  const activeLevels = (levelsResult.data || []).map((level: any) => String(level.name));

  const levels = Array.from(
    new Set([
      ...(levelsResult.data || []).map((level: any) => level.name),
      ...students
        .map(
          (student: any) =>
            student.swimming_level
        )
        .filter(Boolean),
    ])
  ).sort((a, b) =>
    String(a).localeCompare(String(b), "tr")
  );

  /* =======================================================
     SEANS FİLTRELEME
  ======================================================= */

  const scheduleHasAgeMatch = (schedule: any) =>
    memberships
      .filter((membership: any) => membership.group_id === schedule.group_id)
      .some((membership: any) => {
        const enrollment = enrollments.find(
          (item: any) =>
            item.student_id === membership.student_id &&
            item.group_id === schedule.group_id
        );

        if (
          !enrollmentIncludesScheduleDay(
            enrollment,
            Number(schedule.weekday)
          )
        ) {
          return false;
        }

        const student = studentMap.get(membership.student_id);
        return ageMatchesFilter(
          ageOnDate(student?.birth_date, dateForWeekday(selectedDate, displayWeekday(schedule.weekday))),
          params.yas
        );
      });

  const branchIdOf = (schedule: any) =>
    schedule.branch_id || groupMap.get(schedule.group_id)?.branch_id || "";

  const slotKeyOf = (schedule: any) => [
    displayWeekday(schedule.weekday),
    branchIdOf(schedule),
    saatGoster(schedule.start_time),
    saatGoster(schedule.end_time),
  ].join("|");

  let filteredSchedules =
    schedules.filter((schedule: any) => {
      if (params.seans && schedule.id !== params.seans) return false;

      if (
        params.sube &&
        branchIdOf(schedule) !== params.sube
      ) {
        return false;
      }

      if (
        params.saat &&
        schedule.start_time?.slice(0, 5) !==
          params.saat
      ) {
        return false;
      }

      if (
        params.grup &&
        schedule.group_id !== params.grup
      ) {
        return false;
      }

      if (params.yas && !scheduleHasAgeMatch(schedule)) {
        return false;
      }

      if (params.egitmen) {
        const explicitStaff =
          staffAssignments.some(
            (assignment: any) =>
              assignment.schedule_id ===
                schedule.id &&
              assignment.coach_id ===
                params.egitmen
          );

        const directCoach =
          schedule.coach_id ===
          params.egitmen;

        const group =
          groupMap.get(
            schedule.group_id
          );

        const primaryCoach =
          group?.primary_coach_id ===
          params.egitmen;

        if (
          !explicitStaff &&
          !directCoach &&
          !primaryCoach
        ) {
          return false;
        }
      }

      return true;
    });

  // Operasyon ekranında tek ana plan görünümü kullanılır.
  // Eski görünüm URL'leri veri kaybına yol açmadan Seans Planı'na düşer.
  // Tüm kursiyer yönetimi kendi ayrı kapsamını kullanmaya devam eder.
  const currentView = params.kapsam === "tumu" ? "ogrenci" : "seans";

  // Tek ana plan görünümünde seanslar yalnızca gün ve saate göre sıralanır.
  // Eski görünüm sekmelerine ait özel sıralamalar kaldırıldı; filtreler veri kümesini daraltır.
  filteredSchedules = [...filteredSchedules].sort((a: any, b: any) => {
    const dayDiff = displayWeekday(a.weekday) - displayWeekday(b.weekday);
    if (dayDiff !== 0) return dayDiff;
    return String(a.start_time || "").localeCompare(String(b.start_time || ""));
  });

  /* =======================================================
     ÖZETLER
  ======================================================= */

  const shownGroupIds =
    new Set(
      filteredSchedules
        .map(
          (schedule: any) =>
            schedule.group_id
        )
        .filter(Boolean)
    );

  const shownStudentIds = new Set<string>();

  filteredSchedules.forEach((schedule: any) => {
    memberships
      .filter((membership: any) => membership.group_id === schedule.group_id)
      .forEach((membership: any) => {
        const enrollment = enrollments.find(
          (item: any) =>
            item.student_id === membership.student_id &&
            item.group_id === schedule.group_id
        );

        if (enrollmentIncludesScheduleDay(enrollment, Number(schedule.weekday))) {
          shownStudentIds.add(membership.student_id);
        }
      });
  });

  const shownCoachIds =
    new Set<string>();

  filteredSchedules.forEach(
    (schedule: any) => {
      if (schedule.coach_id) {
        shownCoachIds.add(
          schedule.coach_id
        );
      }

      const group =
        groupMap.get(
          schedule.group_id
        );

      if (
        group?.primary_coach_id
      ) {
        shownCoachIds.add(
          group.primary_coach_id
        );
      }

      staffAssignments
        .filter(
          (assignment: any) =>
            assignment.schedule_id ===
            schedule.id
        )
        .forEach(
          (assignment: any) =>
            shownCoachIds.add(
              assignment.coach_id
            )
        );
    }
  );

  const canEdit = [
    "owner",
    "admin",
    "branch_manager",
  ].includes(profile.role);

  const activeStudentPlans: OperationStudentRow[] = students.map(
    (student: any) => {
      const membership = memberships.find(
        (item: any) => item.student_id === student.id
      );
      const group = membership?.group_id
        ? groupMap.get(membership.group_id)
        : null;
      const branch = group?.branch_id
        ? branchMap.get(group.branch_id)
        : null;
      const activeEnrollment = enrollments.find(
        (item: any) =>
          item.student_id === student.id &&
          item.group_id === membership?.group_id
      );

      const groupSchedules = allSchedules
        .filter(
          (schedule: any) =>
            schedule.group_id === membership?.group_id &&
            enrollmentIncludesScheduleDay(
              activeEnrollment,
              Number(schedule.weekday)
            )
        )
        .sort((a: any, b: any) => {
          const dayDiff =
            Number(a.weekday || 0) -
            Number(b.weekday || 0);
          if (dayDiff !== 0) return dayDiff;
          return String(a.start_time || "").localeCompare(
            String(b.start_time || "")
          );
        });

      const groupScheduleIds = new Set(
        groupSchedules.map((schedule: any) => schedule.id)
      );
      const studentAssignment = studentAssignments.find(
        (assignment: any) =>
          assignment.student_id === student.id &&
          groupScheduleIds.has(assignment.schedule_id) &&
          assignment.coach_id
      );

      const fallbackCoachId =
        group?.primary_coach_id ||
        groupSchedules.find((schedule: any) => schedule.coach_id)
          ?.coach_id ||
        null;

      const coachId =
        studentAssignment?.coach_id ||
        fallbackCoachId ||
        null;
      const coach = coachId
        ? coachMap.get(coachId)
        : null;

      const scheduleText = groupSchedules
        .map((schedule: any) => {
          const day =
            GUNLER[Number(schedule.weekday)] || "Ders";
          const start =
            saatGoster(schedule.start_time);
          const end =
            saatGoster(schedule.end_time);
          return `${day} · ${start}${end !== "—" ? `–${end}` : ""}`;
        })
        .join("\n");

      return {
        id: student.id,
        name: adSoyad(student),
        student_number: student.student_number || null,
        age: ageOnDate(student.birth_date, selectedDate),
        level: student.swimming_level || null,
        group_id: membership?.group_id || null,
        group_name: group?.name || null,
        branch_name: branch?.name || null,
        coach_id: coachId,
        coach_name:
          coach?.full_name ||
          coach?.email ||
          null,
        schedule_text: scheduleText || null,
        guardian_name: student.guardian_name || null,
        guardian_phone: student.guardian_phone || null,
        phone: student.phone || null,
      };
    }
  );

  /* =======================================================
     ORTAK SEANSLAR
  ======================================================= */

  const sharedSchedulesBySlot = new Map<string, any[]>();
  for (const schedule of filteredSchedules) {
    if (sharedModeOf(schedule.id) === "separate") continue;
    const key = slotKeyOf(schedule);
    const rows = sharedSchedulesBySlot.get(key) || [];
    rows.push(schedule);
    sharedSchedulesBySlot.set(key, rows);
  }

  const sharedSlots = Array.from(sharedSchedulesBySlot.entries())
    .map(([key, slotSchedules]) => {
      const uniqueGroupSchedules = Array.from(
        new Map(
          slotSchedules
            .filter((schedule: any) => schedule.group_id)
            .map((schedule: any) => [schedule.group_id, schedule])
        ).values()
      );

      if (uniqueGroupSchedules.length < 2) return null;

      const firstSchedule: any = uniqueGroupSchedules[0];
      const branch = branchMap.get(branchIdOf(firstSchedule));
      const weekday = displayWeekday(firstSchedule.weekday);
      const date = dateForWeekday(selectedDate, weekday);

      const groupRows = uniqueGroupSchedules.map((slotSchedule: any) => {
        const slotGroup = groupMap.get(slotSchedule.group_id);
        const slotMemberships = memberships.filter(
          (membership: any) =>
            membership.group_id === slotSchedule.group_id
        );

        const dayStudents = slotMemberships
          .map((membership: any) => {
            const enrollment = enrollments.find(
              (item: any) =>
                item.student_id === membership.student_id &&
                item.group_id === slotSchedule.group_id
            );

            if (
              !enrollmentIncludesScheduleDay(
                enrollment,
                Number(slotSchedule.weekday)
              )
            ) {
              return null;
            }

            const student = studentMap.get(membership.student_id);
            if (!student || (params.seviye && student.swimming_level !== params.seviye)) {
              return null;
            }
            const age = ageOnDate(student.birth_date, date);
            if (params.yas && !ageMatchesFilter(age, params.yas)) return null;

            return {
              ...student,
              enrollment,
              age,
            };
          })
          .filter(Boolean)
          .sort((a: any, b: any) =>
            adSoyad(a).localeCompare(adSoyad(b), "tr")
          );

        const coachByStudent = new Map<string, string>();
        for (const assignment of studentAssignments) {
          if (!assignment.coach_id || !assignment.student_id) continue;
          if (assignment.schedule_id === slotSchedule.id ||
            (!assignment.schedule_id && assignment.group_id === slotSchedule.group_id && !coachByStudent.has(assignment.student_id))) {
            coachByStudent.set(assignment.student_id, assignment.coach_id);
          }
        }
        return {
          scheduleId: slotSchedule.id,
          individualCount: dayStudents.filter((student: any) => coachByStudent.has(student.id)).length,
          groupName: slotGroup?.name || "Grup Atanmamış",
          capacity: Number(slotGroup?.capacity || 0),
          students: dayStudents.map((student: any) => ({ ...student, individualCoachName: coachName(coachByStudent.get(student.id)) })),
          ...scheduleCoaches(slotSchedule),
        };
      });

      return {
        key,
        date,
        weekday,
        scheduleIds: uniqueGroupSchedules.map((schedule: any) => schedule.id),
        branchName: branch?.name || "Şube / havuz",
        startTime: saatGoster(firstSchedule.start_time),
        endTime: saatGoster(firstSchedule.end_time),
        groups: groupRows,
        totalStudents: groupRows.reduce(
          (sum: number, row: any) => sum + row.students.length,
          0
        ),
      };
    })
    .filter(Boolean) as any[];

  const sharedScheduleIds = new Set(sharedSlots.flatMap((slot) => slot.scheduleIds));
  const standaloneSchedules = filteredSchedules.filter(
    (schedule) => !sharedScheduleIds.has(schedule.id)
  );

  function dayShortcutHref(weekday: number) {
    const qp = new URLSearchParams();
    qp.set("tarih", dateForWeekday(selectedDate, weekday));
    qp.set("kapsam", "gun");
    qp.set("gorunum", "ortak");

    return `/operasyon-plani?${qp.toString()}#ortak-seanslar`;
  }

  function gorunumHref(gorunum: string) {
    const qp = new URLSearchParams();

    qp.set("tarih", selectedDate);
    qp.set("gorunum", gorunum);

    if (params.sube) qp.set("sube", params.sube);
    if (params.saat) qp.set("saat", params.saat);
    if (params.egitmen) qp.set("egitmen", params.egitmen);
    if (params.grup) qp.set("grup", params.grup);
    if (params.seviye) qp.set("seviye", params.seviye);
    if (params.yas) qp.set("yas", params.yas);
    if (params.kapsam) qp.set("kapsam", params.kapsam);

    return `/operasyon-plani?${qp.toString()}`;
  }

  const oneOffResult = profile.role === "coach" ? {data:[],error:null} : await supabase.from("lesson_schedules")
    .select("id,group_id,branch_id,start_time,end_time,makeup_date,student_compensation_lessons!student_compensation_lessons_target_schedule_id_fkey!inner(id)")
    .eq("organization_id",organizationId).eq("makeup_date",selectedDate)
    .in("student_compensation_lessons.status",["planned","completed"]).order("start_time");
  const oneOffRows = oneOffResult.data || [];

  return (
    <>
      <UstGezinme />
      <main style={pageStyle}>
      <div style={containerStyle}>
        {oneOffResult.error && <p role="status">Tek seferlik telafi seansları yüklenemedi.</p>}
        {oneOffRows.length>0 && <section aria-label="Tek seferlik telafi seansları" style={{padding:"16px",marginBottom:"16px",border:"1px solid #dbe7f5",background:"#fff",borderRadius:"14px"}}>
          <h2>Tek seferlik telafi seansları</h2>
          <ul>{oneOffRows.map(row=><li key={row.id}>
            <Link href={`/yoklama?date=${selectedDate}&scheduleId=${row.id}`}>
              {String(row.start_time).slice(0,5)}–{String(row.end_time).slice(0,5)} · {(groupsResult.data||[]).find(group=>group.id===row.group_id)?.name||"Telafi seansı"} · Yoklamayı aç
            </Link>
          </li>)}</ul>
        </section>}
        {/* =================================================
            ÜST ALAN
        ================================================= */}

        <section style={topAreaStyle}>
          <div>
            <div style={eyebrowStyle}>
              SPRİNT YÜZME OKULU · OPERASYON
            </div>

            <h1 style={titleStyle}>
              Operasyon Planı
            </h1>

            <p style={subtitleStyle}>
              Havuz, saat, seans, grup,
              eğitmen ve öğrencilerinizi
              tek ekrandan görün ve yönetin.
            </p>
          </div>

          <div style={topButtonsStyle}>
            {canEdit && (
              <>
                <Link href={`/operasyon-plani?${new URLSearchParams({ kapsam: "gruplar", tarih: selectedDate, ...(params.sube ? { sube: params.sube } : {}) })}`} style={secondaryButtonStyle}>
                  Günlük Gruplar
                </Link>
                <Link href="/tesis-sezon-yonetimi" style={secondaryButtonStyle}>
                  Sezon Kapanışı ve Dondurma
                </Link>
              </>
            )}
            {canEdit ? (
              <Link
                href="/ders-programi"
                style={primaryButtonStyle}
              >
                + Yeni Seans / Program
              </Link>
            ) : null}

            <Link
              href="/yoklama"
              style={secondaryButtonStyle}
            >
              Yoklama
            </Link>

            <Link
              href="/"
              style={secondaryButtonStyle}
            >
              Ana Sayfa
            </Link>
          </div>
        </section>

        <section style={operationCenterStyle}>
          <div style={operationCenterHeaderStyle}>
            <div>
              <div style={operationCenterEyebrowStyle}>HIZLI OPERASYON MERKEZİ</div>
              <strong style={operationCenterTitleStyle}>Bugünün ders ve tesis işlemleri</strong>
              <p style={operationCenterTextStyle}>Havuz kapanışı, yapılmayan ders, telafi ve yeniden başlangıç işlemlerini buradan yönetin. Yapılan işlemler merkezi ders bakiyesine otomatik yansır.</p>
            </div>
            <span style={liveBadgeStyle}>● CANLI</span>
          </div>
          <div style={operationActionGridStyle}>
            <Link href="/tesis-sezon-yonetimi" style={operationActionPrimaryStyle}>
              <span style={{ ...operationIconStyle, ...operationIconPrimaryStyle }}><Icons.branch /></span>
              <span style={operationActionTextStyle}><b>Havuz / Tesis İşlemleri</b><small>Kapat · hakkı dondur · yeniden başlat · aktar</small></span>
              <span style={operationArrowStyle}>→</span>
            </Link>
            <Link href="/ders-operasyonlari" style={operationActionStyle}>
              <span style={operationIconStyle}><Icons.calendar /></span>
              <span style={operationActionTextStyle}><b>Ders Yapılmadı / Telafi</b><small>Seans iptali · hak düşme · telafi planla</small></span>
              <span style={operationArrowStyle}>→</span>
            </Link>
            <Link href="/yoklama" style={operationActionStyle}>
              <span style={operationIconStyle}><Icons.check /></span>
              <span style={operationActionTextStyle}><b>Yoklama</b><small>Katılımı kaydet · merkezi bakiyeyi güncelle</small></span>
              <span style={operationArrowStyle}>→</span>
            </Link>
          </div>
        </section>

        {/* =================================================
            GÖRÜNÜM / FİLTRE KONTROLÜ
        ================================================= */}

        <section className="opControlPanel" style={controlPanelStyle}>
          <div style={scopeSwitchStyle}>
            <Link
              href={`/operasyon-plani?tarih=${selectedDate}&kapsam=hafta`}
              style={
                planScope === "hafta"
                  ? scopeButtonActiveStyle
                  : scopeButtonStyle
              }
            >
              <span style={{ ...scopeIconStyle, ...(planScope === "hafta" ? scopeIconActiveStyle : {}) }}>
                <Icons.calendar />
              </span>
              <span style={scopeTextStyle}>
                <b>Haftalık Planlama</b>
                <small>Tüm aktif seanslar · grup · eğitmen · öğrenci</small>
              </span>
            </Link>

            <Link
              href={`/operasyon-plani?tarih=${selectedDate}&kapsam=gun`}
              style={
                planScope === "gun"
                  ? scopeButtonActiveStyle
                  : scopeButtonStyle
              }
            >
              <span style={{ ...scopeIconStyle, ...(planScope === "gun" ? scopeIconActiveStyle : {}) }}>
                <Icons.clock />
              </span>
              <span style={scopeTextStyle}>
                <b>Günlük Seans</b>
                <small>Seçili günün havuz ve yoklama akışı</small>
              </span>
            </Link>

            <Link
              href={`/operasyon-plani?tarih=${selectedDate}&gorunum=ogrenci&kapsam=tumu`}
              style={
                planScope === "tumu"
                  ? scopeButtonActiveStyle
                  : scopeButtonStyle
              }
            >
              <span style={{ ...scopeIconStyle, ...(planScope === "tumu" ? scopeIconActiveStyle : {}) }}>
                <Icons.users />
              </span>
              <span style={scopeTextStyle}>
                <b>Kursiyer Yönetimi</b>
                <small>Toplu eğitmen · seviye · öğrenci planı</small>
              </span>
            </Link>
          </div>

          <div className="opControlHeader" style={controlPanelHeaderStyle}>
            <div>
              <strong style={controlPanelTitleStyle}>Plan özeti</strong>
              <p style={controlPanelTextStyle}>
                Haftalık veya günlük kapsamı seçin; yaş, seviye, havuz, saat, eğitmen ve grup ayrımlarını aşağıdaki filtrelerden yönetin.
              </p>
            </div>
            <span style={controlDateBadgeStyle}>
              {planScope === "hafta"
                ? "Haftalık aktif plan"
                : planScope === "tumu"
                  ? "Tüm aktif kursiyerler"
                  : `${GUNLER[selectedWeekday]} · ${selectedDate.split("-").reverse().join(".")}`}
            </span>
          </div>
        </section>

        {/* =================================================
            FİLTRELER
        ================================================= */}

        <details className="opFilterDetails" style={filterDetailsStyle}>
          <summary className="opFilterSummary" style={filterSummaryStyle}>
            <span><b>Filtreler</b><small style={filterSummaryTextStyle}> Tarih · havuz · saat · eğitmen · grup · seviye · yaş</small></span>
            <span style={filterSummaryBadgeStyle}>Aç / Kapat</span>
          </summary>
        <div style={dayShortcutWrapStyle}>
          <span style={dayShortcutLabelStyle}>Hızlı Gün</span>
          <div style={dayShortcutGridStyle}>
            {Object.entries(GUNLER).map(([dayNumber, dayName]) => {
              const weekday = Number(dayNumber);
              const active =
                planScope === "gun" &&
                selectedWeekday === weekday;

              return (
                <Link
                  key={weekday}
                  href={dayShortcutHref(weekday)}
                  style={{
                    ...dayShortcutButtonStyle,
                    ...(active ? dayShortcutButtonActiveStyle : {}),
                  }}
                >
                  {String(dayName).slice(0, 3)}
                </Link>
              );
            })}
          </div>
          <small style={dayShortcutHelpStyle}>
            Güne dokunun; günlük + ortak grup filtresi otomatik seçilir ve ortak seanslara iner.
          </small>
        </div>

        <form
          method="get"
          style={filterPanelCompactStyle}
        >
          <input
            type="hidden"
            name="gorunum"
            value={
              params.gorunum ||
              "seans"
            }
          />

          {params.kapsam && (
            <input
              type="hidden"
              name="kapsam"
              value={params.kapsam}
            />
          )}

          <div style={filterFieldStyle}>
            <label style={labelStyle}>
              Tarih
            </label>

            <input
              type="date"
              name="tarih"
              defaultValue={
                selectedDate
              }
              style={inputStyle}
            />
          </div>

          <div style={filterFieldStyle}>
            <label style={labelStyle}>
              Havuz / Şube
            </label>

            <select
              name="sube"
              defaultValue={
                params.sube || ""
              }
              style={inputStyle}
            >
              <option value="">
                Tüm Havuzlar
              </option>

              {branches.map(
                (branch: any) => (
                  <option
                    key={branch.id}
                    value={branch.id}
                  >
                    {branch.name}
                  </option>
                )
              )}
            </select>
          </div>

          <div style={filterFieldStyle}>
            <label style={labelStyle}>
              Saat
            </label>

            <select
              name="saat"
              defaultValue={
                params.saat || ""
              }
              style={inputStyle}
            >
              <option value="">
                Tüm Saatler
              </option>

              {uniqueTimes.map(
                (timeValue) => (
                  <option
                    key={timeValue}
                    value={timeValue}
                  >
                    {timeValue}
                  </option>
                )
              )}
            </select>
          </div>

          <div style={filterFieldStyle}>
            <label style={labelStyle}>
              Eğitmen
            </label>

            <select
              name="egitmen"
              defaultValue={
                params.egitmen || ""
              }
              style={inputStyle}
            >
              <option value="">
                Tüm Eğitmenler
              </option>

              {coaches.map(
                (coach: any) => (
                  <option
                    key={coach.id}
                    value={coach.id}
                  >
                    {coach.full_name ||
                      coach.email ||
                      "İsimsiz Eğitmen"}
                  </option>
                )
              )}
            </select>
          </div>

          <div style={filterFieldStyle}>
            <label style={labelStyle}>
              Grup
            </label>

            <select
              name="grup"
              defaultValue={
                params.grup || ""
              }
              style={inputStyle}
            >
              <option value="">
                Tüm Gruplar
              </option>

              {groups.map(
                (group: any) => (
                  <option
                    key={group.id}
                    value={group.id}
                  >
                    {group.name}
                  </option>
                )
              )}
            </select>
          </div>

          <div style={filterFieldStyle}>
            <label style={labelStyle}>
              Seviye
            </label>

            <select
              name="seviye"
              defaultValue={
                params.seviye || ""
              }
              style={inputStyle}
            >
              <option value="">
                Tüm Seviyeler
              </option>

              {levels.map(
                (level: any) => (
                  <option
                    key={level}
                    value={level}
                  >
                    {level}
                  </option>
                )
              )}
            </select>
          </div>

          <div style={filterFieldStyle}>
            <label style={labelStyle}>
              Yaş
            </label>
            <select
              name="yas"
              defaultValue={params.yas || ""}
              style={inputStyle}
            >
              <option value="">Tüm Yaşlar</option>
              <option value="3-5">3–5 Yaş</option>
              <option value="6-8">6–8 Yaş</option>
              <option value="9-11">9–11 Yaş</option>
              <option value="12-14">12–14 Yaş</option>
              <option value="15+">15+ / Yetişkin</option>
            </select>
          </div>

          <button
            type="submit"
            style={filterButtonStyle}
          >
            Filtrele
          </button>

          <Link
            href={`/operasyon-plani?tarih=${selectedDate}`}
            style={clearButtonStyle}
          >
            Temizle
          </Link>
        </form>
        </details>

        {params.kapsam === "tumu" && (
          <OperationStudentManager
            students={activeStudentPlans}
            coaches={coaches}
            levels={activeLevels as string[]}
          />
        )}

        {/* =================================================
            ÖZET KARTLARI
        ================================================= */}

        {params.kapsam !== "tumu" && (
        <section className="opCompactSummary" style={compactSummaryStyle}>
          <Link href={gorunumHref("seans")} style={compactStatStyle}><b>{filteredSchedules.length}</b><span>Seans</span></Link>
          <Link href={gorunumHref("egitmen")} style={compactStatStyle}><b>{shownCoachIds.size}</b><span>Eğitmen</span></Link>
          <Link href={gorunumHref("ogrenci")} style={compactStatStyle}><b>{shownStudentIds.size}</b><span>Öğrenci</span></Link>
          <Link href={gorunumHref("grup")} style={compactStatStyle}><b>{shownGroupIds.size}</b><span>Grup</span></Link>
        </section>
        )}

        {/* =================================================
            TARİH BAŞLIĞI
        ================================================= */}

        {params.kapsam !== "tumu" && (
        <section className="opDayTitle" style={dayTitleStyle}>
          <div>
            <span style={dayBadgeStyle}>
              {planScope === "hafta"
                ? "Haftalık"
                : GUNLER[selectedWeekday]}
            </span>

            <strong
              style={{
                marginLeft: 10,
              }}
            >
              {planScope === "hafta"
                ? "Tüm aktif seans planı"
                : formatDisplayDate(new Date(
                      `${selectedDate}T12:00:00+03:00`
                    ))}
            </strong>
          </div>

          <span
            style={{
              color: "#64748b",
              fontSize: 13,
            }}
          >
            {filteredSchedules.length} aktif seans
          </span>
        </section>
        )}

        {params.kapsam !== "tumu" && sharedSlots.length > 0 ? (
          <section id="ortak-seanslar" style={dailySharedSectionStyle}>
            <div style={dailySharedHeaderStyle}>
              <h2 style={dailySharedTitleStyle}>Aynı Saatteki Gruplar</h2>
              <span style={dailySharedCountStyle}>
                {sharedSlots.length} saat dilimi
              </span>
            </div>

            <div style={dailySharedGridStyle}>
              {sharedSlots.map((slot: any) => (
                <details key={slot.key} style={dailySharedCardStyle}>
                  <summary style={dailySharedSummaryStyle}>
                    <span>
                      <strong style={dailySharedTimeStyle}>
                        {GUNLER[slot.weekday]} · {slot.startTime} – {slot.endTime}
                      </strong>
                      <small style={dailySharedPoolStyle}>{slot.branchName}</small>
                    </span>
                    <span style={dailySharedSummaryRightStyle}>
                      <b>{slot.groups.length} grup</b>
                      <small>{slot.totalStudents} öğrenci · Grupları gör</small>
                    </span>
                  </summary>

                  <div style={dailySharedBodyStyle}>
                    <div style={dailySharedPrintRowStyle}>
                      <SessionRosterPrintButton
                        date={slot.date}
                        weekday={GUNLER[slot.weekday]}
                        pool={slot.branchName}
                        startTime={slot.startTime}
                        endTime={slot.endTime}
                        primaryCoach={
                          Array.from(new Set(slot.groups.map((item: any) => item.primaryCoachName).filter(Boolean))).join(", ") || null
                        }
                        backupCoach={
                          Array.from(new Set(slot.groups.map((item: any) => item.backupCoachName).filter(Boolean))).join(", ") || null
                        }
                        students={slot.groups.flatMap((item: any) =>
                          item.students.map((student: any) => ({
                            id: student.id,
                            name: adSoyad(student),
                            age: student.age,
                            level: student.swimming_level || null,
                            group: item.groupName,
                          }))
                        )}
                        label="Bu saatteki grupları yazdır"
                      />
                    </div>

                    {slot.groups.map((groupRow: any) => (
                      <details key={groupRow.scheduleId} style={dailySharedGroupStyle}>
                        <summary className="opSharedGroupSummary" style={dailySharedGroupSummaryStyle}>
                          <span>
                            <strong style={{ display: "block", overflowWrap: "anywhere" }}>
                              {groupRow.groupName.startsWith(`${slot.branchName} · `)
                                ? groupRow.groupName.slice(slot.branchName.length + 3)
                                : groupRow.groupName}
                            </strong>
                            <span className="opSharedGroupStats">
                              <strong>{groupRow.students.length ? `${groupRow.students.length} öğrenci` : "Öğrenci yok"}</strong>
                              {groupRow.capacity > 0 && <span>Kapasite {groupRow.capacity} kişi</span>}
                              {groupRow.individualCount > 0 && <span>{groupRow.individualCount} öğrencide özel eğitmen ataması</span>}
                            </span>
                            <CoachLabels {...groupRow} />
                          </span>
                          <span style={dailySharedOpenStyle}>Grubu aç ⌄</span>
                        </summary>

                        <div style={dailySharedStudentListStyle}>
                          <div style={sharedGroupActionsStyle}>
                            <Link style={dailySharedStudentLinkStyle} href={`/yoklama?date=${slot.date}&scheduleId=${groupRow.scheduleId}`}>
                              Yoklamaya Git
                            </Link>
                            <Link style={dailySharedStudentLinkStyle} href={`/operasyon-plani?tarih=${slot.date}&kapsam=gun&seans=${groupRow.scheduleId}#seans-plani`}>
                              Grup işlemleri
                            </Link>
                            {canEdit ? (
                              <Link style={dailySharedStudentLinkStyle} href={`/operasyon-plani?atama=1&tarih=${slot.date}&seans=${groupRow.scheduleId}`}>
                                Eğitmen ata
                              </Link>
                            ) : null}
                            {canEdit ? (
                              <form action={ortakSeansModuAyarla}>
                                <input type="hidden" name="schedule_id" value={groupRow.scheduleId} />
                                <input type="hidden" name="mode" value="separate" />
                                <button
                                  type="submit"
                                  style={dailySharedSeparateButtonStyle}
                                  title="Bu grubu bu ortak seansın dışında tut"
                                >
                                  Ayrı Tut
                                </button>
                              </form>
                            ) : null}
                            <SessionRosterPrintButton
                              compact
                              date={slot.date}
                              weekday={GUNLER[slot.weekday]}
                              pool={slot.branchName}
                              startTime={slot.startTime}
                              endTime={slot.endTime}
                              group={groupRow.groupName}
                              primaryCoach={groupRow.primaryCoachName}
                              backupCoach={groupRow.backupCoachName}
                              students={groupRow.students.map((student: any) => ({
                                id: student.id,
                                name: adSoyad(student),
                                age: student.age,
                                level: student.swimming_level || null,
                                group: groupRow.groupName,
                              }))}
                            />
                          </div>
                          {groupRow.students.length ? (
                            groupRow.students.map((student: any) => (
                              <div key={student.id} style={dailySharedStudentRowStyle}>
                                <span style={{ minWidth: 0 }}>
                                  <strong style={dailySharedStudentNameStyle}>
                                    {adSoyad(student)}
                                  </strong>
                                  <small style={dailySharedStudentMetaStyle}>
                                    {student.individualCoachName || groupRow.primaryCoachName || "Eğitmen atanmamış"}
                                  </small>
                                  <small style={dailySharedStudentMetaStyle}>
                                    {student.swimming_level || "Seviye yok"}
                                    {" · "}
                                    {student.age !== null ? `${student.age} yaş` : "Yaş bilgisi yok"}
                                    {" · "}
                                    {enrollmentDaysText(student.enrollment)}
                                  </small>
                                </span>
                                <Link
                                  href={`/ogrenciler/${student.id}`}
                                  style={dailySharedStudentLinkStyle}
                                >
                                  Kartı Aç
                                </Link>
                              </div>
                            ))
                          ) : (
                            <div style={smallEmptyStyle}>
                              Bu grupta bu gün için öğrenci görünmüyor.
                            </div>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {/* =================================================
            SEANSLAR
        ================================================= */}

        {params.kapsam !== "tumu" && (filteredSchedules.length ===
        0 ? (
          <section style={emptyStyle}>
            <div style={emptyIconStyle}>
              <Icons.calendar />
            </div>

            <h2>
              Bu filtrelerde seans
              bulunamadı
            </h2>

            <p>
              Tarih veya filtreleri
              değiştirerek tekrar
              deneyebilirsiniz.
            </p>
          </section>
        ) : standaloneSchedules.length > 0 ? (
          <section id="seans-plani" className="opScheduleGrid" style={scheduleGridStyle}>
            {params.seans ? (
              <Link href={`/operasyon-plani?tarih=${selectedDate}&kapsam=gun#ortak-seanslar`} style={dailySharedStudentLinkStyle}>
                Günlük Plana Dön
              </Link>
            ) : sharedSlots.length > 0 ? (
              <h2 style={dailySharedTitleStyle}>Diğer Seanslar</h2>
            ) : null}
            {standaloneSchedules.map(
              (schedule: any) => {
                const sessionWeekday = displayWeekday(schedule.weekday);
                const sessionDate = dateForWeekday(selectedDate, sessionWeekday);
                const group =
                  groupMap.get(
                    schedule.group_id
                  );

                const branch =
                  branchMap.get(
                    schedule.branch_id ||
                      group?.branch_id
                  );

                const groupMemberships =
                  memberships.filter(
                    (
                      membership: any
                    ) =>
                      membership.group_id ===
                      schedule.group_id
                  );

                let groupStudents =
                  groupMemberships
                    .filter((membership: any) => {
                      const enrollment = enrollments.find(
                        (item: any) =>
                          item.student_id === membership.student_id &&
                          item.group_id === schedule.group_id
                      );

                      return enrollmentIncludesScheduleDay(
                        enrollment,
                        Number(schedule.weekday)
                      );
                    })
                    .map(
                      (
                        membership: any
                      ) =>
                        studentMap.get(
                          membership.student_id
                        )
                    )
                    .filter(Boolean);

                if (
                  params.seviye
                ) {
                  groupStudents =
                    groupStudents.filter(
                      (
                        student: any
                      ) =>
                        student.swimming_level ===
                        params.seviye
                    );
                }

                if (params.yas) {
                  groupStudents = groupStudents.filter((student: any) =>
                    ageMatchesFilter(
                      ageOnDate(student.birth_date, sessionDate),
                      params.yas
                    )
                  );
                }

                const explicitStaff =
                  staffAssignments
                    .filter(
                      (
                        assignment: any
                      ) =>
                        assignment.schedule_id ===
                        schedule.id
                    )
                    .sort(
                      (
                        a: any,
                        b: any
                      ) =>
                        Number(
                          a.sort_order ||
                            0
                        ) -
                        Number(
                          b.sort_order ||
                            0
                        )
                    );

                const staffCoachIds =
                  new Set<string>();

                explicitStaff.forEach(
                  (
                    assignment: any
                  ) => {
                    if (
                      assignment.coach_id
                    ) {
                      staffCoachIds.add(
                        assignment.coach_id
                      );
                    }
                  }
                );

                if (
                  schedule.coach_id
                ) {
                  staffCoachIds.add(
                    schedule.coach_id
                  );
                }

                if (
                  group?.primary_coach_id
                ) {
                  staffCoachIds.add(
                    group.primary_coach_id
                  );
                }

                // Individual student allocations are not session-wide staff
                // assignments. Show them as a separate, clearly labelled fallback.
                const allocatedStudentIds = new Set(
                  groupStudents.map((student: any) => String(student.id))
                );
                const studentCoachIds = Array.from(new Set(
                  studentAssignments
                    .filter((assignment: any) =>
                      assignment.schedule_id === schedule.id &&
                      allocatedStudentIds.has(String(assignment.student_id)) &&
                      assignment.coach_id
                    )
                    .map((assignment: any) => String(assignment.coach_id))
                ));
                const sessionCoaches = Array.from(staffCoachIds)
                  .map((id) => coachMap.get(id))
                  .filter(Boolean);
                const studentAllocationCoaches = studentCoachIds
                  .map((id) => coachMap.get(id))
                  .filter(Boolean);

                const coachNames = scheduleCoaches(schedule);
                const { primaryCoachName, backupCoachName } = coachNames;

                const sessionStudentAssignments =
                  studentAssignments.filter(
                    (
                      assignment: any
                    ) =>
                      assignment.schedule_id ===
                      schedule.id
                  );

                const levelsInSession =
                  Array.from(
                    new Set(
                      groupStudents
                        .map(
                          (
                            student: any
                          ) =>
                            student.swimming_level
                        )
                        .filter(Boolean)
                    )
                  );

                const capacity =
                  Number(
                    group?.capacity ||
                      0
                  );

                const occupancy =
                  capacity > 0
                    ? Math.round(
                        (groupStudents.length /
                          capacity) *
                          100
                      )
                    : 0;

                return (
                  <details
                    key={schedule.id}
                    style={sessionCardStyle}
                    open={filteredSchedules.length === 1}
                  >
                    {/* =====================================
                        SEANS BAŞLIĞI
                    ===================================== */}

                    <summary
                      className="opSessionSummary"
                      style={{
                        ...sessionHeaderStyle,
                        ...sessionSummaryStyle,
                      }}
                    >
                      <div className="opSessionTime" style={sessionTimeBlockStyle}>
                        <strong style={sessionTimeTextStyle}>
                          {saatGoster(schedule.start_time)} – {saatGoster(schedule.end_time)}
                        </strong>
                        <span style={sessionDayTextStyle}>
                          {GUNLER[sessionWeekday] || "Ders"}
                        </span>
                      </div>

                      <div className="opSessionMeta" style={sessionSummaryItemStyle}>
                        <span style={sessionSummaryLabelStyle}>HAVUZ</span>
                        <strong>{branch?.name || "Şube Belirtilmemiş"}</strong>
                      </div>

                      <div className="opSessionMeta" style={sessionSummaryItemStyle}>
                        <span style={sessionSummaryLabelStyle}>GRUP</span>
                        <strong>{group?.name || "Grup Atanmamış"}</strong>
                        {group?.course_type ? (
                          <small style={sessionSummarySubStyle}>{group.course_type}</small>
                        ) : null}
                      </div>

                      <div className="opSessionMeta" style={sessionSummaryItemStyle}>
                        <CoachLabels {...coachNames} />
                        {studentAllocationCoaches.length > 0 && (
                          <small style={sessionSummarySubStyle}>
                            Öğrenci bazlı atama: {studentAllocationCoaches
                              .map((coach: any) => coach.full_name || coach.email || "Eğitmen")
                              .join(", ")}
                          </small>
                        )}
                      </div>

                      <div className="opSessionMeta opSessionStudentMetric" style={sessionStudentMetricStyle}>
                        <span style={sessionSummaryLabelStyle}>ÖĞRENCİ</span>
                        <strong style={sessionStudentValueStyle}>{groupStudents.length}</strong>
                        {capacity > 0 && <small style={sessionSummarySubStyle}>Kapasite {capacity} kişi</small>}
                      </div>

                      <div className="opSessionLevels" style={sessionLevelWrapStyle}>
                        {levelsInSession.length ? (
                          levelsInSession.slice(0, 2).map((level: any) => (
                            <span key={level} style={levelBadgeStyle}>{level}</span>
                          ))
                        ) : (
                          <span style={mutedTextStyle}>Seviye yok</span>
                        )}
                      </div>

                      <span className="opSessionChevron" style={sessionChevronStyle}>⌄</span>
                    </summary>

                    {canEdit && sharedModeOf(schedule.id) === "separate" && (
                      <form action={ortakSeansModuAyarla} style={dailySharedSeparatedRowStyle}>
                        <input type="hidden" name="schedule_id" value={schedule.id} />
                        <input type="hidden" name="mode" value="shared" />
                        <strong>Bu grup ayrı planlanıyor</strong>
                        <button type="submit" style={dailySharedJoinButtonStyle}>Ortak Seansa Al</button>
                      </form>
                    )}

                    {/* =====================================
                        SEVİYE + KAPASİTE
                    ===================================== */}

                    <div
                      style={
                        sessionInfoBarStyle
                      }
                    >
                      <div>
                        <span
                          style={
                            infoTitleStyle
                          }
                        >
                          Seviyeler
                        </span>

                        <div
                          style={
                            badgeWrapStyle
                          }
                        >
                          {levelsInSession.length >
                          0 ? (
                            levelsInSession.map(
                              (
                                level: any
                              ) => (
                                <span
                                  key={
                                    level
                                  }
                                  style={
                                    levelBadgeStyle
                                  }
                                >
                                  {level}
                                </span>
                              )
                            )
                          ) : (
                            <span
                              style={
                                mutedTextStyle
                              }
                            >
                              Seviye bilgisi yok
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <span
                          style={
                            infoTitleStyle
                          }
                        >
                          Kapasite
                        </span>

                        <strong>
                          {capacity > 0 ? `${capacity} kişi` : "Belirtilmemiş"}
                        </strong>

                        {capacity >
                          0 && (
                          <span
                            style={{
                              marginLeft:
                                8,
                              color:
                                occupancy >=
                                100
                                  ? "#dc2626"
                                  : occupancy >=
                                    80
                                  ? "#d97706"
                                  : "#16a34a",
                              fontSize:
                                12,
                              fontWeight:
                                800,
                            }}
                          >
                            %{occupancy}
                          </span>
                        )}
                      </div>
                    </div>

                    {canEdit && (
                      <section style={sessionOperationBarStyle}>
                        <div style={sessionOperationHeadStyle}>
                          <div>
                            <strong>Seans İşlemleri</strong>
                            <span>Bu seans için yapılacak işlem tüm bağlı ekranlara merkezi olarak yansır.</span>
                          </div>
                          <span style={sessionReadyBadgeStyle}>Planlı Seans</span>
                        </div>
                        <div style={sessionOperationButtonsStyle}>
                          <Link
                            href={`/ders-operasyonlari?groupId=${schedule.group_id}&scheduleId=${schedule.id}&date=${sessionDate}&mode=cancel`}
                            style={sessionDangerButtonStyle}
                          >
                            <span>×</span>
                            <span><b>Ders Yapılmadı</b><small>Normal hak düşmesin</small></span>
                          </Link>
                          <Link
                            href={`/ders-operasyonlari?groupId=${schedule.group_id}&scheduleId=${schedule.id}&date=${sessionDate}&mode=compensation`}
                            style={sessionPurpleButtonStyle}
                          >
                            <span>↻</span>
                            <span><b>Telafi Planla</b><small>Telafi hakkı / seansı oluştur</small></span>
                          </Link>
                          <Link
                            href={`/yoklama?date=${sessionDate}&scheduleId=${schedule.id}`}
                            style={sessionNeutralButtonStyle}
                          >
                            <span>✓</span>
                            <span><b>Yoklamaya Git</b><small>Katılım durumunu kaydet</small></span>
                          </Link>
                        </div>
                      </section>
                    )}

                    {/* =====================================
                        PERSONEL ATAMA
                    ===================================== */}

                    {canEdit && (
                      <section
                        style={
                          assignmentPanelStyle
                        }
                      >
                        <div
                          style={
                            assignmentTitleStyle
                          }
                        >
                          Seans Eğitmeni Ataması
                        </div>
                        <Link href="/gruplar" style={{ color: "#1769e8", fontSize: 13 }}>
                          Grup eğitmenlerini yönet
                        </Link>

                        <form
                          action={
                            personelAta
                          }
                          style={
                            assignmentFormStyle
                          }
                        >
                          <input
                            type="hidden"
                            name="schedule_id"
                            value={
                              schedule.id
                            }
                          />

                          <select
                            name="assignment_role"
                            required
                            style={
                              compactInputStyle
                            }
                            defaultValue="coach"
                          >
                            <option value="coach">Ana Eğitmen</option>
                            <option value="backup">Yedek Eğitmen</option>
                          </select>

                          <select
                            name="coach_id"
                            required
                            style={
                              compactInputStyle
                            }
                            defaultValue=""
                          >
                            <option
                              value=""
                              disabled
                            >
                              Eğitmen seç
                            </option>

                            {coaches.map(
                              (
                                coach: any
                              ) => (
                                <option
                                  key={
                                    coach.id
                                  }
                                  value={
                                    coach.id
                                  }
                                >
                                  {coach.full_name ||
                                    coach.email ||
                                    "Eğitmen"}
                                </option>
                              )
                            )}
                          </select>

                          <button
                            type="submit"
                            style={
                              compactPrimaryButtonStyle
                            }
                          >
                            + Ata / Güncelle
                          </button>
                        </form>
                      </section>
                    )}

                    {["owner", "admin"].includes(profile.role) && (
                      <section style={{ padding: "12px 0" }}>
                        <strong style={{ display: "block", marginBottom: 8 }}>Kulvar planı</strong>
                        <form action={kulvarKaydet} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                          <input type="hidden" name="schedule_id" value={schedule.id} />
                          <input name="lane_label" aria-label="Kulvar veya havuz bölümü" maxLength={80}
                            placeholder="Örn. Kulvar 1-2 / Eğitim havuzu"
                            defaultValue={sharedPreferences.find((item: any) => item.schedule_id === schedule.id)?.lane_label || ""}
                            style={{ ...compactInputStyle, flex: "1 1 180px" }} />
                          <button type="submit" style={compactPrimaryButtonStyle}>Kulvarı kaydet</button>
                        </form>
                      </section>
                    )}

                    {/* =====================================
                        EĞİTMEN KARTLARI
                    ===================================== */}

                    <section>
                      <div
                        style={
                          sectionTitleStyle
                        }
                      >
                        Eğitmen Dağılımı
                      </div>

                      {sessionCoaches.length ===
                      0 ? (
                        <div
                          style={
                            smallEmptyStyle
                          }
                        >
                          Bu seansa henüz
                          eğitmen atanmadı.
                        </div>
                      ) : (
                        <div
                          style={
                            coachGridStyle
                          }
                        >
                          {sessionCoaches.map(
                            (
                              coach: any
                            ) => {
                              const coachStudents =
                                groupStudents.filter(
                                  (
                                    student: any
                                  ) => {
                                    const assigned =
                                      sessionStudentAssignments.find(
                                        (
                                          assignment: any
                                        ) =>
                                          assignment.student_id ===
                                          student.id
                                      );

                                    /*
                                     * Öğrenci özel olarak
                                     * başka hocaya atanmadıysa,
                                     * varsayılan grup/seans
                                     * eğitmeninde gösterilebilir.
                                     */
                                    if (
                                      assigned?.coach_id
                                    ) {
                                      return (
                                        assigned.coach_id ===
                                        coach.id
                                      );
                                    }

                                    const defaultCoachId =
                                      schedule.coach_id ||
                                      group?.primary_coach_id;

                                    return (
                                      defaultCoachId ===
                                      coach.id
                                    );
                                  }
                                );

                              const explicitAssignment =
                                explicitStaff.find(
                                  (
                                    assignment: any
                                  ) =>
                                    assignment.coach_id ===
                                    coach.id
                                );

                              return (
                                <div
                                  key={
                                    coach.id
                                  }
                                  style={
                                    coachCardStyle
                                  }
                                >
                                  <div
                                    style={
                                      coachHeaderStyle
                                    }
                                  >
                                    <div
                                      style={
                                        coachAvatarStyle
                                      }
                                    >
                                      {initials(
                                        coach.full_name
                                      )}
                                    </div>

                                    <div
                                      style={{
                                        flex: 1,
                                      }}
                                    >
                                      <strong
                                        style={
                                          coachNameStyle
                                        }
                                      >
                                        {coach.full_name ||
                                          coach.email ||
                                          "Eğitmen"}
                                      </strong>

                                      <span
                                        style={
                                          coachMetaStyle
                                        }
                                      >
                                        {explicitAssignment?.assignment_role === "backup"
                                          ? "Yedek Eğitmen"
                                          : "Ana Eğitmen"}
                                        {" · "}
                                        {coachStudents.length} öğrenci
                                      </span>
                                    </div>

                                    {explicitAssignment &&
                                      canEdit && (
                                        <form
                                          action={
                                            personelCikar
                                          }
                                        >
                                          <input
                                            type="hidden"
                                            name="assignment_id"
                                            value={
                                              explicitAssignment.id
                                            }
                                          />

                                          <button
                                            type="submit"
                                            title="Seans atamasından çıkar"
                                            style={
                                              removeButtonStyle
                                            }
                                          >
                                            ×
                                          </button>
                                        </form>
                                      )}
                                  </div>

                                  {explicitAssignment?.lane_label && (
                                    <div
                                      style={
                                        laneStyle
                                      }
                                    >
                                      Kulvar:{" "}
                                      {
                                        explicitAssignment.lane_label
                                      }
                                    </div>
                                  )}

                                  <div
                                    style={
                                      studentMiniListStyle
                                    }
                                  >
                                    {coachStudents.length >
                                    0 ? (
                                      coachStudents
                                        .slice(
                                          0,
                                          8
                                        )
                                        .map(
                                          (
                                            student: any
                                          ) => (
                                            <div
                                              key={
                                                student.id
                                              }
                                              style={
                                                studentMiniRowStyle
                                              }
                                            >
                                              <span>
                                                {adSoyad(
                                                  student
                                                )}
                                                {" · "}
                                                {ageOnDate(student.birth_date, sessionDate) !== null
                                                  ? `${ageOnDate(student.birth_date, sessionDate)} yaş`
                                                  : "Yaş yok"}
                                              </span>

                                              <b>
                                                {student.swimming_level ||
                                                  "Seviye yok"}
                                              </b>
                                            </div>
                                          )
                                        )
                                    ) : (
                                      <span
                                        style={
                                          mutedTextStyle
                                        }
                                      >
                                        Henüz öğrenci
                                        atanmadı.
                                      </span>
                                    )}

                                    {coachStudents.length >
                                      8 && (
                                      <div
                                        style={
                                          moreStudentsStyle
                                        }
                                      >
                                        +
                                        {coachStudents.length -
                                          8}{" "}
                                        öğrenci daha
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            }
                          )}
                        </div>
                      )}
                    </section>

                    {/* =====================================
                        TÜM ÖĞRENCİLER
                    ===================================== */}

                    <section
                      style={{
                        marginTop: 22,
                      }}
                    >
                      <div
                        style={
                          sectionTitleStyle
                        }
                      >
                        Öğrenciler
                      </div>

                      <div
                        style={
                          studentGridStyle
                        }
                      >
                        {groupStudents.map(
                          (
                            student: any
                          ) => {
                            const studentAssignment =
                              sessionStudentAssignments.find(
                                (
                                  assignment: any
                                ) =>
                                  assignment.student_id ===
                                  student.id
                              );

                            const assignedCoach =
                              studentAssignment?.coach_id
                                ? coachMap.get(
                                    studentAssignment.coach_id
                                  )
                                : null;

                            return (
                              <div
                                key={
                                  student.id
                                }
                                style={
                                  studentCardStyle
                                }
                              >
                                <div
                                  style={
                                    studentTopStyle
                                  }
                                >
                                  <div>
                                    <strong
                                      style={
                                        studentNameStyle
                                      }
                                    >
                                      {adSoyad(
                                        student
                                      )}
                                    </strong>

                                    <span
                                      style={
                                        studentNumberStyle
                                      }
                                    >
                                      {student.student_number ||
                                        "Öğrenci No Yok"}
                                      {" · "}
                                      {ageOnDate(student.birth_date, sessionDate) !== null
                                        ? `${ageOnDate(student.birth_date, sessionDate)} yaş`
                                        : "Yaş bilgisi yok"}
                                    </span>
                                  </div>

                                  <span
                                    style={
                                      levelBadgeStyle
                                    }
                                  >
                                    {student.swimming_level ||
                                      "Seviye Yok"}
                                  </span>
                                </div>

                                {assignedCoach && (
                                  <div
                                    style={
                                      assignedCoachStyle
                                    }
                                  >
                                    Eğitmen:{" "}
                                    <strong>
                                      {assignedCoach.full_name}
                                    </strong>
                                  </div>
                                )}

                                {student.medical_note && (
                                  <div
                                    style={
                                      medicalWarningStyle
                                    }
                                  >
                                    Sağlık Notu:{" "}
                                    {
                                      student.medical_note
                                    }
                                  </div>
                                )}

                                <div
                                  style={
                                    studentActionsStyle
                                  }
                                >
                                  <Link
                                    href={`/ogrenciler/${student.id}`}
                                    style={
                                      studentLinkStyle
                                    }
                                  >
                                    Öğrenci Kartı
                                  </Link>

                                  {canEdit && (
                                    <>
                                    <StudentAssignmentSelect
                                      action={ogrenciAta}
                                      name="coach_id"
                                      value={studentAssignment?.coach_id || ""}
                                      label="Eğitmen"
                                      emptyLabel="Eğitmen atanmamış / atamayı kaldır"
                                      options={coaches.map((coach: any) => ({ value: coach.id, label: coach.full_name || coach.email || "Eğitmen" }))}
                                      fields={{ schedule_id: schedule.id, student_id: student.id, group_id: schedule.group_id || "", branch_id: schedule.branch_id || group?.branch_id || "" }}
                                    />
                                    <StudentAssignmentSelect
                                      action={ogrenciSeviyeAta}
                                      name="level"
                                      value={student.swimming_level || ""}
                                      label="Yüzme seviyesi"
                                      emptyLabel="Seviye seç"
                                      allowEmpty={false}
                                      options={activeLevels.map((level: any) => ({ value: String(level), label: String(level) }))}
                                      fields={{ student_id: student.id }}
                                    />
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          }
                        )}
                      </div>
                    </section>

                    {/* =====================================
                        GRUP DEĞİŞTİR
                    ===================================== */}

                    {canEdit && (
                      <section
                        style={
                          footerActionsStyle
                        }
                      >
                        <form
                          action={
                            grupAta
                          }
                          style={
                            assignmentFormStyle
                          }
                        >
                          <input
                            type="hidden"
                            name="schedule_id"
                            value={
                              schedule.id
                            }
                          />

                          <select
                            name="group_id"
                            required
                            defaultValue={
                              schedule.group_id ||
                              ""
                            }
                            style={
                              compactInputStyle
                            }
                          >
                            <option value="">
                              Grup seç
                            </option>

                            {groups
                              .filter(
                                (
                                  candidate: any
                                ) =>
                                  !schedule.branch_id ||
                                  candidate.branch_id ===
                                    schedule.branch_id
                              )
                              .map(
                                (
                                  candidate: any
                                ) => (
                                  <option
                                    key={
                                      candidate.id
                                    }
                                    value={
                                      candidate.id
                                    }
                                  >
                                    {candidate.name}
                                  </option>
                                )
                              )}
                          </select>

                          <button
                            type="submit"
                            style={
                              compactSecondaryButtonStyle
                            }
                          >
                            Grup Ata / Değiştir
                          </button>
                        </form>

                        <div style={footerRightActionsStyle}>
                          <SessionRosterPrintButton
                            date={sessionDate}
                            weekday={GUNLER[sessionWeekday] || "Ders"}
                            pool={branch?.name || "Şube / havuz"}
                            startTime={saatGoster(schedule.start_time)}
                            endTime={saatGoster(schedule.end_time)}
                            group={group?.name || null}
                            primaryCoach={primaryCoachName}
                            backupCoach={backupCoachName}
                            students={groupStudents
                              .slice()
                              .sort((a: any, b: any) =>
                                adSoyad(a).localeCompare(adSoyad(b), "tr")
                              )
                              .map((student: any) => ({
                                id: student.id,
                                name: adSoyad(student),
                                age: ageOnDate(student.birth_date, sessionDate),
                                level: student.swimming_level || null,
                                group: group?.name || null,
                              }))}
                            label="Seans Çıktısı"
                          />

                          <Link
                            href={`/yoklama?date=${sessionDate}&scheduleId=${schedule.id}`}
                            style={
                              attendanceButtonStyle
                            }
                          >
                            <Icons.check />
                            Yoklama Al
                          </Link>
                        </div>
                      </section>
                    )}
                  </details>
                );
              }
            )}
          </section>
        ) : null)}
        </div>
      </main>
    </>
  );
}

/* =========================================================
   KÜÇÜK BİLEŞENLER
========================================================= */

function SummaryCard({
  label,
  value,
  icon,
  href,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  href: string;
}) {
  return (
    <Link
      href={href}
      style={summaryCardLinkStyle}
      title={`${label} görünümünü aç`}
    >
      <div style={summaryIconStyle}>
        {icon}
      </div>

      <div style={{ flex: 1 }}>
        <span style={summaryLabelStyle}>
          {label}
        </span>

        <strong style={summaryValueStyle}>
          {value}
        </strong>
      </div>

      <span style={summaryArrowStyle}>→</span>
    </Link>
  );
}

function MiniStat({
  value,
  label,
}: {
  value: number;
  label: string;
}) {
  return (
    <div style={miniStatStyle}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

/* =========================================================
   STİLLER
========================================================= */

const compactSummaryStyle = { display:"grid", gridTemplateColumns:"repeat(4,minmax(0,1fr))", gap:7, margin:"10px 0 12px" } as const;
const compactStatStyle = { display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:2, minHeight:54, background:"#fff", border:"1px solid #dce7f5", borderRadius:13, textDecoration:"none", color:"#13233f" } as const;

const sessionOperationBarStyle = { margin:"14px 0", padding:13, border:"1px solid #dce7f5", borderRadius:15, background:"#f8fbff" } as const;
const sessionOperationHeadStyle = { display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:10, marginBottom:10 } as const;
const sessionReadyBadgeStyle = { fontSize:10, fontWeight:850, color:"#1769e8", background:"#eaf3ff", border:"1px solid #cfe1fb", padding:"6px 8px", borderRadius:999, whiteSpace:"nowrap" } as const;
const sessionOperationButtonsStyle = { display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))", gap:8 } as const;
const sessionBaseButtonStyle = { display:"flex", alignItems:"center", gap:9, minHeight:54, padding:"9px 11px", borderRadius:12, textDecoration:"none", border:"1px solid #dce7f5", fontSize:12 } as const;
const sessionDangerButtonStyle = { ...sessionBaseButtonStyle, color:"#a43a22", background:"#fff7f3", borderColor:"#ffd5c7" } as const;
const sessionPurpleButtonStyle = { ...sessionBaseButtonStyle, color:"#6d36c9", background:"#f8f4ff", borderColor:"#e2d5ff" } as const;
const sessionNeutralButtonStyle = { ...sessionBaseButtonStyle, color:"#174a87", background:"#fff", borderColor:"#cfe0f5" } as const;

const scopeSwitchStyle = { display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))", gap:10, marginBottom:14 } as const;
const scopeButtonStyle = { display:"flex", alignItems:"center", gap:11, minHeight:72, padding:"12px 14px", border:"1px solid #dce7f5", borderRadius:14, background:"#fbfdff", color:"#38516f", textDecoration:"none", minWidth:0, boxShadow:"0 3px 10px rgba(15,23,42,.025)" } as const;
const scopeTextStyle = { display:"flex", minWidth:0, flexDirection:"column", gap:3, lineHeight:1.25 } as const;
const scopeIconStyle = { width:38, height:38, borderRadius:11, display:"grid", placeItems:"center", flexShrink:0, background:"#eaf3ff", border:"1px solid #d7e7fb", color:"#1769e8" } as const;
const scopeIconActiveStyle = { background:"rgba(255,255,255,.16)", border:"1px solid rgba(255,255,255,.22)", color:"#fff" } as const;
const scopeButtonActiveStyle = { ...scopeButtonStyle, borderColor:"#1769e8", background:"linear-gradient(135deg,#1769e8 0%,#0f5fd8 100%)", color:"#fff", boxShadow:"0 8px 18px rgba(23,105,232,.18)" } as const;

const controlPanelStyle = { background:"#fff", border:"1px solid #d9e4f2", borderRadius:18, padding:14, marginBottom:12 } as const;
const controlPanelHeaderStyle = { display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, marginBottom:10, flexWrap:"wrap" } as const;
const controlPanelTitleStyle = { fontSize:15, color:"#13233f" } as const;
const controlPanelTextStyle = { margin:"3px 0 0", color:"#718096", fontSize:11 } as const;
const controlDateBadgeStyle = { fontSize:11, fontWeight:800, color:"#1769e8", background:"#eef5ff", padding:"7px 9px", borderRadius:10 } as const;
const filterDetailsStyle = { background:"#fff", border:"1px solid #d9e4f2", borderRadius:18, marginBottom:14, overflow:"hidden" } as const;
const filterSummaryStyle = { display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, padding:"14px 16px", cursor:"pointer", color:"#13233f", fontSize:13 } as const;
const filterSummaryTextStyle = { color:"#7a899f", fontWeight:500 } as const;
const filterSummaryBadgeStyle = { fontSize:10, fontWeight:800, color:"#1769e8", background:"#eef5ff", padding:"6px 8px", borderRadius:9 } as const;
const filterPanelCompactStyle: React.CSSProperties = { display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(155px,1fr))", gap:10, alignItems:"end", background:"#fff", padding:16, border:0, borderTop:"1px solid #edf2f8", borderRadius:0, margin:0, boxShadow:"none" };

const operationCenterStyle = { background: "#fff", border: "1px solid #d9e4f2", borderRadius: 20, padding: 18, marginBottom: 18, boxShadow: "0 8px 28px rgba(31,76,135,.06)" } as const;
const operationCenterHeaderStyle = { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 } as const;
const operationCenterEyebrowStyle = { fontSize: 10, fontWeight: 900, letterSpacing: ".12em", color: "#1769e8", marginBottom: 5 } as const;
const operationCenterTitleStyle = { display: "block", fontSize: 18, color: "#13233f" } as const;
const operationCenterTextStyle = { margin: "6px 0 0", color: "#65758d", fontSize: 12, lineHeight: 1.45, maxWidth: 720 } as const;
const liveBadgeStyle = { flexShrink: 0, fontSize: 10, fontWeight: 900, color: "#16824b", background: "#eaf8f0", border: "1px solid #ccebd9", padding: "7px 9px", borderRadius: 999 } as const;
const operationActionGridStyle = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 } as const;
const operationActionStyle = { minHeight: 78, display: "flex", alignItems: "center", gap: 12, textDecoration: "none", background: "#fbfdff", border: "1px solid #dce7f5", borderRadius: 15, padding: "13px 14px", color: "#13233f", boxShadow:"0 4px 14px rgba(15,23,42,.035)" } as const;
const operationActionPrimaryStyle = { ...operationActionStyle, background: "linear-gradient(135deg,#1769e8 0%,#0f5fd8 100%)", borderColor: "#1769e8", color: "#fff", boxShadow:"0 8px 20px rgba(23,105,232,.18)" } as const;
const operationIconStyle = { width: 40, height: 40, borderRadius: 11, display: "grid", placeItems: "center", background: "#eaf3ff", color:"#1769e8", border:"1px solid #d8e8fb", flexShrink: 0 } as const;
const operationIconPrimaryStyle = { background:"rgba(255,255,255,.16)", color:"#fff", border:"1px solid rgba(255,255,255,.22)" } as const;
const operationActionTextStyle = { display:"flex", minWidth:0, flexDirection:"column", gap:3, lineHeight:1.25 } as const;
const operationArrowStyle = { marginLeft: "auto", fontSize: 20, fontWeight: 800 } as const;

const pageStyle: React.CSSProperties = {
  minHeight: "100vh",
  background:
    "linear-gradient(180deg,#f5f8fd 0%,#edf3f9 100%)",
  color: "#13233f",
  padding: "28px",
};

const containerStyle: React.CSSProperties = {
  maxWidth: 1580,
  margin: "0 auto",
};

const topAreaStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "space-between",
  gap: 20,
  flexWrap: "wrap",
  marginBottom: 22,
};

const eyebrowStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 900,
  letterSpacing: 1.5,
  color: "#1769e8",
  marginBottom: 7,
};

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 34,
  letterSpacing: "-0.8px",
};

const subtitleStyle: React.CSSProperties = {
  margin: "7px 0 0",
  color: "#64748b",
  fontSize: 14,
};

const topButtonsStyle: React.CSSProperties = {
  display: "flex",
  gap: 9,
  flexWrap: "wrap",
};

const primaryButtonStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "11px 15px",
  background: "#1769e8",
  color: "#fff",
  borderRadius: 11,
  textDecoration: "none",
  fontWeight: 800,
  fontSize: 13,
};

const secondaryButtonStyle: React.CSSProperties = {
  ...primaryButtonStyle,
  background: "#fff",
  color: "#1769e8",
  border: "1px solid #dce5f2",
};

const backButtonStyle = secondaryButtonStyle;

const filterPanelStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fit,minmax(155px,1fr))",
  gap: 10,
  alignItems: "end",
  background: "#fff",
  border: "1px solid #e1e8f2",
  borderRadius: 18,
  padding: 16,
  marginBottom: 16,
};

const filterFieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
};

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 900,
  color: "#64748b",
  letterSpacing: 0.7,
  textTransform: "uppercase",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 40,
  border: "1px solid #dce5f2",
  borderRadius: 10,
  padding: "0 11px",
  background: "#fff",
  color: "#13233f",
  fontSize: 12,
};

const filterButtonStyle: React.CSSProperties = {
  height: 40,
  border: 0,
  borderRadius: 10,
  background: "#1769e8",
  color: "#fff",
  fontWeight: 850,
  cursor: "pointer",
};

const clearButtonStyle: React.CSSProperties = {
  height: 40,
  borderRadius: 10,
  border: "1px solid #dce5f2",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  color: "#64748b",
  textDecoration: "none",
  fontSize: 12,
  fontWeight: 800,
};

const summaryGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fit,minmax(190px,1fr))",
  gap: 12,
  marginBottom: 16,
};

const summaryCardLinkStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e1e8f2",
  borderRadius: 16,
  padding: 16,
  display: "flex",
  alignItems: "center",
  gap: 12,
  textDecoration: "none",
  color: "inherit",
  cursor: "pointer",
  boxShadow: "0 6px 18px rgba(15,23,42,0.035)",
};

const summaryArrowStyle: React.CSSProperties = {
  marginLeft: "auto",
  color: "#1769e8",
  fontSize: 18,
  fontWeight: 900,
};

const summaryIconStyle: React.CSSProperties = {
  width: 42,
  height: 42,
  borderRadius: 12,
  background: "#edf5ff",
  color: "#1769e8",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const summaryLabelStyle: React.CSSProperties = {
  display: "block",
  color: "#64748b",
  fontSize: 11,
  fontWeight: 750,
};

const summaryValueStyle: React.CSSProperties = {
  display: "block",
  fontSize: 23,
  marginTop: 2,
};

const dayTitleStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e1e8f2",
  borderRadius: 14,
  padding: "13px 16px",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  marginBottom: 14,
};

const dayBadgeStyle: React.CSSProperties = {
  padding: "6px 9px",
  background: "#edf5ff",
  color: "#1769e8",
  borderRadius: 8,
  fontSize: 11,
  fontWeight: 900,
};

const scheduleGridStyle: React.CSSProperties = {
  display: "grid",
  // İki kolonlu masaüstü görünümünde kart içeriğinin taşmaması için
  // minimum kart genişliği ve kolonlar birlikte dengelenir.
  gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,620px),1fr))",
  gap: 14,
};

const sessionCardStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #dfe7f1",
  borderRadius: 16,
  padding: 0,
  overflow: "hidden",
  boxShadow: "0 5px 18px rgba(15,23,42,0.035)",
};

const sessionHeaderStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "90px minmax(0,.82fr) minmax(0,1.35fr) minmax(0,1fr) 62px minmax(52px,.58fr) 18px",
  alignItems: "center",
  gap: 8,
  padding: "14px 14px",
  borderBottom: "1px solid #edf1f6",
  background: "#fff",
  minHeight: 86,
};

const sessionSummaryStyle: React.CSSProperties = {
  cursor: "pointer",
  listStyle: "none",
  WebkitTapHighlightColor: "transparent",
};

const sessionTimeBlockStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  minWidth: 0,
};

const sessionTimeTextStyle: React.CSSProperties = {
  fontSize: 16,
  color: "#13233f",
  whiteSpace: "nowrap",
};

const sessionDayTextStyle: React.CSSProperties = {
  fontSize: 10,
  color: "#7a899f",
};

const sessionSummaryItemStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 3,
  minWidth: 0,
  fontSize: 12,
  lineHeight: 1.28,
  overflow: "hidden",
  overflowWrap: "anywhere",
};

const sessionSummaryLabelStyle: React.CSSProperties = {
  fontSize: 8,
  fontWeight: 900,
  letterSpacing: ".07em",
  color: "#94a3b8",
};

const sessionSummarySubStyle: React.CSSProperties = {
  fontSize: 10,
  color: "#7a899f",
};

const sessionLevelWrapStyle: React.CSSProperties = {
  display: "flex",
  gap: 4,
  flexWrap: "wrap",
  justifyContent: "flex-end",
  minWidth: 0,
  overflow: "hidden",
};

const sessionChevronStyle: React.CSSProperties = {
  fontSize: 18,
  color: "#1769e8",
  fontWeight: 900,
  lineHeight: 1,
  textAlign: "center",
};

const coachLabelsStyle: React.CSSProperties = {
  display: "grid",
  gap: 3,
  marginTop: 5,
  color: "#334155",
  fontSize: 12,
  lineHeight: 1.4,
  overflowWrap: "anywhere",
};

const sessionStudentMetricStyle: React.CSSProperties = {
  ...sessionSummaryItemStyle,
  alignItems: "center",
  justifyContent: "center",
  padding: "6px 5px",
  borderRadius: 10,
  background: "#f8fbff",
  border: "1px solid #e3edf8",
  textAlign: "center",
};

const sessionStudentValueStyle: React.CSSProperties = {
  fontSize: 13,
  color: "#13233f",
  lineHeight: 1,
};

const sessionCoachLineStyle: React.CSSProperties = {
  display: "none",
};

const poolLabelStyle: React.CSSProperties = {
  color: "#1769e8",
  display: "flex",
  alignItems: "center",
  gap: 6,
  fontSize: 11,
  fontWeight: 900,
  letterSpacing: 0.5,
};

const sessionTitleStyle: React.CSSProperties = {
  margin: "7px 0 3px",
  fontSize: 25,
};

const sessionSubtitleStyle: React.CSSProperties = {
  margin: 0,
  color: "#64748b",
  fontSize: 13,
};

const sessionHeaderStatsStyle: React.CSSProperties = {
  display: "flex",
  gap: 7,
};

const miniStatStyle: React.CSSProperties = {
  minWidth: 62,
  background: "#f7f9fc",
  border: "1px solid #e7edf5",
  borderRadius: 11,
  padding: "8px 9px",
  textAlign: "center",
};

const sessionInfoBarStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
  padding: "13px 0",
};

const infoTitleStyle: React.CSSProperties = {
  display: "block",
  fontSize: 9,
  fontWeight: 900,
  color: "#94a3b8",
  letterSpacing: 0.7,
  marginBottom: 5,
};

const badgeWrapStyle: React.CSSProperties = {
  display: "flex",
  gap: 5,
  flexWrap: "wrap",
};

const levelBadgeStyle: React.CSSProperties = {
  display: "inline-flex",
  padding: "4px 7px",
  background: "#eef5ff",
  border: "1px solid #dbeafe",
  color: "#1769e8",
  borderRadius: 7,
  fontSize: 10,
  fontWeight: 850,
};

const assignmentPanelStyle: React.CSSProperties = {
  background: "#f8fbff",
  border: "1px solid #dfeaf9",
  borderRadius: 13,
  padding: 12,
  marginBottom: 17,
};

const assignmentTitleStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 900,
  color: "#475569",
  marginBottom: 8,
  textTransform: "uppercase",
  letterSpacing: 0.6,
};

const assignmentFormStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(min(100%,280px),1fr) auto",
  gap: 10,
  alignItems: "stretch",
};

const compactInputStyle: React.CSSProperties = {
  width: "100%",
  minWidth: 0,
  minHeight: 44,
  border: "1px solid #dce5f2",
  borderRadius: 9,
  padding: "0 10px",
  background: "#fff",
  fontSize: 12,
  flex: 1,
};

const compactPrimaryButtonStyle: React.CSSProperties = {
  minHeight: 44,
  border: 0,
  borderRadius: 9,
  padding: "0 13px",
  background: "#1769e8",
  color: "#fff",
  fontSize: 11,
  fontWeight: 850,
  cursor: "pointer",
};

const compactSecondaryButtonStyle: React.CSSProperties = {
  ...compactPrimaryButtonStyle,
  background: "#eef5ff",
  color: "#1769e8",
  border: "1px solid #dbeafe",
};

const sectionTitleStyle: React.CSSProperties = {
  marginBottom: 9,
  color: "#334155",
  fontSize: 11,
  fontWeight: 900,
  textTransform: "uppercase",
  letterSpacing: 0.7,
};

const coachGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fit,minmax(220px,1fr))",
  gap: 9,
};

const coachCardStyle: React.CSSProperties = {
  border: "1px solid #e1e8f2",
  borderRadius: 14,
  padding: 12,
  background: "#fbfcfe",
};

const coachHeaderStyle: React.CSSProperties = {
  display: "flex",
  gap: 9,
  alignItems: "center",
};

const coachAvatarStyle: React.CSSProperties = {
  width: 38,
  height: 38,
  borderRadius: 11,
  background: "#1769e8",
  color: "#fff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 11,
  fontWeight: 900,
};

const coachNameStyle: React.CSSProperties = {
  display: "block",
  fontSize: 13,
};

const coachMetaStyle: React.CSSProperties = {
  display: "block",
  marginTop: 2,
  color: "#64748b",
  fontSize: 10,
};

const removeButtonStyle: React.CSSProperties = {
  width: 27,
  height: 27,
  border: "1px solid #fecaca",
  borderRadius: 8,
  background: "#fff1f2",
  color: "#dc2626",
  cursor: "pointer",
};

const laneStyle: React.CSSProperties = {
  marginTop: 8,
  fontSize: 10,
  fontWeight: 800,
  color: "#7c3aed",
};

const studentMiniListStyle: React.CSSProperties = {
  marginTop: 10,
  display: "flex",
  flexDirection: "column",
  gap: 5,
};

const studentMiniRowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 8,
  fontSize: 10,
  padding: "6px 7px",
  background: "#fff",
  borderRadius: 7,
};

const moreStudentsStyle: React.CSSProperties = {
  fontSize: 10,
  color: "#1769e8",
  fontWeight: 800,
  paddingTop: 3,
};

const studentGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fit,minmax(240px,1fr))",
  gap: 8,
};

const studentCardStyle: React.CSSProperties = {
  border: "1px solid #e3eaf3",
  borderRadius: 12,
  padding: 11,
  background: "#fff",
};

const studentTopStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 8,
  alignItems: "flex-start",
};

const studentNameStyle: React.CSSProperties = {
  display: "block",
  fontSize: 12,
};

const studentNumberStyle: React.CSSProperties = {
  display: "block",
  marginTop: 2,
  color: "#94a3b8",
  fontSize: 9,
};

const assignedCoachStyle: React.CSSProperties = {
  marginTop: 8,
  padding: "6px 7px",
  borderRadius: 7,
  background: "#f0fdf4",
  color: "#166534",
  fontSize: 10,
};

const medicalWarningStyle: React.CSSProperties = {
  marginTop: 7,
  padding: "6px 7px",
  borderRadius: 7,
  background: "#fff7ed",
  color: "#9a3412",
  fontSize: 9,
  fontWeight: 700,
};

const studentActionsStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  marginTop: 8,
};

const studentLinkStyle: React.CSSProperties = {
  color: "#1769e8",
  fontSize: 10,
  fontWeight: 800,
  textDecoration: "none",
};

const studentAssignFormStyle: React.CSSProperties = {
  display: "flex",
  gap: 5,
};

const studentCoachSelectStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  border: "1px solid #dce5f2",
  borderRadius: 7,
  padding: "6px 7px",
  background: "#fff",
  fontSize: 9,
};

const saveSmallButtonStyle: React.CSSProperties = {
  border: 0,
  borderRadius: 7,
  background: "#1769e8",
  color: "#fff",
  padding: "0 8px",
  fontSize: 9,
  fontWeight: 800,
  cursor: "pointer",
};

const footerActionsStyle: React.CSSProperties = {
  marginTop: 17,
  paddingTop: 14,
  borderTop: "1px solid #edf1f6",
  display: "flex",
  justifyContent: "space-between",
  gap: 8,
  flexWrap: "wrap",
};

const footerRightActionsStyle: React.CSSProperties = {
  display: "flex",
  gap: 8,
  alignItems: "center",
  flexWrap: "wrap",
};

const attendanceButtonStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "9px 13px",
  borderRadius: 9,
  background: "#16a34a",
  color: "#fff",
  textDecoration: "none",
  fontSize: 11,
  fontWeight: 850,
};

const errorStyle: React.CSSProperties = {
  marginTop: 20,
  padding: 18,
  borderRadius: 14,
  background: "#fff1f2",
  border: "1px solid #fecaca",
  color: "#991b1b",
};

const emptyStyle: React.CSSProperties = {
  textAlign: "center",
  padding: 55,
  background: "#fff",
  border: "1px solid #e1e8f2",
  borderRadius: 20,
};

const smallEmptyStyle: React.CSSProperties = {
  padding: 13,
  borderRadius: 10,
  background: "#f8fafc",
  color: "#64748b",
  fontSize: 11,
};

const emptyIconStyle: React.CSSProperties = {
  width: 50,
  height: 50,
  borderRadius: 14,
  background: "#edf5ff",
  color: "#1769e8",
  margin: "0 auto 12px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const mutedTextStyle: React.CSSProperties = {
  color: "#94a3b8",
  fontSize: 10,
};


const dailySharedSectionStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #d9e4f2",
  borderRadius: 20,
  padding: 16,
  marginBottom: 16,
  boxShadow: "0 8px 24px rgba(31,76,135,.05)",
};
const dailySharedHeaderStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: 12,
  flexWrap: "wrap",
  marginBottom: 12,
};
const dailySharedTitleStyle: React.CSSProperties = {
  margin: 0,
  color: "#172554",
  fontSize: 17,
};
const dailySharedCountStyle: React.CSSProperties = {
  padding: "7px 10px",
  borderRadius: 999,
  background: "#f3e8ff",
  color: "#7e22ce",
  fontSize: 10,
  fontWeight: 900,
  whiteSpace: "nowrap",
};
const dailySharedGridStyle: React.CSSProperties = {
  display: "grid",
  gap: 10,
};
const dailySharedCardStyle: React.CSSProperties = {
  border: "1px solid #e9d5ff",
  borderRadius: 14,
  overflow: "hidden",
  background: "#fcfaff",
};
const dailySharedSummaryStyle: React.CSSProperties = {
  listStyle: "none",
  cursor: "pointer",
  padding: "12px 13px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
};
const dailySharedTimeStyle: React.CSSProperties = {
  display: "block",
  color: "#2e1065",
  fontSize: 15,
};
const dailySharedPoolStyle: React.CSSProperties = {
  display: "block",
  marginTop: 3,
  color: "#64748b",
  fontSize: 10,
};
const dailySharedSummaryRightStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-end",
  gap: 2,
  color: "#6d28d9",
  fontSize: 11,
};
const dailySharedBodyStyle: React.CSSProperties = {
  padding: "0 12px 12px",
  display: "grid",
  gap: 8,
};
const dailySharedGroupStyle: React.CSSProperties = {
  border: "1px solid #e2e8f0",
  borderRadius: 11,
  background: "#fff",
  overflow: "hidden",
};
const dailySharedGroupSummaryStyle: React.CSSProperties = {
  listStyle: "none",
  cursor: "pointer",
  padding: "10px 11px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 10,
};
const dailySharedOpenStyle: React.CSSProperties = {
  padding: "6px 8px",
  borderRadius: 8,
  background: "#eef2ff",
  color: "#4338ca",
  fontSize: 9,
  fontWeight: 900,
  whiteSpace: "nowrap",
};
const dailySharedPrintRowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "flex-end",
  gap: 8,
  flexWrap: "wrap",
};

const sharedGroupActionsStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 8,
};

const dailySharedStudentListStyle: React.CSSProperties = {
  borderTop: "1px solid #f1f5f9",
  padding: 9,
  display: "grid",
  gap: 6,
};
const dailySharedStudentRowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 10,
  padding: "8px 9px",
  borderRadius: 9,
  background: "#f8fafc",
};
const dailySharedStudentNameStyle: React.CSSProperties = {
  display: "block",
  color: "#1e293b",
  fontSize: 12,
};
const dailySharedStudentMetaStyle: React.CSSProperties = {
  display: "block",
  marginTop: 2,
  color: "#64748b",
  fontSize: 10,
  lineHeight: 1.35,
};
const dailySharedStudentLinkStyle: React.CSSProperties = {
  padding: "6px 8px",
  borderRadius: 8,
  border: "1px solid #dbeafe",
  background: "#fff",
  color: "#1d4ed8",
  fontSize: 9,
  fontWeight: 900,
  textDecoration: "none",
  whiteSpace: "nowrap",
};


const dailySharedSeparateButtonStyle: React.CSSProperties = {
  border: "1px solid #fecaca",
  background: "#fff7f7",
  color: "#b42318",
  borderRadius: 8,
  padding: "6px 8px",
  fontSize: 9,
  fontWeight: 900,
  cursor: "pointer",
  whiteSpace: "nowrap",
};
const dailySharedJoinButtonStyle: React.CSSProperties = {
  border: "1px solid #bbf7d0",
  background: "#f0fdf4",
  color: "#15803d",
  borderRadius: 8,
  padding: "6px 8px",
  fontSize: 9,
  fontWeight: 900,
  cursor: "pointer",
  whiteSpace: "nowrap",
};
const dailySharedSeparatedRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
  padding: "9px 10px",
  borderRadius: 10,
  border: "1px dashed #fecaca",
  background: "#fffafa",
  color: "#7f1d1d",
  fontSize: 10,
};


const quickViewDetailsStyle: React.CSSProperties = {
  marginTop: 10,
  border: "1px solid #dce7f5",
  borderRadius: 14,
  background: "#f8fbff",
  overflow: "hidden",
};
const quickViewSummaryStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 10,
  padding: "11px 12px",
  cursor: "pointer",
  color: "#13233f",
};
const quickViewFormStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
  gap: 9,
  padding: 12,
  borderTop: "1px solid #e7eef7",
  background: "#fff",
  alignItems: "end",
};
const quickInfoStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 3,
  justifyContent: "center",
  minHeight: 40,
  color: "#475569",
  fontSize: 11,
};


const dayShortcutWrapStyle: React.CSSProperties = {
  padding: "12px 12px 2px",
  borderTop: "1px solid #eef3f8",
  background: "#fff",
};
const dayShortcutLabelStyle: React.CSSProperties = {
  display: "block",
  marginBottom: 7,
  color: "#475569",
  fontSize: 10,
  fontWeight: 900,
  letterSpacing: ".04em",
  textTransform: "uppercase",
};
const dayShortcutGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(7,minmax(0,1fr))",
  gap: 5,
};
const dayShortcutButtonStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 34,
  padding: "6px 4px",
  borderRadius: 9,
  border: "1px solid #dbe6f3",
  background: "#f8fbff",
  color: "#52647d",
  fontSize: 10,
  fontWeight: 900,
  textDecoration: "none",
};
const dayShortcutButtonActiveStyle: React.CSSProperties = {
  borderColor: "#2563eb",
  background: "#2563eb",
  color: "#fff",
  boxShadow: "0 5px 14px rgba(37,99,235,.18)",
};
const dayShortcutHelpStyle: React.CSSProperties = {
  display: "block",
  marginTop: 7,
  color: "#8492a6",
  fontSize: 9,
  lineHeight: 1.4,
};
