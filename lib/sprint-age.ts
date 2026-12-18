const clock = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"});
export function sprintAge(raw?:string|null, today=clock.format(new Date())) {
  const day=raw?.slice(0,10);
  if(!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day>today) return null;
  const date=new Date(day+"T00:00:00Z");
  if(!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==day) return null;
  const years=Number(today.slice(0,4))-Number(day.slice(0,4))-Number(today.slice(5)<day.slice(5));
  return years>=0 && years<=120 ? years : null;
}
export function sprintAgeLabel(raw?:string|null,today?:string) {
  const age=sprintAge(raw,today);
  return age===null?"Yaş bilgisi yok":age+" yaş";
}
export function rosterAges(dates:(string|null|undefined)[]) {
  const ages=dates.map(d=>sprintAge(d)).filter((n):n is number=>n!==null);
  if(!ages.length)return "Yaş bilgisi yok";
  const min=Math.min(...ages), max=Math.max(...ages);
  return "Katılımcı yaşları · "+(min===max?min:min+"–"+max)+(dates.length>ages.length?" (eksik bilgi var)":"");
}
