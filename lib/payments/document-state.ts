// A public payment link may collect details once. It must never reopen a paid invoice.
export function publicDocumentState(status: string, expiresAt: string, now = Date.now()) {
  if (status === "cancelled") return "cancelled";
  const expires = Date.parse(expiresAt);
  if (!Number.isFinite(expires) || expires <= now) return "expired";
  if (status === "waiting_customer") return "form";
  if (["customer_completed", "waiting_payment"].includes(status)) return "bank";
  if (["payment_received", "document_pending"].includes(status)) return "received";
  if (["document_created", "document_sent"].includes(status)) return "document";
  return "review";
}

export type DocumentDetails = {
  recipient_type: string | null;
  recipient_name: string | null;
  tax_identity_number: string | null;
  tax_office: string | null;
  address: string | null;
  customer_consent_at: string | null;
  customer_completed_at: string | null;
};

export function missingDocumentDetails(row: DocumentDetails): string[] {
  const missing: string[] = [];
  if (!row.recipient_name?.trim()) missing.push("Alıcı adı");
  if (!row.address?.trim()) missing.push("Adres");
  if (row.recipient_type === "individual") {
    if (!/^\d{11}$/.test(row.tax_identity_number || "")) missing.push("TCKN");
  } else if (row.recipient_type === "company") {
    if (!/^\d{10}$/.test(row.tax_identity_number || "")) missing.push("VKN");
    if (!row.tax_office?.trim()) missing.push("Vergi dairesi");
  } else {
    missing.push("Alıcı türü");
  }
  if (!row.customer_consent_at) missing.push("Müşteri onayı");
  if (!row.customer_completed_at) missing.push("Formun tamamlanması");
  return missing;
}

export function hasDocumentDetails(row: DocumentDetails) {
  return missingDocumentDetails(row).length === 0;
}

export function isReceivedBankPayment(payment: { payment_method: string; payment_status: string; cancelled_at: string | null; amount: number | string; currency: string }) {
  return ["bank_transfer", "eft"].includes(payment.payment_method) && payment.payment_status === "received" && !payment.cancelled_at && payment.currency === "TRY" && Number.isFinite(Number(payment.amount)) && Number(payment.amount) > 0;
}
