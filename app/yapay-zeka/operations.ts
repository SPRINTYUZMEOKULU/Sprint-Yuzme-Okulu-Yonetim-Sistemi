"use server";

import { requireProfile } from "@/lib/auth/profile";
import { assistantAccess } from "./access";
import { assistantModuleAllowed } from "./module-access";
import { createStudentPayment } from "@/app/odemeler/actions";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const paymentRoles = ["owner", "admin", "branch_manager", "registration_staff", "accounting"];
const registrationRoles = ["owner", "admin", "branch_manager", "registration_staff"];
const paymentMethods = ["cash", "card", "bank_transfer", "eft", "other"] as const;
type PaymentMethod = typeof paymentMethods[number];

export async function assistantEnrollments(studentId: string, purpose: "payment" | "freeze" = "payment") {
  const access = await assistantAccess();
  if (!access || !paymentRoles.includes(access.profile.role) || !uuid.test(studentId)) return { error: "Kayıt dönemlerini görüntüleme yetkiniz yok." };
  if ((purpose === "freeze" && !registrationRoles.includes(access.profile.role)) ||
      !(await assistantModuleAllowed(access.userId, access.profile.organization_id, access.profile.role, purpose === "freeze" ? "students" : "finance"))) {
    return { error: "Bu işlem için modül erişim yetkiniz yok." };
  }
  await requireProfile();
  const { data, error } = await access.db.from("student_enrollments").select("id,status,start_date,planned_end_date")
    .eq("organization_id", access.profile.organization_id).eq("student_id", studentId)
    .in("status", ["active", "scheduled"]).order("start_date", { ascending: false });
  return error ? { error: "Kayıt dönemleri yüklenemedi." } : { periods: data };
}

export async function assistantRegistrations(todayOnly = false) {
  const access = await assistantAccess();
  if (!access || !registrationRoles.includes(access.profile.role) || !(await assistantModuleAllowed(access.userId, access.profile.organization_id, access.profile.role, "preregistration"))) return { error: "Ön kayıtları görüntüleme yetkiniz yok." };
  let query = access.db.from("students").select("id,first_name,last_name,created_at")
    .eq("organization_id", access.profile.organization_id).eq("is_deleted", false)
    .eq("status", "pre_registration");
  if (todayOnly === true) {
    const date = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
    const start = Date.parse(date+"T00:00:00+03:00");
    query = query.gte("created_at", new Date(start).toISOString()).lt("created_at", new Date(start+86400000).toISOString());
  }
  const { data, error } = await query.order("created_at", { ascending: false }).order("id").limit(8);
  return error ? { error: "Ön kayıtlar yüklenemedi." } : { registrations: data };
}

export async function saveAssistantPayment(input: {
  studentId: string; enrollmentId: string; amount: number; paymentMethod: PaymentMethod; requestId: string;
}) {
  const access = await assistantAccess();
  if (!access || !paymentRoles.includes(access.profile.role) || !(await assistantModuleAllowed(access.userId, access.profile.organization_id, access.profile.role, "finance"))) return { ok: false, message: "Ödeme kaydetme yetkiniz yok." };
  if (!uuid.test(input?.studentId) || !uuid.test(input.enrollmentId) || !uuid.test(input.requestId) ||
      !paymentMethods.includes(input.paymentMethod) || typeof input.amount !== "number" || !Number.isFinite(input.amount) || input.amount < 0.01) {
    return { ok: false, message: "Kursiyeri, kayıt dönemini, tutarı ve ödeme yöntemini kontrol edin." };
  }
  return createStudentPayment(input);
}
