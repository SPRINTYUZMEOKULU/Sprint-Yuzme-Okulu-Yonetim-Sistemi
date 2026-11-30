"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/profile";
import { attendanceOperationsDb, validUuid } from "@/lib/attendance/operations-db";
import { developmentReportBody } from "@/lib/attendance/development-report";
import { createNotification } from "@/lib/notifications/create-notification";
import { notifySharedNote } from "@/lib/guardian/note-sharing";
import { activeCoach, coachAttendance, reviewRoles, todayMonth, trackingPath, validMonth } from "./data";

function result(month: string, status: string): never {
  redirect(`${trackingPath}?${new URLSearchParams({ month, status })}`);
}

function revisionNumber(form: FormData) {
  const value = Number(form.get("revision"));
  return Number.isSafeInteger(value) && value > 0 && value < 2147483647 ? value : null;
}

type ReviewNotification = { id: string; revision: number; author_id: string };

async function notifyReview(org: string, actorId: string, month: string, review: ReviewNotification, returned: boolean) {
  const db = attendanceOperationsDb();
  let recipients = [review.author_id];
  if (!returned) {
    const result = await db.from("profiles").select("id").eq("organization_id", org)
      .eq("is_active", true).in("role", ["owner", "admin"]);
    if (result.error) throw result.error;
    recipients = result.data.map(({ id }) => id);
  }
  if (!recipients.length) return false;
  const notice = await createNotification({
    organizationId: org, createdBy: actorId, category: "approvals", recipientProfileIds: recipients,
    eventKey: returned ? "coach_review_returned" : "coach_review_submitted",
    dedupeKey: `coach-review:${review.id}:${review.revision}:${returned ? "returned" : "submitted"}`,
    sourceType: "coach_monthly_review", sourceId: review.id,
    title: returned ? "Aylık değerlendirmeniz düzeltmeye gönderildi" : "Aylık değerlendirme onay bekliyor",
    body: returned ? "İade gerekçesini Öğrenci Takibi ekranında görebilirsiniz." : "Aylık Değerlendirme Onayları ekranında raporu inceleyebilirsiniz.",
    targetPath: `${trackingPath}?month=${month}&review=${review.id}#review-${review.id}`, push: true,
  });
  return notice.ok && notice.recipientCount > 0;
}

export async function submitMonthlyReview(form: FormData) {
  const profile = await requireProfile([...reviewRoles]);
  const org = profile.organization_id;
  const month = form.get("month");
  const studentId = form.get("studentId");
  const body = developmentReportBody(Object.fromEntries(form));
  const revision = revisionNumber(form);
  if (!validMonth(month)) result(todayMonth(), "invalid");
  if (profile.base_role !== "coach" || !profile.is_active || !org || !validUuid(studentId) || !body) result(month, "invalid");

  const db = attendanceOperationsDb();
  const staff = await activeCoach(db, org, profile.id);
  if (!staff) result(month, "forbidden");
  const [attendance, student] = await Promise.all([
    coachAttendance(db, org, profile.id, staff.id, month).eq("student_id", studentId).eq("status", "present").limit(1),
    db.from("students").select("id").eq("organization_id", org).eq("id", studentId).eq("is_deleted", false).maybeSingle(),
  ]);
  if (attendance.error || student.error) result(month, "error");
  if (!student.data || !attendance.data.length) result(month, "forbidden");

  const reviews = () => db.from("coach_monthly_reviews");
  const saved = revision
    ? await reviews().update({ body, revision: revision + 1, return_reason: null, submitted_at: new Date().toISOString() })
        .eq("organization_id", org).eq("student_id", studentId).eq("author_id", profile.id).eq("review_month", `${month}-01`)
        .eq("revision", revision).is("approved_at", null).not("return_reason", "is", null)
        .select("id,revision,author_id").maybeSingle()
    : await reviews().upsert({ organization_id: org, student_id: studentId, author_id: profile.id, review_month: `${month}-01`, body },
        { onConflict: "organization_id,student_id,author_id,review_month", ignoreDuplicates: true })
        .select("id,revision,author_id").maybeSingle();
  if (saved.error) result(month, "error");

  // A retry of the same submission can recover an interrupted notification.
  const previous = saved.data ? null : await reviews().select("id,revision,author_id")
    .eq("organization_id", org).eq("student_id", studentId).eq("author_id", profile.id).eq("review_month", `${month}-01`)
    .eq("revision", revision ? revision + 1 : 1).eq("body", body).is("return_reason", null).is("approved_at", null).maybeSingle();
  const review = saved.data ?? previous?.data;
  if (!review) result(month, previous?.error ? "error" : "changed");
  const notified = await notifyReview(org, profile.id, month, review, false).catch(() => false);
  result(month, notified ? "submitted" : "submittedWithoutNotification");
}

