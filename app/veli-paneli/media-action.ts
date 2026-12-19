"use server";
import {createClient} from "@supabase/supabase-js";
import {loadGuardianPage} from "@/lib/guardian/page-context";
import {mediaSnapshot} from "@/app/components/media";
import {revalidatePath} from "next/cache";

export async function saveMediaChoice(studentId:string,previous:string,form:FormData){
 const {data,profile}=await loadGuardianPage({child:studentId},"overview");
 if(!data.selected||data.selected.id!==studentId||profile.role!=="guardian"||!profile.organization_id)return false;
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
 const {data:guardian}=await db.from("guardians").select("id").eq("organization_id",profile.organization_id).eq("auth_user_id",profile.id).eq("is_active",true).eq("login_enabled",true).maybeSingle();
 if(!guardian)return false;
 const {data:link}=await db.from("guardian_students").select("guardian_id").eq("guardian_id",guardian.id).eq("student_id",studentId).eq("portal_access",true).eq("is_primary",true).maybeSingle();
 if(!link)return false;
 const current=await db.from("sprint_media_current").select("id").eq("organization_id",profile.organization_id).eq("student_id",studentId).maybeSingle();
 if(current.error||String(current.data?.id??0)!==previous)return false;
 const choices=mediaSnapshot(Object.fromEntries(form.entries()));
 const {error,data:inserted}=await db.from("sprint_media_choices").insert({organization_id:profile.organization_id,student_id:studentId,source:"guardian",actor_id:profile.id,choices}).select("id").single();
 if(error||!inserted)return false;
 revalidatePath("/veli-paneli");revalidatePath("/ogrenciler");
 return {id:String(inserted.id),values:choices.values};
}