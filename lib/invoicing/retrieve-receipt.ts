import "server-only";
import { documentAdmin } from "@/lib/payments/document-admin";
import { archiveVerifiedEsmm } from "@/lib/invoicing/esmm-private-archive";
import { verifyEsmmGibTestEvidence } from "@/lib/invoicing/esmm-test-evidence";
import { isEsmmReportAccepted } from "@/lib/invoicing/esmm-report-status";
import type { IsnetEsmmLiveClient } from "@/lib/invoicing/isnet-esmm-test";

export async function retrieveReceipt(client:IsnetEsmmLiveClient,org:string,requestId:string,ettn:string,number:string){
 const db=documentAdmin();
 const {data:a}=await db.from("esmm_issue_approvals").select("id").eq("organization_id",org).eq("request_id",requestId).eq("provider_ettn",ettn).eq("issue_state","issued").eq("provider_document_number",number).single();
 if(!a)throw Error();
 const {data:l}=await db.from("esmm_provider_ledger").select("id,state").eq("organization_id",org).eq("approval_id",a.id).eq("ettn",ettn).eq("document_number",number).single();
 if(!l)throw Error();
 if(l.state==="gib_accepted")return "GİB kabulü ve özel arşiv kaydı mevcut.";
 const rows=await client.searchByEttn(ettn,true);
 if(rows.length!==1 || rows[0].DocumentNumber!==number || rows[0].ETTN!==ettn)throw Error();
 const doc=rows[0];
 if(!isEsmmReportAccepted(doc.ReportStatus)){
   const report = ["WaitingForSending","Sending","ErrorOccuredAtGIB","ErrorOccurredAtGIB"].includes(doc.ReportStatus)
     ? String(doc.ReportStatus) : "UnknownReport";
   const saved = await db.from("esmm_provider_ledger").update({
     provider_report_status:report,last_checked_at:new Date().toISOString()
   }).eq("organization_id",org).eq("id",l.id).eq("state","provider_confirmed");
   if(saved.error)throw Error();
   if(doc.ReportStatus==="WaitingForSending")return "İşNet, GİB’e gönderim bekliyor. Yeniden kesmeyin.";
   if(doc.ReportStatus==="Sending")return "GİB’e gönderiliyor. Daha sonra tekrar sorgulayın.";
   if(report.startsWith("Error"))return "GİB raporunda hata var. Yeniden kesmeden İşNet’te inceleyin.";
   return "GİB kabulü doğrulanmadı. Tekrar kesmeden durum sorgulayın.";
 }
 if(typeof doc.PdfFile!=="string"||typeof doc.XmlFile!=="string")throw Error();
 const pdf=Buffer.from(doc.PdfFile,"base64"),xml=Buffer.from(doc.XmlFile,doc.XmlFile.trim().startsWith("<")?"utf8":"base64");
 const evidence=verifyEsmmGibTestEvidence({expectedEttn:ettn,searchedEttn:doc.ETTN,expectedDocumentNumber:number,returnedDocumentNumber:doc.DocumentNumber,reportStatus:doc.ReportStatus,xml:xml.toString("utf8"),pdf});
 if(!evidence.accepted)throw Error();
 await archiveVerifiedEsmm({organizationId:org,ledgerId:l.id,ettn,pdf,xml});
 const {data:saved,error}=await db.from("esmm_provider_ledger").update({state:"gib_accepted",provider_report_status:"GibRaporuKabulEtti",last_checked_at:new Date().toISOString()}).eq("organization_id",org).eq("id",l.id).eq("state","provider_confirmed").select("id").single();
 if(error||!saved)throw Error();
 return "GİB raporu kabul edildi. PDF ve XML özel arşive alındı. Veli paylaşımı ayrı bir işlemdir.";
}
