import "server-only";
import { sprintAgeLabel } from "@/lib/sprint-age";
import { periodPackageBalance, guardianObligationSummary, guardianPaymentReminder, isCollectedPayment } from "@/lib/guardian/payment-summary";
import { indexLessonContext, loadLessonRightsContext, rightsForEnrollment } from "@/lib/students/lesson-rights-context";
import { createClient } from "@/lib/supabase/server";
import type { PaymentRecord, PaymentStudent } from "./payments-client";

type AnyRow = Record<string, any>;

function toNumber(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function firstValue(
  row: AnyRow | null | undefined,
  keys: string[]
) {
  if (!row) return null;

  for (const key of keys) {
    const value = row[key];

    if (
      value !== undefined &&
      value !== null &&
      value !== ""
    ) {
      return value;
    }
  }

  return null;
}

function getPackagePrice(
  coursePackage: AnyRow | undefined
) {
  return toNumber(
    firstValue(coursePackage, [
      "price",
      "package_price",
      "amount",
      "fee",
      "registration_fee",
      "sale_price",
    ])
  );
}

function normalizeText(value: unknown) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("tr-TR");
}

function isAdultCourse(value: unknown) {
  const text = normalizeText(value);

  return (
    text.includes("yetişkin") ||
    text.includes("yetiskin") ||
    text.includes("adult")
  );
}

function draftObject(value: unknown): AnyRow {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as AnyRow;
}

async function readAll<T>(read: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const data: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const batch = await read(offset, offset + 499);
    if (batch.error) return { data, error: batch.error };
    data.push(...(batch.data ?? []));
    if ((batch.data?.length ?? 0) < 500) return { data, error: null };
  }
}

