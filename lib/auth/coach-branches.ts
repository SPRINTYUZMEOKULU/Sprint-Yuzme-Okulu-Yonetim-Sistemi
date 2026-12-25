import "server-only";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";

// null means unrestricted within the current organization. Missing staff never grants access.
export async function coachBranches(profile: { id: string; base_role: string; is_super_user?: boolean | null }, org: string): Promise<Set<string> | null> {
  if (profile.base_role !== "coach" || profile.is_super_user) return null;
  if (!org) return new Set();
  const db = attendanceOperationsDb();
  const staff = await db.from("staff").select("id,all_branches").eq("organization_id", org)
    .eq("auth_user_id", profile.id).eq("is_active", true).eq("login_enabled", true).maybeSingle();
  if (staff.error || !staff.data) return new Set();
  if (staff.data.all_branches === true) return null;
  const links = await db.from("staff_branches").select("branch_id")
    .eq("organization_id", org).eq("staff_id", staff.data.id);
  return new Set<string>((links.data ?? []).map(row => row.branch_id).filter(Boolean));
}
