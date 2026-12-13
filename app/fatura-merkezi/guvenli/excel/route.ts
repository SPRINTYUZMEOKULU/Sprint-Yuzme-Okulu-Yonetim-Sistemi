import * as XLSX from "xlsx";
import {paymentForms,matchesForm} from "../data";
export const dynamic="force-dynamic";
export async function GET(request: Request) {
  const filter=new URL(request.url).searchParams.get("durum")||"";
  const rows=(await paymentForms()).filter(r=>matchesForm(r.complete,filter));
  const sheet=XLSX.utils.aoa_to_sheet([["Kursiyer","Makbuz alıcısı","TCKN/VKN","Vergi dairesi","Adres","İl","İlçe","Posta kodu","Telefon","E-posta","Form durumu"],...rows.map(r=>[r.name,r.recipient_name,r.tax_identity_number,r.tax_office,r.address,r.city,r.district,r.postal_code,r.phone,r.email,r.complete?"Tamamlandı":"Eksik"])]);
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,sheet,"Ödeme bilgileri");
  return new Response(XLSX.write(book,{type:"buffer",bookType:"xlsx"}),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":"attachment; filename=sprint-odeme-bilgileri.xlsx","Cache-Control":"private, no-store"}});
}
