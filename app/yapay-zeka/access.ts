import { createClient } from "@/lib/supabase/server";

export async function assistantAccess() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return null;

  const { data: profile } = await db.from("profiles")
    .select("role,is_active,organization_id")
    .eq("id", user.id).maybeSingle();
  if (!profile?.is_active || !profile.organization_id) return null;
  if (profile.role === "owner" || profile.role === "guardian") return { db, profile, userId: user.id };
  if (!["admin", "branch_manager", "registration_staff", "accounting", "coach"].includes(profile.role)) return null;

  const { data: staff } = await db.from("staff").select("id,is_active,login_enabled")
    .eq("organization_id", profile.organization_id).eq("auth_user_id", user.id).maybeSingle();
  return staff?.is_active && staff.login_enabled ? { db, profile, userId: user.id } : null;
}
