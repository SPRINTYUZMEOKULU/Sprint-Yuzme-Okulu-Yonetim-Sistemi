import { after } from "next/server";
import { monitorReceipts } from "@/lib/invoicing/monitor-receipts";
import { runFirstLessonBackground } from "@/lib/notifications/first-lesson-background";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { authorizedCron } from "@/lib/notifications/cron-auth";
import { runAttendanceBackground } from "@/lib/notifications/attendance-background";
import { runRegistrationBackground } from "@/lib/notifications/registration-background";
import { runPersonnelBackground } from "@/lib/notifications/personnel-background";
import { runPaymentBackground } from "@/lib/notifications/payment-background";
import { runRenewalBackground } from "@/lib/notifications/renewal-background";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request){
 const secret=process.env.CRON_SECRET;
 const auth=request.headers.get("authorization");
 const denied=()=>NextResponse.json({ok:false,error:"Yetkisiz istek."},{status:401});
 if(!auth||!auth.startsWith("Bearer ")||auth.length<39||auth.length>4096)return denied();
 try{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)throw new Error("Sunucu veritabanı ayarları eksik.");
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  if(!authorizedCron(auth,secret)){
   // Validate the database scheduler's own credential without returning Vault contents.
   const check=await client.rpc("sprint_scheduler_matches",{p_digest:createHash("sha256").update(auth).digest("hex")});
   if(check.error||check.data!==true)return denied();
  }
  if(new URL(request.url).searchParams.get("check")==="1")return NextResponse.json({ok:true,configured:true,check:true});
  after(async()=>{
    try { await monitorReceipts(); }
    catch { console.error("e-SMM durum takibi tamamlanamadı."); }
  });
  const {data:profiles,error}=await client.from('profiles').select('organization_id').eq('is_active',true).in('role',['owner','admin']);
  if(error)throw error;
  const clock=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
  const part=(t:string)=>clock.find(p=>p.type===t)?.value||'';
  const date=`${part('year')}-${part('month')}-${part('day')}`,minutes=Number(part('hour'))*60+Number(part('minute'));
  const results=[];
  for(const org of new Set((profiles||[]).map(p=>p.organization_id).filter(Boolean))){const {error:syncError}=await client.rpc('sync_scheduled_used_lessons',{p_organization_id:org});if(syncError)throw new Error('Ders sayaçları güncellenemedi.');results.push(await runAttendanceBackground(client,org,date,minutes));results.push(await runRegistrationBackground(client,org));results.push(await runPersonnelBackground(client,org,date,minutes));results.push(await runPaymentBackground(client,org,date));results.push(await runRenewalBackground(client,org));
    results.push(await runFirstLessonBackground(client,org));
  }
  return NextResponse.json({ok:true,date,organizations:new Set((profiles||[]).map(p=>p.organization_id).filter(Boolean)).size,created:results.reduce((n,r)=>n+r.created,0),resolved:results.reduce((n,r)=>n+r.resolved,0),pushSent:results.reduce((n,r)=>n+r.pushSent,0),pushFailed:results.reduce((n,r)=>n+r.pushFailed,0)});
 }catch(error){console.error('SprintOS background attendance failed:',error instanceof Error?error.message:'unknown');return NextResponse.json({ok:false,error:"Arka plan yoklama kontrolü tamamlanamadı."},{status:500});}
}
