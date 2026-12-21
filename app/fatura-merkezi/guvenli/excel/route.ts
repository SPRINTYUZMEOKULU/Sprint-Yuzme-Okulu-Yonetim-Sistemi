import { progress,stamp } from "../progress";
import * as XLSX from "xlsx";
import {paymentGaps,paymentForms,matchesForm,matchesContact} from "../data";
export const dynamic="force-dynamic";
export async function GET(request: Request) {
  const params=new URL(request.url).searchParams;
  const filter=params.get("durum")||"";
  const forms=await paymentForms();
  const gaps=filter==="tam"?[]:(await paymentGaps(forms)).filter(r=>matchesContact(r,params.get("q")||"",params.get("sube")||""));
  const rows=forms.filter(r=>matchesForm(r.complete,filter) && matchesContact(r,params.get("q")||"",params.get("sube")||""));
  const sheet=XLSX.utils.aoa_to_sheet([["Kursiyer","Veli","Şube","Makbuz alıcısı","TCKN/VKN","Vergi dairesi","Adres","İl","İlçe","Posta kodu","Telefon","E-posta","Form durumu","Ödeme","Gönderim kaydı","Form açılışı","Form onayı","Takip aşaması","Makbuz no"],...rows.map(r=>[r.name,r.guardian,r.branch,r.recipient_name,r.tax_identity_number,r.tax_office,r.address,r.city,r.district,r.postal_code,r.phone,r.email,r.complete?"Tamamlandı":"Eksik",r.paid?"Alındı":r.payment_id?"Kontrol":"Eşleşmedi",stamp(r.sentAt),stamp(r.form_opened_at),stamp(r.customer_completed_at),progress(r).label,r.document_number]),...gaps.map(g=>[g.name,g.guardian,g.branch,"","","","","","","","","",g.amount===null?"IBAN mesaj kaydı · form yok":(g.method==="eft"?"EFT":"Havale")+" · "+g.amount+" TL · "+(g.hasForm?"Eşleştirme gerekli":"Form yok"),g.amount===null?"Eşleşmedi":"Alındı","","","",g.hasForm?"Eşleştirme gerekli":"Bağlantı hazırlanmadı",""])]);
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,sheet,"Ödeme bilgileri");
  return new Response(XLSX.write(book,{type:"buffer",bookType:"xlsx"}),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":"attachment; filename=sprint-odeme-bilgileri.xlsx","Cache-Control":"private, no-store"}});
}
