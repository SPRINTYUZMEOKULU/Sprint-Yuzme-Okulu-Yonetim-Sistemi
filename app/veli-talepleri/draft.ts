"use server";

import { requireProfile } from "@/lib/auth/profile";
import { assistantProviderConfigured, generateAssistantText } from "@/lib/assistant/provider";
import { classify, replies } from "@/lib/guardian/reply-draft";
import { createClient } from "@supabase/supabase-js";

export async function suggestReply(id:string, version:string, brief:boolean){
 const user=await requireProfile(["owner","admin","branch_manager","registration_staff","accounting","coach"]);
 if(!user.organization_id || typeof id!=="string" || !/^[a-f0-9-]{36}$/i.test(id))return null;
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const [req,thread]=await Promise.all([
   db.from("guardian_requests").select("category,description,updated_at").eq("id",id).eq("organization_id",user.organization_id).maybeSingle(),
   db.from("guardian_request_replies").select("body").eq("organization_id",user.organization_id).eq("request_id",id).eq("sender_role","guardian").order("created_at",{ascending:false}).limit(1)
 ]);
 if(req.error||thread.error||!req.data||version!==req.data.updated_at)return null;
 const topic=classify(thread.data?.[0]?.body||req.data.description||"",req.data.category);
 const base=replies[topic];
 if(assistantProviderConfigured()){
   try{
    const body=await generateAssistantText("Türkçe bir yüzme okulu adına veliye kısa ve samimi bir yanıt yaz. Sadece verilen metni yeniden ifade et. Hitap, imza, kişi adı, tarih, sayı, bağlantı, taahhüt, sağlık tavsiyesi, ödeme veya telafi onayı ekleme. Düz metin.",(brief?"Tek cümle. ":"İki kısa cümle. ")+base);
    if(body.length<=650&&!/https?:|\d|\[|onaylandı|kabul edildi|garanti/i.test(body))return {body,model:true};
   }catch{}
 }
 const short={
   support:"Nazik sözleriniz ve yardım teklifiniz için tüm ekibimiz adına çok teşekkür ederiz.",
   thanks:"Güzel sözleriniz için tüm ekibimiz adına teşekkür ederiz.",
   schedule:"Ders programını kontrol edip uygun seçenekleri sizinle paylaşacağız.",
   absence:"Bilgi verdiğiniz için teşekkür ederiz, ders planını kontrol edip size dönüş yapacağız.",
   payment:"Ödeme kayıtlarını inceleyip size bilgi vereceğiz.",
   complaint:"Geri bildiriminizi ekibimizle değerlendirip size dönüş yapacağız.",
   general:"Mesajınızı aldık, konuyu inceleyip size bilgi vereceğiz."
 };
 return {body:brief?short[topic]:base,model:false};
}
