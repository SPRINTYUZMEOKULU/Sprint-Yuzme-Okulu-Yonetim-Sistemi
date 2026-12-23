"use server";
import { retrieveReceipt } from "@/lib/invoicing/retrieve-receipt";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { IsnetEsmmLiveClient } from "@/lib/invoicing/isnet-esmm-test";
import { calculateZeroDeductionEsmm } from "@/lib/invoicing/esmm-zero-deduction";

export async function runLiveReceipt(requestId: string, form: FormData): Promise<string> {
  const user = await requireProfile(["owner", "admin"]);
  const org = user.organization_id;
  const issuer = process.env.ISNET_LIVE_ISSUER_TAX_CODE;
  if (!org || org !== process.env.ISNET_LIVE_ORGANIZATION_ID || !issuer) return "Bu kurum için canlı servis ayarları tamamlanmalı.";
  const db = documentAdmin();
  const client = new IsnetEsmmLiveClient(issuer);
  const {data:a} = await db.from("esmm_issue_approvals").select("payment_id,issue_state,provider_ettn").eq("organization_id",org).eq("request_id",requestId).maybeSingle();
  if (!a) return "Bu tahsilat için yönetici ön onayı gerekli.";
  let ettn: string;
  let number: string;
  try {
    if (form.get("mode") === "search") {
      if (!a.provider_ettn) return "Sorgulanacak gönderim kaydı bulunamadı.";
      ettn = a.provider_ettn;
      const rows = await client.searchByEttn(ettn);
      if (rows.length !== 1 || typeof rows[0].DocumentNumber !== "string") return "İşNet’te doğrulanmış sonuç henüz yok. Aynı kaydı tekrar sorgulayabilirsiniz.";
      number = rows[0].DocumentNumber;
    } else {
      if (form.get("confirm") !== "on" || a.issue_state !== "not_sent") return "Vergi bilgilerini ve önceki kesimleri kontrol edin.";
      const {data:r} = await db.from("payment_document_requests").select("recipient_name,tax_identity_number,address,city,district,tax_office,email").eq("id",requestId).eq("organization_id",org).single();
      const {data:p} = await db.from("student_payments").select("amount,description").eq("id",a.payment_id).eq("organization_id",org).single();
      if (!r || !p?.description?.trim() || !r.tax_identity_number || /^(\d)\1+$/.test(r.tax_identity_number)) return "Doğrulanmış alıcı kimliği ve dekont açıklaması gerekli.";
      const receiver = {name:r.recipient_name,taxCode:r.tax_identity_number,address:r.address,city:r.city,town:r.district,taxOffice:r.tax_office || "",email:r.email || ""};
      const line = calculateZeroDeductionEsmm(String(p.amount),"collected",{vatRate:"20",stoppageRate:"0",withholdingRate:"0"});
      ettn = randomUUID();
      const stamp = new Date(Date.now()+3*3600000).toISOString().slice(0,19)+"+03:00";
      const result = await client.send({
        ettn,externalDocumentNumber:"SPRINT-LIVE-"+ettn.toUpperCase(),documentNumber:"",documentDate:stamp,createdDate:stamp,
        receiver,note:p.description,lines:[{...line,productName:"Yüzme kursu",productDescription:p.description}],
        grossAmount:line.grossAmount,payableAmount:line.payableAmount,totalAmount:line.netAmount,totalCollectedVatAmount:line.vatTaxAmount,
        totalStoppageAmount:"0",totalTaxAmount:line.totalTaxAmount,totalVatAmount:line.vatTaxAmount,totalWitholdingAmount:"0"
      },async () => {
        const {error} = await db.rpc("claim_live_esmm",{p_org:org,p_request:requestId,p_actor:user.id,p_ettn:ettn,p_snapshot:{...receiver,amount:Number(p.amount),note:p.description}});
        if (error) throw new Error("claim failed");
      });
      number = result.documentNumber;
    }
    const {error} = await db.rpc("confirm_live_esmm",{p_org:org,p_request:requestId,p_ettn:ettn,p_number:number});
    if (error) return "İşNet sonucu alındı. Yerel kayıt için Durumu sorgula işlemini kullanın.";
    const prefix="İşNet makbuz numarası: " + number + " · ";
    try{return prefix+await retrieveReceipt(client,org,requestId,ettn,number);}
    catch{return prefix+"Arşiv doğrulanamadı. Yeniden kesmeyin, raporu tekrar sorgulayın.";}
  } catch {
    return "Kesim doğrulanamadı. Gönderim kaydı oluştuysa Durumu sorgula ile kontrol edin.";
  } finally {
    revalidatePath("/odeme-bilgileri/belgeler");
    revalidatePath("/fatura-merkezi");
  }
}
