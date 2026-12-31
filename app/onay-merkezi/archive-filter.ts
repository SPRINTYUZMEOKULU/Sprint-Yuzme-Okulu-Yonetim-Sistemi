export type Row = {
  id:string; student_id:string; first_name:string|null; last_name:string|null;
  student_number:string|null; branch:string|null; sent_at:string|null; financial:boolean;
  guardians:{id:string;name:string|null;shared:boolean}[];
};
export const fullName=(r:Row)=>[r.first_name,r.last_name].filter(Boolean).join(" ")||"İsimsiz kursiyer";
const clean=(s:string)=>s.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i").trim().replace(/\s+/g," ");
const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"});
export function visibleRows(items:Row[],q:string,sort:string,days:number,now=Date.now()){
  const today=day.format(now), start=day.format(now-(days-1)*86400000);
  return items.filter(r=>{
    const date=r.sent_at?day.format(new Date(r.sent_at)):"";
    return (!days||(date>=start&&date<=today))&&clean(fullName(r)+" "+(r.student_number||"")).includes(clean(q));
  }).sort((a,b)=>{
    if(sort==="az"||sort==="za") return fullName(a).localeCompare(fullName(b),"tr",{sensitivity:"base"})*(sort==="az"?1:-1);
    if(!a.sent_at||!b.sent_at)return Number(!!b.sent_at)-Number(!!a.sent_at);
    return (Date.parse(b.sent_at)-Date.parse(a.sent_at))*(sort==="old"?-1:1);
  });
}
