import "server-only";
import { documentAdmin } from "./document-admin";
import { isReceivedPayment } from "@/lib/guardian/payment-summary";

export async function paymentCancellationBlock(organizationId: string, payment: {
  id: string;
  student_id: string;
  enrollment_id: string | null;
  payment_status: string;
  cancelled_at: string | null;
  payment_installment_id: string | null;
}) {
  if (payment.cancelled_at || payment.payment_status === "cancelled") {
    return "Bu ödeme zaten iptal edilmiş.";
  }
  if (!isReceivedPayment(payment.payment_status)) {
    return "Yalnızca alınmış ödemeler iptal edilebilir.";
  }
  if (payment.payment_installment_id) {
    return "Taksit planına bağlı ödemeyi muhasebe üzerinden düzeltin.";
  }

  const db = documentAdmin();
  const [obligation, document, packageObligation] = await Promise.all([
    db.from("student_activity_logs").select("id")
      .eq("organization_id", organizationId).eq("student_id", payment.student_id)
      .eq("activity_type", "financial_obligation_payment")
      .eq("new_value->>payment_id", payment.id).limit(1).maybeSingle(),
    db.from("payment_document_requests").select("id")
      .eq("organization_id", organizationId).eq("payment_id", payment.id)
      .limit(1).maybeSingle(),
    payment.enrollment_id ? db.from("student_financial_obligations").select("id")
      .eq("organization_id", organizationId).eq("student_id", payment.student_id)
      .eq("enrollment_id", payment.enrollment_id).eq("obligation_type", "installment")
      .ilike("title", "Paket ücreti%").gt("paid_amount", 0)
      .in("status", ["partially_paid", "paid"]).limit(1).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (obligation.error || document.error || packageObligation.error) {
    throw new Error("Ödemenin bağlı kayıtları doğrulanamadı.");
  }
  if (obligation.data) return "Ek borca bağlı tahsilatı muhasebe üzerinden düzeltin.";
  if (document.data) return "Belge işlemine bağlı tahsilatı muhasebe üzerinden düzeltin.";
  if (packageObligation.data) return "Paket borcu kaydına işlenmiş tahsilatı muhasebe üzerinden düzeltin.";
  return null;
}
