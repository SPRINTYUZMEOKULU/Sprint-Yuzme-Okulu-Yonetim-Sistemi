import "server-only";
import { documentAdmin } from "@/lib/payments/document-admin";
import { createNotification } from "@/lib/notifications/create-notification";
import { IsnetEsmmLiveClient } from "./isnet-esmm-test";
import { retrieveReceipt } from "./retrieve-receipt";

export async function monitorReceipts(){
  const org=process.env.ISNET_LIVE_ORGANIZATION_ID || "";
  const issuer=process.env.ISNET_LIVE_ISSUER_TAX_CODE?.trim();
  if(!org)return;
  const db=documentAdmin();
  const pending=()=>db.from("esmm_provider_ledger").select("id,approval_id,ettn,document_number,last_checked_at")
    .eq("organization_id",org).eq("provider","isnet").eq("state","provider_confirmed");
  const cutoff=new Date(Date.now()-240000).toISOString();
  const batch=await pending().or("last_checked_at.is.null,last_checked_at.lt."+cutoff)
    .order("last_checked_at",{nullsFirst:true}).order("id").limit(6);
  if(batch.error)throw Error();
  const started=Date.now();
  async function inspect(row:NonNullable<typeof batch.data>[number]){
    const stamp=new Date().toISOString();
    const update=db.from("esmm_provider_ledger").update({last_checked_at:stamp})
      .eq("organization_id",org).eq("id",row.id).eq("state","provider_confirmed");
    const claim=await (row.last_checked_at?update.eq("last_checked_at",row.last_checked_at):update.is("last_checked_at",null))
      .select("id").maybeSingle();
    if(claim.error)throw Error();
    if(!claim.data)return;
    const approval=await db.from("esmm_issue_approvals").select("request_id")
      .eq("organization_id",org).eq("id",row.approval_id).eq("issue_state","issued").single();
    const id=approval.data?.request_id;
    try {
      if(!org||!issuer||!id||!row.document_number||!row.ettn)throw Error();
      await retrieveReceipt(new IsnetEsmmLiveClient(issuer),org,id,row.ettn,row.document_number);
    } catch {
      const failure=await db.from("esmm_provider_ledger").update({provider_report_status:"CheckFailed"})
        .eq("organization_id",org).eq("id",row.id).eq("state","provider_confirmed").eq("last_checked_at",stamp);
      if(failure.error)throw Error();
    }
    const current=await db.from("esmm_provider_ledger").select("state,provider_report_status")
      .eq("organization_id",org).eq("id",row.id).single();
    if(current.error)throw Error();
    const report=current.data.provider_report_status;
    if(current.data.state!=="provider_confirmed"||["WaitingForSending","Sending"].includes(report))return;
    const admins=await db.from("profiles").select("id").eq("organization_id",org)
      .eq("is_active",true).in("role",["owner","admin"]);
    if(!admins.data?.length)throw Error();
    const result=await createNotification({
      organizationId:org,recipientProfileIds:admins.data.map(p=>p.id),category:"finance",
      title:String(report).startsWith("Error")?"e-SMM raporunda GİB hatası":"e-SMM kontrolü tamamlanamadı",
      body:"Fatura Merkezi’nde makbuzu inceleyin. Yeniden kesmeyin.",
      targetPath:id?"/odeme-bilgileri/belgeler?requestId="+id:"/fatura-merkezi?tab=created",
      notificationType:"esmm_check_failed",severity:"error",priority:"high",push:true,
      dedupeKey:"esmm-check:"+row.id+":"+report
    });
    if(!result.ok)throw Error();
  }
  const rows=batch.data||[];
  for(let i=0;i<rows.length && Date.now()-started<16000;i+=2){
    await Promise.all(rows.slice(i,i+2).map(row=>inspect(row).catch(()=>console.error("e-SMM kontrolü başarısız."))));
  }
}
