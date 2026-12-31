import { cache } from "react";
import "server-only";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { hasDocumentDetails } from "@/lib/payments/document-state";

export async function paymentForms(archive = false) {
  const profile = await requireProfile(["owner", "admin", "accounting"]);
  if (!profile.organization_id) throw new Error("Kurum bulunamadı");
  const db = documentAdmin();
  const {period,branches}=await paymentContext(profile.organization_id);
  if(period.error) throw new Error("Dönem bilgisi yüklenemedi.");
  if (branches.error) throw new Error("Şubeler yüklenemedi.");
  const branchNames = new Map(branches.data.map(branch => [branch.id, String(branch.name)] as const));
  async function batch(offset: number) {
    let query = db.from("payment_document_requests")
      .select("id,enrollment_id,provider_document_id,expected_amount,payment_method,status,document_number,document_status,payment_id,form_opened_at,expires_at,link_renewed_at,created_at,student_id,recipient_entry_source,recipient_name,recipient_type,tax_identity_number,tax_office,address,city,district,postal_code,email,phone,customer_consent_at,customer_completed_at,students(first_name,last_name,guardian_name,branch_id)")
      .eq("organization_id", profile.organization_id!).neq("status","cancelled");
    if(archive && !period.data) return [];
    if(period.data) query=archive ? query.lt("created_at",period.data.visible_from) : query.gte("created_at",period.data.visible_from);
    const result=await query
      .order("created_at",{ascending:false}).order("id").range(offset,offset+499);
    if (result.error) throw new Error("Formlar yüklenemedi");
    return result.data.map(row => {
      const person = Array.isArray(row.students) ? row.students[0] : row.students;
      return {...row, guardian: String(person?.guardian_name || ""), branchId: String(person?.branch_id || ""), branch: branchNames.get(person?.branch_id) || "", name: [person?.first_name,person?.last_name].filter(Boolean).join(" "), complete: hasDocumentDetails(row)};
    });
  }
  const rows = await batch(0);
  for (let offset=500; rows.length===offset; offset+=500) rows.push(...await batch(offset));
  const sends=new Map<string,string>(), manual=new Set<string>(), approvals=new Map<string,string>();
  const payments=new Map<string,{enrollment_id:string|null;currency:string;received_at:string;amount:number;payment_method:string;payment_status:string;cancelled_at:string|null;student_id:string}>();
  const org=profile.organization_id;
  for(let start=0;start<rows.length;start+=100){
    const part=rows.slice(start,start+100);
    const ids=part.map(r=>r.id);
    const paidIds=part.flatMap(r=>r.payment_id?[r.payment_id]:[]);
    const [refs,pre,pay]=await Promise.all([
      db.from("manual_esmm_reconciliation").select("request_id").eq("organization_id",org).in("request_id",ids),
      db.from("esmm_issue_approvals").select("request_id,issue_state").eq("organization_id",org).in("request_id",ids).order("approved_at"),
      paidIds.length?db.from("student_payments").select("id,student_id,enrollment_id,currency,received_at,amount,payment_method,payment_status,cancelled_at").eq("organization_id",org).in("id",paidIds):Promise.resolve({data:[],error:null})
    ]);
    if(refs.error||pre.error||pay.error) throw new Error("Belge durumu kontrol edilemedi.");
    for(const m of refs.data||[]) manual.add(m.request_id);
    for(const a of pre.data||[]) approvals.set(a.request_id,a.issue_state);
    for(const p of pay.data||[]) payments.set(p.id,p);
    for(let offset=0;;offset+=500){
      const sent=await db.from("message_logs").select("metadata,sent_at,student_id")
        .eq("organization_id",org).eq("template_key","secure_payment_link").eq("status","sent")
        .in("metadata->>document_request_id",ids).order("sent_at",{ascending:false}).order("id").range(offset,offset+499);
      if(sent.error) throw new Error("Gönderim geçmişi yüklenemedi.");
      for(const m of sent.data){
        const id=String(m.metadata?.document_request_id||"");
        if(m.sent_at && !sends.has(id) && part.some(r=>r.id===id && r.student_id===m.student_id && (!r.link_renewed_at || Date.parse(m.sent_at!)>=Date.parse(r.link_renewed_at)))) sends.set(id,m.sent_at);
      }
      if(sent.data.length<500)break;
    }
  }
  return rows.map(r=>{
    const p=payments.get(r.payment_id);
    const paid=Boolean(p && p.student_id===r.student_id && p.payment_status==="received" && !p.cancelled_at);
    const mismatch=!r.payment_id ? "" : !p || !paid ? "Tahsilat doğrulanamadı." :
      !["bank_transfer","eft"].includes(p.payment_method) ? (p.payment_method==="cash"?"Kasada nakit, talepte banka ödemesi görünüyor.":"Ödeme yöntemi banka transferi değil.") :
      !r.enrollment_id || r.enrollment_id!==p.enrollment_id ? "Kayıt dönemi eşleşmiyor." :
      p.currency!=="TRY" || !(Number(p.amount)>0) || (r.expected_amount!=null && Number(r.expected_amount)!==Number(p.amount)) ? "Tutar veya para birimi uyuşmuyor." : "";
    return {...r, mismatch, paid, paymentDate:paid?p?.received_at:null, sentAt:sends.get(r.id), manual:manual.has(r.id),
      approval:approvals.get(r.id),expected_amount:paid?p?.amount:r.expected_amount,payment_method:paid?p?.payment_method:r.payment_method};
  });
}
export function matchesForm(complete:boolean, filter:string) {
  return filter==="eksik" ? !complete : filter==="tam" ? complete : true;
}

