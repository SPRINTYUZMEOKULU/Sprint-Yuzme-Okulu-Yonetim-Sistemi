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
function messagePlace(plan:MakeupMessagePlan){
 const branch=plan.branch?.trim()||'';
 const group=plan.group?.trim()||'';
 const detail=group.split(' · ').filter(part=>part.trim()!==branch&&!/\d{1,2}[:.]\d{2}|Pazartesi|Salı|Çarşamba|Perşembe|Cuma|Pazar/i.test(part)).join(' · ');
 return [branch,detail].filter(Boolean).join(' · ');
}
export function compensationChangeMessage(name:string,previous:MakeupMessagePlan,next:MakeupMessagePlan|null,initial=false,land='',dates:string[]=[],scope:"group"|"individual"|"swim"="swim"){
 const title=!next?'TELAFİ İPTALİ':!initial?'TELAFİ GÜNCELLENDİ':land?'KARA ANTRENMANI VE YÜZME TELAFİSİ':scope==='group'?'GRUP TELAFİSİ':scope==='individual'?'BİREYSEL TELAFİ DERSİ':'YÜZME TELAFİSİ';
 const adult=/yetişkin|yetiskin|adult|master/i.test((previous.courseType||next?.courseType||'').toLocaleLowerCase('tr-TR'));
 const before=[displayLessonDay(previous.date),previous.time].filter(Boolean).join(' · ');
 const lines=['*SPRİNT YÜZME OKULU | '+title+'*','',adult?'Değerli Kursiyerimiz,':'Değerli Velimiz,',''];
 const person='*'+name+'*';
 if(!next){
  lines.push(person+' için planlanan yüzme telafisi iptal edildi.','*İptal edilen telafi* · '+before);
  const place=messagePlace(previous);
  if(place)lines.push('📍 '+place);
 }else{
  lines.push(person+(initial?' için saklı tutulan telafi hakkı aşağıdaki seansa aktarıldı.':' için planlanan yüzme telafisinin tarihi veya seansı değişti.'),'',
   (initial?'*İptal edilen ders*':'*Önceki telafi*')+' · '+before);
  if(!initial&&previous.branch&&previous.branch!==next.branch)lines.push('Önceki havuz · '+previous.branch);
  lines.push('','📅 *'+displayLessonDay(next.date)+'*');
  const place=messagePlace(next);
  if(place)lines.push('📍 *'+place+'*');
  if(land)lines.push(trainingInfo(land).trimEnd());
  lines.push('• *'+(next.time||'Saat teyit edilecek')+'* Yüzme telafisi');
  if(land)lines.push('',equipment);
  if(initial&&scope==='individual')lines.push('','Bu değişiklik yalnızca belirtilen telafi dersi için geçerlidir.');
  if(initial&&scope==='group')lines.push('','Diğer dersleriniz mevcut programınız doğrultusunda devam edecektir.');
  if(!initial)lines.push('','Lütfen yeni tarih ve saati dikkate alınız.');
  if(dates.length)lines.push('',...dates);
 }
 lines.push('','Sorularınız için bu mesajı yanıtlayabilirsiniz.','','*Sprint Yüzme Okulu Yönetimi*');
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

export const landOnlyTemplate=[
 '*SPRİNT YÜZME OKULU | KARA ANTRENMANI*','',
 '*{ogrenci_adi}* için kara antrenmanı planlanmıştır.','',
 '📅 *{antrenman_tarihi}*','🕐 *{antrenman_saati}*','📍 *{bulusma_yeri}*','',equipment,'',
 'Kara antrenmanı yüzme ders haklarından düşülmez.','',
 '*Sprint Yüzme Okulu Yönetimi*'
].join('\n');

export function operationNotice(p:{name:string;adult:boolean;source:string;reason:string;detail:string;kind:"append_end"|"custom"|"reserve";previousEnd?:string|null;end?:string|null;group:boolean;moving:boolean}){
 const title=p.kind==='reserve'?'DERS İPTALİ VE SAKLI TELAFİ HAKKI':p.moving?'TELAFİ GÜNCELLENDİ':p.kind==='append_end'?'PAKET SONUNA EKLENEN TELAFİ':p.group?'GRUP TELAFİSİ':'BİREYSEL TELAFİ DERSİ';
 const lines=['*SPRİNT YÜZME OKULU | '+title+'*','',p.adult?'Değerli Kursiyerimiz,':'Değerli Velimiz,','',
 '*'+p.name+'* için '+(p.moving?'planlanan telafi seansı değişti.':'aşağıdaki yüzme dersi iptal edildi.'),
 (p.moving?'*Önceki telafi*':'*İptal edilen ders*')+' · '+p.source,'*Nedeni* · '+p.reason,''];
 if(p.kind==='append_end')lines.push('Bir telafi dersi eğitim döneminizin sonuna eklendi.','');
 lines.push(p.detail);
 if(p.kind!=='reserve'){
  if(p.previousEnd)lines.push('','*Önceki dönem bitişi* · '+displayLessonDay(p.previousEnd));
  if(p.end)lines.push('*Güncel dönem bitişi* · '+displayLessonDay(p.end));
  lines.push('',p.moving?'Lütfen yeni tarih ve saati dikkate alınız.':'Diğer dersleriniz mevcut programınız doğrultusunda devam edecektir.');
 }
 return [...lines,'','*Sprint Yüzme Okulu Yönetimi*'].join('\n');
}
