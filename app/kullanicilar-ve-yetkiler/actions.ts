"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

const PAGE_PATH = "/kullanicilar-ve-yetkiler";

const ALLOWED_ROLES = [
  "owner",
  "admin",
  "branch_manager",
  "registration_staff",
  "accounting",
  "coach",
  "guardian",
] as const;

export type UserRole = (typeof ALLOWED_ROLES)[number];

export type ActionResult = {
  ok: boolean;
  message: string;
  queued?: boolean;
};

export type CreateStaffInput = {
  fullName: string;
  email?: string;
  phone?: string;
  password: string;
  role: Exclude<UserRole, "owner">;
  branchIds: string[];
  allBranches: boolean;
  permissionKeys: string[];
};

export type UpdateStaffInput = {
  profileId: string;
  fullName: string;
  email?: string;
  phone?: string;
  role: Exclude<UserRole, "owner">;
};

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("90") && digits.length === 12) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `+90${digits.slice(1)}`;
  if (digits.length === 10) return `+90${digits}`;
  return `+${digits}`;
}

function isAllowedRole(value: string): value is UserRole {
  return ALLOWED_ROLES.includes(value as UserRole);
}

function roleLabel(role: string) {
  const map: Record<string, string> = {
    owner: "Sistem Sahibi",
    admin: "Yönetici",
    branch_manager: "Şube Yöneticisi",
    registration_staff: "Kayıt Personeli",
    accounting: "Muhasebe",
    coach: "Eğitmen",
    guardian: "Veli",
  };
  return map[role] ?? role;
}

function splitName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: "Personel", lastName: "-" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "-" };
  return {
    firstName: parts.slice(0, -1).join(" "),
    lastName: parts[parts.length - 1],
  };
}

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL bulunamadı.");
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY bulunamadı. Vercel Environment Variables bölümüne eklenmelidir."
    );
  }

  return createAdminClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function getManager(...required:string[]) {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) throw new Error("Bu işlem için giriş yapmalısınız.");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, organization_id, role, is_active, full_name, email")
    .eq("id", user.id)
    .single();

  if (error || !profile) throw new Error("Yönetici profili bulunamadı.");
  if (!profile.is_active) throw new Error("Hesabınız pasif durumda.");
  if (!["owner", "admin"].includes(String(profile.role))) {
    throw new Error("Bu işlem için yönetici yetkisi gerekiyor.");
  }
  if (!profile.organization_id) throw new Error("Organizasyon bilgisi bulunamadı.");

  if(profile.role!=="owner"){
    const db=getAdminClient();
    const {data:staff,error:se}=await db.from("staff").select("id,is_super_user").eq("auth_user_id",user.id).eq("organization_id",profile.organization_id).eq("is_active",true).eq("login_enabled",true).is("account_archived_at",null).single();
    if(se||!staff)throw new Error("Personel erişimi kapalı.");
    if(!staff.is_super_user){
      const needed=["permissions.view","accounts.view","staff.view",...required];
      const {data:rows,error:pe}=await db.from("staff_permissions").select("permission_key").eq("organization_id",profile.organization_id).eq("staff_id",staff.id).eq("is_allowed",true).in("permission_key",needed);
      const grants=new Set((rows??[]).map(p=>p.permission_key));
      if(pe||!needed.every(k=>grants.has(k))) throw new Error("Bu işlem için yetkiniz bulunmuyor.");
    }
  }
  return { user, profile };
}

async function checkReview(manager:Awaited<ReturnType<typeof getManager>>,target:string,op:string,payload:Record<string,unknown>={}):Promise<ActionResult|null>{
  if(manager.profile.role==="owner")return null;
  const {error,data}=await getAdminClient().rpc("sprint_staff_review_action_v1",{actor_id:manager.user.id,target_id:target,operation:op,payload,request_id_in:null,decision:null,note:null});
  if(error)throw new Error(error.message.includes("already_pending")?"Bu personel için bekleyen bir talep var. Onay Merkezi’ni kontrol edin.":"Bu personel işlemini yapmaya yetkiniz yok veya talep oluşturulamadı.");
  if(data==="direct")return null;
  if(data!=="pending")throw new Error("Onay durumu doğrulanamadı.");
  revalidatePath("/onay-merkezi");
  return {ok:true,queued:true,message:"Sistem sahibinin onayına gönderildi. Henüz uygulanmadı."};
}

