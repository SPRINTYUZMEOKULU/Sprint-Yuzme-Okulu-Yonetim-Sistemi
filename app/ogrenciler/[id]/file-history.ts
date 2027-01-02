type Row={id:string;channel?:string;status?:string;message_body?:string|null;message_text?:string|null;sent_at?:string|null;prepared_at?:string|null;created_at?:string|null;contact_type?:string;template_key?:string};
export function fileHistory(messages:Row[],contacts:Row[]){
  const logged=new Map(messages.map(m=>[m.id,m]));
  const extra=contacts.filter(c=>{
    const m=logged.get(c.id);
    return !m||!c.id||!c.message_text||c.message_text!==m.message_body||c.channel!==m.channel||c.status!==m.status;
  });
  const time=(row:Row)=>Date.parse(row.sent_at||row.prepared_at||row.created_at||"")||0;
  return [...messages.map(row=>({row,source:"message"})),...extra.map(row=>({row,source:"contact"}))]
    .sort((a,b)=>time(b.row)-time(a.row));
}
export function filePreview(body:string){
  const cut=body.slice(0,180).replace(/\s*https?:\/\/[^\s]*$/u,"").replace(/[\uD800-\uDBFF]$/u,"");
  return (cut||"Bağlantı").trimEnd()+"…";
}