export async function returnMonthlyReview(form: FormData) {
  const profile = await requireProfile(["owner", "admin"]);
  const org = profile.organization_id;
  const month = form.get("month");
  const id = form.get("reviewId");
  const revision = revisionNumber(form);
  const reason = String(form.get("reason") || "").trim();
  if (!validMonth(month)) result(todayMonth(), "invalid");
  if (!org || !profile.is_active || !["owner", "admin"].includes(profile.base_role) || !validUuid(id) || !revision ||
      !reason || reason.length > 600) result(month, "invalid");

  const db = attendanceOperationsDb();
  const reviewRow = () => db.from("coach_monthly_reviews");
  const updated = await reviewRow().update({ return_reason: reason }).eq("organization_id", org).eq("id", id)
    .eq("review_month", `${month}-01`).eq("revision", revision).is("approved_at", null).is("return_reason", null)
    .select("id,revision,author_id").maybeSingle();
  if (updated.error) result(month, "error");
  const previous = updated.data ? null : await reviewRow().select("id,revision,author_id")
    .eq("organization_id", org).eq("id", id).eq("review_month", `${month}-01`).eq("revision", revision)
    .eq("return_reason", reason).is("approved_at", null).maybeSingle();
  const review = updated.data ?? previous?.data;
  if (!review) result(month, previous?.error ? "error" : "changed");
  const notified = await notifyReview(org, profile.id, month, review, true).catch(() => false);
  result(month, notified ? "returned" : "returnedWithoutNotification");
}

export async function approveMonthlyReview(form: FormData) {
  const profile = await requireProfile(["owner", "admin"]);
  const org = profile.organization_id;
  const id = form.get("reviewId");
  const month = form.get("month");
  const revision = revisionNumber(form);
  if (!validMonth(month)) result(todayMonth(), "invalid");
  if (!org || !profile.is_active || !["owner", "admin"].includes(profile.base_role) || !validUuid(id) || !revision) result(month, "invalid");

  const db = attendanceOperationsDb();
  const { data: review, error } = await db.from("coach_monthly_reviews").select("student_id,body")
    .eq("organization_id", org).eq("id", id).eq("review_month", `${month}-01`).eq("revision", revision).maybeSingle();
  if (error || !review) result(month, error ? "error" : "changed");
  const approved = await db.rpc("approve_coach_monthly_review", {
    p_organization_id: org, p_review_id: id, p_approver_id: profile.id, p_revision: revision,
  });
  if (approved.error || !approved.data) result(month, approved.error ? "error" : "changed");

  for (const path of ["/veli-gelisim", "/veli-mesajlar", "/veli-paneli", `/ogrenciler/${review.student_id}`]) revalidatePath(path);
  try {
    await notifySharedNote(org, review.student_id, id, review.body, profile.id, { developmentReport: true });
  } catch (error) {
    console.error("Monthly review notification failed", error);
    result(month, "publishedWithoutNotification");
  }
  result(month, "published");
}
