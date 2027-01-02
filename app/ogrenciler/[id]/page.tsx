import {fileHistory,filePreview} from "./file-history";
import FormattedText from "./formatted-text";
import FileHeader from "./file-header";
import {LessonMonth,HistoryFilter,NoteFilters} from "./file-tools";
import MakeupCompletion from "@/app/components/makeup-completion";
import {timed} from "@/lib/slow-operation";
import { Icons } from "../../components/dashboard-icons";
import "./profile-disclosure.css";
import {NextLesson} from "../../components/student-card";
import StudentIdentity from "./student-identity";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";
import { activeCoach } from "@/app/personel-puantaj/ogrenci-takibi/data";
import { sprintAge } from "@/lib/sprint-age";
import { paymentPresentation } from "@/lib/guardian/payment-summary";
import { paymentMethodLabel } from "@/lib/guardian/payment-display";
import { normalizeWeekday } from "@/lib/schedules/weekday";
import { loadMessageTemplates } from "@/lib/messaging/settings-catalog";
import { renderSprintMessage } from "@/lib/messaging/sprint-message-catalog";
import { settingsAdmin } from "@/lib/settings/server";
import NotificationMessage from "./notification-message";
import LevelAssignment from "@/app/operasyon-plani/level-assignment";
import RegistrationPeriodNotes from "./registration-period-notes";
import { loadStudentObligations, loadStudentPaymentCenter } from "@/lib/payments/student-finance";
import { summarizeStudentDebt } from "@/lib/payments/student-open-debt";
import { registrationPaymentDue } from "@/lib/students/registration-payment-hold";
import { renewalPresentation } from "@/lib/enrollment/renewal-presentation";
import AttendanceSummary from "@/app/components/attendance-summary";
import { attendanceSummary, loadStudentAttendance, otherPackageMakeupCount } from "@/lib/students/attendance-summary";
import PassiveStudentGuard from "@/app/components/passive-student-guard";
import {StudentNoteFollowUps,StudentNoteFollowUp} from "@/app/components/student-note-follow-up";
import { compensationEndDate as plannedCompensationEndDate, latestPlannedMakeupDate } from "@/lib/students/compensation-message";
import CompensationPlanEditor from "./compensation-plan-editor";
import CommunicationSummary from "./communication-summary";
import { formatDisplayDateTime, formatDisplayDate } from "@/lib/dates/display";
import { studentLessonRights, periodCancellations, openReservations } from "@/lib/students/lesson-rights";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import {
  addStudentNote,
  deleteStudentNote,
  deleteRegistrationNote,
  updateRegistrationNote,
  updateStudentNote,
  updateStudentHealthAndConsents,
  updateStudentProfile,
} from "./actions";
import PaymentInfoShortcut from "../../components/payment-info-shortcut";
import StudentFileOperations from "./student-file-operations";
import ReactivationApproval from "./reactivation-approval";
import StudentStatusButton from "./student-status-button";
import PendingSubmitButton from "./pending-submit-button";
import "./student-detail.css";
import "./compensation-plan.css";

export const dynamic = "force-dynamic";

function MessageBody({ body }: { body?: string | null }) {
  const text = body || "Mesaj metni kaydedilmemiş.";
  if (text.length <= 180) return <p className="contactMessageText"><FormattedText text={text}/></p>;
  return (
    <details className="contactMessageDetails">
      <summary>
        <p className="contactMessagePreview"><FormattedText text={filePreview(text)}/></p>
        <b className="contactMessageExpand">Tamamını gör</b>
        <b className="contactMessageCollapse">Daralt</b>
      </summary>
      <p className="contactMessageText"><FormattedText text={text}/></p>
    </details>
  );
}

const fmt = (value?: string | null) => {
  if (!value) return "—";

  try {
    return formatDisplayDateTime(new Date(value));
  } catch {
    return value;
  }
};

const fmtDate = (value?: string | null) => {
  if (!value) return "—";

  try {
    return formatDisplayDate(new Date(value));
  } catch {
    return value;
  }
};

/*
 * PostgreSQL tarafında yeni student_attendance_plans tablosunda
 * 1=Pazartesi ... 7=Pazar kullanıyoruz.
 *
 * Eski enrollment.lesson_weekdays alanında ise
 * 0=Pazar ... 6=Cumartesi kullanılmış olabilir.
 */
const isoDays: Record<number, string> = {
  1: "Pazartesi",
  2: "Salı",
  3: "Çarşamba",
  4: "Perşembe",
  5: "Cuma",
  6: "Cumartesi",
  7: "Pazar",
};

const oldDays: Record<number, string> = {
  0: "Pazar",
  1: "Pazartesi",
  2: "Salı",
  3: "Çarşamba",
  4: "Perşembe",
  5: "Cuma",
  6: "Cumartesi",
};

function money(value: unknown) {
  const amount = Number(value ?? 0);

  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
  }).format(Number.isFinite(amount) ? amount : 0);
}



const noteLabels: Record<string, string> = {
  general: "Genel Not",
  management: "Yönetici Notu",
  coach: "Antrenör Notu",
  health: "Sağlık Notu",
  finance: "Ödeme Notu",
  payment: "Ödeme Notu",
  crm: "Kayıt Notu",
  registration: "Kayıt Notu",
};

async function loadStudentFileNotes(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  studentId: string,
) {
  const pageSize = 200;
  const notes = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("student_notes")
      .select("id,note_type,body,is_guardian_visible,created_at")
      .eq("organization_id", organizationId)
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) {
      console.error("Student file notes failed to load", error);
      return { notes, error };
    }

    notes.push(...data);
    if (data.length < pageSize) return { notes, error: null };
  }
}

