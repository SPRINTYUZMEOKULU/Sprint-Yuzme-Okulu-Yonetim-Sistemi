"use server";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { isReceivedBankPayment } from "@/lib/payments/document-state";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export async function preparePaidRequest(form:FormData){
  const profile=await requireProfile(["owner","admin"]);
  const db=documentAdmin();
  const org=profile.organization_id;
  const base="/fatura-merkezi/guvenli";
  const id=String(form.get("paymentId")||"");
  if(!org || !/^[0-9a-f-]{36}$/i.test(id)) redirect(base+"?kontrol=1");
  const payment=await db.from("student_payments").select("id,student_id,enrollment_id,payment_method,payment_status,amount,currency,cancelled_at,received_at")
    .eq("organization_id",org).eq("id",id).single();
  const p=payment.data;
  if(payment.error || !p || !isReceivedBankPayment(p) || p.student_id!==form.get("studentId")) redirect(base+"?kontrol=1");
  const [prior,manual,approval,period]=await Promise.all([
    db.from("payment_document_requests").select("id").eq("organization_id",org).or("payment_id.eq."+id+",and(student_id.eq."+p.student_id+",payment_id.is.null,status.neq.cancelled,expires_at.gt."+new Date().toISOString()+")").limit(1),
    db.from("manual_esmm_reconciliation").select("id").eq("organization_id",org).eq("payment_id",id).limit(1),
    db.from("esmm_issue_approvals").select("id").eq("organization_id",org).eq("payment_id",id).limit(1),
    db.from("secure_payment_periods").select("visible_from").eq("organization_id",org).maybeSingle()
  ]);
  if(prior.error || manual.error || approval.error || period.error || prior.data.length || manual.data.length || approval.data.length ||
    (period.data && Date.parse(p.received_at)<Date.parse(period.data.visible_from))) redirect(base+"?kontrol=1");
  const result=await db.from("payment_document_requests").insert({
    organization_id:org,student_id:p.student_id,enrollment_id:p.enrollment_id,payment_id:id,payment_method:p.payment_method,
    expected_amount:p.amount,status:"payment_received",document_provider:"nettefatura",document_type:"pending_classification",created_by:profile.id
  }).select("id").single();
  if(result.error || !result.data) redirect(base+"?kontrol=1");
  revalidatePath(base);
  redirect("/odeme-bilgileri?studentId="+p.student_id+"&requestId="+result.data.id);
}
