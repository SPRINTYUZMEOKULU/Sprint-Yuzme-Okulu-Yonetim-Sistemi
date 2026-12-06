import "server-only";
import { getPermissionSnapshot } from "@/lib/auth/permissions";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";

export async function assistantModuleAllowed(userId: string, organizationId: string, role: string, moduleKey: string) {
  const snapshot = await getPermissionSnapshot({ userId, organizationId, baseRole: role });
  if (snapshot.isSuperUser) return true;
  const keys = Object.keys(snapshot.permissions).filter(key => snapshot.permissions[key]);
  if (!keys.length) return false;
  const { data, error } = await attendanceOperationsDb().from("permission_definitions").select("permission_key")
    .eq("module_key", moduleKey).eq("is_active", true).in("permission_key", keys).limit(1);
  return !error && Boolean(data?.length);
}
