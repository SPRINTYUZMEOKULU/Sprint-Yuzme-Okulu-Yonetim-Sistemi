export type Contact={name:string; role:string; number:string; message:boolean};
export type Linked={name:string;phone:string;message:boolean};
export type Identity={matchedGuardian?:Linked;searchDigits?:string;id:string; name:string; phone?:string|null; guardianName?:string|null; guardianPhone?:string|null};
export function dial(raw?:string|null){
  const value=raw?.trim()||"";
  if(!/^\+?[\d ().-]+$/.test(value))return "";
  const n=value.replace(/\D/g,"").replace(/^00/,"");
  if(/^(90|0)?[2345]\d{9}$/.test(n))return "90"+n.slice(-10);
  return /^(\+|00)/.test(value)&&!n.startsWith("90")&&/^[1-9]\d{7,14}$/.test(n)?n:"";
}
export function display(n:string){
  return n.startsWith("90")?n.replace(/^90(...)(...)(..)(..)$/,"0$1 $2 $3 $4"):"+"+n;
}
export function people(s:Identity,links:Linked[]=[]){
  const map=new Map<string,Contact>();
  function add(raw:string|null|undefined,name:string,role:string,message=true){
    const number=dial(raw);
    if(!number)return;
    const prev=map.get(number);
    if(prev){
      if(!prev.name)prev.name=name;
      if(role==="Öğrenci")prev.role="Veli ve öğrenci";
      prev.message=prev.message&&message;
    }else map.set(number,{number,name,role,message});
  }
  add(s.guardianPhone,s.guardianName?.trim()||"","Veli");
  if(s.matchedGuardian)add(s.matchedGuardian.phone,s.matchedGuardian.name,"Veli",s.matchedGuardian.message);
  links.forEach(l=>add(l.phone,l.name,"Veli",l.message));
  add(s.phone,s.name,"Öğrenci");
  const items=[...map.values()];
  const preferred=dial(s.matchedGuardian?.phone);
  const index=items.findIndex(c=>preferred?c.number===preferred:!!s.searchDigits&&("0"+c.number.slice(-10)).includes(s.searchDigits));
  if(index>0)items.unshift(...items.splice(index,1));
  return items;
}
