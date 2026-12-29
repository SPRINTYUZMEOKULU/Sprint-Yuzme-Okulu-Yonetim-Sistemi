import type { ReportSheet } from "./print-report";

export function monthlyPdf(sheet:ReportSheet,filename:string,logo?:Uint8Array){
 const rows=sheet.rows.slice(1);
 const date=filename.match(/(\d{4})-(0[1-9]|1[012])$/);
 const month=date?new Date(Date.UTC(+date[1],+date[2]-1,1)).toLocaleDateString("tr-TR",{month:"long",year:"numeric",timeZone:"UTC"}):"";
 const sum=(i:number)=>rows.reduce((s,r)=>s+(Number(r[i])||0),0);
 const navy="#10294e",green="#066454",red="#ad3044",blue="#1856b6",grey="#455c78";
 const colors:Record<string,string>={"Geldi":green,"Gelmedi":red,"Telafi":blue,"Telafi planı":"#6440a4","Telafi · yoklama eksik":"#955000","İptal":grey,"Yoklama yok":"#875600","İzinli":grey};
 function lesson(line:string){
   const match=line.match(/^(\d\d)\s+(?:(\d\d:\d\d)\s+)?(Telafi · yoklama eksik|Telafi planı|Telafi|Geldi|Gelmedi|Yoklama yok|İptal|İzinli)(?:\s+(.*))?$/);
   if(!match)return {text:line};
   const [,day,time,status,coach]=match;
   return {text:[{text:day+"  "+(time||"")+"  ",bold:true},{text:status,bold:true,color:colors[status]},...(coach?[{text:"  "+coach,color:grey,fontSize:8.5}]:[])]};
 }
 const body:unknown[][]=[["Öğrenci / Grup","Dönem / Paket","Geldi","Gelmedi","Dersler   •   Gün / Saat / Durum / Eğitmen"].map((text,i)=>({text,color:"white",bold:true,fillColor:navy,alignment:i===2||i===3?"center":"left"}))];
 rows.forEach((r,index)=>{
   const lines=String(r[6]??"").split("\n");
   for(let start=0;start<lines.length;start+=12){
     const block=lines.slice(start,start+12);
     const detail=[];
     for(let k=0;k<block.length;k+=2)detail.push({columns:block.slice(k,k+2).map(lesson),columnGap:8,margin:[0,0,0,2]});
     const missing=!Number(r[4])&&!Number(r[5]);
     const cells=[
       {stack:[{text:String(r[0])+(start?" (devam)":""),bold:true,fontSize:11},{text:String(r[1]),fontSize:9,color:grey,margin:[0,3,0,0]}]},
       {stack:[{text:String(r[2]),bold:true,fontSize:9},{text:r[3]+" ders",color:grey,margin:[0,3,0,0]}]},
       ...[4,5].map(i=>({text:start||missing?"—":String(r[i]),bold:true,color:missing?grey:i===4?green:red,alignment:"center",fontSize:13})),
       {stack:detail}
     ];
     body.push(cells.map(c=>({...c,fillColor:index%2?"#f1f6fc":"#ffffff"})));
   }
 });
 return {
   pageMargins:[24,83,24,37],
   header:()=>({margin:[24,18,24,0],columns:[
     ...(logo?[{image:logo,fit:[46,44],width:55}]:[]),
     {stack:[{text:"SPRİNT YÜZME OKULU",color:blue,bold:true,fontSize:10},{text:"Dönem ve Yoklama",fontSize:19,bold:true,margin:[0,2,0,0]}]},
     {alignment:"right",stack:[{text:month,bold:true,fontSize:16,color:blue},{text:[rows.length+" dönem     ",{text:sum(4)+" katılım",color:green},"     ",{text:sum(5)+" devamsızlık",color:red}],fontSize:11,bold:true,margin:[0,4,0,0]}]}
   ]}),
   defaultStyle:{font:"Roboto",fontSize:9.5,color:navy},
   content:[{table:{headerRows:1,dontBreakRows:true,widths:[153,110,38,47,"*"],body},layout:{
     vLineWidth:()=>0,hLineWidth:()=>0.5,hLineColor:()=>"#d7e3f2",
     paddingLeft:()=>6,paddingRight:()=>6,paddingTop:()=>7,paddingBottom:()=>7
   }}],
   footer:(page:number,pages:number)=>({margin:[24,9,24,0],fontSize:9,color:grey,columns:[
     {text:"Her satır bir öğrenci dönemidir.  —  Normal yoklama yok.  Telafiler ve iptaller katılım ve devamsızlığa dahil değildir."},
     {width:100,text:page+" / "+pages,alignment:"right",bold:true}
   ]})
 };
}
