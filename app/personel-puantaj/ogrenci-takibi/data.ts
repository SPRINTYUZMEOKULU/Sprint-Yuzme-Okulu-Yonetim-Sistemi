import "server-only";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";
import { sessionClock } from "@/lib/personnel/sessions";

export const trackingPath = "/personel-puantaj/ogrenci-takibi";
export const reviewRoles = ["owner", "admin", "coach"] as const;

export function todayMonth() {
  return sessionClock().date.slice(0, 7);
}

export function validMonth(input: unknown): input is string {
  return typeof input === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(input) && input <= todayMonth();
}

export function monthRange(month: string) {
  const start = `${month}-01`;
  const next = new Date(`${start}T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { start, end: next.toISOString().slice(0, 10) };
}

type DB = ReturnType<typeof attendanceOperationsDb>;

export async function activeCoach(db: DB, org: string, profileId: string) {
  const { data, error } = await db.from("staff").select("id").eq("organization_id", org)
    .eq("auth_user_id", profileId).eq("is_active", true).eq("login_enabled", true).maybeSingle();
  if (error) throw error;
  return data;
}

export function coachAttendance(db: DB, org: string, profileId: string, staffId: string, month: string) {
  const { start, end } = monthRange(month);
  return db.from("attendance_records").select("id,student_id,schedule_id,lesson_date,status")
    .eq("organization_id", org).gte("lesson_date", start).lt("lesson_date", end)
    .or(`coach_id.in.(${profileId},${staffId}),recorded_by.eq.${profileId}`);
}

export async function listCoachAttendance(db: DB, org: string, profileId: string, staffId: string, month: string) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await coachAttendance(db, org, profileId, staffId, month)
      .order("lesson_date", { ascending: false }).order("id").range(offset, offset + 499);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

export const attendanceStatusLabels: Record<string, string> = {
  present: "Geldi", absent: "Gelmedi", excused: "İzinli", follow_up: "Takip",
};
