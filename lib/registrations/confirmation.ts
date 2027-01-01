import { isReceivedPayment } from "../guardian/payment-summary";

const days = ["Pazar","Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi"];
const money = (value:number) => value.toLocaleString("tr-TR",{maximumFractionDigits:2})+" TL";
const dateLabel = (iso:string) => iso.split("-").reverse().join(".")+" "+days[new Date(iso+"T12:00:00Z").getUTCDay()];
const minutes = (v:string) => Number(v.slice(0,2))*60+Number(v.slice(3,5));
type Row = Record<string,any>;

export function confirmationText(student:Row, period:Row, rows:Record<string,Row[]>) {
  if(student.status!=="active" || !student.is_active || !student.student_number || period.status!=="active" || period.student_id!==student.id) return "";
  const group=rows.groups.find(x=>x.id===period.group_id);
  const branch=rows.branches.find(x=>x.id===group?.branch_id && x.id===student.branch_id);
  const plan=rows.plans.find(x=>x.student_id===student.id && x.enrollment_id===period.id && x.group_id===period.group_id);
  const membership=rows.members.find(x=>x.student_id===student.id && x.group_id===period.group_id);
  const pack=rows.packages.find(x=>x.id===period.package_id);
  if(!group?.name || !group.course_type || !branch?.name || !plan || !membership || !period.total_lessons || !period.start_date || !period.planned_end_date) return "";
  const selected:number[]=plan.selected_weekdays?.length ? plan.selected_weekdays : period.lesson_weekdays || [];
  const weekdays=[...new Set(selected.map(d=>Number(d)===7?0:Number(d)))].sort((a,b)=>(a||7)-(b||7));
  const program:string[]=[];
  for(const day of weekdays){
    const slots=rows.slots.filter(x=>x.group_id===group.id && x.weekday===day).sort((a,b)=>a.start_time.localeCompare(b.start_time));
    if(!slots.length || !days[day])return "";
    for(const slot of slots){
      const duration=minutes(slot.end_time)-minutes(slot.start_time);
      if(!(duration>0))return "";
      program.push("🔹 *"+days[day]+" | "+slot.start_time.slice(0,5)+" – "+slot.end_time.slice(0,5)+"* · "+duration+" dk");
    }
  }
  if(!program.length)return "";
  const first=new Date(period.start_date+"T12:00:00Z");
  while(!weekdays.includes(first.getUTCDay()) && Number.isFinite(first.getTime()))first.setUTCDate(first.getUTCDate()+1);
  if(!Number.isFinite(first.getTime()) || first.toISOString().slice(0,10)>period.planned_end_date)return "";
  const paymentPlan=rows.fees.find(x=>x.enrollment_id===period.id && x.status!=="cancelled");
  const amount=Number(paymentPlan?.total_amount ?? period.package_price ?? pack?.price ?? NaN);
  const extra=new Set(rows.extra.map(x=>x.new_value?.payment_id));
  const paid=rows.payments.filter(x=>x.enrollment_id===period.id && !x.cancelled_at && !extra.has(x.id) && isReceivedPayment(x.payment_status)).reduce((n,x)=>n+Number(x.amount),0);
  if(!Number.isFinite(amount+paid) || amount<0)return "";
  const remaining=Math.max(0,amount-paid);
  const coachId=rows.audit.find(x=>x.source_id===period.id)?.new_value?.coach_id || group.primary_coach_id;
  const coach=rows.coaches.find(x=>x.id===coachId)?.full_name || "Sprint Yüzme Okulu Antrenörü";
  const kind=rows.consents.find(x=>x.student_id===student.id)?.registration_for;
  const adult=kind==="adult" || (!kind&&!student.guardian_name&&!student.guardian_phone);
  const name=[student.first_name,student.last_name].filter(Boolean).join(" ");
  const greeting=adult ? "Sayın *"+name+"*," : student.guardian_name ? "Sayın Velimiz *"+student.guardian_name+"*," : "Değerli Velimiz,";
  const location=/^https?:\/\//i.test(branch.location_url||"") ? branch.location_url : "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(branch.name+" Yüzme Havuzu Antalya");
  const result=[
    "🏊‍♂️ *SPRİNT YÜZME OKULU*\n_KAYIT ONAYI VE EĞİTİM BİLGİLENDİRMESİ_",
    greeting,
    adult ? "✅ *KAYDINIZ ONAYLANMIŞTIR.*" : "✅ *"+name+"* adlı öğrencimizin *kaydı onaylanmıştır.*",
    "Sprint Yüzme Okulu ailesine hoş geldiniz. 💙\nSizi aramızda görmekten mutluluk duyuyor, keyifli ve başarılı bir eğitim dönemi diliyoruz.",
    ["👤 *KURSİYER BİLGİLERİ*","Ad soyad • *"+name+"*","Öğrenci no • *"+student.student_number+"*","Şube • *"+branch.name+"*","Eğitim • *"+group.course_type+"*","Grup • *"+group.name+"*","Antrenör • *"+coach+"*","Kayıt durumu • *Kesin kayıt ✓*"].join("\n"),
    ["📅 *EĞİTİM PROGRAMINIZ*",...new Set(program),"Paket • *"+(pack?.name||"Özel program")+"*","*"+period.total_lessons+" ders · Haftada "+weekdays.length+" gün*","Başlangıç • *"+dateLabel(period.start_date)+"*","🟢 İlk ders • *"+dateLabel(first.toISOString().slice(0,10))+"*","🏁 Planlanan bitiş • *"+dateLabel(period.planned_end_date)+"*"].join("\n"),
    ["💳 *ÖDEME BİLGİLERİNİZ*","Eğitim ücreti • *"+money(amount)+"*","Ödenen • *"+money(paid)+"*","Kalan • *"+money(remaining)+"*","Vade • *"+dateLabel(period.payment_due_date||period.start_date)+"*","Durum • *"+(!remaining?"Ödendi":paid?"Kısmi ödeme":"Bekleniyor")+"*"].join("\n"),
    ["🎒 *DERS İÇİN GEREKLİ MALZEMELER*","🎁 *Sprint yüzücü bonesi* okulumuzun hediyesidir.","🥽 *Yüzücü gözlüğü* getirebilir veya okulumuzdan temin edebilirsiniz.","*Yüzme kıyafeti* olarak mayo, bikini, yüzme şortu veya haşema kullanabilirsiniz.","🩴 Kaymaz tabanlı *terlik* öneriyoruz.","*Havlu ve kişisel bakım malzemelerinizi* yanınızda bulundurmanızı rica ederiz."].join("\n"),
    "📍 *EĞİTİM TESİSİ VE KONUM*\n*"+branch.name+"*\nYol tarifi\n"+location,
    "📱 *SPRİNTOS DİJİTAL KURSİYER PANELİ*\n✓ Ders programı ve kalan ders hakları\n✓ Yoklama ve katılım\n✓ Ödeme bilgileri ve telafi dersleri\n✓ Gelişim raporları\n✓ Duyurular ve okul kuralları\n✓ Talep ve iletişim işlemleri\n\n🔐 *Kursiyer paneline giriş*\nhttps://panel.larayuzmekursu.com/veli-paneli\n_Giriş bilgileriniz ayrıca iletilecektir._",
    "📢 *ÖNEMLİ HATIRLATMALAR*\nHazırlık ve havuza giriş işlemleri için dersten *en az 15 dakika önce* tesiste olmanızı rica ederiz.\nGüncel duyuruları WhatsApp grubumuzdan ve dijital panelimizden takip edebilirsiniz.",
    "📞 *İLETİŞİM VE DESTEK*\n*"+(branch.contact_phone||"+90 (551) 896 83 19")+"*\n🌐 sprintyuzmekursu.com",
    "*Birlikte nice başarılı kulaçlara!*\n💙 *SPRİNT YÜZME OKULU*\n_Antalya’nın En Köklü Yüzme Okulu_"
  ].join("\n\n");
  return /[{}�]|undefined|NaN/.test(result)||result.length>4000 ? "" : result;
}

