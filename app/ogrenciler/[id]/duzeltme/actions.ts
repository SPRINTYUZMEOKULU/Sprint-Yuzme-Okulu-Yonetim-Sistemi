"use server";
import {calculatePlannedEndDate} from "./period-end";

import { renewalNote } from "@/lib/enrollment/renewal-presentation";
import { renewalNoteTarget } from "@/lib/enrollment/renewal-lifecycle";
import { correctionOverlapsRenewal } from "@/lib/enrollment/renewal-presentation";
import { syncCorrectedPlan } from "@/lib/students/sync-corrected-plan";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { bulkTransferStudents } from "../../bulk-actions";

function text(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function returnContext(formData: FormData) {
  const tab = text(formData, "file_section");
  const allowed = ["genel-bilgiler","kurs-kaydi","odeme","yoklama","ders-hareketleri","saglik","notlar","mesajlar","islem-gecmisi","gelisim"];
  return (allowed.includes(tab) ? "&section="+tab : "") +
    (text(formData,"file_origin")==="registration" ? "&from=registration" : "");
}

function nullable(formData: FormData, key: string) {
  const value = text(formData, key);
  return value || null;
}

function normalizeIsoWeekday(value: unknown) {
  const day = Number(value);
  return day === 0 ? 7 : day;
}

function isoToJsDay(day: number) {
  return day === 7 ? 0 : day;
}

function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function uniqueStrings(values: FormDataEntryValue[]) {
  return Array.from(
    new Set(
      values
        .map(String)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  );
}

export async function saveStudentIdentity(formData: FormData) {
  const profile = await requireProfile(["owner", "admin"]);
  const organizationId = profile.organization_id;
  const studentId = text(formData, "student_id");
  if (!organizationId || !studentId) redirect("/ogrenciler?error=Öğrenci bilgisi bulunamadı");

  const supabase = await createClient();
  const current = await supabase
    .from("students")
    .select("first_name,last_name,birth_date,phone,email,guardian_name,guardian_phone,guardian_email")
    .eq("organization_id", organizationId)
    .eq("id", studentId)
    .maybeSingle();

  if (current.error || !current.data) {
    redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Öğrenci bilgileri okunamadı.")}`);
  }

  const next = {
    first_name: text(formData, "first_name"),
    last_name: text(formData, "last_name"),
    birth_date: nullable(formData, "birth_date"),
    phone: nullable(formData, "phone"),
    email: nullable(formData, "email"),
    guardian_name: nullable(formData, "guardian_name"),
    guardian_phone: nullable(formData, "guardian_phone"),
    guardian_email: nullable(formData, "guardian_email"),
    updated_at: new Date().toISOString(),
  };

  if (!next.first_name || !next.last_name) {
    redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Ad ve soyad zorunludur.")}`);
  }

  const updated = await supabase
    .from("students")
    .update(next)
    .eq("organization_id", organizationId)
    .eq("id", studentId);

  if (updated.error) {
    redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(`Kimlik ve iletişim bilgileri kaydedilemedi: ${updated.error.message}`)}`);
  }

  await supabase.from("student_activity_logs").insert({
    organization_id: organizationId,
    student_id: studentId,
    activity_type: "manager_identity_correction",
    title: "Kimlik ve iletişim bilgileri güncellendi",
    description: "Yönetici düzeltme merkezinden kaydedildi.",
    old_value: current.data,
    new_value: next,
    source_type: "manager_correction_center",
    source_id: studentId,
    performed_by: profile.id,
    approved_by: profile.id,
    performed_at: new Date().toISOString(),
    approved_at: new Date().toISOString(),
  });

  revalidatePath(`/ogrenciler/${studentId}`);
  revalidatePath(`/ogrenciler/${studentId}/duzeltme`);
  revalidatePath("/ogrenciler");
  redirect(`/ogrenciler/${studentId}/duzeltme?period=active&identitySaved=1${returnContext(formData)}`);
}

export async function applyManagerCorrection(formData: FormData) {
  const profile = await requireProfile(["owner", "admin"]);
  const organizationId = profile.organization_id;
  const studentId = text(formData, "student_id");
  const reason = text(formData, "correction_reason");

  if (!organizationId || !studentId) {
    redirect("/ogrenciler?error=Öğrenci bilgisi bulunamadı");
  }

  if (reason.length < 5) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Düzeltme gerekçesini en az 5 karakter yazınız.")}`,
    );
  }

  const branchId = text(formData, "branch_id");
  const groupId = text(formData, "group_id");
  const packageId = text(formData, "package_id");
  const startDate = text(formData, "start_date");
  const paymentDueDate = nullable(formData, "payment_due_date");
  const selectedScheduleIds = uniqueStrings(formData.getAll("schedule_ids"));
  const requestedTotalLessons = Number(formData.get("total_lessons") || 0);
  const additionalLessons = Math.max(0, Math.trunc(Number(formData.get("additional_lessons") || 0)));
  const paymentId = text(formData, "payment_id");
  const paymentAmount = Number(formData.get("payment_amount") || 0);
  const paymentMethod = text(formData, "payment_method");
  const paymentStatus = text(formData, "payment_status");
  const paymentReceivedAt = nullable(formData, "payment_received_at");
  const paymentDescription = nullable(formData, "payment_description");

  if (
    !branchId ||
    !groupId ||
    !packageId ||
    !validDate(startDate) ||
    !selectedScheduleIds.length
  ) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Şube, grup, paket, başlangıç tarihi ve en az bir ders seansı seçilmelidir.")}`,
    );
  }

  if (paymentDueDate && !validDate(paymentDueDate)) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Ödeme vade tarihi geçersiz.")}`,
    );
  }

  const supabase = await createClient();
  const now = new Date().toISOString();

  const [
    studentResult,
    enrollmentResult,
    membershipResult,
    planResult,
    branchResult,
    groupResult,
    packageResult,
    schedulesResult,
  ] = await Promise.all([
    supabase
      .from("students")
      .select("*")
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
    supabase
      .from("student_group_memberships")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("student_id", studentId)
      .eq("is_active", true)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("student_attendance_plans")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("student_id", studentId)
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("branches")
      .select("id,name")
      .eq("organization_id", organizationId)
      .eq("id", branchId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("training_groups")
      .select("id,name,branch_id")
      .eq("organization_id", organizationId)
      .eq("id", groupId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("course_packages")
      .select("id,name,lesson_count,price")
      .eq("organization_id", organizationId)
      .eq("id", packageId)
      .maybeSingle(),
    supabase
      .from("lesson_schedules")
      .select("id,group_id,weekday,start_time,end_time")
      .eq("organization_id", organizationId)
      .eq("group_id", groupId)
      .eq("is_active", true)
      .in("id", selectedScheduleIds),
  ]);

  const loadError =
    studentResult.error ||
    enrollmentResult.error ||
    membershipResult.error ||
    planResult.error ||
    branchResult.error ||
    groupResult.error ||
    packageResult.error ||
    schedulesResult.error;
  if (loadError) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(`Düzeltme verileri yüklenemedi: ${loadError.message}`)}`,
    );
  }

  const student = studentResult.data;
  let enrollment = enrollmentResult.data;
  const membership = membershipResult.data;
  const oldPlan = (planResult.data || []).find((plan:any)=>plan.enrollment_id===enrollment?.id) || null;
  const branch = branchResult.data;
  const group = groupResult.data;
  const coursePackage = packageResult.data;
  const schedules = schedulesResult.data || [];

  if (!student || !enrollment || !branch || !group || !coursePackage) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Aktif öğrenci/kayıt veya seçilen program bulunamadı.")}`,
    );
  }

  if (group.branch_id !== branchId) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Seçilen grup ile şube eşleşmiyor.")}`,
    );
  }

  if (schedules.length !== selectedScheduleIds.length) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Seçilen ders seanslarından biri geçersiz.")}`,
    );
  }

  const isoWeekdays = Array.from(
    new Set(
      schedules
        .map((row: any) => normalizeIsoWeekday(row.weekday))
        .filter((day: number) => Number.isInteger(day) && day >= 1 && day <= 7),
    ),
  ).sort((a, b) => a - b);
  if (!isoWeekdays.length) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Ders programında geçerli gün bulunamadı.")}`,
    );
  }

  const baseTotalLessons =
    Number.isInteger(requestedTotalLessons) && requestedTotalLessons > 0
      ? requestedTotalLessons
      : Number(coursePackage.lesson_count || 0);
  const totalLessons = baseTotalLessons + additionalLessons;

  const usedLessons = Math.max(0, Number(enrollment.used_lessons || 0));
  if (!totalLessons) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Toplam ders sayısı en az 1 olmalıdır.")}`,
    );
  }
  const plannedEndDate = calculatePlannedEndDate(
    startDate,
    totalLessons,
    isoWeekdays,
  );
  if (!plannedEndDate) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Planlanan bitiş tarihi hesaplanamadı.")}`,
    );
  }

  const submittedEnrollmentId = text(formData, "enrollment_id");
  if (submittedEnrollmentId !== enrollment.id) redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Dönem bilgisi değişti. Sayfayı yenileyip doğru dönemi seçiniz.")}`);
  const {data: nextPeriod, error: nextPeriodError} = await supabase.from("student_enrollments").select("id,status,start_date")
    .eq("organization_id", organizationId).eq("student_id", studentId).eq("status", "scheduled").maybeSingle();
  if (nextPeriodError) redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Yeni dönem kontrol edilemedi.")}`);
  if (correctionOverlapsRenewal(startDate, plannedEndDate, nextPeriod)) redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Mevcut dönem hazırlanmış yeni dönemle çakışamaz. Yeni dönem tarihlerini bu ekrandan düzenleyiniz.")}`);

  // Explicitly postponing a period resets the old start confirmation as well.
  const today = new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const postponingStart = startDate !== enrollment.start_date && startDate > today;
  if (postponingStart) {
    const attended = await supabase.from("attendance_records").select("id")
      .eq("organization_id",organizationId).eq("student_id",studentId).eq("enrollment_id",enrollment.id)
      .gte("lesson_date",enrollment.start_date).eq("status","present").limit(1);
    if (attended.error || attended.data?.length) redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(attended.error ? "Katılım kayıtları doğrulanamadı. Tarih değiştirilmedi." : "Bu dönemde katılım kaydı var. Başlangıcı ertelemeden önce ilgili yoklamayı kontrol edin.")}`);
  }

  const oldSnapshot = {
    student: {
      first_name: student.first_name,
      last_name: student.last_name,
      birth_date: student.birth_date,
      phone: student.phone,
      email: student.email,
      guardian_name: student.guardian_name,
      guardian_phone: student.guardian_phone,
      guardian_email: student.guardian_email,
      branch_id: student.branch_id,
      preferred_group_id: student.preferred_group_id,
      preferred_package_id: student.preferred_package_id,
    },
    enrollment: {
      id: enrollment.id,
      branch_id: enrollment.branch_id,
      group_id: enrollment.group_id,
      package_id: enrollment.package_id,
      start_date: enrollment.start_date,
      planned_end_date: enrollment.planned_end_date,
      total_lessons: enrollment.total_lessons,
      used_lessons: enrollment.used_lessons,
      lesson_weekdays: enrollment.lesson_weekdays,
      payment_due_date: enrollment.payment_due_date,
    },
    membership: membership
      ? {
          id: membership.id,
          group_id: membership.group_id,
          started_at: membership.started_at,
        }
      : null,
    payment: null as any,
    attendance_plan: oldPlan
      ? {
          id: oldPlan.id,
          group_id: oldPlan.group_id,
          selected_weekdays: oldPlan.selected_weekdays,
          normal_planned_end_date: oldPlan.normal_planned_end_date,
          compensation_planned_end_date: oldPlan.compensation_planned_end_date,
        }
      : null,
  };

  const currentProgramSignature = `${enrollment.branch_id || student.branch_id || ""}|${enrollment.group_id || membership?.group_id || ""}|${JSON.stringify(Array.isArray(oldPlan?.selected_weekdays) ? oldPlan.selected_weekdays : [])}`;
  const newProgramSignature = `${branchId}|${groupId}|${JSON.stringify(isoWeekdays)}`;

  if (currentProgramSignature !== newProgramSignature) {
    const transferResult = await bulkTransferStudents({
      studentIds: [studentId],
      targetBranchId: branchId,
      targetGroupId: groupId,
      targetScheduleIds: selectedScheduleIds,
      effectiveDate: startDate,
      prepareMessages: false,
      updateAttendancePlans: true,
      logHistory: false,
      transferLessonCount: baseTotalLessons,
      additionalLessons,
    });

    if (!transferResult.ok || !transferResult.transferredCount) {
      redirect(
        `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(transferResult.message || "Program düzeltmesi uygulanamadı.")}`,
      );
    }

    const refreshedEnrollment = await supabase
      .from("student_enrollments")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("student_id", studentId)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (refreshedEnrollment.error || !refreshedEnrollment.data) {
      redirect(
        `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Program düzeltildi ancak aktif kayıt yeniden okunamadı.")}`,
      );
    }
    enrollment = refreshedEnrollment.data;
  }

  const enrollmentUpdate = await supabase
    .from("student_enrollments")
    .update({
      group_id: groupId,
      package_id: packageId,
      ...(postponingStart ? {start_confirmation_required:true,actual_started_at:null,used_lessons:0} : {}),
      start_date: startDate,
      planned_end_date: plannedEndDate,
      normal_end_date: plannedEndDate,
      compensation_end_date: [plannedEndDate, oldPlan?.compensation_planned_end_date].filter(Boolean).sort().at(-1),
      total_lessons: totalLessons,
      lesson_weekdays: isoWeekdays.map(isoToJsDay),
      updated_at: now,
    })
    .eq("organization_id", organizationId)
    .eq("id", enrollment.id);

  if (enrollmentUpdate.error) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(`Kayıt/paket düzeltilemedi: ${enrollmentUpdate.error.message}`)}`,
    );
  }

  // Bazı eski kurulumlarda bu iki kolon henüz bulunmuyor. Ana kayıt işlemini
  // engellemeden, mevcut olan opsiyonel kolonları ayrı ayrı güncelliyoruz.
  for (const optionalUpdate of [
    { branch_id: branchId },
    { payment_due_date: paymentDueDate },
  ]) {
    const optionalResult = await supabase
      .from("student_enrollments")
      .update(optionalUpdate)
      .eq("organization_id", organizationId)
      .eq("id", enrollment.id);

    const message = optionalResult.error?.message || "";
    const missingSchemaColumn =
      optionalResult.error &&
      /could not find the .* column|schema cache/i.test(message);

    if (optionalResult.error && !missingSchemaColumn) {
      redirect(
        `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(`Kayıt ek bilgileri düzeltilemedi: ${message}`)}`,
      );
    }
  }

  const planSync=await syncCorrectedPlan(supabase,{
    organizationId,studentId,enrollmentId:enrollment.id,groupId,weekdays:isoWeekdays,
    totalLessons,startDate,normalEnd:plannedEndDate,actorId:profile.id,now,
  });
  if(!planSync.ok){
    redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(`Kayıt güncellendi; ders planı doğrulanamadı: ${planSync.error}`)}`);
  }


  // Kullanılan ders sayısı, paket/program düzeltmesinden sonra eski paketin
  // sayacına göre doğrulanmamalı. Merkezi tüketim motoru yeni başlangıç tarihi,
  // seçili günler, seanslar ve kapanış istisnalarına göre doğru değeri yeniden hesaplar.
  const recalculatedUsage = await supabase.rpc("scheduled_used_lessons", {
    p_enrollment_id: enrollment.id,
  });

  if (!recalculatedUsage.error) {
    const recalculatedUsedLessons = Math.min(
      totalLessons,
      Math.max(0, Number(recalculatedUsage.data || 0)),
    );

    const usageUpdate = await supabase
      .from("student_enrollments")
      .update({ used_lessons: recalculatedUsedLessons, updated_at: now })
      .eq("organization_id", organizationId)
      .eq("id", enrollment.id);

    if (usageUpdate.error) {
      redirect(
        `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(`Kullanılan ders sayısı yeniden hesaplanamadı: ${usageUpdate.error.message}`)}`,
      );
    }
  } else {
    console.error("MANAGER CORRECTION USED LESSON RECALC ERROR", recalculatedUsage.error);
  }

  const updatedEnrollmentResult = await supabase
    .from("student_enrollments")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", enrollment.id)
    .maybeSingle();

  if (updatedEnrollmentResult.error || !updatedEnrollmentResult.data) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Güncellenen kayıt tekrar okunamadı.")}`,
    );
  }

  const updatedEnrollment = updatedEnrollmentResult.data;

  const studentUpdate = await supabase
    .from("students")
    .update({
      first_name: text(formData, "first_name"),
      last_name: text(formData, "last_name"),
      birth_date: nullable(formData, "birth_date"),
      phone: nullable(formData, "phone"),
      email: nullable(formData, "email"),
      guardian_name: nullable(formData, "guardian_name"),
      guardian_phone: nullable(formData, "guardian_phone"),
      guardian_email: nullable(formData, "guardian_email"),
      branch_id: branchId,
      preferred_group_id: groupId,
      preferred_package_id: packageId,
      preferred_days: isoWeekdays.map(isoToJsDay).join(","),
      updated_at: now,
    })
    .eq("organization_id", organizationId)
    .eq("id", studentId);

  if (studentUpdate.error) {
    redirect(
      `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(`Öğrenci bilgileri düzeltilemedi: ${studentUpdate.error.message}`)}`,
    );
  }

  let oldPaymentSnapshot: any = null;
  let newPaymentSnapshot: any = null;
  if (paymentId) {
    const paymentResult = await supabase.from("student_payments").select("*").eq("organization_id", organizationId).eq("student_id", studentId).eq("id", paymentId).maybeSingle();
    if (paymentResult.error || !paymentResult.data) {
      redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Düzeltilecek ödeme kaydı bulunamadı.")}`);
    }
    oldPaymentSnapshot = paymentResult.data;
    const allowedPaymentStatuses = new Set(["received", "pending", "cancelled"]);
    if (!Number.isFinite(paymentAmount) || paymentAmount < 0 || !paymentMethod || !allowedPaymentStatuses.has(paymentStatus)) {
      redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent("Ödeme bilgileri geçersiz.")}`);
    }
    const paymentUpdate = await supabase.from("student_payments").update({
      amount: paymentAmount,
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      description: paymentDescription,
      received_at: paymentReceivedAt ? new Date(paymentReceivedAt).toISOString() : oldPaymentSnapshot.received_at,
    }).eq("organization_id", organizationId).eq("student_id", studentId).eq("id", paymentId).select("*").single();
    if (paymentUpdate.error) {
      redirect(`/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}&error=${encodeURIComponent(`Ödeme bilgileri düzeltilemedi: ${paymentUpdate.error.message}`)}`);
    }
    newPaymentSnapshot = paymentUpdate.data;
  }

  const newSnapshot = {
    student: {
      first_name: text(formData, "first_name"),
      last_name: text(formData, "last_name"),
      birth_date: nullable(formData, "birth_date"),
      phone: nullable(formData, "phone"),
      email: nullable(formData, "email"),
      guardian_name: nullable(formData, "guardian_name"),
      guardian_phone: nullable(formData, "guardian_phone"),
      guardian_email: nullable(formData, "guardian_email"),
      branch_id: branchId,
      preferred_group_id: groupId,
      preferred_package_id: packageId,
    },
    enrollment: {
      id: updatedEnrollment.id,
      branch_id: branchId,
      group_id: groupId,
      package_id: packageId,
      package_name: coursePackage.name,
      start_date: startDate,
      planned_end_date: updatedEnrollment.planned_end_date,
      total_lessons: totalLessons,
      used_lessons: updatedEnrollment.used_lessons,
      lesson_weekdays: isoWeekdays.map(isoToJsDay),
      payment_due_date: paymentDueDate,
      base_total_lessons: baseTotalLessons,
      additional_lessons: additionalLessons,
    },
    payment: newPaymentSnapshot,
    program: {
      branch_name: branch.name,
      group_name: group.name,
      schedule_ids: selectedScheduleIds,
      selected_weekdays: isoWeekdays,
    },
  };

  oldSnapshot.payment = oldPaymentSnapshot;

  const logResult = await supabase.from("student_activity_logs").insert({
    organization_id: organizationId,
    student_id: studentId,
    activity_type: "manager_data_correction",
    title: "Yönetici veri düzeltmesi",
    description: reason,
    old_value: oldSnapshot,
    new_value: newSnapshot,
    source_type: "manager_correction_center",
    source_id: updatedEnrollment.id,
    performed_by: profile.id,
    approved_by: profile.id,
    performed_at: now,
    approved_at: now,
  }).select("id").single();

  if (logResult.error) {
    console.error("MANAGER CORRECTION AUDIT LOG ERROR", logResult.error);
  }

  revalidatePath(`/ogrenciler/${studentId}`);
  revalidatePath(`/ogrenciler/${studentId}/duzeltme`);
  revalidatePath("/ogrenciler");
  revalidatePath("/odemeler");
  revalidatePath("/yoklama");
  revalidatePath("/baslayacak-kursiyerler");
  revalidatePath("/operasyon-plani");
  revalidatePath("/yoklama/aylik");
  revalidatePath("/");

  const correctionPage = `/ogrenciler/${studentId}/duzeltme?period=active${returnContext(formData)}`;
  if (!logResult.data) {
    redirect(`${correctionPage}&error=${encodeURIComponent("Kayıt güncellendi ancak denetim kaydı doğrulanamadı.")}#duzeltme-sonucu`);
  }
  redirect(`${correctionPage}&saved=1&correction=${encodeURIComponent(logResult.data.id)}#duzeltme-sonucu`);
}

