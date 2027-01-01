import { directions } from "@/lib/registrations/directions";
import { istanbulDate } from "@/lib/enrollment/dates";
import { sessionCoaches } from "./portal-sessions";
import { visibleSchedules } from "./presentation";
import { formatDisplayDate } from "@/lib/dates/display";
import { loadLessonRightsContext, rightsForEnrollment } from "@/lib/students/lesson-rights-context";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import {guardianLoadPlan,guardianHistoryPage,HISTORY_PAGE_SIZE,type GuardianDataView} from "./load-plan";

export type GuardianStudent = {
  id: string;
  first_name: string;
  last_name: string;
  status: string | null;
  birth_date: string | null;
  swimming_level: string | null;
  branch_id: string | null;
};

export type GuardianContext = {
  guardianDisplayName?: string;
  students: GuardianStudent[];
  issues: string[];
  selected: GuardianStudent | null;
  enrollment: any | null;
  group: any | null;
  branch: any | null;
  coursePackage: any | null;
  coach: any | null;
  schedules: any[];
  cancelledSlots?: {date:string; scheduleId:string; target?:string; targetId?:string; protectedDay?:boolean}[];
  makeupHistory?: {id:string;lesson_date:string}[];
  upcomingMakeups: {id: string; enrollment_id?:string|null; target_schedule_id?:string; target_group_id?:string; venue?:string; venueUrl?:string; lesson_date: string; schedule: {start_time: string; end_time: string; is_active: boolean; makeup_date?: string | null; organization_id: string} | null}[];
  attendance: any[];
  progress: any[];
  announcements: any[];
  payments: any[];
  obligations?: any[];
  paymentPlan: any | null;
  paymentInstallments: any[];
  messages: any[];
  requests: any[];
  paymentHistory: any[];
  historyPage: number;
  historyHasNext: boolean;
  unreadMessageCount?: number;
  openRequestCount?: number;
  documents: any[];
  consents: any[];
};