async function getProfile(profileId: string, organizationId: string) {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("id, organization_id, branch_id, full_name, email, phone, role, is_active")
    .eq("id", profileId)
    .eq("organization_id", organizationId)
    .single();

  if (error || !data) {
    throw new Error("Kullanıcı bulunamadı veya bu organizasyona ait değil.");
  }
  if(data.role==="guardian")throw new Error("Veli ve kursiyer portal işlemlerini Veli Merkezi üzerinden yapın.");
  return data;
}

async function getStaff(profileId: string, organizationId: string) {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from("staff")
    .select(
      "id, organization_id, auth_user_id, first_name, last_name, phone, email, title, staff_type, is_active, login_enabled, is_super_user, must_change_password, all_branches"
    )
    .eq("organization_id", organizationId)
    .eq("auth_user_id", profileId)
    .maybeSingle();

  if (error) throw new Error(`Personel kaydı okunamadı: ${error.message}`);
  return data;
}

async function ensureStaff(profileId: string, organizationId: string) {
  const profile = await getProfile(profileId, organizationId);
  const existing = await getStaff(profileId, organizationId);
  if (existing) return existing;

  const admin = getAdminClient();
  const { firstName, lastName } = splitName(
    profile.full_name || profile.email || "Personel"
  );

  const { data, error } = await admin
    .from("staff")
    .insert({
      organization_id: organizationId,
      auth_user_id: profileId,
      first_name: firstName,
      last_name: lastName,
      phone: profile.phone || null,
      email: profile.email || null,
      title: roleLabel(String(profile.role)),
      staff_type: String(profile.role || "coach"),
      is_active: Boolean(profile.is_active),
      login_enabled: true,
      is_super_user: profile.role === "owner",
      must_change_password: false,
      all_branches: profile.role === "owner",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `Personel kaydı oluşturulamadı: ${error?.message ?? "Bilinmeyen hata"}`
    );
  }
  return data;
}

async function actorStaffId(
  manager: Awaited<ReturnType<typeof getManager>>
) {
  const staff = await ensureStaff(
    manager.profile.id,
    manager.profile.organization_id
  );
  return staff.id;
}

async function writeAudit(params: {
  organizationId: string;
  actorProfileId: string;
  actorStaffId?: string | null;
  moduleKey: string;
  actionKey: string;
  actionLabel: string;
  entityType?: string | null;
  entityId?: string | null;
  description?: string | null;
  metadata?: Record<string, unknown>;
  success?: boolean;
}) {
  const admin = getAdminClient();
  const { error } = await admin.from("audit_logs").insert({
    organization_id: params.organizationId,
    actor_profile_id: params.actorProfileId,
    actor_staff_id: params.actorStaffId ?? null,
    module_key: params.moduleKey,
    action_key: params.actionKey,
    action_label: params.actionLabel,
    entity_type: params.entityType ?? null,
    entity_id: params.entityId ?? null,
    description: params.description ?? null,
    success: params.success ?? true,
    request_path: PAGE_PATH,
    metadata: params.metadata ?? {},
  });

  if (error) console.error("audit_logs insert error:", error.message);
}

async function validateBranches(organizationId: string, branchIds: string[]) {
  if (!branchIds.length) return;

  const admin = getAdminClient();
  const uniqueIds = [...new Set(branchIds)];
  const { data, error } = await admin
    .from("branches")
    .select("id")
    .eq("organization_id", organizationId)
    .in("id", uniqueIds);

  if (error) throw new Error(`Şubeler kontrol edilemedi: ${error.message}`);
  if ((data ?? []).length !== uniqueIds.length) {
    throw new Error("Seçilen şubelerden biri bu organizasyona ait değil.");
  }
}

async function getAllActiveBranchIds(organizationId: string) {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from("branches")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("is_active", true);

  if (error) throw new Error(`Şubeler alınamadı: ${error.message}`);
  return (data ?? []).map((row) => String(row.id));
}

