type Assignment = {schedule_id?:string|null;coach_id?:string|null};
type Coach = {id:string;full_name:string|null};

export function sessionCoaches(slots:{id:string}[], personal:Assignment[], staff:Assignment[], primary:string|null, profiles:Coach[]){
  const byId = new Map(profiles.map(p=>[p.id,p.full_name?.trim()]));
  const names = (rows:Assignment[]) => [...new Set(rows.map(row=>byId.get(row.coach_id||"")).filter((v):v is string=>Boolean(v)))];
  return slots.map(slot=>{
    const direct=names(personal.filter(a=>a.schedule_id===slot.id));
    const general=names(personal.filter(a=>!a.schedule_id));
    const team=names(staff.filter(a=>a.schedule_id===slot.id));
    const list=direct.length?direct:general.length?general:team.length?team:names([{coach_id:primary}]);
    return {id:slot.id,names:list};
  });
}

export function makeupState(day:string,end:string|undefined,status:string,today:string,hm:string){
  if(status==="completed")return "closed";
  if(day<today || (day===today && end && end.slice(0,5)<=hm))return "pending";
  return "planned";
}

export function istanbulTime(){
  return new Date().toLocaleTimeString("en-GB",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"});
}
