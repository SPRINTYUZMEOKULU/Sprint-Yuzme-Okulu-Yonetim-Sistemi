import { after, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

import { deliverLoginSupportPush } from "@/lib/notifications/create-notification";

export const dynamic = "force-dynamic";

const MANAGEMENT_ROLES = ["owner", "admin", "branch_manager"];
const VALID_KINDS = ["renewal", "password", "contact", "login_error", "password_reset_error"];
const VALID_ROLES = ["guardian", "coach", "admin"];
const VALID_METHODS = ["email", "phone"];

function clean(value: unknown, max = 500) {
  return String(value || "").trim().slice(0, max);
}

function localPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0090")) digits = digits.slice(4);
  if (digits.startsWith("90") && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  return digits.length === 10 ? digits : "";
}

function phoneMatches(stored: string | null, wanted: string) {
  if (!stored || !wanted) return false;
  return localPhone(stored) === wanted;
}

export async function POST(request: Request) {
  try {
    const payload = await request.json().catch(() => ({}));
    const kind = clean(payload.kind, 30);
    const role = clean(payload.role, 30);
    const method = clean(payload.method, 20);
    const identifier = clean(payload.identifier, 160);
    const message = clean(payload.message, 1000);
    if (kind === "password_reset_error" && (role !== "guardian" || method !== "phone" || !localPhone(identifier))) {
      return NextResponse.json({ ok: false, message: "Lütfen geçerli bir telefon numarası girin." }, { status: 400 });
    }

    if(kind==="renewal"&&(role!=="guardian"||(method==="phone"?!/^5[0-9]{9}$/.test(localPhone(identifier)):!/^\S+@\S+\.\S+$/.test(identifier)))){
      return NextResponse.json({ok:false,message:"Geçerli bir cep telefonu veya e-posta girin."},{status:400});
    }
    if (!VALID_KINDS.includes(kind) || !VALID_ROLES.includes(role) || !VALID_METHODS.includes(method)) {
      return NextResponse.json({ ok: false, message: "Geçersiz destek talebi." }, { status: 400 });
    }
    if (!identifier || !message) {
      return NextResponse.json({ ok: false, message: "İletişim bilgisi ve mesaj zorunludur." }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceRoleKey) {
      return NextResponse.json({ ok: false, message: "Destek servisi yapılandırılmamış." }, { status: 503 });
    }

    const admin = createAdminClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let account: {
      id: string;
      organization_id: string | null;
      full_name: string | null;
      email: string | null;
      phone: string | null;
      role: string | null;
    } | null = null;

    if (method === "email") {
      const { data } = await admin
        .from("profiles")
        .select("id,organization_id,full_name,email,phone,role")
        .ilike("email", identifier.toLowerCase().replace(/[\\%_*]/g, "\\$&"))
        .limit(2)
        .maybeSingle();
      account = data?.email?.toLowerCase() === identifier.toLowerCase() ? data : null;
    } else {
      const wanted = localPhone(identifier);
      if (wanted) {
        const profiles = () => admin.from("profiles").select("id,organization_id,full_name,email,phone,role");
        const candidates = [wanted, `0${wanted}`, `90${wanted}`, `+90${wanted}`, `0090${wanted}`];
        const { data: exact } = await (role === "guardian" ? profiles().eq("role", "guardian") : profiles())
          .in("phone", candidates).limit(2).maybeSingle();
        account = exact;
        if (!account) {
          const { data } = await (role === "guardian" ? profiles().eq("role", "guardian") : profiles())
            .not("phone", "is", null).limit(1000);
          const hits = (data || []).filter((row) => phoneMatches(row.phone, wanted));
          account = hits.length === 1 ? hits[0] : null;
        }
      }
    }

    let organizationId = account?.organization_id || null;
    if (!organizationId) {
      const { data: organization } = await admin
        .from("organizations")
        .select("id")
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      organizationId = organization?.id || null;
    }

    if (!organizationId) {
      return NextResponse.json({ ok: false, message: "Kurum kaydı bulunamadı." }, { status: 500 });
    }

    const { data: managers, error: managersError } = await admin
      .from("profiles")
      .select("id,role")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .in("role", MANAGEMENT_ROLES);

    if (managersError) {
      console.error("SPRINTOS LOGIN SUPPORT MANAGERS", managersError);
      return NextResponse.json({ ok: false, message: "Yönetici hesapları okunamadı." }, { status: 500 });
    }

    if (!managers?.length) {
      return NextResponse.json({ ok: false, message: "Destek talebini alacak yönetici bulunamadı." }, { status: 500 });
    }

    const resetError = kind === "password_reset_error";
    let passive=false;
    if(account?.role==="guardian"&&role==="guardian"){
      const result=await admin.from("guardians").select("guardian_students(students(status,is_deleted,organization_id))").eq("organization_id",organizationId).eq("auth_user_id",account.id).maybeSingle();
      const children=(result.data?.guardian_students||[]).flatMap((link:any)=>[link.students].flat()).filter((s:any)=>s&&!s.is_deleted&&s.organization_id===organizationId);
      passive=children.some((s:any)=>s.status==="passive")&&!children.some((s:any)=>s.status==="active");
    }
    const kindLabel = kind==="renewal"?"Kayıt yenileme talebi":
      kind === "password"
        ? "Şifre yenileme talebi"
        : kind === "login_error"
          ? "Giriş sorunu"
          : resetError ? "Veli şifresi yenileme sorunu" : "İletişim talebi";
    const roleLabel = role === "guardian" ? "Veli" : role === "coach" ? "Eğitmen" : "Yönetici";
    const accountLabel = account?.full_name || identifier;
    const eventKey = `login_support_${kind}`;
    const targetPath = kind==="renewal"?"/kayit-yenilemeleri":passive&&account?"/veliler/"+account.id:account
      ? `/kullanicilar-ve-yetkiler?profile=${encodeURIComponent(account.id)}`
      : "/bildirimler";
    const requestMessage =
      `${kindLabel}\nKullanıcı: ${accountLabel}\nİletişim: ${identifier}\nRol: ${roleLabel}\nMesaj: ${message}`;

    // Save the request before attempting device delivery.
    const duplicateSince = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    let duplicateQuery = admin
      .from("system_notifications")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("event_key", eventKey)
      .eq("is_read", false)
      .gte("created_at", duplicateSince)
      .limit(1);

    if (account?.id) {
      duplicateQuery = duplicateQuery.eq("source_id", account.id);
    } else {
      duplicateQuery = duplicateQuery.contains("metadata", {
        identifier,
        login_role: role,
        login_method: method,
      });
    }

    const { data: recentDuplicate, error: duplicateError } = await duplicateQuery.maybeSingle();
    if (duplicateError) {
      console.error("SPRINTOS LOGIN SUPPORT DUPLICATE CHECK", duplicateError);
    }

    if (!recentDuplicate) {
      const rows = managers.map((manager) => ({
        organization_id: organizationId,
        recipient_profile_id: manager.id,
        recipient_user_id: manager.id,
        notification_type: "login_support_request",
        title: (passive?"Pasif Kursiyer · ":"")+`${kindLabel}: ${accountLabel}`,
        body: requestMessage,
        message: requestMessage,
        priority: kind === "password" || kind === "login_error" || resetError ? "high" : "normal",
        severity: kind === "login_error" || resetError ? "warning" : "info",
        category: "accounts",
        student_id: null,
        source_type: "login_support",
        source_id: account?.id || null,
        target_path: manager.role === "branch_manager" ? "/bildirimler" : targetPath,
        event_key: eventKey,
        is_read: false,
        push_required: true,
        push_requested: true,
        push_sent: false,
        push_sent_at: null,
        entity_type: account ? "profile" : "login_contact",
        entity_id: account?.id || null,
        metadata: {
          kind,
          login_role: role,
          login_method: method,
          identifier,
          account_found: Boolean(account),
          requested_message: message,
          requested_at: new Date().toISOString(),
        },
        created_by: null,
      }));

      const { data: notifications, error: insertError } = await admin
        .from("system_notifications")
        .insert(rows)
        .select("id,recipient_profile_id");
      if (insertError) {
        console.error("SPRINTOS LOGIN SUPPORT INSERT", insertError);
        return NextResponse.json(
          { ok: false, message: "Talep yönetim ekranına kaydedilemedi. Lütfen tekrar deneyin." },
          { status: 500 }
        );
      }

      // The public form identifies a matching account, not an authenticated sender.
      const name = account?.full_name?.normalize("NFC").trim().replace(/ +/g, " ") || "";
      const roleMatches = role === "admin" ? MANAGEMENT_ROLES.includes(account?.role || "") : role === account?.role;
      const named = roleMatches && account?.organization_id === organizationId &&
        /^[\p{L}][\p{L}\p{M} '’.-]{1,79}$/u.test(name) && !/\S\.\S/u.test(name);
      const previews = (notifications ?? []).map((notification) => {
        const recipient = managers.find((m) => m.id === notification.recipient_profile_id);
        const privileged = recipient?.role === "owner" || recipient?.role === "admin";
        const showName = privileged && named;
        const destination = showName && kind !== "contact" ? targetPath : "/bildirimler";
        const action = destination === "/bildirimler" ? "Talebi inceleyin."
          : kind === "renewal" ? "Yenileme listesini açın." : "Hesabı inceleyin.";
        return {
          organizationId,
          profileId: notification.recipient_profile_id,
          notificationId: notification.id,
          title: kindLabel,
          body: showName ? `${name} · ${roleLabel}\n${action}` : `${roleLabel} · ${action}`,
          category: "accounts",
          severity: kind === "login_error" || resetError ? "warning" : "info",
          targetPath: destination,
        };
      });
      after(async () => {
        try {
          await deliverLoginSupportPush(previews);
        } catch (error) {
          console.error("SPRINTOS LOGIN SUPPORT PUSH", error);
        }
      });
    }

    return NextResponse.json({
      ok: true,
      duplicate: Boolean(recentDuplicate),
      message: recentDuplicate
        ? "Talebiniz zaten yönetime iletilmiş durumda."
        : "Talebiniz yönetime iletildi.",
    });
  } catch (error) {
    console.error("SPRINTOS LOGIN SUPPORT REQUEST", error);
    return NextResponse.json({ ok: false, message: "Talep gönderilemedi. Lütfen tekrar deneyin." }, { status: 500 });
  }
}
