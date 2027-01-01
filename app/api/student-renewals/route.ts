import { loadLessonRightsContext, rightsForEnrollment } from "@/lib/students/lesson-rights-context";
import { publishEventNotification } from "@/lib/notifications/publish-event";
import { loadEditedMessageBodies } from "@/lib/messaging/settings-catalog";
import { renderSprintMessage } from "@/lib/messaging/sprint-message-catalog";
import { registrationPaymentDue, registrationPaymentHoldMessage } from "@/lib/students/registration-payment-hold";
import { renewalNoteTarget } from "@/lib/enrollment/renewal-lifecycle";
import { renewalNote } from "@/lib/enrollment/renewal-presentation";
import { NextRequest, NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import {
  calculatePackageEndDate,
  firstRenewalLesson,
  isISODate,
  istanbulDate,
  normalizeWeekdays,
  renewalWeekdays,
} from "@/lib/enrollment/dates";

const ROLES = [
  "owner",
  "admin",
  "branch_manager",
  "registration_staff",
] as const;

function isoDate(value: unknown) {
  const text = String(value || "");
  return isISODate(text) ? text : null;
}

function errorText(error: unknown) {
  if (error && typeof error === "object" && "message" in error) {
    return String(
      (error as { message?: unknown }).message || "Bilinmeyen hata",
    );
  }
  return String(error || "Bilinmeyen hata");
}

function fail(step: string, error: unknown, status = 500) {
  const detail = errorText(error);
  console.error(`student renewal ${step} error`, error);
  return NextResponse.json(
    { ok: false, error: `Kayıt yenileme tamamlanamadı: ${detail}`, step },
    { status },
  );
}

function formatDateTR(value: string) {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
}

function cleanPhone(value: unknown) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `90${digits.slice(1)}`;
  if (digits.length === 10) digits = `90${digits}`;
  return digits;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function insertEnrollmentCompat(
  supabase: any,
  initialPayload: Record<string, unknown>,
) {
  const payload = { ...initialPayload };
  const removed: string[] = [];

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const result = await supabase
      .from("student_enrollments")
      .insert(payload)
      .select("id")
      .single();

    if (!result.error && result.data) return { ...result, removed };

    const message = errorText(result.error);
    const match = message.match(
      /Could not find the '([^']+)' column of 'student_enrollments' in the schema cache/i,
    );
    const missingColumn = match?.[1];

    if (!missingColumn || !(missingColumn in payload)) {
      return { ...result, removed };
    }

    delete payload[missingColumn];
    removed.push(missingColumn);
    console.warn(`student renewal compatibility: ${missingColumn} omitted`);
  }

  return {
    data: null,
    error: new Error("Uyumlu kayıt şeması bulunamadı."),
    removed,
  };
}

async function renewalPlan(db: Awaited<ReturnType<typeof createClient>>, org:string, studentId:string, enrollment:any, available:number[]) {
  if (!enrollment) {
    const days = renewalWeekdays(null, available);
    return { days, end:null, first:firstRenewalLesson(null,days) };
  }
  const [context,plan] = await Promise.all([
    loadLessonRightsContext(db,org,[studentId]),
    db.from("student_attendance_plans").select("normal_planned_end_date,selected_weekdays").eq("student_id",studentId)
      .eq("enrollment_id",enrollment.id).eq("is_active",true).order("created_at",{ascending:false}).limit(1).maybeSingle(),
  ]);
  if (plan.error) throw new Error("Mevcut ders planı okunamadı.");
  const rights = rightsForEnrollment(context,enrollment);
  if (rights.compensation > rights.plannedCompensation) throw new Error("Mevcut dönemde tarihi belirlenmemiş telafi var. Önce telafiyi planlayın.");
  const normalEnd = [plan.data?.normal_planned_end_date,enrollment.planned_end_date].filter(Boolean).sort().at(-1);
  if (!normalEnd) throw new Error("Önce mevcut dönemin bitiş tarihini belirleyin.");
  const end = rights.lastMakeupDate && rights.lastMakeupDate > normalEnd ? rights.lastMakeupDate : normalEnd;
  const days = renewalWeekdays(plan.data?.selected_weekdays?.length ? plan.data.selected_weekdays : enrollment.lesson_weekdays,available);
  return { days, end, first:firstRenewalLesson(end,days) };
}

