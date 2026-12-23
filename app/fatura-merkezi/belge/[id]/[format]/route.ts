import {createHash} from "node:crypto";
import { invoiceObject, invoicePdfResponse, isInvoiceId } from "@/lib/payments/guardian-invoices";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
export async function GET(_request:Request,{params}:{params:Promise<{id:string;format:string}>}) {
  const profile=await requireProfile(["owner","admin","accounting"]);
  const {id,format}=await params;
  if(!profile.organization_id||!isInvoiceId(id)||!["pdf","xml"].includes(format))return new NextResponse("Belge bulunamadı.",{status:404});
  if(new URL(_request.url).searchParams.get("archive")==="1"){
   const org=profile.organization_id,db=documentAdmin();
   if(!["owner","admin"].includes(profile.role))return new NextResponse(null,{status:403});
   const {data:a}=await db.from("esmm_issue_approvals").select("id,provider_ettn").eq("organization_id",org).eq("request_id",id).eq("issue_state","issued").single();
   if(!a)return new NextResponse(null,{status:404});
   const {data:l}=await db.from("esmm_provider_ledger").select("id,pdf_storage_path,xml_storage_path,pdf_sha256,xml_sha256").eq("organization_id",org).eq("approval_id",a.id).eq("ettn",a.provider_ettn).eq("state","gib_accepted").single();
   const path=format==="pdf"?l?.pdf_storage_path:l?.xml_storage_path;
   if(!l||path!==org+"/"+l.id+"/"+a.provider_ettn+"/receipt."+format)return new NextResponse("Arşiv henüz hazır değil.",{status:404});
   const {data:file}=await db.storage.from("sprint-esmm-private").download(path);
   if(!file||createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex")!==(format==="pdf"?l.pdf_sha256:l.xml_sha256))return new NextResponse("Dosya doğrulanamadı.",{status:409});
   return new NextResponse(file,{headers:{"Cache-Control":"private, no-store","Content-Type":"application/octet-stream","Content-Disposition":"attachment; filename=makbuz."+format,"X-Content-Type-Options":"nosniff"}});
  }
  const {data,error}=await documentAdmin().from("payment_document_requests").select("document_pdf_url,document_xml_url").eq("organization_id",profile.organization_id).eq("id",id).maybeSingle();
  const target=format==="pdf"?data?.document_pdf_url:data?.document_xml_url;
  if(error||!target)return new NextResponse("Belge henüz hazır değil.",{status:404});
  const object = format === "pdf" ? invoiceObject(target, profile.organization_id, id) : null;
  if (object) return invoicePdfResponse(object.path, false);
  try { const url=new URL(target);if(url.protocol!=="https:"||url.username||url.password||!["isnet.net.tr","nettefatura.com.tr"].some(host=>url.hostname===host||url.hostname.endsWith(`.${host}`)))throw Error();return NextResponse.redirect(url, {status:303,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}}); }catch{return new NextResponse("Belge bağlantısının sağlayıcı adresi doğrulanmalı.",{status:409});}
}
