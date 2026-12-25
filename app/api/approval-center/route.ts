import { getPermissionSnapshot } from "@/lib/auth/permissions";
import { istanbulDate, isISODate } from "@/lib/enrollment/dates";
import { canNotifyApproval } from "@/lib/messaging/approval-whatsapp";
import { whatsappInteractionId } from "@/lib/messaging/whatsapp-interaction-id";
import { paymentCancellationBlock } from "@/lib/payments/cancellation";
import { publishEnrollmentFreeze } from "@/lib/messaging/publish-enrollment-freeze";
import { enrollmentFreezeMessage } from "@/lib/messaging/enrollment-freeze-message";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";
import { revalidateStudentSurfaces } from "@/lib/students/revalidate";
import { registrationPaymentDue } from "@/lib/students/registration-payment-hold";
import { applyPreRegistrationClosure } from "@/lib/registrations/close-pre-registration";
import { publishEventNotification } from "@/lib/notifications/publish-event";
import {
  NextRequest,
  NextResponse,
} from "next/server";

import { createClient } from "@/lib/supabase/server";

function freezeApprovalBlock(values: Record<string, unknown>) {
  const start = values.freeze_start_date;
  if (typeof start !== "string" || !isISODate(start) || start >= istanbulDate()) return null;
  const date = start.split("-").reverse().join(".");
  return `Dondurma başlangıç tarihi (${date}) geçti. Bu talebi iptal edip, ders hakkı uygunsa kursiyer dosyasından yeni bir tarihle talep oluşturabilirsiniz.`;
}

export const dynamic = "force-dynamic";

type StudentInfo = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  emergency_contact_phone: string | null;
  branch_id: string | null;
};

type UnifiedApprovalRequest = {
  id: string;

  source:
    | "approval_request"
    | "student_status"
    | "lesson_adjustment";

  category:
    | "finance"
    | "student"
    | "enrollment"
    | "lesson"
    | "attendance"
    | "staff"
    | "system";

  module?: string | null;
  priority?: string | null;

  request_type: string;
  request_label: string;

  student_id: string | null;
  branch_id: string | null;
  group_id: string | null;

  entity_type?: string | null;
  entity_id?: string | null;

  lesson_count: number | null;

  reason: string | null;
  description: string | null;

  old_status: string | null;
  new_status: string | null;
  requested_status: string | null;

  old_values?: Record<string, unknown>;
  new_values?: Record<string, unknown>;
  metadata?: Record<string, unknown>;

  status: string;
  approval_block_reason?: string | null;

  requested_by: string | null;
  requested_by_name?: string | null;
  requested_at: string | null;
  created_at: string | null;

  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  staff_note?: string | null;
  applied_at?: string | null;

  student: StudentInfo | null;

  recipient_phone: string | null;

  recipient_type:
    | "student"
    | "guardian"
    | "emergency"
    | null;

  suggested_message: string;
  whatsapp_status?: "opened" | "sent" | "unknown";
};

type ApprovalActionBody = {
  id?: string;
  source?: string;
  action?: string;
  review_note?: string;
  confirmed_debt?: number;
};

