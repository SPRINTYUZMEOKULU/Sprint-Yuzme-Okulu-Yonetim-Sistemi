export type MakeupMessagePlan = { courseType?:string|null;  date: string; time?: string | null; group?: string | null; branch?: string | null };
export function makeupPlanLabel(plan: MakeupMessagePlan) {
  const [y,m,d]=plan.date.slice(0,10).split("-");
  return [`${d}.${m}.${y}`, plan.time, plan.branch, plan.group].filter(Boolean).join(" · ");
}
export function displayLessonDay(date:string){
 const day=new Date(date.slice(0,10)+'T12:00:00Z');
 return Number.isFinite(day.getTime())?day.toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric',weekday:'long',timeZone:'Europe/Istanbul'}):'Tarih teyit edilecek';
}
export function trainingInfo(time:string){
 return '*'+time+'*  Tesiste buluşma ve kara antrenmanı\n';
}
export const equipment='Kara antrenmanı için spor kıyafeti, temiz spor ayakkabısı ve su getirmenizi rica ederiz. Yüzme malzemelerinizi de yanınıza almayı unutmayın.';
export function compensationChangeMessage(name:string,previous:MakeupMessagePlan,next:MakeupMessagePlan|null,initial=false,land='',dates:string[]=[]){
 const adult=/yetişkin|yetiskin|adult|master/i.test(previous.courseType||next?.courseType||'');
 const title=next?(initial?'TELAFİ PROGRAMI':'TELAFİ TARİHİ DEĞİŞİKLİĞİ'):'TELAFİ İPTALİ';
 const before=displayLessonDay(previous.date)+(previous.time?' · '+previous.time:'');
 const lines=['*SPRİNT YÜZME OKULU | '+title+'*','Değerli '+(adult?'Kursiyerimiz':'Velimiz')+','];
 if(next){
  lines.push(initial?'*'+name+'* için iptal edilen yüzme dersinin telafi programı aşağıdadır.':'*'+name+'* için telafi programı güncellendi. Lütfen yeni tarih ve saati dikkate alın.');
  lines.push((initial?'İptal edilen ders':'Önceki telafi')+' · '+before);
  const venue=next.group?.split(' · ')[0]===next.branch?next.branch:next.branch||next.group;
  const course=next.group?.split(' · ').pop()?.trim();
  const label=course&&/^(Takım|Altyapı|Takım Altyapı|Çocuk|Yetişkin|Master)$/i.test(course)?course:'';
  lines.push(['*'+displayLessonDay(next.date)+'*',[venue,label].filter(Boolean).join(' · '),(land?trainingInfo(land):'')+'*'+(next.time||'Saat teyit edilecek')+'*  Yüzme telafisi'].filter(Boolean).join('\n'));
  if(land)lines.push(equipment);
  lines.push('Bu program mevcut telafi hakkı kapsamında olup '+(land?'kara antrenmanı dahil ':'')+'paketinizden ek ders düşülmez.');
 }else{
  lines.push('*'+name+'* için planlanan aşağıdaki telafi dersi iptal edildi.','*'+before+'*'+(previous.branch?'\n'+previous.branch:''),'Yeni bir tarih belirlenirse sizi ayrıca bilgilendireceğiz.');
 }
 if(dates.length)lines.push(dates.join('\n'));
 lines.push('Sorularınız için bu mesajı yanıtlayabilirsiniz.','*Sprint Yüzme Okulu Yönetimi*');
 return lines.join('\n\n');
}
export function latestPlannedMakeupDate(lessons: { lesson_date: string; status: string }[]) {
  return lessons.reduce<string | null>((latest, lesson) =>
    lesson.status === "planned" && (!latest || lesson.lesson_date > latest)
      ? lesson.lesson_date
      : latest, null);
}

export function compensationEndDate(normalEnd: string | null | undefined, lessons: {lesson_date:string;status:string}[]) {
  const lastMakeup = latestPlannedMakeupDate(lessons);
  return lastMakeup && (!normalEnd || lastMakeup > normalEnd) ? lastMakeup : normalEnd || null;
}
