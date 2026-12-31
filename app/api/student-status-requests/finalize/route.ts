import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/auth/profile";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase servis anahtarı bulunamadı.");
  return createAdminClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function requireManager() {
  const profile = await requireProfile(["owner", "admin"]);
  if (!profile.organization_id) throw new Error("Kurum bilgisi bulunamadı.");
  return profile;
}

const fail = (error:string,status:number) => NextResponse.json({ok:false,error},{status});

export async function GET(request: NextRequest) {
  const profile = await requireManager().catch(()=>null);
  if(!profile) return fail("Yetkiniz yok.",403);
  const {data,error} = await adminClient().rpc("sprint_archive_review",{p_org:profile.organization_id});
  if(error || !Array.isArray(data)) return fail("Kayıtlar doğrulanamadı. Yeniden deneyin.",503);
  const id=request.nextUrl.searchParams.get("id");
  return NextResponse.json({ok:true,items:id?data.filter(item=>item.id===id):data},{headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(request: NextRequest) {
  const profile = await requireManager().catch(()=>null);
  if(!profile) return fail("Yetkiniz yok.",403);
  const body=await request.json().catch(()=>null);
  const item=body?.preview;
  if(body?.all || body?.ids || !item?.id || !item.student_id || item.financial!==false)
    return fail("Tek bir uygun kaydı inceleyip onaylayın.",400);
  const {data,error}=await adminClient().rpc("sprint_archive_finalize_one",{
    p_org:profile.organization_id,p_student:item.student_id,p_request:item.id,p_preview:item
  });
  if(error || data!==true) return fail("Kayıt değişti veya korunan bir bağlantı var. Listeyi yenileyin.",409);
  for(const path of ["/onay-merkezi","/ogrenciler","/veliler","/ogrenciler/"+item.student_id]) revalidatePath(path);
  return NextResponse.json({ok:true});
}