function emptyContext(students: GuardianStudent[] = [], issue?:string): GuardianContext {
  return {
    students,
    issues: issue?[issue]:[],
    selected: null,
    enrollment: null,
    group: null,
    branch: null,
    coursePackage: null,
    coach: null,
    schedules: [],
    upcomingMakeups: [],
    attendance: [],
    progress: [],
    announcements: [],
    payments: [],
    obligations: [],
    paymentPlan: null,
    paymentInstallments: [],
    messages: [],
    requests: [],
    paymentHistory: [],
    historyPage: 1,
    historyHasNext: false,
    documents: [],
    consents: [],
  };
}

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createAdminClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function getGuardianContext(userId: string, selectedId?: string, view:GuardianDataView="full", pageValue?:string, verifiedProfile?: {id:string; role:string; organization_id:string|null; is_active:boolean}): Promise<GuardianContext> {
  const plan=guardianLoadPlan(view),historyPage=guardianHistoryPage(pageValue);
  const admin = getAdminClient();

  if (!admin) return emptyContext([],"Portal bağlantısı şu anda kullanılamıyor.");

  const { data: profile, error: profileError } = verifiedProfile
    ? { data: verifiedProfile.id === userId && verifiedProfile.role === "guardian" && verifiedProfile.is_active ? verifiedProfile : null, error: null }
    : await admin
    .from("profiles")
    .select("id,organization_id,role,is_active")
    .eq("id", userId)
    .eq("role", "guardian")
    .eq("is_active", true)
    .maybeSingle();

  if(profileError)return emptyContext([],"Portal hesabı doğrulanamadı.");
  if (!profile?.organization_id) return emptyContext();

  const { data: guardian, error: guardianError } = await admin
    .from("guardians")
    .select("id,login_enabled,is_active,full_name")
    .eq("organization_id", profile.organization_id)
    .eq("auth_user_id", userId)
    .maybeSingle();

  if(guardianError)return emptyContext([],"Portal bağlantısı doğrulanamadı.");
  if (!guardian?.id || guardian.is_active === false || guardian.login_enabled === false) return emptyContext();

  const { data: students, error: studentsError } = await admin
    .from("students")
    .select("id,first_name,last_name,status,birth_date,swimming_level,branch_id,is_deleted,guardian_students!inner()")
    .eq("organization_id", profile.organization_id)
    .eq("guardian_students.guardian_id", guardian.id)
    .eq("guardian_students.portal_access", true)
    .eq("status", "active")
    .eq("is_deleted", false)
    .order("first_name");

  if(studentsError)return emptyContext([],"Kursiyer bilgileri yüklenemedi.");
  const studentList = (students || []) as GuardianStudent[];
  const selected = studentList.find((student) => student.id === selectedId) || studentList[0] || null;
  if (!selected) return emptyContext(studentList);

  const issues: string[] = [];
  const empty=()=>Promise.resolve({data:[] as any[],error:null,count:0});
  const emptyOne=()=>Promise.resolve({data:null as any,error:null});
  const base=(table:string,columns:string)=>admin.from(table).select(columns).eq("organization_id",profile.organization_id).eq("student_id",selected.id);
  const report=(label:string,result:{error:any})=>{if(result.error)issues.push(`${label} bilgileri yüklenemedi. Lütfen daha sonra tekrar deneyin.`);};
  async function allRows(table:string,columns:string,configure:(query:any)=>any){
    const rows:any[]=[];
    for(let offset=0;;offset+=500){
      const result=await configure(base(table,columns)).range(offset,offset+499);
      if(result.error)return {data:[],error:result.error};
      rows.push(...(result.data||[]));if((result.data||[]).length<500)return {data:rows,error:null};
    }
  }
  const enrollments=plan.enrollment?await base("student_enrollments","*").order("created_at",{ascending:false}):await empty();
  report("Kayıt",enrollments);
  const enrollment:any=(enrollments.data||[]).find((row:any)=>row.status==='active')||(enrollments.data||[])[0]||null;
  async function currentRights(){
    if(!plan.rights||!enrollment||!admin||!profile?.organization_id)return null;
    try{
      // The same central engine, read for exactly the enrollment already authorized above.
      const [used,context]=await Promise.all([
        admin.rpc("scheduled_used_lessons",{p_enrollment_id:enrollment.id}),
        loadLessonRightsContext(admin,profile.organization_id,[selected.id]),
      ]);
      if(used.error||used.data===null||!Number.isFinite(Number(used.data)))throw new Error("Bakiye doğrulanamadı.");
      enrollment.used_lessons=Number(used.data);
      return rightsForEnrollment(context,enrollment);
    }catch{issues.push("Ders bakiyesi doğrulanamadı. Son kayıtlı bilgiler gösteriliyor.");return null;}
  }
  const attendance=()=>{
    if(!plan.attendance)return empty();
    if(plan.attendanceHistory)return base("attendance_records","id,student_id,group_id,schedule_id,lesson_date,status,coach_note,enrollment_id").order("lesson_date",{ascending:false}).order("id").range((historyPage-1)*HISTORY_PAGE_SIZE,historyPage*HISTORY_PAGE_SIZE);
    if(plan.full)return allRows("attendance_records","id,student_id,group_id,schedule_id,lesson_date,status,coach_note,enrollment_id",q=>q.order("lesson_date",{ascending:false}).order("id"));
    if(!enrollment)return empty();
    return allRows("attendance_records","id,student_id,group_id,schedule_id,lesson_date,status,coach_note,enrollment_id",q=>{
      if(!enrollment.start_date)return q.eq("enrollment_id",enrollment.id).order("lesson_date",{ascending:false}).order("id");
      const legacy=`and(enrollment_id.is.null,lesson_date.gte.${enrollment.start_date}${enrollment.planned_end_date?`,lesson_date.lte.${enrollment.planned_end_date}`:""})`;
      return q.or(`enrollment_id.eq.${enrollment.id},${legacy}`).order("lesson_date",{ascending:false}).order("id");
    });
  };
  const noteQuery=()=>{
    if(!plan.notes)return empty();
    const columns = "id,student_id,author_id,note_type,body,target,is_guardian_visible,created_at";
    let q=base("student_notes", plan.progressOnly ? `${columns},author:profiles!student_notes_author_id_fkey(full_name)` : columns).eq("is_guardian_visible",true);
    if(plan.progressOnly)q=q.eq("note_type","coach");
    return q.order("created_at",{ascending:false}).order("id").limit(30);
  };
  const messageQuery=()=>{
    if(!plan.messages)return empty();
    let q=admin.from("guardian_messages").select(plan.overview?"id":"id,title,body,channel,read_at,created_at,student_id",plan.overview?{count:"exact",head:true}:undefined).eq("organization_id",profile.organization_id).eq("guardian_id",userId).or(`student_id.eq.${selected.id},student_id.is.null`);
    if(plan.overview)return q.is("read_at",null);
    return q.order("created_at",{ascending:false}).order("id").limit(40);
  };
  const requestQuery=()=>{
    if(!plan.requests)return empty();
    let q=admin.from("guardian_requests").select(plan.overview?"id":"id,subject,status,created_at,responded_at",plan.overview?{count:"exact",head:true}:undefined).eq("organization_id",profile.organization_id).eq("guardian_id",userId).eq("student_id",selected.id);
    if(plan.overview)return q.not("status","in","(resolved,rejected,archived)");
    return q.order("updated_at",{ascending:false}).limit(200);
  };
  const groupPromise = Promise.resolve(plan.group && enrollment?.group_id
    ? admin.from("training_groups").select("id,name,branch_id,primary_coach_id").eq("organization_id",profile.organization_id).eq("id",enrollment.group_id).maybeSingle()
    : emptyOne());
  const assignmentsPromise = Promise.resolve(plan.schedule
    ? base("lesson_student_assignments","coach_id,schedule_id,group_id").eq("is_active",true)
    : empty());
  const planPromise = Promise.resolve(plan.finance && enrollment
    ? base("student_payment_plans","id,total_amount,status").eq("enrollment_id",enrollment.id).maybeSingle()
    : emptyOne());

  const installmentsPromise = planPromise.then(async ({data: paymentPlan}) => paymentPlan?.id && paymentPlan.status !== "cancelled"
    ? admin.from("student_payment_installments").select("id,sequence_no,due_date,amount,paid_amount,status").eq("plan_id",paymentPlan.id).order("sequence_no")
    : empty());
  const branchIdPromise = groupPromise.then(({data: group}) => group?.branch_id || selected.branch_id);
  const branchPromise = branchIdPromise.then(async branchId => plan.branch && branchId
    ? admin.from("branches").select("id,name,address,location_url,phone").eq("organization_id",profile.organization_id).eq("id",branchId).maybeSingle()
    : emptyOne());
  const currentAssignmentsPromise = Promise.all([groupPromise, assignmentsPromise]).then(([group, assignments]) =>
    (assignments.data || []).filter((row:any) => row.group_id === group.data?.id));
  const schedulesPromise = Promise.resolve(plan.schedule&&enrollment?.group_id?admin.from("lesson_schedules").select("id,weekday,start_time,end_time").eq("organization_id",profile.organization_id).eq("group_id",enrollment.group_id).eq("is_active",true):empty());
  const coachesPromise = Promise.all([groupPromise,currentAssignmentsPromise,schedulesPromise]).then(async ([groupResult,personal,slots])=>{
    const group=groupResult.data;
    const none={data:[] as {id:string;names:string[]}[],error:null};
    if(!plan.coach||!group)return none;
    const visible=visibleSchedules(slots.data||[],enrollment,personal);
    const ids=visible.map(s=>s.id);
    const staff=ids.length && group.branch_id?await admin.from("lesson_staff_assignments")
      .select("schedule_id,coach_id").eq("organization_id",profile.organization_id)
      .eq("group_id",group.id).eq("branch_id",group.branch_id).eq("is_active",true).eq("assignment_role","coach")
      .in("schedule_id",ids).order("sort_order"):await empty();
    const selectedCoaches=personal.filter((a:any)=>!a.schedule_id||ids.includes(a.schedule_id));
    const coachIds=[...new Set([...selectedCoaches,...(staff.data||[])].map(a=>a.coach_id).concat(group.primary_coach_id).filter(Boolean))];
    if(!coachIds.length)return {...none,error:staff.error};
    const profiles=await admin.from("profiles").select("id,full_name").eq("organization_id",profile.organization_id)
      .eq("is_active",true).in("id",coachIds);
    return {data:sessionCoaches(visible.length?visible:[{id:""}],selectedCoaches,staff.data||[],group.primary_coach_id,profiles.data||[]),error:profiles.error||staff.error};
  });
  const announcementsPromise = Promise.all([groupPromise, branchIdPromise]).then(async ([groupResult, branchId]) => {
    if (!plan.announcements) return empty();
    const scopes = ["and(group_id.is.null,branch_id.is.null)"];
    if (branchId) scopes.push(`and(group_id.is.null,branch_id.eq.${branchId})`);
    if (groupResult.data?.id) scopes.push(`group_id.eq.${groupResult.data.id}`);
    return admin.from("announcements").select("id,title,body,branch_id,group_id,published_at,created_at").eq("organization_id",profile.organization_id).eq("is_published",true).or(scopes.join(",")).order("published_at",{ascending:false}).limit(200);
  });

  const [attendanceRes,notesRes,paymentsRes,messagesRes,documentsRes,consentsRes,requestsRes,planRes,groupRes,packageRes,assignmentsRes,currentAssignments,paymentHistoryRes,rights,obligationsRes,obligationPaymentsRes,schedulesRes,installmentsRes,branchRes,coachesRes,announcementsRes,makeupsRes,cancelledRes,closuresRes]=await Promise.all([
    attendance(),noteQuery(),
    plan.finance&&enrollment?allRows("student_payments",plan.full?"id,enrollment_id,amount,payment_status,payment_method,received_at,cancelled_at":"id,enrollment_id,amount,payment_status,cancelled_at",q=>(plan.full?q:q.eq("enrollment_id",enrollment.id)).order("id")):empty(),
    messageQuery(),
    plan.documents?admin.from("guardian_documents").select(plan.overview?"id,version,requires_consent":"*").eq("organization_id",profile.organization_id).eq("is_active",true).order("sort_order").order("created_at",{ascending:false}):empty(),
    plan.documents?admin.from("guardian_consents").select("id,document_id,document_version,accepted_at,student_id").eq("organization_id",profile.organization_id).eq("guardian_id",userId).eq("student_id",selected.id).order("accepted_at",{ascending:false}):empty(),
    requestQuery(),
    planPromise,
    groupPromise,
    plan.finance&&enrollment?.package_id?admin.from("course_packages").select("id,name,price,lesson_count").eq("organization_id",profile.organization_id).eq("id",enrollment.package_id).maybeSingle():emptyOne(),
    assignmentsPromise,
    currentAssignmentsPromise,
    plan.paymentHistory?base("student_payments","id,enrollment_id,amount,payment_status,payment_method,received_at,cancelled_at").order("received_at",{ascending:false}).order("id").range((historyPage-1)*HISTORY_PAGE_SIZE,historyPage*HISTORY_PAGE_SIZE):empty(),
    currentRights(),
    plan.finance?allRows("student_financial_obligations","id,enrollment_id,title,amount,paid_amount,due_date,status,obligation_type",q=>q.order("due_date").order("id")):empty(),
    plan.finance?allRows("student_activity_logs","new_value",q=>q.eq("activity_type","financial_obligation_payment").order("id")):empty(),
    schedulesPromise,
    installmentsPromise,branchPromise,coachesPromise,announcementsPromise,
    plan.attendanceHistory || plan.full || plan.overview
      ? allRows("student_compensation_lessons","id,status,enrollment_id,target_group_id,target_schedule_id,lesson_date,schedule:lesson_schedules!student_compensation_lessons_target_schedule_id_fkey(start_time,end_time,is_active,makeup_date,organization_id)",
          q=>(enrollment?.id && (plan.overview||plan.attendanceHistory)
            ? q.in("status",["planned","completed"]).or(`enrollment_id.eq.${enrollment.id},and(enrollment_id.is.null,status.eq.planned,lesson_date.gte.${istanbulDate()})`)
            : q.eq("status","planned").gte("lesson_date",istanbulDate())).order("lesson_date").order("id"))
      : empty(),
    plan.overview && enrollment?.start_date && enrollment.group_id
      ? allRows("student_activity_logs","id,old_value,new_value",q=>q
          .eq("activity_type","lesson_cancellation_compensation")
          .eq("new_value->>group_id",enrollment.group_id)
          .gte("old_value->>cancelled_lesson_date",enrollment.start_date).order("id"))
      : empty(),
    plan.overview && enrollment?.start_date && enrollment.group_id
      ? admin.from("lesson_session_exceptions").select("lesson_date,schedule_id").eq("organization_id",profile.organization_id)
          .eq("group_id",enrollment.group_id).gte("lesson_date",enrollment.start_date)
          .in("exception_type",["cancelled","not_held","pool_closed","frozen"]).not("schedule_id","is",null)
      : empty(),
  ]);
  const venues = new Map<string,string>();
  const venueUrls = new Map<string,string>();
  if(plan.overview && makeupsRes.data?.some(row=>row.status==="planned")){
    const groups = await admin.from("training_groups").select("id,branch_id")
      .eq("organization_id",profile.organization_id).in("id",Array.from(new Set(makeupsRes.data.filter((r:any)=>r.status==="planned").map((r:any)=>r.target_group_id).filter(Boolean))));
    const ids = (groups.data||[]).map(g=>g.branch_id).filter(Boolean);
    if(ids.length){
      const venuesResult = await admin.from("branches").select("id,name,location_url").eq("organization_id",profile.organization_id).in("id",ids);
      for(const g of groups.data||[]){
        const branch = venuesResult.data?.find(b=>b.id===g.branch_id);
        if(branch?.name) {
          venues.set(g.id,branch.name);
          const route=directions(branch.name) || (branch.location_url?.includes("maps/search")?"":branch.location_url); if(route) venueUrls.set(g.id,route);
        }
      }
    }
  }
  report("Ders iptalleri",cancelledRes);
  report("Şube kapanışları",closuresRes);
  for(const [label,result] of [["Yoklama",attendanceRes],["Gelişim",notesRes],["Ödeme",paymentsRes],["Mesaj",messagesRes],["Belge",documentsRes],["Onay",consentsRes],["Talep",requestsRes],["Ödeme planı",planRes],["Grup",groupRes],["Ödeme paketi",packageRes],["Eğitmen atamaları",assignmentsRes],["Ödeme geçmişi",paymentHistoryRes],["Ödeme ek borçları",obligationsRes],["Ödeme eşleştirmeleri",obligationPaymentsRes]] as const)report(label,result);
  if(enrollment&&rights)enrollment.lesson_rights=rights;
  const group = groupRes.data || null;
  const branchId = group?.branch_id || selected.branch_id;
  for(const [label,result] of [["Ödeme planı",installmentsRes],["Şube",branchRes],["Eğitmen",coachesRes],["Ders programı",schedulesRes],["Telafi programı",makeupsRes],["Duyuru",announcementsRes]] as const)report(label,result);
  const progress=(notesRes.data||[]).map((item:any)=>({...item,note:item.body,visible_to_guardian:item.is_guardian_visible,coach_id:item.author_id}));
  const obligationPaymentIds=new Set((obligationPaymentsRes.data||[]).map((row:any)=>row.new_value?.payment_id).filter(Boolean));
  const history=plan.attendanceHistory?attendanceRes.data:paymentHistoryRes.data;
  return {
    guardianDisplayName:guardian.full_name?.trim(),students:studentList,issues,selected,enrollment,group,branch:branchRes.data||null,coursePackage:packageRes.data||null,
    coach:coachesRes.data.some(row=>row.names.length)?{full_name:[...new Set(coachesRes.data.flatMap(row=>row.names))].join(", ")}:null,
    schedules:visibleSchedules(group ? schedulesRes.data||[] : [],enrollment,currentAssignments).map(slot=>({...slot,coachNames:coachesRes.data.find(row=>row.id===slot.id)?.names.join(", ")})),
    cancelledSlots:[...(cancelledRes.data||[]).map(row=>({date:row.old_value?.cancelled_lesson_date,scheduleId:row.old_value?.schedule_id,target:row.new_value?.compensation_date,targetId:row.new_value?.target_schedule_id})),
      ...(closuresRes.data||[]).map((row:{lesson_date:string;schedule_id:string})=>({date:row.lesson_date,scheduleId:row.schedule_id,protectedDay:true}))],
    makeupHistory:(makeupsRes.data||[]).filter(row=>row.status==="completed").map(({id,lesson_date})=>({id,lesson_date})),
    upcomingMakeups:(makeupsRes.data||[]).filter(row=>row.status==="planned").map(row=>({...row,venue:venues.get(row.target_group_id),venueUrl:venueUrls.get(row.target_group_id),schedule:(row.schedule?.is_active || row.schedule?.makeup_date===row.lesson_date) && row.schedule.organization_id===profile.organization_id ? row.schedule : null})),
    attendance:plan.attendanceHistory?(attendanceRes.data||[]).slice(0,HISTORY_PAGE_SIZE):attendanceRes.data||[],
    progress:progress.filter((note:any)=>note.note_type==='coach'),
    announcements:(announcementsRes.data||[]).filter((a:any)=>a.group_id?a.group_id===group?.id:a.branch_id?a.branch_id===branchId:true),
    obligations:obligationsRes.data||[],
    payments:(paymentsRes.data||[]).map((row:any)=>({...row,is_obligation_payment:obligationPaymentIds.has(row.id)})),paymentHistory:(paymentHistoryRes.data||[]).slice(0,HISTORY_PAGE_SIZE).map((row:any)=>({...row,is_obligation_payment:obligationPaymentIds.has(row.id)})),
    historyPage,historyHasNext:Boolean(history&&history.length>HISTORY_PAGE_SIZE),
    paymentPlan:planRes.data||null,paymentInstallments:installmentsRes.data||[],
    requests:requestsRes.data||[],openRequestCount:plan.overview?requestsRes.count||0:undefined,
    unreadMessageCount:plan.overview?messagesRes.count||0:undefined,
    messages:[...(messagesRes.data||[]),...(!plan.overview?progress.map((note:any)=>({id:note.id,kind:'note',title:note.note_type==='coach'?'Eğitmen notu':'Yönetim notu',body:note.body,created_at:note.created_at,channel:'Öğrenci dosyası',student_id:selected.id})):[])].sort((a:any,b:any)=>String(b.created_at).localeCompare(String(a.created_at))),
    documents:documentsRes.data||[],consents:consentsRes.data||[],
  };
}

export function weekdayLabel(value: number) {
  return ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"][value === 7 ? 0 : value] || "";
}

export function formatDate(value?: string | null) {
  if (!value) return "—";
  return formatDisplayDate(value);
}

export function formatMoney(value?: number | string | null) {
  const amount = Number(value || 0);
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(amount);
}
