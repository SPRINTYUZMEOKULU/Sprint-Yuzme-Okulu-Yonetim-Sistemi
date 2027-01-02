import { syncRegistrationReceipt } from "@/app/veliler/registration-access";
import { approvalWhatsAppTables, canNotifyApproval, type ApprovalWhatsAppSource } from "@/lib/messaging/approval-whatsapp";
import { whatsappInteractionId } from "@/lib/messaging/whatsapp-interaction-id";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth/profile";
import { deliverPortalMessage, messageDeliveryIdPattern } from "@/lib/messaging/deliver-portal-message";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_ROLES = [
  "owner",
  "admin",
  "branch_manager",
  "registration_staff",
  "accounting",
  "coach",
] as const;

function cleanPhone(value?: string | null) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("90")) return digits;
  if (digits.startsWith("0")) return `90${digits.slice(1)}`;
  if (digits.length === 10) return `90${digits}`;
  return digits;
}

function classify(message: string, sourcePath: string) {
  const haystack = `${message} ${sourcePath}`.toLocaleLowerCase("tr-TR");

  if (/iban|ödeme|odeme|banka|qr/.test(haystack)) {
    return {
      contactType: "payment_information",
      templateKey: "payment_information",
      activityType: "payment_information_sent",
      title: "Ödeme bilgilendirmesi gönderildi",
    };
  }

  if (/şifre|sifre|portal|giriş bilg|giris bilg/.test(haystack)) {
    return {
      contactType: "portal_credentials",
      templateKey: "portal_credentials",
      activityType: "portal_credentials_sent",
      title: "Portal giriş bilgileri gönderildi",
    };
  }

  if (/yenile|yenileme/.test(haystack)) {
    return {
      contactType: "renewal",
      templateKey: "renewal",
      activityType: "renewal_message_sent",
      title: "Kayıt yenileme bilgilendirmesi gönderildi",
    };
  }

  if (/güncell|duzelt|düzelt|değişiklik|degisiklik/.test(haystack)) {
    return {
      contactType: "registration_update",
      templateKey: "registration_update",
      activityType: "registration_update_sent",
      title: "Kayıt güncelleme bilgilendirmesi gönderildi",
    };
  }

  if (/telafi/.test(haystack)) {
    return {
      contactType: "compensation",
      templateKey: "compensation",
      activityType: "compensation_message_sent",
      title: "Telafi bilgilendirmesi gönderildi",
    };
  }

  if (/seans|saat değiş|saat degis|grup değiş|grup degis|şube değiş|sube degis/.test(haystack)) {
    return {
      contactType: "schedule_change",
      templateKey: "schedule_change",
      activityType: "schedule_change_message_sent",
      title: "Program değişikliği bilgilendirmesi gönderildi",
    };
  }

  if (/hoş geld|hos geld|kaydınız tamam|kaydiniz tamam/.test(haystack)) {
    return {
      contactType: "welcome",
      templateKey: "welcome",
      activityType: "welcome_message_sent",
      title: "Hoş geldiniz / kayıt bilgilendirmesi gönderildi",
    };
  }

  return {
    contactType: "information",
    templateKey: "whatsapp_information",
    activityType: "whatsapp_message_sent",
    title: "WhatsApp bilgilendirmesi gönderildi",
  };
}