export async function updateScheduledRenewalDate(formData: FormData) {
  const profile = await requireProfile(["owner", "admin"]);
  const studentId = text(formData, "student_id"), enrollmentId = text(formData, "enrollment_id");
  const start = text(formData, "start_date"), reason = text(formData, "correction_reason");
  const back = `/ogrenciler/${studentId}/duzeltme`;
  if (!profile.organization_id || !studentId || !enrollmentId || !/^\d{4}-\d{2}-\d{2}$/.test(start) || reason.length < 5 || formData.get("confirmed") !== "on") redirect(`${back}?scheduled=1${returnContext(formData)}&error=${encodeURIComponent("Geçerli tarih, gerekçe ve onay zorunludur.")}`);
  const db = await createClient();
  const [next, current] = await Promise.all([
    db.from("student_enrollments").select("*").eq("organization_id", profile.organization_id).eq("student_id", studentId).eq("id", enrollmentId).eq("status", "scheduled").maybeSingle(),
    db.from("student_enrollments").select("planned_end_date").eq("organization_id", profile.organization_id).eq("student_id", studentId).eq("status", "active").maybeSingle(),
  ]);
  const today = new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if (next.error || current.error || !next.data || start < today || (current.data?.planned_end_date && start <= current.data.planned_end_date)) redirect(`${back}?scheduled=1${returnContext(formData)}&error=${encodeURIComponent("Yeni başlangıç bugün veya ileri bir tarih olmalı ve mevcut dönemin normal bitişinden sonra gelmelidir. Dönem bilgilerini yenileyin.")}`);
  const end = calculatePlannedEndDate(start, Number(next.data.total_lessons), (next.data.lesson_weekdays || []).map(normalizeIsoWeekday));
  if (!end) redirect(`${back}?scheduled=1${returnContext(formData)}&error=${encodeURIComponent("Ders günlerinden bitiş hesaplanamadı.")}`);
  const {data: saved, error} = await db.from("student_enrollments").update({start_date:start,planned_end_date:end,normal_end_date:end,compensation_end_date:end,updated_at:new Date().toISOString()})
    .eq("organization_id",profile.organization_id).eq("student_id",studentId).eq("id",enrollmentId).eq("status","scheduled").select("id").maybeSingle();
  if (error || !saved) redirect(`${back}?scheduled=1${returnContext(formData)}&error=${encodeURIComponent("Planlanmış dönem değişti veya kaydedilemedi.")}`);
  await db.from("student_notes").update({body:renewalNote(start,end,Number(next.data.total_lessons))})
    .eq("organization_id",profile.organization_id).eq("student_id",studentId).eq("target",renewalNoteTarget(enrollmentId));
  const planResult = await db.from("student_attendance_plans").update({start_date:start,normal_planned_end_date:end,compensation_planned_end_date:end,updated_at:new Date().toISOString()})
    .eq("organization_id",profile.organization_id).eq("student_id",studentId).eq("enrollment_id",enrollmentId).eq("is_active",false);
  if (planResult.error) redirect(`${back}?scheduled=1${returnContext(formData)}&error=${encodeURIComponent("Dönem tarihi kaydedildi; plan eşitlemesi doğrulanamadı.")}`);
  await db.from("student_activity_logs").insert({organization_id:profile.organization_id,student_id:studentId,activity_type:"scheduled_renewal_corrected",title:"Planlanmış yenileme tarihleri düzeltildi",description:reason,old_value:next.data,new_value:{start_date:start,planned_end_date:end},source_type:"student_enrollments",source_id:enrollmentId,performed_by:profile.id,performed_at:new Date().toISOString()});
  if (start === today) {
    const { error: activationError } = await db.rpc("sync_due_renewals");
    if (activationError) redirect(`${back}?scheduled=1${returnContext(formData)}&error=${encodeURIComponent("Tarih kaydedildi; yeni dönem başlatılamadı. Sayfayı yenileyin: " + activationError.message)}`);
  }
  revalidatePath("/yoklama"); revalidatePath("/yoklama/aylik"); revalidatePath("/kayit-yenilemeleri"); revalidatePath("/baslayacak-kursiyerler"); revalidatePath("/");
  revalidatePath(`/ogrenciler/${studentId}`); revalidatePath(back); revalidatePath("/ogrenciler");
  redirect(`${back}?scheduledSaved=1${returnContext(formData)}`);
}

