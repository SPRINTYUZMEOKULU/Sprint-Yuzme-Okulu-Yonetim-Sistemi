import type { SupabaseClient } from "@supabase/supabase-js";
import { isReceivedBankPayment } from "./document-state";

type ReceiptRequest = { organization_id:string; student_id:string; enrollment_id:string|null; payment_id:string|null; expected_amount:string|number|null };

export async function verifiedTransfer(db:SupabaseClient, request:ReceiptRequest) {
  if(!request.payment_id || !request.enrollment_id) return null;
  const {data,error}=await db.from("student_payments")
    .select("amount,currency,payment_method,payment_status,cancelled_at")
    .eq("organization_id",request.organization_id).eq("student_id",request.student_id)
    .eq("enrollment_id",request.enrollment_id).eq("id",request.payment_id).maybeSingle();
  if(error || !data || !isReceivedBankPayment(data)) return null;
  if(request.expected_amount!=null && Number(request.expected_amount)!==Number(data.amount)) return null;
  return data;
}