/** Use the caller's scoped Supabase session. Never prepare from draft data. */
export async function loadConfirmations(db:any,org:string,ids:string[]){
  const result:Record<string,string>={};
  if(!ids.length || !org)return result;
  const read=(name:string,fields:string)=>db.from(name).select(fields).eq("organization_id",org);
  const byStudent=(name:string,fields:string)=>read(name,fields).in("student_id",ids);
  const queries:Record<string,any>={
    people:read("students","id,first_name,last_name,student_number,status,is_active,guardian_name,guardian_phone,branch_id").in("id",ids).eq("is_deleted",false),
    periods:byStudent("student_enrollments","*").eq("status","active").order("created_at",{ascending:false}),
    plans:byStudent("student_attendance_plans","student_id,group_id,enrollment_id,selected_weekdays").eq("is_active",true),
    members:byStudent("student_group_memberships","student_id,group_id").eq("is_active",true),
    consents:byStudent("registration_consents","student_id,registration_for").order("accepted_at",{ascending:false}),
    extra:byStudent("student_activity_logs","new_value").eq("activity_type","financial_obligation_payment"),
    branches:read("branches","id,name,location_url,contact_phone"),
    coaches:read("profiles","id,full_name").eq("role","coach"),
    groups:read("training_groups","id,name,branch_id,course_type,primary_coach_id"),
    slots:read("lesson_schedules","group_id,weekday,start_time,end_time").eq("is_active",true),
    packages:read("course_packages","id,name,price"),
  };
  const rows:Record<string,Row[]>={};
  async function fetchAll(set:Record<string,any>){
    const entries=Object.entries(set);
    const responses=await Promise.all(entries.map(([,query])=>query));
    return responses.every(({data,error},i)=>{
      if(error||!data||data.length>=1000)return false;
      rows[entries[i][0]]=data;
      return true;
    });
  }
  if(!await fetchAll(queries))return result;
  const periods=rows.periods.map(p=>p.id);
  if(!periods.length || !await fetchAll({
    audit:byStudent("student_activity_logs","source_id,new_value").eq("activity_type","registration_completed").in("source_id",periods),
    payments:byStudent("student_payments","id,enrollment_id,amount,payment_status,cancelled_at").in("enrollment_id",periods),
    fees:byStudent("student_payment_plans","enrollment_id,total_amount,status").in("enrollment_id",periods),
  }))return result;
  for(const student of rows.people){
    const period=rows.periods.find(p=>p.student_id===student.id);
    if(period)result[student.id]=confirmationText(student,period,rows);
  }
  return result;
}
