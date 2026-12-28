import {upcomingSession} from "@/lib/compensation-session-clock";
import {landTime,landNote,landLabel,validTime} from "@/lib/students/land-session";
import {compatibleMakeupGroups} from "@/lib/lesson-operations/course";
import { sprintAgeLabel } from "@/lib/sprint-age";
import { compensationMessageDates } from "@/lib/messaging/compensation-fields";
import { loadEditedMessageBodies } from "@/lib/messaging/settings-catalog";
import { renderSprintMessage } from "@/lib/messaging/sprint-message-catalog";
import { templateFields } from "@/lib/messaging/template-fields";
import { poolClosed, currentMakeupNotice } from "@/lib/students/compensation-management";
import { revalidateStudentSurfaces } from "@/lib/students/revalidate";
import { compensationChangeMessage, compensationEndDate, latestPlannedMakeupDate, makeupPlanLabel } from "@/lib/students/compensation-message";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type Role = "owner"|"admin"|"branch_manager"|"registration_staff"|"accounting"|"coach"|"guardian"|"pending";
const manageRoles: Role[] = ["owner","admin","branch_manager"];
const deleteRoles: Role[] = ["owner","admin"];

function adminClient(){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key) throw new Error("Supabase sunucu değişkenleri eksik.");
  return createAdminClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
}
async function context(){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) return null;
  const admin=adminClient();
  const {data:profile}=await admin.from("profiles").select("id,role,organization_id,is_active").eq("id",user.id).maybeSingle();
  if(!profile?.organization_id || !profile.is_active) return null;
  return {admin,userId:user.id,role:String(profile.role) as Role,organizationId:String(profile.organization_id)};
}

