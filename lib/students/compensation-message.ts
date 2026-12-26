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
 return '• *'+time+'* Tesiste buluşma ve kara antrenmanı\n';
}
export const equipment='*Kara antrenmanı için* spor kıyafeti, temiz spor ayakkabısı ve su getirmenizi rica ederiz.';
export function compensationChangeMessage(name:string,previous:MakeupMessagePlan,next:MakeupMessagePlan|null,initial=false,land='',_dates:string[]=[]){
 const title=next?(initial?'YÜZME TELAFİSİ':'TELAFİ GÜNCELLENDİ'):'TELAFİ İPTALİ';
 const before=displayLessonDay(previous.date)+(previous.time?' · '+previous.time:'');
 const lines=['*SPRİNT YÜZME OKULU | '+title+'*','*'+name+'*'];
 if(!next)return [...lines,'*'+before+'* tarihindeki telafi dersi iptal edildi.',previous.branch||''].filter(Boolean).join('\n');
 const venue=next.branch||next.group||'';
 const course=next.group?.split(' · ').pop()?.trim();
 const label=course&&course!==venue&&/^(Takım|Altyapı|Takım Altyapı|Çocuk|Yetişkin|Master)$/i.test(course)?course:'';
 const place=[venue,label].filter(Boolean).join(' · ');
 lines.push((initial?'İptal edilen ders':'Önceki telafi')+' · '+before,'','📅 *'+displayLessonDay(next.date)+'*');
 if(place)lines.push('📍 *'+place+'*');
 lines.push((land?trainingInfo(land):'')+'• *'+(next.time||'Saat teyit edilecek')+'* Yüzme telafisi');
 if(land)lines.push('',equipment);
 return lines.join('\n');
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
