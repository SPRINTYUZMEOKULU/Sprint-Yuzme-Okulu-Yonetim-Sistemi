import {createHash} from "node:crypto";
import {settingsAdmin} from "@/lib/settings/server";
import {verifyTarget} from "@/lib/messaging/verify-target";
import {NextResponse} from "next/server";
import {requireProfile} from "@/lib/auth/profile";
import {createClient} from "@/lib/supabase/server";

const roles=["owner","admin","branch_manager","registration_staff"] as const;
function mobile(value:string|null){
  const digits=String(value||"").replace(/\D/g,"").replace(/^(?:0090|90|0)(?=5\d{9}$)/,"");
  return /^5\d{9}$/.test(digits)?"90"+digits:"";
}
function fail(message:string,status=400){return NextResponse.json({message},{status});}
type Choice={name:string;language:string;text:string;category:string;unit:number};
function approved(rows:any[]):Choice[]{
  return rows.flatMap(t=>{
    if(t.status!=="APPROVED"||!["UTILITY","MARKETING"].includes(t.category)||!/^tr(?:_TR)?$/.test(t.language)||!Array.isArray(t.components)||t.components.length!==1)return [];
    const part=t.components[0];
    if(part.type!=="BODY"||!part.text||part.text.includes("{{"))return [];
    return [{name:t.name,language:t.language,text:part.text,category:t.category,unit:t.category==="UTILITY"?9:109}];
  });
}
export async function POST(request:Request){
  const profile=await requireProfile([...roles]);
  const org=profile.organization_id;
  if(!org||!profile.is_active)return fail("Yetki bulunamadı.",403);
  const body=await request.json().catch(()=>null);
  const preview=body?.action==="preview";
  if(!preview&&body?.action!=="send")return fail("Önce ücretli gönderimi önizleyin.");
  const ids:string[]=body.ids;
  if(!Array.isArray(ids)||!ids.length||ids.length>(preview?1000:5)||ids.some(x=>typeof x!=="string"||!/^[a-f0-9-]{36}$/i.test(x)))return fail("Alıcı listesini kontrol edin.");
  const db=await createClient();
  const contacts=new Map<string,string>();
  for(let i=0;i<ids.length;i+=80){
    const batch=ids.slice(i,i+80);
    if(!await verifyTarget(db,org,batch,body.target??"all",body.targetBranch))return fail("Hedef kitle değişti. Yeniden kontrol edin.",409);
    const students=await db.from("students").select("id,phone,guardian_phone").eq("organization_id",org).eq("status","active").eq("is_active",true).eq("is_deleted",false).in("id",batch);
    if(students.error||students.data?.length!==batch.length)return fail("Kursiyerler doğrulanamadı.",409);
    const consents=await settingsAdmin().from("registration_consents")
      .select("student_id,registration_for,whatsapp_permission,guardian:form_snapshot->guardian->>phone,adult:form_snapshot->student->>phone")
      .eq("organization_id",org).in("student_id",batch)
      .order("accepted_at",{ascending:false,nullsFirst:false}).order("created_at",{ascending:false}).order("id",{ascending:false});
    if(consents.error)return fail("WhatsApp izinleri doğrulanamadı.",503);
    for(const s of students.data||[]){
      const c=consents.data?.find(r=>r.student_id===s.id);
      if(c?.whatsapp_permission!==true)continue;
      const child=c.registration_for==="child";
      if(!child&&(body.bulletin||c.registration_for!=="adult"))continue;
      const number=mobile(child?s.guardian_phone:s.phone);
      if(number&&mobile(String(child?c.guardian:c.adult))===number)contacts.set(s.id,number);
    }
  }
  const unique=new Map<string,string>();
  for(const id of ids){const phone=contacts.get(id);if(phone&&!unique.has(phone))unique.set(phone,id);}
  const recipients=Array.from(unique,([phone,id])=>({phone,id}));
  const token=process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const sender=process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const account=process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim();
  const version=process.env.WHATSAPP_GRAPH_VERSION?.trim()||"v23.0";
  const base="https://graph.facebook.com/"+version+"/";
  const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  let choices:Choice[]=[];
  let reason="";
  if(!sender||!token||!account)reason="Meta bağlantısı tamamlanmadı. Ücretli gönderim kapalı.";
  else try{
    const res=await fetch(base+account+"/message_templates?fields=name,language,status,category,components&limit=100",{headers,cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw Error();
    choices=approved((await res.json()).data);
    if(!choices.length)reason="Meta’da onaylı, değişkensiz Türkçe metin şablonu bulunamadı.";
  }catch{reason="Meta şablonları doğrulanamadı. Gönderim kapalı.";}
  if(preview)return NextResponse.json({reason,choices,recipients,excluded:ids.length-contacts.size,shared:contacts.size-unique.size});
  if(reason||!sender||!token||!account)return fail(reason,503);
  const choice=choices.find(c=>c.name===body.choice?.name&&c.language===body.choice.language&&c.text===body.choice.text&&c.category===body.choice.category&&c.unit===body.choice.unit);
  if(!choice||body.approved!==true||!Number.isInteger(body.total)||body.total<ids.length||body.total>1000||body.cost!==choice.unit*body.total||!(/^[0-9a-f-]{36}$/i.test(body.campaign||"")))return fail("Şablon veya tutar değişti. Yeniden onaylayın.",409);
  if(choice.category==="MARKETING"&&body.marketingConsent!==true)return fail("Tanıtım izni doğrulanmadı.",403);
  if(recipients.length!==ids.length||recipients.some((r,i)=>r.phone!==body.phones?.[i]))return fail("Numara veya izin değişti. Alıcıları kontrol edin.",409);
  let sent=0,failed=0,unknown=0,skipped=0;
  for(const {id,phone} of recipients){
    const hash=createHash("sha256").update(JSON.stringify([org,choice.name,choice.text,phone,new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"})])).digest("hex");
    const key=[hash.slice(0,8),hash.slice(8,12),"5"+hash.slice(13,16),"a"+hash.slice(17,20),hash.slice(20,32)].join("-");
    const metadata={source:"smart_ready_messages",provider:"meta_whatsapp_cloud_api",campaign:body.campaign,category:choice.category,approved_units:body.cost,marketing_consent:body.marketingConsent===true};
    const claim=await db.from("message_logs").insert({id:key,organization_id:org,student_id:id,channel:"whatsapp",recipient:phone,template_key:choice.name,subject:"WhatsApp · "+choice.name,message_body:choice.text,prepared_by:profile.id,prepared_at:new Date().toISOString(),status:"prepared",metadata});
    if(claim.error){if(claim.error.code==="23505"){skipped++;continue;}return fail("Gönderim kaydı açılamadı. Geçmişi kontrol edin.",503);}
    try{
      const response=await fetch(base+sender+"/messages",{method:"POST",headers,signal:AbortSignal.timeout(12000),cache:"no-store",body:JSON.stringify({messaging_product:"whatsapp",to:phone,type:"template",template:{name:choice.name,language:{code:choice.language}}})});
      const data=await response.json();
      const ref=data.messages?.[0]?.id;
      const ok=Boolean(response.ok&&ref);
      if(!ok&&(response.ok||response.status>=500)){unknown++;break;}
      const at=new Date().toISOString();
      const status=ok?"sent":"failed";
      const log=await db.from("message_logs").update({status,sent_at:ok?at:null,sent_by:ok?profile.id:null,metadata:{...metadata,provider_message_id:ref||null,error_code:data.error?.code||null}}).eq("id",key).eq("organization_id",org).select("id").single();
      if(log.error){unknown++;break;}
      if(ok)sent++;else failed++;
      await Promise.all([
        db.from("student_contact_logs").insert({organization_id:org,student_id:id,contact_type:choice.name,channel:"whatsapp",recipient_phone:phone,message_text:choice.text,status,handled_by:profile.id,prepared_at:at,sent_at:ok?at:null}),
        db.from("student_activity_logs").insert({organization_id:org,student_id:id,activity_type:ok?"smart_message_sent":"smart_message_failed",title:ok?"WhatsApp · Meta kabul etti":"WhatsApp · Başarısız",description:choice.name,source_type:"smart_ready_messages",source_id:key,performed_by:profile.id,performed_at:at})
      ]).catch(()=>{});
      if(!ok)break;
    }catch{unknown++;break;}
  }
  return NextResponse.json({sent,failed,unknown,skipped});
}
