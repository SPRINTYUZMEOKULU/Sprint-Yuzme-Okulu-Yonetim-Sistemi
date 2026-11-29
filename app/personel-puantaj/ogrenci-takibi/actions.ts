"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/profile";
import { attendanceOperationsDb, validUuid } from "@/lib/attendance/operations-db";
import { developmentReportBody } from "@/lib/attendance/development-report";
import { notifySharedNote } from "@/lib/guardian/note-sharing";
import { activeCoach, coachAttendance, reviewRoles, todayMonth, trackingPath, validMonth } from "./data";

function result(month: string, status: string): never {
  redirect(`${trackingPath}?${new URLSearchParams({ month, status })}`);
}

export async function submitMonthlyReview(form: FormData) {
  const profile = await requireProfile([...reviewRoles]);
  const org = profile.organization_id;
  const month = form.get("month");
  const studentId = form.get("studentId");
  const body = developmentReportBody(Object.fromEntries(form));
  if (!validMonth(month)) result(todayMonth(), "invalid");
  if (profile.base_role !== "coach" || !profile.is_active || !org || !validUuid(studentId) || !body) result(month, "invalid");

  let saved = false;
  try {
    const db = attendanceOperationsDb();
    const staff = await activeCoach(db, org, profile.id);
    if (staff) {
      const [attendance, student] = await Promise.all([
        coachAttendance(db, org, profile.id, staff.id, month).eq("student_id", studentId).eq("status", "present").limit(1),
        db.from("students").select("id").eq("organization_id", org).eq("id", studentId).eq("is_deleted", false).maybeSingle(),
      ]);
      if (attendance.error || student.error) throw attendance.error || student.error;
      if (student.data && attendance.data.length) {
        const { error } = await db.from("coach_monthly_reviews").upsert({
          organization_id: org, student_id: studentId, author_id: profile.id, review_month: `${month}-01`, body,
        }, { onConflict: "organization_id,student_id,author_id,review_month", ignoreDuplicates: true });
        if (error) throw error;
        saved = true;
      }
    }
  } catch (error) {
    console.error("Monthly review submission failed", error);
    result(month, "error");
  }
  result(month, saved ? "submitted" : "forbidden");
}

export async function approveMonthlyReview(form: FormData) {
  const profile = await requireProfile(["owner", "admin"]);
  const org = profile.organization_id;
  const id = form.get("reviewId");
  const month = form.get("month");
  if (!validMonth(month)) result(todayMonth(), "invalid");
  if (!org || !profile.is_active || !["owner", "admin"].includes(profile.base_role) || !validUuid(id)) result(month, "invalid");

  const db = attendanceOperationsDb();
  const { data: review, error } = await db.from("coach_monthly_reviews").select("student_id,body")
    .eq("organization_id", org).eq("id", id).eq("review_month", `${month}-01`).maybeSingle();
  if (error || !review) result(month, "error");
  const approved = await db.rpc("approve_coach_monthly_review", {
    p_organization_id: org, p_review_id: id, p_approver_id: profile.id,
  });
  if (approved.error || !approved.data) result(month, "error");

  for (const path of ["/veli-gelisim", "/veli-mesajlar", "/veli-paneli", `/ogrenciler/${review.student_id}`]) revalidatePath(path);
  try {
    await notifySharedNote(org, review.student_id, id, review.body, profile.id, { developmentReport: true });
  } catch (error) {
    console.error("Monthly review notification failed", error);
    result(month, "publishedWithoutNotification");
  }
  result(month, "published");
}
