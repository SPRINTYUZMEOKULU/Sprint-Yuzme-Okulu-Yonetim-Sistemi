import type { RecipientField } from "./recipient-info";
type Recipient = Record<"customer_completed_at"|"recipient_name"|"tax_identity_number"|"tax_office"|"address"|"city"|"district"|"postal_code"|"email"|"phone"|"recipient_type"|"customer_consent_at",string|null>;
export function recipientFields(row:Recipient & {recipient_entry_source?:string|null}):RecipientField[] {
  if (!row.customer_completed_at) return [];
  const date=(value:string)=>new Date(value).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"});
  return [["Makbuz alıcısı",row.recipient_name],["TCKN / VKN",row.tax_identity_number],["Vergi dairesi",row.tax_office],["Adres",row.address],["İl / ilçe",[row.city,row.district].filter(Boolean).join(" / ")],["Posta kodu",row.postal_code],["Telefon",row.phone],["E-posta",row.email],["Alıcı türü",row.recipient_type==="company"?"Kurumsal":row.recipient_type==="individual"?"Bireysel":null],[row.recipient_entry_source?"Yönetici girişi":"Form gönderimi",date(row.customer_completed_at)],[row.recipient_entry_source?"Alıcı onayı · "+row.recipient_entry_source:"Form onayı",row.customer_consent_at?date(row.customer_consent_at):null]];
}
