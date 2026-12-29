import type { createClient } from "@/lib/supabase/server";
import {bestPeriod,labels,periodColumns,describePeriod,matches,realStudent,todayTR,type Target} from "./target";
export async function verifyTarget(db:Awaited<ReturnType<typeof createClient>>,org:string,ids:string[],target:Target,branch?:string){
  if(!Object.prototype.hasOwnProperty.call(labels,target)||!ids.length||ids.length>200)return false;
  const {data,error}=await db.from("students").select("id,first_name,last_name,branch_id")
    .eq("organization_id",org).eq("is_active",true).eq("is_deleted",false).eq("status","active").in("id",ids);
  if(error||!data||data.length!==new Set(ids).size||data.some(s=>!realStudent(s)||branch&&s.branch_id!==branch))return false;
  if(target==="all"||target==="manual")return true;
  const periods=await db.from("student_enrollments").select(periodColumns).eq("organization_id",org)
    .in("status",["active","scheduled","completed"]).in("student_id",ids).order("created_at",{ascending:false}).order("id");
  if(periods.error||!periods.data)return false;
  const today=todayTR();
  return data.every(s=>{
    const period=bestPeriod(periods.data.filter(p=>p.student_id===s.id&&(!p.branch_id||p.branch_id===s.branch_id)),today);
    return !!period&&matches(target,describePeriod(period,today));
  });
}