export function matchesContact(row: {name: string; guardian: string; branchId: string}, query: string, branch: string) {
  const normalize=(s:string)=>s.trim().toLocaleLowerCase("tr-TR").replace(/ı/g,"i").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ");
  const search = normalize(query);
  return (!branch || row.branchId === branch) && [row.name, row.guardian].some(name => normalize(name).includes(search));
}

export type Gap = {id:string; student:string; name:string; guardian:string; branchId:string; branch:string; date:string; amount:number|null; method:string; hasForm:boolean; iban:boolean};
export async function paymentGaps(forms:Awaited<ReturnType<typeof paymentForms>>|ReturnType<typeof paymentForms>):Promise<Gap[]> {
  const profile=await requireProfile(["owner","admin","accounting"]);
  const org=profile.organization_id;
  if(!org) throw new Error("Kurum bulunamadı");
  const db=documentAdmin();
  const {period,branches}=await paymentContext(org);
  if(period.error || branches.error) throw new Error("Dönem veya şubeler yüklenemedi.");
  const from=period.data?.visible_from || "1970-01-01T00:00:00Z";
  const names=new Map<string,string>(branches.data.map(b=>[b.id,String(b.name)] as [string,string]));
  const gaps:Gap[]=[];

  const paid=new Set<string>();
  const messages=new Map<string,Gap>();
  function contact(row:any) {
    const s=Array.isArray(row.students)?row.students[0]:row.students;
    return {student:String(row.student_id),name:[s?.first_name,s?.last_name].filter(Boolean).join(" "),guardian:String(s?.guardian_name||""),branchId:String(s?.branch_id||""),branch:names.get(s?.branch_id)||""};
  }
  async function loadMessages(){
  for(let start=0;;start+=300){
    const result=await db.from("message_logs").select("id,student_id,prepared_at,students(first_name,last_name,guardian_name,branch_id)")
      .eq("organization_id",org).eq("template_key","bank_info").eq("status","sent").not("student_id","is",null)
      .gte("prepared_at",from).order("prepared_at",{ascending:false}).order("id").range(start,start+299);
    if(result.error) throw new Error("IBAN geçmişi yüklenemedi.");
    for(const m of result.data)if(m.student_id && !messages.has(m.student_id))
      messages.set(m.student_id,{...contact(m),id:m.id,date:m.prepared_at,amount:null,method:"iban",hasForm:false,iban:true});
    if(result.data.length<300)break;
  }
  }
  async function loadTransfers(){
  for(let start=0;;start+=300){
    const result=await db.from("student_payments").select("id,student_id,amount,received_at,payment_method,students(first_name,last_name,guardian_name,branch_id)")
      .eq("organization_id",org).in("payment_method",["bank_transfer","eft"]).eq("payment_status","received").is("cancelled_at",null)
      .eq("currency","TRY").gt("amount",0).gte("received_at",from).order("received_at",{ascending:false}).order("id").range(start,start+299);
    if(result.error) throw new Error("Tahsilatlar yüklenemedi.");
    if(!result.data.length)break;
    const ids=result.data.map(p=>p.id);
    const [links,manual]=await Promise.all([
      db.from("payment_document_requests").select("payment_id").eq("organization_id",org).in("payment_id",ids),
      db.from("manual_esmm_reconciliation").select("payment_id").eq("organization_id",org).in("payment_id",ids)
    ]);
    if(links.error || manual.error)throw new Error("Eşleşmeler doğrulanamadı.");
    const linked=new Set([...links.data,...manual.data].map(x=>x.payment_id));
    for(const p of result.data){
      paid.add(p.student_id);
      if(!linked.has(p.id))gaps.push({...contact(p),id:p.id,date:p.received_at,amount:Number(p.amount),method:p.payment_method,hasForm:false,iban:false});
    }
    if(result.data.length<300)break;
  }
  }
  const [rows]=await Promise.all([forms,loadMessages(),loadTransfers()]);
  const known=new Set(rows.map(r=>r.student_id));
  for(const gap of gaps){
    gap.hasForm=known.has(gap.student);
    gap.iban=messages.has(gap.student);
  }
  for(const [id,m] of messages)if(!paid.has(id)&&!known.has(id))gaps.push(m);
  return gaps;
}

// Only reuse lookups during the current server render, scoped to the verified organization.
const paymentContext = cache(async (org:string) => {
 const db=documentAdmin();
 const [period,branches]=await Promise.all([
   db.from("secure_payment_periods").select("visible_from").eq("organization_id",org).maybeSingle(),
   db.from("branches").select("id,name").eq("organization_id",org)
 ]);
 return {period,branches};
});
