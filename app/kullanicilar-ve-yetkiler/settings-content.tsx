import "./permissions.css";
import UstGezinme from "@/app/components/UstGezinme";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import YetkiPaneliClient from "./YetkiPaneliClient";
import PasswordWhatsAppBridge from "./password-whatsapp-bridge";



function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL bulunamadı.");
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY bulunamadı. Vercel Environment Variables bölümüne eklenmelidir.");
  return createAdminClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export default async function PermissionsSettingsContent({ embedded = false, initialProfileId }: { embedded?: boolean; initialProfileId?: string } = {}) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return <main style={{ padding: 40 }}>Giriş yapmanız gerekiyor.</main>;

  const { data: currentProfile, error: currentProfileError } = await supabase
    .from("profiles")
    .select("id, organization_id, role, is_active")
    .eq("id", user.id)
    .single();

  if (currentProfileError || !currentProfile || !currentProfile.is_active || !["owner", "admin"].includes(String(currentProfile.role)) || !currentProfile.organization_id) {
    return <>{!embedded ? <UstGezinme /> : null}<main style={{ padding: 40 }}>Bu bölüme erişim yetkiniz bulunmuyor.</main></>;
  }

  const organizationId = currentProfile.organization_id;
  const admin = getAdminClient();

  if(currentProfile.role!=="owner"){
    const {data:s}=await admin.from("staff").select("id,is_super_user").eq("auth_user_id",user.id).eq("organization_id",organizationId).eq("is_active",true).eq("login_enabled",true).is("account_archived_at",null).maybeSingle();
    const needed=["permissions.view","accounts.view","staff.view"];
    const {data:grants}=s&&!s.is_super_user?await admin.from("staff_permissions").select("permission_key").eq("staff_id",s.id).eq("organization_id",organizationId).eq("is_allowed",true).in("permission_key",needed):{data:[]};
    if(!s||(!s.is_super_user&&!needed.every(k=>grants?.some(row=>row.permission_key===k))))return <>{!embedded&&<UstGezinme/>}<main style={{padding:32}}>Personel, giriş hesapları ve yetkileri görüntüleme izinleri birlikte gereklidir.</main></>;
  }
  const [profilesResult, staffResult, branchesResult, permissionDefinitionsResult, staffBranchesResult, staffPermissionsResult, auditLogsResult] = await Promise.all([
    admin.from("profiles").select("id, full_name, email, phone, role, is_active, last_sign_in_at").eq("organization_id", organizationId).order("full_name"),
    admin.from("staff").select("id, auth_user_id, account_archived_at, login_enabled, is_super_user, must_change_password, all_branches").eq("organization_id", organizationId),
    admin.from("branches").select("id, name, short_name").eq("organization_id", organizationId).eq("is_active", true).order("name"),
    admin.from("permission_definitions").select("permission_key, module_key, label, description, sort_order").eq("is_active", true).order("sort_order"),
    admin.from("staff_branches").select("staff_id, branch_id").eq("organization_id", organizationId),
    admin.from("staff_permissions").select("staff_id, permission_key, is_allowed").eq("organization_id", organizationId),
    admin.from("audit_logs").select("id, actor_profile_id, actor_staff_id, module_key, action_key, action_label, entity_id, description, success, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(500),
  ]);

  const error = profilesResult.error || staffResult.error || branchesResult.error || permissionDefinitionsResult.error || staffBranchesResult.error || staffPermissionsResult.error || auditLogsResult.error;
  if (error) return <>{!embedded ? <UstGezinme /> : null}<main style={{ padding: 40 }}><h1>Kullanıcılar ve Yetkiler</h1><p style={{ color: "#b91c1c" }}>Veriler yüklenemedi: {error.message}</p></main></>;

  const profiles = profilesResult.data ?? [];

  return <>
    {!embedded ? <UstGezinme /> : null}
    <main data-permission-admin-panel="" className="permissionsPage" style={{ minHeight: "100vh", background: "#f4f7fb", padding: 28, color: "#13233f", fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <div style={{ maxWidth: 1580, margin: "0 auto" }}>
        <header className="permissionsPageHeading" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 18, flexWrap: "wrap", marginBottom: 18 }}>
          <div>
            <div style={{ color: "#1769e8", fontSize: 11, fontWeight: 900, letterSpacing: 1.2 }}>SPRİNT YÜZME OKULU · SPRINTOS</div>
            <h1 style={{ margin: "6px 0 0", color: "#0f172a", fontSize: 30, lineHeight: 1.1 }}>Kullanıcı ve Yetki Merkezi</h1>
            <p style={{ margin: "7px 0 0", color: "#64748b", fontSize: 13 }}>Personel ve portal hesaplarını, şube erişimlerini ve güvenliği tek merkezden yönetin.</p>
          </div>
        </header>
        <YetkiPaneliClient viewerId={currentProfile.id} owner={currentProfile.role==="owner"} key={initialProfileId} initialProfileId={initialProfileId} profiles={profiles} staffRows={staffResult.data ?? []} branches={branchesResult.data ?? []} permissionDefinitions={permissionDefinitionsResult.data ?? []} staffBranches={staffBranchesResult.data ?? []} staffPermissions={staffPermissionsResult.data ?? []} auditLogs={auditLogsResult.data ?? []} />
        <PasswordWhatsAppBridge profiles={profiles.map((profile) => ({ id: profile.id, full_name: profile.full_name, phone: profile.phone }))} />
      </div>
    </main>
  </>;
}
