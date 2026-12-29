"use server";
import { retrieveReceipt } from "@/lib/invoicing/retrieve-receipt";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { IsnetEsmmLiveClient, IsnetEsmmError } from "@/lib/invoicing/isnet-esmm-test";
import { calculateZeroDeductionEsmm } from "@/lib/invoicing/esmm-zero-deduction";

export async function runLiveReceipt(requestId: string, form: FormData): Promise<string> {
  const user = await requireProfile(["owner", "admin"]);
  const org = user.organization_id;
  const issuer = process.env.ISNET_LIVE_ISSUER_TAX_CODE?.trim();
  if (!org || org !== process.env.ISNET_LIVE_ORGANIZATION_ID || !issuer) return "Bu kurum için canlı servis ayarları tamamlanmalı.";
  const db = documentAdmin();
  if (!/^\d{10,11}$/.test(issuer)) return "Canlı mükellef ayarı geçersiz.";
  const client = new IsnetEsmmLiveClient(issuer);
  const {data:a} = await db.from("esmm_issue_approvals").select("payment_id,issue_state,provider_ettn").eq("organization_id",org).eq("request_id",requestId).maybeSingle();
  if (!a) return "Bu tahsilat için yönetici ön onayı gerekli.";
  let ettn: string;
  let number: string;
  let claimed=false;
  try {
    if (form.get("mode") === "search") {
      if (!a.provider_ettn) return "Sorgulanacak gönderim kaydı bulunamadı.";
      ettn = a.provider_ettn;
      const rows = await client.searchByEttn(ettn);
      if (rows.length !== 1 || typeof rows[0].DocumentNumber !== "string") return "İşNet’te doğrulanmış sonuç henüz yok. Aynı kaydı tekrar sorgulayabilirsiniz.";
      number = rows[0].DocumentNumber;
    } else {
      if (form.get("mode") !== "send" || form.get("confirm") !== "on" || a.issue_state !== "not_sent") return "Vergi bilgilerini ve önceki kesimleri kontrol edin.";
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
        claimed=true;
      });
      number = result.documentNumber;
    }
    const {error} = await db.rpc("confirm_live_esmm",{p_org:org,p_request:requestId,p_ettn:ettn,p_number:number});
    if (error) return "İşNet sonucu alındı. Yerel kayıt için Durumu sorgula işlemini kullanın.";
    const prefix="İşNet makbuz numarası: " + number + " · ";
    try{return prefix+await retrieveReceipt(client,org,requestId,ettn,number);}
    catch{return prefix+"Arşiv doğrulanamadı. Yeniden kesmeyin, raporu tekrar sorgulayın.";}
  } catch (e) {
    if(form.get("mode")==="search") return "İşNet durum sorgusu tamamlanamadı. Yeni makbuz kesmeden aynı kaydı tekrar sorgulayın.";
    if(!claimed) return "Gönderim başlamadı. Ön onayı, alıcı bilgilerini, tutarı ve ödeme kaydını yenileyerek kontrol edin.";
    if(e instanceof IsnetEsmmError && e.outcome==="rejected") return "İşNet işlemi reddetti. Tekrar kesmeyin. Aynı kaydın durumunu ve firma yetkisini kontrol edin.";
    // Only query the reserved ETTN. Never retry SendESMM.
    const lookup=new FormData();
    lookup.set("mode","search");
    try { return "Otomatik sorgu · "+await runLiveReceipt(requestId,lookup); }
    catch { return "Sorgu tamamlanamadı. Tekrar kesmeyin, aynı belgenin durumunu sorgulayın."; }
  } finally {
    revalidatePath("/odeme-bilgileri/belgeler");
    revalidatePath("/fatura-merkezi");
    revalidatePath("/fatura-merkezi/guvenli");
  }
}

export async function probeReceiptService(){
 const user=await requireProfile(["owner","admin"]);
 const issuer=process.env.ISNET_LIVE_ISSUER_TAX_CODE?.trim();
 if(!user.organization_id||process.env.ISNET_LIVE_ORGANIZATION_ID!==user.organization_id||!issuer)return "Kurum veya canlı mükellef ayarı eksik.";
 try{
   const client=new IsnetEsmmLiveClient(issuer);
   await client.searchByEttn(randomUUID());
   return "İşNet canlı e-SMM sorgusu başarılı. Kesim ve seri yetkisi bu kontrolde sınanmaz.";
 }catch(e){
   return e instanceof IsnetEsmmError && e.outcome==="rejected"?"İşNet sorguyu reddetti. Firma ve IP yetkisini kontrol edin.":"İşNet sorgusu doğrulanamadı. Servis erişimini kontrol edin.";
 }
}

export async function classifyReceipt(id:string,payment:string,amount:number,version:string,confirmed:boolean){
 const user=await requireProfile(["owner","admin"]);
 const org=user.organization_id;
 if(!org||confirmed!==true||!Number.isFinite(amount)||amount<=0||!version||!payment||!id)
   return {ok:false,message:"Talebi ve belge türü onayını kontrol edin."};
 const {data,error}=await documentAdmin().rpc("manager_esmm_classification",{
   p_org:org,p_actor:user.id,p_request:id,p_payment:payment,p_version:version,p_amount:amount,p_confirm:true
 });
 const reasons:Record<string,string>={recipient:"Alıcının kimlik ve adres bilgilerini kontrol edin.",payment:"Tahsilat veya dönem eşleşmesi değişti.",period:"Geçmiş dönem için işlem kapalı.",duplicate:"Bu tahsilata bağlı başka bir işlem var. Yeniden kesmeyin.",forbidden:"Yönetici yetkisi gerekli.",changed:"Talep değişti. Sayfayı yenileyin."};
 if(error||data!=="classified")return {ok:false,message:reasons[String(data)]||"Belge türü doğrulanamadı. Talebi yeniden inceleyin."};
 revalidatePath("/odeme-bilgileri/belgeler");
 revalidatePath("/fatura-merkezi/guvenli");
 return {ok:true,message:"Belge türü kaydedildi. Henüz makbuz kesilmedi."};
}
