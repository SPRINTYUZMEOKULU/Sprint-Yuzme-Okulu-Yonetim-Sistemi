export type Notice = {name:string; guardian:string; adult:boolean; source:string; date:string; time:string; branch:string; status:string; mark:string; normal?:number; remaining?:number; previous?:string};
export function makeupNotice(n:Notice){
 const planned=n.status==="planned",cancelled=n.status==="cancelled";
 const hello=n.adult?"Sayın "+n.name:"Sayın "+(n.guardian||"Velimiz");
 const who=n.adult?"":n.name+" için ";
 const when=[n.date,n.time,n.branch].filter(Boolean).join(" · ");
 const intro=n.source?n.source+" tarihinde iptal edilen dersin telafisi":"Telafi dersi";
 const attendance=n.mark==="absent"?(n.adult?"Derse katılmadığınız":"Öğrencimizin derse katılmadığı")+" kaydedildi.":n.mark==="present"?(n.adult?"Katılımınız":"Öğrencimizin katılımı")+" kaydedildi.":"";
 const title=cancelled?"Telafi dersi iptali":planned?(n.previous?"Telafi programı değişikliği":"Telafi dersi planlaması"):"Telafi dersi bilgilendirmesi";
 const details=cancelled?when+" tarihli telafi planı iptal edilmiştir.":planned?(n.previous?"Önceki plan: "+n.previous+"\nYeni plan: "+when:intro+" planlanmıştır.\n\n"+when)+"\n\nDerse zamanında katılımınızı rica ederiz.":intro+" "+n.date+" tarihinde gerçekleştirilmiştir. "+attendance+"\n\nDers haklarınız güncellenmiştir."+(n.normal!=null&&n.remaining!=null?"\nNormal ders: "+n.normal+"\nTelafi: "+n.remaining+"\nToplam kalan: "+(n.normal+n.remaining):"");
 return {title,body:["SPRİNT YÜZME OKULU",title,"",hello+",","",who?who+"eğitim programı bilgisi aşağıdadır.\n":"",details,"","Güncel programınızı SPRİNTOS üzerinden takip edebilirsiniz.","","Sprint Yüzme Okulu","Eğitim Koordinatörlüğü"].join("\n").replace(/\n{3,}/g,"\n\n")};
}