export async function GET(request: NextRequest) {
  try {
    const profile = await requireProfile([...ROLES]);
    const organizationId = profile.organization_id;
    const studentId = String(
      request.nextUrl.searchParams.get("studentId") || "",
    );

    if (!organizationId || !studentId) {
      return NextResponse.json(
        { ok: false, error: "Öğrenci bilgisi eksik." },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const [packagesResult, studentResult, enrollmentResult, scheduledResult] = await Promise.all(
      [
        supabase
          .from("course_packages")
          .select("id,name,lesson_count,price,is_active,tariff_family")
          .eq("organization_id", organizationId)
          .eq("is_active", true)
          .order("lesson_count", { ascending: true })
          .order("name", { ascending: true }),
        supabase
          .from("students")
          .select("id,preferred_package_id,preferred_group_id")
          .eq("organization_id", organizationId)
          .eq("id", studentId)
          .maybeSingle(),
        supabase
          .from("student_enrollments")
          .select("*")
          .eq("organization_id", organizationId)
          .eq("student_id", studentId)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from("student_enrollments").select("id,package_id,start_date,planned_end_date,total_lessons")
          .eq("organization_id",organizationId).eq("student_id",studentId).eq("status","scheduled").maybeSingle(),
      ],
    );

    if(scheduledResult.error)return fail("scheduled-enrollment",scheduledResult.error);
    if (packagesResult.error) return fail("packages", packagesResult.error);
    if (studentResult.error) return fail("student", studentResult.error);
    if (enrollmentResult.error)
      return fail("active-enrollment", enrollmentResult.error);
    if (!studentResult.data) {
      return NextResponse.json(
        { ok: false, error: "Öğrenci bulunamadı." },
        { status: 404 },
      );
    }

    let datePlan = null;
    if (!scheduledResult.data) {
      const groupId = enrollmentResult.data?.group_id || studentResult.data.preferred_group_id;
      const schedules = await supabase.from("lesson_schedules").select("weekday").eq("organization_id",organizationId).eq("group_id",groupId).eq("is_active",true);
      if (schedules.error) return fail("schedule",schedules.error);
      try { datePlan = await renewalPlan(supabase,organizationId,studentId,enrollmentResult.data,(schedules.data||[]).map(s=>Number(s.weekday))); }
      catch (error) { return fail("renewal-dates",error,409); }
    }
    const previous = enrollmentResult.data?.package_id || studentResult.data.preferred_package_id;
    const {data: prior} = previous ? await supabase.from("course_packages").select("tariff_family").eq("organization_id",organizationId).eq("id",previous).maybeSingle() : {data:null};
    const current = packagesResult.data?.find(item=>item.id===previous || (prior?.tariff_family && item.tariff_family===prior.tariff_family));
    return NextResponse.json({
      ok: true, datePlan,
      packages: packagesResult.data || [],
      scheduledEnrollment:scheduledResult.data||null,
      selectedPackageId: current?.id ||
        "",
    });
  } catch (error) {
    return fail("load", error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const profile = await requireProfile([...ROLES]);
    const body = await request.json();
    const organizationId = profile.organization_id;
    const studentId = String(body.studentId || "");
    const startDate = isoDate(body.startDate);
    const paymentDueDate = isoDate(body.paymentDueDate) || startDate;
    const rawCustomCount = body.customLessonCount;
    const customLessonCount =
      rawCustomCount === null ||
      rawCustomCount === undefined ||
      rawCustomCount === ""
        ? null
        : Number(rawCustomCount);

    if (!organizationId || !studentId || !startDate) {
      return NextResponse.json(
        {
          ok: false,
          error: "Öğrenci ve yeni dönem başlangıç tarihi zorunludur.",
        },
        { status: 400 },
      );
    }

    if (
      customLessonCount !== null &&
      (!Number.isInteger(customLessonCount) ||
        customLessonCount < 1 ||
        customLessonCount > 100)
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Özel ders sayısı 1 ile 100 arasında tam sayı olmalıdır.",
        },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const [studentResult, enrollmentResult] = await Promise.all([
      supabase
        .from("students")
        .select(
          "id,first_name,last_name,phone,guardian_name,guardian_phone,branch_id,preferred_group_id,preferred_package_id",
        )
        .eq("organization_id", organizationId)
        .eq("id", studentId)
        .maybeSingle(),
      supabase
        .from("student_enrollments")
        .select("*")
        .eq("organization_id", organizationId)
        .eq("student_id", studentId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (studentResult.error) return fail("student", studentResult.error);
    if (enrollmentResult.error)
      return fail("active-enrollment", enrollmentResult.error);

    const student = studentResult.data;
    const activeEnrollment = enrollmentResult.data;
    if (!student) {
      return NextResponse.json(
        { ok: false, error: "Öğrenci bulunamadı." },
        { status: 404 },
      );
    }

    const heldDebt = await registrationPaymentDue(supabase, studentId);
    if (heldDebt > 0) return NextResponse.json({ok:false,error:registrationPaymentHoldMessage(heldDebt),paymentRequired:true,outstanding:heldDebt},{status:409});

    const {data:existingScheduled,error:scheduledError}=await supabase.from("student_enrollments")
      .select("id,start_date,planned_end_date,total_lessons").eq("organization_id",organizationId)
      .eq("student_id",studentId).eq("status","scheduled").maybeSingle();
    if(scheduledError)return fail("scheduled-enrollment",scheduledError);
    if(existingScheduled)return NextResponse.json({ok:false,alreadyScheduled:true,scheduledEnrollment:existingScheduled,
      error:`Kayıt zaten yenilenmiş. Yeni dönem ${formatDateTR(existingScheduled.start_date)} tarihinde başlayacak.`},{status:409});

    let packageId = String(
      body.packageId ||
        activeEnrollment?.package_id ||
        student.preferred_package_id ||
        "",
    );
    const groupId = String(
      body.groupId ||
        activeEnrollment?.group_id ||
        student.preferred_group_id ||
        "",
    );

    if (!packageId || !groupId) {
      return NextResponse.json(
        { ok: false, error: "Yenileme için paket ve grup bilgisi eksik." },
        { status: 400 },
      );
    }

    const [packageResult, groupResult, schedulesResult] = await Promise.all([
      supabase
        .from("course_packages")
        .select("id,name,lesson_count,price,is_active")
        .eq("organization_id", organizationId)
        .eq("id", packageId)
        .eq("is_active", true)
        .maybeSingle(),
      supabase
        .from("training_groups")
        .select("id,name,branch_id,course_type")
        .eq("organization_id", organizationId)
        .eq("id", groupId)
        .maybeSingle(),
      supabase
        .from("lesson_schedules")
        .select("id,weekday,start_time,end_time")
        .eq("organization_id", organizationId)
        .eq("group_id", groupId)
        .eq("is_active", true),
    ]);

    if (packageResult.error) return fail("package", packageResult.error);
    if (groupResult.error) return fail("group", groupResult.error);
    if (schedulesResult.error) return fail("schedule", schedulesResult.error);

    let selectedPackage = packageResult.data;
    const group = groupResult.data;
    if (!selectedPackage) {
      return NextResponse.json(
        { ok: false, error: "Seçilen aktif paket bulunamadı." },
        { status: 400 },
      );
    }
    if (!group) {
      return NextResponse.json(
        { ok: false, error: "Öğrencinin aktif grubu bulunamadı." },
        { status: 400 },
      );
    }

    if (
      customLessonCount !== null &&
      (customLessonCount === 8 || customLessonCount === 12) &&
      Number(selectedPackage.lesson_count) !== customLessonCount
    ) {
      const { data: matchingPackage, error: matchingPackageError } =
        await supabase
          .from("course_packages")
          .select("id,name,lesson_count,price,is_active")
          .eq("organization_id", organizationId)
          .eq("lesson_count", customLessonCount)
          .eq("is_active", true)
          .order("name", { ascending: true })
          .limit(1)
          .maybeSingle();
      if (matchingPackageError)
        return fail("standard-package-match", matchingPackageError);
      if (matchingPackage) {
        selectedPackage = matchingPackage;
        packageId = matchingPackage.id;
      }
    }

    const lessonCount =
      customLessonCount ?? Math.floor(Number(selectedPackage.lesson_count));
    if (
      !Number.isInteger(lessonCount) ||
      lessonCount < 1 ||
      lessonCount > 100
    ) {
      return NextResponse.json(
        { ok: false, error: "Yenileme ders sayısı geçersiz." },
        { status: 400 },
      );
    }

    const branchId = String(group.branch_id || student.branch_id || "");
    if (!branchId) {
      return NextResponse.json(
        { ok: false, error: "Yenileme için şube bilgisi eksik." },
        { status: 400 },
      );
    }

    const { data: branch, error: branchError } = await supabase
      .from("branches")
      .select("id,name")
      .eq("organization_id", organizationId)
      .eq("id", branchId)
      .maybeSingle();
    if (branchError) return fail("branch", branchError);

    const availableDays = normalizeWeekdays(
      (schedulesResult.data || []).map((row) => Number(row.weekday)),
    );
    if (!availableDays.length) {
      return NextResponse.json(
        { ok: false, error: "Seçilen grubun aktif ders programı bulunamadı." },
        { status: 400 },
      );
    }
    let weekdays: number[];
    try {
      const plan = await renewalPlan(supabase,organizationId,studentId,activeEnrollment,availableDays);
      weekdays = plan.days;
      if (startDate < plan.first || !weekdays.includes(new Date(startDate+"T12:00:00Z").getUTCDay()))
        return fail("start-date","Program değişmiş olabilir. İlk uygun ders "+formatDateTR(plan.first)+" veya sonraki bir program gününü seçin.",409);
    } catch (error) {
      return fail("selected-weekdays", error, 400);
    }

    const customNeedsApproval =
      customLessonCount !== null && lessonCount !== 8 && lessonCount !== 12;
    let approvalToConsume: any = null;

    if (customNeedsApproval) {
      const { data: approvalRows, error: approvalLookupError } = await supabase
        .from("approval_requests")
        .select("*")
        .eq("organization_id", organizationId)
        .eq("student_id", studentId)
        .eq("request_type", "registration_custom_lesson_count")
        .contains("new_values", { total_lessons: lessonCount })
        .order("created_at", { ascending: false })
        .limit(20);

      if (approvalLookupError)
        return fail("approval-lookup", approvalLookupError);

      const matchingRows = (approvalRows || []).filter((row: any) => {
        const meta = objectValue(row.metadata);
        const next = objectValue(row.new_values);
        return (
          meta.source === "student_renewal_center" &&
          next.start_date === startDate &&
          next.package_id === packageId &&
          next.group_id === groupId &&
          next.payment_due_date === paymentDueDate
        );
      });

      approvalToConsume = matchingRows.find((row: any) => {
        const meta = objectValue(row.metadata);
        return row.status === "approved" && !meta.consumed_at;
      });

      if (!approvalToConsume) {
        const pending = matchingRows.find(
          (row: any) => row.status === "pending",
        );
        if (pending) {
          return NextResponse.json(
            {
              ok: false,
              approvalRequired: true,
              approvalRequestId: pending.id,
              message: `${lessonCount} derslik kayıt yenileme talebi zaten yönetici onayında. Onaylandıktan sonra aynı bilgilerle yenilemeyi tekrar çalıştırın.`,
            },
            { status: 202 },
          );
        }

        const now = new Date().toISOString();
        const { data: createdApproval, error: createApprovalError } =
          await supabase
            .from("approval_requests")
            .insert({
              organization_id: organizationId,
              request_type: "registration_custom_lesson_count",
              request_label: "Kayıt Yenileme · Standart Dışı Ders Sayısı",
              module: "enrollment",
              priority: "high",
              student_id: studentId,
              branch_id: branchId,
              group_id: groupId,
              entity_type: "student",
              entity_id: studentId,
              requested_by: profile.id,
              reason: `${lessonCount} derslik standart dışı kayıt yenileme talebi.`,
              old_values: {
                enrollment_id: activeEnrollment?.id || null,
                total_lessons: activeEnrollment?.total_lessons || null,
              },
              new_values: {
                total_lessons: lessonCount,
                package_id: packageId,
                group_id: groupId,
                branch_id: branchId,
                start_date: startDate,
                payment_due_date: paymentDueDate,
              },
              metadata: {
                source: "student_renewal_center",
                note:
                  String(body.note || "")
                    .trim()
                    .slice(0, 1000) || null,
              },
              status: "pending",
              requested_at: now,
              created_at: now,
            })
            .select("id")
            .single();

        if (createApprovalError)
          return fail("approval-create", createApprovalError);

        await supabase.from("system_notifications").insert({
          organization_id: organizationId,
          category: "approvals",
          event_key: "renewal_custom_lesson_count_requested",
          title: "Standart dışı kayıt yenileme onayı",
          message:
            `${student.first_name || ""} ${student.last_name || ""} için ${lessonCount} derslik yenileme onayı bekliyor.`.trim(),
          severity: "warning",
          entity_type: "approval_request",
          entity_id: createdApproval?.id || null,
          target_path: "/onay-merkezi",
          created_by: profile.id,
          is_read: false,
        });

        return NextResponse.json(
          {
            ok: false,
            approvalRequired: true,
            approvalRequestId: createdApproval?.id || null,
            message: `${lessonCount} derslik yenileme standart paket dışıdır. Talep Onay Merkezi'ne gönderildi. Yönetici onayından sonra aynı bilgilerle yenilemeyi tekrar çalıştırın.`,
          },
          { status: 202 },
        );
      }
    }

    const plannedEndDate = calculatePackageEndDate(
      startDate,
      lessonCount,
      weekdays,
    );
    const now = new Date().toISOString();

    const insertResult = await insertEnrollmentCompat(supabase, {
      organization_id: organizationId,
      student_id: studentId,
      package_id: packageId,
      group_id: groupId,
      branch_id: branchId,
      start_date: startDate,
      planned_end_date: plannedEndDate,
      payment_due_date: paymentDueDate,
      lesson_weekdays: weekdays,
      weekly_frequency: weekdays.length,
      total_lessons: lessonCount,
      used_lessons: 0,
      status: "renewal_pending",
      start_confirmation_required: true,
      actual_started_at: null,
      created_at: now,
      updated_at: now,
    });

    if (insertResult.error || !insertResult.data) {
      return fail(
        "new-enrollment",
        insertResult.error || "Yeni kayıt oluşturulamadı.",
      );
    }
    const newEnrollment = insertResult.data;

    const { data: finalized, error: finalizeError } = await supabase.rpc(
      "complete_student_renewal",
      {
        p_new_id: newEnrollment.id,
        p_previous_id: activeEnrollment?.id || null,
        p_note: String(body.note || "")
          .trim()
          .slice(0, 1000),
        p_approval_id: approvalToConsume?.id || null,
      },
    );
    if (finalizeError || !finalized?.ok) {
      await supabase
        .from("student_enrollments")
        .delete()
        .eq("organization_id", organizationId)
        .eq("id", newEnrollment.id)
        .eq("status", "renewal_pending");
      return fail(
        "finalize-renewal",
        finalizeError || "Dönem geçişi hazırlanamadı.",
        409,
      );
    }
    const scheduled = finalized.status === "scheduled";

    const studentName =
      `${student.first_name || ""} ${student.last_name || ""}`.trim();
    const recipient = cleanPhone(student.guardian_phone || student.phone);
    const packageText = customNeedsApproval
      ? `Özel ${lessonCount} Ders (referans: ${selectedPackage.name})`
      : `${selectedPackage.name} (${lessonCount} ders)`;
    const dayNames = [
      "Pazar",
      "Pazartesi",
      "Salı",
      "Çarşamba",
      "Perşembe",
      "Cuma",
      "Cumartesi",
    ];
    const scheduleText = (schedulesResult.data || [])
      .filter((row) =>
        weekdays.includes(Number(row.weekday) === 7 ? 0 : Number(row.weekday)),
      )
      .map((row) => {
        const day = Number(row.weekday) === 7 ? 0 : Number(row.weekday);
        const start = String(row.start_time || "").slice(0, 5);
        const end = String(row.end_time || "").slice(0, 5);
        return `${dayNames[day] || ""}${start ? ` ${start}${end ? `–${end}` : ""}` : ""}`;
      })
      .filter(Boolean)
      .join(" / ");
    const defaultRenewalMessage =
      `Merhaba${student.guardian_name ? ` ${student.guardian_name}` : ""},\n\n` +
      `${studentName} öğrencimizin Sprint Yüzme Okulu kaydı başarıyla yenilenmiştir.\n\n` +
      `*Yeni Dönem Bilgileri*\n` +
      `Şube: ${branch?.name || "-"}\n` +
      `Grup: ${group.name || "-"}\n` +
      `Ders Günleri ve Saatleri: ${scheduleText || "-"}\n` +
      `Paket: ${packageText}\n` +
      `Ders Sayısı: ${lessonCount}\n` +
      `Başlangıç: ${formatDateTR(startDate)}\n` +
      `Planlanan Bitiş: ${formatDateTR(plannedEndDate)}\n` +
      `Ödeme Vadesi: ${formatDateTR(paymentDueDate || startDate)}\n\n` +
      `Yeni döneminizin sağlıklı ve başarılı geçmesini dileriz.\n` +
      `*Sprint Yüzme Okulu*`;

    const { registration_renewed: editedRenewal } = await loadEditedMessageBodies(supabase, organizationId, ["registration_renewed"]);
    const renewalMessage = editedRenewal ? renderSprintMessage(editedRenewal, {
      veli_adi: student.guardian_name || "Velimiz / Kursiyerimiz",
      ogrenci_adi: studentName,
      sube: branch?.name,
      grup: group.name,
      program: scheduleText,
      paket: packageText,
      ders_sayisi: lessonCount,
      baslangic: formatDateTR(startDate),
      bitis: formatDateTR(plannedEndDate),
      odeme_vadesi: formatDateTR(paymentDueDate || startDate),
    }) : defaultRenewalMessage;

    const registrationNote = renewalNote(startDate, plannedEndDate, lessonCount);
    const optionalWrites = await Promise.allSettled([
      supabase.from("student_notes").insert({organization_id: organizationId, student_id: studentId,
        author_id: profile.id, note_type: "general", target: renewalNoteTarget(newEnrollment.id), body: registrationNote, is_guardian_visible: false}),
      publishEventNotification({
        organization_id: organizationId,
        notification_type:"registration_renewed",
        body: `${profile.full_name || "Yetkili personel"} · ${studentName}: ${registrationNote}`,
        student_id:studentId,
        category: "preregistration",
        event_key: "student_registration_renewed",
        title: "İşlem tamamlandı · Kayıt yenilendi",
        message: `${studentName}: ${registrationNote}`,
        severity: "success",
        entity_type: "student",
        entity_id: studentId,
        is_read: false,
        target_path: `/ogrenciler/${studentId}`,
        created_by: profile.id,
        metadata: { enrollment_id: newEnrollment.id },
      }),
      supabase.from("message_logs").insert({
        organization_id: organizationId,
        student_id: studentId,
        template_key: "registration_renewed",
        channel: "whatsapp",
        recipient: recipient || null,
        subject: "Kayıt Yenileme Bilgilendirmesi",
        message_body: renewalMessage,
        status: "prepared",
        prepared_by: profile.id,
        metadata: {
          source: "student_renewal_center",
          enrollment_id: newEnrollment.id,
          package_id: packageId,
          lesson_count: lessonCount,
        },
      }),
      supabase.from("student_contact_logs").insert({
        organization_id: organizationId,
        student_id: studentId,
        contact_type: "renewal",
        channel: "whatsapp",
        recipient_phone: recipient || null,
        message_text: renewalMessage,
        status: "prepared",
        handled_by: profile.id,

      }),
    ]);

    const warnings: string[] = [];
    optionalWrites.forEach((result, index) => {
      const error = result.status === "rejected" ? result.reason : result.value.error;
      if (error) {
        warnings.push("Bildirim veya mesaj geçmişinin bir bölümü kaydedilemedi. Öğrenci dosyasından kontrol edin.");
        console.error(`student renewal optional write ${index} error`, error);
      }
    });

    const whatsappUrl = recipient
      ? `https://wa.me/${recipient}?text=${encodeURIComponent(renewalMessage)}`
      : null;

    return NextResponse.json({
      ok: true,
      message: scheduled
        ? `Sonraki dönem hazırlandı. ${formatDateTR(startDate)} tarihinde otomatik başlayacak. Mevcut ders ve telafi hakları korunuyor.`
        : `Kayıt yenilendi. Yeni bitiş tarihi: ${formatDateTR(plannedEndDate)}.`,
      scheduled,
      warnings: [...new Set(warnings)],
      enrollmentId: newEnrollment.id,
      packageName: selectedPackage.name,
      lessonCount,
      plannedEndDate,
      renewalMessage,
      whatsappUrl,
      recipientFound: Boolean(recipient),
      compatibilityColumnsOmitted: insertResult.removed,
    });
  } catch (error) {
    return fail("unexpected", error);
  }
}
