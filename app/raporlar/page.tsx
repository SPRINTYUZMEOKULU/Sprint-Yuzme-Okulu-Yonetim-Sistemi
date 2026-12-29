import {makeupAudit,auditTitle} from "@/lib/dashboard/makeup-audit";
import { sprintAgeLabel } from "@/lib/sprint-age";
import { isCollectedPayment, periodPackageBalance } from "@/lib/guardian/payment-summary";
import { formatDisplayDate } from "@/lib/dates/display";
import { readSettings } from "@/lib/settings/server";
import { indexLessonContext, loadLessonRightsContext, rightsForEnrollment } from "@/lib/students/lesson-rights-context";
import Link from "next/link";
import { startsAfterToday } from "@/lib/students/start-status";
import Monthly, {type Entry,type Period} from "./monthly";
import ReportExports from "./report-exports";
import { normalizeWeekday } from "@/lib/schedules/weekday";
import { filterEffectivelyActiveSchedules } from "@/lib/schedules/effective";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import "./reports.css";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | undefined>;

type Branch = { id: string; name: string; is_active: boolean };
type Group = { id: string; branch_id: string | null; name: string; primary_coach_id: string | null; is_active: boolean };
type Student = { guardian_name?:string|null; birth_date?:string|null; id: string; first_name: string | null; last_name: string | null; status: string | null; branch_id: string | null; created_at: string };
type Enrollment = { id: string; student_id: string; branch_id: string | null; group_id: string | null; start_date: string | null; planned_end_date: string | null; total_lessons: number | null; used_lessons: number | null; status: string | null; created_at: string; lesson_weekdays: number[] | null; package_id: string | null; payment_due_date: string | null; start_confirmation_required?: boolean; actual_started_at?: string | null };
type Attendance = { id: string; enrollment_id?: string | null; student_id: string; group_id: string | null; schedule_id: string | null; coach_id: string | null; lesson_date: string; status: string | null; branch_id: string | null; coach_note: string | null };
type Payment = { id: string; student_id: string | null; enrollment_id: string | null; amount: number | string | null; payment_status: string | null; payment_method: string | null; received_at: string | null; cancelled_at: string | null; cash_handover_status: string | null };
type Profile = { id: string; full_name: string | null; role: string | null };
type Schedule = { id: string; branch_id: string | null; group_id: string | null; coach_id: string | null; weekday: number; start_time: string; is_active: boolean };

function isoToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function isIsoDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}

function money(value: number) {
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 }).format(value || 0);
}

function pct(value: number) {
  return `${Math.round(value)}%`;
}

function statusIsPresent(status?: string | null) {
  const s = String(status || "").toLocaleLowerCase("tr-TR");
  return ["present", "attended", "geldi", "katildi", "katıldı", "completed", "tamamlandi", "tamamlandı"].includes(s);
}