export async function POST(request: Request) {
  const profile = await requireProfile([...ALLOWED_ROLES]);
  const organizationId = profile.organization_id;

  if (!organizationId) {
    return NextResponse.json({ ok: false, message: "Organizasyon bulunamadı." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as {
    studentId?: string | null;
    recipient?: string | null;
    message?: string | null;
    sourcePath?: string | null;
    queueEvent?: "opened" | "confirmed";
    interactionId?: string;
    approvalSource?: ApprovalWhatsAppSource;
    templateKey?: string;
    templateTitle?: string;
    portalDeliveryId?: string;
  } | null;

  const assistantQueue = body?.sourcePath === "/yapay-zeka";
  if (assistantQueue && (!profile.is_active || !body?.queueEvent)) {
    return NextResponse.json({ ok: false, message: "Asistan mesajı doğrulanamadı." }, { status: 403 });
  }
  const suppliedStudentId = String(body?.studentId || "").trim();
  const recipient = cleanPhone(body?.recipient);
  const message = String(body?.message || "").trim();
  const sourcePath = String(body?.sourcePath || "").trim();

  const registrationQueue = /^\/kayit-tamamlama\/[^/]+$/.test(sourcePath);
  if(registrationQueue && (!suppliedStudentId || sourcePath!=="/kayit-tamamlama/"+suppliedStudentId || !/^905\d{9}$/.test(recipient))){
    return NextResponse.json({ok:false,message:"Kayıt ve alıcı eşleşmedi."},{status:400});
  }
  if (!message) {
    return NextResponse.json({ ok: true, skipped: true, reason: "empty_message" });
  }

  const supabase = await createClient();
  const paymentQueue=sourcePath==="/odemeler"&&body?.queueEvent==="opened";
  let portalSaved=0;
  let studentId = suppliedStudentId;

  if (studentId) {
    const { data } = await supabase
      .from("students")
      .select("id,phone,guardian_phone,is_deleted")
      .eq("organization_id", organizationId)
      .eq("id", studentId)
      .maybeSingle();
    if (!data) return NextResponse.json({ok:false,message:"Kursiyer doğrulanamadı."},{status:400});
    if ((paymentQueue || assistantQueue || registrationQueue) && (data.is_deleted || ![cleanPhone(data.guardian_phone), cleanPhone(data.phone)].filter(Boolean).includes(recipient))) {
      return NextResponse.json({ ok: false, message: "Kursiyerin güncel WhatsApp numarası doğrulanamadı." }, { status: 409 });
    }
  }

  async function sendPortalCopy(deliveryId: string | undefined, title: string) {
    if (!deliveryId || !organizationId || !recipient) return false;
    try {
      const delivery = await deliverPortalMessage({
        organizationId, studentId, actorId: profile.id, title, message, deliveryId,
      });
      portalSaved=delivery.saved;
      return delivery.failed > 0 || (!delivery.saved && !("skipped" in delivery));
    } catch {
      return true;
    }
  }

  // The registration wizard records explicit opening and staff confirmation separately.
  if (/^\/kayit-tamamlama\/[^/]+$/.test(sourcePath) && !body?.queueEvent) {
    return NextResponse.json({ok:true,skipped:true,reason:"registration_requires_explicit_confirmation"});
  }

  const approvalSource = body?.approvalSource;
  const interactionId = body?.interactionId ?? "";
  const approvalQueue = sourcePath === "/onay-merkezi" && Boolean(body?.queueEvent);
  if (approvalQueue) {
    if (!approvalSource || !Object.hasOwn(approvalWhatsAppTables, approvalSource)
      || !["owner", "admin", "branch_manager"].includes(profile.role ?? "")) {
      return NextResponse.json({ ok: false, message: "Talep için yetkiniz bulunmuyor." }, { status: 403 });
    }
    if (!/^[0-9a-f-]{36}$/i.test(interactionId)) {
      return NextResponse.json({ ok: false, message: "Talep doğrulanamadı." }, { status: 400 });
    }
    const { data: approval, error } = await supabase.from(approvalWhatsAppTables[approvalSource])
      .select("*").eq("organization_id", organizationId).eq("id", interactionId)
      .eq("student_id", studentId).eq("status", "approved").maybeSingle();
    if (error || !approval || !canNotifyApproval(approval)) {
      return NextResponse.json({ ok: false, message: "Talep doğrulanamadı." }, { status: error ? 500 : 400 });
    }
  }

  // Queued messages carry the student ID because siblings can share a phone number.
  if((paymentQueue || approvalQueue || assistantQueue || sourcePath==="/hazir-mesajlar" || /^\/kayit-tamamlama\/[^/]+$/.test(sourcePath)) && body?.queueEvent){
    if(!suppliedStudentId || !studentId || !/^[0-9a-f-]{36}$/i.test(interactionId) ||
       !["opened","confirmed"].includes(body.queueEvent) || !recipient){
      return NextResponse.json({ok:false,message:"Mesaj ve öğrenci bilgileri doğrulanamadı."},{status:400});
    }
    const interaction = approvalQueue ? `approval:${approvalSource}:${interactionId}` : interactionId;
    const id = whatsappInteractionId(organizationId, studentId, interaction);
    const {data:existing,error:readError}=await supabase.from("message_logs").select("id,prepared_at,sent_at,metadata,status")
      .eq("organization_id",organizationId).eq("student_id",studentId).eq("id",id).maybeSingle();
    if(readError)return NextResponse.json({ok:false,message:"Mesaj geçmişi okunamadı."},{status:500});
    const confirmed=body.queueEvent==="confirmed";
    const now=new Date().toISOString();
    const hint:Record<string,string>={registration:"hoş geld",renewal:"yenileme",payment:"ödeme",bank_info:"iban",compensation:"telafi",time_change:"seans",group_transfer:"seans"};
    const kind=classify(approvalQueue || assistantQueue ? message : hint[body.templateKey||""]||"","");
    const title=String(body.templateTitle||"WhatsApp Bilgilendirmesi").slice(0,180);
    const sentAt=existing?.sent_at||now;
    const metadata={...existing?.metadata,source:paymentQueue?"payments":approvalQueue?"approval_center":assistantQueue?"assistant":sourcePath==="/hazir-mesajlar"?"ready_message_queue":"registration_wizard",source_path:sourcePath,
      interaction_id:interactionId,template_key:body.templateKey||kind.templateKey,template_title:title,opened_at:existing?.metadata?.opened_at||now,
      delivery_confirmation:confirmed?"manual_confirmed":"whatsapp_opened",
      ...(confirmed?{confirmed_at:existing?.metadata?.confirmed_at||now,confirmed_by:profile.id}:{})};
    // An opened request arriving late cannot downgrade a confirmed row.
    const log=await supabase.from("message_logs").upsert({
      id,organization_id:organizationId,student_id:studentId,template_key:body.templateKey||kind.templateKey,
      channel:"whatsapp",recipient,subject:title,message_body:message,
      status:confirmed?"sent":"opened",prepared_by:profile.id,prepared_at:existing?.prepared_at||now,
      ...(confirmed?{sent_by:profile.id,sent_at:sentAt}:{}),metadata,
    },{onConflict:"id",ignoreDuplicates:!confirmed});
    if(log.error)return NextResponse.json({ok:false,message:"Mesaj geçmişi kaydedilemedi. Tekrar deneyin."},{status:500});
    if(confirmed){
      // Stable IDs make retries repair partial writes without adding duplicate history.
      const results=await Promise.all([
        supabase.from("student_contact_logs").upsert({
          id,organization_id:organizationId,student_id:studentId,contact_type:kind.contactType,
          channel:"whatsapp",recipient_phone:recipient,message_text:message,status:"sent",
          handled_by:profile.id,prepared_at:existing?.prepared_at||now,sent_at:sentAt,confirmed_at:sentAt,
        },{onConflict:"id",ignoreDuplicates:true}),
        supabase.from("student_activity_logs").upsert({
          id,organization_id:organizationId,student_id:studentId,activity_type:kind.activityType,
          title:`${title} · Gönderim onaylandı`,
          description:message,
          new_value:{channel:"whatsapp",recipient,sent_at:sentAt,source_path:sourcePath,delivery_confirmation:"manual_confirmed",message_body:message,template_key:body.templateKey||kind.templateKey,message_log_id:id},
          source_type:"whatsapp",source_id:id,performed_by:profile.id,performed_at:sentAt,
        },{onConflict:"id",ignoreDuplicates:true}),
      ]);
      if(results.some(r=>r.error))return NextResponse.json({ok:false,message:"Geçmişin bir bölümü kaydedilemedi. Onayı tekrar deneyin."},{status:500});
    }
    if(registrationQueue && body.templateKey==="registration"){
      if(!confirmed)return NextResponse.json({ok:true,portalSaved:0,messageLogId:id,status:existing?.status||"opened"});
      const sync=await syncRegistrationReceipt(studentId,id).catch(()=>({ok:false,message:"Veli paneline aktarım bekliyor."}));
      return NextResponse.json({ok:true,portalFailed:!sync.ok,portalSaved:sync.ok?1:0,portalNote:sync.message,studentId,messageLogId:id,status:"sent"});
    }
    const portalFailed = (!assistantQueue || confirmed) && (!approvalQueue || !confirmed) && await sendPortalCopy(
      messageDeliveryIdPattern.test(body.portalDeliveryId || "") ? body.portalDeliveryId! : id,
      title,
    );
    return NextResponse.json({ok:true,portalFailed,portalSaved,studentId,messageLogId:id,status:confirmed?"sent":existing?.status||"opened"});
  }

  if (!studentId && recipient) {
    const local = recipient.startsWith("90") ? `0${recipient.slice(2)}` : recipient;
    const { data } = await supabase
      .from("students")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("status","active").eq("is_deleted",false)
      .or(`phone.eq.${recipient},phone.eq.${local},guardian_phone.eq.${recipient},guardian_phone.eq.${local},phone.eq.+${recipient},guardian_phone.eq.+${recipient},phone.eq.${recipient.slice(-10)},guardian_phone.eq.${recipient.slice(-10)}`)
      .limit(2);
    // Shared family numbers cannot identify one specific student.
    studentId = data?.length === 1 ? data[0].id : "";
  }

  if (!studentId) {
    return NextResponse.json({ ok: true, skipped: true, reason: "student_not_resolved" });
  }

  // Opening a saved makeup-change message never marks it as sent.
  const {data:makeupMessages,error:makeupLookupError}=await supabase.from("message_logs").select("id,status,message_body,metadata")
    .eq("organization_id",organizationId).eq("student_id",studentId).eq("template_key","compensation_plan_change").order("prepared_at",{ascending:false}).limit(50);
  if(makeupLookupError) return NextResponse.json({ok:false,message:"Mesaj durumu doğrulanamadı."},{status:500});
  const normalizeMessage=(value:string)=>String(value||"").replace(/[^a-zA-Z0-9çÇğĞıİöÖşŞüÜ]/g,"");
  const makeupMessage=(makeupMessages||[]).find(row=>normalizeMessage(row.message_body)===normalizeMessage(message));
  if(makeupMessage) return NextResponse.json({ok:true,portalFailed:await sendPortalCopy(makeupMessage.id,"Telafi bilgilendirmesi"),studentId,type:"compensation_plan_change",messageLogId:makeupMessage.id,status:makeupMessage.status,opened:true});

  if(sourcePath === "/ders-operasyonlari") {
    // Opening a prepared cancellation is an interaction, not delivery confirmation.
    const {data:prepared,error}=await supabase.from("message_logs").select("id,message_body,metadata,status")
      .eq("organization_id",organizationId).eq("student_id",studentId)
      .eq("template_key","lesson_cancellation_compensation").eq("channel","whatsapp").order("prepared_at",{ascending:false}).limit(100);
    const normalize=(value:string)=>value.replace(/[^a-zA-Z0-9çÇğĞıİöÖşŞüÜ]/g,"");
    const original=(prepared||[]).find(row=>normalize(row.message_body)===normalize(message));
    if(!error && original) {
      if(original.status!=="prepared") return NextResponse.json({ok:true,duplicate:true,portalFailed:await sendPortalCopy(original.id,"Ders iptali ve telafi"),studentId});
      const {error:updateError}=await supabase.from("message_logs").update({metadata:{...original.metadata,delivery_confirmation:"whatsapp_opened",opened_at:new Date().toISOString()}})
        .eq("organization_id",organizationId).eq("id",original.id).eq("status","prepared");
      return NextResponse.json({ok:!updateError,portalFailed:!updateError && await sendPortalCopy(original.id,"Ders iptali ve telafi"),studentId,messageLogId:original.id,type:"lesson_cancellation_compensation"},{status:updateError?500:200});
    }
  }

  const openedAt = new Date().toISOString();
  const recentCutoff = new Date(Date.now() - 20_000).toISOString();

  const { data: duplicate } = await supabase
    .from("message_logs")
    .select("id,metadata")
    .eq("organization_id", organizationId)
    .eq("student_id", studentId)
    .eq("channel", "whatsapp")
    .eq("message_body", message)
    .gte("prepared_at", recentCutoff)
    .limit(1)
    .maybeSingle();

  if (duplicate) {
    return NextResponse.json({ ok: true, duplicate: true, portalFailed: await sendPortalCopy(duplicate.id, "SPRINT Yüzme Okulu"), studentId, messageLogId: duplicate.id });
  }

  const kind = classify(message, sourcePath);
  const metadata = {
    source: "global_whatsapp_capture",
    source_path: sourcePath || null,
    opened_at: openedAt,
    delivery_confirmation: "whatsapp_opened",
  };

  const [messageLog, activityLog] = await Promise.all([
    supabase.from("message_logs").insert({
      organization_id: organizationId,
      student_id: studentId,
      template_key: kind.templateKey,
      channel: "whatsapp",
      recipient: recipient || null,
      subject: kind.title.replace(/gönderildi/g, "WhatsApp’ta açıldı"),
      message_body: message,
      status: "opened",
      prepared_by: profile.id,
      prepared_at: openedAt,
      metadata,
    }).select("id").maybeSingle(),
    supabase.from("student_activity_logs").insert({
      organization_id: organizationId,
      student_id: studentId,
      activity_type: "whatsapp_message_opened",
      title: kind.title.replace(/gönderildi/g, "WhatsApp’ta açıldı"),
      description: `WhatsApp mesajı açıldı; gönderim onayı alınmadı.${recipient ? ` Alıcı: ${recipient}` : ""}`,
      new_value: {
        channel: "whatsapp",
        template_key: kind.templateKey,
        recipient: recipient || null,
        opened_at: openedAt,
        source_path: sourcePath || null,
      },
      source_type: "whatsapp",
      source_id: studentId,
      performed_by: profile.id,
      performed_at: openedAt,
    }),
  ]);

  const error = messageLog.error || activityLog.error;
  if (error) {
    return NextResponse.json(
      { ok: false, message: `WhatsApp geçmişi kaydedilemedi: ${error.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, portalFailed: await sendPortalCopy(messageLog.data?.id, "SPRINT Yüzme Okulu"), studentId, messageLogId: messageLog.data?.id, openedAt, type: kind.contactType });
}