function clean(
  value: unknown,
  max = 100
) {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

function requestLabel(
  source: string,
  requestType: string,
  requestedStatus?: string | null
) {
  if (source === "student_status") {
    if (
      requestType === "deactivate" ||
      requestedStatus === "passive"
    ) {
      return "Pasife Alma";
    }

    if (
      requestType === "activate" ||
      requestedStatus === "active"
    ) {
      return "Aktife Alma";
    }

    return "Öğrenci Durum Değişikliği";
  }

  if (
    requestType ===
    "individual_compensation"
  ) {
    return "Bireysel Telafi";
  }

  if (
    requestType ===
    "bulk_compensation"
  ) {
    return "Toplu Telafi";
  }

  if (
    requestType ===
    "lesson_count_change"
  ) {
    return "Ders Sayısı Değişikliği";
  }

  return "Ders İşlemi";
}

function getRecipient(
  student: StudentInfo | null
) {
  if (!student) {
    return {
      phone: null,
      type: null as
        | "student"
        | "guardian"
        | "emergency"
        | null,
    };
  }

  if (
    student.guardian_phone &&
    student.guardian_phone.trim()
  ) {
    return {
      phone:
        student.guardian_phone.trim(),
      type: "guardian" as const,
    };
  }

  if (
    student.phone &&
    student.phone.trim()
  ) {
    return {
      phone: student.phone.trim(),
      type: "student" as const,
    };
  }

  if (
    student.emergency_contact_phone &&
    student.emergency_contact_phone.trim()
  ) {
    return {
      phone:
        student.emergency_contact_phone.trim(),
      type: "emergency" as const,
    };
  }

  return {
    phone: null,
    type: null,
  };
}

function buildSuggestedMessage(params: {
  student: StudentInfo | null;
  requestType: string;
  source: string;
  lessonCount: number | null;
  requestedStatus: string | null;
}) {
  const {
    student,
    requestType,
    source,
    lessonCount,
    requestedStatus,
  } = params;

  const fullName = student
    ? `${student.first_name ?? ""} ${
        student.last_name ?? ""
      }`.trim()
    : "";

  const greeting = fullName
    ? `Sayın ${fullName},\n\n`
    : "";

  if (source === "student_status") {
    if (
      requestType === "deactivate" ||
      requestedStatus === "passive"
    ) {
      return (
        greeting +
        "Kayıt durumunuzla ilgili pasife alma işlemi yönetim tarafından onaylanmıştır. Kayıt durumunuz pasif olarak güncellenmiştir.\n\nSprint Yüzme Okulu"
      );
    }

    if (
      requestType === "activate" ||
      requestedStatus === "active"
    ) {
      return (
        greeting +
        "Kayıt durumunuz yönetim tarafından yeniden aktif hale getirilmiştir.\n\nSprint Yüzme Okulu"
      );
    }

    return (
      greeting +
      "Kayıt durumunuzla ilgili talebiniz yönetim tarafından onaylanmıştır.\n\nSprint Yüzme Okulu"
    );
  }

  if (
    requestType ===
    "individual_compensation"
  ) {
    return (
      greeting +
      `${lessonCount ?? 0} adet telafi dersiniz yönetim tarafından onaylanmıştır.\n\nSprint Yüzme Okulu`
    );
  }

  if (
    requestType ===
    "lesson_count_change"
  ) {
    return (
      greeting +
      `Ders paketinize ilişkin ${lessonCount ?? 0} derslik değişiklik yönetim tarafından onaylanmıştır.\n\nSprint Yüzme Okulu`
    );
  }

  if (
    requestType ===
    "bulk_compensation"
  ) {
    return (
      "Değerli kursiyerimiz,\n\n" +
      `${lessonCount ?? 0} adet telafi dersi yönetim tarafından onaylanmıştır.\n\nSprint Yüzme Okulu`
    );
  }

  return (
    greeting +
    "Talebiniz yönetim tarafından onaylanmıştır.\n\nSprint Yüzme Okulu"
  );
}


function centralRequestLabel(
  requestType: string,
  fallback?: string | null
) {
  if (fallback && fallback.trim()) {
    return fallback.trim();
  }

  const labels: Record<string, string> = {
    payment_due_date_change: "Ödeme Vadesi Değiştirme",
    payment_edit: "Ödeme Düzeltme",
    payment_cancel: "Ödeme İptal / Silme",
    cash_handover_approve: "Kasa Teslim Onayı",
    compensation_add: "Telafi Ekleme",
    compensation_delete: "Telafi Silme",
    attendance_edit: "Yoklama Düzeltme",
    lesson_right_change: "Ders Hakkı Düzeltme",
    group_change: "Grup Değişikliği",
    branch_change: "Şube Değişikliği",
    enrollment_freeze: "Kayıt Dondurma",
    enrollment_cancel: "Kayıt İptali",
    package_change: "Paket Değişikliği",
    staff_role_change: "Personel Yetki / Rol Değişikliği",
    staff_delete: "Personel Silme / Pasife Alma",
    registration_custom_lesson_count: "Kesin Kayıt · Standart Dışı Ders Sayısı",
  };

  return labels[requestType] || requestType || "Onay Talebi";
}

function centralCategory(moduleValue?: string | null) {
  switch ((moduleValue || "").toLowerCase()) {
    case "finance":
    case "cash":
      return "finance" as const;
    case "student":
      return "student" as const;
    case "enrollment":
      return "enrollment" as const;
    case "lesson":
      return "lesson" as const;
    case "attendance":
      return "attendance" as const;
    case "staff":
      return "staff" as const;
    default:
      return "system" as const;
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/* =========================================================
   POST
   ONAYLA / REDDET
   ========================================================= */

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        {
          ok: false,
          error: "Oturum bulunamadı.",
        },
        { status: 401 }
      );
    }

    let body: ApprovalActionBody;

    try {
      body = (await request.json()) as ApprovalActionBody;
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error: "Geçersiz istek verisi.",
        },
        { status: 400 }
      );
    }

    const id = clean(body.id, 100);
    const source = clean(body.source, 50);
    const action = clean(body.action, 20);
    const reviewNote = clean(body.review_note, 1000) || null;

    if (!id) {
      return NextResponse.json(
        {
          ok: false,
          error: "Talep numarası bulunamadı.",
        },
        { status: 400 }
      );
    }

    if (
      source !== "approval_request" &&
      source !== "student_status" &&
      source !== "lesson_adjustment"
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Geçersiz talep kaynağı.",
        },
        { status: 400 }
      );
    }

    const followUp = action === "cancel" || action === "note";
    if (action !== "approve" && action !== "reject" && !followUp) {
      return NextResponse.json(
        {
          ok: false,
          error: "Geçersiz işlem.",
        },
        { status: 400 }
      );
    }

    /* =====================================================
       ONAYLAYAN PERSONEL
       ===================================================== */

    const {
      data: profile,
      error: profileError,
    } = await supabase
      .from("profiles")
      .select("id, organization_id, full_name, role")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error(
        "approval profile lookup error:",
        profileError
      );
    }

    const actorId = profile?.id ?? user.id;
    if(action==="approve"||action==="reject"){
      const snapshot=await getPermissionSnapshot({userId:user.id,organizationId:profile?.organization_id??null,baseRole:profile?.role as Parameters<typeof getPermissionSnapshot>[0]["baseRole"]});
      if(!profile?.organization_id||(!snapshot.isSuperUser&&(!snapshot.permissions["approvals.view"]||!snapshot.permissions["approvals."+action])))return NextResponse.json({ok:false,error:"Bu onay kararı için yetkiniz yok."},{status:403});
    }
    const actorName = profile?.full_name ?? user.email ?? "Yönetici";

    if (followUp && source !== "student_status") {
      if (!profile?.organization_id || !["owner", "admin"].includes(profile.role ?? "")) {
        return NextResponse.json({ ok: false, error: "Yönetici yetkisi gerekiyor." }, { status: 403 });
      }
      const { data, error } = await attendanceOperationsDb().rpc("follow_up_locked_approval", {
        p_actor: actorId, p_request: id, p_source: source, p_action: action, p_note: reviewNote,
      });
      if (error || !data) {
        const status = ({ "42501": 403, P0002: 404, "40001": 409, "22023": 400, "22P02": 400 } as Record<string, number>)[error?.code ?? ""] ?? 500;
        if (status === 500) console.error("Approval follow-up failed:", error);
        return NextResponse.json({ ok: false, error: status === 500 ? "Talep işlemi tamamlanamadı." : error?.message }, { status });
      }
      if (data.student_id) revalidateStudentSurfaces(data.student_id);
      if (action === "cancel") {
        try {
          const notification = await publishEventNotification({
            organization_id: profile.organization_id, category: "approvals", notification_type: "approval_cancelled",
            include_requester: data.requested_by, title: data.title, body: `${actorName} talebi iptal etti.`,
            severity: "warning", source_type: source, source_id: id, student_id: data.student_id,
            target_path: `/onay-merkezi?status=cancelled&requestId=${id}`, push_requested: true, created_by: actorId,
          });
          if (notification.error) console.error("Approval cancellation notification failed:", notification.error);
        } catch (notificationError) {
          console.error("Approval cancellation notification failed:", notificationError);
        }
      }
      return NextResponse.json({ ok: true, action: action === "cancel" ? "cancelled" : "noted", id, source, message: `${data.title}.` });
    }

    /* =====================================================
       MERKEZİ approval_requests TALEBİ
       ===================================================== */

    if (source === "approval_request") {
      if (!profile?.organization_id) {
        return NextResponse.json(
          {
            ok: false,
            error: "Kurum bilgisi bulunamadı.",
          },
          { status: 400 }
        );
      }

      if (!["owner", "admin"].includes(profile.role ?? "")) {
        return NextResponse.json(
          {
            ok: false,
            error: "Bu işlem için yönetici yetkisi gerekiyor.",
          },
          { status: 403 }
        );
      }

      const {
        data: approvalRequest,
        error: approvalRequestError,
      } = await supabase
        .from("approval_requests")
        .select("*")
        .eq("id", id)
        .eq("organization_id", profile.organization_id)
        .maybeSingle();

      if (approvalRequestError || !approvalRequest) {
        return NextResponse.json(
          {
            ok: false,
            error: "Onay talebi bulunamadı.",
            details: approvalRequestError?.message,
          },
          { status: 404 }
        );
      }

      if (approvalRequest.status !== "pending") {
        return NextResponse.json(
          {
            ok: false,
            error: "Bu talep daha önce işlenmiş.",
          },
          { status: 409 }
        );
      }

      const organizationId = approvalRequest.organization_id;
      const requestType = clean(approvalRequest.request_type, 100);
      if(approvalRequest.module==="staff" && ["staff_role_change","staff_delete"].includes(requestType)){
        if(profile.role!=="owner"||!["approve","reject"].includes(action))return NextResponse.json({ok:false,error:"Personel taleplerini yalnızca sistem sahibi sonuçlandırabilir."},{status:403});
        const {data:outcome,error:reviewError}=await attendanceOperationsDb().rpc("sprint_staff_review_action_v1",{actor_id:user.id,target_id:null,operation:null,payload:null,request_id_in:id,decision:action,note:reviewNote});
        if(reviewError||!["approved","rejected"].includes(outcome))return NextResponse.json({ok:false,error:"Talep güncel değil veya uygulanamadı. Hesabı kontrol edip gerekirse talebi reddedin."},{status:409});
        return NextResponse.json({ok:true,action:outcome,source,id,message:outcome==="approved"?"Personel değişikliği uygulandı.":"Talep reddedildi."});
      }
      const isRenewalLessonApproval = requestType === "registration_custom_lesson_count" && asObject(approvalRequest.metadata).source === "student_renewal_center";
      const studentId =
        typeof approvalRequest.student_id === "string"
          ? approvalRequest.student_id
          : null;

      const oldValues = asObject(approvalRequest.old_values);
      const newValues = asObject(approvalRequest.new_values);
      const decidedAt = new Date().toISOString();

      if (requestType === "enrollment_freeze") {
        const block = action === "approve" ? freezeApprovalBlock(newValues) : null;
        if (block) return NextResponse.json({ ok: false, error: block }, { status: 409 });
        const { data: item, error } = await supabase.rpc("process_enrollment_freeze", {
          p_action: action, p_id: id, p_note: reviewNote,
        });
        if (error) return NextResponse.json({
          ok: false, error: error.code === "P0001" ? error.message : "Dondurma talebi sonuçlandırılamadı.",
        }, { status: 409 });

        revalidateStudentSurfaces(item.student_id);
        const title = item.status === "approved" ? "Kayıt dondurma onaylandı" : "Kayıt dondurma reddedildi";
        const results = await Promise.allSettled([
          publishEnrollmentFreeze(organizationId, actorId, item),
          publishEventNotification({
            organization_id: organizationId, recipient_profile_id: item.requested_by,
            student_id: item.student_id, created_by: actorId, category: "approvals",
            source_type: "approval_request", source_id: id, event_key: `enrollment_freeze_${item.status}`,
            title, message: enrollmentFreezeMessage(item.status, item.new_values),
            target_path: `/ogrenciler/${item.student_id}`,
          }),
        ]);
        for (const result of results) {
          if (result.status === "rejected") console.error("Freeze decision notification failed:", result.reason);
        }
        const delivery = results[0].status === "fulfilled" ? results[0].value : "Mesaj durumu doğrulanamadı.";
        return NextResponse.json({ ok: true, action: item.status, source, id,
          student_id: item.student_id, suggested_message: enrollmentFreezeMessage(item.status, item.new_values),
          message: `${title}. ${delivery}` });
      }

      /* ---------------- REDDET ---------------- */

      if (action === "reject") {
        const { error: rejectError } = await supabase
          .from("approval_requests")
          .update({
            status: "rejected",
            reviewed_by: actorId,
            reviewed_by_name: actorName,
            reviewed_at: decidedAt,
            review_note: reviewNote,
          })
          .eq("id", id)
          .eq("organization_id", organizationId)
          .eq("status", "pending");

        if (rejectError) {
          return NextResponse.json(
            {
              ok: false,
              error: "Talep reddedilemedi.",
              details: rejectError.message,
            },
            { status: 500 }
          );
        }

        if (requestType === "pre_registration_close") await supabase.from("system_notifications")
          .update({is_read:true,read_at:decidedAt}).eq("organization_id", organizationId).eq("source_id", id)
          .eq("event_key", "pre_registration_close_requested");

        const { error: auditError } = await supabase
          .from("approval_audit_logs")
          .insert({
            organization_id: organizationId,
            approval_request_id: id,
            module: approvalRequest.module ?? null,
            request_type: requestType,
            entity_type: approvalRequest.entity_type ?? null,
            entity_id: approvalRequest.entity_id ?? null,
            student_id: studentId,
            branch_id: approvalRequest.branch_id ?? null,
            group_id: approvalRequest.group_id ?? null,
            decision: "rejected",
            requested_by: approvalRequest.requested_by ?? null,
            requested_by_name: approvalRequest.requested_by_name ?? null,
            requested_at:
              approvalRequest.requested_at ??
              approvalRequest.created_at ??
              null,
            decided_by: actorId,
            decided_by_name: actorName,
            decided_at: decidedAt,
            reason: approvalRequest.reason ?? null,
            review_note: reviewNote,
            old_values: oldValues,
            new_values: newValues,
            snapshot: approvalRequest,
          });

        if (auditError) {
          console.error("central approval reject audit error:", auditError);
        }

        if (requestType === "registration_custom_lesson_count" && studentId && !isRenewalLessonApproval) {
          const lessonCount = Number(newValues.total_lessons ?? 0);
          const { data: checklist } = await supabase
            .from("registration_completion_checklists")
            .select("draft_data")
            .eq("organization_id", organizationId)
            .eq("student_id", studentId)
            .maybeSingle();

          await supabase
            .from("registration_completion_checklists")
            .update({
              draft_data: {
                ...asObject(checklist?.draft_data),
                custom_lesson_approval: {
                  status: "rejected",
                  lesson_count: lessonCount,
                  request_id: id,
                  reviewed_at: decidedAt,
                  reviewed_by_name: actorName,
                  review_note: reviewNote,
                },
              },
              updated_at: decidedAt,
            })
            .eq("organization_id", organizationId)
            .eq("student_id", studentId);
        }

        const rejectionTitle = `${centralRequestLabel(
          requestType,
          approvalRequest.request_label
        )} reddedildi`;

        const rejectionMessage = `${actorName} tarafından reddedildi.${
          reviewNote ? ` Not: ${reviewNote}` : ""
        }`;

        await publishEventNotification({
          organization_id: organizationId,
          recipient_user_id:
            requestType === "registration_custom_lesson_count"
              ? approvalRequest.requested_by ?? null
              : null,
          recipient_profile_id:
            requestType === "registration_custom_lesson_count"
              ? approvalRequest.requested_by ?? null
              : null,
          category: "approvals",
          include_requester: approvalRequest.requested_by,
          event_key: requestType === "registration_custom_lesson_count" ? "registration_custom_lesson_count_rejected" : "approval_rejected",
          notification_type: "approval_rejected",
          title: rejectionTitle,
          message: rejectionMessage,
          body: rejectionMessage,
          severity: "error",
          priority: "high",
          student_id: studentId,
          entity_type: "approval_request",
          entity_id: id,
          source_type: "approval_request",
          source_id: id,
          target_path:
            requestType === "registration_custom_lesson_count" && studentId
              ? (isRenewalLessonApproval ? `/ogrenciler/${studentId}?renewal=1` : `/kayit-tamamlama/${studentId}?approval=rejected`)
              : "/onay-merkezi",
          is_read: false,
          push_requested: true,
          push_required: true,
          metadata: {
            request_type: requestType,
            request_id: id,
            student_id: studentId,
            decision: "rejected",
            decided_by_name: actorName,
          },
          created_by: actorId,
        });

        return NextResponse.json({
          ok: true,
          action: "rejected",
          source,
          id,
          message: "Talep reddedildi ve denetim kaydına işlendi.",
        });
      }

      /* ---------------- ONAYLA / UYGULA ---------------- */

      let appliedEntityType =
        typeof approvalRequest.entity_type === "string"
          ? approvalRequest.entity_type
          : null;

      let appliedEntityId =
        typeof approvalRequest.entity_id === "string"
          ? approvalRequest.entity_id
          : null;

      if (requestType === "pre_registration_close") {
        if (!studentId) return NextResponse.json({ok:false,error:"Ön kayıt bulunamadı."},{status:400});
        try { await applyPreRegistrationClosure(supabase, organizationId, studentId, id); }
        catch (error) { return NextResponse.json({ok:false,error:error instanceof Error ? error.message : "Kayıt kapatılamadı."},{status:409}); }
        appliedEntityType = "student"; appliedEntityId = studentId;
      } else if (requestType === "payment_due_date_change") {
        const dueDate =
          typeof newValues.payment_due_date === "string"
            ? newValues.payment_due_date
            : "";

        if (!appliedEntityId || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
          return NextResponse.json(
            {
              ok: false,
              error: "Vade değişikliği talep verisi eksik veya geçersiz.",
            },
            { status: 400 }
          );
        }

        const { error: applyError } = await supabase
          .from("student_enrollments")
          .update({
            payment_due_date: dueDate,
            updated_at: decidedAt,
          })
          .eq("id", appliedEntityId)
          .eq("organization_id", organizationId);

        if (applyError) {
          return NextResponse.json(
            {
              ok: false,
              error: "Ödeme vadesi uygulanamadı.",
              details: applyError.message,
            },
            { status: 500 }
          );
        }
      } else if (requestType === "payment_edit") {
        if (!appliedEntityId) {
          return NextResponse.json(
            {
              ok: false,
              error: "Düzeltilecek ödeme kaydı bulunamadı.",
            },
            { status: 400 }
          );
        }

        const amount =
          typeof newValues.amount === "number"
            ? newValues.amount
            : Number(newValues.amount);

        const paymentMethod =
          typeof newValues.payment_method === "string"
            ? newValues.payment_method
            : "";

        if (
          !Number.isFinite(amount) ||
          amount <= 0 ||
          !["cash", "card", "bank_transfer", "eft", "other"].includes(
            paymentMethod
          )
        ) {
          return NextResponse.json(
            {
              ok: false,
              error: "Ödeme düzeltme verisi geçersiz.",
            },
            { status: 400 }
          );
        }

        const isCash = paymentMethod === "cash";

        const { error: applyError } = await supabase
          .from("student_payments")
          .update({
            amount,
            payment_method: paymentMethod,
            description:
              typeof newValues.description === "string"
                ? newValues.description
                : null,
            cash_handover_status: isCash
              ? "with_staff"
              : "main_cash_confirmed",
            cash_handover_requested_at: null,
            cash_handover_approved_by: isCash ? null : actorId,
            cash_handover_approved_at: isCash ? null : decidedAt,
          })
          .eq("id", appliedEntityId)
          .eq("organization_id", organizationId);

        if (applyError) {
          return NextResponse.json(
            {
              ok: false,
              error: "Ödeme düzeltmesi uygulanamadı.",
              details: applyError.message,
            },
            { status: 500 }
          );
        }
      } else if (requestType === "payment_cancel") {
        if (!appliedEntityId) {
          return NextResponse.json(
            {
              ok: false,
              error: "İptal edilecek ödeme kaydı bulunamadı.",
            },
            { status: 400 }
          );
        }

        const { data: payment, error: paymentError } = await supabase
          .from("student_payments")
          .select("id,student_id,enrollment_id,payment_status,cancelled_at,payment_installment_id")
          .eq("id", appliedEntityId)
          .eq("organization_id", organizationId)
          .maybeSingle();
        if (paymentError || !payment) {
          return NextResponse.json({ ok: false, error: "Ödeme kaydı doğrulanamadı." }, { status: 409 });
        }
        // A retry can finish the approval if the payment update already succeeded.
        if (!payment.cancelled_at && payment.payment_status !== "cancelled") {
          const blocked = await paymentCancellationBlock(organizationId, payment);
          if (blocked) return NextResponse.json({ ok: false, error: blocked }, { status: 409 });
        }

        const cancellationReason =
          typeof newValues.cancellation_reason === "string"
            ? newValues.cancellation_reason
            : approvalRequest.reason ?? "Yönetici onayı ile iptal edildi.";

        if (!payment.cancelled_at && payment.payment_status !== "cancelled") {
          const { data: cancelled, error: applyError } = await supabase
            .from("student_payments")
            .update({
              payment_status: "cancelled",
              cancellation_reason: cancellationReason,
              cancelled_by: actorId,
              cancelled_at: decidedAt,
            })
            .eq("id", appliedEntityId)
            .eq("organization_id", organizationId)
            .eq("payment_status", payment.payment_status)
            .is("cancelled_at", null)
            .select("id")
            .maybeSingle();

          if (applyError || !cancelled) {
            return NextResponse.json(
              { ok: false, error: "Ödeme iptali uygulanamadı. Kaydı yenileyip kontrol edin." },
              { status: 409 },
            );
          }
        }
      } else if (requestType === "cash_handover_approve") {
        if (!appliedEntityId) {
          return NextResponse.json(
            {
              ok: false,
              error: "Kasa teslim kaydı bulunamadı.",
            },
            { status: 400 }
          );
        }

        const { error: applyError } = await supabase
          .from("student_payments")
          .update({
            cash_handover_status: "main_cash_confirmed",
            cash_handover_approved_by: actorId,
            cash_handover_approved_at: decidedAt,
          })
          .eq("id", appliedEntityId)
          .eq("organization_id", organizationId);

        if (applyError) {
          return NextResponse.json(
            {
              ok: false,
              error: "Kasa teslim onayı uygulanamadı.",
              details: applyError.message,
            },
            { status: 500 }
          );
        }
      } else if (requestType === "registration_custom_lesson_count") {
        const lessonCount = Number(newValues.total_lessons ?? 0);

        if (
          !studentId ||
          !Number.isInteger(lessonCount) ||
          lessonCount < 1 ||
          lessonCount > 100 ||
          lessonCount === 8 ||
          lessonCount === 12
        ) {
          return NextResponse.json(
            {
              ok: false,
              error: "Standart dışı kesin kayıt onay verisi eksik veya geçersiz.",
            },
            { status: 400 }
          );
        }

        const { data: targetStudent, error: targetStudentError } = await supabase
          .from("students")
          .select("id")
          .eq("id", studentId)
          .eq("organization_id", organizationId)
          .maybeSingle();

        if (targetStudentError || !targetStudent) {
          return NextResponse.json(
            {
              ok: false,
              error: "Onaylanacak kesin kayıt öğrencisi bulunamadı.",
              details: targetStudentError?.message,
            },
            { status: 404 }
          );
        }

        if (!isRenewalLessonApproval) {
        /*
         * Bu onay öğrenciyi pasife almaz ve doğrudan enrollment oluşturmaz.
         * Pasif bir ön kayıt yanlışlıkla bu akışa girdiyse tekrar
         * pre_registration statüsüne alınır. Kesin kayıt; onay sonrası
         * WhatsApp + kurallar + güncel form kontrolleriyle tamamlanır.
         */
        await supabase
          .from("students")
          .update({
            status: "pre_registration",
            updated_at: decidedAt,
          })
          .eq("id", studentId)
          .eq("organization_id", organizationId)
          .eq("status", "passive");

        const { data: checklist } = await supabase
          .from("registration_completion_checklists")
          .select("draft_data")
          .eq("organization_id", organizationId)
          .eq("student_id", studentId)
          .maybeSingle();

        await supabase
          .from("registration_completion_checklists")
          .update({
            draft_data: {
              ...asObject(checklist?.draft_data),
              custom_lesson_approval: {
                status: "approved",
                lesson_count: lessonCount,
                request_id: id,
                reviewed_at: decidedAt,
                reviewed_by_name: actorName,
              },
            },
            updated_at: decidedAt,
          })
          .eq("organization_id", organizationId)
          .eq("student_id", studentId);

        }

        appliedEntityType = "student";
        appliedEntityId = studentId;
      } else {
        /*
         * Güvenlik:
         * Handler'ı yazılmamış bir kritik işlem "onaylandı" sayılmaz.
         * Yeni modül eklenirken gerçek uygulama handler'ı da eklenmelidir.
         */
        return NextResponse.json(
          {
            ok: false,
            error:
              `Bu talep türünün uygulama adımı henüz bağlanmadı: ${requestType}`,
          },
          { status: 400 }
        );
      }

      const { error: finishError } = await supabase
        .from("approval_requests")
        .update({
          status: "approved",
          reviewed_by: actorId,
          reviewed_by_name: actorName,
          reviewed_at: decidedAt,
          review_note: reviewNote,
          applied_at: decidedAt,
        })
        .eq("id", id)
        .eq("organization_id", organizationId)
        .eq("status", "pending");

      if (finishError) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "İşlem uygulandı ancak onay talebi tamamlandı olarak işaretlenemedi.",
            details: finishError.message,
          },
          { status: 500 }
        );
      }

      if (requestType === "pre_registration_close") await supabase.from("system_notifications")
        .update({is_read:true,read_at:decidedAt}).eq("organization_id", organizationId).eq("source_id", id)
        .eq("event_key", "pre_registration_close_requested");

      const { error: auditError } = await supabase
        .from("approval_audit_logs")
        .insert({
          organization_id: organizationId,
          approval_request_id: id,
          module: approvalRequest.module ?? null,
          request_type: requestType,
          entity_type: appliedEntityType,
          entity_id: appliedEntityId,
          student_id: studentId,
          branch_id: approvalRequest.branch_id ?? null,
          group_id: approvalRequest.group_id ?? null,
          decision: "approved",
          requested_by: approvalRequest.requested_by ?? null,
          requested_by_name: approvalRequest.requested_by_name ?? null,
          requested_at:
            approvalRequest.requested_at ??
            approvalRequest.created_at ??
            null,
          decided_by: actorId,
          decided_by_name: actorName,
          decided_at: decidedAt,
          reason: approvalRequest.reason ?? null,
          review_note: reviewNote,
          old_values: oldValues,
          new_values: newValues,
          snapshot: {
            ...approvalRequest,
            applied_by_name: actorName,
            applied_at: decidedAt,
          },
        });

      if (auditError) {
        console.error("central approval audit error:", auditError);
      }

      if (studentId) {
        const { error: activityError } = await supabase
          .from("student_activity_logs")
          .insert({
            organization_id: organizationId,
            student_id: studentId,
            activity_type: "approval_applied",
            title: centralRequestLabel(
              requestType,
              approvalRequest.request_label
            ),
            description:
              approvalRequest.reason ??
              "Yönetici onayı ile işlem uygulandı.",
            old_value: oldValues,
            new_value: newValues,
            source_type: "approval_request",
            source_id: id,
            performed_by: actorId,
            approved_by: actorId,
            performed_at: decidedAt,
            approved_at: decidedAt,
          });

        if (activityError) {
          console.error("central student activity error:", activityError);
        }
      }

      const isRegistrationLessonApproval =
        requestType === "registration_custom_lesson_count";

      const approvedLessonCount = Number(newValues.total_lessons ?? 0);
      const notificationTitle = isRegistrationLessonApproval
        ? "Yönetici Onayınız Alındı"
        : `${centralRequestLabel(
            requestType,
            approvalRequest.request_label
          )} onaylandı`;
      const notificationMessage = isRegistrationLessonApproval
        ? `${approvedLessonCount || "Standart dışı"} derslik kayıt talebiniz ${actorName} tarafından onaylandı. ${isRenewalLessonApproval ? "Kayıt yenileme işlemine devam edebilirsiniz." : "Kesin kayıt işlemine devam edebilirsiniz."}`
        : `${actorName} tarafından onaylandı ve uygulandı.`;

      const { error: notificationError } = await publishEventNotification({
          organization_id: organizationId,
          recipient_user_id: isRegistrationLessonApproval
            ? approvalRequest.requested_by ?? null
            : null,
          recipient_profile_id: isRegistrationLessonApproval
            ? approvalRequest.requested_by ?? null
            : null,
          category: "approvals",
          include_requester: approvalRequest.requested_by,
          event_key: isRegistrationLessonApproval
            ? "registration_custom_lesson_count_approved"
            : "approval_approved",
          notification_type: "approval_approved",
          title: notificationTitle,
          message: notificationMessage,
          body: notificationMessage,
          severity: "success",
          priority: isRegistrationLessonApproval ? "high" : "normal",
          student_id: studentId,
          entity_type: "approval_request",
          entity_id: id,
          source_type: "approval_request",
          source_id: id,
          target_path:
            isRegistrationLessonApproval && studentId
              ? (isRenewalLessonApproval ? `/ogrenciler/${studentId}?renewalApproval=approved&renewalRequestId=${id}` : `/kayit-tamamlama/${studentId}?approval=approved`)
              : "/onay-merkezi",
          is_read: false,
          push_requested: true,
          push_required: true,
          metadata: {
            request_type: requestType,
            request_id: id,
            student_id: studentId,
            total_lessons: approvedLessonCount || null,
            decision: "approved",
            decided_by_name: actorName,
          },
          created_by: actorId,
        });

      if (notificationError) {
        console.error("central approval notification error:", notificationError);
      }

      return NextResponse.json({
        ok: true,
        action: "approved",
        source,
        id,
        request_type: requestType,
        student_id: studentId,
        approved_by: actorName,
        message: `${centralRequestLabel(
          requestType,
          approvalRequest.request_label
        )} onaylandı ve uygulandı.`,
      });
    }

    /* =====================================================
       ÖĞRENCİ DURUM TALEBİ
       ===================================================== */

    if (source === "student_status") {
      if (!profile?.organization_id || !["owner", "admin"].includes(profile.role ?? "")) {
        return NextResponse.json(
          { ok: false, error: "Bu işlem için yönetici yetkisi gerekiyor." },
          { status: 403 }
        );
      }

      const confirmedDebt = body.confirmed_debt;
      const confirmsBalance = action === "approve" && typeof confirmedDebt === "number" &&
        Number.isFinite(confirmedDebt) && confirmedDebt > 0;
      const { data, error } = await attendanceOperationsDb().rpc("decide_student_status", {
        p_actor: actorId,
        p_request: id,
        p_action: action,
        p_review: reviewNote,
        ...(confirmsBalance ? { p_confirmed_debt: confirmedDebt } : {}),
      });

      if (error || !data) {
        const knownErrors: Record<string, number> = {
          "42501": 403,
          P0002: 404,
          "40001": 409,
          "22023": 400,
          "22P02": 400,
        };
        const status = knownErrors[error?.code ?? ""] ?? 500;
        if (status === 500) console.error("Student status decision failed:", error);
        const message = status === 500
          ? "Öğrenci durum talebi sonuçlandırılamadı."
          : error?.code === "22P02" ? "Talep numarası geçersiz." : error?.message;
        return NextResponse.json({ ok: false, error: message }, { status });
      }

      if (data.outstanding > 0) {
        return NextResponse.json({
          ok: false,
          error: "Güncel borç tutarını kontrol edip aktife alma işlemini yeniden onaylayın.",
          paymentRequired: true,
          outstanding: data.outstanding,
        }, { status: 409 });
      }

      const approved = action === "approve";
      const cancelled = action === "cancel";
      const decision = approved ? "approved" : cancelled ? "cancelled" : "rejected";
      revalidateStudentSurfaces(data.student_id);

      if (action === "note") {
        return NextResponse.json({ ok: true, action: "noted", id, source, message: `${data.title}.` });
      }

      try {
        const { error: notificationError } = await publishEventNotification({
          organization_id: profile.organization_id,
          category: "approvals",
          notification_type: `student_status_${decision}`,
          include_requester: data.requested_by,
          title: data.title,
          body: approved
            ? `${data.student_name} öğrencisinin durum değişikliği ${actorName} tarafından onaylandı.`
            : `${actorName} tarafından ${cancelled ? "iptal edildi" : "reddedildi"}.`,
          severity: approved ? "success" : "warning",
          student_id: data.student_id,
          source_type: "student_status",
          source_id: id,
          target_path: approved ? `/ogrenciler/${data.student_id}` : `/onay-merkezi?status=${decision}&requestId=${id}`,
          push_requested: true,
          created_by: actorId,
        });
        if (notificationError) console.error("Student status notification failed:", notificationError);
      } catch (notificationError) {
        console.error("Student status notification failed:", notificationError);
      }

      return NextResponse.json({
        ok: true,
        action: decision,
        source,
        id,
        student_id: data.student_id,
        new_status: data.new_status,
        approved_by: approved ? actorName : undefined,
        message: `${data.title}.`,
      });
    }

    /* =====================================================
       DERS / TELAFİ TALEBİ
       ===================================================== */

    if (!profile?.organization_id || !["owner","admin"].includes(profile.role || "")) {
      return NextResponse.json({ok:false,error:"Yönetici yetkisi gerekiyor."},{status:403});
    }
    const {data:individual,error:lookupError}=await supabase.from("lesson_adjustment_requests").select("id,request_type").eq("id",id).eq("organization_id",profile.organization_id).maybeSingle();
    if(lookupError || !individual)return NextResponse.json({ok:false,error:"Ders işlem talebi bulunamadı."},{status:404});
    if(individual.request_type==="individual_compensation") {
      const {data,error}=await attendanceOperationsDb().rpc("decide_individual_compensation",{p_actor:actorId,p_request:id,p_action:action,p_review:reviewNote});
      if(error || !data?.ok)return NextResponse.json({ok:false,error:error?.message||"Telafi kararı kaydedilemedi."},{status:error?.code==="42501"?403:409});
      const {error: resolveError} = await attendanceOperationsDb().from("system_notifications")
        .update({is_read:true,read_at:new Date().toISOString()})
        .eq("organization_id",profile.organization_id)
        .eq("source_type","lesson_adjustment").eq("source_id",id)
        .eq("notification_type","individual_compensation_requested").eq("is_read",false);
      if(resolveError) console.error("SprintOS telafi onay bildirimi kapatılamadı:",resolveError.message);
      let warning: string | undefined;
      if(!data.duplicate){
        const notice=await publishEventNotification({organization_id:profile.organization_id,category:"approvals",notification_type:action==="approve"?"compensation_approved":"lesson_adjustment_rejected",
          include_requester:data.requested_by,title:action==="approve"?"Telafi dersleri planlandı":"Telafi talebi reddedildi",body:`${data.lesson_count} ders · ${actorName}`,student_id:data.student_id,
          source_type:"lesson_adjustment",source_id:id,target_path:`/ogrenciler/${data.student_id}`,created_by:actorId,push_requested:true});
        if(notice.error)warning=notice.error.message;
      }
      revalidateStudentSurfaces(data.student_id);
      return NextResponse.json({...data,warning,action:action==="approve"?"approved":"rejected",source,id,approved_by:actorName,
        message:data.duplicate?"Bu karar daha önce kaydedildi; tekrar ders eklenmedi.":action==="approve"?`${data.lesson_count} telafi dersi tarihli olarak planlandı.`:"Telafi talebi reddedildi."});
    }

    const {
      data: lessonRequest,
      error: lessonRequestError,
    } = await supabase
      .from("lesson_adjustment_requests")
      .select("*")
      .eq("organization_id",profile.organization_id)
      .eq("id", id)
      .single();

    if (lessonRequestError || !lessonRequest) {
      return NextResponse.json(
        {
          ok: false,
          error: "Ders işlem talebi bulunamadı.",
          details: lessonRequestError?.message,
        },
        { status: 404 }
      );
    }

    if (lessonRequest.status !== "pending") {
      return NextResponse.json(
        {
          ok: false,
          error: "Bu talep daha önce işlenmiş.",
        },
        { status: 409 }
      );
    }

    const organizationId =
      lessonRequest.organization_id ??
      profile?.organization_id ??
      null;

    if (!organizationId) {
      return NextResponse.json(
        {
          ok: false,
          error: "Kurum bilgisi bulunamadı.",
        },
        { status: 400 }
      );
    }

    const lessonCount = Number(lessonRequest.lesson_count ?? 0);

    if (
      !Number.isInteger(lessonCount) ||
      lessonCount <= 0
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Geçersiz ders sayısı.",
        },
        { status: 400 }
      );
    }

    const requestType =
      lessonRequest.request_type ?? "lesson_adjustment";

    /* ---------------- REDDET ---------------- */

    if (action === "reject") {
      const { error: lessonRejectError } = await supabase
        .from("lesson_adjustment_requests")
        .update({
          status: "rejected",
        })
        .eq("id", id)
        .eq("status", "pending");

      if (lessonRejectError) {
        return NextResponse.json(
          {
            ok: false,
            error: "Ders işlemi reddedilemedi.",
            details: lessonRejectError.message,
          },
          { status: 500 }
        );
      }

      const { error: historyError } = await supabase
        .from("approval_history")
        .insert({
          organization_id: organizationId,
          student_id: lessonRequest.student_id ?? null,
          source_type: "lesson_adjustment",
          source_id: id,
          action_type: requestType,
          decision: "rejected",
          reason: lessonRequest.reason ?? null,
          requested_by: lessonRequest.requested_by ?? null,
          requested_at:
            lessonRequest.requested_at ??
            lessonRequest.created_at ??
            null,
          decided_by: actorId,
          decided_at: new Date().toISOString(),
          snapshot: lessonRequest,
        });

      if (historyError) {
        console.error(
          "lesson reject history error:",
          historyError
        );
      }

      await publishEventNotification({
        organization_id: organizationId, category: "approvals", notification_type: "lesson_adjustment_rejected",
        include_requester: lessonRequest.requested_by, title: "Ders / telafi talebi reddedildi",
        body: `${actorName} tarafından reddedildi.`, severity: "warning", student_id: lessonRequest.student_id,
        source_type: "lesson_adjustment", source_id: id, target_path: "/onay-merkezi?status=rejected", push_requested: true,
        created_by: actorId,
      });

      return NextResponse.json({
        ok: true,
        action: "rejected",
        source,
        id,
        message: "Ders işlem talebi reddedildi.",
      });
    }

    /* =====================================================
       TOPLU TELAFİ
       ===================================================== */

    if (requestType === "bulk_compensation") {
      const groupId = lessonRequest.group_id;

      if (!groupId) {
        return NextResponse.json(
          {
            ok: false,
            error: "Toplu telafi için grup seçilmemiş.",
          },
          { status: 400 }
        );
      }

      const {
        data: memberships,
        error: membershipsError,
      } = await supabase
        .from("student_group_memberships")
        .select("student_id")
        .eq("group_id", groupId);

      if (membershipsError) {
        return NextResponse.json(
          {
            ok: false,
            error: "Grup öğrencileri alınamadı.",
            details: membershipsError.message,
          },
          { status: 500 }
        );
      }

      const studentIds = [
        ...new Set(
          (memberships ?? [])
            .map((item) => item.student_id)
            .filter(
              (studentId): studentId is string =>
                typeof studentId === "string"
            )
        ),
      ];

      if (studentIds.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            error: "Seçilen grupta öğrenci bulunamadı.",
          },
          { status: 400 }
        );
      }

      const ledgerRows = studentIds.map((studentId) => ({
        organization_id: organizationId,
        student_id: studentId,
        group_id: groupId,
        lesson_type: "compensation",
        direction: "credit",
        lesson_count: lessonCount,
        reason: lessonRequest.reason ?? null,
        description: lessonRequest.description ?? null,
        source_type: "bulk_compensation",
        source_id: id,
        requires_approval: true,
        approval_status: "approved",
        requested_by: lessonRequest.requested_by ?? null,
        requested_at:
          lessonRequest.requested_at ??
          lessonRequest.created_at ??
          new Date().toISOString(),
        approved_by: actorId,
        approved_at: new Date().toISOString(),
      }));

      const { error: bulkLedgerError } = await supabase
        .from("student_lesson_ledger")
        .insert(ledgerRows);

      if (bulkLedgerError) {
        return NextResponse.json(
          {
            ok: false,
            error: "Toplu telafi öğrencilere eklenemedi.",
            details: bulkLedgerError.message,
          },
          { status: 500 }
        );
      }

      const activityRows = studentIds.map((studentId) => ({
        organization_id: organizationId,
        student_id: studentId,
        activity_type: "bulk_compensation_added",
        title: `${lessonCount} toplu telafi dersi eklendi`,
        description:
          lessonRequest.reason ??
          "Grup için yönetici onaylı toplu telafi eklendi.",
        new_value: {
          compensation_lessons_added: lessonCount,
          group_id: groupId,
        },
        source_type: "lesson_adjustment",
        source_id: id,
        performed_by: actorId,
        approved_by: actorId,
        performed_at: new Date().toISOString(),
        approved_at: new Date().toISOString(),
      }));

      const contactRows = studentIds.map((studentId) => ({
        organization_id: organizationId,
        student_id: studentId,
        contact_type: "compensation",
        channel: "whatsapp",
        status: "prepared",
        message_text:
          `Değerli kursiyerimiz,\n\n` +
          `${lessonRequest.reason ?? "Havuz kaynaklı program değişikliği"} nedeniyle ` +
          `${lessonCount} adet telafi dersiniz yönetim tarafından onaylanmış ve hesabınıza tanımlanmıştır.\n\n` +
          `Keyifli dersler dileriz.\nSprint Yüzme Okulu`,
        prepared_at: new Date().toISOString(),
      }));

      const notificationRows = studentIds.map((studentId) => ({
        organization_id: organizationId,
        recipient_profile_id: null,
        notification_type: "bulk_compensation_approved",
        include_requester: lessonRequest.requested_by,
        title: "Toplu telafi dersi eklendi",
        body:
          `${lessonCount} telafi dersi grup öğrencisine tanımlandı. ` +
          `Onaylayan: ${actorName}`,
        priority: "normal" as const,
        student_id: studentId,
        source_type: "lesson_adjustment",
        source_id: id,
        target_path: `/ogrenciler/${studentId}`,
        push_required: true,
      }));

      await Promise.all([
        supabase
          .from("student_activity_logs")
          .insert(activityRows),

        supabase
          .from("student_contact_logs")
          .insert(contactRows),

        supabase
          .from("approval_history")
          .insert({
            organization_id: organizationId,
            student_id: null,
            source_type: "lesson_adjustment",
            source_id: id,
            action_type: "bulk_compensation",
            decision: "approved",
            reason: lessonRequest.reason ?? null,
            requested_by: lessonRequest.requested_by ?? null,
            requested_at:
              lessonRequest.requested_at ??
              lessonRequest.created_at ??
              null,
            decided_by: actorId,
            decided_at: new Date().toISOString(),
            snapshot: {
              ...lessonRequest,
              affected_students: studentIds,
              affected_student_count: studentIds.length,
            },
          }),
      ]);

      const { error: bulkApproveError } = await supabase
        .from("lesson_adjustment_requests")
        .update({
          status: "approved",
        })
        .eq("id", id)
        .eq("status", "pending");

      if (bulkApproveError) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Telafiler eklendi ancak talep kaydı tamamlanamadı.",
            details: bulkApproveError.message,
          },
          { status: 500 }
        );
      }

      await publishEventNotification(notificationRows);

      return NextResponse.json({
        ok: true,
        action: "approved",
        source,
        id,
        request_type: requestType,
        lesson_count: lessonCount,
        group_id: groupId,
        affected_students: studentIds.length,
        approved_by: actorName,
        message:
          `${studentIds.length} öğrenciye ${lessonCount} adet telafi dersi eklendi.`,
      });
    }

    /* =====================================================
       DERS SAYISI DEĞİŞİKLİĞİ

       ŞİMDİLİK BAKİYEYE YAZMIYORUZ.
       Çünkü mevcut istekte:
       - artış mı?
       - düşüş mü?
       - yeni paket toplamı mı?
       bilgisi bulunmuyor.

       Yanlış ders bakiyesi oluşturmamak için yalnız onay geçmişine
       kaydediyoruz. Bir sonraki aşamada direction / target_count ekleyeceğiz.
       ===================================================== */

    if (requestType === "lesson_count_change") {
      const studentId = lessonRequest.student_id;

      if (!studentId) {
        return NextResponse.json(
          {
            ok: false,
            error: "Öğrenci bulunamadı.",
          },
          { status: 400 }
        );
      }

      const { error: requestApproveError } = await supabase
        .from("lesson_adjustment_requests")
        .update({
          status: "approved",
        })
        .eq("id", id)
        .eq("status", "pending");

      if (requestApproveError) {
        return NextResponse.json(
          {
            ok: false,
            error: "Ders sayısı talebi onaylanamadı.",
            details: requestApproveError.message,
          },
          { status: 500 }
        );
      }

      await Promise.all([
        supabase.from("approval_history").insert({
          organization_id: organizationId,
          student_id: studentId,
          source_type: "lesson_adjustment",
          source_id: id,
          action_type: "lesson_count_change",
          decision: "approved",
          reason: lessonRequest.reason ?? null,
          requested_by: lessonRequest.requested_by ?? null,
          requested_at:
            lessonRequest.requested_at ??
            lessonRequest.created_at ??
            null,
          decided_by: actorId,
          decided_at: new Date().toISOString(),
          snapshot: lessonRequest,
        }),

        supabase.from("student_activity_logs").insert({
          organization_id: organizationId,
          student_id: studentId,
          activity_type: "lesson_count_change_approved",
          title: "Ders sayısı değişikliği onaylandı",
          description:
            `${lessonCount} derslik değişiklik talebi onaylandı. ` +
            "Bakiyeye uygulanması yeni ders yönü modeli tamamlandıktan sonra yapılacaktır.",
          source_type: "lesson_adjustment",
          source_id: id,
          performed_by: actorId,
          approved_by: actorId,
          performed_at: new Date().toISOString(),
          approved_at: new Date().toISOString(),
        }),
      ]);

      return NextResponse.json({
        ok: true,
        action: "approved",
        source,
        id,
        request_type: requestType,
        lesson_count: lessonCount,
        student_id: studentId,
        approved_by: actorName,
        message: "Ders sayısı değişikliği onaylandı.",
      });
    }

    return NextResponse.json(
      {
        ok: false,
        error: `Desteklenmeyen ders işlem türü: ${requestType}`,
      },
      { status: 400 }
    );
  } catch (error) {
    console.error(
      "approval-center POST error:",
      error
    );

    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Onay işlemi sırasında beklenmeyen bir hata oluştu.",
      },
      { status: 500 }
    );
  }
}

