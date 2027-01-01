"use client";

import {draftMessage,portalMessage} from "@/lib/messaging/message-subject";
import MessageText from "@/app/components/message-text";
import { recordLabels } from "@/lib/messaging/record-fields";
import { assistantMessageKey } from "@/lib/assistant/message-format";

import TemplateEditor, { type EditableTemplate } from "@/app/ayarlar/template-form";
import { compensationDateFields, fieldExamples, templateFields } from "@/lib/messaging/template-fields";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  SPRINT_MESSAGE_TEMPLATES,
  renderSprintMessage,
  type SprintMessageKey,
  type SprintMessageTemplate,
} from "@/lib/messaging/sprint-message-catalog";
import { readyAudience, recipientName, nameOnlyMessage, addressedMessage, participant, guardianName, brokenMessage } from "@/lib/messaging/ready-recipient";
import { openConfirmation } from "@/lib/registrations/open-confirmation";
import { confirmPortalSetupSent } from "@/app/veliler/portal-credential-actions";
import { currentRecipient, navigateWhatsapp } from "@/lib/messaging/current-recipient";
import { labels, suggested, matches, type Target, type Info } from "@/lib/messaging/target";
import { checkMessageTarget, guardianBulletinNumbers, addGiftLessons } from "./actions";
import styles from "./page.module.css";

type Branch = { id:string; name:string; is_active:boolean };
type Group = { id:string; name:string; branch_id:string; course_type?:string|null; is_active:boolean };
type Schedule = { id:string; group_id:string; branch_id:string; weekday:number; start_time:string; end_time:string; is_active:boolean };
type Student = { student_number?:string|null; guardian_name?:string|null; id:string; first_name:string; last_name:string; phone?:string|null; guardian_phone?:string|null; branch_id?:string|null; preferred_group_id?:string|null; status:string };
type Membership = { student_id:string; group_id:string; is_active:boolean };
type AttendancePlan = { student_id:string; group_id?:string|null; selected_weekdays?:number[]|null; is_active:boolean };
type Props = { details?:Record<string,Info>; noticeBranch?:string; records?:Record<string,Record<string,string|null>>; verified?:Record<string,string>|null; allowBulletins?:boolean; assistantUserId?: string; editableTemplates: EditableTemplate[] | null; compensationDates: Record<string, Record<string, string | null>>; templates?:SprintMessageTemplate[]; branches:Branch[]; groups:Group[]; schedules:Schedule[]; students:Student[]; memberships:Membership[]; attendancePlans:AttendancePlan[]; whatsappApiReady?:boolean };
type QueueItem = { registrationNotice?:boolean; setupDispatch?:string; target?:Target; targetBranch?:string; nameOnly?:boolean; copies?:QueueItem[]; draft?:string; bulletin?:boolean; interactionId?:string; portalDeliveryId?:string; templateKey?:string; templateTitle?:string; studentId:string; studentName:string; phone:string; message:string; status:"waiting"|"opened"|"sent"|"error" };

const STATUS_LABELS:Record<string,string>={sent:"Gönderildi",confirmed:"Gönderim onaylandı",opened:"WhatsApp açıldı · Onay bekliyor",failed:"Gönderilemedi",prepared:"Hazırlandı"};
const CATEGORY_LABELS:Record<string,string>={registration:"Kayıt ve yenileme",lesson:"Ders ve katılım",payment:"Ödeme ve banka",operation:"Program ve duyurular",gift:"Hediye ders",general:"Genel iletişim"};
function TemplateIcon({category}:{category:string}){
  const paths:Record<string,string>={registration:"M8 4h8v4H8z M6 6H4v15h16V6h-2 M8 13h8 M8 17h5",lesson:"M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 15l2 2 5-5",payment:"M3 6h18v13H3z M3 10h18 M6 15h4",operation:"M12 3v3 M12 18v3 M3 12h3 M18 12h3 M16 8a6 6 0 1 0 0 8 M12 9v4l3 2",gift:"M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8C4 8 5 1 9 3l3 5 M12 8c8 0 7-7 3-5z",general:"M3 4h18v13H8l-5 4z M7 8h10 M7 12h7"};
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[category]||paths.general}/></svg>;
}

const DAYS:Record<number,string> = {1:"Pzt",2:"Sal",3:"Çar",4:"Per",5:"Cum",6:"Cmt",7:"Paz"};

function studentName(s:Student){ return `${s.first_name||""} ${s.last_name||""}`.trim(); }
function cleanPhone(v?:string|null){
  const digits=(v||"").replace(/\D/g,"");
  if(!digits) return "";
  if(digits.startsWith("90")) return digits;
  if(digits.startsWith("0")) return `90${digits.slice(1)}`;
  if(digits.length===10) return `90${digits}`;
  return digits;
}

