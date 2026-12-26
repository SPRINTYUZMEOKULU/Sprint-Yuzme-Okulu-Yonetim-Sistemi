export const validTime=(v:unknown):v is string=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export function landTime(note:unknown,day:unknown,slot:unknown){
 if(!note||typeof note!=='string'||!day||!slot)return '';
 const prefix='Kara antrenmanı · '+day+' · '+slot+' · ';
 const time=note.split('\n').find(l=>l.startsWith(prefix))?.slice(prefix.length);
 return validTime(time)?time:'';
}
export function landNote(old:unknown,day:string,slot:string,time:string){
 const base=String(old||'').split('\n').filter(l=>!/^Kara antrenmanı · \d{4}-\d\d-\d\d · [a-z0-9-]+ · \d\d:\d\d$/i.test(l)).join('\n');
 return time?[base,'Kara antrenmanı · '+day+' · '+slot+' · '+time].filter(Boolean).join('\n'):base;
}
export function landLabel(t:string){return t+' · Tesiste buluşma ve kara antrenmanı. Spor kıyafeti, temiz spor ayakkabısı ve su getirin.'}