/* =========================================================
   GET
   MERKEZİ ONAY TALEPLERİNİ GETİR
   ========================================================= */

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        {
          ok: false,
          error: "Oturum bulunamadı.",
        },
        { status: 401 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id,organization_id,full_name,role")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("approval GET profile error:", profileError);
    }

    if (!profile?.organization_id) {
      return NextResponse.json(
        {
          ok: false,
          error: "Kurum bilgisi bulunamadı.",
        },
        { status: 400 }
      );
    }

    if (!["owner", "admin", "branch_manager"].includes(profile.role ?? "")) {
      return NextResponse.json(
        {
          ok: false,
          error: "Onay Merkezi için yetkiniz bulunmuyor.",
        },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const statusFilter = clean(url.searchParams.get("status"), 30) || "pending";
    const moduleFilter = clean(url.searchParams.get("module"), 50);
    const searchFilter = clean(url.searchParams.get("q"), 100).toLocaleLowerCase("tr-TR");

    const allowedStatuses = [
      "pending",
      "approved",
      "rejected",
      "cancelled",
      "all",
    ];

    const effectiveStatus = allowedStatuses.includes(statusFilter)
      ? statusFilter
      : "pending";

    /*
     * Merkezi talepler:
     * payment / enrollment / attendance / staff / system ve yeni modüller.
     */
    let centralQuery = supabase
      .from("approval_requests")
      .select("*")
      .eq("organization_id", profile.organization_id)
      .order("created_at", { ascending: false });

    if (effectiveStatus !== "all") {
      centralQuery = centralQuery.eq("status", effectiveStatus);
    }

    if (moduleFilter && moduleFilter !== "all") {
      centralQuery = centralQuery.eq("module", moduleFilter);
    }

    /*
     * Legacy öğrenci/ders tabloları şimdilik korunuyor.
     * Yeni modüller approval_requests'e yazılmalı.
     */
    let statusLegacyQuery = supabase
      .from("student_status_change_requests")
      .select("*")
      .eq("organization_id", profile.organization_id)
      .order("created_at", { ascending: false });

    let lessonLegacyQuery = supabase
      .from("lesson_adjustment_requests")
      .select("*")
      .eq("organization_id", profile.organization_id)
      .order("requested_at", { ascending: false });

    if (effectiveStatus !== "all") {
      statusLegacyQuery = statusLegacyQuery.eq("status", effectiveStatus);
      lessonLegacyQuery = lessonLegacyQuery.eq("status", effectiveStatus);
    }

    const [
      centralResult,
      statusRequestResult,
      lessonRequestResult,
    ] = await Promise.all([
      centralQuery,
      statusLegacyQuery,
      lessonLegacyQuery,
    ]);

    if (centralResult.error) {
      console.error(
        "central approval list error:",
        centralResult.error
      );

      return NextResponse.json(
        {
          ok: false,
          error: "Merkezi onay talepleri alınamadı.",
          details: centralResult.error.message,
        },
        { status: 500 }
      );
    }

    if (statusRequestResult.error) {
      console.error(
        "student status approval list error:",
        statusRequestResult.error
      );

      return NextResponse.json(
        {
          ok: false,
          error: "Öğrenci durum talepleri alınamadı.",
          details: statusRequestResult.error.message,
        },
        { status: 500 }
      );
    }

    if (lessonRequestResult.error) {
      console.error(
        "lesson approval list error:",
        lessonRequestResult.error
      );

      return NextResponse.json(
        {
          ok: false,
          error: "Ders işlem talepleri alınamadı.",
          details: lessonRequestResult.error.message,
        },
        { status: 500 }
      );
    }

    const centralRequests = centralResult.data ?? [];
    const statusRequests = statusRequestResult.data ?? [];
    const lessonRequests = lessonRequestResult.data ?? [];

    const studentIds = Array.from(
      new Set(
        [
          ...centralRequests.map((item) => item.student_id),
          ...statusRequests.map((item) => item.student_id),
          ...lessonRequests.map((item) => item.student_id),
        ].filter(
          (id): id is string =>
            typeof id === "string" && id.trim().length > 0
        )
      )
    );

    let students: StudentInfo[] = [];

    if (studentIds.length > 0) {
      const { data: studentData, error: studentError } = await supabase
        .from("students")
        .select(
          `
            id,
            first_name,
            last_name,
            phone,
            guardian_name,
            guardian_phone,
            emergency_contact_phone,
            branch_id
          `
        )
        .eq("organization_id", profile.organization_id)
        .in("id", studentIds);

      if (studentError) {
        console.error(
          "approval center students error:",
          studentError
        );

        return NextResponse.json(
          {
            ok: false,
            error: "Onay taleplerine ait öğrenci bilgileri alınamadı.",
            details: studentError.message,
          },
          { status: 500 }
        );
      }

      students = (studentData ?? []) as StudentInfo[];
    }

    const studentMap = new Map<string, StudentInfo>(
      students.map((student) => [student.id, student])
    );

    const centralItems: UnifiedApprovalRequest[] =
      centralRequests.map((item) => {
        const student =
          item.student_id
            ? studentMap.get(item.student_id) ?? null
            : null;

        const recipient = getRecipient(student);
        const oldValues = asObject(item.old_values);
        const newValues = asObject(item.new_values);

        return {
          id: item.id,
          source: "approval_request",
          category: centralCategory(item.module),
          module: item.module ?? null,
          priority: item.priority ?? "normal",
          request_type: item.request_type ?? "approval_request",
          request_label: centralRequestLabel(
            item.request_type ?? "",
            item.request_label
          ),
          student_id: item.student_id ?? null,
          branch_id: item.branch_id ?? student?.branch_id ?? null,
          group_id: item.group_id ?? null,
          entity_type: item.entity_type ?? null,
          entity_id: item.entity_id ?? null,
          lesson_count:
            typeof newValues.lesson_count === "number"
              ? newValues.lesson_count
              : null,
          reason: item.reason ?? null,
          description: item.description ?? null,
          old_status:
            typeof oldValues.status === "string"
              ? oldValues.status
              : null,
          new_status:
            typeof newValues.status === "string"
              ? newValues.status
              : null,
          requested_status:
            typeof newValues.status === "string"
              ? newValues.status
              : null,
          old_values: oldValues,
          new_values: newValues,
          metadata: asObject(item.metadata),
          status: item.status ?? "pending",
          approval_block_reason: item.status === "pending" && item.request_type === "enrollment_freeze"
            ? freezeApprovalBlock(asObject(item.new_values)) : null,
          requested_by: item.requested_by ?? null,
          requested_by_name: item.requested_by_name ?? null,
          requested_at:
            item.requested_at ??
            item.created_at ??
            null,
          created_at: item.created_at ?? null,
          reviewed_by: item.reviewed_by ?? null,
          reviewed_by_name: item.reviewed_by_name ?? null,
          reviewed_at: item.reviewed_at ?? null,
          review_note: item.review_note ?? null,
          staff_note: item.staff_note ?? null,
          applied_at: item.applied_at ?? null,
          student,
          recipient_phone: recipient.phone,
          recipient_type: recipient.type,
          suggested_message: item.request_type === "enrollment_freeze"
            ? enrollmentFreezeMessage(item.status, newValues)
            : buildSuggestedMessage({
            student,
            requestType: item.request_type ?? "approval_request",
            source: "approval_request",
            lessonCount:
              typeof newValues.lesson_count === "number"
                ? newValues.lesson_count
                : null,
            requestedStatus:
              typeof newValues.status === "string"
                ? newValues.status
                : null,
          }),
        };
      });

    const pendingActivations = statusRequests.filter(item =>
      item.status === "pending" && item.request_type === "activate" && studentMap.has(item.student_id)
    );
    const debts = new Map<string, number>();
    const branches = new Map<string, string>();
    const groups = new Map<string, string>();
    if (pendingActivations.length) {
      const branchIds = [...new Set(pendingActivations
        .map(item => item.branch_id ?? studentMap.get(item.student_id)?.branch_id).filter(Boolean))];
      const groupIds = [...new Set(pendingActivations.map(item => item.group_id).filter(Boolean))];
      const [branchResult, groupResult] = await Promise.all([
        branchIds.length ? supabase.from("branches").select("id,name")
          .eq("organization_id", profile.organization_id).in("id", branchIds) : null,
        groupIds.length ? supabase.from("training_groups").select("id,name")
          .eq("organization_id", profile.organization_id).in("id", groupIds) : null,
        ...(["owner", "admin"].includes(profile.role ?? "") ? pendingActivations.map(async item => {
          try {
            debts.set(item.id, await registrationPaymentDue(attendanceOperationsDb(), item.student_id));
          } catch (error) {
            console.error("Activation request payment balance lookup failed:", error);
          }
        }) : []),
      ]);
      branchResult?.data?.forEach(branch => branches.set(branch.id, branch.name));
      groupResult?.data?.forEach(group => groups.set(group.id, group.name));
    }

    const statusItems: UnifiedApprovalRequest[] =
      statusRequests.map((item) => {
        const student =
          item.student_id
            ? studentMap.get(item.student_id) ?? null
            : null;

        const recipient = getRecipient(student);

        const requestedStatus =
          item.requested_status ??
          item.new_status ??
          null;

        return {
          id: item.id,
          source: "student_status",
          category: "student",
          module: "student",
          priority: "normal",
          request_type:
            item.request_type ??
            "status_change",
          request_label: requestLabel(
            "student_status",
            item.request_type ?? "status_change",
            requestedStatus
          ),
          student_id: item.student_id ?? null,
          branch_id: item.branch_id ?? null,
          group_id: item.group_id ?? null,
          entity_type: "student",
          entity_id: item.student_id ?? null,
          lesson_count: null,
          reason: item.reason ?? null,
          description: item.description ?? null,
          old_status: item.old_status ?? null,
          new_status: item.new_status ?? null,
          requested_status: requestedStatus,
          old_values: {
            status: item.old_status ?? null,
          },
          new_values: {
            status: requestedStatus,
          },
          metadata: item.status === "pending" && item.request_type === "activate" ? {
            activation_debt: debts.get(item.id) ?? null,
            activation_branch: branches.get(item.branch_id ?? student?.branch_id) ?? null,
            activation_group: groups.get(item.group_id) ?? null,
          } : {},
          status: item.status ?? "pending",
          requested_by: item.requested_by ?? null,
          requested_at: item.requested_at ?? null,
          created_at: item.created_at ?? null,
          reviewed_by: item.reviewed_by ?? null,
          reviewed_at: item.reviewed_at ?? null,
          review_note: item.review_note ?? null,
          staff_note: item.staff_note ?? null,
          student,
          recipient_phone: recipient.phone,
          recipient_type: recipient.type,
          suggested_message: buildSuggestedMessage({
            student,
            requestType:
              item.request_type ??
              "status_change",
            source: "student_status",
            lessonCount: null,
            requestedStatus,
          }),
        };
      });

    const approvedIndividualIds=lessonRequests.filter(item=>item.request_type==="individual_compensation"&&item.status==="approved").map(item=>item.id);
    const datedPlans=approvedIndividualIds.length?await supabase.from("student_compensation_lessons").select("source_request_id").eq("organization_id",profile.organization_id).in("source_request_id",approvedIndividualIds):{data:[],error:null};
    const plannedRequestIds=new Set((datedPlans.data||[]).map(item=>item.source_request_id));
    const lessonItems: UnifiedApprovalRequest[] =
      lessonRequests.map((item) => {
        const student =
          item.student_id
            ? studentMap.get(item.student_id) ?? null
            : null;

        const recipient = getRecipient(student);

        return {
          id: item.id,
          source: "lesson_adjustment",
          category: "lesson",
          module: "lesson",
          priority: "normal",
          request_type:
            item.request_type ??
            "lesson_adjustment",
          request_label: requestLabel(
            "lesson_adjustment",
            item.request_type ??
              "lesson_adjustment"
          ),
          student_id: item.student_id ?? null,
          branch_id: item.branch_id ?? null,
          group_id: item.group_id ?? null,
          entity_type:
            item.student_id
              ? "student"
              : item.group_id
              ? "group"
              : "lesson",
          entity_id:
            item.student_id ??
            item.group_id ??
            item.id,
          lesson_count: item.lesson_count ?? null,
          reason: item.reason ?? null,
          description: item.description ?? null,
          old_status: null,
          new_status: null,
          requested_status: null,
          old_values: {},
          new_values: {
            lesson_count: item.lesson_count ?? null,
          },
          metadata: {dated_plan_status:item.request_type==="individual_compensation"&&item.status==="approved"?(datedPlans.error?"unavailable":plannedRequestIds.has(item.id)?"planned":"missing"):null},
          reviewed_by: item.cancelled_by ?? item.approved_by ?? null,
          reviewed_at: item.cancelled_at ?? item.approved_at ?? null,
          review_note: item.cancellation_note ?? null,
          staff_note: item.staff_note ?? null,
          status: item.status ?? "pending",
          requested_by: item.requested_by ?? null,
          requested_at: item.requested_at ?? null,
          created_at: item.created_at ?? null,
          student,
          recipient_phone: recipient.phone,
          recipient_type: recipient.type,
          suggested_message: buildSuggestedMessage({
            student,
            requestType:
              item.request_type ??
              "lesson_adjustment",
            source: "lesson_adjustment",
            lessonCount:
              item.lesson_count ??
              null,
            requestedStatus: null,
          }),
        };
      });

    let requests = [
      ...centralItems,
      ...statusItems,
      ...lessonItems,
    ].sort((a, b) => {
      const aDate = a.requested_at ?? a.created_at ?? "";
      const bDate = b.requested_at ?? b.created_at ?? "";

      const aTime = aDate ? new Date(aDate).getTime() : 0;
      const bTime = bDate ? new Date(bDate).getTime() : 0;

      return bTime - aTime;
    });

    if (searchFilter) {
      requests = requests.filter((item) => {
        const studentName = item.student
          ? `${item.student.first_name ?? ""} ${
              item.student.last_name ?? ""
            }`
              .trim()
              .toLocaleLowerCase("tr-TR")
          : "";

        const haystack = [
          item.request_label,
          item.request_type,
          item.reason,
          item.description,
          item.requested_by_name,
          item.module,
          item.entity_type,
          item.entity_id,
          studentName,
        ]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase("tr-TR");

        return haystack.includes(searchFilter);
      });
    }

    const whatsappRequests = new Map<string, (typeof requests)[number]>();
    for (const item of requests) {
      if (item.status !== "approved" || !item.student_id || !item.suggested_message || !canNotifyApproval(item)) continue;
      const id = whatsappInteractionId(profile.organization_id, item.student_id, `approval:${item.source}:${item.id}`);
      whatsappRequests.set(id, item);
    }
    const whatsappIds = [...whatsappRequests.keys()];
    for (let offset = 0; offset < whatsappIds.length; offset += 100) {
      const ids = whatsappIds.slice(offset, offset + 100);
      const { data, error } = await supabase.from("message_logs").select("id,status")
        .eq("organization_id", profile.organization_id).in("id", ids);
      const statuses = new Map(data?.map(row => [row.id, row.status]));
      for (const id of ids) {
        const item = whatsappRequests.get(id)!;
        const status = statuses.get(id);
        if (error) item.whatsapp_status = "unknown";
        else if (status === "sent" || status === "opened") item.whatsapp_status = status;
      }
    }

    const counts = {
      total: requests.length,
      finance: requests.filter((item) => item.category === "finance").length,
      student: requests.filter((item) => item.category === "student").length,
      enrollment: requests.filter((item) => item.category === "enrollment").length,
      lesson: requests.filter((item) => item.category === "lesson").length,
      attendance: requests.filter((item) => item.category === "attendance").length,
      staff: requests.filter((item) => item.category === "staff").length,
      system: requests.filter((item) => item.category === "system").length,
      pending: requests.filter((item) => item.status === "pending").length,
      approved: requests.filter((item) => item.status === "approved").length,
      rejected: requests.filter((item) => item.status === "rejected").length,
      cancelled: requests.filter((item) => item.status === "cancelled").length,
      critical: requests.filter(
        (item) => (item.priority ?? "").toLowerCase() === "critical"
      ).length,
    };

    return NextResponse.json({
      ok: true,
      filters: {
        status: effectiveStatus,
        module: moduleFilter || "all",
        q: searchFilter,
      },
      counts,
      students_found: students.length,
      requests,
    });
  } catch (error) {
    console.error(
      "approval-center GET error:",
      error
    );

    return NextResponse.json(
      {
        ok: false,
        error:
          "Onay Merkezi talepleri alınırken beklenmeyen bir hata oluştu.",
      },
      { status: 500 }
    );
  }
}