async function StudentFile({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
    "registration_staff",
    "accounting",
    "coach",
  ]);

  const { id } = await params;
  const query = await searchParams;

  const supabase = await createClient();
  if (!profile.organization_id) notFound();

  const levelsRequest = ["owner", "admin", "branch_manager"].includes(profile.role)
    ? supabase.from("swimming_levels").select("name").eq("organization_id", profile.organization_id)
      .eq("is_active", true).order("name")
    : Promise.resolve({ data: [] });

  const canManageDestructiveActions = ["owner", "admin"].includes(
    String((profile as any).role || ""),
  );

  /*
   * =========================================================
   * ANA ÖĞRENCİ VERİLERİ
   * =========================================================
   */

  const [
    levelsResult,
    studentResult,
    enrollmentResult,
    membershipResult,
    attendancePlanResult,
    lessonBalanceResult,
    notesResult,
    oldTimelineResult,
    activityResult,
    messagesResult,
    contactLogsResult,
    lessonLedgerResult,
    paymentSummaryResult,
    paymentsResult,
    coachReportsResult,
    enrollmentHistoryResult,
    attendanceResult,
    consentResult,
  ] = await Promise.all([
    levelsRequest,
    supabase.from("students").select("*").eq("id", id).single(),

    supabase
      .from("student_enrollments")
      .select("*")
      .eq("student_id", id)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    supabase
      .from("student_group_memberships")
      .select("*")
      .eq("student_id", id)
      .eq("is_active", true)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    supabase
      .from("student_attendance_plans")
      .select("*")
      .eq("student_id", id)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    supabase
      .from("student_lesson_balance")
      .select("*")
      .eq("student_id", id)
      .maybeSingle(),

    loadStudentFileNotes(supabase, profile.organization_id, id),

    supabase
      .from("student_timeline_events")
      .select("id,event_type,title,description,event_date")
      .eq("student_id", id)
      .order("event_date", { ascending: false })
      .limit(30),

    supabase
      .from("student_activity_logs")
      .select("*")
      .eq("student_id", id)
      .order("performed_at", { ascending: false })
      .limit(50),

    supabase
      .from("message_logs")
      .select("id,template_key,channel,status,message_body,prepared_at,sent_at,recipient,metadata")
      .eq("student_id", id)
      .order("prepared_at", { ascending: false })
      .limit(20),

    supabase
      .from("student_contact_logs")
      .select("*")
      .eq("student_id", id)
      .order("created_at", { ascending: false })
      .limit(30),

    supabase
      .from("student_lesson_ledger")
      .select("*")
      .eq("student_id", id)
      .order("created_at", { ascending: false })
      .limit(50),

    supabase
      .from("student_payment_summary")
      .select("*")
      .eq("student_id", id)
      .maybeSingle(),

    supabase
      .from("student_payments")
      .select("*")
      .eq("student_id", id)
      .order("received_at", { ascending: false })
      .limit(30),

    supabase
      .from("student_coach_reports")
      .select("*")
      .eq("student_id", id)
      .order("submitted_at", { ascending: false })
      .limit(30),

    supabase
      .from("student_enrollments")
      .select("*")
      .eq("organization_id", profile.organization_id)
      .eq("student_id", id)
      .order("created_at", { ascending: false })
      .limit(100),

    loadStudentAttendance(supabase, profile.organization_id, [id], "id,organization_id,branch_id,student_id,enrollment_id,group_id,schedule_id,coach_id,lesson_date,status,coach_note,recorded_by,updated_by,edited_at,created_at,updated_at"),

    supabase
      .from("registration_consents")
      .select(
        "student_id,health_declaration,health_note,rules_accepted,whatsapp_permission,accepted_at,form_snapshot",
      )
      .eq("student_id", id)
      .maybeSingle(),
  ]);

  const student = studentResult.data;


  if (!student) {
    notFound();
  }

  const canReadFinance = ["owner", "admin", "branch_manager", "registration_staff", "accounting"].includes(profile.role);
  const financePromise = canReadFinance && profile.organization_id
    ? Promise.all([
        loadStudentPaymentCenter(profile.organization_id, id, "", false),
        loadStudentObligations(profile.organization_id, id),
      ]).catch((error) => {
        console.error("Student file finance summary failed", error);
        return null;
      })
    : Promise.resolve(null);

  const studentAge = sprintAge(student.birth_date);
  const canManageCompensation = ["owner", "admin", "branch_manager"].includes(String(profile.role));
  const enrollment = enrollmentResult.data;
  const membership = membershipResult.data;
  const attendancePlan = attendancePlanResult.data?.enrollment_id === enrollment?.id ? attendancePlanResult.data : null;
  const nextEnrollment = (enrollmentHistoryResult.data || []).find((row: any) => row.status === "scheduled");
  const renewal = renewalPresentation(nextEnrollment);
  const lessonBalance = lessonBalanceResult.data;

  const { notes, error: notesError } = notesResult;
  const oldTimeline = oldTimelineResult.data ?? [];
  const activityLogs = activityResult.data ?? [];
  const registrationNotes = activityLogs.filter(
    (item: any) => item.activity_type === "registration_note",
  );
  const operationalActivityLogs = activityLogs.filter(
    (item: any) => !["registration_note", "student_note_reminder"].includes(item.activity_type),
  );
  const messages = messagesResult.data ?? [];
  const contactLogs = contactLogsResult.data ?? [];
  const lessonLedger = lessonLedgerResult.data ?? [];
  const paymentSummary = paymentSummaryResult.data;
  const isPassive = ["passive", "pasif"].includes(student.status?.toLowerCase() ?? "");
  const [heldDebt, latestActivation] = await Promise.all([
    student.registration_payment_hold ? registrationPaymentDue(supabase, id) : 0,
    isPassive ? supabase.from("student_status_change_requests").select("id,status,review_note")
      .eq("organization_id", profile.organization_id).eq("student_id", id).eq("request_type", "activate")
      .order("created_at", { ascending: false }).limit(1).maybeSingle() : null,
  ]);
  const activationRequest = latestActivation?.data;
  const showActivationApproval = isPassive && (heldDebt > 0 || activationRequest?.status === "pending");
  const payments = paymentsResult.data ?? [];
  const paymentNotes = canReadFinance
    ? payments.filter((payment) => payment.description?.trim())
    : [];
  // Approved reports use the same role, organization and author scope as coach tracking.
  const monthlyResult=await (async()=>{
    const org=profile.organization_id;
    if(!org || !profile.is_active || !student || student.is_deleted || student.organization_id!==org ||
      !["owner","admin","coach"].includes(profile.base_role)) return null;
    const db=attendanceOperationsDb();
    const query=db.from("coach_monthly_reviews")
      .select("body,review_month,author:profiles!coach_monthly_reviews_author_id_fkey(full_name)")
      .eq("organization_id",org).eq("student_id",id).not("approved_at","is",null);
    if(profile.base_role==="coach"){
      if(!(await activeCoach(db,org,profile.id)))return null;
      query.eq("author_id",profile.id);
    }
    return await query.order("review_month",{ascending:false}).order("approved_at",{ascending:false}).limit(1).maybeSingle();
  })().catch(()=>({data:null,error:true}));
  const review=monthlyResult?.data;
  const grades=["Başlanmadı","Gelişiyor","İyi","Çok iyi"];
  const skillLines=String(review?.body||"").split(/\r?\n/).map(line=>line.trim().split(" · ")).filter(parts=>parts.length===2 && grades.includes(parts[1]));
  const coachReports = coachReportsResult.data ?? [];
  const enrollmentHistory = enrollmentHistoryResult.data ?? [];
  const attendanceRecords = attendanceResult.data ?? [];
  const otherPackageMakeups = otherPackageMakeupCount(attendanceRecords, enrollment);
  const currentAttendanceSummary = attendanceResult.error ? null : attendanceSummary(attendanceRecords, enrollment);
  const consent = consentResult.data;

  const [
    operationBranchesResult,
    operationGroupsResult,
    operationSchedulesResult,
    pauseResult,
  ] = await Promise.all([
    supabase
      .from("branches")
      .select("id,name")
      .eq("organization_id", profile.organization_id)
      .eq("is_active", true)
      .order("name"),

    supabase
      .from("training_groups")
      .select("id,branch_id,name,course_type")
      .eq("organization_id", profile.organization_id)
      .eq("is_active", true)
      .order("name"),

    supabase
      .from("lesson_schedules")
      .select("id,group_id,weekday,start_time,end_time,makeup_date")
      .eq("organization_id", profile.organization_id)
      .eq("is_active", true)
      .order("weekday")
      .order("start_time"),
    enrollment?.id
      ? supabase.from("facility_pause_student_snapshots")
          .select("original_planned_end_date,remaining_lessons,resumed_at,target_group_id")
          .eq("organization_id",profile.organization_id).eq("student_id",id)
          .eq("enrollment_id",enrollment.id).order("created_at",{ascending:false}).limit(1).maybeSingle()
      : Promise.resolve({data:null}),
  ]);

  const operationBranches = operationBranchesResult.data ?? [];
  const operationGroups = operationGroupsResult.data ?? [];
  const operationSchedules = operationSchedulesResult.data ?? [];

  /*
   * =========================================================
   * GEÇMİŞ KAYIT / YOKLAMA REFERANSLARI
   * =========================================================
   *
   * İlişkisel select isimlerine güvenmek yerine ID'leri ayrı
   * sorguluyoruz. Böylece mevcut veritabanı yapısını bozmadan
   * geçmiş kayıtlar için grup, şube, paket ve eğitmen adlarını
   * ekranda gösterebiliyoruz.
   */

  const historyGroupIds = Array.from(
    new Set(
      [
        ...enrollmentHistory.map((item: any) => item.group_id),
        ...attendanceRecords.map((item: any) => item.group_id),
      ].filter(Boolean),
    ),
  ) as string[];

  const historyBranchIds = Array.from(
    new Set(
      [
        ...enrollmentHistory.map((item: any) => item.branch_id),
        ...attendanceRecords.map((item: any) => item.branch_id),
      ].filter(Boolean),
    ),
  ) as string[];

  const historyPackageIds = Array.from(
    new Set(
      enrollmentHistory.map((item: any) => item.package_id).filter(Boolean),
    ),
  ) as string[];

  const historyCoachIds = Array.from(
    new Set(
      [
        ...enrollmentHistory.map((item: any) => item.coach_id),
        ...attendanceRecords.map((item: any) => item.coach_id),
      ].filter(Boolean),
    ),
  ) as string[];

  const [
    historyGroupsResult,
    historyBranchesResult,
    historyPackagesResult,
    historyCoachesResult,
  ] = await Promise.all([
    historyGroupIds.length
      ? supabase
          .from("training_groups")
          .select("id,name,course_type,branch_id")
          .in("id", historyGroupIds)
      : Promise.resolve({ data: [] as any[] }),

    historyBranchIds.length
      ? supabase.from("branches").select("id,name").in("id", historyBranchIds)
      : Promise.resolve({ data: [] as any[] }),

    historyPackageIds.length
      ? supabase
          .from("course_packages")
          .select("id,name,lesson_count")
          .in("id", historyPackageIds)
      : Promise.resolve({ data: [] as any[] }),

    historyCoachIds.length
      ? supabase
          .from("profiles")
          .select("id,full_name")
          .in("id", historyCoachIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const historyGroupMap = new Map(
    (historyGroupsResult.data ?? []).map((item: any) => [item.id, item]),
  );

  const allBranchIds = Array.from(
    new Set([
      ...historyBranchIds,
      ...(historyGroupsResult.data ?? [])
        .map((item: any) => item.branch_id)
        .filter(Boolean),
    ]),
  ) as string[];

  let allHistoryBranches = historyBranchesResult.data ?? [];

  if (allBranchIds.length > historyBranchIds.length) {
    const { data } = await supabase
      .from("branches")
      .select("id,name")
      .in("id", allBranchIds);

    allHistoryBranches = data ?? allHistoryBranches;
  }

  const historyBranchMap = new Map(
    allHistoryBranches.map((item: any) => [item.id, item]),
  );

  const historyPackageMap = new Map(
    (historyPackagesResult.data ?? []).map((item: any) => [item.id, item]),
  );

  const historyCoachMap = new Map(
    (historyCoachesResult.data ?? []).map((item: any) => [item.id, item]),
  );

  /*
   * =========================================================
   * GRUP
   * Öncelik:
   * enrollment.group_id
   * membership.group_id
   * attendancePlan.group_id
   * =========================================================
   */

  const groupId =
    enrollment?.group_id ??
    membership?.group_id ??
    attendancePlan?.group_id ??
    null;

  let groupInfo: any = null;

  if (groupId) {
    const { data } = await supabase
      .from("training_groups")
      .select("*")
      .eq("id", groupId)
      .maybeSingle();

    groupInfo = data;
  }

  /*
   * =========================================================
   * ŞUBE
   *
   * ARTIK .limit(1) YOK.
   *
   * Öncelik:
   * grubun branch_id
   * öğrencinin branch_id
   * kayıt branch_id
   * =========================================================
   */

  const branchId =
    groupInfo?.branch_id ?? student.branch_id ?? enrollment?.branch_id ?? null;

  const coachId = groupInfo?.primary_coach_id ?? enrollment?.coach_id ?? null;
  const [branchResult, packageResult, coachResult, compensationsResult, cancellationsResult, cancellationSchedulesResult, scheduledUsageResult] = await Promise.all([
    branchId ? supabase.from("branches").select("*").eq("id",branchId).maybeSingle() : null,
    enrollment?.package_id ? supabase.from("course_packages").select("*").eq("id",enrollment.package_id).maybeSingle() : null,
    coachId ? supabase.from("profiles").select("full_name").eq("id",coachId).maybeSingle() : null,
    supabase.from("student_compensation_lessons").select("id,enrollment_id,lesson_date,status,note,target_schedule_id,target_group_id")
      .eq("organization_id",profile.organization_id).eq("student_id",id).order("lesson_date"),
    supabase.from("student_activity_logs").select("id,source_id,old_value,new_value")
      .eq("organization_id",profile.organization_id).eq("student_id",id).eq("activity_type","lesson_cancellation_compensation").order("performed_at").order("id"),
    supabase.from("lesson_schedules").select("id,group_id,start_time,end_time").eq("organization_id",profile.organization_id),
    enrollment?.id ? supabase.rpc("scheduled_used_lessons",{p_enrollment_id:enrollment.id}) : Promise.resolve({data:0,error:null})
  ]);
  const branchInfo: any = branchResult?.data ?? null;
  const packageInfo: any = packageResult?.data ?? null;
  const coachName = coachResult?.data?.full_name || "—";
  const plannedCompensations=compensationsResult.data||[];
  const rightsAvailable=!compensationsResult.error&&!cancellationsResult.error&&!cancellationSchedulesResult.error&&!scheduledUsageResult.error;
  const clock=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
  const part=(type:string)=>clock.find(p=>p.type===type)?.value||"";
  const normalTotal = Number(
    enrollment?.total_lessons ?? packageInfo?.lesson_count ?? 0,
  );

  const rights=studentLessonRights({total:normalTotal,
    scheduledUsed:Number(rightsAvailable?scheduledUsageResult.data:enrollment?.used_lessons||0),
    legacyCompensation:Number(lessonBalance?.compensation_lesson_balance||0),enrollment,
    compensations:rightsAvailable?plannedCompensations:[],cancellations:rightsAvailable?cancellationsResult.data||[]:[],
    schedules:cancellationSchedulesResult.data||[],today:`${part("year")}-${part("month")}-${part("day")}`,time:`${part("hour")}:${part("minute")}`});
  const usedLessons=rights.used;
  const normalRemaining=rights.normal;
  const compensationBalance=rights.compensation;
  const totalRights=rights.total;

  const finance = await financePromise;
  const financeEnrollment = finance?.[0]?.enrollment ?? null;
  const financeAvailable = Boolean(finance?.[0]);
  const debt = financeAvailable
    ? summarizeStudentDebt(financeEnrollment?.id ? financeEnrollment : null, finance?.[1] ?? [])
    : null;
  const activeEnrollmentTotalReceived = financeEnrollment?.totalReceived ?? 0;
  const activeEnrollmentRemainingPayment = financeEnrollment?.remainingPayment ?? 0;
  const packagePrice = financeEnrollment?.totalAmount ?? 0;

  /*
   * =========================================================
   * TARİHLER
   * =========================================================
   */

  const startDate =
    attendancePlan?.start_date ?? enrollment?.start_date ?? null;

  const normalEndDate =
    attendancePlan?.normal_planned_end_date ??
    enrollment?.planned_end_date ??
    null;

  const periodCompensations = plannedCompensations.filter(row => enrollment?.id && row.enrollment_id === enrollment.id);
  const lastMakeupDate = rightsAvailable ? latestPlannedMakeupDate(periodCompensations) : null;
  const openRights = openReservations(periodCancellations({
    enrollment, cancellations:cancellationsResult.data||[], schedules:cancellationSchedulesResult.data||[]
  })).reverse().map(row=>({id:row.id,student_id:id,source_date:row.date,status:"reserved"}));
  const unscheduledMakeups = compensationBalance - periodCompensations.filter(row => row.status === "planned").length;
  const compensationEndDate = rightsAvailable
    ? plannedCompensationEndDate(normalEndDate, periodCompensations)
    : null;
  const makeupDateLabel = !rightsAvailable ? "Doğrulanamadı" : lastMakeupDate
    ? fmtDate(lastMakeupDate)
    : compensationBalance > 0 ? "Planlanacak" : "—";

  /*
   * =========================================================
   * KATILIM GÜNLERİ
   * =========================================================
   */

  let attendanceDays = "—";

  if (
    Array.isArray(attendancePlan?.selected_weekdays) &&
    attendancePlan.selected_weekdays.length > 0
  ) {
    attendanceDays = attendancePlan.selected_weekdays
      .map((day: number) => isoDays[day] ?? String(day))
      .join(" • ");
  } else if (
    Array.isArray(enrollment?.lesson_weekdays) &&
    enrollment.lesson_weekdays.length > 0
  ) {
    attendanceDays = enrollment.lesson_weekdays
      .map((day: number) => oldDays[day] ?? String(day))
      .join(" • ");
  }

  const weeklyFrequency =
    attendancePlan?.weekly_frequency ??
    (Array.isArray(enrollment?.lesson_weekdays)
      ? enrollment.lesson_weekdays.length
      : null);

  const activeGroupName = String(groupInfo?.name || "");
  const groupDays = new Set(operationSchedules
    .filter((schedule) => schedule.group_id === groupId && schedule.makeup_date == null && schedule.weekday != null)
    .map((schedule) => normalizeWeekday(schedule.weekday)));
  const planDays = attendancePlan?.selected_weekdays?.length
    ? attendancePlan.selected_weekdays
    : enrollment?.lesson_weekdays ?? [];
  const unmatchedDays = new Set<number>(planDays.map((day: number) => normalizeWeekday(day)));
  for (const day of groupDays) unmatchedDays.delete(day);
  const programMismatch = groupDays.size > 0 && unmatchedDays.size > 0;
  const pause = pauseResult.data;
  let returnLabel = "Tarih doğrulanamadı";
  if (pause) {
    if (pause.remaining_lessons === 0) returnLabel = "Ders hakkı kalmadı";
    else if (!pause.resumed_at) returnLabel = "START bekleniyor";
    else if (enrollment?.freeze_restart_pending) returnLabel = "Dondurma sonrası onay bekliyor";
    else if (enrollment?.start_confirmation_required && !enrollment.actual_started_at && !enrollment.used_lessons)
      returnLabel = startDate && startDate > pause.resumed_at ? `${fmtDate(startDate)} · Onay bekliyor` : "İlk ders onayı bekliyor";
    else if (groupId && pause.target_group_id === groupId && normalEndDate && startDate && !programMismatch) {
      const first = startDate > pause.resumed_at ? startDate : pause.resumed_at;
      const days = new Set<number>(planDays.map((day: number) => normalizeWeekday(day)));
      const regular = operationSchedules.filter((row: {group_id:string;makeup_date:string|null;weekday:number}) => row.group_id === groupId && !row.makeup_date &&
        row.weekday != null && days.has(normalizeWeekday(row.weekday)));
      const candidates: {date:string; scheduleId:string}[] = [];
      const cursor = new Date(first + "T12:00:00Z");
      for (let i=0; i<42 && Number.isFinite(cursor.getTime()); i++,cursor.setUTCDate(cursor.getUTCDate()+1)) {
        const date = cursor.toISOString().slice(0,10);
        if (date > normalEndDate) break;
        for (const row of regular) {
          if (normalizeWeekday(row.weekday) === cursor.getUTCDay()) candidates.push({date,scheduleId:row.id});
        }
      }
      if (candidates.length) {
        const {data: skips,error} = await supabase.from("lesson_session_exceptions")
          .select("lesson_date,schedule_id").eq("organization_id",profile.organization_id)
          .eq("group_id",groupId).eq("exception_type","not_held")
          .gte("lesson_date",first).lte("lesson_date",candidates[candidates.length-1].date);
        if (!error && skips) {
          const next = candidates.find(c => !skips.some((row: {lesson_date:string;schedule_id:string|null}) => row.lesson_date === c.date &&
            (!row.schedule_id || row.schedule_id === c.scheduleId)));
          if (next) returnLabel = fmtDate(next.date);
        }
      }
    }
  }


  /*
   * =========================================================
   * UYARI
   * =========================================================
   */

  const warningClass =
    totalRights <= 0 ? "danger" : normalRemaining <= 2 ? "warning" : "success";

  const registrationPending = ["pre_registration", "waiting_payment", "waiting_approval"].includes(student.status || "") && !enrollment;
  const smartAlerts = [
    renewal ? {tone: "info", title: "Yeni kayıt yapıldı", description: `${fmtDate(renewal.startDate)} – ${fmtDate(renewal.endDate)} · ${renewal.lessons} ders. Yeni dönemin planlanan başlangıcı ${fmtDate(renewal.startDate)}.`, target: "kurs-kaydi"} : null,
    registrationPending
      ? {
          tone: "warning",
          title: "Kesin kayıt bekliyor",
          description: "Paket, ders programı ve ödeme bilgilerini kesin kayıt ekranında tamamlayın.",
          target: `/kayit-tamamlama/${student.id}`,
        }
      : null,
    debt && debt.totalDebt > 0
      ? {
          tone: debt.overdue ? "danger" : "warning",
          title: debt.overdue ? "Ödeme vadesi geçti" : "Ödeme bekliyor",
          description: [
            `Açık borç ${money(debt.totalDebt)}`,
            debt.packageDebt > 0 && debt.extraDebt > 0
              ? `Paket ${money(debt.packageDebt)} · Ek borç ${money(debt.extraDebt)}`
              : debt.extraDebt > 0 ? "Ek borç" : financeEnrollment?.source === "scheduled" ? "Planlanan dönemin paket borcu" : "Mevcut dönemin paket borcu",
            debt.dueDate ? `Vade ${fmtDate(debt.dueDate)}` : "Vade belirlenmedi",
          ].join(" · "),
          target: "odeme",
          financeAction: debt.extraDebt > 0 && debt.packageDebt === 0 ? "debt" : "payment",
        }
      : null,
    !renewal && student.status !== "registration_declined" && enrollment && !registrationPending && normalRemaining <= 3
      ? {
          tone: normalRemaining <= 0 ? "danger" : "warning",
          title:
            normalRemaining <= 0
              ? "Ders hakkı bitti"
              : `${normalRemaining} ders kaldı`,
          description:
            "Kayıt yenileme ve veli bilgilendirmesi kontrol edilmelidir.",
          target: "ders-hareketleri",
        }
      : null,
    student.status !== "registration_declined" && !registrationPending && !groupInfo?.id
      ? {
          tone: "warning",
          title: "Grup ataması eksik",
          description:
            "Öğrencinin aktif grubu ve ders programı belirlenmelidir.",
          target: "kurs-kaydi",
        }
      : null,
    programMismatch
      ? {
          tone: "warning",
          title: "Katılım günü için aktif grup seansı yok",
          description: `${Array.from(unmatchedDays, (day) => oldDays[day] ?? String(day)).join(", ")} için Grup / Şube Değiştir bölümündeki katılım günlerini kontrol edin.`,
          target: "kurs-kaydi",
        }
      : null,
    !student.guardian_phone && !student.phone
      ? {
          tone: "danger",
          title: "Telefon bilgisi eksik",
          description: "Veli iletişimi ve bildirim gönderimi yapılamaz.",
          target: "genel-bilgiler",
        }
      : null,
  ].filter(Boolean) as Array<{
    tone: string;
    title: string;
    description: string;
    target: string;
    financeAction?: string;
  }>;

  const messageType = query.bildirim === "odeme" && canReadFinance ? "payment"
    : query.bildirim === "yenileme" && ["owner", "admin", "branch_manager", "registration_staff"].includes(profile.role)
      ? "renewal" : null;
  const initialTab = (messageType === "payment" || (["history","collect"].includes(query.payment||"") && canReadFinance)) ? "finance"
    : messageType === "renewal" || query.renewalApproval === "approved" ? "registration" : query.tab === "lessons" ? "lessons" : query.tab==="yoklama" ? "attendance" : query.noteId ? "notes" : "general";
  const reminderStillPending = messageType === "payment" ? activeEnrollmentRemainingPayment > 0 : !renewal;
  const reminderTemplate = messageType && reminderStillPending && profile.is_active
    ? (await loadMessageTemplates(settingsAdmin(), profile.organization_id).catch(() => []))
      .find((template) => template.key === messageType)
    : undefined;
  const reminderMessage = reminderTemplate && renderSprintMessage(reminderTemplate.body, {
    ogrenci_adi: `${student.first_name || ""} ${student.last_name || ""}`.trim(),
    veli_adi: student.guardian_name || "",
    sube: branchInfo?.name || "",
    grup: activeGroupName || "",
    program: attendanceDays,
    baslangic_tarihi: fmtDate(startDate),
    bitis_tarihi: fmtDate(compensationEndDate || normalEndDate),
    normal_bitis_tarihi: fmtDate(normalEndDate),
    kalan_ders: totalRights,
    kalan_odeme: money(activeEnrollmentRemainingPayment),
    vade_tarihi: fmtDate(financeEnrollment?.paymentDueDate),
  });

  return (
    <PassiveStudentGuard status={student.status} name={`${student.first_name} ${student.last_name}`}><main className="studentFilePage df30" data-active-file-tab={initialTab}>
      {/* =====================================================
          ÜST KART
          ===================================================== */}

      {showActivationApproval ? <ReactivationApproval
        key={activationRequest?.id ? `${activationRequest.id}:${activationRequest.status}` : id}
        studentId={id}
        debt={heldDebt}
        canRequest={["owner", "admin", "branch_manager", "registration_staff"].includes(profile.role)}
        canApprove={canManageDestructiveActions}
        request={activationRequest}
      /> : heldDebt > 0 && <aside style={{padding:16,marginBottom:16,border:"1px solid #fecdd3",borderRadius:14,background:"#fff1f2",color:"#9f1239",lineHeight:1.6}}>
        <strong>Yeniden Kayıt İçin Ödeme Gerekli</strong>
        <p style={{margin:"6px 0 0"}}>Yeni kayıt ve kayıt yenileme için önceki dönem borcu ödenmelidir.</p>
      </aside>}

      <FileHeader/>
      <StudentIdentity firstName={student.first_name||""} lastName={student.last_name||""}
        number={student.student_number} age={studentAge} branch={branchInfo?.name}
        group={activeGroupName} days={attendanceDays} level={student.swimming_level}
        active={!showActivationApproval && ["active","aktif"].includes(student.status)}
        status={showActivationApproval ? <span>Pasif</span> :
              <StudentStatusButton key={`${student.id}:${student.status}`} studentId={student.id}
                name={`${student.first_name} ${student.last_name}`} status={student.status}
                canApprove={canManageDestructiveActions} />}
        changeLevel={!!levelsResult.data?.length && <LevelAssignment compact
              groupName={activeGroupName || "Kursiyer dosyası"}
              students={[{ id: student.id, name: `${student.first_name} ${student.last_name || ""}`.trim(), level: student.swimming_level }]}
              levels={[...new Set(levelsResult.data.map(({ name }) => name))]} />}
      />

      {messageType && <section className="panel" aria-label="Bildirim işlemi">
        {reminderTemplate && reminderMessage && (messageType === "payment" ? financeEnrollment?.id : enrollment?.id) ? <NotificationMessage
          studentId={id}
          enrollmentId={String(messageType === "payment" ? financeEnrollment?.id : enrollment?.id)}
          event={messageType === "payment" ? "payment_due" : "renewal_decision_required"}
          recipient={student.guardian_phone || student.phone || null}
          title={reminderTemplate.title} message={reminderMessage}
        /> : <p>{reminderStillPending ? "Mesaj şablonu yüklenemedi." : "Bu işlem için bekleyen hatırlatma bulunmuyor."}</p>}
      </section>}

      {renewal ? <section role="status" className="panel" data-file-panel="registration" style={{border:"1px solid #bfdbfe", background:"#eff6ff"}}>
        <h2>{renewal.title}</h2><p><strong>{fmtDate(renewal.startDate)} – {fmtDate(renewal.endDate)} · {renewal.lessons} yeni ders</strong></p>
        <p>Mevcut dönem tamamlanana kadar mevcut kayıttan devam edilir. Ardından belirlenen başlangıç tarihinde yeni dönem otomatik devreye girer. Aşağıdaki sayaçlar mevcut döneme aittir.</p>
        <details><summary>Yeni dönemi gör</summary>
          <p>Başlangıç · {fmtDate(renewal.startDate)}</p><p>Bitiş · {fmtDate(renewal.endDate)}</p>
          <p>Ders hakkı · {renewal.lessons}</p>
          {canManageDestructiveActions && <Link href={`/ogrenciler/${student.id}/duzeltme`}>Yeni dönem düzeltme</Link>}
        </details>
      </section> : null}

      <StudentFileOperations canFinance={canReadFinance} canCorrect={canManageDestructiveActions} hasRenewal={!!nextEnrollment} key={student.id + initialTab} initialTab={initialTab}
        guardianCenterHref={profile.is_super_user || ["owner", "admin", "branch_manager", "registration_staff"].includes(profile.role)
          ? `/veliler/ogrenci/${student.id}`
          : undefined}
        student={{
          id: student.id,
          age: studentAge, studentNumber: student.student_number, swimmingLevel: student.swimming_level,
          allowLevel: !!levelsResult.data?.length, allowStatus: !showActivationApproval && ["active","aktif","passive","pasif"].includes(student.status),
          first_name: student.first_name,
          last_name: student.last_name,
          phone: student.phone,
          guardian_phone: student.guardian_phone,
          email: student.email,
          guardian_name: student.guardian_name,
          guardian_email: student.guardian_email,
          general_note: student.general_note,
          status: student.status,
          branch_id: branchInfo?.id ?? student.branch_id ?? null,
          branch_name: branchInfo?.name ?? null,
          group_id: groupInfo?.id ?? null,
          group_name: activeGroupName || null,
          portalGroup: operationGroups.find(group => group.id === student.preferred_group_id) || null,
        }}
        canRequestFreeze={["owner", "admin", "branch_manager", "registration_staff"].includes(profile.role)}
        enrollmentId={enrollment?.id ?? null}
        noteCount={notesError ? undefined : notes.length + paymentNotes.length + registrationNotes.length}
        activeWeekdays={planDays} remainingLessons={rightsAvailable?normalRemaining:undefined}
        totalReceived={activeEnrollmentTotalReceived}
        remainingPayment={activeEnrollmentRemainingPayment}
        paymentDueDate={fmtDate(financeEnrollment?.paymentDueDate)}
        branches={operationBranches}
        groups={operationGroups}
        schedules={operationSchedules}
      />

      {query.saved === "registration" ? (
        <div className="notice successNotice" role="status" aria-live="polite">
          <strong>✓ Kayıt kesinleşti.</strong> {student.first_name}{" "}
          {student.last_name} aktif öğrenci kaydına alındı
          {activeGroupName ? ` ve ${activeGroupName} grubuna aktarıldı` : ""}.
          Ders planı ve kayıt bilgileri başarıyla oluşturuldu.
        </div>
      ) : query.saved ? (
        <div className="notice successNotice">İşlem başarıyla kaydedildi.</div>
      ) : null}

      {query.error && <div className="notice errorNotice">{query.error}</div>}

      <section
        className="smartAlertPanel"
        aria-label="Akıllı öğrenci uyarıları"
      >
        <div className="smartAlertHead">
          <div>
            <p>AKILLI DOSYA KONTROLÜ</p>
            <h2>Bildirimler ve yapılacak işlemler</h2>
          </div>
          <strong>
            {smartAlerts.some(alert => alert.tone !== "info")
              ? `${smartAlerts.filter(alert => alert.tone !== "info").length} işlem bekliyor`
              : canReadFinance && !financeAvailable ? "Ödeme kontrolü yapılamadı" : "✓ Her şey yolunda"}
          </strong>
        </div>

        {smartAlerts.length ? (
          <div className="smartAlertGrid">
            {smartAlerts.map((alert) => (
              <a
                key={`${alert.title}-${alert.target}`}
                href={alert.target.startsWith("/") ? alert.target : `#${alert.target}`}
                className={alert.tone}
                data-student-finance-action={alert.financeAction}
                data-open-file-tab={
                  alert.target.startsWith("/") ? undefined : alert.target === "genel-bilgiler"
                    ? "general"
                    : alert.target === "odeme" ? "finance" : alert.target === "kurs-kaydi"
                      ? "registration"
                      : "lessons"
                }
                data-target-id={alert.target.startsWith("/") ? undefined : alert.target}
              >
                <i>{alert.tone === "danger" ? "!" : "•"}</i>
                <span>
                  <b>{alert.title}</b>
                  <small>{alert.description}</small>
                </span>
                <em>İşlemi Aç →</em>
              </a>
            ))}
          </div>
        ) : (
          financeAvailable || !canReadFinance ? (
            <div className="smartAlertEmpty">
              {financeAvailable ? "Açık ödeme, program veya iletişim uyarısı bulunmuyor." : "Açık program veya iletişim uyarısı bulunmuyor."}
            </div>
          ) : null
        )}
      </section>

      {/* =====================================================
          DERS ÖZETİ
          ===================================================== */}

      <section className="dfSummary">
        <a href="#ders-hareketleri"><strong>Ders hakları</strong><span>{normalTotal} ders ›</span></a>
        {rightsAvailable && normalTotal>0 && normalTotal<=20 ? <div className="dfSegments" aria-label={normalRemaining+" normal ders kaldı"} role="img">
          {Array.from({length:normalTotal},(_,i)=><i key={i} data-remaining={i<normalRemaining}/>)}
        </div> : rightsAvailable ? <progress value={Math.max(0,normalRemaining)} max={Math.max(1,normalTotal)} aria-label="Kalan normal ders"/> : <p role="status">Ders bakiyesi doğrulanamadı.</p>}
        <div><span>Normal<b>{rightsAvailable?normalRemaining:"—"}</b></span><span>Telafi<b>{rightsAvailable?compensationBalance:"—"}</b></span><span>Kalan<b>{rightsAvailable?totalRights:"—"}</b></span></div>
        <a href="#kurs-kaydi"><Icons.calendar/> Bitiş · {fmtDate(compensationEndDate||normalEndDate)} <b>›</b></a>
        <NextLesson key={student.id} id={student.id}/>
        <a href="#yoklama"><Icons.approval/> Yoklama <AttendanceSummary summary={currentAttendanceSummary} otherPackageMakeups={otherPackageMakeups}/></a>
      </section>


      {/* =====================================================
          GENEL BİLGİLER + KURS ÖZETİ
          ===================================================== */}

      <div className="twoColumn" id="genel-bilgiler">
        <section className="panel" id="duzenle" data-file-panel="general">
          <h2 className="profileDisclosure">
            <button type="button" aria-expanded="false" aria-controls="profileOverview">
              <span className="pdIcon" aria-hidden="true"><Icons.group/></span>
              <span className="pdText">Öğrenci ve veli bilgileri
                <small>Kimlik, iletişim ve acil durum</small>
              </span>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6"/>
              </svg>
            </button>
          </h2>

          <form action={updateStudentProfile} className="formGrid">
            {["first_name","last_name","birth_date","email","guardian_email"].map(name=><input key={name} type="hidden" name={name} value={student[name] || ""} />)}
            <input type="hidden" name="student_id" value={student.id} />

            <label>
              Telefon
              <input name="phone" defaultValue={student.phone || ""} />
            </label>

            <label>
              Veli Adı Soyadı
              <input
                name="guardian_name"
                defaultValue={student.guardian_name || ""}
              />
            </label>

            <label>
              Veli Telefonu
              <input
                name="guardian_phone"
                defaultValue={student.guardian_phone || ""}
              />
            </label>

            <label>
              Acil Durum Kişisi
              <input
                name="emergency_contact_name"
                defaultValue={student.emergency_contact_name || ""}
              />
            </label>

            <label>
              Acil Durum Telefonu
              <input
                name="emergency_contact_phone"
                defaultValue={student.emergency_contact_phone || ""}
              />
            </label>

            <label className="full">
              Genel Not
              <textarea
                name="general_note"
                rows={3}
                defaultValue={student.general_note || ""}
              />
            </label>

            <label className="full reminderField">
              Genel Not Hatırlatma Tarihi / Saati (isteğe bağlı)
              <input name="general_note_reminder_at" type="datetime-local" />
              <small>Tarih seçmezseniz genel not yalnızca öğrenci dosyasında saklanır.</small>
            </label>

            <PendingSubmitButton
              className="primaryButton"
              pendingText="Bilgiler kaydediliyor…"
            >
              Bilgileri Kaydet
            </PendingSubmitButton>
          </form>
        </section>

        <aside className="panel courseCard" id="kurs-kaydi" data-file-panel="registration">
          <div className="dfNavy">Kayıt ve program<strong>{packageInfo?.name||groupInfo?.course_type||"Kurs bilgileri"}</strong>
          <span>{attendanceDays} · {normalTotal} ders</span><span>Eğitmen · {coachName}</span></div>
          {startDate && normalEndDate && startDate <= normalEndDate && !operationSchedulesResult.error && rightsAvailable && !programMismatch && (
            <LessonMonth key={student.id+startDate+normalEndDate}
              today={part("year")+"-"+part("month")+"-"+part("day")} start={startDate} end={normalEndDate}
              slots={operationSchedules.filter(s=>s.group_id===groupId && !s.makeup_date && s.weekday!=null && planDays.some((d:number)=>normalizeWeekday(d)===normalizeWeekday(s.weekday))).map(s=>({
                day:normalizeWeekday(s.weekday),time:String(s.start_time).slice(0,5),
                excluded:(cancellationsResult.data||[]).filter(c=>c.source_id===s.id).map(c=>(c.old_value as {cancelled_lesson_date?:string}|null)?.cancelled_lesson_date||"")
              }))}
              extras={periodCompensations.filter(c=>c.status==="planned"&&c.lesson_date).map(c=>({
                date:c.lesson_date,time:cancellationSchedulesResult.data?.find(s=>s.id===c.target_schedule_id)?.start_time?.slice(0,5)||"Saat bekleniyor"
              }))}/>
          )}
          <div id="dfProgramActions" />
          <div className="dfLinks"><a href="#yoklama">Yoklama</a><a href="#ders-hareketleri">Ders ve telafi</a></div>
          <div className="panelHead">
            <div>
              <p>KURS ÖZETİ</p>
              <h2>Aktif kayıt</h2>
            {nextEnrollment ? <p role="status">Sonraki dönem hazır: {fmtDate(nextEnrollment.start_date)} – {fmtDate(nextEnrollment.planned_end_date)}. Başlangıç tarihinde otomatik olarak bu özete alınacak.</p> : null}
            </div>
          </div>

          <div className="infoRows">
            <div>
              <span>Yaş</span>
              <strong>{studentAge != null ? `${studentAge} yaş` : "—"}</strong>
            </div>

            <div>
              <span>Şube</span>
              <strong>{branchInfo?.name || "—"}</strong>
            </div>

            <div>
              <span>Grup</span>
              <strong>{activeGroupName || "—"}</strong>
            </div>

            <div>
              <span>Kurs Türü</span>
              <strong>{groupInfo?.course_type || "—"}</strong>
            </div>

            <div>
              <span>Paket</span>
              <strong>
                {packageInfo?.name ||
                  (normalTotal ? `${normalTotal} Ders` : "—")}
              </strong>
            </div>

            <div>
              <span>Eğitmen</span>
              <strong>{coachName}</strong>
            </div>

            <div>
              <span>Haftalık Katılım</span>
              <strong>
                {weeklyFrequency ? `${weeklyFrequency} gün` : "—"}
              </strong>
            </div>

            <div>
              <span>Katılım Günleri</span>
              <strong>{attendanceDays}</strong>
            </div>

            <div>
              <span>Başlangıç</span>
              <strong>{fmtDate(startDate)}</strong>
            </div>

            <div>
              <span>Normal Bitiş</span>
              <strong>{fmtDate(normalEndDate)}</strong>
            </div>

            <div>
              <span>Telafili Bitiş</span>
              <strong>{fmtDate(compensationEndDate)}</strong>
            </div>
          </div>
          {pause && (
            <details style={{marginTop:12,borderTop:"1px solid #edf2f7"}}>
              <summary style={{cursor:"pointer",padding:"14px 0",color:"#163456",fontWeight:700}}>
                Kapanış sonrası ders planı
              </summary>
              <div className="infoRows">
                <div><span>Paket başlangıcı</span><strong>{fmtDate(startDate)}</strong></div>
                <div><span>Planlanan ilk ders</span><strong>{returnLabel}</strong></div>
                <div><span>Önceki bitiş</span><strong>{fmtDate(pause.original_planned_end_date)}</strong></div>
                <div><span>Güncel bitiş</span><strong>{pause.resumed_at ? fmtDate(normalEndDate) : "START bekleniyor"}</strong></div>
                <div><span>Kapanışta korunan hak</span><strong>{pause.remaining_lessons} ders</strong></div>
              </div>
            </details>
          )}
        </aside>
      </div>

      {/* =====================================================
          SAĞLIK
          ===================================================== */}

      <section className="panel" id="saglik" data-file-panel="health" data-verified={!!(consent?.health_declaration && consent?.rules_accepted)}>
        <div className="dfRecords">
          <h2>Sağlık ve beyanlar</h2>
          <div>Sağlık beyanı <b>{consent?.health_declaration?"Kayıtlı":"Teyit edilmedi"}</b></div>
          <div>Okul kuralları <b>{consent?.rules_accepted?"Kabul edildi":"Teyit edilmedi"}</b></div>
          <div>WhatsApp izni <b>{consent?.whatsapp_permission?"Var":"Kayıtlı izin yok"}</b></div>
          <div>Son beyan <b>{consent?.accepted_at?fmt(consent.accepted_at):"—"}</b></div>
        </div>
        <div className="panelHead">
          <div>
            <p>SAĞLIK BİLGİLERİ</p>
            <h2>Güvenlik ve sağlık notları</h2>
          </div>
        </div>

        <form
          action={updateStudentHealthAndConsents}
          className="formGrid healthGrid"
        >
          <input type="hidden" name="student_id" value={student.id} />

          <label>
            Alerji
            <textarea
              name="allergy_note"
              rows={3}
              defaultValue={student.allergy_note || ""}
            />
          </label>

          <label>
            Kronik Rahatsızlık
            <textarea
              name="chronic_condition_note"
              rows={3}
              defaultValue={student.chronic_condition_note || ""}
            />
          </label>

          <label>
            Kullanılan İlaçlar
            <textarea
              name="medication_note"
              rows={3}
              defaultValue={student.medication_note || ""}
            />
          </label>

          <label>
            Acil Müdahale Notu
            <textarea
              name="emergency_medical_note"
              rows={3}
              defaultValue={student.emergency_medical_note || ""}
            />
          </label>

          <label className="full">
            Ön kayıt sağlık açıklaması
            <textarea
              name="health_note"
              rows={3}
              defaultValue={consent?.health_note || ""}
              placeholder="Veli/kursiyer tarafından bildirilen sağlık açıklaması"
            />
          </label>

          <div className="full healthConsentBox">
            <strong>Sağlık ve kayıt beyanları</strong>
            <label className="checkbox">
              <input
                type="checkbox"
                name="health_declaration"
                defaultChecked={Boolean(consent?.health_declaration)}
              />
              Sağlık beyanı alındı
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                name="rules_accepted"
                defaultChecked={Boolean(consent?.rules_accepted)}
              />
              Kurallar okundu ve kabul edildi
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                name="whatsapp_permission"
                defaultChecked={Boolean(consent?.whatsapp_permission)}
              />
              WhatsApp bilgilendirme izni alındı
            </label>
            <label className="checkbox managementConfirmation">
              <input type="checkbox" name="management_confirmed" required />
              Veli/kursiyer beyanını yönetim olarak teyit ediyorum
            </label>
            <small>
              {consent?.accepted_at
                ? `Son beyan kaydı: ${fmt(consent.accepted_at)}`
                : "Bu öğrenci için henüz beyan kaydı bulunmuyor."}
            </small>
          </div>

          <PendingSubmitButton
            className="primaryButton"
            pendingText="Sağlık ve beyanlar kaydediliyor…"
          >
            Sağlık ve Beyanları Kaydet
          </PendingSubmitButton>
        </form>
      </section>

      {/* =====================================================
          ÖDEME
          ===================================================== */}

      <section className="panel" id="odeme" data-file-panel="finance">
        {debt && <div className="dfNavy">Açık bakiye<strong>{money(debt.totalDebt)}</strong>{debt.dueDate && <span>Vade · {fmtDate(debt.dueDate)}</span>}</div>}
        <div className="panelHead">
          <div>
            <p>FİNANS</p>
            <h2>Ödeme durumu</h2>
          </div>

          <strong>
            {financeAvailable ? `Paket Tahsilatı: ${money(activeEnrollmentTotalReceived)}` : "Ödeme özeti bulunmuyor"}
          </strong>
        </div>

        {debt && (
          <>
            <div className="infoRows">
              <div><span>Paket Ücreti</span><strong>{money(packagePrice)}</strong></div>
              <div><span>Kalan Paket Borcu</span><strong>{money(debt.packageDebt)}</strong></div>
              <div><span>Ek Borç</span><strong>{money(debt.extraDebt)}</strong></div>
              <div data-open-balance={debt.totalDebt}><span>Toplam Açık Borç</span><strong>{money(debt.totalDebt)}</strong></div>
              {debt.dueDate && <div><span>İlk Açık Vade</span><strong>{fmtDate(debt.dueDate)}</strong></div>}
            </div>
            {canReadFinance && <div className="dfLocal">
              <PaymentInfoShortcut studentId={student.id} inFinancePanel />
              {financeEnrollment?.id && activeEnrollmentRemainingPayment>0 && <a href={`/ogrenciler/${student.id}?bildirim=odeme`}>Hatırlatma gönder</a>}
            </div>}
            <div className="studentFileFinanceActions">
              {financeEnrollment?.id && <button type="button" className="primaryButton" data-student-finance-action="payment">Ödeme Al</button>}
              <button type="button" data-student-finance-action="debt">Ek Borçlar</button>
              {debt.packageDebt > 0 && financeEnrollment?.id && <button type="button" data-student-finance-action="due">Vade Belirle</button>}
              <button type="button" data-student-finance-action="history">Ödeme Geçmişi</button>
            </div>
          </>
        )}
        <RegistrationPeriodNotes notes={finance?.[0]?.renewalNotes} />
        {activeEnrollmentTotalReceived > packagePrice ? <p>Paket tutarını aşan tahsilat: <strong>{money(activeEnrollmentTotalReceived - packagePrice)}</strong>. Çok dönemli ödeme açıklaması ödeme geçmişinde saklanır.</p> : null}
        <div className="list">
          {payments.map((payment: any) => (
            <article key={payment.id}>
              <div>
                <strong>{money(payment.amount)}</strong>

                <p>
                  {paymentMethodLabel(payment.payment_method)}
                  {payment.description ? ` • ${payment.description}` : ""}
                </p>
              </div>

              <span>
                {paymentPresentation(payment.cancelled_at ? "cancelled" : payment.payment_status).label} • {fmt(payment.received_at)}
              </span>
            </article>
          ))}

          {!payments.length && <p className="empty">Henüz ödeme kaydı yok.</p>}
        </div>
      </section>

      {/* =====================================================
          YOKLAMA / KATILDIĞI DERSLER
          ===================================================== */}

      <section className="panel" id="yoklama" data-file-panel="attendance">
        <h2>Yoklama</h2>
        <div className="dfNavy">Bu dönem
          {currentAttendanceSummary?<div className="dfCounts"><span><b>{currentAttendanceSummary.present}</b>Geldi</span><span><b>{currentAttendanceSummary.absent}</b>Gelmedi</span><span><b>{currentAttendanceSummary.excused}</b>İzinli</span></div>:<span>Yoklama bilgisi alınamadı</span>}
          {otherPackageMakeups>0&&<span>Başka paketten telafiye geldi · {otherPackageMakeups}</span>}
        </div>
        <div className="panelHead">
          <div>
            <p>YOKLAMA GEÇMİŞİ</p>
            <h2>Katıldığı ve işlenen dersler</h2>
          </div>

          <strong>Toplam Kayıt: {attendanceRecords.length}</strong>
        </div>

        <div className="list">
          {attendanceRecords.map((record: any) => {
            const statusLabel =
              record.status === "present"
                ? "✓ Geldi"
                : record.status === "absent"
                  ? "✕ Gelmedi"
                  : record.status === "excused"
                    ? "○ İzinli"
                    : record.status === "compensation"
                      ? "✓ Geldi · Telafi"
                      : record.status || "—";

            const group = record.group_id
              ? historyGroupMap.get(record.group_id)
              : null;

            const branchIdForRecord =
              record.branch_id ?? group?.branch_id ?? null;

            const branch = branchIdForRecord
              ? historyBranchMap.get(branchIdForRecord)
              : null;

            const coach = record.coach_id
              ? historyCoachMap.get(record.coach_id)
              : null;

            const consumesPackage =
              record.status === "present" ||
              record.status === "absent" ||
              record.status === "excused";

            return (
              <article key={record.id}>
                <div>
                  <strong>{statusLabel}</strong>

                  <p>
                    {fmtDate(record.lesson_date)}
                    {branch?.name ? ` • ${branch.name}` : ""}
                    {group?.name ? ` • ${group.name}` : ""}
                    {coach?.full_name ? ` • ${coach.full_name}` : ""}
                    {record.coach_note ? ` • Not: ${record.coach_note}` : ""}
                  </p>
                </div>

                <span>
                  {consumesPackage
                    ? "Paket ders hakkından düşer"
                    : record.status === "compensation"
                      ? "Normal paket hakkından düşmez"
                      : "—"}
                </span>
              </article>
            );
          })}

          {!attendanceRecords.length && (
            <p className="empty">Henüz yoklama kaydı bulunmuyor.</p>
          )}
        </div>
      </section>

      {/* =====================================================
          TELAFİ / DERS HAREKETLERİ
          ===================================================== */}

      <section className="panel" id="ders-hareketleri" data-file-panel="lessons">
        <h2>Ders ve telafi</h2>
        <div className="dfNavy"><div className="dfCounts">
          <span><b>{rightsAvailable?normalRemaining:"—"}</b>Normal</span>
          <span><b>{rightsAvailable?compensationBalance:"—"}</b>Telafi</span>
          <span><b>{rightsAvailable?totalRights:"—"}</b>Toplam</span>
        </div></div>
        <div className="dfRecords">
          <div>Normal bitiş <b>{fmtDate(normalEndDate)}</b></div>
          <div>Telafili bitiş <b>{fmtDate(compensationEndDate)}</b></div>
          {rightsAvailable&&<div>Planlanmamış <b>{Math.max(0,unscheduledMakeups)}</b></div>}
        </div>
        <div id="dfLessonActions" />
        <details className="dfStats" open={!!(canManageCompensation && rightsAvailable && unscheduledMakeups>0)}>
          <summary>Ders hakları ve yoklama ayrıntıları</summary>
      <section className="metricGrid">
        <article>
          <span>Normal Ders</span>
          <strong>{normalTotal}</strong>
        </article>

        <article>
          <span>Yoklama</span>
          <AttendanceSummary summary={currentAttendanceSummary} otherPackageMakeups={otherPackageMakeups} />
        </article>

        <article>
          <span>Kalan Ders</span>
          <strong>{normalRemaining}</strong>
        </article>

        <article>
          <span>Bu Dönemin Telafisi</span>
          <strong>{rightsAvailable ? `+${compensationBalance}` : "—"}</strong>
          {rightsAvailable && compensationBalance > 0 && <small>Son planlanan telafi: {makeupDateLabel}</small>}
          {rightsAvailable && unscheduledMakeups > 0 && <small>{unscheduledMakeups} ders planlanacak</small>}
          {canManageCompensation&&rightsAvailable&&unscheduledMakeups>0&&<MakeupCompletion key={openRights.map(r=>r.id).join(",")} options={openRights} remaining={compensationBalance} normal={normalRemaining}/>}
        </article>

        <article>
          <span>Toplam Kalan</span>
          <strong>{totalRights}</strong>
        </article>

        <article>
          <span>Normal Bitiş</span>
          <strong>{fmtDate(normalEndDate)}</strong>
        </article>

        <article>
          <span>Telafili Bitiş</span>
          <strong>{fmtDate(compensationEndDate)}</strong>
        </article>
      </section>
        </details>
        {rightsAvailable&&<div className="dfRecords">
          <div>Bu dönem planlanan telafiler <b>{periodCompensations.filter(item=>item.status==="planned").length}</b></div>
          <div>Tamamlanan telafiler <b>{periodCompensations.filter(item=>item.status==="completed").length}</b></div>
          {unscheduledMakeups<0&&<p role="alert">Planlanan telafi sayısı bakiyeyi aşıyor. Ders hareketlerini kontrol edin.</p>}
        </div>}
        <div className="panelHead">
          <div>
            <p>DERS HAREKETLERİ</p>
            <h2>Normal ders ve telafi geçmişi</h2>
          </div>
        </div>

        <div className="list">
          {!rightsAvailable && <p className="empty">Telafi bilgileri doğrulanamadı. Sayfayı yenileyip kontrol edin.</p>}
          {plannedCompensations.map((item:any)=>{
            const schedule=cancellationSchedulesResult.data?.find((row:any)=>row.id===item.target_schedule_id);
            const targetGroup=operationGroups.find((row:any)=>row.id===(schedule?.group_id||item.target_group_id));
            const targetBranch=operationBranches.find((row:any)=>row.id===targetGroup?.branch_id);
            const notice=messages.find((row:any)=>row.template_key==="compensation_plan_change"&&row.metadata?.compensation_id===item.id&&row.status!=="cancelled"&&row.metadata?.current_plan?.date===item.lesson_date&&row.metadata?.current_plan?.schedule_id===item.target_schedule_id&&Boolean(row.metadata?.current_plan?.cancelled)===(item.status==="cancelled"));
            return <article key={`planned-${item.id}`} className="compensationCard">
              <div className="compensationCardHead"><div><small>TELAFİ DERSİ</small><h3>{fmtDate(item.lesson_date)}{schedule?.start_time?` · ${String(schedule.start_time).slice(0,5)}–${String(schedule.end_time).slice(0,5)}`:""}</h3></div><span className={`compensationStatus ${item.status}`}>{item.status==="planned"?"Planlandı":item.status==="completed"?"Tamamlandı":"İptal edildi"}</span></div>
              <div className="compensationLocation">{item.enrollment_id === enrollment?.id ? "Bu dönemin telafisi" : item.enrollment_id ? "Başka dönemin telafisi" : "Kayıt dönemi belirsiz"}</div>
              <div className="compensationLocation">{[targetBranch?.name,targetGroup?.name].filter(Boolean).join(" · ")||"Seans bilgisi"}</div>
              {item.note&&<details className="compensationSource"><summary>Kaynak ders ve açıklama</summary><p>{item.note}</p></details>}
              {canManageCompensation&&<CompensationPlanEditor studentId={student.id} id={item.id} date={item.lesson_date} status={item.status} canPrepare={activityLogs.some((row:any)=>row.source_id===item.id&&["compensation_cancelled","compensation_rescheduled"].includes(row.activity_type))} notification={notice?{id:notice.id,body:notice.message_body,recipient:notice.recipient||"",status:notice.status}:null} schedules={operationSchedules} groups={operationGroups} branches={operationBranches}/>}
            </article>;
          })}
          {lessonLedger.map((item: any) => (
            <article key={item.id}>
              <div>
                <strong>
                  {item.lesson_type === "compensation"
                    ? "TELAFİ"
                    : "NORMAL DERS"}{" "}
                  {item.direction === "credit" ? "+" : "-"}
                  {item.lesson_count}
                </strong>

                <p>{item.reason || item.description || "Ders hareketi"}</p>
              </div>

              <span>
                {item.approval_status} •{" "}
                {fmt(item.approved_at ?? item.created_at)}
              </span>
            </article>
          ))}

          {!lessonLedger.length && !plannedCompensations.length && (
            <p className="empty">Henüz ders hareketi yok.</p>
          )}
        </div>
      </section>

      {/* =====================================================
          ANTRENÖR RAPORLARI
          ===================================================== */}

      <section className="panel" id="gelisim" data-file-panel="growth">
        <div className="scData">Seviye<b>{student.swimming_level||"Değerlendirilmedi"}</b><a href="#scLevel">Seviyeyi göster</a></div>
        <h2>Beceri takibi</h2>
        {review ? <>
          <div className="scObservation">{fmtDate(review.review_month)} · {[review.author].flat()[0]?.full_name || "Onaylı değerlendirme"}</div>
          {skillLines.map(([skill,value],index)=><div key={index} className="scGrade"><span>{skill}</span><progress value={grades.indexOf(value)} max={3}/><b>{value}</b></div>)}
          <p style={{whiteSpace:"pre-wrap"}}>{review.body}</p>
        </> : <p>{!monthlyResult?"Aylık değerlendirmeleri yetkili yöneticiler ve ilgili eğitmen görebilir.":monthlyResult.error?"Değerlendirme yüklenemedi.":"Henüz onaylı beceri değerlendirmesi yok."}</p>}
        <a className="scNote" href="#gelisim-notu">Gelişim notu ekle →</a>
        <div className="panelHead">
          <div>
            <p>ANTRENÖR RAPORLARI</p>
            <h2>Gelişim, seviye ve grup uyumu</h2>
          </div>
        </div>

        <div className="list">
          {coachReports.map((report: any) => (
            <article key={report.id}>
              <div>
                <strong>{report.title}</strong>

                <p>{report.description}</p>
              </div>

              <span>
                {report.severity} • {report.management_status} •{" "}
                {fmt(report.submitted_at)}
              </span>
            </article>
          ))}

          {!coachReports.length && (
            <p className="empty">Henüz antrenör raporu yok.</p>
          )}
        </div>
      </section>

      {/* =====================================================
          KAYIT / YENİLEME GEÇMİŞİ
          ===================================================== */}

      <section className="panel" data-file-panel="registration">
        <div className="panelHead">
          <div>
            <p>KAYIT GEÇMİŞİ</p>
            <h2>Paketler ve kayıt yenilemeleri</h2>
          </div>

          <strong>Toplam Kayıt: {enrollmentHistory.length}</strong>
        </div>

        <div className="list">
          {enrollmentHistory.map((item: any) => {
            const group = item.group_id
              ? historyGroupMap.get(item.group_id)
              : null;

            const branchIdForEnrollment =
              item.branch_id ?? group?.branch_id ?? null;

            const branch = branchIdForEnrollment
              ? historyBranchMap.get(branchIdForEnrollment)
              : null;

            const packageItem = item.package_id
              ? historyPackageMap.get(item.package_id)
              : null;

            const coach = item.coach_id
              ? historyCoachMap.get(item.coach_id)
              : null;

            const total = Number(
              item.total_lessons ?? packageItem?.lesson_count ?? 0,
            );

            const used = Number(item.used_lessons ?? 0);
            const remaining = Math.max(0, total - used);

            const statusLabel =
              item.status === "active"
                ? "AKTİF"
                : item.status === "scheduled"
                  ? "SONRAKİ DÖNEM · OTOMATİK BAŞLAYACAK"
                : item.status === "completed"
                  ? "TAMAMLANDI"
                  : item.status === "cancelled"
                    ? "İPTAL"
                    : item.status
                      ? String(item.status).toUpperCase()
                      : "—";

            return (
              <article key={item.id}>
                <div>
                  <strong>
                    {packageItem?.name ||
                      (total ? `${total} Derslik Paket` : "Kayıt")}
                    {" • "}
                    {statusLabel}
                  </strong>

                  <p>
                    {branch?.name || "Şube bilgisi yok"}
                    {" • "}
                    {group?.name || "Grup bilgisi yok"}
                    {coach?.full_name ? ` • ${coach.full_name}` : ""}
                  </p>

                  <p>
                    Başlangıç: {fmtDate(item.start_date)}
                    {" • "}
                    Planlanan Bitiş: {fmtDate(item.planned_end_date)}
                  </p>
                </div>

                <span>
                  {used} kullanıldı • {remaining} kaldı
                </span>
              </article>
            );
          })}

          {!enrollmentHistory.length && (
            <p className="empty">Henüz kayıt geçmişi bulunmuyor.</p>
          )}
        </div>
      </section>

      {/* =====================================================
          NOTLAR + İŞLEM GEÇMİŞİ
          ===================================================== */}

      <div className="twoColumn">
        <section className="panel" id="notlar" data-file-panel="notes">
          <div className="panelHead">
            <div>
              <p>NOTLAR</p>
              <h2>Öğrenci notları</h2>
            </div>
          </div>

          <CommunicationSummary studentId={student.id} organizationId={profile.organization_id!}/>
          <form action={addStudentNote} className="noteForm">
            <input type="hidden" name="student_id" value={student.id} />

            <select name="note_type">
              <option value="general">Genel</option>

              <option value="coach">Antrenör</option>

              <option value="health">Sağlık</option>

              <option value="finance">Ödeme</option>

              <option value="crm">Kayıt</option>
            </select>

            <textarea
              name="body"
              rows={4}
              placeholder="Yeni not yazın..."
              required
            />

            <label className="reminderField">
              Hatırlatma Tarihi / Saati (isteğe bağlı)
              <input name="reminder_at" type="datetime-local" />
              <small>Boş bırakırsanız yalnızca normal öğrenci notu olarak kaydedilir.</small>
            </label>

            <label className="checkbox">
              <input type="checkbox" name="is_guardian_visible" /> Veli
              panelinde paylaş ve bildirim oluştur
            </label>

            <PendingSubmitButton
              className="primaryButton"
              pendingText="Not ekleniyor…"
            >
              Notu Ekle
            </PendingSubmitButton>
          </form>

          <NoteFilters/>
          <StudentNoteFollowUps studentId={student.id}><div className="list">
            {notes.map((note: any) => (
              <article key={note.id} className="managedNote" data-kind={note.note_type}>
                <div>
                  <strong>{noteLabels[note.note_type] || "Öğrenci Notu"}</strong><small style={{display:"block",marginTop:6,color:note.is_guardian_visible?"#087443":"#66758a"}}>{note.is_guardian_visible?"Alıcı: bağlı portal velileri · Mesajlar ekranında görünür":"Kurum içi · Yalnızca yetkili personel görür"}</small>

                  <p>{note.body}</p>
                  <StudentNoteFollowUp noteId={note.id}/>
                </div>

                <div style={{ display: "grid", gap: 8, justifyItems: "end" }}>
                  <span>{fmt(note.created_at)}</span>

                  <details className="noteEdit">
                    <summary>Düzenle</summary>
                    <form action={updateStudentNote}>
                      <input type="hidden" name="student_id" value={student.id} />
                      <input type="hidden" name="note_id" value={note.id} />
                      <textarea name="body" rows={3} defaultValue={note.body} required />
                      <PendingSubmitButton pendingText="Not güncelleniyor…">Değişikliği Kaydet</PendingSubmitButton>
                    </form>
                  </details>

                  {canManageDestructiveActions && (
                    <form action={deleteStudentNote}>
                      <input
                        type="hidden"
                        name="student_id"
                        value={student.id}
                      />
                      <input type="hidden" name="note_id" value={note.id} />
                      <button
                        type="submit"
                        style={{
                          border: "1px solid #efcaca",
                          borderRadius: 8,
                          padding: "6px 8px",
                          background: "#fff3f3",
                          color: "#a52c2c",
                          fontSize: 11,
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        Notu Sil
                      </button>
                    </form>
                  )}
                </div>
              </article>
            ))}

            {notesError && <p role="alert">Öğrenci notlarının tamamı yüklenemedi. Sayfayı yenileyerek tekrar deneyin.</p>}
            {!notesError && !notes.length && !paymentNotes.length && !registrationNotes.length && (
              <p className="empty">Henüz not yok.</p>
            )}
          </div></StudentNoteFollowUps>

          {paymentNotes.length > 0 && (
            <div className="registrationNotesBlock">
              <div className="panelHead compact"><h3>Ödeme açıklamaları</h3></div>
              <div className="list">
                {paymentNotes.map((payment) => (
                  <article key={payment.id} className="managedNote" data-kind="finance">
                    <div>
                      <strong>Ödeme Notu</strong>
                      <p>{payment.description}</p>
                    </div>
                    <span>{fmt(payment.received_at || payment.created_at)}</span>
                  </article>
                ))}
              </div>
            </div>
          )}

          <div className="registrationNotesBlock">
            <div className="panelHead compact">
              <div>
                <p>KAYIT AŞAMASINDAKİ NOTLAR</p>
                <h3>Ön kayıt ve kesin kayıt notları</h3>
              </div>
            </div>

            <div className="list">
              {registrationNotes.map((note: any) => (
                <article key={note.id} className="managedNote" data-kind="crm">
                  <div>
                    <strong>{note.title || "Kayıt Notu"}</strong>
                    <p>{note.description || "—"}</p>
                    {note.reminder_at ? <small>Hatırlatma: {fmt(note.reminder_at)}</small> : null}
                  </div>
                  <div className="noteControls">
                    <span>{fmt(note.performed_at)}</span>
                    <details className="noteEdit">
                      <summary>Düzenle</summary>
                      <form action={updateRegistrationNote}>
                        <input type="hidden" name="student_id" value={student.id} />
                        <input type="hidden" name="note_id" value={note.id} />
                        <textarea name="body" rows={3} defaultValue={note.description || ""} required />
                        <PendingSubmitButton pendingText="Not güncelleniyor…">Değişikliği Kaydet</PendingSubmitButton>
                      </form>
                    </details>
                    {canManageDestructiveActions ? (
                      <form action={deleteRegistrationNote}>
                        <input type="hidden" name="student_id" value={student.id} />
                        <input type="hidden" name="note_id" value={note.id} />
                        <button type="submit" className="deleteNoteButton">Notu Sil</button>
                      </form>
                    ) : null}
                  </div>
                </article>
              ))}
              {!registrationNotes.length ? <p className="empty">Kayıt aşamasından aktarılan not bulunmuyor.</p> : null}
            </div>
          </div>
        </section>

        <section className="panel" id="islem-gecmisi" data-file-panel="history">
          <div className="panelHead">
            <div>
              <p>İŞLEM GEÇMİŞİ</p>
              <h2>Öğrenci hareketleri</h2>
            </div>
          </div>

          <HistoryFilter><div className="timeline">
            {operationalActivityLogs.map((event: any) => (
              <article key={event.id}>
                <i />

                <div>
                  <strong>{event.title}</strong>

                  <p>{event.description || event.activity_type}</p>

                  <span>{fmt(event.performed_at ?? event.created_at)}</span>
                </div>
              </article>
            ))}

            {!operationalActivityLogs.length &&
              oldTimeline.map((event: any) => (
                <article key={event.id}>
                  <i />

                  <div>
                    <strong>{event.title}</strong>

                    <p>{event.description || event.event_type}</p>

                    <span>{fmt(event.event_date)}</span>
                  </div>
                </article>
              ))}

            {!operationalActivityLogs.length && !oldTimeline.length && (
              <p className="empty">Henüz işlem geçmişi yok.</p>
            )}
          </div>
        </HistoryFilter></section>
      </div>

      {/* =====================================================
          MESAJLAR
          ===================================================== */}

      <div className="twoColumn">
        <section className="panel" id="mesajlar" data-file-panel="messages">
          {!registrationPending && enrollment && ["owner","admin","branch_manager","registration_staff"].includes(profile.role) && <a className="dfMessage" href={`/kayit-tamamlama/${student.id}?completed=1#whatsapp`}>Logolu kayıt mesajını aç ›</a>}
          <div className="panelHead">
            <div>
              <p>MESAJ GEÇMİŞİ</p>
              <h2>Veli iletişimi</h2>
            </div>
          </div>

          <div className="list">
            {fileHistory(messages,contactLogs).map(({row,source})=>{
              const title=source==="contact"?row.contact_type:row.template_key;
              const label=({registration:"Kayıt onayı",guardian_portal_setup:"Portal giriş bilgileri",compensation_plan_change:"Telafi planı değişikliği",renewal:"Kayıt yenileme",payment:"Ödeme"} as Record<string,string>)[title||""]||title||"Bilgilendirme";
              const state=({prepared:"Hazır · Gönderilmedi",opened:"Açıldı · Gönderim doğrulanmadı",sent:"Gönderildi",cancelled:"Geçersiz / Önceki plan",failed:"Gönderilemedi"} as Record<string,string>)[row.status||""]||row.status||"Durum bilinmiyor";
              return <article key={source+row.id} className="dfHistoryMessage">
                <div><strong>{label}</strong><MessageBody body={source==="contact"?row.message_text:row.message_body}/></div>
                <span>{row.channel==="whatsapp"?"WhatsApp · ":""}{state} · {fmt(row.sent_at||row.prepared_at||row.created_at)}</span>
              </article>;
            })}
            {(contactLogsResult.error||messagesResult.error)&&<p role="alert">Mesaj geçmişinin tamamı yüklenemedi.</p>}
            {!contactLogsResult.error && !messagesResult.error && !contactLogs.length && !messages.length && (
              <p className="empty">Henüz mesaj kaydı yok.</p>
            )}
          </div>
        </section>

        <section className="panel" data-file-panel="registration">
          <div className="panelHead">
            <div>
              <p>KAYIT DURUMU</p>
              <h2>Ders ve yenileme özeti</h2>
            </div>
          </div>

          <div className="infoRows">
            <div>
              <span>Normal Paket</span>
              <strong>{normalTotal} ders</strong>
            </div>

            <div>
              <span>Yoklama</span>
              <AttendanceSummary summary={currentAttendanceSummary} otherPackageMakeups={otherPackageMakeups} />
            </div>

            <div>
              <span>Kalan Ders</span>
              <strong>{normalRemaining} ders</strong>
            </div>

            <div>
              <span>Bu Dönemin Telafisi</span>
              <strong>{compensationBalance} ders</strong>
            </div>

            <div>
              <span>Toplam Kalan</span>
              <strong>{totalRights} ders</strong>
            </div>

            <div>
              <span>Son Ödeme</span>
              <strong>{fmt(paymentSummary?.last_payment_at)}</strong>
            </div>
          </div>
        </section>
      </div>
    </main></PassiveStudentGuard>
  );
}

export default async function MeasuredPage(props:Parameters<typeof StudentFile>[0]) {
  return timed("student-file",()=>StudentFile(props));
}

