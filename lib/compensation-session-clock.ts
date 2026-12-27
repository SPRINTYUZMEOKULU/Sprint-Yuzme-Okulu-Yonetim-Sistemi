const zone="Europe/Istanbul";
const dateFmt=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
const timeFmt=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});

export function upcomingSession(date:string|null|undefined,time:string|null|undefined,now=new Date()){
 if(!date||!time||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(time))return false;
 const parsed=new Date(date+"T12:00:00Z");
 if(!Number.isFinite(+parsed)||parsed.toISOString().slice(0,10)!==date)return false;
 const today=dateFmt.format(now);
 return date>today||(date===today&&time.slice(0,5)>timeFmt.format(now));
}
