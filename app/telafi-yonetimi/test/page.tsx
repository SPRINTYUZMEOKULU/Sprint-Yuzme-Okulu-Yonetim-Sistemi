import {createClient} from "@/lib/supabase/server";
import {createClient as admin} from "@supabase/supabase-js";
import {notFound} from "next/navigation";
import TestPanel from "./panel";
import {compensationChangeMessage} from "@/lib/students/compensation-message";
export const dynamic="force-dynamic";
async function manager(){
 const db=await createClient();
 const {data:{user}}=await db.auth.getUser();
 if(!user)notFound();
 const {data}=await db.from("profiles").select("id,role,is_active,organization_id").eq("id",user.id).single();
 if(!data||!data.is_active||data.organization_id!=="2aa21b5f-ba88-484e-b450-e50bcc7f2f7d"||!["owner","admin"].includes(data.role))notFound();
 return user.id;
}
function preview(land:boolean){
 const slot={branch:"Test Havuzu",group:"Takım",time:"19:00–20:00"};
 return compensationChangeMessage("Örnek Sporcu",{...slot,date:"2026-12-26"},{...slot,date:"2026-12-27"},true,land?"18:00":"",["*Normal paket bitişi:* 26.12.2026","*Son planlanan telafi:* 27.12.2026","*Telafi dahil planlanan bitiş:* 27.12.2026"]);
}
export default async function Page(){
 await manager();
 async function run(land:boolean){
  "use server";
  const actor=await manager();
  if(typeof land!=="boolean")return null;
  const db=admin(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.rpc("run_sprint_makeup_test",{p_actor:actor,p_land:land,p_message:preview(land)});
  if(error||data?.ok!==true||data.undo!=="planned"||data.before!==data.after)return null;
  return {before:Number(data.before),after:Number(data.after)};
 }
 return <TestPanel run={run} swim={preview(false)} both={preview(true)}/>;
}