/** Only presentation changes. Keep original recipient text for copying and sending. */
export default function FormattedText({text}:{text:string}){
 const parts=text.split(/(https?:\/\/[^\s<>]+|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/gu);
 return <span className="dfText">{parts.map((part,i)=>{
   if(!(i%2))return part;
   if(/^https?:\/\//.test(part)){
     try{
       const link=new URL(part);
       if(!link.username&&!link.password)return <a key={i} href={link.href} rel="noopener noreferrer" target="_blank">{part}</a>;
     }catch{}
     return part;
   }
   const value=part.slice(1,-1);
   if(part[0]==="*")return <strong key={i}>{value}</strong>;
   if(part[0]==="_")return <em key={i}>{value}</em>;
   return <s key={i}>{value}</s>;
 })}</span>
}
