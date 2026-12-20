import {coachStudentScope} from "./coach-roster";
import type {SupabaseClient} from "@supabase/supabase-js";

type Slot={id:string;group_id:string;branch_id:string;start_time:string;coaches?:ReadonlyMap<string,string>;makeup_date?:string|null};
type Log={id:string;student_id:string;new_value:Record<string,string>};
export function matchesTrial(v:Log["new_value"],slot:Slot,date:string){
  return !!v?.approved_at && !slot.makeup_date && v.group_id===slot.group_id &&
    v.branch_id===slot.branch_id && ["planned","attended","absent"].includes(v.status) &&
    Date.parse(v.scheduled_at)===Date.parse(date+"T"+slot.start_time.slice(0,5)+":00+03:00");
}

export async function dayTrials(db:SupabaseClient,org:string,date:string){
  const query=()=>db.from("student_activity_logs").select("id,student_id,new_value")
    .eq("organization_id",org).eq("activity_type","trial_lesson");
  const ids=new Set<string>();
  const start=Date.parse(date+"T00:00:00+03:00");
  for(let i=0;;i+=500){
    const {data,error}=await db.from("student_activity_logs").select("id,student_id").eq("organization_id",org).eq("activity_type","trial_lesson").gte("new_value->>scheduled_at",new Date(start).toISOString())
      .lt("new_value->>scheduled_at",new Date(start+86400000).toISOString()).order("id").range(i,i+499);
    if(error)throw error;
    for(const r of data)if(r.student_id)ids.add(r.student_id);
    if(data.length<500)break;
  }
  const latest=new Map<string,Log>();
  const names=new Map<string,string>();
  const keys=[...ids];
  for(let j=0;j<keys.length;j+=80){
    const batch=keys.slice(j,j+80);
    const students=await db.from("students").select("id,first_name,last_name").eq("organization_id",org).eq("is_deleted",false).in("id",batch);
    if(students.error)throw students.error;
    for(const s of students.data)names.set(s.id,[s.first_name,s.last_name].filter(Boolean).join(" "));
    for(let i=0;;i+=500){
      const {data,error}=await query().in("student_id",batch).order("performed_at",{ascending:false}).order("id").range(i,i+499);
      if(error)throw error;
      for(const r of data)if(!latest.has(r.student_id)&&names.has(r.student_id))latest.set(r.student_id,r);
      if(data.length<500)break;
    }
  }
  const lookup=(slot:Slot,assignments:Parameters<typeof coachStudentScope>[0],coaches:Set<string>|null,broad:boolean)=>{
    // Sessions without a lead can be staffed entirely through individual assignments.
    const own=coaches?coachStudentScope(assignments,slot.id,slot.group_id,coaches,false,[]):undefined;
    const shared=slot.coaches?.size===0 && Boolean(own?.length);
    const allowed=coaches?coachStudentScope(assignments,slot.id,slot.group_id,coaches,broad||shared,keys):undefined;
    return [...latest.values()].filter(r=>matchesTrial(r.new_value,slot,date)&&(!allowed||allowed.includes(r.student_id)))
      .map(r=>({...r,name:names.get(r.student_id)!}));
  };
  return Object.assign(lookup,{hasMatches:(slots:Slot[])=>[...latest.values()].some(r=>slots.some(slot=>matchesTrial(r.new_value,slot,date)))});
}
