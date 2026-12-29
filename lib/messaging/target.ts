export const labels = {
  all:"Tüm aktif kursiyerler", rights:"Ders hakkı bulunanlar", upcoming:"Başlayacak kursiyerler",
  ending:"Son 1–2 dersi kalanlar", ended:"Ders hakkı bitenler", frozen:"Kaydı dondurulanlar", manual:"Manuel seçim"
};
export type Target = keyof typeof labels;
export type Info = {kind:Exclude<Target,"all"|"manual"|"ending">,left:number,end:string|null};
export function suggested(key:string):Target {
  if(["compensation","absence","program","pool_closed","hygiene","technical","group_transfer","time_change","coach_change"].includes(key))return "rights";
  if(key==="lesson_ending"||key==="renewal")return "ending";
  if(key==="lesson_finished")return "ended";
  if(key==="freeze")return "frozen";
  if(key==="registration")return "upcoming";
  return "all";
}
export function realStudent(s:{first_name:string,last_name:string}){
  return !/(^|\s)(test|testi|demo|sprint portal kontrol)(\s|$)/i.test((s.first_name+" "+s.last_name).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," "));
}
export function todayTR(){return new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"})}
type Period={status:string,start_date:string|null,planned_end_date:string|null,total_lessons:number,used_lessons:number,
  actual_started_at:string|null,start_confirmation_required:boolean,freeze_start_date:string|null,
  freeze_resume_date:string|null,freeze_restart_pending:boolean};
export function describePeriod(p:Period,today:string):Info{
  const end=p.planned_end_date,left=Math.max(0,p.total_lessons-p.used_lessons);
  const frozen=(!p.freeze_start_date||p.freeze_start_date<=today) &&
    (p.freeze_restart_pending||!!(p.freeze_start_date&&(!p.freeze_resume_date||p.freeze_resume_date>today)));
  const kind=p.status==="completed"?"ended":p.status==="scheduled"?"upcoming":frozen?"frozen":(!left||!!end&&end<today)?"ended":
    (!p.start_date||p.start_date>today||p.start_confirmation_required&&!p.actual_started_at)?"upcoming":"rights";
  return {kind,left,end};
}
export function matches(t:Target,p?:Info){
  return t==="all"||t==="manual"||p?.kind===t||(t==="ending"&&p?.kind==="rights"&&p.left<=2);
}
export const periodColumns="id,status,student_id,branch_id,start_date,planned_end_date,group_id,total_lessons,used_lessons,actual_started_at,start_confirmation_required,freeze_start_date,freeze_resume_date,freeze_restart_pending" as const;

// Input is newest first. Keep an ongoing period ahead of a future renewal.
export function bestPeriod<T extends Period>(periods:T[],today:string){
  const rank={rights:0,frozen:1,upcoming:2,ended:3};
  return periods.sort((a,b)=>rank[describePeriod(a,today).kind]-rank[describePeriod(b,today).kind])[0];
}