export async function loadPaymentCenter(organizationId: string) {
  const supabase = await createClient();

  // Tüm ekranlar aynı merkezi normal ders bakiyesini okur.
  const sync = Promise.resolve(supabase.rpc("sync_scheduled_used_lessons"));
  // Ders bilgilerine bağlı olmayan okumalar eşzamanlı başlayabilir.

  const [
    studentsResult,
    enrollmentsResult,
    paymentsResult,
    groupsResult,
    branchesResult,
    packagesResult,
    installmentResult,
    obligationsResult,
    planResult,
    extraReceiptsResult,
    completionResult,
    context,
    {error:lessonSyncError},
  ] = await Promise.all([
    readAll((start, end) => supabase.from("students").select("id,first_name,last_name,student_number,birth_date,status,phone,guardian_name,guardian_phone,preferred_group_id,branch_id,preferred_package_id")
      .eq("organization_id", organizationId).eq("is_deleted", false).in("status", ["active", "passive"])
      .order("first_name").order("id").range(start, end)),
    sync.then(()=>readAll((start, end) => supabase.from("student_enrollments").select("*")
      .eq("organization_id", organizationId).order("created_at", { ascending: false }).order("id").range(start, end))),
    readAll((start, end) => supabase.from("student_payments").select("id,student_id,enrollment_id,amount,currency,payment_method,payment_status,description,received_by,received_at,cash_handover_status,cash_handover_requested_at,cash_handover_approved_by,cash_handover_approved_at,cancellation_reason,cancelled_by,cancelled_at,created_at")
      .eq("organization_id", organizationId).order("received_at", { ascending: false, nullsFirst: false }).order("id").range(start, end)),

    supabase
      .from("training_groups")
      .select("id,name,branch_id,course_type")
      .eq("organization_id", organizationId)
      .eq("is_active", true),

    supabase
      .from("branches")
      .select("id,name")
      .eq("organization_id", organizationId)
      .eq("is_active", true),

    supabase
      .from("course_packages")
      .select("*")
      .eq("organization_id", organizationId),

    readAll((start, end) => supabase.from("student_payment_installments").select("id,plan_id,due_date,amount,paid_amount,status")
      .eq("organization_id", organizationId).order("id").range(start, end)),
    readAll((start, end) => supabase.from("student_financial_obligations").select("id,student_id,enrollment_id,obligation_type,title,amount,paid_amount,status")
      .eq("organization_id", organizationId).order("id").range(start, end)),
    readAll((start, end) => supabase.from("student_payment_plans").select("id,enrollment_id,total_amount,status")
      .eq("organization_id", organizationId).order("id").range(start, end)),
    readAll((start, end) => supabase.from("student_activity_logs").select("id,new_value")
      .eq("organization_id", organizationId).eq("activity_type", "financial_obligation_payment")
      .order("id").range(start, end)),
    supabase
      .from("registration_completion_checklists")
      .select("student_id,draft_data,payment_due_date,payment_due_date_manual,payment_note,updated_at")
      .eq("organization_id", organizationId),
    sync.then(()=>loadLessonRightsContext(supabase, organizationId)),
    sync,
  ]);

  const loadError =
    studentsResult.error ||
    enrollmentsResult.error ||
    paymentsResult.error ||
    groupsResult.error ||
    branchesResult.error ||
    packagesResult.error ||
    installmentResult.error || obligationsResult.error || planResult.error || extraReceiptsResult.error || completionResult.error;

  if (loadError) throw new Error(loadError.message);

  const forStudent = indexLessonContext(context);
  const students =
    (studentsResult.data || []) as AnyRow[];

  const enrollments =
    (enrollmentsResult.data || []) as AnyRow[];

  const payments =
    (paymentsResult.data || []) as AnyRow[];

  const groups =
    (groupsResult.data || []) as AnyRow[];

  const branches =
    (branchesResult.data || []) as AnyRow[];

  const packages =
    (packagesResult.data || []) as AnyRow[];

  const completionRows =
    (completionResult.data || []) as AnyRow[];

  const groupMap = new Map<string, AnyRow>();

  for (const group of groups) {
    if (group.id) {
      groupMap.set(group.id, group);
    }
  }

  const branchMap = new Map<string, AnyRow>();

  for (const branch of branches) {
    if (branch.id) {
      branchMap.set(branch.id, branch);
    }
  }

  const packageMap = new Map<string, AnyRow>();

  for (const coursePackage of packages) {
    if (coursePackage.id) {
      packageMap.set(
        coursePackage.id,
        coursePackage
      );
    }
  }

  const completionMap = new Map<string, AnyRow>();
  for (const row of completionRows) {
    if (row.student_id) completionMap.set(String(row.student_id), row);
  }

  const enrollmentMap = new Map<
    string,
    AnyRow
  >();

  for (const enrollment of enrollments) {
    if (enrollment.status === "active" && !enrollmentMap.has(enrollment.student_id)) {
      enrollmentMap.set(enrollment.student_id, enrollment);
    }
  }

  const paymentRecords: PaymentRecord[] =
    payments.map((payment) => ({
      id: String(payment.id),
      student_id: String(payment.student_id),
      enrollment_id: payment.enrollment_id || null,
      amount: toNumber(payment.amount),
      currency: payment.currency || "TRY",
      payment_method: payment.payment_method || null,
      payment_status: payment.payment_status || null,
      description: payment.description || null,
      received_by: payment.received_by || null,
      received_at: payment.received_at || null,
      cash_handover_status: payment.cash_handover_status || null,
      cash_handover_requested_at: payment.cash_handover_requested_at || null,
      cash_handover_approved_by: payment.cash_handover_approved_by || null,
      cash_handover_approved_at: payment.cash_handover_approved_at || null,
      cancellation_reason: payment.cancellation_reason || null,
      cancelled_by: payment.cancelled_by || null,
      cancelled_at: payment.cancelled_at || null,
      created_at: payment.created_at || null,
      due_date: payment.due_date || null,
    }));

  const validPayments = paymentRecords.filter(isCollectedPayment);
  const extraReceiptIds = new Set<string>((extraReceiptsResult.data ?? []).map(row => row.new_value?.payment_id));
  const plans = new Map((planResult.data ?? []).filter(row => row.status !== "cancelled")
    .map(row => [row.enrollment_id, row] as const));

  const paymentsByEnrollment = new Map<string, PaymentRecord[]>();
  for (const payment of validPayments) {
    if (!payment.enrollment_id) continue;
    const key = `${payment.student_id}:${payment.enrollment_id}`;
    const rows = paymentsByEnrollment.get(key);
    if (rows) rows.push(payment);
    else paymentsByEnrollment.set(key, [payment]);
  }

  function groupRows(rows: AnyRow[], key: string) {
    const result = new Map<string, AnyRow[]>();
    for (const row of rows) {
      const group = result.get(row[key]);
      if (group) group.push(row);
      else result.set(row[key], [row]);
    }
    return result;
  }
  const installmentsByPlan = groupRows(installmentResult.data, "plan_id");
  const obligationsByStudent = groupRows(obligationsResult.data, "student_id");
  function periodBalance(period: AnyRow | undefined) {
    const plan = plans.get(period?.id);
    const catalog = packageMap.get(period?.package_id ?? period?.course_package_id);
    const price = toNumber(plan?.total_amount ?? period?.package_price ?? getPackagePrice(catalog));
    const payments = period ? paymentsByEnrollment.get(`${period.student_id}:${period.id}`) ?? [] : [];
    const balance=periodPackageBalance(price, payments, extraReceiptIds);
    const waiting = !period || period.status === "scheduled" || period.status === "renewal_pending" ||
      (period.start_confirmation_required && !period.actual_started_at) ||
      (period.status === "active" && period.start_date > paymentDay);
    return {...balance, remaining: waiting ? 0 : balance.remaining, payments};
  }

  const renewals = new Map<string, AnyRow>();
  for (const row of enrollments) {
    if (row.status !== "scheduled") continue;
    const previous = renewals.get(row.student_id);
    if (!previous || row.start_date < previous.start_date) renewals.set(row.student_id, row);
  }

  const paymentDay = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
  const preparedStudents: PaymentStudent[] = students.map((student) => {
    const enrollment = enrollmentMap.get(student.id);
    const completion = completionMap.get(student.id);
    const draft = draftObject(completion?.draft_data);

    const groupId =
      enrollment?.group_id ||
      draft.group_id ||
      student.preferred_group_id ||
      null;

    const group = groupId
      ? groupMap.get(groupId)
      : undefined;

    const branchId =
      group?.branch_id ||
      enrollment?.branch_id ||
      draft.branch_id ||
      student.branch_id ||
      null;

    const branch = branchId
      ? branchMap.get(branchId)
      : undefined;

    const packageId =
      enrollment?.package_id ||
      enrollment?.course_package_id ||
      draft.package_id ||
      student.preferred_package_id ||
      null;

    const coursePackage = packageId
      ? packageMap.get(packageId)
      : undefined;

    const {price: packagePrice, paid: totalPaid, remaining: remainingPayment, payments: enrollmentPayments} = periodBalance(enrollment);

    const totalLessons = toNumber(
      enrollment?.total_lessons ??
        draft.total_lessons ??
        coursePackage?.lesson_count ??
        coursePackage?.lessons ??
        0
    );

    const usedLessons = toNumber(enrollment?.used_lessons ?? 0);
    const rights = enrollment ? rightsForEnrollment(forStudent(enrollment.student_id), { ...enrollment, total_lessons: totalLessons }) : null;
    const remainingLessons = rights?.total ?? Math.max(totalLessons - usedLessons, 0);
    const renewal = renewals.get(student.id);
    const periodLessons = forStudent(student.id).compensations.filter(row =>
      enrollment?.id && row.enrollment_id === enrollment.id && row.student_id === student.id
    );

    const courseType =
      group?.course_type ||
      enrollment?.course_type ||
      coursePackage?.course_type ||
      null;

    const adult = isAdultCourse(courseType);

    const contactPhone = adult
      ? student.phone || student.guardian_phone || null
      : student.guardian_phone || student.phone || null;

    const latestPayment = enrollmentPayments[0] || null;

    const plan = plans.get(enrollment?.id);
    const dueDate = guardianPaymentReminder(enrollment, remainingPayment, (plan ? installmentsByPlan.get(plan.id) : undefined) ?? [], plan, paymentDay)?.dueDate ?? null;
    const next = renewal ? periodBalance(renewal) : null;
    const extraDebt = guardianObligationSummary(obligationsByStudent.get(student.id) ?? []).debt;

    return {
      id: String(student.id),
      student_number: student.student_number || null,
      ageText: sprintAgeLabel(student.birth_date),
      first_name: student.first_name || "",
      last_name: student.last_name || "",
      status: student.status || null,
      phone: student.phone || null,
      guardian_name: student.guardian_name || null,
      guardian_phone: student.guardian_phone || null,
      contact_phone: contactPhone,
      is_adult: adult,
      branch_id: branchId,
      branch_name: branch?.name || null,
      group_id: groupId,
      group_name: group?.name || null,
      course_type: courseType,
      enrollment_id: enrollment?.id || null,
      package_id: packageId,
      package_name:
        coursePackage?.name ||
        enrollment?.package_name ||
        null,
      package_price: packagePrice,
      total_paid: totalPaid,
      remaining_payment: remainingPayment,
      start_date: enrollment?.start_date || draft.start_date || null,
      normal_end_date: enrollment?.planned_end_date ?? draft.planned_end_date ?? null,
      end_date:
        rights?.endDate ||
        enrollment?.planned_end_date ||
        enrollment?.end_date ||
        draft.planned_end_date ||
        null,
      total_lessons: totalLessons,
      used_lessons: usedLessons,
      remaining_lessons: remainingLessons,
      normal_remaining: rights?.normal ?? remainingLessons,
      compensation_remaining: rights?.compensation ?? 0,
      other_period_dates: forStudent(student.id).compensations
        .filter(row => row.student_id === student.id && row.enrollment_id && row.enrollment_id !== enrollment?.id && row.status === "planned" && row.lesson_date)
        .map(row => String(row.lesson_date)).sort(),
      makeup_dates: periodLessons.filter(row => row.status === "planned").map(row => String(row.lesson_date)).sort(),
      completed_makeups: periodLessons.filter(row => row.status === "completed").length,
      extra_debt: extraDebt,
      renewal_balance: next ? {price:next.price, paid:next.paid, remaining:next.remaining} : null,
      renewal_planned: Boolean(renewal),
      renewal_start: renewal?.start_date ?? null,
      due_date: dueDate,
      last_payment_at: latestPayment?.received_at || null,
      last_payment_method: latestPayment?.payment_method || null,
      payments: enrollmentPayments,
    };
  });

  return { preparedStudents, obligations: obligationsResult.data, validPayments, lessonSyncFailed: Boolean(lessonSyncError) };
}