async function prepareChangeMessage(ctx: NonNullable<Awaited<ReturnType<typeof context>>>, current: any, changes: any, scope:"group"|"individual"|"swim"="swim") {
  const {data:student,error:studentError}=await ctx.admin.from("students").select("id,first_name,last_name,guardian_phone,phone").eq("organization_id",ctx.organizationId).eq("id",current.student_id).maybeSingle();
  if(studentError||!student) throw new Error("Mesaj için öğrenci bilgileri okunamadı.");
  async function plan(date:string,scheduleId:string|null,groupId:string|null){
    const {data:schedule,error:scheduleError}=scheduleId?await ctx.admin.from("lesson_schedules").select("start_time,end_time,group_id").eq("organization_id",ctx.organizationId).eq("id",scheduleId).maybeSingle():{data:null,error:null};
    if(scheduleError)throw scheduleError;
    const {data:group,error:groupError}=await ctx.admin.from("training_groups").select("name,branch_id,course_type").eq("organization_id",ctx.organizationId).eq("id",schedule?.group_id||groupId).maybeSingle();
    if(groupError)throw groupError;
    const {data:branch,error:branchError}=group?.branch_id?await ctx.admin.from("branches").select("name").eq("organization_id",ctx.organizationId).eq("id",group.branch_id).maybeSingle():{data:null,error:null};
    if(branchError)throw branchError;
    return {date,time:schedule?`${String(schedule.start_time).slice(0,5)}–${String(schedule.end_time).slice(0,5)}`:null,group:group?.name,courseType:group?.course_type,branch:branch?.name};
  }
  const [previous,next]=await Promise.all([plan(current.lesson_date,current.target_schedule_id,current.target_group_id),changes.status==="cancelled"?Promise.resolve(null):plan(changes.lesson_date,changes.target_schedule_id,changes.target_group_id)]);
  let message='',land='',periodLines:string[]=[];
  const enrollmentId = current.enrollment_id || changes.enrollment_id;
  let periodDates: ReturnType<typeof compensationMessageDates> | undefined;
  if (enrollmentId) {
    const [period, lessons] = await Promise.all([
      ctx.admin.from("student_enrollments").select("planned_end_date").eq("organization_id",ctx.organizationId)
        .eq("student_id",current.student_id).eq("id",enrollmentId).single(),
      ctx.admin.from("student_compensation_lessons").select("lesson_date,status").eq("organization_id",ctx.organizationId)
        .eq("student_id",current.student_id).eq("enrollment_id",enrollmentId).eq("status","planned"),
    ]);
    if (period.error || lessons.error) throw new Error("Dönemin telafi bitiş tarihi doğrulanamadı.");
    const normalEnd = period.data.planned_end_date;
    periodDates = compensationMessageDates(normalEnd, lessons.data);
    const lastMakeup = latestPlannedMakeupDate(lessons.data);
    const plannedEnd = compensationEndDate(normalEnd, lessons.data);
    const dates = [
      normalEnd && `*Normal paket bitişi:* ${makeupPlanLabel({date:normalEnd})}`,
      lastMakeup && `*Son planlanan telafi:* ${makeupPlanLabel({date:lastMakeup})}`,
      lastMakeup && plannedEnd && `*Telafi dahil planlanan bitiş:* ${makeupPlanLabel({date:plannedEnd})}`,
    ].filter(Boolean);
    periodLines=dates.filter((d):d is string=>typeof d==='string');
  }
  if (next && current.reserved) {
    const { compensation: edited } = await loadEditedMessageBodies(ctx.admin, ctx.organizationId, ["compensation"]);
    const fields: Record<string, string | null | undefined> = {
      ogrenci_adi: [student.first_name, student.last_name].filter(Boolean).join(" "),
      telafi_tarihi: makeupPlanLabel({ date: next.date }),
      telafi_grubu: next.group,
      telafi_saati: next.time,
      ...periodDates,
    };
    if (edited && templateFields(edited).every(key => fields[key])) {
      message = renderSprintMessage(edited, fields);
    }
  }
  const adult=/yetişkin|yetiskin|adult|master/i.test(previous.courseType||next?.courseType||"");
  if(next){
   const {data:stored,error:readError}=await ctx.admin.from('student_compensation_lessons').select('note,lesson_date,target_schedule_id').eq('organization_id',ctx.organizationId).eq('id',current.id).maybeSingle();
   if(readError||!stored||stored.lesson_date!==changes.lesson_date||stored.target_schedule_id!==changes.target_schedule_id)throw Error('Program değişti.');
   land=landTime(stored.note,stored.lesson_date,stored.target_schedule_id);
   if(land&&message)message+='\n\n'+landLabel(land);
  }
  if(!message)message=compensationChangeMessage([student.first_name,student.last_name].filter(Boolean).join(" "),previous,next,Boolean(current.reserved),land,periodLines,scope);
  let recipient=String((adult?student.phone||student.guardian_phone:student.guardian_phone||student.phone)||"").replace(/\D/g,"");
  if(recipient.length===11&&recipient.startsWith("0"))recipient=`90${recipient.slice(1)}`;
  else if(recipient.length===10)recipient=`90${recipient}`;
  if(!/^\d{10,15}$/.test(recipient))recipient="";
  const {data:log,error}=await ctx.admin.from("message_logs").insert({organization_id:ctx.organizationId,student_id:current.student_id,template_key:"compensation_plan_change",channel:"whatsapp",recipient:recipient||null,subject:next?"Telafi planı güncellendi":"Telafi planı iptal edildi",message_body:message,status:"prepared",prepared_by:ctx.userId,prepared_at:new Date().toISOString(),metadata:{compensation_id:current.id,source_path:"/compensation-management",previous_plan:previous,new_plan:next,current_plan:{date:changes.lesson_date||current.lesson_date,schedule_id:changes.target_schedule_id||current.target_schedule_id,cancelled:changes.status==="cancelled"},delivery_confirmation:"prepared"}}).select("id").single();
  if(error||!log)throw new Error("Telafi kaydedildi fakat mesaj hazırlanamadı.");
  return {id:log.id,body:message,recipient,status:"prepared"};
}

async function unavailable(ctx:NonNullable<Awaited<ReturnType<typeof context>>>,date:string,id:string,custom?:{group_id:string;start_time:string;end_time:string},checkTime=true){
  const db=ctx.admin,org=ctx.organizationId;
  const slot=custom||(await db.from("lesson_schedules").select("group_id,start_time,end_time").eq("organization_id",org).eq("id",id).maybeSingle()).data;
  if(!slot?.group_id||!slot.start_time||!slot.end_time)return true;
  if(checkTime&&!upcomingSession(date,slot.start_time))return true;
  const group=await db.from("training_groups").select("branch_id").eq("organization_id",org).eq("id",slot.group_id).maybeSingle();
  if(!group.data?.branch_id)return true;
  const branch=await db.from("branches").select("name").eq("organization_id",org).eq("id",group.data.branch_id).maybeSingle();
  if(!branch.data?.name||poolClosed(branch.data.name,date,slot.start_time,slot.end_time))return true;
  if(custom)return false;
  const cancelled=await db.from("student_activity_logs").select("id").eq("organization_id",org).eq("source_id",id)
    .eq("activity_type","lesson_cancellation_compensation").eq("old_value->>cancelled_lesson_date",date).limit(1);
  return !!cancelled.error||!!cancelled.data?.length;
}
function blocked(){return NextResponse.json({ok:false,error:"Seans başlamış, iptal edilmiş veya doğrulanamamış olabilir. İleri tarihli uygun bir seans seçin."},{status:409});}

