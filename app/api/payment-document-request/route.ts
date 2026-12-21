import { verifiedTransfer } from "@/lib/payments/verified-transfer";
import { canCompletePaidForm } from "@/lib/payments/paid-form";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

const publicPaymentOrigin = "https://kayit.sprintyuzmekursu.com";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "Oturum gerekli." }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("organization_id,role").eq("id", user.id).maybeSingle();
  if (!profile?.organization_id || !["owner","admin","branch_manager","registration_staff","accounting"].includes(profile.role)) {
    return NextResponse.json({ message: "Bu işlem için yetkiniz yok." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const studentId = String(body?.studentId || "");
  const expectedAmount = body?.expectedAmount == null || body?.expectedAmount === "" ? null : Number(body.expectedAmount);
  if (!studentId || (expectedAmount != null && (!Number.isFinite(expectedAmount) || expectedAmount <= 0))) {
    return NextResponse.json({ message: "Ödeme talebi bilgileri geçersiz." }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ message: "Sistem bağlantısı yapılandırılmamış." }, { status: 500 });
  const admin = createAdminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: student } = await admin.from("students").select("id").eq("id", studentId).eq("organization_id", profile.organization_id).maybeSingle();
  if (!student) return NextResponse.json({ message: "Kursiyer bulunamadı." }, { status: 404 });

  if (body.requestId) {
    const {data:existing,error:lookupError}=await admin.from("payment_document_requests")
      .select("organization_id,student_id,expected_amount,id,enrollment_id,public_token,status,expires_at,payment_id,document_status,customer_completed_at,customer_consent_at,document_number,provider_document_id").eq("id",body.requestId)
      .eq("student_id",studentId).eq("organization_id",profile.organization_id).maybeSingle();
    if(lookupError || !existing || !(canCompletePaidForm(existing) ||
      (existing.status==="waiting_customer" && !existing.payment_id && existing.document_status==="not_created" && Date.parse(existing.expires_at)>Date.now())))
      return NextResponse.json({message:"Talep kapalı veya süresi dolmuş. Fatura Merkezi’ni yenileyin."},{status:409});
    if(existing.payment_id && !(await verifiedTransfer(admin,existing))) return NextResponse.json({message:"Tahsilat kaydını kontrol edin."},{status:409});
    if(!existing.payment_id){
      if(!existing.enrollment_id) return NextResponse.json({message:"Kayıt dönemini kontrol edin."},{status:409});
      const check=await admin.from("student_payments").select("id").eq("organization_id",profile.organization_id)
        .eq("student_id",studentId).eq("enrollment_id",existing.enrollment_id).eq("payment_status","received")
        .is("cancelled_at",null).is("payment_installment_id",null).gt("amount",0).limit(1);
      if(check.error || check.data.length) return NextResponse.json({message:"Yeni ödeme istemeden önce Fatura Merkezi’nden tahsilatı doğrulayın."},{status:409});
    }
    return NextResponse.json({url:publicPaymentOrigin+"/odeme-belge/"+existing.public_token,requestId:existing.id,expiresAt:existing.expires_at,paid:canCompletePaidForm(existing)});
  }
  const { data: enrollment, error: enrollmentError } = await admin.from("student_enrollments").select("id").eq("student_id", studentId).eq("organization_id", profile.organization_id).order("created_at", { ascending: false }).limit(1).maybeSingle();

  if (enrollmentError || !enrollment) return NextResponse.json({message:"Önce kursiyerin kayıt dönemini doğrulayın."},{status:409});
  // A received transfer takes priority over creating another payment request.
  const payments = await admin.from("student_payments").select("id,amount")
    .eq("organization_id",profile.organization_id).eq("student_id",studentId)
    .eq("enrollment_id",enrollment.id).eq("payment_status","received").is("cancelled_at",null)
    .in("payment_method",["bank_transfer","eft"]).eq("currency","TRY").gt("amount",0).limit(2);
  const review = () => NextResponse.json({message:"Bu dönemde tahsilat var. Tekrar ödeme istemeyin. Fatura Merkezi’nde kaydı kontrol edin."},{status:409});
  if(payments.error) return NextResponse.json({message:"Tahsilat kontrol edilemedi."},{status:503});
  if(payments.data.length){
    const payment=payments.data[0];
    if(payments.data.length!==1 || (expectedAmount!==null && Number(payment.amount)!==expectedAmount)) return review();
    const result=await admin.from("payment_document_requests")
      .select("id,expected_amount,public_token,status,expires_at,payment_id,document_status,customer_completed_at,customer_consent_at,document_number,provider_document_id")
      .eq("organization_id",profile.organization_id).eq("student_id",studentId).eq("enrollment_id",enrollment.id)
      .eq("payment_id",payment.id).is("guardian_target",null).maybeSingle();
    const paid=result.data;
    if(result.error || !paid || !canCompletePaidForm(paid) || (paid.expected_amount!=null && Number(paid.expected_amount)!==Number(payment.amount))) return review();
    return NextResponse.json({url:publicPaymentOrigin+"/odeme-belge/"+paid.public_token,requestId:paid.id,expiresAt:paid.expires_at,paid:true});
  }
  // Repeated clicks must not create multiple active requests for the same
  // student and amount. This is a convenience safeguard; the UI also blocks
  // overlapping clicks. Never reuse a completed or linked request.
  const period = await admin.from("secure_payment_periods").select("visible_from").eq("organization_id",profile.organization_id).maybeSingle();
  if(period.error) return NextResponse.json({message:"Güvenli ödeme dönemi kontrol edilemedi."},{status:503});
  let activeQuery = admin
    .from("payment_document_requests")
    .select("id,public_token,expires_at,expected_amount")
    .eq("organization_id", profile.organization_id)
    .eq("student_id", studentId)
    .eq("enrollment_id", enrollment.id).is("guardian_target",null)
    .eq("status", "waiting_customer")
    .eq("document_status", "not_created")
    .is("payment_id", null)
    .gt("expires_at", new Date().toISOString());
  if(period.data) activeQuery=activeQuery.gte("created_at",period.data.visible_from);
  const {data:activeRequests,error:activeError}=await activeQuery
    .order("created_at", { ascending: false })
    .limit(10);
  if (activeError) return NextResponse.json({ message: "Mevcut ödeme bağlantıları kontrol edilemedi." }, { status: 500 });
  const matching = (activeRequests || []).find(row =>
    (row.expected_amount == null && expectedAmount == null) ||
    (row.expected_amount != null && expectedAmount != null &&
      Math.round(Number(row.expected_amount) * 100) === Math.round(expectedAmount * 100))
  );
  if (matching) {

    return NextResponse.json({
      url: `${publicPaymentOrigin}/odeme-belge/${matching.public_token}`,
      requestId: matching.id,
      expiresAt: matching.expires_at,
      reused: true,
    });
  }

  const { data: row, error } = await admin.from("payment_document_requests").insert({
    organization_id: profile.organization_id,
    student_id: studentId,
    enrollment_id: enrollment?.id || null,
    payment_method: "bank_transfer",
    expected_amount: expectedAmount,
    status: "waiting_customer",
    document_provider: "nettefatura",
    document_type: "pending_classification",
    created_by: user.id,
  }).select("id,public_token,expires_at").single();
  if (error || !row) return NextResponse.json({ message: "Güvenli ödeme bağlantısı oluşturulamadı." }, { status: 500 });

  return NextResponse.json({ url: `${publicPaymentOrigin}/odeme-belge/${row.public_token}`, requestId: row.id, expiresAt: row.expires_at });
}
