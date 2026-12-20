import {inTeam,cleanStaffName} from "@/lib/personnel/display";
import { NextRequest, NextResponse } from "next/server";
import { createClient as service } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { sessionClock,branchHasCoordinates } from "@/lib/personnel/sessions";
import { createNotification } from "@/lib/notifications/create-notification";
import { generateAssistantText } from "@/lib/assistant/provider";

const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
const fail=(error:string,status=400)=>reply({error},status);
const roles=["admin","owner","registration_staff","coach","branch_manager"];
function inside(b:any,lat:number,lon:number,accuracy:number){
 const rad=Math.PI/180, radius=Number(b.checkin_radius_m||250);
 if(!branchHasCoordinates(b)||![lat,lon,accuracy,radius].every(Number.isFinite)||accuracy<0||accuracy>radius||Math.abs(lat)>90||Math.abs(lon)>180)return false;
 const a=Math.sin((lat-b.latitude)*rad/2)**2+Math.cos(lat*rad)*Math.cos(b.latitude*rad)*Math.sin((lon-b.longitude)*rad/2)**2;
 return 12742000*Math.asin(Math.sqrt(a))<=radius;
}
async function handle(req:NextRequest){
 try {
 const write=req.method==="POST";
 if(write && (!req.headers.get("content-type")?.startsWith("application/json")||req.headers.get("sec-fetch-site")==="cross-site"))return fail("Geçersiz istek",403);
 if(Number(req.headers.get("content-length"))>3000000)return fail("Dosya çok büyük",413);
 const auth=await createClient();
 const {data:{user}}=await auth.auth.getUser();
 if(!user)return fail("Oturum açın",401);
 const db=service(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const me=user.id;
 const {data:profile}=await db.from("profiles").select("organization_id,role").eq("id",me).eq("is_active",true).single();
 const org=profile?.organization_id;
 if(!org||!roles.includes(profile?.role))return fail("Yetkisiz",403);
 const {data:staff}=await db.from("staff").select("id,first_name,all_branches").eq("auth_user_id",me).eq("organization_id",org).eq("is_active",true).eq("login_enabled",true).maybeSingle();
 if(!staff&&!["admin","owner"].includes(profile?.role))return fail("Personel hesabı gerekli",403);
 const body=write?await req.json():{};
 const mode=write?body.action:req.nextUrl.searchParams.get("view");
 const day=sessionClock().date;
 if(!write&&mode==="team"){
  if(!["owner","admin"].includes(profile.role))return fail("Yetkisiz",403);
  const [members,entries,pools,teamProfiles]=await Promise.all([
    db.from("staff").select("id,auth_user_id,first_name,last_name,title").eq("organization_id",org).eq("is_active",true).order("first_name"),
    db.from("pool_arrivals").select("staff_id,branch_id,arrived_at").eq("organization_id",org).eq("arrival_day",day).order("arrived_at",{ascending:false}),
    db.from("branches").select("id,name").eq("organization_id",org),
    db.from("profiles").select("id").eq("organization_id",org).eq("is_active",true).in("role",[...roles,"accounting"])
  ]);
  if(teamProfiles.error||members.error||entries.error||pools.error)return fail("Ekip yüklenemedi",503);
  const allowedStaff=new Set(teamProfiles.data.map(g=>g.id));
  return reply({team:members.data.filter(m=>inTeam(m.title)&&(!m.auth_user_id||allowedStaff.has(m.auth_user_id))).map(m=>({id:m.id,name:[m.first_name,m.last_name].map(cleanStaffName).filter(Boolean).join(" "),role:m.title,visits:entries.data.filter(e=>e.staff_id===m.id).map(e=>({time:e.arrived_at,pool:pools.data.find(b=>b.id===e.branch_id)?.name||"Havuz"}))}))});
 }
 if(mode==="arrival" || mode==="check" || mode==="home"){
  if(!staff)return reply({branches:[]});
  let branches=db.from("branches").select("id,name,latitude,longitude,checkin_radius_m").eq("organization_id",org).eq("is_active",true);
  if(!staff.all_branches){
   const {data,error}=await db.from("staff_branches").select("branch_id").eq("organization_id",org).eq("staff_id",staff.id);
   if(error)throw error;
   branches=branches.in("id",data.map(b=>b.branch_id));
  }
  const {data:sites,error}=await branches.order("name");
  if(error)throw error;
  if(!write){
   const {data:rows,error:e}=await db.from("pool_arrivals").select("branch_id,arrived_at").eq("organization_id",org).eq("staff_id",staff.id).eq("arrival_day",day);
   if(e)throw e;
   return reply({branches:sites.map(b=>({id:b.id,name:b.name,time:rows.find(r=>r.branch_id===b.id)?.arrived_at}))});
  }
  const site=sites.find(s=>s.id===body.branch);
  if(!site||!inside(site,body.latitude,body.longitude,body.accuracy))return fail("Havuz konumu doğrulanamadı. Tesisteyken hassas konumla tekrar deneyin.");
  if(mode==="check")return reply({message:site.name+" · Konum uygun. Test tamamlandı, giriş kaydedilmedi."});
  const {data:managers,error:err}=await db.from("profiles").select("id").eq("organization_id",org).eq("is_active",true).in("role",["owner","admin"]).neq("id",me);
  if(err)throw err;
  const {data:row,error:insertError}=await db.from("pool_arrivals").upsert({organization_id:org,staff_id:staff.id,branch_id:site.id,arrival_day:day},{ignoreDuplicates:true,onConflict:"organization_id,staff_id,branch_id,arrival_day"}).select("id,arrived_at").maybeSingle();
  if(insertError)throw insertError;
  if(!row)return reply({message:"Bugünkü girişiniz daha önce kaydedildi."});
  const first=String(staff.first_name||"Personel").trim().replace(/\s+hoca$/i,"").toLocaleLowerCase("tr-TR");
  const title=first.replace(/(^|\s)\S/g,c=>c.toLocaleUpperCase("tr-TR"))+" Hoca havuza geldi";
  const time=new Date(row.arrived_at).toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"});
  let notified=false;
  if(managers.length)try{
   const report=await createNotification({organizationId:org,title,body:site.name+" · "+time+" · Konum doğrulandı",category:"staff",notificationType:"pool_arrival",dedupeKey:"arrival:"+row.id,recipientProfileIds:managers.map(m=>m.id),push:true,targetPath:"/bildirimler",createdBy:me});
   notified=report.notificationIds.length>0;
  }catch{console.error("Havuz bildirimi oluşturulamadı",row.id)}
  return reply({message:"Giriş kaydedildi · "+time+(notified?"":" · Yönetim bildirimi doğrulanamadı")});
 }
 if(write&&mode==="template"){
  const reason=body.absent===true?"derse katılmayan öğrencinin velisiyle görüşülmesini ve dönüş yapılmasını":"ders sonrası durumun incelenip dönüş yapılmasını";
  const text=await generateAssistantText("Türkçe, samimi ve kısa bir kurum içi mesaj yaz. İsim, tarih, selamlama, durumun nedeni veya imza ekleme. Yalnız iki cümle metin döndür.",reason+" ekip arkadaşından rica et.");
  return reply({text:text.trim().slice(0,500)});
 }
 if(write&&mode==="draft"){
  const scores=body.scores;
  const skills=["Suya uyum","Kayma","Nefes kontrolü","Ayak vuruşu","Serbest stil","Sırtüstü","Kurbağalama","Kelebek","Dönüşler","Çıkışlar","Dayanıklılık","Teknik","Tempo"];
  if(!Array.isArray(scores)||!scores.length||scores.length>14||scores.some(x=>!skills.includes(x?.skill)||!["Başlanmadı","Gelişiyor","İyi","Çok iyi"].includes(x?.value)))return fail("Becerileri işaretleyin.");
  const distance=Number(body.distance);
  const text=await generateAssistantText("Yüzme antrenörüsün. Yalnız verilen gözlemlere dayalı Türkçe karne metni yaz. İlerleme, geçmiş, ad veya derece uydurma. Hedefi öneri olarak ifade et. Yalnız JSON döndür, strengths, focus, goal anahtarları birer kısa metin olsun.",JSON.stringify({scores:scores.map(x=>[x.skill,x.value]),metre:distance>0&&distance<=20000?distance:null}));
  const fields=JSON.parse(text.replace(/^```(?:json)?|```$/g,"").trim());
  if(!["strengths","focus","goal"].every(key=>typeof fields[key]==="string"&&fields[key].trim()&&fields[key].length<=900))throw Error();
  return reply({fields});
 }
 const {data:people,error:pe}=await db.from("profiles").select("id,full_name,role").eq("organization_id",org).eq("is_active",true).in("role",roles).neq("id",me);
 if(pe)throw pe;
 const {data:enabled,error:se}=await db.from("staff").select("auth_user_id").eq("organization_id",org).eq("login_enabled",true).eq("is_active",true);
 if(se)throw se;
 const contacts=people.filter(p=>["owner","admin"].includes(p.role)||enabled.some(e=>e.auth_user_id===p.id));
 const peer=String(write?body.peer||"":req.nextUrl.searchParams.get("peer")||"");
 if(!peer&&!write){
  const {data,error}=await db.from("team_inbox").select("sender_id").eq("organization_id",org).eq("recipient_id",me).is("read_at",null).limit(500);
  if(error)throw error;
  return reply({contacts:contacts.map(p=>({...p,unread:data.filter(m=>m.sender_id===p.id).length}))});
 }
 if(!contacts.some(p=>p.id===peer))return fail("Alıcıya erişilemiyor",403);
 const messages=()=>db.from("team_inbox").select("id,body,mime,sender_id,created_at,read_at").eq("organization_id",org).or(`and(sender_id.eq.${me},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${me})`);
 if(!write){
  if(mode==="audio"){
   const {data}=await db.from("team_inbox").select("voice,mime").eq("organization_id",org).eq("id",req.nextUrl.searchParams.get("id")).or(`and(sender_id.eq.${me},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${me})`).single();
   if(!data?.voice)return fail("Ses bulunamadı",404);
   return new NextResponse(new Uint8Array(Buffer.from(data.voice,"base64")),{headers:{"Content-Type":data.mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }
  const {data,error}=await messages().order("created_at",{ascending:false}).limit(60);
  if(error)throw error;
  return reply({rows:data.reverse()});
 }
 if(mode==="read"){
  const {error}=await db.from("team_inbox").update({read_at:new Date().toISOString()}).eq("organization_id",org).eq("sender_id",peer).eq("recipient_id",me).in("id",body.ids.slice(0,60)).is("read_at",null);
  if(error)throw error;
  return reply({ok:true});
 }
 const message=String(body.text||"").trim(),voice=body.voice||null;
 if(!["send","transcribe"].includes(mode)||message.length>2000||(!message&&!voice))return fail("Mesajınızı kontrol edin.");
 if(voice){
  if(typeof voice!=="string"||voice.length>2800000||!/^[-A-Za-z0-9+/]+=*$/.test(voice))return fail("Ses kaydı geçersiz.");
  const bytes=Buffer.from(voice,"base64");
  if(!(body.mime==="audio/mp4"&&bytes.toString("ascii",4,8)==="ftyp"||body.mime==="audio/webm"&&bytes.toString("hex",0,4)==="1a45dfa3"||body.mime==="audio/ogg"&&bytes.toString("ascii",0,4)==="OggS"))return fail("Ses biçimi desteklenmiyor.");
 }
 if(mode==="transcribe"){
  if(!voice||!process.env.OPENAI_API_KEY)return fail("Ses çözümleme yapılandırılmamış.",503);
  const form=new FormData();
  form.set("file",new Blob([new Uint8Array(Buffer.from(voice,"base64"))],{type:body.mime}),"ses."+body.mime.split("/")[1]);
  form.set("language","tr");form.set("model",process.env.SPRINT_TRANSCRIBE_MODEL||"gpt-4o-mini-transcribe");
  const r=await fetch("https://api.openai.com/v1/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+process.env.OPENAI_API_KEY},body:form,signal:AbortSignal.timeout(30000)});
  if(!r.ok)return fail("Ses çözümlenemedi.",502);
  const result=await r.json();
  return reply({text:String(result.text||"").slice(0,2000)});
 }
 const {data:sent,error}=await db.from("team_inbox").insert({organization_id:org,sender_id:me,recipient_id:peer,body:message,voice,mime:voice?body.mime:null}).select("id").single();
 if(error)throw error;
 try{await createNotification({organizationId:org,title:"Yeni kurum içi mesaj",body:"Görüşmeyi açmak için dokunun.",category:"staff",recipientProfileIds:[peer],dedupeKey:"team:"+sent.id,push:true,targetPath:"/ekip?peer="+me})}catch{console.error("Mesaj bildirimi gönderilemedi",sent.id)}
 return reply({ok:true});
 }catch{return fail("İşlem tamamlanamadı. Lütfen tekrar deneyin.",500)}
}
export const GET=handle;
export const POST=handle;