export async function GET(){
  try{
    const ctx=await context();
    if(!ctx||!manageRoles.includes(ctx.role)) return NextResponse.json({ok:false,error:"Yetkisiz."},{status:403});
    const org=ctx.organizationId;
    const [lessons,reserves,schedules,groups,branches,logs,changes,closures]=await Promise.all([
      ctx.admin.from("student_compensation_lessons").select("id,student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status,note,created_at,updated_at").eq("organization_id",org).in("status",["planned","cancelled","completed"]).order("lesson_date",{ascending:false}).limit(1000),
      ctx.admin.from("student_activity_logs").select("id,student_id,old_value,new_value,description").eq("organization_id",org).eq("activity_type","lesson_cancellation_compensation").eq("new_value->>compensation_mode","reserve").order("performed_at",{ascending:false}).limit(1000),
      ctx.admin.from("lesson_schedules").select("id,group_id,weekday,start_time,end_time,makeup_date").eq("organization_id",org).or("is_active.eq.true,makeup_date.not.is.null"),
      ctx.admin.from("training_groups").select("id,name,branch_id,course_type").eq("organization_id",org).eq("is_active",true),
      ctx.admin.from("branches").select("id,name").eq("organization_id",org).eq("is_active",true),
      ctx.admin.from("message_logs").select("id,message_body,recipient,status,metadata").eq("organization_id",org).eq("template_key","compensation_plan_change").in("status",["prepared","sent"]).order("prepared_at",{ascending:false}).limit(1000),
      ctx.admin.from("student_activity_logs").select("source_id").eq("organization_id",org).in("activity_type",["compensation_rescheduled","compensation_cancelled","compensation_reserved_planned"]).limit(1000),
      ctx.admin.from("student_activity_logs").select("source_id,old_value").eq("organization_id",org).eq("activity_type","lesson_cancellation_compensation").order("performed_at",{ascending:false}).limit(1000),
    ]);
    const error=[lessons,reserves,schedules,groups,branches,logs,changes,closures].find(result=>result.error)?.error;
    if(error) return NextResponse.json({ok:false,error:"Telafi yönetimi verileri doğrulanamadı. Lütfen yeniden deneyin."},{status:500});
    const pending=(reserves.data||[]).filter((row:any)=>!row.new_value?.compensation_date).map((row:any)=>({id:row.id,student_id:row.student_id,lesson_date:null,status:"reserved",note:row.description,target_group_id:row.new_value?.group_id,source_date:row.old_value?.cancelled_lesson_date}));
    const all=[...(lessons.data||[]),...pending];
    const ids=[...new Set(all.map((r:any)=>String(r.student_id)))];
    const names=new Map<string,any>();
    for(let offset=0;offset<ids.length;offset+=100){
      const students=await ctx.admin.from("students").select("id,first_name,last_name,student_number,birth_date").eq("organization_id",org).in("id",ids.slice(offset,offset+100));
      if(students.error) return NextResponse.json({ok:false,error:"Kursiyer bilgileri alınamadı."},{status:500});
      for(const student of students.data||[])names.set(String(student.id),{id:student.id,first_name:student.first_name,last_name:student.last_name,student_number:student.student_number,ageText:sprintAgeLabel(student.birth_date)});
    }
    const activeBranches=new Set((branches.data||[]).map((row:any)=>row.id));
    const activeGroups=(groups.data||[]).filter((row:any)=>activeBranches.has(row.branch_id));
    return NextResponse.json({ok:true,actor:ctx.userId,canDelete:deleteRoles.includes(ctx.role),closures:Array.from(new Set((closures.data||[]).map((r:any)=>r.old_value?.cancelled_lesson_date+"|"+r.source_id))),schedules:schedules.data,groups:activeGroups,branches:branches.data,
      truncated:[lessons,reserves,logs,changes].some(result=>(result.data||[]).length>=1000),
      items:all.map((row:any)=>({...row,student:names.get(String(row.student_id))||null,notification:currentMakeupNotice(row,logs.data||[]),canPrepare:(changes.data||[]).some((event:any)=>event.source_id===row.id)}))});
  }catch(e){return NextResponse.json({ok:false,error:e instanceof Error?e.message:"Telafiler alınamadı."},{status:500});}
}