function statusIsAbsent(status?: string | null) {
  const s = String(status || "").toLocaleLowerCase("tr-TR");
  return ["absent", "gelmedi", "missed", "no_show", "katilmadi", "katılmadı"].includes(s);
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const profile = await requireProfile(["owner", "admin", "branch_manager"]);
  const organizationId = profile.organization_id;
  const params = await searchParams;
  const today = isoToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthly=params.reportType==="Dönem ve Yoklama";
  const from = monthly && isIsoDate(params.from) ? params.from!.slice(0,7)+"-01" : isIsoDate(params.from) ? params.from! : monthStart;
  const to = monthly ? new Date(Date.UTC(Number(from.slice(0,4)),Number(from.slice(5,7)),0)).toISOString().slice(0,10) : isIsoDate(params.to) ? params.to! : today;
  const requestedBranch = params.branch || "all";
  if (from > to) return <main className="reportsShell"><div className="reportsError">Başlangıç tarihi bitişten sonra olamaz.<Link href="/raporlar">Tarihleri yeniden seç</Link></div></main>;

  if (!organizationId) {
    return <main className="reportsShell"><div className="reportsError">Kurum bilgisi bulunamadı.</div></main>;
  }

  const supabase = await createClient();
  const [{error:lessonSyncError},brandSettings,reportSettings]=await Promise.all([
    supabase.rpc("sync_scheduled_used_lessons",{p_organization_id:organizationId}),
    readSettings(supabase, organizationId, "kurum"),
    readSettings(supabase, organizationId, "sistem"),
  ]);
  if(lessonSyncError)return <main className="reportsShell"><div className="reportsError">Ders bakiyesi doğrulanamadı.</div></main>;

  // Read every page rather than silently accepting the Data API row limit.
  async function readAll(query: any) {
    const data: any[] = [];
    query = query.order("id");
    for (let offset = 0; ; offset += 500) {
      const result = await query.range(offset, offset + 499);
      if (result.error) return { data: null, error: result.error };
      data.push(...(result.data || []));
      if ((result.data || []).length < 500) return { data, error: null };
    }
  }

  const [branchesResult, groupsResult, studentsResult, enrollmentsResult, attendanceResult, paymentsResult, profilesResult, schedulesResult, staffResult, assignmentsResult, packagesResult, plansResult, installmentsResult, extraReceiptsResult, rightsContext] = await Promise.all([
    readAll(supabase.from("branches").select("id,name,is_active").eq("organization_id", organizationId).order("name")),
    readAll(supabase.from("training_groups").select("id,branch_id,name,is_active,primary_coach_id").eq("organization_id", organizationId).order("name")),
    readAll(supabase.from("students").select("id,first_name,last_name,guardian_name,birth_date,status,branch_id,created_at").eq("organization_id", organizationId).eq("is_deleted", false)),
    readAll(supabase.from("student_enrollments").select("id,student_id,branch_id,group_id,start_date,planned_end_date,total_lessons,used_lessons,status,created_at,lesson_weekdays,package_id,payment_due_date,start_confirmation_required,actual_started_at").eq("organization_id", organizationId)),
    readAll(supabase.from("attendance_records").select("id,enrollment_id,student_id,group_id,schedule_id,coach_id,lesson_date,status,branch_id,coach_note").eq("organization_id", organizationId).gte("lesson_date", from).lte("lesson_date", to)),
    readAll(supabase.from("student_payments").select("id,student_id,enrollment_id,amount,payment_status,payment_method,received_at,cancelled_at,cash_handover_status").eq("organization_id", organizationId)),
    readAll(supabase.from("profiles").select("id,full_name,role").eq("organization_id", organizationId)),
    readAll(supabase.from("lesson_schedules").select("id,branch_id,group_id,coach_id,weekday,start_time,is_active").eq("organization_id", organizationId).eq("is_active", true)),
    readAll(supabase.from("lesson_staff_assignments").select("id,schedule_id,coach_id,assignment_role").eq("organization_id", organizationId).eq("is_active", true)),
    readAll(supabase.from("lesson_student_assignments").select("id,schedule_id,student_id,coach_id").eq("organization_id", organizationId).eq("is_active", true)),
    readAll(supabase.from("course_packages").select("id,name,price").eq("organization_id", organizationId)),
    readAll(supabase.from("student_payment_plans").select("id,enrollment_id,total_amount,status").eq("organization_id", organizationId)),
    readAll(supabase.from("student_payment_installments").select("id,plan_id,enrollment_id,due_date,amount,paid_amount,status").eq("organization_id", organizationId)),
    readAll(supabase.from("student_activity_logs").select("id,new_value").eq("organization_id", organizationId).eq("activity_type","financial_obligation_payment")),
    loadLessonRightsContext(supabase, organizationId).catch(() => null),
  ]);

  const loadError = branchesResult.error || groupsResult.error || studentsResult.error || enrollmentsResult.error || attendanceResult.error || paymentsResult.error || profilesResult.error || schedulesResult.error || staffResult.error || assignmentsResult.error || packagesResult.error || plansResult.error || installmentsResult.error || extraReceiptsResult.error;
  if (loadError || !rightsContext) {
    return <main className="reportsShell"><div className="reportsError"><strong>Rapor verileri yüklenemedi.</strong><span>Eksik verilerle rapor oluşturulmadı. Lütfen tekrar deneyin.</span><Link href="/">Yönetim paneline dön</Link></div></main>;
  }

  const branches = (branchesResult.data || []) as Branch[];
  const groups = (groupsResult.data || []) as Group[];
  const students = (studentsResult.data || []) as Student[];
  const enrollments = (enrollmentsResult.data || []) as Enrollment[];
  const attendance = (attendanceResult.data || []) as Attendance[];
  const payments = (paymentsResult.data || []) as Payment[];
  const coaches = (profilesResult.data || []) as Profile[];
  const schedules = (schedulesResult.data || []) as Schedule[];

  const staff = staffResult.data || [];
  const assignments = assignmentsResult.data || [];
  const packages = packagesResult.data || [];
  const plans = plansResult.data || [];
  const installments = installmentsResult.data || [];
  const received = (p: Payment) => isCollectedPayment({...p,payment_status:String(p.payment_status).toLowerCase()});
  const extraReceiptIds = new Set<string>((extraReceiptsResult.data ?? []).map((r:any) => r.new_value?.payment_id));
  const packageReceipts = new Map<string, {id:string;amount:number}[]>();
  for (const p of payments) {
    if (!p.student_id || !p.enrollment_id || !received(p)) continue;
    const key = p.student_id + ":" + p.enrollment_id;
    const list = packageReceipts.get(key) ?? [];
    list.push({id:p.id,amount:Number(p.amount || 0)});
    packageReceipts.set(key,list);
  }
  const paymentClock = new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Istanbul"});
  const paymentDate = (p: Payment) => p.received_at ? paymentClock.format(new Date(p.received_at)) : "";
  const inPeriod = (p: Payment) => { const date = paymentDate(p); return Boolean(date && date >= from && date <= to); };
  const dateLabel = (value?: string | null) => value ? formatDisplayDate(value) : "—";
  const dayNames = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const branchId = requestedBranch !== "all" && branches.some((b) => b.id === requestedBranch) ? requestedBranch : "all";
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const enrollmentMap = new Map(enrollments.map((e) => [e.id, e]));
  const coachMap = new Map(coaches.map((c) => [c.id, c.full_name || "İsimsiz antrenör"]));
  const scheduleMap = new Map(schedules.map((s) => [s.id, s]));

  const enrollmentBranch = (e: Enrollment) => e.branch_id || groupMap.get(e.group_id || "")?.branch_id || studentMap.get(e.student_id)?.branch_id || null;
  const filteredEnrollments = enrollments.filter((e) => branchId === "all" || enrollmentBranch(e) === branchId);
  const filteredAttendance = attendance.filter((a) => {
    if (branchId === "all") return true;
    const schedule = a.schedule_id ? scheduleMap.get(a.schedule_id) : null;
    const group = a.group_id ? groupMap.get(a.group_id) : null;
    return (a.branch_id || schedule?.branch_id || group?.branch_id || studentMap.get(a.student_id)?.branch_id) === branchId;
  });
  const filteredPayments = payments.filter((p) => {
    if (!inPeriod(p)) return false;
    if (branchId === "all") return true;
    const paymentEnrollment = p.enrollment_id ? enrollmentMap.get(p.enrollment_id) : null;
    const paymentStudent = p.student_id ? studentMap.get(p.student_id) : null;
    return (paymentEnrollment?.branch_id || groupMap.get(paymentEnrollment?.group_id || "")?.branch_id || paymentStudent?.branch_id) === branchId;
  });

  // "Aktif öğrenci" raporu, yalnızca öğrenci kartı ve kayıt dönemi birlikte aktifse sayılır.
  // Böylece pasife alınmış kursiyerin eski aktif enrollment kaydı raporu şişirmez.
  const hasActiveStudent = (e: Enrollment) => studentMap.get(e.student_id)?.status === "active";
  const isWaiting = (e: Enrollment) => hasActiveStudent(e) && (e.status === "scheduled" || (e.status === "active" && startsAfterToday(e, today)));
  const activeEnrollments = filteredEnrollments.filter((e) => e.status === "active" && hasActiveStudent(e) && !isWaiting(e));
  const activeEnrollmentIds = new Set(activeEnrollments.map(e => e.id));
  const inconsistentPeriods = filteredEnrollments.filter((e) => e.status === "active" && studentMap.get(e.student_id)?.status !== "active");
  const inconsistentActiveEnrollmentCount = inconsistentPeriods.length;
  const inconsistentStudents = new Set(inconsistentPeriods.map(e => e.student_id)).size;
  const activeStudentIds = new Set(activeEnrollments.map((e) => e.student_id));
  const reportStatus = ["all","passive","pending"].includes(params.status || "") ? params.status! : "active";
  const reportEnrollments = filteredEnrollments.filter(e => studentMap.has(e.student_id) && (reportStatus === "all" || (reportStatus === "active" ? activeEnrollmentIds.has(e.id) : reportStatus === "pending" ? isWaiting(e) : !hasActiveStudent(e) || !["active", "scheduled"].includes(e.status || ""))));
  const enrollmentScope = (e: Enrollment) => !hasActiveStudent(e) ? "passive" : isWaiting(e) ? "pending" : e.status === "active" ? "active" : "closed";
  const scopeLabels = {active:"Aktif kayıt",pending:"Henüz başlamamış",passive:"Pasif kursiyer kaydı",closed:"Kapanmış dönem"};
  const scopeLabel = (e?: Enrollment) => e ? scopeLabels[enrollmentScope(e)] : "Dönem bağlantısı yok";
  const scopeRows = (["active","pending","passive","closed"] as const).map(scope => {
    const records = filteredEnrollments.filter(e => studentMap.has(e.student_id) && enrollmentScope(e) === scope);
    return {scope,label:scopeLabels[scope],records:records.length,students:new Set(records.map(e=>e.student_id)).size};
  });
  const presentCount = filteredAttendance.filter((a) => statusIsPresent(a.status)).length;
  const absentCount = filteredAttendance.filter((a) => statusIsAbsent(a.status)).length;
  const attendanceBase = presentCount + absentCount;
  const attendanceRate = attendanceBase ? (presentCount / attendanceBase) * 100 : 0;
  const validPayments = filteredPayments.filter(received);
  const collectionTotal = validPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const forStudent = indexLessonContext(rightsContext);
  const rightsByEnrollment = new Map(enrollments.map(enrollment => [enrollment.id, rightsForEnrollment(forStudent(enrollment.student_id), enrollment)]));
  const remainingLessons = activeEnrollments.reduce((sum,e) => sum + rightsByEnrollment.get(e.id)!.total, 0);

  const reportBranches = [...branches, ...(activeEnrollments.some(e => !branchMap.has(enrollmentBranch(e) || "")) ? [{id:"unassigned",name:"Şubesi belirlenemeyen",is_active:false}] : [])];
  const branchRows = reportBranches
    .filter((b) => branchId === "all" || b.id === branchId)
    .map((branch) => {
      const branchEnrollments = activeEnrollments.filter((e) => (branchMap.has(enrollmentBranch(e) || "") ? enrollmentBranch(e) : "unassigned") === branch.id);
      const studentIds = new Set(branchEnrollments.map((e) => e.student_id));
      const branchAttendance = attendance.filter((a) => {
        const schedule = a.schedule_id ? scheduleMap.get(a.schedule_id) : null;
        const group = a.group_id ? groupMap.get(a.group_id) : null;
        return (a.branch_id || schedule?.branch_id || group?.branch_id || studentMap.get(a.student_id)?.branch_id) === branch.id;
      });
      const p = branchAttendance.filter((a) => statusIsPresent(a.status)).length;
      const a = branchAttendance.filter((row) => statusIsAbsent(row.status)).length;
      const branchPayments = payments.filter((payment) => {
        const paymentEnrollment = payment.enrollment_id ? enrollmentMap.get(payment.enrollment_id) : null;
        const paymentStudent = payment.student_id ? studentMap.get(payment.student_id) : null;
        const belongsToBranch = (paymentEnrollment?.branch_id || groupMap.get(paymentEnrollment?.group_id || "")?.branch_id || paymentStudent?.branch_id) === branch.id;
        return belongsToBranch && received(payment) && inPeriod(payment);
      });
      return {
        id: branch.id,
        name: branch.name,
        students: studentIds.size,
        groups: groups.filter((g) => g.branch_id === branch.id && g.is_active).length,
        attendance: p + a ? (p / (p + a)) * 100 : 0,
        collection: branchPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
      };
    })
    .sort((a, b) => b.students - a.students);

  const coachRows = coaches.filter(c => ["coach","admin","branch_manager","owner"].includes(c.role || "")).map((coach) => {
    const coachAttendance = filteredAttendance.filter((a) => a.coach_id === coach.id);
    const uniqueLessons = new Set(coachAttendance.map((a) => `${a.lesson_date}:${a.schedule_id || a.group_id || "lesson"}`));
    const p = coachAttendance.filter((a) => statusIsPresent(a.status)).length;
    const a = coachAttendance.filter((row) => statusIsAbsent(row.status)).length;
    const assignedGroups = new Set(groups.filter((g) => g.is_active && g.primary_coach_id === coach.id && (branchId === "all" || g.branch_id === branchId)).map((g) => g.id));
    return { id: coach.id, name: coach.full_name || "İsimsiz antrenör", lessons: uniqueLessons.size, students: p + a, attendance: p + a ? (p / (p + a)) * 100 : 0, groups: assignedGroups.size };
  }).filter((row) => row.lessons > 0 || row.groups > 0).sort((a, b) => b.lessons - a.lessons || a.name.localeCompare(b.name, "tr"));

  function studentIndex<T extends {student_id?:string|null}>(rows:T[]) {
    const index=new Map<string,T[]>();
    for(const row of rows){
      if(row.student_id==null)continue;
      const bucket=index.get(row.student_id);
      if(bucket)bucket.push(row);else index.set(row.student_id,[row]);
    }
    return index;
  }
  const visibleRecords=studentIndex(filteredAttendance);
  const allRecords=studentIndex(attendance);
  const studentPeriods=studentIndex(enrollments);
  const assignmentIndex=studentIndex<any>(assignments);
  const studentRows = reportEnrollments.map((enrollment) => {
    const student = studentMap.get(enrollment.student_id)!;
    const records = visibleRecords.get(student.id) ?? [];
    const p = records.filter((a) => statusIsPresent(a.status)).length;
    const a = records.filter((row) => statusIsAbsent(row.status)).length;
    return {
      id: student.id,
      enrollmentId: enrollment.id,
      registered: dateLabel(enrollment.created_at),
      start: dateLabel(enrollment.start_date),
      end: dateLabel(enrollment.planned_end_date),
      days: (enrollment.lesson_weekdays || []).map(d => dayNames[normalizeWeekday(d)]).join(", ") || "Belirtilmedi",
      name: `${student.first_name || ""} ${student.last_name || ""}`.trim(),
      branch: branchMap.get(enrollmentBranch(enrollment) || "") || "—",
      group: groupMap.get(enrollment?.group_id || "")?.name || "—",
      used: rightsByEnrollment.get(enrollment.id)!.used,
      normalRemaining: rightsByEnrollment.get(enrollment.id)!.normal,
      compensation: rightsByEnrollment.get(enrollment.id)!.compensation,
      remaining: rightsByEnrollment.get(enrollment.id)!.total,
      total: Number(enrollment?.total_lessons || 0),
      attendance: p + a ? (p / (p + a)) * 100 : 0,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "tr"));

  const methodRows = Array.from(validPayments.reduce((map, payment) => {
    const method = String(payment.payment_method || "Belirtilmedi");
    map.set(method, (map.get(method) || 0) + Number(payment.amount || 0));
    return map;
  }, new Map<string, number>()).entries()).sort((a, b) => b[1] - a[1]);

  type Note = { subject: string; detail: string; href: string };
  const notes: Note[] = [];
  const addNote = (subject: string, detail: string, href = "/operasyon-plani") => notes.push({subject, detail, href});
  const currentSchedules = filterEffectivelyActiveSchedules(schedules, branches, groups).filter(sc => branchId === "all" || sc.branch_id === branchId);
  // Calculate against all history before applying branch/status report filters.
  const periodNumbers = new Map<string, number>();
  const histories = new Map<string, Enrollment[]>();
  for (const e of enrollments) histories.set(e.student_id, [...(histories.get(e.student_id) || []), e]);
  for (const history of Array.from(histories.values())) history
    .sort((a,b) => String(a.start_date || a.created_at).localeCompare(String(b.start_date || b.created_at)) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .forEach((e,i) => periodNumbers.set(e.id, i + 1));
  const financeRows = reportEnrollments.map(e => {
    const student = studentMap.get(e.student_id)!;
    const name = `${student.first_name || ""} ${student.last_name || ""}`.trim();
    const rights = rightsByEnrollment.get(e.id)!;
    const hasRenewal = (studentPeriods.get(e.student_id) ?? []).some(next => next.id !== e.id && ["active", "scheduled"].includes(next.status || "") && String(next.start_date || "") > String(e.start_date || ""));
    const activePlans = plans.filter(p => p.enrollment_id === e.id && !["cancelled","canceled"].includes(p.status));
    const rawPrice = activePlans.length === 1 ? (activePlans[0].total_amount == null ? NaN : Number(activePlans[0].total_amount)) : null;
    // Same package source as the Payment Center, scoped to this enrollment.
    // Keep the source visible: catalog prices are not historical agreed prices.
    const packagePrice = packages.find(p => p.id === e.package_id)?.price;
    const catalogPrice = packagePrice == null || packagePrice === "" ? null : Number(packagePrice);
    const price = activePlans.length === 1 ? (rawPrice !== null && Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : null)
      : activePlans.length === 0 && catalogPrice !== null && Number.isFinite(catalogPrice) && catalogPrice >= 0 ? catalogPrice : null;
    const priceSource = activePlans.length === 1 ? "Kayıt dönemi ödeme planı" : price !== null ? "Ödeme Merkezi · güncel paket ücreti" : "Ücret kaydı eksik / çelişkili";
    const periodNumber = periodNumbers.get(e.id)!;
    const {paid,remaining} = periodPackageBalance(price ?? 0, packageReceipts.get(e.student_id + ":" + e.id) ?? [], extraReceiptIds);
    const balance = price === null ? null : remaining;
    const planIds = new Set(activePlans.map(p => p.id));
    const overdue = installments.filter(i => i.enrollment_id === e.id && planIds.has(i.plan_id) && i.due_date < today && !["cancelled","paid"].includes(i.status)).reduce((sum,i) => sum + Math.max(0, Number(i.amount)-Number(i.paid_amount)), 0);
    const status = balance === null ? "Ücret kontrolü gerekli" : balance === 0 ? "Borcu yok" : overdue > 0 || (e.payment_due_date && e.payment_due_date < today) ? "Gecikmiş" : paid > 0 ? "Kısmi ödeme" : "Ödeme yapılmadı";
    if (balance === null) addNote(name,"Kayıt ücreti belirlenemedi veya birden fazla ödeme planı var.",`/ogrenciler/${student.id}`);
    if (!e.start_date || !e.planned_end_date || (e.start_date && e.planned_end_date && e.start_date > e.planned_end_date)) addNote(name,"Başlangıç/bitiş tarihi eksik veya sırası hatalı.",`/ogrenciler/${student.id}`);
    if (Number(e.used_lessons) > Number(e.total_lessons)) addNote(name,"Takvime göre işlenen ders paket hakkını aşıyor.",`/ogrenciler/${student.id}`);
    if (!hasRenewal && !isWaiting(e) && e.status === "active" && student.status === "active" && ((rights.compensation<=0 && e.planned_end_date && e.planned_end_date < today) || rights.total <= 0)) addNote(name,"Aktif kayıt için yenileme veya pasife alma kontrolü gerekli.",`/ogrenciler/${student.id}`);
    if (!e.lesson_weekdays?.length) addNote(name,"Kayıtta seçili ders günleri eksik.",`/ogrenciler/${student.id}`);
    const expiredActive = e.status === "active" && hasActiveStudent(e) && !isWaiting(e) && Boolean(e.planned_end_date && e.planned_end_date < today);
    const makeupContinues = rights.compensation > 0;
    const actions: string[] = [];
    if (expiredActive) {
      actions.push(hasRenewal
        ? "Eski kayıt dönemini kapatın; yeni kayıt mevcut."
        : rights.compensation > 0
          ? "Normal paket bitti. Planlı telafileri ve saklı hakları takip edin."
          : "Kayıt süresi dolmuş, hâlâ aktif. Kaydı yenileyin; devam etmeyecekse pasife alın.");
    } else if (e.status === "active" && hasActiveStudent(e) && !isWaiting(e) && rights.total <= 0 && !hasRenewal) {
      actions.push("Ders hakkı bitmiş. Kaydı yenileyin; devam etmeyecekse pasife alın.");
    }
    if (balance === null) actions.push("Kayıt ücretini ve ödeme planını doğrulayın.");
    else if (balance > 0) actions.push(`${status === "Gecikmiş" ? "Gecikmiş ödemeyi takip edin" : "Kalan ödemeyi takip edin"}: ${money(balance)}.`);
    if (isWaiting(e)) actions.push("Başlangıç tarihini ve kursa başlatma onayını kontrol edin.");
    if (!e.start_date || !e.planned_end_date || (e.start_date && e.planned_end_date && e.start_date > e.planned_end_date)) actions.push("Başlangıç ve bitiş tarihlerini düzeltin.");
    const unplannedCompensation = rights.compensation - rights.plannedCompensation;
    if (unplannedCompensation > 0) actions.push(`${unplannedCompensation} telafi hakkı için gün ve seans planlayın.`);
    const nextActions = actions.join(" • ") || "İşlem gerekmiyor";
    for (const action of actions) addNote(name,action,`/ogrenciler/${student.id}`);
    return {id:e.id, studentId:student.id,name,periodNumber,priceSource,nextActions,scope:expiredActive ? (makeupContinues ? "Telafi devam ediyor · aktif" : "Süresi dolmuş · hâlâ aktif") : scopeLabel(e), debtStatus:balance === null ? "Belirlenemedi" : balance > 0 ? "Borcu var" : "Borcu yok", periodInfo: [hasRenewal ? "Yeni kayıt mevcut" : "", rights.compensation > 0 ? `${rights.compensation} telafi hakkı var (${rights.plannedCompensation} planlı, ${unplannedCompensation} tarih bekliyor)` : ""].filter(Boolean).join(" · ") || "—", recordStatus: (() => { const days = e.planned_end_date && isIsoDate(e.planned_end_date) ? Math.round((Date.parse(e.planned_end_date) - Date.parse(today)) / 86400000) : null; return isWaiting(e) ? "Henüz başlamadı" : days === null ? "Bitiş tarihi eksik" : days < 0 ? (makeupContinues ? "Normal paket bitti · telafi devam ediyor" : "Süresi doldu") : days === 0 ? "Bugün bitiyor" : days <= 7 ? `Bitişi yaklaşıyor (${days} gün)` : `${days} gün kaldı`; })(), endIso:e.planned_end_date || "9999-12-31", registered:dateLabel(e.created_at),start:dateLabel(e.start_date),end:dateLabel(e.planned_end_date),compensationEnd:dateLabel(rights.endDate),price,paid,balance,overdue,status};
  });
  financeRows.sort((a,b) => a.endIso.localeCompare(b.endIso) || a.name.localeCompare(b.name,"tr") || a.id.localeCompare(b.id));
  const financeSheet = (name: string, rows: typeof financeRows) => ({name,rows:[["Sıra","Öğrenci","Kayıt uyarısı","Kayıt tarihi","Başlangıç","Kayıt bitiş tarihi","Telafi bitiş tarihi","Ücret","Ödenen","Kalan","Gecikmiş taksit","Ödeme durumu","Ek dönem bilgisi","Kayıt dönemi","Kayıt durumu","Yapılacak işlemler"],...rows.map((r,i)=>[i+1,r.name,r.recordStatus,r.registered,r.start,r.end,r.compensationEnd,r.price,r.paid,r.balance,r.overdue,r.paid === 0 && (r.balance || 0)>0 ? `Ödeme yapılmadı${r.status === "Gecikmiş" ? " · Gecikmiş" : ""}` : r.status,r.periodInfo,`${r.periodNumber}. kayıt dönemi`,r.scope,r.nextActions])]});
  const assignmentRows = activeEnrollments.flatMap(e => {
    const student = studentMap.get(e.student_id)!;
    const name = `${student.first_name || ""} ${student.last_name || ""}`.trim();
    const days = new Set((e.lesson_weekdays || []).map(normalizeWeekday));
    const studentAssignments = assignmentIndex.get(e.student_id) ?? [];
    const sessions = currentSchedules.filter(sc => days.has(normalizeWeekday(sc.weekday)) && (sc.group_id === e.group_id || studentAssignments.some(a => a.schedule_id === sc.id)));
    for (const day of days) if (!sessions.some(sc => normalizeWeekday(sc.weekday) === day)) addNote(name,`${dayNames[day]} günü için eşleşen aktif seans yok.`, `/ogrenciler/${student.id}`);
    if (!sessions.length) addNote(name,"Seçili kayıt günleriyle eşleşen aktif seans bulunamadı.",`/ogrenciler/${student.id}`);
    return sessions.map(sc => {
      const assigned = studentAssignments.filter(a => a.schedule_id === sc.id && a.coach_id);
      const names = [...new Set(assigned.map(a => coachMap.get(a.coach_id) || "Bilinmeyen eğitmen"))];
      const plannedIds = [...new Set([sc.coach_id, groupMap.get(sc.group_id || "")?.primary_coach_id, ...staff.filter(a => a.schedule_id === sc.id).map(a => a.coach_id)].filter(Boolean))];
      assigned.filter(a => !plannedIds.includes(a.coach_id)).forEach(a => addNote(name,`${sc.start_time.slice(0,5)}: öğrenci eğitmeni seans eğitmen listesinde yok.`));
      const planned = plannedIds.map(id => coachMap.get(String(id)) || "Bilinmeyen eğitmen");
      if (!names.length) addNote(name,`${dayNames[normalizeWeekday(sc.weekday)]} ${sc.start_time.slice(0,5)}: öğrenciye özel eğitmen ataması eksik.`);
      if (!planned.length) addNote(name,`${sc.start_time.slice(0,5)} seansında eğitmen ataması eksik.`);
      return {id:`${e.id}:${sc.id}`,scheduleId:sc.id,name,branch:branchMap.get(sc.branch_id || "") || "—",group:groupMap.get(sc.group_id || "")?.name || "—",session:`${dayNames[normalizeWeekday(sc.weekday)]} ${sc.start_time.slice(0,5)}`,planned:planned.join(", ") || "Atama yok",assigned:names.join(", ") || "Öğrenci ataması eksik"};
    });
  });
  const lessonRows = filteredAttendance.map(a => {
    const sc = scheduleMap.get(a.schedule_id || "");
    const student = studentMap.get(a.student_id);
    const name = student ? `${student.first_name || ""} ${student.last_name || ""}`.trim() : "Silinmiş/bulunamayan öğrenci";
    if (!a.coach_id) addNote(name,`${dateLabel(a.lesson_date)} yoklamasında dersi veren eğitmen kaydı yok.`,"/yoklama");
    return {id:a.id,name,scope:scopeLabel(enrollmentMap.get(a.enrollment_id || "")),date:dateLabel(a.lesson_date),group:groupMap.get(a.group_id || sc?.group_id || "")?.name || "—",time:sc?.start_time?.slice(0,5) || "—",planned:coachMap.get(sc?.coach_id || "") || "Belirtilmedi",actual:coachMap.get(a.coach_id || "") || "Kaydedilmedi",status:statusIsPresent(a.status) ? "Katıldı" : statusIsAbsent(a.status) ? "Gelmedi" : a.status || "Belirtilmedi",note:a.coach_note || "—"};
  });
  const paymentRows = filteredPayments.map(p => ({id:p.id,name:studentMap.has(p.student_id || "") ? `${studentMap.get(p.student_id!)!.first_name || ""} ${studentMap.get(p.student_id!)!.last_name || ""}`.trim() : "Öğrenci bulunamadı",scope:scopeLabel(enrollmentMap.get(p.enrollment_id || "")),date:dateLabel(p.received_at),amount:Number(p.amount || 0),status:received(p) ? "Tahsil edildi" : p.cancelled_at ? "İptal" : p.payment_status || "Belirtilmedi",method:p.payment_method || "—",handover:p.cash_handover_status || "—"}));
  if (inconsistentActiveEnrollmentCount) addNote("Kayıt tutarlılığı",`${inconsistentStudents} pasif veya bulunamayan öğrenciye ait ${inconsistentActiveEnrollmentCount} açık dönem var. Aktif toplamlarına dahil edilmedi.`,"/ogrenciler/pasif-merkezi");
  const seenStudents = new Set<string>();
  const duplicateIds = activeEnrollments.filter(e=>{
    if(seenStudents.has(e.student_id))return true;
    seenStudents.add(e.student_id);
    return false;
  });
  duplicateIds.forEach(e => addNote(studentMap.get(e.student_id)?.first_name || "Öğrenci","Birden fazla aktif kayıt dönemi var; toplam ders hakkı kontrol edilmeli.",`/ogrenciler/${e.student_id}`));
  financeRows.forEach(r => {
    if (r.recordStatus === "Süresi doldu" || r.recordStatus === "Bugün bitiyor" || r.recordStatus.startsWith("Bitişi yaklaşıyor")) addNote(r.name,`${r.recordStatus}: kayıt yenilemesini görüşün veya dönem durumunu kontrol edin.`,`/ogrenciler/${r.studentId}`);
    if ((r.balance || 0) > 0) addNote(r.name,`${r.paid === 0 ? "Ödeme yapılmadı" : "Kısmi ödeme"}: kalan ${money(r.balance!)} için ödeme kaydını ve tahsilat durumunu kontrol edin.`,`/ogrenciler/${r.studentId}`);
  });
  const noteGroups = Array.from(notes.reduce((map, n) => {
    const key = n.detail;
    const existing = map.get(key);
    if (existing) { existing.count++; existing.subjects.add(n.subject); }
    else map.set(key, {detail:key,count:1,subjects:new Set([n.subject])});
    return map;
  }, new Map<string,{detail:string;count:number;subjects:Set<string>}>()).values()).sort((a,b)=>b.count-a.count);
  const uniqueNotes = Array.from(new Map(notes.map(n=>[`${n.subject}:${n.detail}`,n])).values());
  const requiredActions = uniqueNotes.map(n => {
    const financial = /ücret|ödeme|tahsilat/i.test(n.detail);
    const renewal = /yenile|pasife|Süresi doldu|süresi dolmuş|Bugün bitiyor|Bitişi yaklaşıyor/.test(n.detail);
    const assignment = /atama|eğitmen|seans/i.test(n.detail);
    const action = financial ? "Ödeme ve ücret kaydını kontrol et" : renewal ? "Kaydı yenile veya dönem durumunu değerlendir" : /yoklama/i.test(n.detail) ? "İlgili yoklama kaydını kontrol et" : assignment ? "Seans ve eğitmen atamasını tamamla" : /gün/.test(n.detail) ? "Kayıt günlerini kontrol et" : "Öğrenci kayıt bilgilerini kontrol et";
    const priority = /Ödeme yapılmadı|Süresi doldu|süresi dolmuş|Gecikmiş|aşıyor|birden fazla|Birden fazla|sırası hatalı/.test(n.detail) ? "Yüksek" : "Normal";
    return {...n,action,priority,category:financial ? "Finans" : renewal ? "Kayıt yenileme" : assignment ? "Seans / eğitmen" : "Kayıt bilgileri"};
  }).sort((a,b)=>(a.priority === "Yüksek" ? 0 : 1)-(b.priority === "Yüksek" ? 0 : 1) || a.subject.localeCompare(b.subject,"tr"));
  const debtTotal = financeRows.reduce((sum,r)=>sum+(r.balance || 0),0);
  const overdueTotal = financeRows.reduce((sum,r)=>sum+r.overdue,0);
  const missingCoachAttendance = filteredAttendance.filter(a => !a.coach_id);
  const missingCoachSessions = new Set(missingCoachAttendance.map(a => `${a.lesson_date}:${a.schedule_id || a.group_id || a.id}`)).size;
  const missingStudentAssignments = assignmentRows.filter(r => r.assigned === "Öğrenci ataması eksik");
  const missingAssignmentSessions = new Set(missingStudentAssignments.map(r => r.scheduleId)).size;
  const reviewPeriods = reportEnrollments.filter(e => {
    const r=rightsByEnrollment.get(e.id)!;
    return Number(e.total_lessons)>0 && r.used+r.total>Number(e.total_lessons);
  });
  const reviewSource = reviewPeriods.length ? await readAll(supabase.from("student_compensation_lessons")
    .select("id,source_request_id,lesson_adjustment_requests(status)").eq("organization_id",organizationId).eq("status","completed")).catch(()=>null) : null;
  const approvedIds=new Set((reviewSource?.data||[]).filter(x=>x.source_request_id && x.lesson_adjustment_requests?.status==="approved").map(x=>x.id));
  const reviewRows=reviewPeriods.map(e=>{
    const st=studentMap.get(e.student_id)!;
    const name=[st.first_name,st.last_name].filter(Boolean).join(" ")||"Kursiyer";
    const r=rightsByEnrollment.get(e.id)!;
    const done=forStudent(e.student_id).compensations.filter(c=>c.enrollment_id===e.id&&c.student_id===e.student_id&&c.status==="completed");
    const approved=reviewSource?.data?done.filter(c=>approvedIds.has(c.id)).length:"Belirsiz";
    const early=done.filter(c=>c.lesson_date&&e.start_date&&forStudent(e.student_id).cancellations.some(l=>l.student_id===e.student_id&&l.old_value?.cancelled_lesson_date<e.start_date!&&l.new_value?.compensation_date===c.lesson_date)).length;
    const inRange=done.filter(c=>c.lesson_date>=from&&c.lesson_date<=to);
    const available=[...(allRecords.get(e.student_id) ?? [])];
    const missing:string[]=[],unclear:string[]=[];
    let direct=0;
    for(const c of inRange){
      const idx=available.findIndex(a=>a.lesson_date===c.lesson_date&&a.enrollment_id===e.id&&a.status==="compensation");
      if(idx>=0){available.splice(idx,1);direct++}
      else (attendance.some(a=>a.student_id===e.student_id&&a.lesson_date===c.lesson_date)?unclear:missing).push(dateLabel(c.lesson_date));
    }
    const reason=[early?early+" telafi, paket öncesi iptal tarihiyle bağlantılı olabilir.":"",missing.length?"Yoklama bulunamadı ("+missing.join(", ")+").":"",unclear.length?"Aynı gün yoklama var, dönem veya telafi eşleşmesi belirsiz ("+unclear.join(", ")+").":"",!inRange.length?"Seçilen tarihlerde tamamlanan telafi yok.":""].filter(Boolean).join(" ")||"Ek hak ve paket hareketlerini inceleyin.";
    const label=name+" · "+sprintAgeLabel(st.birth_date);
    return {e,label,branch:branchMap.get(enrollmentBranch(e)||"")||"—",r,done:done.length,approved,reason,direct,count:inRange.length};
  });
  const audit=await makeupAudit(supabase,organizationId,from,to,branchId);
  const checks=(audit?.rows||[]).map(row=>{
    const s=studentMap.get(row.student);
    const name=s?[s.first_name,s.last_name].filter(Boolean).join(" ")+" · "+sprintAgeLabel(s.birth_date):"Öğrenci bilgisi yok";
    return {...row,name,known:Boolean(s),pool:branchMap.get(row.branch)||"Şube belirsiz"};
  });
  const exportSheets = [
    {name:"Yönetici özeti",rows:[
      ["Rapor aralığı",`${dateLabel(from)} – ${dateLabel(to)}`],
      ["Şube",branchId === "all" ? "Tüm şubeler" : branchMap.get(branchId) || ""],
      ["Kayıt kapsamı",reportStatus === "all" ? "Tüm kayıt geçmişi" : reportStatus === "passive" ? "Pasif / kapanmış kayıtlar" : reportStatus === "pending" ? "Henüz başlamamış kayıtlar" : "Aktif kayıtlar"],
      ["Aktif öğrenci",activeStudentIds.size],
      ["Henüz başlamamış öğrenci",new Set(filteredEnrollments.filter(isWaiting).map(e=>e.student_id)).size],
      ["Tahsilat",collectionTotal],["Tahsilat açıklaması",`${validPayments.length} alınmış ödeme · ${money(collectionTotal)} · aktif/pasif tüm geçmiş; durum ayrımı Kayıt durumları raporunda.`],
      ["Doğrulanmış kayıt borcu",money(debtTotal)],["Gecikmiş taksit",money(overdueTotal)],
      ["Kalan ders",remainingLessons],["Katılım",`${presentCount} katıldı · ${absentCount} gelmedi · ${pct(attendanceRate)}`],
      ["Eğitmen bilgisi eksik ders / seans",missingCoachSessions],
      ["Eğitmen eksikliği ayrıntısı",`${missingCoachAttendance.length} öğrenci yoklama satırı · ${missingCoachSessions} farklı tarih/seans. Seçilen tarih aralığı ve şube kapsamındadır.`],
      ["Öğrenci eğitmen ataması eksik seans",missingAssignmentSessions],
      ["Öğrenci ataması eksikliği ayrıntısı",`${missingStudentAssignments.length} öğrenci–seans eşleşmesi · ${missingAssignmentSessions} farklı seans. Güncel aktif kayıtlar ve aktif seanslar kapsamındadır.`],
      ["Borçlu kayıt sayısı",financeRows.filter(r=>(r.balance || 0)>0).length],
      ["Ücreti bilinmeyen kayıt",financeRows.filter(r=>r.balance === null).length],
      ["Borç toplamının kapsamı",financeRows.some(r=>r.balance === null) ? "Eksik toplam: ücreti bilinmeyen kayıtlar hariçtir; borçsuz oldukları anlamına gelmez." : "Seçilen kayıtların doğrulanmış borç toplamı."],
      ["Ücret açıklaması","Önce kayıt döneminin ödeme planı, yoksa Ödeme Merkezi ile aynı paket ücreti kullanılır. Güncel paket ücreti geçmişte anlaşılan ücretten farklı olabilir; Kaynağı olmayan veya çelişkili ücretler borç toplamına dahil edilmez."],
      ...branchRows.map(r=>[`Şube: ${r.name}`,`${r.students} aktif öğrenci · ${money(r.collection)} tahsilat · %${Math.round(r.attendance)} katılım`]),
      ["Öncelikli kontrol özeti",`${uniqueNotes.length} farklı kayıt uyarısı; ayrıntılar Kontrol notları raporunda.`],
      ...noteGroups.slice(0,5).map(r=>[`${r.count} kayıt`,r.detail]),
    ]},
    {name:"Kayıt durumları",rows:[["Kayıt durumu","Kayıt dönemi sayısı","Kursiyer sayısı","Tarih aralığı tahsilatı"],
      ...scopeRows.map(r=>[r.label,r.records,r.students,validPayments.filter(p=>{const e=enrollmentMap.get(p.enrollment_id || "");return e && studentMap.has(e.student_id) && enrollmentScope(e)===r.scope;}).reduce((sum,p)=>sum+Number(p.amount || 0),0)]),
      ["Dönem / öğrenci bağlantısı bulunamayan",0,0,validPayments.filter(p=>{const e=enrollmentMap.get(p.enrollment_id || "");return !e || !studentMap.has(e.student_id);}).reduce((sum,p)=>sum+Number(p.amount || 0),0)],
    ]},
    financeSheet("Kayıt ve ödeme",financeRows),
    financeSheet("Bitişi yaklaşanlar",financeRows.filter(r=>r.recordStatus.startsWith("Bitişi yaklaşıyor") || r.recordStatus === "Bugün bitiyor")),
    financeSheet("Süresi dolanlar",financeRows.filter(r=>r.recordStatus === "Süresi doldu" || r.recordStatus.startsWith("Normal paket bitti"))),
    financeSheet("Ödeme yapılmayanlar",financeRows.filter(r=>r.paid === 0 && (r.balance || 0)>0)),
    financeSheet("Kısmi ödeme yapanlar",financeRows.filter(r=>r.paid > 0 && (r.balance || 0)>0)),
    {name:"Öğrenciler",rows:[["Öğrenci","Şube","Grup","Günler","Takvime göre işlenen ders","Paket ders","Kalan ders","Telafi","Toplam kalan","Katılım %"],...studentRows.map(r=>[r.name,r.branch,r.group,r.days,r.used,r.total,r.normalRemaining,r.compensation,r.remaining,Math.round(r.attendance)])]},
    {name:"Atamalar",rows:[["Öğrenci","Şube","Grup","Seans","Seans eğitmenleri","Öğrenci eğitmeni"],...assignmentRows.map(r=>[r.name,r.branch,r.group,r.session,r.planned,r.assigned])]},
    {name:"Gerçekleşen dersler",rows:[["Tarih","Saat","Öğrenci","Grup","Mevcut plan eğitmeni","Yoklamadaki eğitmen","Durum","Ders notu","Kayıt durumu"],...lessonRows.map(r=>[r.date,r.time,r.name,r.group,r.planned,r.actual,r.status,r.note,r.scope])]},
    {name:"Tahsilat hareketleri",rows:[["Öğrenci","Tarih","Tutar","Durum","Yöntem","Kasa teslimi","Kayıt durumu"],...paymentRows.map(r=>[r.name,r.date,r.amount,r.status,r.method,r.handover,r.scope])]},
    {name:"Yapılacak işlemler",rows:[["Sıra","Öncelik","Kategori","İlgili kayıt","Eksik / kontrol konusu","Yapılması gereken"],...requiredActions.map((r,i)=>[i+1,r.priority,r.category,r.subject,r.detail,r.action])]},
    ...(audit?[{name:auditTitle,rows:[["Tarih","Saat","Öğrenci / Yaş","Şube","Kontrol"],...checks.map(r=>[dateLabel(r.date),r.time||"—",r.name,r.pool,r.pending?"Planlı · Seans yoklaması eksik":"Tamamlandı · Seans yoklaması eksik"])]}]:[]),
    {name:"Paket ve telafi kontrolü",rows:[["Öğrenci / Şube","Paket dönemi","Paket","İşlenen","Dahil telafi","Onaylı talep (ders)","Kalan normal / telafi","Yoklama "+dateLabel(from)+" – "+dateLabel(to),"Kontrol notu"],...reviewRows.map(x=>[x.label+" · "+x.branch,dateLabel(x.e.start_date)+" – "+dateLabel(x.e.planned_end_date),Number(x.e.total_lessons),x.r.used,x.done,x.approved,x.r.normal+" / "+x.r.compensation,x.direct+" / "+x.count,x.reason])]},
    {name:"Kontrol notları",rows:[["İlgili","Kontrol notu"],...uniqueNotes.map(r=>[r.subject,r.detail])]},
    {name:"Şubeler",rows:[["Şube","Aktif öğrenci","Grup","Katılım %","Tahsilat"],...branchRows.map(r=>[r.name,r.students,r.groups,Math.round(r.attendance),r.collection])]},
    {name:"Eğitmenler",rows:[["Eğitmen","Grup","Yoklamaya işlenen ders","Katılım %"],...coachRows.map(r=>[r.name,r.groups,r.lessons,Math.round(r.attendance)])]},
  ];

  if(monthly){
    const rows:Period[]=[];
    const remaining=new Set(filteredAttendance);
    function append(student:Student,e?:Enrollment){
      const ctx=forStudent(student.id);
      const records=(visibleRecords.get(student.id)??[]).filter(a=>remaining.has(a)&&(!e||a.enrollment_id===e.id));
      const entries:Entry[]=records.map(a=>{
        remaining.delete(a);
        return {date:a.lesson_date,time:scheduleMap.get(a.schedule_id||"")?.start_time.slice(0,5)||"",coach:coachMap.get(a.coach_id||"")||"",status:statusIsPresent(a.status)?"Geldi":statusIsAbsent(a.status)?"Gelmedi":a.status==="compensation"?"Telafi":a.status==="cancelled"?"İptal":a.status==="excused"?"İzinli":a.status||"Yoklama yok"};
      });
      const days=(e?.lesson_weekdays||[]).map(normalizeWeekday);
      if(e){
        const cancelled=new Set(ctx.cancellations.filter(c=>!c.new_value?.source_compensation_id&&ctx.schedules.some((s:{id:string,group_id:string|null})=>s.id===c.source_id&&s.group_id===e.group_id)).map(c=>c.old_value?.cancelled_lesson_date));
        for(const c of ctx.compensations){
          if(c.enrollment_id===e.id&&["planned","completed"].includes(c.status)&&c.lesson_date>=from&&c.lesson_date<=to&&!entries.some(a=>a.date===c.lesson_date&&a.status==="Telafi"))
            entries.push({date:c.lesson_date,status:c.status==="planned"?"Telafi planı":"Telafi · yoklama eksik",time:"",coach:""});
        }
        if(e.start_date&&e.planned_end_date&&!isWaiting(e)&&Number(e.total_lessons)>0){
          for(let d=1;d<=Number(to.slice(8));d++){
            const date=from.slice(0,8)+String(d).padStart(2,"0");
            const day=new Date(date+"T12:00Z").getUTCDay();
            if(date<e.start_date||date>e.planned_end_date||!days.includes(day)||entries.some(a=>a.date===date&&!a.status.startsWith("Telafi")))continue;
            const slots=currentSchedules.filter(s=>s.group_id===e.group_id&&normalizeWeekday(s.weekday)===day);
            entries.push({date,status:cancelled.has(date)?"İptal":"Yoklama yok",time:slots.length===1?slots[0].start_time.slice(0,5):"",coach:""});
          }
        }
      }
      if(!entries.length)return;
      const times=Array.from(new Set(entries.map(a=>a.time).filter(Boolean)));
      rows.push({id:e?.id||"unknown-"+student.id,student:student.id,name:[student.first_name,student.last_name].join(" ").trim(),guardian:student.guardian_name||"",
        branch:branchMap.get((e?enrollmentBranch(e):records[0]?.branch_id)||"")||"—",group:groupMap.get((e?.group_id||records[0]?.group_id)||"")?.name||"—",
        days:[days.map(d=>dayNames[d]).join(" – "),times.length===1?times[0]:""].filter(Boolean).join(" • "),
        period:e?dateLabel(e.start_date)+" – "+dateLabel(e.planned_end_date):"Eşleşmeyen kayıt",total:Number(e?.total_lessons||0),entries:entries.sort((a,b)=>a.date.localeCompare(b.date))});
    }
    for(const e of enrollments){
      const st=studentMap.get(e.student_id);
      if(st&&(branchId==="all"||enrollmentBranch(e)===branchId))append(st,e);
    }
    for(const id of new Set(Array.from(remaining,a=>a.student_id))){
      const st=studentMap.get(id);
      if(st)append(st);
    }
    return <Monthly key={from} branch={branchMap.get(branchId)} start={from} rows={rows.sort((a,b)=>a.name.localeCompare(b.name,"tr"))} options={exportSheets.map(s=>s.name)}/>;
  }
  return (
    <main className="reportsShell">
      <div className="reportsWrap">
        <header className="reportsHeader">
          <div className="reportsHeaderCopy">
            <div className="reportsTitleLine"><p className="reportsEyebrow">{String(brandSettings?.values.display_name || "Sprint Yüzme Okulu")} · YÖNETİM RAPORLARI</p><span className="liveBadge"><i /> Canlı veri</span></div>
            <h1>{String(reportSettings?.values.report_title || "Rapor Merkezi")}</h1>
            <p>Öğrenci, şube, yoklama, tahsilat ve antrenör performansını tek ekrandan izleyin.</p>
          </div>
          <div className="reportsHeaderActions"><Link href="/" className="reportSecondary">← Yönetim paneli</Link><Link href="/odemeler" className="reportPrimary">Ödeme merkezini aç</Link></div>
        </header>

        <p className="reportScope">Tahsilat ve yoklama: seçilen tarih aralığındaki tüm hareketler; pasife alınanların geçmişi korunur. Kayıt kapsamı filtresi kayıt ve borç listelerini belirler. Aktif öğrenci ve atamalar: başlamış güncel kayıtlar. Tarihler Türkiye saatine göredir.</p>
        <form id="report-filters" className="reportFilters" method="get">
          <label><span>Başlangıç</span><input type="date" name="from" defaultValue={from} /></label>
          <label><span>Bitiş</span><input type="date" name="to" defaultValue={to} /></label>
          <label><span>Kayıt kapsamı</span><select name="status" defaultValue={reportStatus}><option value="active">Aktif kayıtlar</option><option value="all">Tüm kayıt geçmişi</option><option value="pending">Henüz başlamamış kayıtlar</option><option value="passive">Pasif / kapanmış kayıtlar</option></select></label>
          <label><span>Şube</span><select name="branch" defaultValue={branchId}><option value="all">Tüm şubeler</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <button type="submit">Raporu getir</button>
        </form>
        {["owner","admin"].includes(profile.role)&&<Link style={{display:"inline-block",padding:"12px 0",fontWeight:700}} href="/ayarlar/sistem-kontrolu/inceleme">İnceleme merkezi · Son 90 gün ve açık kontroller →</Link>}
        <section id="telafi-kontrol" style={{scrollMarginTop:205,background:"white",border:"1px solid #d5e3f1",borderRadius:18,overflow:"hidden",marginBottom:14,color:"#132e50"}}>
          <div style={{padding:18,background:"linear-gradient(115deg,#10294f,#125694)",color:"white"}}>
            <div style={{fontSize:12,fontWeight:700,color:"#c3e7ff"}}>{dateLabel(from)} – {dateLabel(to)} · {branchId==="all"?"Tüm şubeler":branchMap.get(branchId)}</div>
            <strong style={{fontSize:21,display:"block",margin:"6px 0 14px"}}>Telafi ve yoklama</strong>
            {audit?<div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:6}}>
              {[["İncelenen",audit.total],["Eşleşme yok",checks.length],["İlgili öğrenci",audit.people]].map(([title,value],i)=><div key={title} style={{background:"#ffffff18",padding:"12px 7px",borderRadius:12,fontSize:12,overflowWrap:"anywhere"}}><b style={{display:"block",fontSize:24,color:i===1?"#ffd28b":"white"}}>{value}</b>{title}</div>)}
            </div>:<span role="alert">Kontrol yüklenemedi. Tarih aralığını kontrol edip yeniden deneyin.</span>}
          </div>
          {audit&&<div style={{padding:16,fontSize:14,lineHeight:1.5}}>
            Tüm kayıt durumları dahildir. Seansla eşleşen yoklaması olmayan {audit?.pending||0} telafi hâlâ planlı. Günün dersleri ertesi gün kontrole girer.
            {checks.length?<details open={params.reportType===auditTitle} style={{marginTop:12}}>
              <summary style={{cursor:"pointer",color:"#114e91",fontWeight:750,padding:"10px 0"}}>{checks.length} telafiyi incele</summary>
              <div style={{maxHeight:"55vh",overflowY:"auto"}}>{checks.map(r=><div key={r.id} style={{padding:"13px 0",borderTop:"1px solid #e1eaf5",overflowWrap:"anywhere"}}>
                <b>{r.name}</b><div>{dateLabel(r.date)} · {r.time||"Saat belirsiz"} · {r.pool} · {r.pending?"Planlı":"Tamamlandı"}</div>
                <div style={{display:"flex",flexWrap:"wrap",gap:14,fontWeight:700,marginTop:6}}>
                {r.known&&<Link href={"/ogrenciler/"+r.student}>Öğrenci kartı</Link>}
                {r.branch&&r.time&&<Link href={"/yoklama?"+new URLSearchParams({date:r.date,branchId:r.branch,time:r.time})}>Yoklamayı aç →</Link>}</div>
              </div>)}</div>
            </details>:<strong style={{display:"block"}}>Bu kapsamda eksik yoklama bulunmadı.</strong>}
          </div>}
        </section>
        <ReportExports key={JSON.stringify([from, to, branchId, reportStatus])} sheets={exportSheets} filename={`Sprint-Yonetim-Raporu-${from}-${to}`} initialSelection={params.reportType} />

        <details style={{background:"white",border:"1px solid #cedeef",borderRadius:16,padding:16,overflowWrap:"anywhere",color:"#132e50"}} open={params.reportType==="Paket ve telafi kontrolü"}>
          <summary style={{cursor:"pointer",fontWeight:750,lineHeight:1.65}}>Paket ve telafi kontrolü · {reviewRows.length} dönem</summary>
          <p>İşlenen ve kalan derslerin toplamı paketi aşan kayıtlar. Ek haklar farkı açıklayabilir. Ders sayıları tüm dönemi, yoklama kontrolü {dateLabel(from)} – {dateLabel(to)} aralığını kapsar.</p>
          <p>Onaylı telafi, onaylı taleplere bağlı tamamlanan dersleri gösterir. Yoklama eşleşmesi için öğrenci, kayıt dönemi, tarih ve telafi durumu aynı olmalıdır.</p>
          {!reviewRows.length&&<p>Seçilen şube ve kayıt kapsamında paket aşımı bulunmadı.</p>}
          {reviewRows.map(({e,label,branch,r,done,approved,reason,direct,count})=><article key={e.id} style={{borderTop:"1px solid #dde6f0",paddingBlock:14,lineHeight:1.6}}>
            <strong>{label}</strong><div>{branch} · {dateLabel(e.start_date)} – {dateLabel(e.planned_end_date)}</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(108px,1fr))",gap:6,marginBlock:10}}>
              {[["Paket",e.total_lessons],["İşlenen",r.used],["Dahil telafi",done],["Kalan normal",r.normal],["Kalan telafi",r.compensation],["Onaylı telafi",approved]].map(([k,v])=><div key={String(k)} style={{background:"#eff6ff",padding:8,borderRadius:10}}><small>{k}</small><br/><strong>{v}</strong></div>)}
            </div>
            <div>Telafi yoklaması · {count?direct+" / "+count+" eşleşti":"Aralıkta telafi yok"}</div>
            <div style={{color:"#784c08",background:"#fff8e7",padding:10,borderRadius:10,marginBlock:8}}>{reason}</div>
            <Link href={"/ogrenciler/"+e.student_id+"#ders-hareketleri"} style={{display:"inline-block",paddingBlock:10}}>Ders hareketlerini incele →</Link>
          </article>)}
        </details>
        {inconsistentActiveEnrollmentCount > 0 ? (
          <div className="dataNotice">
            <details><summary><strong>{inconsistentActiveEnrollmentCount} açık dönem · {inconsistentStudents} öğrenci</strong></summary><span>Pasif veya bulunamayan öğrencilerin açık dönemleri aktif öğrenci ve kalan ders hesaplarına dahil edilmedi.</span></details>
            <Link href="/ogrenciler/pasif-merkezi">Pasif kursiyerleri kontrol et →</Link>
          </div>
        ) : null}

        <div className="dataNotice"><details><summary><strong>Kayıt durumları · seçilen şube</strong></summary><span>{scopeRows.map(r=>`${r.label}: ${r.students} kursiyer / ${r.records} dönem`).join(" · ")}</span><small>Bir kursiyerin aktif ve kapanmış dönemleri olabilir; durum satırlarındaki kursiyer sayıları toplanmaz. Kayıt ve borç listeleri seçilen kapsamı kullanır. Tahsilat ve yoklama geçmişi tüm durumları korur.</small></details></div>
        <section className="kpiGrid">
          <article className="kpiCard kpiBlue"><div className="kpiTop"><span>Aktif öğrenci</span><b>01</b></div><strong>{activeStudentIds.size}</strong><small>{activeEnrollments.length} aktif kayıt dönemi</small></article>
          <article className="kpiCard kpiGreen"><div className="kpiTop"><span>Dönem tahsilatı</span><b>₺</b></div><strong>{money(collectionTotal)}</strong><small>{validPayments.length} geçerli ödeme kaydı</small></article>
          <article className="kpiCard kpiAmber"><div className="kpiTop"><span>Katılım oranı</span><b>%</b></div><strong>{pct(attendanceRate)}</strong><small>{presentCount} katıldı · {absentCount} gelmedi</small></article>
          <article className="kpiCard kpiViolet"><div className="kpiTop"><span>Kalan ders</span><b>∑</b></div><strong>{remainingLessons}</strong><small>Aktif kursiyer paketlerinin toplamı</small></article>
        </section>

        <article className="reportPanel reportTasks">
          <div className="panelHead"><div><span className="panelKicker">YAPILMASI GEREKENLER</span><h2>Eksik işlemler ve kontrol listesi</h2></div><strong>{requiredActions.length} işlem</strong></div>
          <p className="reportScope">Seçilen şube ve kayıt kapsamındaki tespitler. Yüksek öncelikli işlemler önce gösterilir. Uyarılar kontrol gerektirir; kayıtlar düzeltildiğinde rapor yenilenerek güncel durum alınır. PDF için “Yapılacak işlemler” raporunu seçin.</p>
          <div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Sıra</th><th>Öncelik</th><th>İlgili kayıt</th><th>Eksik / kontrol konusu</th><th>Yapılması gereken</th></tr></thead><tbody>{requiredActions.map((r,i)=><tr key={`${r.subject}:${r.detail}`}><td>{i+1}</td><td><span className={r.priority === "Yüksek" ? "reportTag reportDanger" : "reportTag reportWarning"}>{r.priority}</span></td><td><strong>{r.subject}</strong><br/><small>{r.category}</small></td><td>{r.detail}</td><td><Link className="detailLink" href={r.href}>{r.action} →</Link></td></tr>)}{!requiredActions.length && <tr><td colSpan={5}>Seçilen kapsamda eksik işlem tespit edilmedi.</td></tr>}</tbody></table></div>
        </article>
        <section className="reportsGrid">
          <article className="reportPanel reportPanelWide">
            <div className="panelHead"><div><span className="panelKicker">KAYIT VE FİNANS</span><h2>Kayıt tarihleri ve ödeme durumu</h2></div></div>
            <p className="reportScope">Kayıt bitiş tarihi normal paketin sonudur. Telafi bitiş tarihi, aynı kayıt dönemine bağlı planlı telafiler dahil son tarihtir; telafi uzatması yoksa kayıt bitişiyle aynıdır. Sıralama ve kayıt uyarıları normal kayıt bitiş tarihine göredir; bitişi en yakın olan önce, aynı tarihte ad-soyad A–Z. Bitişe 7 gün kalanlar ayrıca işaretlenir. Her kayıt dönemi ayrı satırdır; kayıt kapsamı filtresi geçmiş kayıtları da gösterir. Ödenen ve kalan tutarlar kayıt döneminin tüm geçmişini kapsar. Ödeme planı yoksa Ödeme Merkezi ile aynı paket ücreti kullanılır; güncel paket ücreti geçmiş anlaşmadan farklı olabilir.</p>
            <div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Sıra</th><th>Öğrenci</th><th>Kayıt dönemi</th><th>Kayıt uyarısı</th><th>Kayıt tarihi</th><th>Başlangıç</th><th>Kayıt bitiş tarihi</th><th>Telafi bitiş tarihi</th><th>Ücret</th><th>Ödenen</th><th>Kalan</th><th>Gecikmiş taksit</th><th>Ödeme durumu</th><th>Yapılacak işlemler</th></tr></thead><tbody>{financeRows.map((r,i)=><tr key={r.id}><td>{i+1}</td><td><Link href={`/ogrenciler/${r.studentId}`}>{r.name}</Link></td><td>{r.periodNumber}. kayıt dönemi<br/><small>{r.scope}</small></td><td><span className={r.recordStatus === "Süresi doldu" ? "reportTag reportDanger" : /yaklaşıyor|Bugün|telafi devam ediyor/.test(r.recordStatus) ? "reportTag reportWarning" : "reportTag"}>{r.recordStatus}</span>{r.periodInfo !== "—" && <><br/><small>{r.periodInfo}</small></>}</td><td>{r.registered}</td><td>{r.start}</td><td>{r.end}</td><td>{r.compensationEnd}</td><td>{r.price === null || !Number.isFinite(r.price) ? "Kontrol gerekli" : money(r.price)}</td><td>{money(r.paid)}</td><td>{r.balance === null ? "Bilinmiyor" : money(r.balance)}</td><td>{money(r.overdue)}</td><td><span className={r.balance === 0 ? "reportTag reportGood" : "reportTag reportDanger"}>{r.paid === 0 && (r.balance || 0)>0 ? `Ödeme yapılmadı${r.status === "Gecikmiş" ? " · Gecikmiş" : ""}` : r.status}</span></td><td><strong>{r.nextActions}</strong>{r.nextActions !== "İşlem gerekmiyor" && <><br/><Link href={`/ogrenciler/${r.studentId}`}>Öğrenci dosyasını aç →</Link></>}</td></tr>)}</tbody></table></div>
          </article>
          <article className="reportPanel reportPanelWide">
            <div className="panelHead"><div><span className="panelKicker">GÜNCEL OPERASYON PLANI</span><h2>Öğrenci ve eğitmen atamaları</h2></div><Link href="/operasyon-plani">Atamaları düzenle →</Link></div>
            <div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Öğrenci</th><th>Şube / grup</th><th>Seçili seans</th><th>Seans eğitmenleri</th><th>Öğrenci eğitmeni</th></tr></thead><tbody>{assignmentRows.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.branch}<br/>{r.group}</td><td>{r.session}</td><td>{r.planned}</td><td>{r.assigned}</td></tr>)}</tbody></table></div>
          </article>
          <article className="reportPanel reportPanelWide">
            <div className="panelHead"><div><span className="panelKicker">DERS GEÇMİŞİ</span><h2>Hangi öğrencinin dersine kim girdi?</h2></div></div>
            <p className="reportScope">Gerçekleşen eğitmen yoklama kaydından okunur. Plan eğitmeni güncel atamadır; geçmiş atamayı kanıtlamaz.</p>
            <div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Tarih / saat</th><th>Öğrenci / grup</th><th>Mevcut plan eğitmeni</th><th>Yoklamadaki eğitmen</th><th>Yoklama</th><th>Ders notu</th></tr></thead><tbody>{lessonRows.map(r=><tr key={r.id}><td>{r.date}<br/>{r.time}</td><td>{r.name}<br/>{r.group}<br/><small>{r.scope}</small></td><td>{r.planned}</td><td>{r.actual}</td><td>{r.status}</td><td>{r.note}</td></tr>)}</tbody></table></div>
          </article>
          <article className="reportPanel reportPanelWide">
            <div className="panelHead"><div><span className="panelKicker">FİNANS HAREKETLERİ</span><h2>Tahsilat ve kasa teslimi</h2></div></div>
            <div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Öğrenci</th><th>Tarih</th><th>Tutar</th><th>Ödeme durumu</th><th>Yöntem</th><th>Kasa teslimi</th></tr></thead><tbody>{paymentRows.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.date}</td><td>{money(r.amount)}</td><td>{r.status}<br/><small>{r.scope}</small></td><td>{r.method}</td><td>{r.handover}</td></tr>)}</tbody></table></div>
          </article>
          <article className="reportPanel reportPanelWide">
            <div className="panelHead"><div><span className="panelKicker">ŞUBE PERFORMANSI</span><h2>Şube karşılaştırması</h2></div><Link href="/gruplar">Gruplara git →</Link></div>
            <div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Şube</th><th>Aktif öğrenci</th><th>Grup</th><th>Katılım</th><th>Tahsilat</th></tr></thead><tbody>{branchRows.length ? branchRows.map((row) => <tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.students}</td><td>{row.groups}</td><td><span className={row.attendance >= 80 ? "metricGood" : row.attendance > 0 ? "metricWarn" : "metricMuted"}>{pct(row.attendance)}</span></td><td>{money(row.collection)}</td></tr>) : <tr><td colSpan={5} className="emptyCell">Şube verisi bulunamadı.</td></tr>}</tbody></table></div>
          </article>

          <article className="reportPanel">
            <div className="panelHead"><div><span className="panelKicker">TAHSİLAT DAĞILIMI</span><h2>Ödeme yöntemleri</h2></div><Link href="/odemeler">Detay →</Link></div>
            <div className="methodList">{methodRows.length ? methodRows.map(([method, total]) => <div key={method} className="methodRow"><span>{method}</span><strong>{money(total)}</strong></div>) : <div className="emptyBox">Bu tarih aralığında tahsilat yok.</div>}</div>
          </article>

          <article className="reportPanel">
            <div className="panelHead"><div><span className="panelKicker">ANTRENÖR RAPORU</span><h2>Ders ve katılım</h2></div><Link href="/yoklama">Yoklamaya git →</Link></div>
            <div className="coachList">{coachRows.length ? coachRows.map((row) => <div className="coachRow" key={row.id}><div><strong>{row.name}</strong><span>{row.groups} grup · {row.lessons} ders</span></div><b>{pct(row.attendance)}</b></div>) : <div className="emptyBox">Seçilen dönemde antrenör ders verisi yok.</div>}</div>
          </article>

          <article className="reportPanel reportPanelWide">
            <div className="panelHead"><div><span className="panelKicker">ÖĞRENCİ RAPORU</span><h2>Kursiyer ve kayıt özeti</h2></div><Link href="/ogrenciler">Öğrenci merkezini aç →</Link></div>
            <div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Öğrenci</th><th>Şube</th><th>Grup</th><th>Seçili günler</th><th>Ders kullanımı</th><th>Kalan ders</th><th>Telafi</th><th>Toplam kalan</th><th>Dönem katılımı</th><th></th></tr></thead><tbody>{studentRows.length ? studentRows.map((row) => <tr key={row.enrollmentId}><td><strong>{row.name || "İsimsiz öğrenci"}</strong></td><td>{row.branch}</td><td>{row.group}</td><td>{row.days}</td><td>{row.used}/{row.total || "—"}</td><td>{row.normalRemaining}</td><td>+{row.compensation}</td><td>{row.remaining}</td><td>{pct(row.attendance)}</td><td><Link className="detailLink" href={`/ogrenciler/${row.id}`}>Dosya →</Link></td></tr>) : <tr><td colSpan={10} className="emptyCell">Aktif öğrenci bulunamadı.</td></tr>}</tbody></table></div>
          </article>
          <article className="reportPanel reportPanelWide">
            <div className="panelHead"><div><span className="panelKicker">YÖNETİCİ KONTROLÜ</span><h2>Eksik ve kontrol özeti</h2></div></div>
            <div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>Kayıt sayısı</th><th>Kontrol konusu</th></tr></thead><tbody>{noteGroups.slice(0,8).map((n,i)=><tr key={i}><td>{n.count}</td><td>{n.detail}</td></tr>)}</tbody></table></div>
            <details className="reportNotesDetails"><summary>Tüm kontrol notlarını aç ({uniqueNotes.length})</summary><div className="tableScroll" tabIndex={0} role="group" aria-label="Rapor tablosu, ok tuşlarıyla kaydırabilirsiniz"><table><thead><tr><th>İlgili kayıt</th><th>Kontrol notu</th><th>İşlem</th></tr></thead><tbody>{uniqueNotes.map((n,i)=><tr key={i}><td>{n.subject}</td><td>{n.detail}</td><td><Link href={n.href}>Kontrol et →</Link></td></tr>)}{!uniqueNotes.length && <tr><td colSpan={3}>Eksik bulunmadı.</td></tr>}</tbody></table></div></details>
          </article>
        </section>

        {reportSettings?.values.report_footer ? <div className="reportFootnote">{String(reportSettings.values.report_footer)}</div> : null}
        <div className="reportFootnote">Rapor aralığı: <strong>{dateLabel(from)}</strong> – <strong>{dateLabel(to)}</strong>. Veriler doğrudan SprintOS modüllerinde kullanılan kayıtlardan okunur; rapor açılırken ders bakiyesi ortak senkronizasyonla doğrulanır. Eğitmen ders sayısı yalnızca eğitmeni kaydedilmiş yoklamaları kapsar.</div>
      </div>
    </main>
  );
}