async function validatePermissions(permissionKeys: string[]) {
  if (!permissionKeys.length) return;

  const admin = getAdminClient();
  const uniqueKeys = [...new Set(permissionKeys)];
  const { data, error } = await admin
    .from("permission_definitions")
    .select("permission_key")
    .eq("is_active", true)
    .in("permission_key", uniqueKeys);

  if (error) throw new Error(`Yetkiler kontrol edilemedi: ${error.message}`);
  if ((data ?? []).length !== uniqueKeys.length) {
    throw new Error("Seçilen yetkilerden biri geçersiz.");
  }
}

function success(message: string): ActionResult {
  return { ok: true, message };
}

function failure(error: unknown): ActionResult {
  const message =
    error instanceof Error ? error.message : "İşlem sırasında beklenmeyen bir hata oluştu.";
  return { ok: false, message };
}

export async function createStaffAction(
  input: CreateStaffInput
): Promise<ActionResult> {
  try {
    const manager = await getManager("staff.create","accounts.create");
    const admin = getAdminClient();

    const fullName = clean(input.fullName);
    const email = normalizeEmail(clean(input.email));
    const phone = normalizePhone(clean(input.phone));
    const password = clean(input.password);
    const role = clean(input.role);

    if (!fullName) throw new Error("Ad soyad zorunludur.");
    if (!email && !phone) throw new Error("Telefon veya e-posta zorunludur.");
    if (password.length < 8) throw new Error("Şifre en az 8 karakter olmalıdır.");
    if(role==="guardian")throw new Error("Veli ve kursiyer portal hesabını Veli Merkezi üzerinden oluşturun veya düzenleyin.");
    if (!isAllowedRole(role) || role === "owner") throw new Error("Geçersiz rol.");

    let branchIds = [...new Set(input.branchIds ?? [])];
    if (input.allBranches) {
      branchIds = await getAllActiveBranchIds(manager.profile.organization_id);
    }

    const permissionKeys = [...new Set(input.permissionKeys ?? [])];
    if(permissionKeys.some(k=>["attendance.take","attendance.edit"].includes(k))&&!permissionKeys.includes("attendance.view")) throw new Error("Yoklama işlemleri için görüntüleme iznini seçin.");
    if(manager.profile.role!=="owner" && (role==="admin" || permissionKeys.some(k=>/^(accounts|permissions|system|staff)\./.test(k)))) throw new Error("Bu seçim için sistem sahibi gerekiyor.");

    await validateBranches(manager.profile.organization_id, branchIds);
    await validatePermissions(permissionKeys);

    const payload: {
      email?: string;
      phone?: string;
      password: string;
      email_confirm?: boolean;
      phone_confirm?: boolean;
      user_metadata: Record<string, string>;
    } = {
      password,
      user_metadata: {
        full_name: fullName,
        role,
        organization_id: String(manager.profile.organization_id),
      },
    };

    if (email) {
      payload.email = email;
      payload.email_confirm = true;
    }
    if (phone) {
      payload.phone = phone;
      payload.phone_confirm = true;
    }

    const { data: created, error: createError } =
      await admin.auth.admin.createUser(payload);

    if (createError || !created.user) {
      throw new Error(
        `Kullanıcı oluşturulamadı: ${createError?.message ?? "Bilinmeyen hata"}`
      );
    }

    const profileId = created.user.id;
    let createdStaffId: string | null = null;

    try {
      const { error: profileError } = await admin.from("profiles").upsert(
        {
          id: profileId,
          organization_id: manager.profile.organization_id,
          branch_id: branchIds[0] ?? null,
          full_name: fullName,
          email: email || null,
          phone: phone || null,
          role,
          is_active: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      if (profileError) throw new Error(`Profil kaydedilemedi: ${profileError.message}`);

      const { firstName, lastName } = splitName(fullName);
      const superUser = permissionKeys.includes("system.superuser");

      const { data: staffRow, error: staffError } = await admin
        .from("staff")
        .insert({
          organization_id: manager.profile.organization_id,
          auth_user_id: profileId,
          first_name: firstName,
          last_name: lastName,
          phone: phone || null,
          email: email || null,
          title: roleLabel(role),
          staff_type: role,
          is_active: true,
          login_enabled: true,
          is_super_user: superUser,
          must_change_password: true,
          all_branches: Boolean(input.allBranches),
        })
        .select("id")
        .single();

      if (staffError || !staffRow) {
        throw new Error(
          `Personel kaydı oluşturulamadı: ${staffError?.message ?? "Bilinmeyen hata"}`
        );
      }

      createdStaffId = staffRow.id;

      if (branchIds.length) {
        const { error } = await admin.from("staff_branches").insert(
          branchIds.map((branchId) => ({
            organization_id: manager.profile.organization_id,
            staff_id: staffRow.id,
            branch_id: branchId,
          }))
        );
        if (error) throw new Error(`Şubeler kaydedilemedi: ${error.message}`);
      }

      if (permissionKeys.length) {
        const { error } = await admin.from("staff_permissions").insert(
          permissionKeys.map((permissionKey) => ({
            organization_id: manager.profile.organization_id,
            staff_id: staffRow.id,
            permission_key: permissionKey,
            is_allowed: true,
          }))
        );
        if (error) throw new Error(`Yetkiler kaydedilemedi: ${error.message}`);
      }

      await writeAudit({
        organizationId: manager.profile.organization_id,
        actorProfileId: manager.profile.id,
        actorStaffId: await actorStaffId(manager),
        moduleKey: "staff",
        actionKey: "staff.create",
        actionLabel: "Personel oluşturuldu",
        entityType: "profile",
        entityId: profileId,
        description: `${fullName} için ${roleLabel(role)} hesabı oluşturuldu.`,
        metadata: {
          branch_count: branchIds.length,
          permission_count: permissionKeys.length,
        },
      });
    } catch (error) {
      if (createdStaffId) {
        await admin.from("staff").delete().eq("id", createdStaffId);
      }
      await admin.auth.admin.deleteUser(profileId);
      throw error;
    }

    revalidatePath(PAGE_PATH);
    return success("Personel hesabı başarıyla oluşturuldu.");
  } catch (error) {
    return failure(error);
  }
}

export async function updateStaffProfileAction(
  input: UpdateStaffInput
): Promise<ActionResult> {
  try {
    const manager = await getManager("staff.edit");
    const admin = getAdminClient();

    const profileId = clean(input.profileId);
    const fullName = clean(input.fullName);
    const email = normalizeEmail(clean(input.email));
    const phone = normalizePhone(clean(input.phone));
    const role = clean(input.role);

    const target = await getProfile(profileId, manager.profile.organization_id);

    if (target.role === "owner") throw new Error("Sistem Sahibi hesabı değiştirilemez.");
    if (!fullName) throw new Error("Ad soyad zorunludur.");
    if (!email && !phone) throw new Error("Telefon veya e-posta zorunludur.");
    if(role==="guardian")throw new Error("Veli ve kursiyer portal hesabını Veli Merkezi üzerinden oluşturun veya düzenleyin.");
    if (!isAllowedRole(role) || role === "owner") throw new Error("Geçersiz rol.");

    const oldStaff=await getStaff(profileId,manager.profile.organization_id);
    if(target.id===manager.user.id||manager.profile.role!=="owner"&&(target.role==="admin"||role==="admin"||oldStaff?.is_super_user))throw new Error("Bu hesabın bilgileri burada değiştirilemez.");
    if(role!==target.role&&manager.profile.role!=="owner"){
      if(fullName!==clean(target.full_name)||email!==normalizeEmail(clean(target.email))||phone!==normalizePhone(clean(target.phone)))throw new Error("İletişim bilgilerini rol değişikliğinden ayrı kaydedin.");
      const pending=await checkReview(manager,profileId,"role",{role});if(pending)return pending;
    }
    const attrs: {
      email?: string;
      phone?: string;
      user_metadata: Record<string, string>;
    } = {
      user_metadata: {
        full_name: fullName,
        role,
        organization_id: String(manager.profile.organization_id),
      },
    };

    if (email) attrs.email = email;
    if (phone) attrs.phone = phone;

    const { error: authError } =
      await admin.auth.admin.updateUserById(profileId, attrs);
    if (authError) {
      throw new Error(`Giriş hesabı güncellenemedi: ${authError.message}`);
    }

    const { error: profileError } = await admin
      .from("profiles")
      .update({
        full_name: fullName,
        email: email || null,
        phone: phone || null,
        role,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profileId)
      .eq("organization_id", manager.profile.organization_id);

    if (profileError) throw new Error(`Profil güncellenemedi: ${profileError.message}`);

    const staff = await ensureStaff(profileId, manager.profile.organization_id);
    const { firstName, lastName } = splitName(fullName);

    const { error: staffError } = await admin
      .from("staff")
      .update({
        first_name: firstName,
        last_name: lastName,
        phone: phone || null,
        email: email || null,
        title: roleLabel(role),
        staff_type: role,
        updated_at: new Date().toISOString(),
      })
      .eq("id", staff.id);

    if (staffError) throw new Error(`Personel güncellenemedi: ${staffError.message}`);

    await writeAudit({
      organizationId: manager.profile.organization_id,
      actorProfileId: manager.profile.id,
      actorStaffId: await actorStaffId(manager),
      moduleKey: "staff",
      actionKey: "staff.profile.update",
      actionLabel: "Personel bilgileri güncellendi",
      entityType: "profile",
      entityId: profileId,
      description: `${fullName} personel bilgileri güncellendi.`,
    });

    revalidatePath(PAGE_PATH);
    return success("Personel bilgileri kaydedildi.");
  } catch (error) {
    return failure(error);
  }
}

async function changeState(profileId:string,op:"activate"|"deactivate"|"archive"|"restore"|"enable"|"disable"):Promise<ActionResult>{
 try{
  const manager=await getManager(["disable","enable"].includes(op)?"accounts.disable":"staff.disable");
  const target=await getProfile(profileId,manager.profile.organization_id);
  if(target.id===manager.user.id||target.role==="owner")return failure(new Error("Bu hesap üzerinde işlem yapılamaz."));
  if((target.role==="admin"||op==="archive"||op==="restore")&&manager.profile.role!=="owner")return failure(new Error("Sistem sahibi yetkisi gerekiyor."));
  if(op==="deactivate"){const pending=await checkReview(manager,profileId,op);if(pending)return pending;}
  const {error}=await getAdminClient().rpc("sprint_staff_state_v1",{actor:manager.user.id,target:profileId,op});
  if(error)return failure(new Error("İşlem yapılamadı. Yetkinizi ve güncel hesap durumunu kontrol edin."));
  revalidatePath(PAGE_PATH);
  revalidatePath("/personel-puantaj");
  return success(({activate:"Hesap aktif. Giriş iznini ayrıca açabilirsiniz.",deactivate:"Hesap pasife alındı. Giriş kapalı.",archive:"Hesap Silinenler’e taşındı.",restore:"Hesap pasif olarak geri alındı.",enable:"Giriş açıldı.",disable:"Giriş kapatıldı."})[op]);
 }catch(error){return failure(error)}
}
export async function setStaffActiveAction(id:string,active:boolean){return changeState(id,active?"activate":"deactivate")}
export async function setLoginEnabledAction(id:string,enabled:boolean){return changeState(id,enabled?"enable":"disable")}
export async function archiveAccountAction(id:string,restore:boolean){return changeState(id,restore?"restore":"archive")}

export async function changeStaffPasswordAction(
  profileId: string,
  password: string
): Promise<ActionResult> {
  try {
    const manager = await getManager("accounts.reset_password");
    const admin = getAdminClient();

    if (clean(password).length < 8) {
      throw new Error("Şifre en az 8 karakter olmalıdır.");
    }

    const target = await getProfile(profileId, manager.profile.organization_id);
    const staff = await ensureStaff(profileId, manager.profile.organization_id);

    if(target.id===manager.user.id||target.role==="owner"||(manager.profile.role!=="owner"&&(target.role==="admin"||staff.is_super_user)))throw new Error("Bu hesap için şifre değişikliği yapılamaz.");
    const { error } = await admin.auth.admin.updateUserById(profileId, {
      password: clean(password),
    });

    if (error) throw new Error(`Şifre değiştirilemedi: ${error.message}`);

    await admin
      .from("staff")
      .update({
        must_change_password: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", staff.id);

    await writeAudit({
      organizationId: manager.profile.organization_id,
      actorProfileId: manager.profile.id,
      actorStaffId: await actorStaffId(manager),
      moduleKey: "accounts",
      actionKey: "account.password.reset",
      actionLabel: "Geçici şifre oluşturuldu",
      entityType: "profile",
      entityId: profileId,
      description: `${target.full_name || "Kullanıcı"} için yeni geçici şifre oluşturuldu.`,
    });

    revalidatePath(PAGE_PATH);
    return success("Yeni şifre başarıyla tanımlandı.");
  } catch (error) {
    return failure(error);
  }
}


import {presets} from "./presets";
async function edit(t:string,op:string,flag=false,keys:string[]=[],ids:string[]=[]):Promise<ActionResult>{
 try {
 const manager=await getManager(op==="branches"||op==="sync"?"staff.branches":"permissions.edit");
 const targetProfile=await getProfile(t,manager.profile.organization_id);
 if(op==="one"&&((flag&&["attendance.take","attendance.edit"].includes(keys[0]))||(!flag&&keys[0]==="attendance.view"))){
   const staff=await getStaff(t,manager.profile.organization_id);
   if(!staff)throw new Error("Personel bulunamadı.");
   const {data:deps,error:depError}=await getAdminClient().from("staff_permissions").select("permission_key").eq("organization_id",manager.profile.organization_id).eq("staff_id",staff.id).eq("is_allowed",true).in("permission_key",flag?["attendance.view"]:["attendance.take","attendance.edit"]);
   if(depError)throw new Error("Yoklama izinleri doğrulanamadı.");
   if(flag&&!deps?.length)throw new Error("Önce Yoklamayı Gör iznini açın.");
   if(!flag&&deps?.length)throw new Error("Önce yoklama alma ve düzenleme izinlerini kapatın.");
 }
 if(op==="template"){
 const p=targetProfile;
 if(!Object.prototype.hasOwnProperty.call(presets,p.role))throw new Error("Rol şablonu bulunamadı.");
 keys=presets[p.role];await validatePermissions(keys);
 }
 if(["one","finance","branches","sync"].includes(op)){const pending=await checkReview(manager,t,op,{key:keys[0]??null,flag,ids});if(pending)return pending;}
 const {error,data}=await getAdminClient().rpc("sprint_access_edit_v2",{a:manager.user.id,t,op,keys_in:keys,flag,ids});
 if(error)throw new Error(error.message.includes("active_lessons")?"Bu şubede aktif ders var. Önce eğitmen atamasını değiştirin.":error.message.includes("owner_required")||error.message.includes("invalid_key")?"Bu işlem için sistem sahibi gerekiyor.":"İşlem kaydedilemedi. Kullanıcı ve erişim durumunu kontrol edin.");
 for(const path of [PAGE_PATH,"/personel-puantaj","/yoklama","/ders-programi"])revalidatePath(path);
 return success(op==="sessions"?String(data)+" oturum sonlandırıldı.":"Değişiklik kaydedildi.");
 }catch(e){return failure(e)}
}
export async function setStaffBranchesAction(t:string,ids:string[],all:boolean){return edit(t,"branches",all,[],ids)}
export async function syncBranchesAction(t:string){return edit(t,"sync")}
export async function revokeSessionsAction(t:string){return edit(t,"sessions")}
export async function applyTemplateAction(t:string){return edit(t,"template")}
export async function setSuperUserAction(t:string,v:boolean){return edit(t,"super",v)}
export async function setStaffPermissionAction(t:string,k:string,v:boolean){return edit(t,k==="system.superuser"?"super":"one",v,[k])}
export async function setAllStaffPermissionsAction(t:string,v:boolean){return edit(t,"all",v)}
export async function setAccountingPermissionsAction(t:string,v:boolean){return edit(t,"finance",v)}