export async function PATCH(request:NextRequest){
  try{
    const ctx=await context();
    if(!ctx||!manageRoles.includes(ctx.role)) return NextResponse.json({ok:false,error:"Yetkisiz."},{status:403});
    const body=await request.json(); const id=String(body?.id||"");
    if(!id) return NextResponse.json({ok:false,error:"Telafi kaydı seçilmedi."},{status:400});
    const {data:current}=await ctx.admin.from("student_compensation_lessons").select("id,student_id,enrollment_id,status,lesson_date,target_group_id,target_schedule_id,note,updated_at").eq("id",id).eq("organization_id",ctx.organizationId).maybeSingle();
    if(!current) return NextResponse.json({ok:false,error:"Telafi kaydı bulunamadı."},{status:404});
    const restoring=body.action==="restore";
    if(restoring?current.status!=="cancelled":current.status!=="planned") return NextResponse.json({ok:false,error:"Yalnızca bekleyen telafi iptal edilebilir."},{status:409});
    const moving=body.action === "reschedule" || restoring;
    if(!["reschedule","cancel","restore"].includes(body.action)) return NextResponse.json({ok:false,error:"Geçersiz işlem."},{status:400});
    if(!restoring&&current.target_schedule_id&&current.lesson_date){
      const used=await ctx.admin.from("attendance_records").select("id").eq("organization_id",ctx.organizationId)
        .eq("student_id",current.student_id).eq("schedule_id",current.target_schedule_id).eq("lesson_date",current.lesson_date).limit(1);
      if(used.error||used.data?.length)return NextResponse.json({ok:false,error:"Mevcut seansın yoklamasını kontrol edin. Telafi değiştirilmedi."},{status:409});
    }
    const now=new Date().toISOString();
    let changes: Record<string, unknown>={status:"cancelled",updated_at:now};
    if(moving){
      const date=String(body.lesson_date||""), scheduleId=String(body.target_schedule_id||"");
      const parsed=new Date(`${date}T12:00:00Z`);
      const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date());
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date||date<today)
        return NextResponse.json({ok:false,error:"Bugün veya ileri bir tarih seçin."},{status:400});
      const {data:schedule}=await ctx.admin.from("lesson_schedules").select("id,group_id,weekday,start_time").eq("id",scheduleId).eq("organization_id",ctx.organizationId).eq("is_active",true).maybeSingle();
      if(!schedule || (Number(schedule.weekday)%7)!==parsed.getUTCDay()) return NextResponse.json({ok:false,error:"Seans seçilen günle eşleşmiyor."},{status:400});
      const {data:group}=await ctx.admin.from("training_groups").select("id").eq("id",schedule.group_id).eq("organization_id",ctx.organizationId).eq("is_active",true).maybeSingle();
      if(!group) return NextResponse.json({ok:false,error:"Aktif grup bulunamadı."},{status:400});
      if(!await validPair(ctx.admin,ctx.organizationId,current.target_group_id,schedule.group_id))return mismatch();
      if(await unavailable(ctx,date,scheduleId))return blocked();
      const {data:duplicate,error:duplicateError}=await ctx.admin.from("student_compensation_lessons").select("id").eq("organization_id",ctx.organizationId).eq("student_id",current.student_id).eq("lesson_date",date).eq("target_schedule_id",scheduleId).in("status",["planned","completed"]).neq("id",id).limit(1);
      if(duplicateError) throw duplicateError;
      if(duplicate?.length) return NextResponse.json({ok:false,error:"Bu seansa zaten telafi eklenmiş."},{status:409});
      const {data:attendance,error:attendanceError}=await ctx.admin.from("attendance_records").select("id").eq("organization_id",ctx.organizationId).eq("student_id",current.student_id).eq("lesson_date",date).eq("schedule_id",scheduleId).limit(1);
      if(attendanceError) throw attendanceError;
      if(attendance?.length) return NextResponse.json({ok:false,error:"Bu seansta yoklama kaydı var. Önce yoklamayı kontrol edin."},{status:409});
      const regular=await ctx.admin.from("student_enrollments").select("start_date,planned_end_date,lesson_weekdays")
        .eq("organization_id",ctx.organizationId).eq("student_id",current.student_id).eq("group_id",schedule.group_id).in("status",["active","scheduled"]);
      if(regular.error)throw regular.error;
      if(regular.data?.some((e:any)=>e.start_date<=date&&e.planned_end_date>=date&&
        (!e.lesson_weekdays?.length||e.lesson_weekdays.some((d:number)=>Number(d)%7===parsed.getUTCDay()))))
        return NextResponse.json({ok:false,error:"Bu seansta normal ders hakkı bulunuyor. Ayrı bir telafi seansı seçin."},{status:409});
      if(restoring){
        const org=ctx.organizationId;
        const [prior,period,closed,used]=await Promise.all([
          ctx.admin.from("student_activity_logs").select("id").eq("organization_id",org).eq("student_id",current.student_id).eq("source_id",id).eq("activity_type","compensation_cancelled").limit(1),
          ctx.admin.from("student_enrollments").select("id,start_date").eq("organization_id",org).eq("id",current.enrollment_id).eq("student_id",current.student_id).in("status",["active","completed"]).maybeSingle(),
          ctx.admin.from("student_activity_logs").select("id").eq("organization_id",org).eq("source_id",scheduleId).eq("activity_type","lesson_cancellation_compensation").eq("old_value->>cancelled_lesson_date",date).limit(1),
          ctx.admin.from("attendance_records").select("id").eq("organization_id",org).eq("student_id",current.student_id).eq("schedule_id",current.target_schedule_id).eq("lesson_date",current.lesson_date).limit(1)
        ]);
        if(prior.error||period.error||closed.error||used.error||!prior.data?.length||!period.data||period.data.start_date>date||closed.data?.length||used.data?.length)
          return NextResponse.json({ok:false,error:"İptal geçmişini, kayıt dönemini, yoklamayı ve seans kapanışını kontrol edin."},{status:409});
      }
      if(body.land&&(!validTime(body.land)||!upcomingSession(date,body.land)||body.land>=schedule.start_time.slice(0,5)))return badLand();
      changes={note:landNote(current.note,date,scheduleId,body.land||'')||null,...(restoring?{status:"planned"}:{}),lesson_date:date,target_schedule_id:scheduleId,target_group_id:schedule.group_id,updated_at:now};
    }
    // One row update keeps the source right and bulk peers intact; no extra credit is created.
    let mutation=ctx.admin.from("student_compensation_lessons").update(changes).eq("id",id).eq("organization_id",ctx.organizationId).eq("status",restoring?"cancelled":"planned");
    if(current.updated_at) mutation=mutation.eq("updated_at",current.updated_at);
    const {data:changed,error}=await mutation.select("id").maybeSingle();
    if(error) return NextResponse.json({ok:false,error:error.message},{status:error.code==="P0001"?409:500});
    if(!changed) return NextResponse.json({ok:false,error:"Kayıt değişmiş. Sayfayı yenileyin."},{status:409});
    const {error:logError}=await ctx.admin.from("student_activity_logs").insert({organization_id:ctx.organizationId,student_id:current.student_id,activity_type:moving?"compensation_rescheduled":"compensation_cancelled",title:restoring?"İptal edilen telafi geri alındı":moving?"Bireysel telafi planı değiştirildi":"Telafi iptal edildi",description:restoring?`İptal edilen telafi ${changes.lesson_date} için yeniden planlandı.`:moving?`${current.lesson_date} tarihli telafi ${changes.lesson_date} tarihine taşındı.`:`${current.lesson_date} tarihli telafi iptal edildi.`,old_value:current,new_value:changes,source_type:"student_compensation_lessons",source_id:id,performed_by:ctx.userId,performed_at:now});
    // Supersede unsent change notices, so old plans cannot be confirmed as current.
    const {error:supersedeError}=await ctx.admin.from("message_logs").update({status:"cancelled"}).eq("organization_id",ctx.organizationId).eq("student_id",current.student_id).eq("template_key","compensation_plan_change").eq("metadata->>compensation_id",id).eq("status","prepared");
    let notification=null, messageWarning=supersedeError?" Önceki mesaj durumu güncellenemedi; eski mesajı göndermeyin.":"";
    if(body.prepare_message === true){
      try{notification=await prepareChangeMessage(ctx,current,changes);}catch{messageWarning=" Telafi kaydedildi; mesaj hazırlanamadı. Mesajı tekrar hazırlayabilirsiniz.";}
    }
    revalidateStudentSurfaces(current.student_id);
    for(const path of ["/ders-operasyonlari","/ders-operasyonlari/gecmis","/telafi-yonetimi","/yoklama","/veli-paneli"])revalidatePath(path);
    return NextResponse.json({ok:true,notification,messageWarning,message:logError?"Telafi güncellendi; işlem geçmişi kaydedilemedi.":restoring?"Aynı telafi hakkı yeniden planlandı.":moving?"Telafi planı değiştirildi. Eski seanstan çıkarıldı; yeni seansa taşındı.":"Telafi iptal edildi."});
  }catch(e){return NextResponse.json({ok:false,error:e instanceof Error?e.message:"İptal işlemi başarısız."},{status:500});}
}

