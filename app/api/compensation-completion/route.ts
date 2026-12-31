import {periodCancellations,openReservations} from "@/lib/students/lesson-rights";
import {createClient as createAdmin} from "@supabase/supabase-js";
import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {revalidateStudentSurfaces} from "@/lib/students/revalidate";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
async function context(){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)return null;
 const {data:p}=await db.from("profiles").select("organization_id,role,is_active").eq("id",user.id).maybeSingle();
 if(!p?.is_active||!p.organization_id||!["owner","admin","branch_manager"].includes(String(p.role)))return null;
 return {db,org:p.organization_id,actor:user.id};
}
export async function GET(req:NextRequest){
 const c=await context();if(!c)return fail("Yetkisiz işlem.",403);
 const receipt=req.nextUrl.searchParams.get("receipt"),reservation=req.nextUrl.searchParams.get("reservation");
 if(receipt||reservation){
  if(!uuid.test(receipt||reservation||""))return fail("Kayıt seçiniz.");
  const logs=c.db.from("student_activity_logs").select("id,old_value,new_value").eq("organization_id",c.org).eq("activity_type","lesson_cancellation_compensation");
  const src=await (reservation?logs.eq("id",reservation):logs.eq("new_value->>compensation_id",receipt)).limit(1).maybeSingle();
  const id=receipt||src.data?.new_value?.compensation_id;
  if(!id||src.error)return fail("Kaydedilen telafi bulunamadı.",409);
  const {data:m,error}=await c.db.from("student_compensation_lessons").select("id,student_id,lesson_date,target_group_id,target_schedule_id,status,updated_at").eq("organization_id",c.org).eq("id",id).single();
  if(!m||error)return fail("Telafi doğrulanamadı.",409);
  const [student,group,slot,record]=await Promise.all([
   c.db.from("students").select("first_name,last_name,guardian_name,phone,guardian_phone").eq("organization_id",c.org).eq("id",m.student_id).single(),
   c.db.from("training_groups").select("name,course_type,branch_id").eq("organization_id",c.org).eq("id",m.target_group_id).single(),
   m.target_schedule_id?c.db.from("lesson_schedules").select("start_time,end_time").eq("organization_id",c.org).eq("id",m.target_schedule_id).single():null,
   m.target_schedule_id?c.db.from("attendance_records").select("status").eq("organization_id",c.org).eq("student_id",m.student_id).eq("lesson_date",m.lesson_date).eq("schedule_id",m.target_schedule_id).maybeSingle():null
  ]);
  if(!student.data||!group.data||slot?.error||record?.error)return fail("Mesaj bilgileri yüklenemedi.",409);
  const person=student.data,adult=/yetişkin|yetiskin|adult|master/i.test(group.data.name+" "+group.data.course_type);
  const time=slot?.data?slot.data.start_time.slice(0,5)+" – "+slot.data.end_time.slice(0,5):"";
  const mark=record?.data?.status;
  return NextResponse.json({id:m.id,student:m.student_id,schedule:m.target_schedule_id,version:m.updated_at,day:m.lesson_date,date:m.lesson_date.split("-").reverse().join("."),time,branch:group.data.name.split(" · ")[0],status:m.status,mark:["present","compensation"].includes(mark||"")?"present":mark==="absent"?"absent":"unknown",name:[person.first_name,person.last_name].filter(Boolean).join(" "),guardian:person.guardian_name,adult,phone:adult?person.phone:person.guardian_phone,source:src.data?.old_value?.cancelled_lesson_date?.split("-").reverse().join(".")||""},{headers:{"Cache-Control":"no-store"}});
 }
 const student=req.nextUrl.searchParams.get("student")||"";
 if(!uuid.test(student))return fail("Öğrenci seçiniz.");
 const [period,logs,schedules,person,groups]=await Promise.all([
  c.db.from("student_enrollments").select("group_id,start_date,planned_end_date,start_confirmation_required,actual_started_at")
   .eq("organization_id",c.org).eq("student_id",student).eq("status","active").order("created_at",{ascending:false}).limit(1).maybeSingle(),
  c.db.from("student_activity_logs").select("id,source_id,old_value,new_value").eq("organization_id",c.org)
   .eq("student_id",student).eq("activity_type","lesson_cancellation_compensation").order("performed_at").order("id"),
  c.db.from("lesson_schedules").select("id,group_id,start_time,end_time").eq("organization_id",c.org),
 c.db.from("students").select("first_name,last_name").eq("organization_id",c.org).eq("id",student).single(),
 c.db.from("training_groups").select("id,name").eq("organization_id",c.org)
 ]);
 if(period.error||logs.error||schedules.error)return fail("Telafi hakları doğrulanamadı.",500);
 const enrollment=period.data;
 if(!enrollment||(enrollment.start_confirmation_required&&!enrollment.actual_started_at))return NextResponse.json({items:[]});
 const rows=periodCancellations({enrollment,cancellations:logs.data||[],schedules:schedules.data||[]});
 return NextResponse.json({name:[person.data?.first_name,person.data?.last_name].filter(Boolean).join(" "),group:groups.data?.find(g=>g.id===enrollment.group_id)?.name,items:openReservations(rows).reverse().map(row=>({id:row.id,student_id:student,source_date:row.date,start:row.schedule?.start_time?.slice(0,5),end:row.schedule?.end_time?.slice(0,5),status:"reserved"}))});
}
export async function POST(req:NextRequest){
 const c=await context();if(!c)return fail("Yetkisiz işlem.",403);
 const origin=req.headers.get("origin");
 if(!origin||![req.nextUrl.origin,"https://kayit.sprintyuzmekursu.com","https://panel.larayuzmekursu.com"].includes(origin))return fail("İstek kaynağı doğrulanamadı.",403);
 let b;try{b=await req.json()}catch{return fail("Geçersiz istek.");}
 const ids=Array.isArray(b?.ids)?[...new Set<string>(b.ids)]:[];
 const date=String(b.date||""),note=String(b.note||"").trim();
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date());
 if(!ids.length||ids.length>100||ids.some(id=>typeof id!=="string"||!uuid.test(id))||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today||note.length<3||note.length>1000)return fail("Telafi hakkı, tarih ve açıklamayı kontrol edin.");
 const {data:rows,error:readError}=await c.db.from("student_activity_logs").select("id,student_id").eq("organization_id",c.org).eq("activity_type","lesson_cancellation_compensation").in("id",ids);
 if(readError||rows?.length!==ids.length)return fail("Seçilen haklar doğrulanamadı.",403);
 const server=createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=b.marks?await server.rpc("sprint_finish_makeup_with_roll",{p_actor:c.actor,p_ids:ids,p_date:date,p_note:note,p_start:b.start,p_end:b.end,p_marks:b.marks}):await server.rpc("complete_verified_reserved_makeup_batch",{p_actor:c.actor,p_reservations:ids,p_date:date,p_note:note});
 if(error||!data?.ok)return fail(error?.code==="PGRST202"?"Telafi tamamlama altyapısı henüz yayına alınmadı. Hiçbir hak düşülmedi.":error?.code==="P0001"?error.message:"İşlem doğrulanamadı.",409);
 for(const id of new Set<string>((rows||[]).map(r=>String(r.student_id))))revalidateStudentSurfaces(id);
 return NextResponse.json(data);
}

