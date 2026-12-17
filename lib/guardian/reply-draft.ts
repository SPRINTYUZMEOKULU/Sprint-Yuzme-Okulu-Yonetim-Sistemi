// Classify locally. Only a finite topic and tone, never conversation text, reach the language model.
const examples = {
  support: ["yazılım bilişim alanında destek yardımcı olabilirim", "desteğe ihtiyaç duymanız halinde yardımcı olmak isterim", "güzel dilekleriniz için teşekkür destek teklif"],
  thanks: ["çok teşekkür ederim iyi çalışmalar", "anlayışınız desteğiniz için teşekkürler sağ olun", "memnun kaldık elinize sağlık"],
  schedule: ["ders gün saat değişikliği grup değiştirme", "program uygun saat hafta sonu", "şube değiştirmek istiyoruz"],
  absence: ["derse katılamayacak gelmeyecek devamsızlık", "telafi dersi erteleme gelemiyoruz", "dersi kaçırdık katılamıyoruz"],
  payment: ["ödeme yaptım borç bakiye dekont", "ücret taksit ödeme bilgileri", "iade talebi banka havale"],
  complaint: ["şikayet şikâyet memnun değilim çözüm bekliyorum", "sorun yaşıyorum rahatsız olduk ilgilenir misiniz"],
  general: ["bilgi almak istiyorum talebim hakkında", "merhaba bir sorum var"]
};
export type Topic = keyof typeof examples;
const labels = Object.keys(examples) as Topic[];
function features(s:string) {
  const result=new Set<string>();
  for(const word of s.toLocaleLowerCase("tr-TR").match(/[a-zçğıöşü]{4,}/g)||[]) {
    result.add(word.slice(0,5));
    if(word.length>6) result.add(word.slice(0,7));
  }
  return result;
}
const samples=labels.flatMap(topic=>examples[topic].map(sentence=>({topic,keys:features(sentence)})));
export function classify(message:string,category:string):Topic {
  const tokens=features(message.slice(-4000));
  let best:Topic="general", max=0.17;
  for(const sample of samples){
    let overlap=0;
    for(const k of sample.keys)if(tokens.has(k))overlap++;
    const score=overlap/Math.sqrt(Math.max(1,tokens.size*sample.keys.size));
    if(score>max){max=score;best=sample.topic}
  }
  if(best==="general"){
    if(category==="payment")return "payment";
    if(category==="group_schedule"||category==="branch")return "schedule";
    if(category==="complaint")return "complaint";
  }
  return best;
}
export const replies:Record<Topic,string>={
 support:"Güzel sözleriniz ve nazik destek teklifiniz için çok teşekkür ederiz. İhtiyaç duymamız hâlinde sizinle iletişime geçmekten memnuniyet duyarız.",
 thanks:"Nazik mesajınız için çok teşekkür ederiz. Güzel sözlerinizi ekibimizle paylaşmaktan mutluluk duyarız.",
 schedule:"Programla ilgili talebinizi aldık. Uygun grup ve saatleri kontrol ettikten sonra size bilgi vereceğiz.",
 absence:"Bize haber verdiğiniz için teşekkür ederiz. Ders planınızı ve geçerli kurs kurallarını kontrol ederek size bilgi vereceğiz.",
 payment:"Mesajınız için teşekkür ederiz. Talebinizi muhasebe kayıtlarımızla karşılaştırıp size bilgi vereceğiz.",
 complaint:"Yaşadığınız durumu bizimle paylaştığınız için teşekkür ederiz. Konuyu ilgili ekibimizle inceleyip size dönüş yapacağız.",
 general:"Mesajınızı aldık, bizimle iletişime geçtiğiniz için teşekkür ederiz. Konuyu ilgili ekibimizle değerlendirip size bilgi vereceğiz."
};
export function signedReply(body:string){
 return "Değerli Velimiz,\n\n"+body.trim()+"\n\nSevgi ve saygılarımızla,\nSPRİNT YÜZME OKULU | ANTALYA\nYönetim Kurulu";
}