export async function DELETE(request:NextRequest){
  try{
    const ctx=await context();
    if(!ctx||!deleteRoles.includes(ctx.role)) return NextResponse.json({ok:false,error:"Kalıcı silme yalnızca kurucu yönetici/yönetici yetkisindedir."},{status:403});
    const id=String(new URL(request.url).searchParams.get("id")||"");
    if(!id) return NextResponse.json({ok:false,error:"Telafi kaydı seçilmedi."},{status:400});
    const {data:current}=await ctx.admin.from("student_compensation_lessons").select("id,student_id,status,lesson_date").eq("id",id).eq("organization_id",ctx.organizationId).maybeSingle();
    if(!current) return NextResponse.json({ok:false,error:"Telafi kaydı bulunamadı."},{status:404});
    if(current.status!=="cancelled") return NextResponse.json({ok:false,error:"Kalıcı silme için önce telafiyi iptal edin."},{status:409});
    const {data:deleted,error}=await ctx.admin.from("student_compensation_lessons").delete().eq("id",id).eq("organization_id",ctx.organizationId).eq("status","cancelled").select("id").maybeSingle();
    if(!error&&!deleted)return NextResponse.json({ok:false,error:"Kayıt değişti. Listeyi yenileyin."},{status:409});
    if(error) return NextResponse.json({ok:false,error:error.message},{status:500});
    await ctx.admin.from("student_activity_logs").insert({organization_id:ctx.organizationId,student_id:current.student_id,activity_type:"compensation_deleted",title:"İptal edilmiş telafi kalıcı silindi",description:`${current.lesson_date||"Tarihsiz"} tarihli iptal edilmiş telafi kalıcı olarak silindi.`,source_type:"student_compensation_lessons",source_id:id,performed_by:ctx.userId,performed_at:new Date().toISOString()});
    return NextResponse.json({ok:true,message:"İptal edilmiş telafi kalıcı olarak silindi."});
  }catch(e){return NextResponse.json({ok:false,error:e instanceof Error?e.message:"Silme işlemi başarısız."},{status:500});}
}

