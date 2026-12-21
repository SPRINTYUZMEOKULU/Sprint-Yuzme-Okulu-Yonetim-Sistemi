export function canCompletePaidForm(row: {
 status: string; payment_id: string | null; document_status: string | null;
 customer_completed_at: string | null; customer_consent_at: string | null;
 document_number: string | null; provider_document_id: string | null;
 expires_at: string;
}) {
 return row.status === "payment_received" && Boolean(row.payment_id)
   && row.document_status === "not_created" && row.document_number === null
   && row.provider_document_id === null && row.customer_completed_at === null
   && row.customer_consent_at === null && Date.parse(row.expires_at) > Date.now();
}