export default function MessageCenter({details={},noticeBranch,records={},verified,allowBulletins,templates=SPRINT_MESSAGE_TEMPLATES,branches,groups,schedules,students,memberships,attendancePlans,editableTemplates,compensationDates,assistantUserId,whatsappApiReady=false}:Props){
  const [nameOnly,setNameOnly]=useState(false);
  const [emptySelection,setEmptySelection]=useState(false);
  const [bulletin,setBulletin]=useState(false);
  const guides=[
   ["Veli paneli ve bildirimler","Çocuğunuzun ders tarihlerini, yoklama durumunu, kalan haklarını ve ödeme bilgilerini artık tek ekranda takip edebilirsiniz.\n\n1. https://kayit.sprintyuzmekursu.com/veli-paneli bağlantısından veli hesabınıza giriş yapın.\n2. Telefonunuzda “Bildirimleri Aç” seçeneğini gördüğünüzde dokunun ve izin verin.\n3. Ders ve telafi duyuruları için paneldeki bildirim zilini kontrol edin.\n\nGirişte yardıma ihtiyacınız olursa bu mesaja yanıt verebilirsiniz."],
   ["Ders programı","Bu haftanın ders günlerini ve saatlerini veli panelindeki Dönem takvimi bölümünden kontrol edebilirsiniz.\n\nhttps://kayit.sprintyuzmekursu.com/veli-paneli\n\nDerse gelirken bone, gözlük, havlu ve terlik getirmeyi unutmayalım. Havuzda görüşmek üzere!"],
   ["Katılım ve telafi","Düzenli katılım, çocuklarımızın suda güven kazanmasına ve öğrendiklerini pekiştirmesine yardımcı olur. Bireysel devamsızlıkta ders hakkı kullanılır ve telafi yapılmaz. Havuz kaynaklı iptallerde toplu telafi planlanır. Kesinleşen tarih ve saati veli panelindeki takvimden takip edebilirsiniz."],
   ["Ödeme bilgileri","Güncel ödeme durumunuzu ve ödeme geçmişinizi veli panelinden kontrol edebilirsiniz. Bir farklılık görürseniz lütfen bize özel mesajla ulaşın.\n\nhttps://kayit.sprintyuzmekursu.com/veli-paneli"]
  ];
  function applyGuide(i:number){
    setTemplateKey("general");setFieldValues({});setMediaUrl("");setPreviewId("");setPortalResult("");setApiResult("");
    setMessage(guides[i][1]+"\n\n*SPRİNT YÜZME OKULU*");
  }
  const [tab,setTab] = useState<"compose"|"templates"|"media"|"history"|"gift">("compose");
  const [templateSearch,setTemplateSearch]=useState("");
  const [category,setCategory]=useState("");
  const [fieldValues,setFieldValues]=useState<Record<string,string>>({});
  const [historyStudentId,setHistoryStudentId]=useState("");
  const [history,setHistory]=useState<any[]>([]);
  const [historyState,setHistoryState]=useState("");
  const [historyVersion,setHistoryVersion]=useState(0);
  useEffect(()=>{
    if(tab!=="history"||!historyStudentId)return;
    const controller=new AbortController();
    setHistory([]);setHistoryState("Mesaj geçmişi yükleniyor…");
    fetch(`/api/student-message-history?studentId=${encodeURIComponent(historyStudentId)}`,{cache:"no-store",signal:controller.signal})
      .then(async res=>{if(!res.ok)throw new Error();const data=await res.json();if(!data.ok)throw new Error();setHistory(data.timeline||[]);setHistoryState("");})
      .catch(()=>{if(!controller.signal.aborted)setHistoryState("Mesaj geçmişi yüklenemedi. Yenile düğmesiyle tekrar deneyin.");});
    return ()=>controller.abort();
  },[tab,historyStudentId,historyVersion]);
  const filteredTemplates=templates.filter(t=>(!category||t.category===category)&&`${t.title} ${CATEGORY_LABELS[t.category]}`.toLocaleLowerCase("tr").includes(templateSearch.toLocaleLowerCase("tr")));
  const [branchId,setBranchId] = useState(noticeBranch||"");
  const [groupId,setGroupId] = useState("");
  const [scheduleId,setScheduleId] = useState("");
  const [target,setTarget]=useState<Target>("all");
  const [custom,setCustom]=useState(false);
  function changeTarget(value:Target,explicit=true){
    setTarget(value);setCustom(explicit);setSelected([]);setEmptySelection(value==="manual");
    setPreviewId("");setPortalResult("");setApiResult("");
  }
  const [selected,setSelected] = useState<string[]>([]);
  const [templateKey,setTemplateKey] = useState<SprintMessageKey>(noticeBranch?"general":"registration");
  const [assistantDraft,setAssistantDraft] = useState("");
  useEffect(() => {
    if (!assistantUserId) return;
    try {
      const draft = sessionStorage.getItem(assistantMessageKey(assistantUserId));
      if (draft?.trim() && draft.length <= 12000) setAssistantDraft(draft);
    } catch { /* The message editor still accepts pasted text. */ }
  }, [assistantUserId]);
  const [message,setMessage] = useState(noticeBranch?"":"{kayit_onayi}");
  const editor=useRef<HTMLTextAreaElement>(null);
  const [moreFields,setMoreFields]=useState(false);
  function insertRecordField(key:string) {
    const input=editor.current;
    if(!input || bulletin || queue.length)return;
    const start=input.selectionStart, end=input.selectionEnd;
    const token="{"+key+"}";
    setMessage(message.slice(0,start)+token+message.slice(end));
    setPortalResult("");setApiResult("");
    requestAnimationFrame(()=>{
      input.focus({preventScroll:true});
      input.setSelectionRange(start+token.length,start+token.length);
    });
  }
  const [mediaUrl,setMediaUrl] = useState("");
  const [giftCount,setGiftCount] = useState(1);
  const [giftNote,setGiftNote] = useState("");
  const [result,setResult] = useState<any>(null);
  const [queue,updateQueue] = useState<QueueItem[]>([]);
  const queueRef = useRef<QueueItem[]>([]);
  const lastQueueAction = useRef(0);
  const queueBusyRef = useRef(false);
  const [queueBusy,setQueueBusy] = useState(false);
  const [queueError,setQueueError] = useState("");
  const queueStorageReady = useRef(false);
  const queueStorageKey = "sprintos-ready-message-queue-v2"+(noticeBranch?":"+noticeBranch:"")+(noticeBranch && typeof window!=="undefined" && window.location.hash.startsWith("#kapanis-")?":break":"");
  function setQueue(next:QueueItem[]){
    queueRef.current=next;
    updateQueue(next);
    setQueueError("");
    // Persist before leaving for WhatsApp, even if Android unloads this page.
    try{
      if(next.length) sessionStorage.setItem(queueStorageKey,JSON.stringify({savedAt:Date.now(),queue:next}));
      else sessionStorage.removeItem(queueStorageKey);
    }catch{ /* The in-memory queue remains usable when storage is unavailable. */ }
  }
  useEffect(()=>{
    if(queueStorageReady.current)return;
    queueStorageReady.current=true;
    if(noticeBranch && window.location.hash.startsWith("#kapanis-")){
      try{
        const key="sprint-break:"+noticeBranch;
        const notice=JSON.parse(sessionStorage.getItem(key)||"null");
        if(notice && "#kapanis-"+notice.id===window.location.hash && Date.now()-notice.created<1800000 && typeof notice.body==="string"){
          setMessage(notice.body);
          return;
        }
      }catch{ /* Never restore a different queue for a closure. */ }
      setMessage("");
      window.alert("Kapanış taslağının süresi doldu. Şube ve tatil yönetiminden yeniden hazırlayın.");
      return;
    }
    try{
      const raw=sessionStorage.getItem(queueStorageKey);
      if(!raw)return;
      const saved=JSON.parse(raw);
      const allowedIds=new Set(students.map(s=>s.id));
      if(!Array.isArray(saved.queue)||!Number.isFinite(saved.savedAt)||Date.now()-saved.savedAt>86400000){
        sessionStorage.removeItem(queueStorageKey);return;
      }
      const restored=saved.queue.filter((q:QueueItem)=>
        q && allowedIds.has(q.studentId) && typeof q.phone==="string" &&
        typeof q.message==="string" && typeof q.studentName==="string" &&
        ["waiting","opened","sent","error"].includes(q.status));
      if(restored.length!==saved.queue.length){sessionStorage.removeItem(queueStorageKey);return;}
      setTarget(restored[0]?.target||"all");setCustom(true);
      queueRef.current=restored;
      updateQueue(restored);
      if(restored[0]?.nameOnly){
        setNameOnly(true);
        if(restored[0].draft)setMessage(restored[0].draft);
        const savedTemplate=templates.find(t=>t.key===restored[0].templateKey);
        if(savedTemplate)setTemplateKey(savedTemplate.key);
      }
      if(restored[0]?.bulletin){setBulletin(true);setTemplateKey("general");setMessage(restored[0].draft||restored[0].message);}
      setSelected(restored.flatMap((q:QueueItem)=>(q.copies||[q]).map(c=>c.studentId)));
    }catch{ /* Ignore an unavailable or invalid saved queue. */ }
  },[students]);
  const deliveryDraft = useRef<{ key: string; id: string } | null>(null);
  const portalSendingLock = useRef(false);
  const [portalSending, setPortalSending] = useState(false);
  const [portalResult, setPortalResult] = useState("");
  const [apiSending,setApiSending] = useState(false);
  const [apiResult,setApiResult] = useState<string>("");
  const [pending,startTransition] = useTransition();

  const membershipMap = useMemo(()=>{
    const map = new Map<string,string[]>();
    memberships.forEach(m=>{ const arr=map.get(m.student_id)||[]; arr.push(m.group_id); map.set(m.student_id,arr); });
    return map;
  },[memberships]);

  const attendancePlanMap = useMemo(()=>{
    const map = new Map<string,AttendancePlan>();
    attendancePlans.forEach(p=>{ if(!map.has(p.student_id)) map.set(p.student_id,p); });
    return map;
  },[attendancePlans]);

  const visibleGroups = useMemo(()=>groups.filter(g=>!branchId || g.branch_id===branchId),[groups,branchId]);
  const visibleSchedules = useMemo(()=>schedules.filter(s=>(!groupId||s.group_id===groupId)&&(!branchId||s.branch_id===branchId)),[schedules,groupId,branchId]);
  const selectedSchedule = schedules.find(s=>s.id===scheduleId);
  const scoped = useMemo(()=>students.filter(s=>{
    if (noticeBranch && s.branch_id!==noticeBranch) return false;
    if (branchId && s.branch_id!==branchId) return false;
    const targetGroup = selectedSchedule?.group_id || groupId;
    const assigned = membershipMap.get(s.id) || [];
    const planGroup = attendancePlanMap.get(s.id)?.group_id;
    if (targetGroup && !assigned.includes(targetGroup) && planGroup!==targetGroup &&
        (assigned.length || planGroup || s.preferred_group_id!==targetGroup)) return false;
    if (selectedSchedule) {
      const plan=attendancePlanMap.get(s.id);
      if (plan?.group_id && plan.group_id!==selectedSchedule.group_id) return false;
      if (Array.isArray(plan?.selected_weekdays) && plan!.selected_weekdays!.length && !plan!.selected_weekdays!.map(Number).includes(Number(selectedSchedule.weekday))) return false;
    }
    return true;
  }),[students,noticeBranch,branchId,groupId,membershipMap,attendancePlanMap,selectedSchedule]);

  const audience=scoped.filter(s=>matches(target,details[s.id]));
  const suggestion=suggested(templateKey);
  const eligible=bulletin?audience.filter(s=>verified?.[s.id]):audience;
  const activeIds = emptySelection ? [] : bulletin||target==="manual"?eligible.filter(s=>selected.includes(s.id)).map(s=>s.id):selected.length ? selected.filter(id=>audience.some(s=>s.id===id)) : audience.map(s=>s.id);
  const activeStudents = audience.filter(s=>activeIds.includes(s.id));
  const selectedBranch = branches.find(b=>b.id===branchId);
  const selectedGroup = groups.find(g=>g.id===groupId);
  const programText = selectedSchedule
    ? `${DAYS[selectedSchedule.weekday]} ${selectedSchedule.start_time.slice(0,5)}-${selectedSchedule.end_time.slice(0,5)}`
    : visibleSchedules.map(s=>`${DAYS[s.weekday]} ${s.start_time.slice(0,5)}-${s.end_time.slice(0,5)}`).join(" / ") || "Program seçilmedi";

  function recordFor(s:Student):Record<string,string|null>{
    const record=records[s.id];
    const group=membershipMap.get(s.id)?.[0] || attendancePlanMap.get(s.id)?.group_id;
    return {
      ...record,
      ogrenci_adi:studentName(s),
      veli_adi:guardianName(s),
      ogrenci_no:s.student_number ? String(s.student_number) : null,
      kayit_subesi:branches.find(b=>b.id===s.branch_id)?.name || null,
      kayit_grubu:record?.kayit_grubu || groups.find(g=>g.id===group)?.name || null,
    };
  }
  function variablesFor(student?:Student){
    const ownBranch=branches.find(b=>b.id===student?.branch_id);
    const ownGroup=groups.find(g=>g.id===(attendancePlanMap.get(student?.id||"")?.group_id||membershipMap.get(student?.id||"")?.[0]||student?.preferred_group_id));
    return {
      ogrenci_adi: student ? studentName(student) : "Kursiyer Adı",
      sube: selectedBranch?.name || ownBranch?.name || "Şube",
      grup: selectedGroup?.name || ownGroup?.name || "Grup",
      program: selectedSchedule || groupId ? programText : schedules.filter(s=>s.group_id===ownGroup?.id && (!attendancePlanMap.get(student?.id||"")?.selected_weekdays?.length || attendancePlanMap.get(student?.id||"")?.selected_weekdays?.includes(Number(s.weekday)))).map(s=>`${DAYS[s.weekday]} ${s.start_time.slice(0,5)}-${s.end_time.slice(0,5)}`).join(" / ") || "Program belirtilmedi",
      baslangic_tarihi: "—",
      bitis_tarihi: "—",
      normal_bitis_tarihi: "—",
      kalan_ders: "—",
      kalan_odeme: "—",
      vade_tarihi: "—",
      telafi_tarihi: "—",
      telafi_grubu: selectedGroup?.name || "—",
      telafi_saati: selectedSchedule ? `${selectedSchedule.start_time.slice(0,5)}-${selectedSchedule.end_time.slice(0,5)}` : "—",
      son_devamsizlik_tarihi: "—",
      gecis_tarihi: "—",
      hediye_ders: giftCount,
      mesaj: "",
      ...fieldValues,
      ...(student ? recordFor(student) : {}),
      ...(student && templateKey === "compensation"
        ? Object.fromEntries(Object.entries(compensationDates[student.id] || {}).filter(([, value]) => value))
        : {}),
    };
  }

  const useNotice=!bulletin && message.includes("{kayit_onayi}");
  const selectedFields = templateFields(message.replaceAll("{kayit_onayi}",""));
  const recordKeys=selectedFields.filter(key=>Object.hasOwn(recordLabels,key));
  const missingRecords=useNotice || recordKeys.length ? activeStudents.flatMap(student=>{
    const info=recordFor(student);
    if(useNotice && !info.kayit_onayi)return [studentName(student)+" · Onaylı kayıt, grup, dönem veya ücret bilgisi eksik."];
    const absent=recordKeys.filter(key=>!info[key]?.trim());
    return absent.length ? [studentName(student)+" · "+absent.map(key=>recordLabels[key]).join(", ")] : [];
  }) : [];
  const requiredFields = selectedFields.filter(key => {
    if(recordKeys.includes(key))return false;
    if (["ogrenci_adi", "sube", "grup", "program", "hediye_ders", "telafi_grubu", "telafi_saati"].includes(key)) return false;
    if (templateKey !== "compensation" || !compensationDateFields.includes(key)) return true;
    return key !== "telafi_bitis_tarihi" && activeStudents.some(student => !compensationDates[student.id]?.[key]);
  });
  const incompleteFields = requiredFields.filter(key => !fieldValues[key]?.trim());
  const missingDates = templateKey === "compensation" && selectedFields.includes("telafi_bitis_tarihi")
    ? activeStudents.filter(student => !compensationDates[student.id]?.telafi_bitis_tarihi) : [];
  function validateMessage(){
    if(useNotice && recipients.some(s=>combined(family(s)).length+mediaUrl.length+2>4000)){window.alert("Mesaj çok uzun. Kardeşleri ayrı ayrı seçin.");return false;}
    if(missingRecords.length){window.alert("Eksik kayıt bilgilerini kontrol edin veya ilgili alanı metinden kaldırın.");return false;}
    if(!activeStudents.length){window.alert("Önce alıcı seçin.");return false;}
    if(activeStudents.some(s=>composeFor(s).length+(mediaUrl?mediaUrl.length+22:0)>4000)){
      window.alert("Kişiselleştirilen mesaj 4.000 karakteri aşıyor. Metni kısaltın.");return false;
    }
    if(bulletin&&(/[{}]/.test(message)||mediaUrl)){window.alert("Veli duyurusunda yalnızca ortak metin kullanın.");return false;}
    if (activeStudents.some(student => brokenMessage(composeFor(student)))) {
      window.alert("Mesajda bozuk karakter var (�). İlgili simgeyi silip yeniden ekleyin.");
      return false;
    }
    if(!draft.body.trim()){window.alert("Mesaj içeriği boş olamaz.");return false;}
    if (missingDates.length) { window.alert("Bazı kursiyerlerin kayıt döneminde gerekli telafi tarihi bulunamadı."); return false; }
    if(incompleteFields.length){window.alert("Gönderimden önce mesajdaki bilgi alanlarını doldurun: "+incompleteFields.map(k=>k.replaceAll("_"," ")).join(", "));return false;}
    return true;
  }
  const selectedTemplate=templates.find(t=>t.key===templateKey);
  const draft=draftMessage(templateKey,selectedTemplate?.title||"SPRINT Yüzme Okulu",message,selectedTemplate?.body||"");
  const deliveryKey=templateKey==="registration" && draft.title!==selectedTemplate?.title?"general":templateKey;
  function composeFor(student?: Student) {
    if(useNotice && student){
      const text=records[student.id]?.kayit_onayi;
      if(!text)return "Kesin kayıt ve ders planı doğrulanamadı.";
      return renderSprintMessage(message.replaceAll("{kayit_onayi}","SPRINT_NOTICE_SLOT"),variablesFor(student)).replace("SPRINT_NOTICE_SLOT",()=>text);
    }
    const raw=bulletin?message.trim():renderSprintMessage(draft.body,variablesFor(student));
    if(student && nameOnly)return nameOnlyMessage(raw,student);
    return student?addressedMessage(raw,student):raw;
  }
  function family(s:Student){
    const phone=verified?.[s.id];
    if(!phone)return [s];
    const same=activeStudents.filter(x=>verified?.[x.id]===phone);
    return same.length>1&&guardianName(s)&&same.every(x=>guardianName(x)===guardianName(s))?same:[s];
  }
  function combined(group:Student[]){
    const first=group[0];
    if(useNotice)return group.map(s=>composeFor(s)).join("\n\n────────\n\n");
    if(group.length===1)return composeFor(first);
    const raw=group.map(s=>bulletin?message.trim():renderSprintMessage(draft.body,variablesFor(s)));
    if(nameOnly){
      if(recordKeys.length && !raw.every(v=>v===raw[0]) && !recordKeys.includes("ogrenci_adi")){
        return group.map((s,i)=>{
          const body=nameOnlyMessage(raw[i],first).replace(/^(?:Sayın [^,\n]+|Merhaba),\n*/m,"");
          return (i?"":nameOnlyMessage("",first)+"\n\n")+"*"+studentName(s)+"*\n"+body;
        }).join("\n\n────────\n\n");
      }
      const unique = [...new Set(raw)];
      return unique.map((text,i)=> {
        const rendered=nameOnlyMessage(text,first);
        return i ? rendered.replace(/^(?:Sayın [^,\n]+|Merhaba),\n*/m,"") : rendered;
      }).join("\n\n────────\n\n");
    }
    if(raw.every(v=>v===raw[0])&&!message.includes("{ogrenci_adi}"))return addressedMessage(raw[0],first,"Veli",group.map(participant));
    return group.map((s,i)=>i?composeFor(s).replace(/^Sayın Velimiz[^\n]*\n*/m,""):composeFor(s)).join("\n\n────────\n\n");
  }
  const recipients=activeStudents.filter(s=>family(s)[0]?.id===s.id);
  function hasConflict(){
    return bulletin&&recipients.length!==new Set(activeStudents.map(s=>verified?.[s.id])).size;
  }
  function checkFamily(){
    if(hasConflict()){window.alert("Aynı numarada farklı veya eksik veli adları var. Kayıtları ayrı ayrı seçin.");return false;}
    return true;
  }
  const [previewId, setPreviewId] = useState("");
  const previewStudent = recipients.find(s => s.id === previewId) || recipients[0];
  const previewIndex=recipients.findIndex(s=>s.id===previewStudent?.id);
  const unnamed=nameOnly?recipients.filter(s=>!recipientName(s)).length:0;
  const preview = previewStudent?combined(family(previewStudent)):"Önizleme için alıcı seçin.";
  const sendableCount = recipients.filter(s=>cleanPhone(s.guardian_phone)||cleanPhone(s.phone)).length;
  const missingPhoneCount = Math.max(0,recipients.length-sendableCount);

  function chooseTemplate(key:SprintMessageKey){
    if (key==="bank_info" && selected.length===1 && activeStudents.length===1 && activeStudents[0].id===selected[0]) {
      window.location.assign("/odeme-bilgileri?studentId="+encodeURIComponent(selected[0])+"&mode=secure");
      return;
    }
    const t=templates.find(x=>x.key===key); if(!t)return;
    if(!custom&&!selected.length&&!emptySelection&&tab!=="history"&&!bulletin)changeTarget(suggested(key),false);
    setTemplateKey(key); setMessage(key==="registration"?"{kayit_onayi}":t.body); setTab("compose"); setQueue([]); setApiResult("");
  }

  function toggleStudent(id:string){
    const next=selected.includes(id)?selected.filter(x=>x!==id):[...selected,id];
    setEmptySelection(!next.length);
    setSelected(next);setQueue([]);
  }

  function portalPayload(){
    const title = draft.title;
    const messages = activeStudents.map(student => ({
      studentId: student.id,
      message: composeFor(student) + (mediaUrl ? `\n\n${mediaUrl}` : ""),
    }));
    const key = JSON.stringify([title, messages]);
    if (deliveryDraft.current?.key !== key) deliveryDraft.current = { key, id: crypto.randomUUID() };
    return { title, messages, deliveryId: deliveryDraft.current.id };
  }

  const attemptedApi = useRef(new Set<string>());
  const queuePanel = useRef<HTMLDivElement>(null);
  function revealQueue(){
    const panel=queuePanel.current;
    panel?.focus({preventScroll:true});
    panel?.scrollIntoView({block:"start"});
  }
  useEffect(()=>{if(queue.length) revealQueue();},[queue.length]);
  async function sendToPortal(both=false){
    if (portalSendingLock.current || !validateMessage() || !activeStudents.length) return;
    const { title, messages, deliveryId } = portalPayload();
    if (both && (!checkFamily() || !sendableCount || queueRef.current.length)) return;
    const action = !both ? "Yalnızca uygulamaya gönderilecek." : `${sendableCount} numara için WhatsApp kuyruğu hazırlanacak. Her mesajı WhatsApp’ta göndermeniz gerekir.`;
    if (!window.confirm(`Hedef kitle · ${labels[target]}\n${messages.length} kursiyerin bağlı uygulama hesaplarına mesaj gönderilsin mi?\n${action}${both && missingPhoneCount ? "\nTelefonu eksik olanlar yalnızca uygulamadan alabilir." : ""}`)) return;
    setPortalResult("");
    setApiResult("");
    portalSendingLock.current = true;
    setPortalSending(true);
    const total = { saved: 0, push: 0, skipped: 0, failed: 0 };
    try {
      if(bulletin){
        for(let i=0;i<activeIds.length;i+=100){
          const batch=activeIds.slice(i,i+100);
          const current=await guardianBulletinNumbers(batch);
          if(batch.some(id=>!current[id]||current[id]!==verified?.[id]))throw Error("İzin veya telefon değişti. Sayfayı yenileyin.");
        }
      }
      const size=4;
      for (let index = 0; index < messages.length; index += size) {
        const batch=messages.slice(index,index+size);
        const requestBatch=async()=>{
          const controller=new AbortController();
          const timer=setTimeout(()=>controller.abort(),18000);
          try {
            const response=await fetch("/api/message-center/portal",{
              method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
              body:JSON.stringify({target,targetBranch:branchId,title,deliveryId,messages:batch})
            });
            if([502,503,504].includes(response.status)) return null;
            const result=await response.json().catch(()=>null);
            if(!response.ok) throw new Error(result?.message||"Gönderim reddedildi. Alıcıları kontrol edin.");
            if(!result || !["saved","push","skipped","failed"].every(k=>Number.isInteger(result[k]))) return null;
            return result;
          } catch(error){
            if(controller.signal.aborted || error instanceof TypeError) return null;
            throw error;
          } finally {clearTimeout(timer);}
        };
        setPortalResult(`Uygulama · ${index} / ${messages.length} kursiyer kontrol edildi`);
        let result=await requestBatch();
        if(!result){
          setPortalResult(`Bağlantı kesildi · ${index} / ${messages.length} kontrol edildi. Aynı grup yeniden deneniyor…`);
          result=await requestBatch();
        }
        if(!result){
          if(both) buildQueue(true);
          setPortalResult(`Uygulama gönderimi kısmen doğrulandı · ${total.saved} kayıt teyit edildi. ${queueRef.current.length?"WhatsApp kuyruğundan devam edin. Uygulama kopyaları aynı işlemle kontrol edilecek.":"Sayfayı yenilemeden aynı gönderimi tekrar deneyin."}`);
          return;
        }
        total.saved += result.saved;
        total.push += result.push;
        total.skipped += result.skipped;
        total.failed += result.failed;
      }
      if (both) buildQueue(true);
      setPortalResult(`${total.saved} uygulama mesajı · ${total.push} cihaz bildirimi · ${total.skipped} atlandı (hesap veya kayıt uygun değil) · ${total.failed} işlem hatası`);

    } catch (error) {
      setPortalResult(`${total.saved} portal mesajı işlendi. ${error instanceof Error ? error.message : "Gönderim tamamlanamadı."}`);
    } finally {
      portalSendingLock.current = false;
      setPortalSending(false);

    }
  }

  function buildQueue(confirmedBoth=false){
    if(!validateMessage()||!checkFamily())return;
    if(!confirmedBoth&&bulletin&&!window.confirm(sendableCount+" farklı veli numarası için kuyruk hazırlansın mı? Mesajlar WhatsApp’ta tek tek gönderilir."))return;
    const previous=queueRef.current;
    if(previous.length){
      const confirmed=previous.filter(q=>q.status==="sent").length;
      window.alert(confirmed===previous.length
        ? `Bu gönderim tamamlandı (${confirmed}/${previous.length}). Aynı kişilere yeniden mesaj açılmadı. Yeni bir gönderim için önce kuyruğu kapatın.`
        : `Gönderim devam ediyor (${confirmed}/${previous.length} onaylandı). Aynı kişilere tekrar mesaj açılmaması için mevcut kuyruktan devam edin.`);
      return;
    }
    const { deliveryId } = portalPayload();
    const individual:QueueItem[] = activeStudents.map(s=>({
      target,targetBranch:branchId,bulletin, portalDeliveryId:deliveryId, interactionId:crypto.randomUUID(), templateKey:deliveryKey, templateTitle:draft.title,
      studentId:s.id,
      studentName:studentName(s),
      phone:bulletin?(verified?.[s.id]||""):cleanPhone(s.guardian_phone)||cleanPhone(s.phone),
      message:composeFor(s) + (mediaUrl?`\n\n${mediaUrl}`:""),
      status:"waiting" as const,
    })).filter(x=>Boolean(x.phone));
    const prepared:QueueItem[]=recipients.flatMap(s=>{
      const group=family(s),copies=individual.filter(q=>group.some(x=>x.id===q.studentId));
      if(!copies.length)return [];
      return [{...copies[0],registrationNotice:useNotice,nameOnly,draft:bulletin||nameOnly?message:undefined,...(copies.length>1?{copies,studentName:group.map(participant).join(" ve "),message:combined(group)+(mediaUrl?"\n\n"+mediaUrl:"")}:{})}];
    });
    if(!prepared.length){ window.alert("Seçili kursiyerlerde WhatsApp için geçerli telefon numarası bulunamadı."); return; }
    const unique=new Set<string>();
    const nonDuplicate=prepared.filter(q=>{const key=bulletin?q.phone:q.studentId+":"+q.phone+":"+q.message;if(unique.has(key))return false;unique.add(key);return true;});
    setQueue(nonDuplicate); setApiResult("");
  }

  async function recordQueueEvent(item:QueueItem,event:"opened"|"confirmed"){
    if(item.copies?.length){
      const results=await Promise.all(item.copies.map(copy=>recordSingle(copy,event)));
      return results.some(Boolean);
    }
    return recordSingle(item,event);
  }
  async function recordSingle(item:QueueItem,event:"opened"|"confirmed"){
    const response=await fetch("/api/whatsapp-interactions",{
      method:"POST",headers:{"Content-Type":"application/json"},keepalive:true,
      body:JSON.stringify({studentId:item.studentId,recipient:item.phone,message:item.message,
        sourcePath:"/hazir-mesajlar",queueEvent:event,interactionId:item.interactionId,
        templateKey:item.templateKey,templateTitle:item.templateTitle,portalDeliveryId:item.portalDeliveryId}),
    });
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data?.ok)throw new Error(data?.message||"Mesaj geçmişi kaydedilemedi. Tekrar deneyin.");
    return data.portalFailed === true;
  }

  async function advanceQueue(){
    const now=Date.now();
    if(queueBusyRef.current||now-lastQueueAction.current<700)return;
    if(queueRef.current.length && queueRef.current.every(q=>q.status==="sent")){
      window.alert("Bu gönderim zaten tamamlandı. Hiçbir mesaj yeniden açılmadı.");
      return;
    }
    lastQueueAction.current=now;
    let next=queueRef.current.map(q=>({...q,interactionId:q.interactionId||crypto.randomUUID()}));
    setQueue(next);
    const opened=next.findIndex(q=>q.status==="opened");
    const index=next.findIndex(q=>q.status==="waiting"||q.status==="error");
    // Reserve a window in the user's click gesture before awaiting the history save.
    let popup:Window|null=null;
    if(index>=0){
      try{popup=window.open("about:blank","_blank");if(popup)popup.opener=null;}catch{}
    }
    queueBusyRef.current=true;setQueueBusy(true);
    try{
      if(opened>=0){
        const dispatch=next[opened].setupDispatch;
        if(dispatch){const result=await confirmPortalSetupSent(dispatch);if(!result.ok)throw Error(result.message);}
        const portalFailed = await recordQueueEvent(next[opened],"confirmed");
        if (portalFailed) setPortalResult("WhatsApp onaylandı. Uygulama kopyası veya cihaz bildirimi tamamlanamadı.");
        next=next.map((q,i)=>i===opened?{...q,status:"sent" as const}:q);
        setQueue(next);
      }
      if(index<0)return;
      const entry=next[index];
      if(!await checkMessageTarget((entry.copies||[entry]).map(q=>q.studentId),entry.target||"all",entry.targetBranch))
        throw Error("Hedef kitle değişti. Listeyi yenileyin.");
      if(next[index].bulletin||next[index].copies){
        const ids=(next[index].copies||[next[index]]).map(q=>q.studentId);
        const current=await guardianBulletinNumbers(ids);
        if(ids.some(id=>current[id]!==next[index].phone))throw Error("Veli izni veya numara değişti. WhatsApp açılmadı. Listeyi yenileyin.");
      }
      const item={...next[index],phone:await currentRecipient(next[index].studentId,next[index].phone)};
      if (item.phone !== cleanPhone(next[index].phone)) throw new Error("Alıcı telefonu değişti. Sayfayı yenileyip mesajı yeniden hazırlayın.");
      next=next.map((q,i)=>i===index?item:q);
      if(item.registrationNotice)item.setupDispatch=await openConfirmation((item.copies||[item]).map(q=>q.studentId),item.phone,item.message,popup);
      else navigateWhatsapp(popup,`https://wa.me/${item.phone}?text=${encodeURIComponent(item.message)}`);
      setQueue(next.map((q,i)=>i===index?{...q,status:"opened"}:q));
      popup=null;
      try{
        if (await recordQueueEvent(item,"opened")) setPortalResult("Uygulama kopyası veya cihaz bildirimi tamamlanamadı.");
      }
      catch{setQueueError("WhatsApp açıldı; geçmiş kaydı henüz alınamadı. Gönderimi onayladığınızda yeniden kaydedilecek.");}
    }catch(error){
      popup?.close();
      setQueueError(error instanceof Error?error.message:"Gönderim onayı kaydedilemedi. Tekrar deneyin.");
    }finally{queueBusyRef.current=false;setQueueBusy(false);}
  }

  function applyGift(){
    if(!groupId || !activeIds.length) return window.alert("Hediye ders için grup ve alıcı seçin.");
    startTransition(async()=>{
      const response = await addGiftLessons({studentIds:activeIds,lessonCount:giftCount,targetGroupId:groupId,targetScheduleId:scheduleId||null,note:giftNote});
      setResult(response);
      if(response?.messages?.length){
        const prepared=response.messages.map((m:any)=>({interactionId:crypto.randomUUID(),templateKey:"gift",templateTitle:"Hediye Ders",studentId:m.studentId,studentName:m.studentName,phone:cleanPhone(m.recipient),message:m.message,status:"waiting" as const})).filter((q:QueueItem)=>Boolean(q.phone));
        setQueue(prepared); setTemplateKey("gift");
      }
    });
  }

  const currentQueueItem=queue.find(q=>q.status==="opened") || queue.find(q=>q.status==="waiting"||q.status==="error");
  const sentCount=queue.filter(q=>q.status==="sent").length;
  const queueComplete=queue.length>0 && sentCount===queue.length;

  type Choice={name:string;language:string;text:string;category:string;unit:number};
  type Quote={scope:string;reason:string;choices:Choice[];recipients:{phone:string;id:string}[];excluded:number;shared:number};
  const [channel,setChannel]=useState("manual");
  const [quote,setQuote]=useState<Quote|null>(null);
  const [pick,setPick]=useState("");
  const [consent,setConsent]=useState(false);
  const [example,setExample]=useState(9);
  const scope=JSON.stringify([branchId,target,bulletin,activeIds]);
  const current=quote?.scope===scope?quote:null;
  const choice=current?.choices.find(c=>c.name===pick);
  const count=current?.recipients.length||0;
  const units=count*(choice?.unit||example);
  const amount=(units/10000).toFixed(4)+" USD";
  const busy=portalSending||apiSending;
  const paidLock=useRef(false);
  const fingerprint=JSON.stringify([choice?.name,current?.recipients.map(x=>x.phone).sort()]);
  async function cloud(send:boolean){
    if(busy||paidLock.current||queueRef.current.length)return;
    if(send){
      if(!current||!choice||!count||attemptedApi.current.has(fingerprint)||(choice.category==="MARKETING"&&!consent))return;
      if(!window.confirm((selectedBranch?.name||"Tüm şubeler")+" · "+count+" numara\n"+choice.text+"\n\nTahmini ücret "+amount+" + vergiler. Ücretli WhatsApp gönderimini onaylıyor musunuz?"))return;
      attemptedApi.current.add(fingerprint);
    }
    paidLock.current=true;
    setApiSending(true);setApiResult("");setPortalResult("");
    const post=async(payload:object)=>{
      const res=await fetch("/api/whatsapp/bulk",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({target,targetBranch:branchId,bulletin,...payload}),signal:AbortSignal.timeout(120000)});
      const data=await res.json();
      if(!res.ok)throw Error(data.message||"Gönderim durdu.");
      return data;
    };
    let sent=0,failed=0,unknown=0,skipped=0;
    try{
      if(!send){
        setPick("");setConsent(false);setQuote(null);
        const data=await post({action:"preview",ids:activeIds});
        setQuote({...data,scope});return;
      }
      if(!current||!choice)return;
      const campaign=crypto.randomUUID();
      for(let i=0;i<count;i+=5){
        const batch=current.recipients.slice(i,i+5);
        setApiResult("Meta kabul etti · "+sent+" / "+count+" · Sayfayı açık tutun.");
        const r=await post({action:"send",campaign,ids:batch.map(x=>x.id),phones:batch.map(x=>x.phone),approved:true,choice,total:count,cost:units,marketingConsent:consent});
        sent+=r.sent;failed+=r.failed;unknown+=r.unknown;skipped+=r.skipped;
        if(failed||unknown||skipped)break;
      }
      setApiResult("Meta kabul etti · "+sent+" / "+count+" · Başarısız "+failed+" · Belirsiz "+unknown+" · Tekrar "+skipped+" · İşlenmeyen "+(count-sent-failed-unknown-skipped)+". Teslim bilgisi için Meta’yı kontrol edin.");
    }catch(e){
      setApiResult((send?"Gönderim durdu. "+sent+" kabul doğrulandı. Geçmişi kontrol etmeden tekrarlamayın. ":"")+(e instanceof Error&&e.name==="Error"?e.message:"Bağlantı doğrulanamadı."));
    }finally{paidLock.current=false;setApiSending(false);}
  }
  return <section className={styles.workspace}>
    {noticeBranch&&<p role="status" className={styles.note}><strong>Yalnızca {branches[0]?.name} · {activeStudents.length} aktif kursiyer</strong> · <a href="/tesis-sezon-yonetimi">Şube değiştir</a></p>}
    {allowBulletins&&<section className={styles.card} style={{marginBottom:14,borderTop:"4px solid #008568"}}>
      <div className={styles.cardHead}><div><h2>Veli duyuruları</h2></div>
      <button type="button" className={styles.primary} disabled={!!queue.length||(!verified&&!bulletin)||portalSending||apiSending} onClick={()=>{
        setEmptySelection(false);setSelected([]);changeTarget("all",false);setTab("compose");setBulletin(!bulletin);setBranchId(noticeBranch||"");setGroupId("");setScheduleId("");
        if(!bulletin)applyGuide(0);else chooseTemplate("registration");
      }}>{bulletin?"Standart mesajlara dön":"Veli duyurusu hazırla"}</button></div>
      <p className={styles.note}>{verified?Object.keys(verified).length+" doğrulanmış çocuk kaydı · "+new Set(Object.values(verified)).size+" farklı veli numarası":"İzinler doğrulanamadı. Veli duyuruları kapalı."}</p>
      {bulletin&&<>
      <p>Yalnızca kurs bilgilendirmeleri için kullanın. Ortak numaralara tek WhatsApp mesajı hazırlanır. Kişisel bilgi eklemeyin.</p>
      <div className={styles.quickTemplates}>{guides.map(([title],i)=><button type="button" disabled={busy||!!queue.length} key={title} onClick={()=>applyGuide(i)}><b>{title}</b></button>)}</div>
      </>}
    </section>}
    {!bulletin&&<nav className={styles.tabs} inert={busy}>
      {[["compose","Toplu Mesaj Merkezi"],["templates","Mesaj Şablonları"],["media","Afiş / Görsel"],["gift","Hediye Ders"],["history","Geçmiş"]].map(([key,label])=><button key={key} className={tab===key?styles.activeTab:""} onClick={()=>setTab(key as any)}>{label}</button>)}
    </nav>}

    <div className={styles.grid}>
      <div className={styles.leftCol} inert={busy}>
        <div className={styles.card}>
          <div className={styles.cardHead}><div><span>1</span><h2>Alıcıları Belirle</h2></div><strong>{activeIds.length} kişi</strong></div>
          <fieldset disabled={portalSending||!!queue.length} style={{border:0,minWidth:0,margin:0,padding:0}}><div className={styles.filters}>
            <label>Şube<select disabled={!!noticeBranch} value={branchId} onChange={e=>{setBranchId(e.target.value);setGroupId("");setScheduleId("");setEmptySelection(false);setSelected([]);setQueue([]);}}><option value="">Tüm şubeler</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label>Grup<select value={groupId} onChange={e=>{setGroupId(e.target.value);setScheduleId("");setEmptySelection(false);setSelected([]);setQueue([]);}}><option value="">Tüm gruplar</option>{visibleGroups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
            <label>Seans<select value={scheduleId} onChange={e=>{setScheduleId(e.target.value);setEmptySelection(false);setSelected([]);setQueue([]);}}><option value="">Tüm seanslar</option>{visibleSchedules.map(s=><option key={s.id} value={s.id}>{DAYS[s.weekday]} {s.start_time.slice(0,5)}-{s.end_time.slice(0,5)}</option>)}</select></label>
            <label style={{gridColumn:"1 / -1",minWidth:0}}>Hedef kitle
              <select aria-label="Hedef kitle" disabled={!!queue.length} style={{minWidth:0,maxWidth:"100%"}} value={target} onChange={e=>changeTarget(e.target.value as Target)}>
                {(Object.keys(labels) as Target[]).map(key=><option key={key} value={key}>{labels[key]} · {scoped.filter(s=>matches(key,details[s.id])&&(!bulletin||verified?.[s.id])).length}</option>)}
              </select>
            </label>
            <div style={{gridColumn:"1 / -1",fontSize:13,color:"#475467",overflowWrap:"anywhere"}} aria-live="polite">
              {target==="manual"?"Göndermek istediğiniz kişileri işaretleyin.":target==="all"?"Paket durumu gözetilmeden aktif kursiyerler listelenir.":labels[target]+" · Bugünkü kayıt durumuna göre"}
              {!bulletin&&suggestion!==target&&!queue.length&&<button type="button" style={{display:"block",border:0,background:"transparent",padding:"8px 0",color:"#164fc1",fontWeight:700}} onClick={()=>changeTarget(suggestion,false)}>Şablon önerisini uygula · {labels[suggestion]}</button>}
            </div>
          </div>
          <div className={styles.summaryBox}><span>{bulletin?"Seçilen öğrenci":"Hedef kitle"} <b>{activeIds.length}</b></span><span>WhatsApp hazır <b>{sendableCount}</b></span><span>{bulletin?"Ortak numara":"Telefon eksik"} <b>{bulletin?activeIds.length-sendableCount:missingPhoneCount}</b></span></div>
          <div className={styles.audienceHead}><span>{bulletin?"İzinli veliler · alıcı seçin":emptySelection||!activeIds.length?"Alıcı seçilmedi":selected.length?"İşaretli kursiyerler":"Filtredeki tüm kursiyerler"}</span><div><button onClick={()=>{setEmptySelection(false);setSelected(eligible.map(s=>s.id));setQueue([])}}>Tümünü işaretle</button><button onClick={()=>{setEmptySelection(false);setSelected([]);setQueue([])}}>{bulletin||target==="manual"?"Seçimi temizle":"Filtredeki herkesi kullan"}</button></div></div>
          <div className={styles.people}>
            {eligible.map(s=><label key={s.id} className={styles.person}><input type="checkbox" checked={selected.includes(s.id)} onChange={()=>toggleStudent(s.id)}/><div><b>{studentName(s)}</b><small>{s.guardian_phone||s.phone||"Telefon eksik"}</small><small>{details[s.id]?
              [details[s.id].kind==="rights"?"":({frozen:"Donuk",ended:"Bitti",upcoming:"Başlayacak",rights:""})[details[s.id].kind],details[s.id].left+" ders kaldı",details[s.id].end?"Bitiş "+details[s.id].end?.split("-").reverse().join("."):"Bitiş belirsiz"].filter(Boolean).join(" · "):"Paket bilgisi yok"}</small></div></label>)}
            {!eligible.length && <p className={styles.muted}>Bu şube / grup / seans filtresinde aktif kursiyer bulunamadı.</p>}
          </div></fieldset>
        </div>

        {tab==="history" && <div className={styles.card}>
          <div className={styles.cardHead}><div><span>2</span><h2>Mesaj Geçmişi</h2></div><button onClick={()=>setHistoryVersion(v=>v+1)}>Yenile</button></div>
          <label className={styles.mediaField}>Kursiyer<select value={historyStudentId} onChange={e=>setHistoryStudentId(e.target.value)}><option value="">Kursiyer seçin</option>{students.map(s=><option key={s.id} value={s.id}>{studentName(s)}</option>)}</select></label>
          {historyStudentId&&<a className={styles.fileLink} href={`/ogrenciler/${historyStudentId}#mesajlar`}>Dijital kursiyer dosyasını aç →</a>}
          <p role="status" className={styles.muted}>{historyState||(!historyStudentId?"Geçmişini görmek istediğiniz kursiyeri seçin.":!history.length?"Henüz mesaj kaydı yok.":`${history.length} iletişim kaydı`)}</p>
          {history.map(entry=>{const item={...entry,...portalMessage(entry.title||"WhatsApp mesajı",entry.body||"")};return <article className={styles.historyCard} key={item.id}><header><b>{item.title||"WhatsApp mesajı"}</b><span>{STATUS_LABELS[item.status]||item.status}</span></header><small>{item.recipient} · {item.sentAt?new Date(item.sentAt).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"}):"—"}</small><details><summary>Mesaj içeriğini göster</summary><p><MessageText text={item.body}/></p></details></article>})}
        </div>}
        {tab==="templates" && editableTemplates && <div className={styles.card}><h2>Şablon düzenleyici</h2><TemplateEditor templates={editableTemplates}/></div>}
        {tab==="templates" ? <div className={styles.card}><div className={styles.cardHead}><div><span>2</span><h2>Merkezi Akıllı Mesaj Kütüphanesi</h2></div><strong>{templates.length} şablon</strong></div><p className={styles.muted}>Öğrenci, ödeme, ders operasyonu ve Hazır Mesajlar ekranlarında aynı durum için aynı mesaj dili kullanılacak merkezi katalog budur.</p><div className={styles.templateGrid}>{templates.map(t=><button key={t.key} className={styles.templateCard} onClick={()=>chooseTemplate(t.key)}><i><TemplateIcon category={t.category}/></i><b>{t.title}</b><small>{CATEGORY_LABELS[t.category]} · taslağa aktar</small></button>)}</div></div> : null}

        {tab==="gift" ? <div className={styles.card}><div className={styles.cardHead}><div><span>🎁</span><h2>SPRİNT Hediye Ders Merkezi</h2></div></div><div className={styles.giftBanner}><div className={styles.giftIcon}>🎁</div><div><b>Kursiyerinize özel hediye ders tanımlayın</b><p>Ders hakkı otomatik artar, planlanan bitiş tarihi seçilen grup/seans düzenine göre uzar ve kursiyer işlem geçmişine kaydedilir.</p></div></div><div className={styles.filters}><label>Hediye ders sayısı<select value={giftCount} onChange={e=>setGiftCount(Number(e.target.value))}>{[1,2,3,4,5,6,8,10,12].map(n=><option key={n} value={n}>{n} ders</option>)}</select></label><label className={styles.wide}>Özel not<input value={giftNote} onChange={e=>setGiftNote(e.target.value)} placeholder="Örn. SPRİNT tarafından başarı hediyesi"/></label></div><div className={styles.summaryBox}><span>Seçili kursiyer <b>{activeIds.length}</b></span><span>Grup <b>{selectedGroup?.name||"Seçilmedi"}</b></span><span>Seans <b>{programText}</b></span></div><button className={styles.primary} disabled={pending||!activeIds.length||!groupId} onClick={applyGift}>{pending?"Hediye dersler işleniyor…":`${activeIds.length} Kişiye Hediye Ders Ekle`}</button>{result&&<div className={result.ok?styles.success:styles.error}>{result.message}</div>}</div> : null}

        {tab!=="templates" && tab!=="gift" && tab!=="history" ? <div className={styles.card}>
          <div className={styles.cardHead}><div><span>2</span><h2>Mesaj İçeriği</h2></div></div>
          {!bulletin&&<><p className={styles.sectionHint}>Hazır bir mesaj seçin, bilgileri tamamlayın ve alıcıya özel önizlemeyi kontrol edin.</p>
          <div className={styles.templateTools}><input aria-label="Hazır mesaj ara" placeholder="Mesaj şablonu ara…" value={templateSearch} onChange={e=>setTemplateSearch(e.target.value)}/><select aria-label="Mesaj kategorisi" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Tüm kategoriler</option>{Object.entries(CATEGORY_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
          <div className={styles.quickTemplates}>{filteredTemplates.map(t=><button key={t.key} aria-pressed={templateKey===t.key} className={templateKey===t.key?styles.chipActive:""} onClick={()=>chooseTemplate(t.key)}><i><TemplateIcon category={t.category}/></i><span><b>{t.title}</b><small>{CATEGORY_LABELS[t.category]}</small></span></button>)}</div>
          {!filteredTemplates.length&&<p className={styles.muted}>Aramanıza uygun şablon bulunamadı.</p>}
          {assistantDraft && <p role="status">
            Asistan taslağı hazır. {queue.length > 0 && !queueComplete ? "Mevcut gönderim kuyruğu tamamlanınca aktarabilirsiniz." :
              <button type="button" onClick={() => {
                setMessage(assistantDraft);setAssistantDraft("");setQueue([]);setFieldValues({});setMediaUrl("");
                try { if (assistantUserId) sessionStorage.removeItem(assistantMessageKey(assistantUserId)); } catch {}
              }}>Taslağı düzenleyiciye al</button>}
          </p>}</>}
          <label className={styles.editorLabel} htmlFor="ready-message-body">Mesaj metni <small>{message.length} karakter</small></label>
          <div className={styles.personal}>
            <div role="group" aria-label="Hitap biçimi">
              <button type="button" disabled={portalSending||!!queue.length} aria-pressed={!nameOnly} onClick={()=>setNameOnly(false)}>Standart hitap</button>
              <button type="button" disabled={portalSending||!!queue.length} aria-pressed={nameOnly} onClick={()=>setNameOnly(true)}>Sadece ad soyad</button>
            </div>
            <p>{nameOnly?"Metni bir kez yazın. Veli numarasına velinin, kursiyer numarasına kursiyerin adı eklenir.":"Veli veya kursiyer hitabı ve öğrenci bilgisi otomatik eklenir."}</p>
            {nameOnly && selectedFields.length>0 && <p>Şablondaki alanlar da her kayıt için doldurulur. Yalnızca hitabın değişmesi için ortak metin yazın.</p>}
            {unnamed>0 && <p role="status">{unnamed} alıcının adı doğrulanamadı. Bu kişilere “Merhaba,” yazılır.</p>}
            <strong aria-live="polite">{previewStudent?(preview.split("\n").find(line=>line.startsWith("Sayın ")||line==="Merhaba,")||"Merhaba,"):"Önizleme için alıcı seçin."}</strong>
          </div>
          {!bulletin && <div className={styles.recordTools}>
            <div>
              <button type="button" disabled={!!queue.length} onMouseDown={e=>e.preventDefault()} onClick={()=>insertRecordField("kayit_bitis_tarihi")}>＋ Bitiş tarihi ekle</button>
              <button type="button" aria-expanded={moreFields} onMouseDown={e=>e.preventDefault()} onClick={()=>setMoreFields(!moreFields)}>Bilgi ekle {moreFields?"⌃":"⌄"}</button>
            </div>
            {moreFields && <div>{Object.entries(recordLabels).slice(1).map(([key,label])=>
              <button type="button" key={key} disabled={!!queue.length} onMouseDown={e=>e.preventDefault()} onClick={()=>insertRecordField(key)}>{label}</button>)}</div>}
            <small>Metinde eklemek istediğiniz yere dokunun. Önizlemede her öğrencinin kendi bilgisi görünür. Bitiş tarihi, telafiler hariç normal kayıt bitişidir.</small>
          </div>}
          <p className={styles.note}>Uygulama başlığı · <strong>{draft.title}</strong></p>
          {templateKey==="registration" && !bulletin && <div className={styles.recordTools}><b>Kayıt onayı · Her alıcı için kesin kayıt bilgileri kullanılır.</b><button type="button" disabled={!!queue.length} onClick={()=>setMessage("{kayit_onayi}")}>Kapsamlı onay</button><button type="button" disabled={!!queue.length} onClick={()=>setMessage(selectedTemplate?.body||"")}>Kayıtlı özel şablon</button></div>}
          <textarea ref={editor} disabled={portalSending||!!queue.length} id="ready-message-body" className={styles.textarea} value={message} onChange={e=>{setMessage(e.target.value);setQueue([]);}} rows={13}/>
          {missingRecords.length>0 && <div className={styles.error} role="alert">
            <b>{missingRecords.length} kayıtta bilgi eksik. Gönderim durduruldu.</b>
            <ul>{missingRecords.slice(0,5).map((item,i)=><li key={i}>{item}</li>)}</ul>
            {missingRecords.length>5 && <details><summary>Kalan {missingRecords.length-5} kaydı göster</summary><ul>{missingRecords.slice(5).map((item,i)=><li key={i}>{item}</li>)}</ul></details>}
          </div>}
          {missingDates.length > 0 && <p className={styles.error} role="status">
            Planlanan telafi tarihi bulunamadı: {missingDates.slice(0, 5).map(studentName).join(", ")}
            {missingDates.length > 5 ? ` ve ${missingDates.length - 5} kişi daha` : ""}.
          </p>}
          {requiredFields.length>0&&<div className={styles.messageFields}>{requiredFields.map(key=><label key={key}>{fieldExamples[key]?.[0] ?? key.replaceAll("_"," ")}<input value={fieldValues[key]||""} onChange={e=>{setFieldValues(prev=>({...prev,[key]:e.target.value}));setQueue([]);}} placeholder="Gönderim için doldurun"/></label>)}</div>}
          {!bulletin&&<><div className={styles.variables}><b>Akıllı alanlar:</b> <code>{`{ogrenci_adi}`}</code> <code>{`{sube}`}</code> <code>{`{grup}`}</code> <code>{`{program}`}</code> <code>{`{bitis_tarihi}`}</code> <code>{`{kalan_ders}`}</code></div>
          <label className={styles.mediaField}>Afiş / görsel bağlantısı<input disabled={portalSending||!!queue.length} value={mediaUrl} onChange={e=>{setMediaUrl(e.target.value);setQueue([]);}} placeholder="https://... görsel bağlantısı"/></label></>}
        </div> : null}

        {queue.length>0 && <div ref={queuePanel} tabIndex={-1} aria-label="WhatsApp gönderim kuyruğu" style={{scrollMarginTop:150}} className={styles.card}>
          <div className={styles.cardHead}><div><span>3</span><h2>WhatsApp Gönderim Kuyruğu</h2></div><strong>{queue.filter(q=>q.status==="sent").length}/{queue.length}</strong></div>
          {portalResult && <p className={styles.note} role="status">{portalResult}</p>}
          <div className={styles.summaryBox}><span>Sıradaki <b>{currentQueueItem?.studentName||"—"}</b></span><span>Telefon <b>{currentQueueItem?.phone||"—"}</b></span><span>Durum <b>{currentQueueItem?.status==="opened"?"Gönderim onayı bekleniyor":currentQueueItem?.status==="error"?"Tekrar deneyin":queueComplete?"Tamamlandı":"Hazır"}</b></span></div>
          <progress className={styles.queueProgress} value={sentCount} max={queue.length} aria-label="Onaylanan gönderimler" />
          {queueComplete && <p className={styles.success} role="status">✓ {sentCount} kişinin gönderimi onaylandı. Liste başa dönmeyecek; bu mesajlar yeniden açılmayacak.</p>}
          <p className={styles.muted} aria-live="polite">{queueComplete?"Tüm gönderimleri onayladınız. Kuyruk tamamlandı.":currentQueueItem?.status==="opened"?"WhatsApp’ta mesajı gönderin. Döndüğünüzde aşağıdaki düğmeyle gönderimi onaylayıp sıradaki kişiyi açın.":"Mesaj WhatsApp’ta hazır açılır. Gönder düğmesine WhatsApp içinde basmanız gerekir."}</p>
          {queueError && <p className={styles.error} role="alert">{queueError}</p>}
          <div className={styles.queueActions}>
            <button className={styles.primary} onClick={advanceQueue} disabled={!currentQueueItem||queueBusy}>
              {queueBusy?"Geçmiş kaydediliyor…":queueComplete?"Gönderim tamamlandı":currentQueueItem?.status==="opened"?(sentCount===queue.length-1?"Gönderimi Onayla ve Tamamla":"Gönderimi Onayla ve Sıradakini Aç"):currentQueueItem?.status==="error"?"WhatsApp’ı Tekrar Aç":"WhatsApp’ta Gönderime Başla"}
            </button>
            <button disabled={queueBusy} onClick={()=>{if(!window.confirm(queueComplete?"Gönderim tamamlandı. Kuyruğu kapatıp yeni bir gönderime geçilsin mi?":"Mevcut gönderim kuyruğu kapatılsın mı? Onaylanmamış kişiler yeniden açılmak zorunda kalabilir."))return;setQueue([]);if(bulletin)setSelected([]);}}>Kuyruğu Kapat</button>
          </div>
          <div className={styles.people}>{queue.slice(0,120).map((q,i)=><div key={`${q.studentId}-${i}`} className={styles.person}><div><b>{i+1}. {q.studentName}</b><small>{q.phone} · {q.status==="sent"?"Gönderildi":q.status==="opened"?"Gönderim onayı bekleniyor":q.status==="error"?"Açılamadı · tekrar deneyin":"Bekliyor"}</small></div></div>)}</div>
        </div>}
      </div>

      <aside className={styles.previewCol}>
        <div className={styles.previewTitle}><span>WhatsApp önizlemesi</span><strong>{sendableCount} alıcı</strong></div>
        {previewStudent && <label style={{display:"grid",gap:6,marginBottom:12}}>
          Hitap önizlemesi
          <select style={{width:"100%",minWidth:0,padding:8,borderRadius:8}} value={previewStudent.id} onChange={e=>setPreviewId(e.target.value)}>
            {recipients.map(s=><option key={s.id} value={s.id}>{family(s).map(studentName).join(" ve ")} · {readyAudience(s)} · {cleanPhone(s.guardian_phone)||cleanPhone(s.phone)||"Telefon yok"}</option>)}
          </select>
        </label>}
        {recipients.length>1 && <div className={styles.previewSteps}>
          <button type="button" disabled={previewIndex<=0} onClick={()=>setPreviewId(recipients[previewIndex-1].id)}>‹ Önceki</button>
          <b>{previewIndex+1} / {recipients.length}</b>
          <button type="button" disabled={previewIndex>=recipients.length-1} onClick={()=>setPreviewId(recipients[previewIndex+1].id)}>Sonraki ›</button>
        </div>}
        {brokenMessage(preview) && <div role="alert" className={styles.error}>Bozuk karakteri (�) gönderimden önce düzeltin.</div>}
        <div className={styles.phone}>
          <div className={styles.phoneHead}><span>←</span><div className={styles.avatar}>S</div><div><b>SPRİNT YÜZME OKULU</b><small>WhatsApp Business</small></div></div>
          <div className={styles.chat}>
            {mediaUrl && <div className={styles.mediaPreview}><img src={mediaUrl} alt="Mesaj afişi"/><span>SPRİNT duyuru görseli</span></div>}
            <div className={styles.bubble}><MessageText text={preview}/><small>Şimdi ✓✓</small></div>
          </div>
        </div>
        {hasConflict()&&<p role="alert">Aynı numarada farklı veya eksik veli adları var. Ayrı seçim yapın.</p>}
        {queue.length>0 ? <div className={styles.card} style={{display:"grid",gap:12}}>
          <strong>{queueComplete?"Kuyruk tamamlandı":"WhatsApp kuyruğu hazır"} · {sentCount}/{queue.length}</strong>
          <progress className={styles.queueProgress} value={sentCount} max={queue.length} aria-label="WhatsApp ilerlemesi"/>
          <button type="button" className={styles.primary} onClick={revealQueue}>{queueComplete?"Sonuçları gör":"WhatsApp kuyruğuna git ↑"}</button>
        </div> : <div style={{display:"grid",gap:12,minWidth:0}}>
        <div style={{borderTop:"1px solid #dce5ef",paddingTop:14,display:"grid",gap:8}}>
          <strong>Gönderim yöntemi</strong>
          {([["portal","Uygulama","Ek ücret yok"],["manual","WhatsApp · Manuel","Tek tek onay"],["cloud","WhatsApp · Otomatik","Ücretli"]] as const).map(([value,title,badge])=>{
            const on=channel===value;
            const ink=value==="manual"?"#00684e":value==="cloud"?"#5936a9":"#174c98";
            return <button key={value} type="button" disabled={busy} aria-pressed={on} onClick={()=>{setChannel(value);setConsent(false);setApiResult("");setPortalResult("");}}
              style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:6,justifyContent:"space-between",textAlign:"left",fontSize:14,fontWeight:700,color:ink,padding:"13px 11px",borderRadius:13,border:"1px solid "+(on?ink:"#d8e3ec"),background:on?ink+"0d":"white",cursor:"pointer"}}>
              <span>{on?"●":"○"} {title}</span><small>{badge}</small>
            </button>;
          })}
        </div>
        {channel==="portal"?<>
          <p className={styles.note}>{activeStudents.length} kursiyerin bağlı uygulama hesaplarına gönderilir. WhatsApp açılmaz.</p>
          <button className={styles.primary} disabled={!!missingRecords.length||busy||!activeStudents.length} onClick={()=>sendToPortal(false)}>Uygulamadan gönder</button>
        </>:channel==="manual"?<>
          <div className={styles.sendBox}><div><b>WhatsApp · Manuel gönderim</b><small>{sendableCount} alıcı · {missingPhoneCount} telefon eksik</small></div></div>
          <button className={styles.whatsapp} disabled={!!missingRecords.length||busy||!sendableCount||hasConflict()} onClick={()=>sendToPortal(true)}>{portalSending?"İşleniyor…":"Uygulamaya Gönder + WhatsApp Hazırla"}</button>
          <p className={styles.note}>Uygulama mesajları hemen işlenir. WhatsApp’ta her mesajı siz gönderirsiniz.</p>
          <button className={styles.primary} onClick={()=>buildQueue()} disabled={busy||!!missingRecords.length||!sendableCount||hasConflict()}>{sendableCount} Kişilik WhatsApp Kuyruğu Oluştur</button>
          <p className={styles.note}>Kuyrukla başlarsanız uygulama kopyası her alıcı için WhatsApp açıldığında gönderilir.</p>
        </>:<div style={{display:"grid",gap:12,padding:14,borderRadius:16,background:"#f6f4ff",color:"#39296d",overflowWrap:"anywhere"}}>
          <strong>Otomatik WhatsApp · {activeIds.length} kursiyer</strong>
          <small>Yalnızca onaylı Türkçe sabit metin şablonu gönderilir. Editördeki taslak, görsel ve uygulama kopyası dahil değildir.</small>
          {!whatsappApiReady&&<strong>Meta bağlantısı bekleniyor</strong>}
          <button type="button" className={styles.primary} disabled={busy||!activeIds.length||activeIds.length>1000} onClick={()=>cloud(false)}>{apiSending?"İşleniyor…":"Alıcıları ve ücreti kontrol et"}</button>
          {activeIds.length>1000&&<small>Tek işlemde en fazla 1.000 kursiyer seçin.</small>}
          {current&&<>
            <strong>{count} farklı numara · {current.shared} ortak kayıt</strong>
            <small>Telefonu veya WhatsApp izni doğrulanamayan {current.excluded} kayıt hariç tutuldu.</small>
            {current.reason?<><strong>{current.reason}</strong>
              <select aria-label="Örnek tarife" value={example} onChange={e=>setExample(Number(e.target.value))}><option value={9}>Bilgilendirme örneği</option><option value={109}>Pazarlama örneği</option></select></>:
              <select aria-label="Meta onaylı mesaj" style={{width:"100%",minWidth:0}} disabled={busy} value={pick} onChange={e=>{setPick(e.target.value);setConsent(false);setApiResult("");}}>
                <option value="">Onaylı şablonu seçin</option>{current.choices.map(c=><option key={c.name} value={c.name}>{c.name} · {c.category==="UTILITY"?"Bilgi":"Pazarlama"}</option>)}
              </select>}
            {choice&&<div style={{background:"white",padding:12,borderRadius:12,whiteSpace:"pre-wrap"}}>{choice.text}</div>}
            {choice?.category==="MARKETING"&&<label><input type="checkbox" disabled={busy} checked={consent} onChange={e=>setConsent(e.target.checked)}/> Tüm alıcıların tanıtım iznini doğruladım.</label>}
            {(choice||current.reason)&&<><strong>Tahmini tutar · {amount}</strong><small>Türkiye · 1 Ekim 2026 tarifesi · Vergi hariç. Gerçek ücret değişebilir. Aynı şablon aynı numaraya günde bir kez denenir.</small></>}
            <button type="button" className={styles.primary} style={{background:"#5936a9"}} disabled={busy||!choice||!count||!!current.reason||attemptedApi.current.has(fingerprint)||(choice.category==="MARKETING"&&!consent)} onClick={()=>cloud(true)}>Ücretli gönderimi onayla</button>
          </>}
          {apiResult&&<p role="status">{apiResult}</p>}
        </div>}
        {portalResult&&<p className={styles.note} role="status">{portalResult}</p>}
        </div>}
      </aside>
    </div>
  </section>;
}