async function validPair(db:any,org:string,source:string,target:string){
 if(!source||!target)return false;
 const {data,error}=await db.from('training_groups').select('id,branch_id,name,course_type,is_active').eq('organization_id',org).in('id',[source,target]);
 if(error||!data)return false;
 return compatibleMakeupGroups(data.find((g:any)=>g.id===source),data.find((g:any)=>g.id===target&&g.is_active));
}
function badLand(){return NextResponse.json({ok:false,error:'Kara antrenmanı için henüz geçmemiş ve yüzmeden önce başlayan bir saat seçin.'},{status:400})}
function mismatch(){return NextResponse.json({ok:false,error:"Aynı şubede ve aynı program türünde bir seans seçin."},{status:409})}
export async function POST(request:NextRequest){
 try{
  const ctx=await context();
  if(!ctx||!manageRoles.includes(ctx.role)) return NextResponse.json({ok:false,error:"Yetkisiz."},{status:403});
  const body=await request.json();
  if(body.action==="check_regular_day"){
    const ids=body.students, date=String(body.lesson_date||"");
    if(!Array.isArray(ids)||!ids.length||ids.length>2000||ids.some(id=>typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id))||!/^\d{4}-\d{2}-\d{2}$/.test(date))return NextResponse.json({error:"Tarih ve öğrenci seçimini kontrol edin."},{status:400});
    const blocked:string[]=[];
    for(let i=0;i<ids.length;i+=200){
      const {data,error}=await ctx.admin.rpc("sprint_regular_lesson_students",{p_org:ctx.organizationId,p_day:date,p_students:ids.slice(i,i+200)});
      if(error) return NextResponse.json({error:"Normal dersler kontrol edilemedi."},{status:503});
      for(const row of data||[])blocked.push(row.student_id);
    }
    return NextResponse.json({ok:true,blocked});
  }
  if(body.action==="plan_reserved"){
    const date=String(body.lesson_date||""),id=String(body.id||"");
    let schedule=String(body.target_schedule_id||"");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!id||(!schedule&&!body.one_off))return NextResponse.json({ok:false,error:"Telafi hakkı, tarih ve seans seçin."},{status:400});
    const checkedDate=new Date(date+"T12:00:00Z");
    if(!Number.isFinite(checkedDate.getTime())||checkedDate.toISOString().slice(0,10)!==date||date<new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date()))
      return NextResponse.json({ok:false,error:"Geçerli bir telafi tarihi seçin."},{status:400});
    if(body.land&&(!validTime(body.land)||!upcomingSession(date,body.land)))return badLand();
    if(!body.one_off){
      const [log,slot]=await Promise.all([
        ctx.admin.from('student_activity_logs').select('new_value').eq('organization_id',ctx.organizationId).eq('id',id).eq('activity_type','lesson_cancellation_compensation').maybeSingle(),
        ctx.admin.from('lesson_schedules').select('group_id,start_time').eq('organization_id',ctx.organizationId).eq('id',schedule).eq('is_active',true).maybeSingle()
      ]);
      if(body.land&&(!slot.data?.start_time||body.land>=slot.data.start_time.slice(0,5)))return badLand();
      if(!await validPair(ctx.admin,ctx.organizationId,log.data?.new_value?.group_id,slot.data?.group_id))return mismatch();
      if(await unavailable(ctx,date,schedule))return blocked();
    }
    if(body.one_off){
      const {start,end}=body.one_off;
      if(body.land&&body.land>=start)return badLand();
      if(typeof start!=="string" || typeof end!=="string" || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || start>=end)
        return NextResponse.json({ok:false,error:"Geçerli bir başlangıç ve bitiş saati girin."},{status:400});
      const reserve=await ctx.admin.from("student_activity_logs").select("new_value,old_value")
        .eq("organization_id",ctx.organizationId).eq("id",id).eq("activity_type","lesson_cancellation_compensation")
        .eq("new_value->>compensation_mode","reserve").maybeSingle();
      if(reserve.error||!reserve.data?.new_value?.group_id||reserve.data.new_value.compensation_date||date<=reserve.data.old_value?.cancelled_lesson_date)
        return NextResponse.json({ok:false,error:"Planlanabilir bir saklı hak ve iptalden sonraki bir tarih seçin."},{status:409});
      if(await unavailable(ctx,date,"",{group_id:reserve.data.new_value.group_id,start_time:start,end_time:end}))return blocked();
      const db=await createClient();
      const target=await db.rpc("ensure_one_off_makeup_session",{p_group:reserve.data.new_value.group_id,p_date:date,p_start:start,p_end:end});
      if(target.error||!target.data?.id)return NextResponse.json({ok:false,error:target.error?.message||"Tek seferlik telafi seansı oluşturulamadı."},{status:409});
      schedule=target.data.id;
    }
    const {data,error}=await ctx.admin.rpc("plan_reserved_compensation",{p_actor:ctx.userId,p_log:id,p_date:date,p_schedule:schedule});
    if(error)return NextResponse.json({ok:false,error:error.message},{status:409});
    let notification=null,messageWarning="";
    if(body.land&&!data.duplicate){
     try{
      const table=()=>ctx.admin.from('student_compensation_lessons');
      const targetId=data.current?.id||data.previous?.id;
      let lookup=table().select('id,note,updated_at').eq('organization_id',ctx.organizationId).eq('student_id',data.student_id).eq('status','planned').eq('lesson_date',date).eq('target_schedule_id',schedule);
      if(targetId)lookup=lookup.eq('id',targetId);
      const {data:row}=await lookup.maybeSingle();
      if(!row)throw Error();
      let patch=table().update({note:landNote(row.note,date,schedule,body.land)}).eq('id',row.id).eq('organization_id',ctx.organizationId).eq('status','planned').eq('lesson_date',date).eq('target_schedule_id',schedule);
      if(row.updated_at)patch=patch.eq('updated_at',row.updated_at);
      const saved=await patch.select('id').maybeSingle();
      if(!saved.data)throw Error();
     }catch{
      revalidateStudentSurfaces(data.student_id);
      return NextResponse.json({ok:true,partial:true,message:'Yüzme kaydedildi. Kara antrenmanı doğrulanamadı. Planlı listesini kontrol edin. Mesaj hazırlanmadı.'});
     }
    }
    if(body.prepare_message!==false&&!data.duplicate){
      try{notification=await prepareChangeMessage(ctx,data.previous,data.current,body.scope==="group"?"group":body.scope==="individual"?"individual":"swim");}catch{messageWarning=" Plan kaydedildi; mesaj hazırlanamadı. Son değişikliğin mesajını tekrar hazırlayabilirsiniz.";}
    }
    revalidateStudentSurfaces(data.student_id);
    return NextResponse.json({ok:true,duplicate:!!data.duplicate,notification,messageWarning,message:data.duplicate?"Bu hak zaten planlanmış. Güncel telafiyi kontrol edin.":"Saklı telafi hakkı planlandı. Toplam ders hakkı korunmuştur."});
  }
  if(body.action==="prepare"){
    const {data:current}=await ctx.admin.from("student_compensation_lessons").select("*").eq("organization_id",ctx.organizationId).eq("id",String(body.id||"")).maybeSingle();
    if(!current)return NextResponse.json({ok:false,error:"Telafi bulunamadı."},{status:404});
    if(!["planned","cancelled"].includes(current.status))return blocked();
    if(current.status==="planned"&&await unavailable(ctx,current.lesson_date,current.target_schedule_id))return blocked();
    const {data:event}=await ctx.admin.from("student_activity_logs").select("old_value,new_value").eq("organization_id",ctx.organizationId).eq("student_id",current.student_id).eq("source_id",current.id).in("activity_type",["compensation_rescheduled","compensation_cancelled","compensation_reserved_planned"]).order("performed_at",{ascending:false}).limit(1).maybeSingle();
    if(!event?.old_value||!event.new_value)return NextResponse.json({ok:false,error:"Son telafi değişikliği bulunamadı."},{status:404});
    if((event.new_value.status==="cancelled"&&current.status!=="cancelled")||(event.new_value.lesson_date&&current.lesson_date!==event.new_value.lesson_date)||(event.new_value.target_schedule_id&&current.target_schedule_id!==event.new_value.target_schedule_id))return NextResponse.json({ok:false,error:"Telafi planı yeniden değişmiş. Sayfayı yenileyin."},{status:409});
    const notification=await prepareChangeMessage(ctx,{...event.old_value,enrollment_id:current.enrollment_id},event.new_value);
    revalidatePath(`/ogrenciler/${current.student_id}`);
    return NextResponse.json({ok:true,notification});
  }
  const verifyOnly=body.action==="verify_message";
  if(!verifyOnly&&body.action!=="confirm_sent")return NextResponse.json({ok:false,error:"Geçersiz mesaj işlemi."},{status:400});
  const {data:log}=await ctx.admin.from("message_logs").select("id,student_id,status,metadata,message_body").eq("organization_id",ctx.organizationId).eq("id",String(body.message_id||"")).eq("template_key","compensation_plan_change").maybeSingle();
  if(!log)return NextResponse.json({ok:false,error:"Mesaj bulunamadı."},{status:404});
  if(body.expected_body!==undefined&&(body.expected_body!==log.message_body||log.student_id!==body.student_id||log.metadata?.compensation_id!==body.id))return NextResponse.json({ok:false,error:'Mesaj değişti. Listeyi yenileyin.'},{status:409});
  if(verifyOnly&&(log.status!=="prepared"||log.student_id!==body.student_id||log.metadata?.compensation_id!==body.id))return NextResponse.json({ok:false,error:"Mesaj değişti. Listeyi yenileyin."},{status:409});
  if(log.status==="sent")return NextResponse.json({ok:true,message:"Mesaj zaten gönderildi olarak kayıtlı."});
  if(log.status!=="prepared")return NextResponse.json({ok:false,error:"Mesaj durumu değişmiş. Sayfayı yenileyin."},{status:409});
  const {data:currentPlan}=await ctx.admin.from("student_compensation_lessons").select("lesson_date,target_schedule_id,status").eq("organization_id",ctx.organizationId).eq("student_id",log.student_id).eq("id",String(log.metadata?.compensation_id||"")).maybeSingle();
  const expected=log.metadata?.current_plan;
  if(!currentPlan||!expected||Boolean(expected.cancelled)!==(currentPlan.status==="cancelled")||currentPlan.lesson_date!==expected.date||currentPlan.target_schedule_id!==expected.schedule_id)
    return NextResponse.json({ok:false,error:"Telafi planı yeniden değişmiş. Güncel mesajı hazırlayıp kontrol edin."},{status:409});
  if(currentPlan.status!=="cancelled"&&(currentPlan.status!=="planned"||await unavailable(ctx,currentPlan.lesson_date,currentPlan.target_schedule_id,undefined,verifyOnly)))return blocked();
  if(verifyOnly)return NextResponse.json({ok:true});
  const {data:changed,error}=await ctx.admin.from("message_logs").update({status:"sent",sent_by:ctx.userId,sent_at:new Date().toISOString(),metadata:{...log.metadata,delivery_confirmation:"staff_confirmed"}}).eq("organization_id",ctx.organizationId).eq("id",log.id).eq("status","prepared").select("id").maybeSingle();
  if(error||!changed)return NextResponse.json({ok:false,error:"Mesaj durumu kaydedilemedi. Kontrol edip tekrar deneyin."},{status:409});
  for(const path of [`/ogrenciler/${log.student_id}`,"/veli-mesajlar"])revalidatePath(path);
  return NextResponse.json({ok:true,message:"Gönderildi olarak kaydedildi."});
 }catch{return NextResponse.json({ok:false,error:"Mesaj işlemi tamamlanamadı."},{status:500});}
}
