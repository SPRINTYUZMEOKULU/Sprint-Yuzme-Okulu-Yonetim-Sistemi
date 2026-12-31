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
 const student=req.nextUrl.searchParams.get("student")||"";
 if(!uuid.test(student))return fail("Öğrenci seçiniz.");
 const [period,logs,schedules]=await Promise.all([
  c.db.from("student_enrollments").select("group_id,start_date,planned_end_date,start_confirmation_required,actual_started_at")
   .eq("organization_id",c.org).eq("student_id",student).eq("status","active").order("created_at",{ascending:false}).limit(1).maybeSingle(),
  c.db.from("student_activity_logs").select("id,source_id,old_value,new_value").eq("organization_id",c.org)
   .eq("student_id",student).eq("activity_type","lesson_cancellation_compensation").order("performed_at").order("id"),
  c.db.from("lesson_schedules").select("id,group_id").eq("organization_id",c.org)
 ]);
 if(period.error||logs.error||schedules.error)return fail("Telafi hakları doğrulanamadı.",500);
 const enrollment=period.data;
 if(!enrollment||(enrollment.start_confirmation_required&&!enrollment.actual_started_at))return NextResponse.json({items:[]});
 const rows=periodCancellations({enrollment,cancellations:logs.data||[],schedules:schedules.data||[]});
 return NextResponse.json({items:openReservations(rows).reverse().map(row=>({id:row.id,student_id:student,source_date:row.date,status:"reserved"}))});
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
 const {data,error}=await server.rpc("complete_verified_reserved_makeup_batch",{p_actor:c.actor,p_reservations:ids,p_date:date,p_note:note});
 if(error||!data?.ok)return fail(error?.code==="PGRST202"?"Telafi tamamlama altyapısı henüz yayına alınmadı. Hiçbir hak düşülmedi.":error?.code==="P0001"?error.message:"İşlem doğrulanamadı.",409);
 for(const id of new Set<string>((rows||[]).map(r=>String(r.student_id))))revalidateStudentSurfaces(id);
 return NextResponse.json(data);
}
