"use client";
import FormattedText from "./formatted-text";

import {FileContacts,QuickStudent} from "../../components/student-card";
import {display,type Contact} from "@/lib/students/card-contacts";
import { reviewCollection } from "@/lib/payments/collection-review";

import PaymentInfoShortcut from "../../components/payment-info-shortcut";
import EnrollmentFreezeForm from "./enrollment-freeze-form";
import StudentRenewalButton from "./student-renewal-button";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { resolvePortalRecipient } from "@/lib/guardian/portal-recipient";
import { portalCredentialContact } from "@/app/veliler/portal-credential-actions";
import PortalCredentialManager from "@/app/veliler/portal-credential-manager";
import { rememberPortalCredential } from "@/lib/guardian/credential-draft";
import { createPortal, flushSync } from "react-dom";
import { useRouter } from "next/navigation";

import { prepareGuardianAccountBatch, type GuardianBulkResult } from "../../veliler/ogrenciden-olustur/bulk-account-actions";

import { bulkTransferStudents } from "../bulk-actions";
import { createStudentPayment } from "../../odemeler/actions";
import { matchingGroupForActiveDays, matchingGroupForSessions } from "@/lib/scheduling/group-day-match";

type BranchOption = {
  id: string;
  name: string;
};

type GroupOption = {
  id: string;
  branch_id: string | null;
  name: string;
  course_type?: string | null;
};

type ScheduleOption = {
  id: string;
  group_id: string | null;
  weekday: number | null;
  start_time: string | null;
  end_time: string | null;
};

type Props = {
  canCorrect?: boolean; canFinance?: boolean; hasRenewal?: boolean;
  initialTab?: FileTab;
  noteCount?: number;
  student: {
    id: string;
    age?:number|null;
    studentNumber?:string|null;
    swimmingLevel?:string|null;
    allowLevel?:boolean;
    allowStatus?:boolean;
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    guardian_phone?: string | null;
    email?: string | null;
    guardian_name?: string | null;
    guardian_email?: string | null;
    general_note?: string | null;
    status?: string | null;
    branch_id?: string | null;
    branch_name?: string | null;
    group_id?: string | null;
    group_name?: string | null;
    portalGroup?: { name: string | null; course_type: string | null } | null;
  };
  guardianCenterHref?: string;
  enrollmentId?: string | null;
  canRequestFreeze?: boolean;
  activeWeekdays?: number[];
  remainingLessons?:number;
  remainingPayment?: number;
  totalReceived?: number;
  paymentDueDate?: string | null;
  branches: BranchOption[];
  groups: GroupOption[];
  schedules: ScheduleOption[];
};

type FileTab =
  | "general"
  | "registration"
  | "finance"
  | "attendance"
  | "lessons"
  | "health"
  | "notes"
  | "messages"
  | "history";

const DAYS: Record<number, string> = {
  1: "Pazartesi",
  2: "Salı",
  3: "Çarşamba",
  4: "Perşembe",
  5: "Cuma",
  6: "Cumartesi",
  7: "Pazar",
};

function shortTime(value?: string | null) {
  return value ? value.slice(0, 5) : "";
}

function normalizePhone(value?: string | null) {
  let digits = (value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = `90${digits.slice(1)}`;
  if (digits.length === 10) digits = `90${digits}`;
  return digits;
}

type FileIconName =
  "freeze" | "edit" | "transfer" | "plus" | "message" | "wallet" | "trash" | "print" | "key" | "users";
function FileIcon({ name }: { name: FileIconName }) {
  const base = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  const p: Record<FileIconName, ReactNode> = {
    freeze: <><circle cx="12" cy="12" r="9" /><path d="M10 9v6m4-6v6" /></>,
    users: (<><circle cx="9" cy="7" r="4" /><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2m6 0v-2a4 4 0 0 0-3-4m-3-12a4 4 0 0 1 0 8" /></>),
    key: (<><circle cx="8" cy="9" r="4" /><path d="m11 12 9 9m-3-3 3-3m-6 0 3-3" /></>),
    edit: (
      <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
      </>
    ),
    transfer: (
      <>
        <path d="M7 7h12" />
        <path d="m16 4 3 3-3 3" />
        <path d="M17 17H5" />
        <path d="m8 14-3 3 3 3" />
      </>
    ),
    plus: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),
    message: (
      <>
        <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
        <path d="M8 9h8" />
        <path d="M8 13h5" />
      </>
    ),
    wallet: (
      <>
        <path d="M20 7V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h15v11H5a3 3 0 0 1-3-3V6" />
        <path d="M16 13h4" />
      </>
    ),
    trash: (
      <>
        <path d="M3 6h18" />
        <path d="M8 6V4h8v2" />
        <path d="m19 6-1 15H6L5 6" />
      </>
    ),
    print: (
      <>
        <path d="M6 9V2h12v7" />
        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
        <rect x="6" y="14" width="12" height="8" rx="1" />
      </>
    ),
  };
  return <svg {...base}>{p[name]}</svg>;
}

export default function StudentFileOperations({
  initialTab = "general", canCorrect,canFinance,hasRenewal,
  student,
  guardianCenterHref,
  noteCount,
  enrollmentId,
  canRequestFreeze,
  activeWeekdays = [],remainingLessons,
  remainingPayment = 0,
  totalReceived = 0,
  paymentDueDate,
  branches,
  groups,
  schedules,
}: Props) {
  const router = useRouter();

  const [panel, setPanel] = useState<
    "payment" | "transfer" | "compensation" | "message" | "freeze" | "delete" | null
  >(null);

  const [portalOpen, setPortalOpen] = useState(false);
  const [linkedRecipient, setLinkedRecipient] = useState<{ fullName: string; phone: string } | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalStatus, setPortalStatus] = useState("");
  const [portalAccess, setPortalAccess] = useState<GuardianBulkResult | null>(null);
  const portalLock = useRef(false);


  useEffect(() => {
    let live = true;
    const changed = (event: Event) => {
      if ((event as CustomEvent).detail?.studentId !== student.id) return;
      void portalCredentialContact({studentId:student.id}).then(contact=>{
        if (!live || !contact.ok) return;
        setPortalAccess({...contact,key:student.id,studentNames:[`${student.first_name} ${student.last_name}`],status:"linked",message:"Veli hesabı bağlantısı güncellendi."});
        setPortalStatus("Hesap bağlantısı güncellendi. Kaydedilen şifre ortak paylaşım alanında kullanılabilir.");
      }).catch(()=>{if(live)setPortalStatus("Portal bağlantısını yeniden kontrol ediniz.");});
    };
    window.addEventListener("guardian-portal-linked",changed);
    return ()=>{live=false;window.removeEventListener("guardian-portal-linked",changed);};
  }, [student.id,student.first_name,student.last_name]);

  useEffect(() => {
    if (!portalOpen) return;
    let live = true;
    setLinkedRecipient(null);
    void portalCredentialContact({ studentId: student.id }).then(contact => {
      if (live && contact.ok) setLinkedRecipient(contact);
    }).catch(() => {});
    return () => { live = false; };
  }, [portalOpen, student.id]);

  async function preparePortalAccess() {
    if (portalLock.current || portalAccess) return;
    portalLock.current = true;
    setPortalBusy(true);
    setPortalStatus("Hesap ve öğrenci bağlantısı hazırlanıyor…");
    try {
      const [access] = await prepareGuardianAccountBatch([student.id]);
      if (!access?.ok || !access.accountId) {
        setPortalStatus(access?.message || "Kayıtlı veli / kursiyer adı ve cep telefonu eksik veya geçersiz. Bilgileri Düzenle bölümünden kontrol edin.");
        return;
      }
      if(access.password && access.revision && access.accountId) rememberPortalCredential({...access,password:access.password,revision:access.revision,accountId:access.accountId});
      setPortalAccess(access);
      setPortalStatus("Hesap bağlantısı hazır. Aşağıdaki şifre ve paylaşım alanını kullanın.");
      router.refresh();
    } catch {
      setPortalStatus("Giriş bilgileri hazırlanamadı. Bağlantınızı ve işlem yetkinizi kontrol edin.");
    } finally {
      portalLock.current = false;
      setPortalBusy(false);
    }
  }

  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<
    "cash" | "card" | "bank_transfer" | "eft" | "other"
  >("cash");
  const [paymentDescription, setPaymentDescription] = useState("");

  const [targetBranchId, setTargetBranchId] = useState("");
  const [targetGroupId, setTargetGroupId] = useState("");
  const [targetScheduleIds, setTargetScheduleIds] = useState<string[]>([]);
  const [effectiveDate, setEffectiveDate] = useState(
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date()),
  );

  const [lessonCount, setLessonCount] = useState("1");
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");

  const [message, setMessage] = useState("");
  const [result, setResult] = useState("");
  const [compensationRequestId,setCompensationRequestId]=useState("");
  const [statusApprovalPath, setStatusApprovalPath] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [deleteReason, setDeleteReason] = useState("");
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [activeTab, setActiveTab] = useState<FileTab>(initialTab);

  useEffect(() => {
    const id = initialTab === "finance" ? "odeme" : initialTab === "registration" ? "kurs-kaydi" : null;
    if (id) document.getElementById(id)?.scrollIntoView({block:"start"});
  }, [initialTab]);

  useEffect(() => {
    document.querySelector<HTMLElement>(".studentFilePage")?.setAttribute(
      "data-active-file-tab",
      activeTab,
    );
  }, [activeTab]);

  useEffect(() => {
    function openAlertTab(event: MouseEvent) {
      const trigger = (event.target as Element | null)?.closest<HTMLElement>(
        "[data-open-file-tab]",
      );
      const tab = trigger?.dataset.openFileTab as FileTab | undefined;
      if (!trigger || !tab) return;

      event.preventDefault();
      document.querySelector<HTMLElement>(".studentFilePage")?.setAttribute(
        "data-active-file-tab",
        tab,
      );
      setActiveTab(tab);

      const targetId = trigger.dataset.targetId;
      if (targetId) {
        window.requestAnimationFrame(() => {
          document.getElementById(targetId)?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        });
      }
    }

    document.addEventListener("click", openAlertTab);
    return () => document.removeEventListener("click", openAlertTab);
  }, []);

  const targetGroups = useMemo(
    () =>
      groups.filter(
        (group) => !targetBranchId || group.branch_id === targetBranchId,
      ),
    [groups, targetBranchId],
  );

  const targetSchedules = useMemo(
    () =>
      schedules
        .filter((schedule) => schedule.group_id === targetGroupId)
        .sort((a, b) => {
          const day = Number(a.weekday || 0) - Number(b.weekday || 0);
          if (day !== 0) return day;
          return String(a.start_time || "").localeCompare(
            String(b.start_time || ""),
          );
        }),
    [schedules, targetGroupId],
  );

  const matchingProgram = matchingGroupForSessions(
    targetBranchId, targetGroupId, targetScheduleIds, groups, schedules,
  );

  const [reviewTransfer,review]=useState(false);
  const [doneTransfer,finish]=useState(false);
  const transferGroup=groups.find(g=>g.id===(matchingProgram?.groupId||targetGroupId)&&g.branch_id===targetBranchId);
  const chosenSlots=schedules.filter(slot=>slot.group_id===transferGroup?.id&&(matchingProgram?.scheduleIds||targetScheduleIds).includes(slot.id));
  const readyTransfer=!!effectiveDate && !!transferGroup && !!chosenSlots.length && chosenSlots.length===(matchingProgram?.scheduleIds||targetScheduleIds).length;
  function openTransfer() {
    review(false);
    finish(false);
    setResult("");
    const branchId = student.branch_id || "";
    const currentGroupId = student.group_id || "";
    const match = matchingGroupForActiveDays(
      branchId, currentGroupId, activeWeekdays, groups, schedules,
    );
    setTargetBranchId(branchId);
    setTargetGroupId(match?.groupId || currentGroupId);
    setTargetScheduleIds(match?.scheduleIds || schedules
      .filter((schedule) => schedule.group_id === currentGroupId &&
        activeWeekdays.includes(Number(schedule.weekday) === 0 ? 7 : Number(schedule.weekday)))
      .map((schedule) => schedule.id));
    setPanel("transfer");
  }

  const fullName =
    `${student.first_name || ""} ${student.last_name || ""}`.trim();

  const phone =
    normalizePhone(student.guardian_phone) || normalizePhone(student.phone);

  const portalRecipient = resolvePortalRecipient(student, student.portalGroup);

  function selectTab(tab: FileTab, targetId?: string) {
    const page = document.querySelector<HTMLElement>(".studentFilePage");
    page?.setAttribute("data-active-file-tab", tab);
    setActiveTab(tab);

    if (targetId) {
      window.requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }

  const [recipient,choose]=useState<Contact|null>(null);
  const messagePhone=recipient?.number||phone;

  const [expanded,expand]=useState(false);
  const menu=useRef<HTMLDialogElement>(null);
  const [search,setSearch]=useState("");
  const [returnContext,setReturnContext]=useState("");
  useEffect(()=>{
    if(!expanded)return;
    const params=new URLSearchParams();
    const section=document.querySelector<HTMLElement>("main.studentFilePage")?.dataset.activeTab;
    if(section)params.set("section",section);
    if(new URLSearchParams(location.search).get("from")==="registration")params.set("from","registration");
    setReturnContext(params.toString());
  },[expanded]);
  const [adminOnly,showAdmin]=useState(false);
  const [noHits,setNoHits]=useState(false);
  useEffect(()=>{
    const dialog=menu.current;
    if(!dialog)return;
    if(!expanded){dialog.close();setSearch("");showAdmin(false);return;}
    if(!dialog.open)dialog.showModal();
    const close=(e:MouseEvent)=>{
      if((e.target as Element)?.closest(".fileCommandActions button,.fileCommandActions a")){
        dialog.close();expand(false);
      }
    };
    // Existing profile and finance handlers capture on document, so close first.
    window.addEventListener("click",close,true);
    return ()=>window.removeEventListener("click",close,true);
  },[expanded]);
  useEffect(()=>{
    const nodes=menu.current?.querySelectorAll<HTMLElement>(".fileCommandActions > *");
    if(!nodes)return;
    const normalize=(s:string)=>s.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i");
    let count=0;
    nodes.forEach(el=>{
      const muted=adminOnly&&!el.hasAttribute("data-manager")||!!search.trim()&&(el.tagName==="H3"||!normalize(el.textContent||"").includes(normalize(search.trim())));
      el.toggleAttribute("data-muted-action",muted);
      if(!muted&&el.matches("button,a"))count++;
    });
    setNoHits(!!search.trim()&&!count);
  },[expanded,search,adminOnly]);
  const [targets,setTargets]=useState<{program:HTMLElement|null,lessons:HTMLElement|null}>();
  useEffect(()=>{
    setTargets({program:document.getElementById("dfProgramActions"),lessons:document.getElementById("dfLessonActions")});
  },[student.id]);
  function requestMakeup(){
    setResult("");
    setCompensationRequestId("");
    setPanel("compensation");
  }
  const [quick,showQuick]=useState(false);
  const switcher=useRef<HTMLDivElement>(null);
  function switchView(next:boolean) {
    flushSync(()=>{showQuick(next);expand(false);});
    const node=document.querySelector<HTMLElement>(".df30 .scInlineSlot")||switcher.current;
    if(node && node.getBoundingClientRect().top < 140) node.scrollIntoView({block:"start",behavior:"instant"});
  }
  useEffect(()=>{
    if(!quick)return;
    const restore=()=>showQuick(false);
    const escape=(event:KeyboardEvent)=>{
      if(event.key==="Escape"&&!document.querySelector('[role="dialog"],dialog[open]')){
        switchView(false);
        switcher.current?.querySelector("button")?.focus();
      }
    };
    const action=(event:MouseEvent)=>{
      if((event.target as Element)?.closest?.(".smartAlertGrid a,.smartAlertGrid button,.dfStrip button,.studentFileTabs button"))restore();
    };
    window.addEventListener("hashchange",restore);
    document.addEventListener("keydown",escape);
    document.addEventListener("click",action,true);
    return ()=>{
      window.removeEventListener("hashchange",restore);
      document.removeEventListener("keydown",escape);
      document.removeEventListener("click",action,true);
    };
  },[quick]);
  const identity={id:student.id,name:fullName,phone:student.phone,guardianName:student.guardian_name,guardianPhone:student.guardian_phone,
    age:student.age,studentNumber:student.studentNumber,swimmingLevel:student.swimmingLevel,branchName:student.branch_name,groupName:student.group_name};
  function navigateFile(path:string){
    // Commit the visible view before calculating its position. No delayed second scroll.
    const target=path.split("#")[1]||"genel-bilgiler";
    flushSync(()=>{setResult("");expand(target==="islemler");showQuick(false);});
    window.history.replaceState(window.history.state,"","#"+target);
    window.dispatchEvent(new Event("hashchange"));
    const node=document.getElementById(target);
    node?.setAttribute("tabindex","-1");
    node?.focus({preventScroll:true});
  }
  function triggerHero(selector:string){
    const target=document.querySelector<HTMLButtonElement>(".studentHero "+selector);
    if(target && !target.disabled)target.click();
    else document.querySelector(".studentHero")?.scrollIntoView({block:"start"});
  }
  useEffect(()=>{
    function reveal(){
      if(location.hash==="#islemler"){
        expand(true);
        requestAnimationFrame(()=>document.getElementById("islemler")?.scrollIntoView({block:"start"}));
      }
    }
    reveal();
    window.addEventListener("hashchange",reveal);
    return ()=>window.removeEventListener("hashchange",reveal);
  },[student.id]);
  function openMessage(person:Contact|null=null) {
    choose(person);
    setResult("");
    setMessage(
      `*SPRİNT YÜZME OKULU*\n\nSayın ${person?.name || (student.guardian_phone ? "Velimiz" : fullName)},\n\n` +
        `${fullName} için kurs kaydıyla ilgili bilgilendirme için iletişime geçiyoruz.\n\n` +
        `Detaylı bilgi ve program desteği için bize ulaşabilirsiniz.\n\n` +
        `*Sprint Yüzme Okulu Yönetimi*`,
    );
    setPanel("message");
  }

  async function submitPayment() {
    if (!enrollmentId) {
      setResult(
        "Ödeme alınabilmesi için öğrencinin aktif kayıt/paketi bulunmalıdır.",
      );
      return;
    }

    const amount = Number(paymentAmount.replace(/\./g, "").replace(",", "."));

    if (!Number.isFinite(amount) || amount <= 0) {
      setResult("Geçerli bir ödeme tutarı giriniz.");
      return;
    }

    const review = reviewCollection(amount, remainingPayment, paymentDescription);
    if (review.error) { setResult(review.error); return; }
    if (review.confirmation && !window.confirm(review.confirmation)) return;

    try {
      setSubmitting(true);
      setResult("");

      const response = await createStudentPayment({
        studentId: student.id,
        enrollmentId,
        amount,
        paymentMethod,
        description: paymentDescription.trim() || null,
      });

      setResult(response.message);

      if (response.ok) {
        window.dispatchEvent(new Event("sprint:payment-updated"));
        setPaymentAmount("");
        setPaymentDescription("");
        router.refresh();
      }
    } catch (error) {
      console.error(error);
      setResult("Ödeme kaydedilirken bağlantı hatası oluştu.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitTransfer() {
    if (doneTransfer || submitting || !reviewTransfer) return;
    if (!readyTransfer || !targetBranchId || !targetGroupId || !targetScheduleIds.length) {
      setResult("Yeni şube, grup ve ders seansı seçilmelidir.");
      return;
    }

    try {
      setSubmitting(true);
      setResult("");

      const response = await bulkTransferStudents({
        studentIds: [student.id],
        targetBranchId,
        targetGroupId: matchingProgram?.groupId || targetGroupId,
        targetScheduleIds: matchingProgram?.scheduleIds || targetScheduleIds,
        effectiveDate,
        prepareMessages: true,
        updateAttendancePlans: true,
        logHistory: true,
      });

      setResult(response.message);

      if (response.transferredCount) {
        finish(true);
        router.refresh();
      }
    } catch (error) {
      console.error(error);
      setResult("Aktarım işlemi sırasında hata oluştu.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitCompensation() {
    if(submitting)return;
    setCompensationRequestId("");
    const count = Number(lessonCount);

    if (!Number.isInteger(count) || count < 1 || count > 20) {
      setResult("Telafi ders sayısı 1-20 arasında olmalıdır.");
      return;
    }

    if (!reason.trim()) {
      setResult("Telafi gerekçesi yazılmalıdır.");
      return;
    }

    try {
      setSubmitting(true);
      setResult("");

      const response = await fetch("/api/lesson-adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_type: "individual_compensation",
          student_id: student.id,
          branch_id: student.branch_id || null,
          group_id: null,
          lesson_count: count,
          reason: reason.trim(),
          description: description.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        setResult(
          [data.error,data.details].filter(Boolean).join(" · ") || "Telafi talebi oluşturulamadı.",
        );
        return;
      }

      setResult(
        data.message || "Bireysel telafi talebi yönetici onayına gönderildi.",
      );

      setCompensationRequestId(data.request?.id||"");
      setReason("");setDescription("");
      router.refresh();
    } catch (error) {
      console.error(error);
      setResult("Telafi işlemi sırasında bağlantı hatası oluştu.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitDeleteRequest() {
    if (deleteReason.trim().length < 5) {
      setResult("Silme / arşivleme gerekçesi yazılmalıdır.");
      return;
    }

    try {
      setSubmitting(true);
      setResult("");

      const response = await fetch("/api/student-status-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_type: "delete",
          student_id: student.id,
          branch_id: student.branch_id || null,
          group_id: null,
          reason: deleteReason.trim(),
          description:
            "Dijital Kursiyer Dosyası üzerinden yönetici onayına gönderildi.",
          old_status: student.status || "active",
          new_status: "deleted",
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        setResult(data.error || data.details || "Silme talebi oluşturulamadı.");
        return;
      }

      setStatusApprovalPath(data.approvalPath || (data.request?.id ? `/onay-merkezi?status=pending&archiveRequestId=${encodeURIComponent(data.request.id)}` : ""));
      setResult(data.message || "Pasife alma talebi yönetici onayına gönderildi.");
    } catch (error) {
      console.error(error);
      setResult("Silme talebi sırasında bağlantı hatası oluştu.");
    } finally {
      setSubmitting(false);
    }
  }

  function openWhatsApp() {
    if (!messagePhone || !message.trim()) return;
    window.open(
      `https://wa.me/${messagePhone}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  return (
    <>
      <div id="fileViews" ref={switcher} className="scJump" role="group" aria-label="Öğrenci görünümü" data-view={quick?"quick":"file"}>
        <button type="button" aria-pressed={!quick} onClick={()=>switchView(false)}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>
          Dijital dosya{!quick&&<span aria-hidden="true">✓</span>}
        </button>
        <button type="button" aria-pressed={quick} onClick={()=>switchView(true)}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M14 2 4 14h7l-1 8 10-12h-7Z"/></svg>
          Hızlı kart{quick&&<span aria-hidden="true">✓</span>}
        </button>
      </div>
      <FileContacts s={identity} onMessage={openMessage}/>
      <div className="scInlineSlot">
        {quick&&<section className="scFileDialog scInline" aria-label="Hızlı kart">
          <QuickStudent s={identity} inFile status={student.status||""} go={navigateFile} back={()=>switchView(false)}/>
        </section>}
      </div>
      {targets?.program && createPortal(<div className="dfLocal">
        <button type="button" onClick={openTransfer}>Grup veya şube değiştir</button>
        <StudentRenewalButton />
        {canRequestFreeze && <button type="button" onClick={()=>{setResult("");setPanel("freeze")}}>Kayıt dondur / başlat</button>}
        {["pre_registration","waiting_payment","waiting_approval"].includes(student.status||"") &&
          <a href={`/kayit-tamamlama/${student.id}`}>Ön kayıt ve kesin kayıt</a>}
      </div>,targets.program)}
      {targets?.lessons && createPortal(<div className="dfLocal">
        <button type="button" onClick={requestMakeup}>Bireysel telafi</button>
      </div>,targets.lessons)}
      <section className="fileCommandBar" id="islemler" data-expanded={expanded}>
        <div className="dfDock">
        {canFinance&&<button type="button" className="dfPay" data-student-finance-action={enrollmentId?"payment":undefined} onClick={()=>{if(!enrollmentId)document.querySelector<HTMLButtonElement>("#scActions .payment")?.click()}}><FileIcon name="wallet"/> Ödeme al</button>}
        <button className="dfMessageDock" type="button" onClick={()=>{const b=document.querySelector<HTMLButtonElement>(".df30 .scContact .scPair button[data-student-action]");if(b&&!b.disabled)b.click();else navigateFile("#mesajlar")}}><FileIcon name="message"/> Mesaj</button>
        <button className="scToggle" type="button" aria-expanded={expanded} aria-controls="scActions" onClick={()=>expand(!expanded)}>
          {expanded?"İşlemleri kapat":"Tüm işlemler"} <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        </div>
        <dialog ref={menu} className="dfSheet" aria-label={adminOnly?"Yönetici işlemleri":"Tüm işlemler"} data-admin={adminOnly} onClose={()=>expand(false)}>
          <div className="dfHead"><strong>{adminOnly?"Yönetici işlemleri":"Tüm işlemler"}</strong><button type="button" aria-label="Kapat" onClick={()=>expand(false)}>×</button></div>
          <input hidden={adminOnly} type="search" placeholder="İşlem ara" aria-label="İşlem ara" value={search} onChange={e=>setSearch(e.target.value)}/>
          {canCorrect&&!search&&<button className="dfAdmin" type="button" onClick={()=>{showAdmin(v=>!v);if(menu.current)menu.current.scrollTop=0}}>{adminOnly?"‹ Tüm işlemler":"Yönetici işlemleri ›"}</button>}
          {noHits&&<p>İşlem bulunamadı.</p>}
        <div className="fileCommandActions" id="scActions">
          <button type="button" onClick={()=>switchView(!quick)}><FileIcon name="users"/>{quick?"Dijital dosya":"Hızlı kart"}</button>
          <a href="#mesajlar"><FileIcon name="message"/> Mesaj geçmişi</a>
          {(guardianCenterHref || student.status==="active")&&<h3>İletişim ve erişim</h3>}
          {guardianCenterHref && (
            <button type="button" className="blue" onClick={() => router.push(guardianCenterHref)}>
              <FileIcon name="users" /> Veli Merkezi
            </button>
          )}

          {student.status === "active" && <button type="button" className="portalLaunch" onClick={() => setPortalOpen(true)}>
            <FileIcon name="key" /> Giriş Bilgilerini Gönder
          </button>}

          {canFinance&&<><h3>Ödeme ve kasa</h3>
          <button
            type="button"
            className="payment"
            data-student-finance-action={enrollmentId?"payment":undefined}
            onClick={() => {
              if (!enrollmentId && ["pre_registration", "waiting_payment", "waiting_approval"].includes(student.status || "")) {
                router.push(`/kayit-tamamlama/${student.id}`);
                return;
              }
              setResult("");
              setPanel("payment");
            }}
          >
            <FileIcon name="wallet" />
            <span className="paymentButtonText">
              <b>Ödeme Al</b>
              <small>Plan ve tahsilat</small>
            </span>
          </button>

          <PaymentInfoShortcut studentId={student.id} />
          <button
            type="button"
            data-student-finance-action="history"
            onClick={() => router.push(`/odemeler?student=${student.id}`)}
          >
            <FileIcon name="wallet" /> Ödeme Geçmişi
          </button>

          <button type="button" data-student-finance-action="due"><FileIcon name="wallet"/> Vade Belirle</button>
          <button type="button" data-student-finance-action="debt"><FileIcon name="wallet"/> Ek borçlar</button></>}
          <h3>Kayıt ve öğrenci dosyası</h3>
          <StudentRenewalButton />
          <button type="button" onClick={() => {
            navigateFile("#duzenle");
            document.querySelector<HTMLButtonElement>('#duzenle .profileDisclosure button[aria-expanded="false"]')?.click();
          }}>
            <FileIcon name="edit" /> Bilgileri Düzenle
          </button>

          <button
            type="button"
            className="blue"
            onClick={openTransfer}
          >
            <FileIcon name="transfer" /> Grup / Şube Değiştir
          </button>

          <button
            type="button"
            className="green"
            onClick={requestMakeup}
          >
            <FileIcon name="plus" /> Bireysel Telafi
          </button>

          {canRequestFreeze && <button id="kayit-dondurma" type="button" className="blue" onClick={() => { setResult(""); setPanel("freeze"); }}>
            <FileIcon name="freeze" /> Kayıt Dondur / Başlat
          </button>}

          {student.allowLevel&&<button type="button" onClick={()=>triggerHero(".planLevelButton")}><FileIcon name="edit"/> Seviye Değiştir</button>}
          <button type="button" onClick={() => window.print()}>
            <FileIcon name="print" /> A4 Çıktı Al
          </button>

          {canCorrect&&<>
            <h3 data-manager="1">{adminOnly?"Yalnızca yetkili yöneticiler":"Yönetici işlemleri"}</h3>
            <a data-manager="1" href={`/ogrenciler/${student.id}/duzeltme?period=active${returnContext?"&"+returnContext:""}`}><FileIcon name="edit"/> Kesin kayıt düzeltme</a>
            {hasRenewal&&<a data-manager="1" href={`/ogrenciler/${student.id}/duzeltme${returnContext?"?"+returnContext:""}`}><FileIcon name="edit"/> Yeni dönem düzeltme</a>}
            <a data-manager="1" href={`/ogrenciler/${student.id}/duzeltme?period=active${returnContext?"&"+returnContext:""}#payment`}><FileIcon name="wallet"/> Ödeme düzeltme</a>
            <a data-manager="1" href={`/onay-merkezi?studentId=${encodeURIComponent(student.id)}`}><FileIcon name="users"/> Onay Merkezi</a>
            <a data-manager="1" href="#islem-gecmisi"><FileIcon name="edit"/> Denetim geçmişi</a>
          </>}
          {student.allowStatus&&<button data-manager="1" type="button" onClick={()=>triggerHero(".studentStatusButton")}><FileIcon name="transfer"/> {["active","aktif"].includes(student.status||"")?"Pasife Al / Ayrılma":"Aktife Al"}</button>}
          <button
            type="button"
            className="danger" data-manager="1"
            onClick={() => {
              setResult("");
              setDeleteConfirmed(false);
              setPanel("delete");
            }}
          >
            <FileIcon name="trash" /> Sil / Arşivle
          </button>
        </div>
        </dialog>
      </section>

      {portalOpen && (
        <div className="fileOpsOverlay portalOverlay" onClick={() => { if (!portalBusy) setPortalOpen(false); }}>
          <aside className="fileOpsPanel portalPanel" role="dialog" aria-modal="true" aria-labelledby="portal-access-title" onClick={(event) => event.stopPropagation()}>
            <header>
              <div><span>VELİ / KURSİYER PORTALI</span><h2 id="portal-access-title">Giriş Bilgilerini Gönder</h2></div>
              <button type="button" aria-label="Kapat" disabled={portalBusy} onClick={() => setPortalOpen(false)}>×</button>
            </header>
            <div className="fileOpsBody portalBody">
              <div className="portalIntro">
                <div className="portalIcon"><FileIcon name="key" /></div>
                <div><strong>Portal erişimini hazırlayın</strong><p>{fullName} için giriş bilgilerini oluşturun ve WhatsApp üzerinden paylaşın.</p></div>
              </div>
              <div className="portalSteps" aria-label="İşlem adımları">
                <span className={!portalAccess ? "current" : "complete"}><b>1</b> Bilgileri hazırla</span>
                <span className={portalAccess ? "current" : ""}><b>2</b> WhatsApp’ta gönder</span>
              </div>
              <div className="portalCard">
                <span className="portalCardLabel">ALICI BİLGİLERİ</span>
                <strong>{(portalAccess ?? linkedRecipient ?? portalRecipient).fullName || "Alıcı adı eksik"}</strong>
                <span>{(portalAccess ?? linkedRecipient ?? portalRecipient).phone || "Geçerli cep telefonu eksik"}</span>
                <p>Kayıtlı veli bilgileri önceliklidir. Bağlı portal hesabı varsa o hesabın bilgileri kullanılır.</p>
                {guardianCenterHref && <a href={`${guardianCenterHref}?manage=1`}>Bağlı veli hesaplarını yönet</a>}
              </div>
              <div className="portalNotice">
                <FileIcon name="key" />
                <div><strong>Geçici şifre hakkında</strong><p>Hesap yoksa oluşturulur ve kursiyere bağlanır. Mevcut hesap bağlanır ve şifresi korunur. Şifre değiştirme yalnızca Yeni Şifreyi Kaydet işlemiyle yapılır.</p></div>
              </div>
              {portalAccess && (
                <PortalCredentialManager accountId={portalAccess.accountId} studentId={student.id}/>
              )}
              {portalStatus && <div className="portalStatus" role="status" aria-live="polite">{portalStatus}</div>}
            </div>
            <footer className="portalFooter">
              {portalAccess ? <small>Şifre ve paylaşım işlemleri yukarıdaki ortak giriş bilgileri alanındadır.</small> : (
                <button className="portalAction" type="button" disabled={portalBusy} aria-busy={portalBusy} onClick={preparePortalAccess}>
                  <span className={portalBusy ? "portalActionIcon portalSpinner" : "portalActionIcon"}>{portalBusy ? null : <FileIcon name="key" />}</span>
                  <span className="portalActionText"><b>{portalBusy ? "Bilgiler Hazırlanıyor…" : "Giriş Bilgilerini Hazırla"}</b><small>{portalBusy ? "Lütfen bekleyin" : "Mevcut şifreyi koruyarak hesabı bağla"}</small></span>
                  <span aria-hidden="true">→</span>
                </button>
              )}
              <small className="portalFooterHint">Gönderim WhatsApp üzerinden tamamlanır.</small>
            </footer>
          </aside>
        </div>
      )}

      <nav
        className="fileSectionNav"
        aria-label="Kursiyer dosyası bölümleri"
        role="tablist"
      >
        <button type="button" role="tab" aria-selected={activeTab === "general"} className={activeTab === "general" ? "active" : ""} onClick={() => selectTab("general")}>
          Genel Bilgiler
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "registration"} className={activeTab === "registration" ? "active" : ""} onClick={() => selectTab("registration")}>
          Kayıt & Program
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "finance"} className={activeTab === "finance" ? "active" : ""} onClick={() => selectTab("finance")}>
          Ödeme & Kasa
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "attendance"} className={activeTab === "attendance" ? "active" : ""} onClick={() => selectTab("attendance")}>
          Yoklama
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "lessons"} className={activeTab === "lessons" ? "active" : ""} onClick={() => selectTab("lessons")}>
          Ders & Telafi
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "health"} className={activeTab === "health" ? "active" : ""} onClick={() => selectTab("health")}>
          Sağlık & Beyanlar
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "notes"} className={activeTab === "notes" ? "active" : ""} onClick={() => selectTab("notes")}>
          Notlar{noteCount !== undefined ? ` (${noteCount})` : ""}
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "messages"} className={activeTab === "messages" ? "active" : ""} onClick={() => selectTab("messages")}>
          Mesajlar
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "history"} className={activeTab === "history" ? "active" : ""} onClick={() => selectTab("history")}>
          İşlem Geçmişi
        </button>
      </nav>

      {panel && createPortal(
        <div className="fileOpsOverlay" onClick={() => setPanel(null)}>
          <aside
            className="fileOpsPanel" data-operation={panel} role="dialog" aria-modal="true" aria-labelledby="file-action-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <span>
                  {panel === "transfer"
                    ? "PROGRAM DÜZENLEME"
                    : panel === "payment"
                      ? "ÖDEME VE KASA"
                      : panel === "compensation"
                        ? "BİREYSEL TELAFİ"
                        : panel === "message"
                          ? "İLETİŞİM MERKEZİ"
                          : panel === "freeze" ? "KAYIT DONDURMA VE YENİDEN BAŞLATMA"
                          : "YÖNETİCİ ONAYLI ARŞİVLEME"}
                </span>
                <h3 id="file-action-title">{fullName}</h3>
              </div>
              <button type="button" onClick={() => setPanel(null)}>
                ×
              </button>
            </header>

            <div className="fileOpsBody">
              {panel === "payment" && (
                <>
                  <div className="proInfo paymentInfo">
                    <strong>Ödemeyi doğrudan öğrenci dosyasına işle</strong>
                    <p>
                      Kayıt Ödemeler modülüne, öğrenci hareketlerine ve Günlük
                      Kasa’ya otomatik yansır. Nakit ödemeler kasa teslim onayı
                      bekler.
                    </p>
                  </div>

                  <div className="paymentSummaryGrid">
                    <div>
                      <span>Toplam Tahsilat</span>
                      <strong>
                        {totalReceived.toLocaleString("tr-TR")} TL
                      </strong>
                    </div>
                    <div>
                      <span>Kalan Ödeme</span>
                      <strong>
                        {remainingPayment.toLocaleString("tr-TR")} TL
                      </strong>
                    </div>
                    <div>
                      <span>Ödeme Vadesi</span>
                      <strong>{paymentDueDate || "—"}</strong>
                    </div>
                  </div>

                  <label>
                    <span>Alınan Tutar</span>
                    <input
                      inputMode="decimal"
                      value={paymentAmount}
                      onChange={(event) => setPaymentAmount(event.target.value)}
                      placeholder="Örn. 4.000"
                    />
                  </label>

                  <label>
                    <span>Ödeme Yöntemi</span>
                    <select
                      value={paymentMethod}
                      onChange={(event) =>
                        setPaymentMethod(
                          event.target.value as typeof paymentMethod,
                        )
                      }
                    >
                      <option value="cash">Nakit</option>
                      <option value="card">Kredi / Banka Kartı</option>
                      <option value="bank_transfer">Havale</option>
                      <option value="eft">EFT</option>
                      <option value="other">Diğer</option>
                    </select>
                  </label>

                  <label>
                    <span>Açıklama</span>
                    <textarea
                      rows={4}
                      value={paymentDescription}
                      onChange={(event) =>
                        setPaymentDescription(event.target.value)
                      }
                      placeholder="Örn. 12 derslik paket ödemesi"
                    />
                  </label>
                </>
              )}

              {panel === "transfer" && reviewTransfer && <section className="dfTransfer">
                <h3>{doneTransfer?"Aktarım tamamlandı":"Aktarımı incele"}</h3>
                <p>{fullName}</p>
                <dl>
                  <div><dt>Mevcut şube</dt><dd>{student.branch_name||"—"}</dd></div>
                  <div><dt>Hedef şube</dt><dd>{branches.find(b=>b.id===targetBranchId)?.name}</dd></div>
                  <div><dt>Yeni grup</dt><dd>{transferGroup?.name}</dd></div>
                  {chosenSlots.map(s=><div key={s.id}><dt>{DAYS[Number(s.weekday)||7]}</dt><dd>{shortTime(s.start_time)}–{shortTime(s.end_time)}</dd></div>)}
                  <div><dt>Geçiş tarihi</dt><dd>{effectiveDate.split("-").reverse().join(".")}</dd></div>
                </dl>
                <p>{remainingLessons==null?"Kalan dersler korunur.":remainingLessons+" normal ders korunur."}</p>
                {!doneTransfer&&<button type="button" disabled={submitting} onClick={()=>{review(false);setResult("")}}>Seçimleri düzenle</button>}
              </section>}
              {panel === "transfer" && !reviewTransfer && (
                <>
                  <div className="proInfo">
                    <strong>Program değişikliği güvenli aktarım</strong>
                    <p>
                      Geçmiş yoklamalar ve kullanılan dersler korunur. Yalnız
                      kalan dersler yeni programa taşınır ve yeni bitiş tarihi
                      seçilen günlere göre hesaplanır.
                    </p>
                  </div>

                  <label>
                    <span>Yeni Şube</span>
                    <select
                      value={targetBranchId}
                      onChange={(event) => {
                        setTargetBranchId(event.target.value);
                        setTargetGroupId("");
                        setTargetScheduleIds([]);
                      }}
                    >
                      <option value="">Şube seçin</option>
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span>Yeni Grup</span>
                    <select
                      value={targetGroupId}
                      onChange={(event) => {
                        setTargetGroupId(event.target.value);
                        setTargetScheduleIds([]);
                      }}
                    >
                      <option value="">Grup seçin</option>
                      {targetGroups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="scheduleChoices">
                    <span>Yeni Gün / Saat</span>
                    {targetSchedules.map((schedule) => {
                      const checked = targetScheduleIds.includes(schedule.id);
                      return (
                        <label key={schedule.id}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setTargetScheduleIds((current) =>
                                checked
                                  ? current.filter((id) => id !== schedule.id)
                                  : [...current, schedule.id],
                              )
                            }
                          />
                          <strong>
                            {DAYS[Number(schedule.weekday)||7] || "Ders"}
                          </strong>
                          <span>
                            {shortTime(schedule.start_time)}–
                            {shortTime(schedule.end_time)}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {matchingProgram ? (
                    <p role="status">Seçilen günler kaydedilirken {groups.find((group) => group.id === matchingProgram.groupId)?.name} grubuyla otomatik eşleştirilecek.</p>
                  ) : null}

                  <label>
                    <span>Başlangıç Tarihi</span>
                    <input
                      type="date"
                      value={effectiveDate}
                      onChange={(event) => setEffectiveDate(event.target.value)}
                    />
                  </label>
                </>
              )}

              {panel === "compensation" && (
                <>
                  <div className="proInfo">
                    <strong>Bireysel telafi yönetimi</strong>
                    <p>
                      Talep yönetici onayına gönderilir. Onaydan sonra kayıt günlerine uygun tarihli telafi dersleri dönem sonrasına eklenir. Normal ders paketi değişmez.
                    </p>
                  </div>

                  <label>
                    <span>Telafi Ders Sayısı</span>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      value={lessonCount}
                      onChange={(event) => setLessonCount(event.target.value)}
                    />
                  </label>

                  <label>
                    <span>Gerekçe</span>
                    <input
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Örn. tesis kaynaklı ders iptali"
                    />
                  </label>

                  <label>
                    <span>Açıklama</span>
                    <textarea
                      rows={5}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="Yönetici notu / açıklama"
                    />
                  </label>
                </>
              )}

              {panel === "freeze" && <EnrollmentFreezeForm studentId={student.id} enrollmentId={enrollmentId} phone={phone} />}

              {panel === "message" && (
                <>
                  <div className="proInfo whatsappInfo">
                    <strong>WhatsApp'a hazır mesaj</strong>
                    <p>
                      Metni düzenleyin ve WhatsApp’ta alıcıyı kontrol ederek gönderin.
                    </p>
                  </div>

                  <label>
                    <span>Alıcı</span>
                    <input value={recipient?recipient.name+" · "+display(recipient.number):phone || "Telefon bilgisi yok"} readOnly />
                  </label>

                  <label>
                    <span>Mesaj metni</span>
                    <textarea
                      rows={6}
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                    />
                  </label>
                  <div className="dfPreview"><b>Mesaj önizlemesi</b><FormattedText text={message}/></div>
                </>
              )}

              {panel === "delete" && (
                <>
                  <div className="proInfo dangerInfo">
                    <strong>Kalıcı veri silinmez</strong>
                    <p>
                      İşlem önce yönetici onayına gönderilir. Onay sonrası
                      öğrenci arşivlenir; geçmiş kayıt, ödeme ve yoklama denetim
                      için korunur.
                    </p>
                  </div>

                  <label>
                    <span>Silme / Arşivleme Gerekçesi</span>
                    <textarea
                      rows={6}
                      value={deleteReason}
                      onChange={(event) => setDeleteReason(event.target.value)}
                      placeholder="Gerekçeyi ayrıntılı yazın..."
                    />
                  </label>

                  <label className="deleteApprovalCheck">
                    <input
                      type="checkbox"
                      checked={deleteConfirmed}
                      onChange={(event) =>
                        setDeleteConfirmed(event.target.checked)
                      }
                    />
                    <span>
                      Ödeme, yoklama ve işlem geçmişinin korunacağını; talebin
                      yönetici onayına ve Bildirimler modülüne gönderileceğini
                      onaylıyorum.
                    </span>
                  </label>
                </>
              )}

              {result && <div className="fileOpsResult" data-error={panel === "compensation" && !compensationRequestId} role="status" aria-live="polite">{result}{panel === "compensation" && compensationRequestId ? <a href={`/onay-merkezi?requestId=${compensationRequestId}`} style={{display:"block",marginTop:8,fontWeight:700}}>Telafi Talebini Aç →</a> : null}{panel === "delete" && statusApprovalPath ? <a href={statusApprovalPath} style={{display:"block",marginTop:8,fontWeight:700}}>Bekleyen Talebi Aç →</a> : null}</div>}
            </div>

            <footer>
              <button
                type="button"
                className="ghost"
                onClick={() => setPanel(null)}
              >
                {panel === "freeze" ? "Kapat" : "Vazgeç"}
              </button>

              {panel === "transfer" && (
                <button
                  type="button"
                  className="primary"
                  disabled={submitting||(!readyTransfer&&!doneTransfer)}
                  onClick={()=>{if(doneTransfer)setPanel(null);else if(reviewTransfer)void submitTransfer();else{review(true);setResult("")}}}
                >
                  {submitting ? "Kaydediliyor…" : doneTransfer ? "Kapat" : reviewTransfer ? "Aktarımı onayla" : "Aktarımı incele"}
                </button>
              )}

              {panel === "payment" && (
                <button
                  type="button"
                  className="primary payment"
                  disabled={submitting || !enrollmentId}
                  onClick={submitPayment}
                >
                  {submitting ? "Ödeme Kaydediliyor..." : "✓ Ödemeyi Kaydet"}
                </button>
              )}

              {panel === "compensation" && (
                <button
                  type="button"
                  className="primary green"
                  disabled={submitting}
                  onClick={submitCompensation}
                >
                  {submitting ? "Gönderiliyor..." : "Yönetici Onayına Gönder"}
                </button>
              )}

              {panel === "message" && (
                <button
                  type="button"
                  className="primary whatsapp"
                  disabled={!messagePhone || !message.trim()}
                  onClick={openWhatsApp}
                >
                  WhatsApp’ta aç ↗
                </button>
              )}

              {panel === "delete" && (
                <button
                  type="button"
                  className="primary danger"
                  disabled={
                    submitting ||
                    deleteReason.trim().length < 5 ||
                    !deleteConfirmed
                  }
                  onClick={submitDeleteRequest}
                >
                  {submitting ? "Gönderiliyor..." : "✓ Yönetici Onayına Gönder"}
                </button>
              )}
            </footer>
          </aside>
        </div>,
        document.body,
      )}

      <style jsx>{`
        .portalOverlay { z-index: 10000; }
        .portalPanel { height: 100dvh; max-height: 100dvh; overflow: hidden; }
        .portalPanel > header { flex-shrink: 0; align-items: center; padding: 24px; }
        .portalPanel > header > div { min-width: 0; }
        .portalPanel > header h2 { margin: 8px 0 0; font-size: 23px; line-height: 1.25; color: #fff; }
        .portalPanel > header button { flex-shrink: 0; }
        .portalBody { min-height: 0; padding: 24px; }
        .portalIntro { display: flex; align-items: center; gap: 14px; margin-bottom: 22px; }
        .portalIcon { display: grid; place-items: center; flex: 0 0 48px; height: 48px; border-radius: 15px; color: #1268d6; background: #e6f0ff; }
        .portalIntro strong { color: #12385e; font-size: 17px; }
        .portalIntro p { margin: 5px 0 0; color: #64758b; font-size: 13px; line-height: 1.6; }
        .portalSteps { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 20px; }
        .portalSteps > span { display: flex; align-items: center; gap: 8px; color: #6b7d92; font-size: 12px; font-weight: 700; }
        .portalSteps b { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: #e7edf5; }
        .portalSteps .current { color: #0b60bd; }
        .portalSteps .current b { background: #1268d6; color: white; }
        .portalSteps .complete b { background: #dcf4e7; color: #087443; }
        .portalCard { display: grid; gap: 7px; padding: 20px; border: 1px solid #d9e5f0; border-radius: 16px; background: #fff; box-shadow: 0 5px 18px rgba(20,56,92,.04); overflow-wrap: anywhere; }
        .portalCardLabel { color: #718197; font-size: 10px; font-weight: 850; letter-spacing: .1em; }
        .portalCard strong { color: #12385e; font-size: 17px; }
        .portalCard > span:not(.portalCardLabel) { color: #36516f; font-size: 14px; }
        .portalCard p { margin: 5px 0 0; padding-top: 12px; border-top: 1px solid #edf1f6; color: #6b7d92; font-size: 12px; line-height: 1.6; }
        .portalNotice { display: flex; align-items: flex-start; gap: 10px; margin-top: 16px; padding: 16px; border: 1px solid #f2dfb8; border-radius: 14px; background: #fff8eb; color: #a16b13; }
        .portalNotice strong { font-size: 13px; }
        .portalNotice p { margin: 5px 0 0; color: #806b48; font-size: 12px; line-height: 1.65; }
        .portalReady { margin-top: 16px; padding: 16px; border: 1px solid #c4e7d3; border-radius: 14px; background: #eefaf4; color: #157148; }
        .portalReady p { margin: 6px 0 0; font-size: 13px; line-height: 1.6; }
        .portalStatus { margin-top: 16px; padding: 12px 14px; border-radius: 12px; background: #edf3fa; color: #294968; font-size: 13px; line-height: 1.5; }
        .portalPanel > .portalFooter { display: grid; gap: 10px; flex-shrink: 0; padding: 18px 24px max(18px, env(safe-area-inset-bottom)); }
        .portalPanel .portalAction { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 64px; box-sizing: border-box; padding: 14px 18px; border: 1px solid #135da1; border-radius: 14px; background: linear-gradient(135deg, #0c3159, #146db4); color: #fff; box-shadow: 0 8px 20px rgba(14,77,132,.2); text-decoration: none; cursor: pointer; font: inherit; transition: filter .15s, transform .15s; }
        .portalActionIcon { display: grid; place-items: center; flex: 0 0 34px; height: 34px; border-radius: 10px; background: rgba(255,255,255,.14); }
        .portalActionText { display: grid; gap: 4px; flex: 1; text-align: left; }
        .portalActionText b { font-size: 14px; line-height: 1.35; }
        .portalActionText small { font-size: 11px; font-weight: 500; color: rgba(255,255,255,.8); }
        .portalPanel .portalWhatsapp { background: linear-gradient(135deg, #087443, #129561); border-color: #087443; box-shadow: 0 8px 20px rgba(8,116,67,.16); }
        .portalAction:focus-visible { outline: 3px solid #69b5ff; outline-offset: 3px; }
        .portalAction:not(:disabled):hover { filter: brightness(1.08); }
        .portalFooterHint { text-align: center; color: #718197; font-size: 11px; }
        .portalSpinner { width: 22px; height: 22px; flex-basis: 22px; border: 2px solid rgba(255,255,255,.3); border-top-color: white; border-radius: 50%; background: transparent; animation: portalSpin .8s linear infinite; }
        @keyframes portalSpin { to { transform: rotate(360deg); } }
        @media (max-width: 480px) {
          .portalPanel > header { padding: 20px; padding-top: max(20px, env(safe-area-inset-top)); }
          .portalPanel > header h2 { font-size: 20px; }
          .portalBody { padding: 20px; }
          .portalPanel > .portalFooter { padding-left: 20px; padding-right: 20px; }
        }
        @media (prefers-reduced-motion: reduce) { .portalSpinner { animation: none; } }

        .fileCommandBar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 22px;
          margin: 18px 0;
          padding: 18px 20px;
          border: 1px solid #d6e2ef;
          border-radius: 18px;
          background: #fff;
          box-shadow: 0 12px 32px rgba(20, 56, 92, 0.08);
        }

        .fileCommandIntro {
          min-width: 250px;
        }

        .fileCommandIntro span,
        .fileCommandIntro strong,
        .fileCommandIntro small {
          display: block;
        }

        .fileCommandIntro span {
          color: #f28c18;
          font-size: 10px;
          font-weight: 900;
          letter-spacing: 0.12em;
        }

        .fileCommandIntro strong {
          margin-top: 4px;
          color: #0c3159;
          font-size: 17px;
        }

        .fileCommandIntro small {
          margin-top: 4px;
          color: #6f8094;
          line-height: 1.45;
        }

        .fileCommandActions {
          display: flex;
          flex-wrap: wrap;
          justify-content: flex-end;
          gap: 8px;
        }

        .fileCommandActions button {
          border: 1px solid #cfdbea;
          border-radius: 11px;
          padding: 9px 11px;
          background: #fff;
          color: #1d4369;
          font-weight: 850;
          cursor: pointer;
        }

        .fileCommandActions .blue {
          background: #eef6ff;
          border-color: #bcd7f7;
          color: #0b60bd;
        }

        .fileCommandActions .payment {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          min-height: 48px;
          padding: 8px 14px;
          background: linear-gradient(135deg, #087443, #12a365);
          border-color: #087443;
          color: #ffffff;
          box-shadow: 0 8px 18px rgba(8, 116, 67, 0.2);
        }

        .paymentButtonText {
          display: grid;
          gap: 1px;
          text-align: left;
        }

        .paymentButtonText b {
          font-size: 12px;
        }

        .paymentButtonText small {
          color: rgba(255, 255, 255, 0.82);
          font-size: 9px;
          font-weight: 700;
        }

        .fileCommandActions .green {
          background: #eefaf4;
          border-color: #bfe6d2;
          color: #157147;
        }

        .fileCommandActions .orange {
          background: #fff6e9;
          border-color: #f8d4a5;
          color: #a85a08;
        }

        .fileCommandActions .danger {
          background: #fff1f1;
          border-color: #f2c3c3;
          color: #a92c2c;
        }

        .fileCommandActions button,
        .fileSectionNav button,
        .fileOpsPanel button {
          transition:
            transform 0.15s ease,
            filter 0.15s ease,
            box-shadow 0.15s ease;
          touch-action: manipulation;
        }

        .fileCommandActions button:not(:disabled):active,
        .fileSectionNav button:not(:disabled):active,
        .fileOpsPanel button:not(:disabled):active {
          transform: translateY(1px) scale(0.975);
          filter: brightness(0.95);
        }

        .fileCommandActions button:disabled,
        .fileOpsPanel button:disabled {
          cursor: not-allowed;
          opacity: 0.58;
        }

        .fileSectionNav {
          position: sticky;
          top: 72px;
          z-index: 40;
          display: flex;
          gap: 7px;
          margin: 0 0 18px;
          padding: 8px;
          overflow-x: auto;
          border: 1px solid #d8e3ef;
          border-radius: 15px;
          background: rgba(255, 255, 255, 0.96);
          box-shadow: 0 9px 24px rgba(20, 56, 92, 0.08);
          backdrop-filter: blur(12px);
          scrollbar-width: none;
        }

        .fileSectionNav::-webkit-scrollbar {
          display: none;
        }

        .fileSectionNav button {
          flex: 0 0 auto;
          min-height: 40px;
          padding: 0 13px;
          border: 1px solid transparent;
          border-radius: 10px;
          background: #f4f7fb;
          color: #36516f;
          font-weight: 850;
          cursor: pointer;
          white-space: nowrap;
        }

        .fileSectionNav button:hover {
          border-color: #bdd6f1;
          background: #edf6ff;
          color: #0b60bd;
        }

        .fileSectionNav button.active {
          color: #ffffff;
          background: linear-gradient(135deg, #0b315b, #146db4);
          border-color: transparent;
          box-shadow: 0 8px 18px rgba(14, 77, 132, 0.2);
        }

        .fileOpsOverlay {
          position: fixed;
          inset: 0;
          z-index: 10000;
          display: flex;
          justify-content: flex-end;
          background: rgba(5, 22, 42, 0.62);
          backdrop-filter: blur(6px);
        }

        .fileOpsPanel {
          width: min(620px, 96vw);
          height: 100%;
          display: flex;
          flex-direction: column;
          background: #f7f9fc;
          box-shadow: -20px 0 55px rgba(0, 0, 0, 0.25);
        }

        .fileOpsPanel > header {
          display: flex;
          justify-content: space-between;
          gap: 15px;
          padding: max(23px, env(safe-area-inset-top)) 23px 23px;
          flex-shrink: 0;
          background: linear-gradient(135deg, #082442, #0d5792);
          color: #fff;
        }

        .fileOpsPanel > header span {
          color: #ffab32;
          font-size: 10px;
          font-weight: 900;
          letter-spacing: 0.12em;
        }

        .fileOpsPanel > header h3 {
          margin: 6px 0 0;
          font-size: 24px;
        }

        .fileOpsPanel > header button {
          width: 38px;
          height: 38px;
          border: 1px solid rgba(255, 255, 255, 0.25);
          border-radius: 11px;
          background: rgba(255, 255, 255, 0.1);
          color: #fff;
          font-size: 24px;
          cursor: pointer;
        }

        .fileOpsBody {
          flex: 1;
          overflow-y: auto;
          padding: 22px;
        }

        .fileOpsBody > label {
          display: grid;
          gap: 6px;
          margin-bottom: 15px;
        }

        .fileOpsBody > label > span,
        .scheduleChoices > span {
          color: #50667f;
          font-size: 11px;
          font-weight: 850;
        }

        .fileOpsBody input,
        .fileOpsBody select,
        .fileOpsBody textarea {
          width: 100%;
          box-sizing: border-box;
          border: 1px solid #ccd9e8;
          border-radius: 11px;
          padding: 11px 12px;
          background: #fff;
          color: #143759;
          font: inherit;
        }

        .proInfo {
          margin-bottom: 16px;
          padding: 13px 14px;
          border: 1px solid #cfe0f2;
          border-radius: 13px;
          background: #edf6ff;
        }

        .proInfo strong {
          color: #0c548e;
        }

        .proInfo p {
          margin: 5px 0 0;
          color: #58718a;
          font-size: 12px;
          line-height: 1.5;
        }

        .whatsappInfo {
          background: #eefaf4;
          border-color: #c4e7d3;
        }

        .whatsappInfo strong {
          color: #157148;
        }

        .dangerInfo {
          background: #fff3f3;
          border-color: #efcaca;
        }

        .dangerInfo strong {
          color: #a52c2c;
        }

        .paymentInfo {
          background: #ecfdf5;
          border-color: #a7f3d0;
        }

        .paymentInfo strong {
          color: #087443;
        }

        .paymentSummaryGrid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 9px;
          margin-bottom: 17px;
        }

        .paymentSummaryGrid > div {
          min-width: 0;
          padding: 12px;
          border: 1px solid #d9e5ef;
          border-radius: 12px;
          background: #ffffff;
        }

        .paymentSummaryGrid span,
        .paymentSummaryGrid strong {
          display: block;
        }
        .paymentSummaryGrid span {
          color: #718197;
          font-size: 10px;
          font-weight: 800;
        }
        .paymentSummaryGrid strong {
          margin-top: 5px;
          color: #12385e;
          font-size: 14px;
          overflow-wrap: anywhere;
        }

        .scheduleChoices {
          display: grid;
          gap: 8px;
          margin-bottom: 16px;
        }

        .scheduleChoices label {
          display: grid;
          grid-template-columns: auto 1fr auto;
          gap: 10px;
          align-items: center;
          padding: 10px 12px;
          border: 1px solid #d7e2ed;
          border-radius: 10px;
          background: #fff;
        }

        .scheduleChoices label input {
          width: 17px;
          height: 17px;
        }

        .scheduleChoices label span {
          color: #60758b;
          font-size: 11px;
        }

        .fileOpsResult[data-error="true"] {
          color: #991b1b;
          background: #fff1f2;
          border-color: #fecaca;
        }

        .fileOpsResult {
          padding: 12px;
          border: 1px solid #c8e3d3;
          border-radius: 11px;
          background: #edf9f2;
          color: #17643d;
          font-size: 12px;
          font-weight: 800;
        }

        .fileOpsPanel > footer {
          display: flex;
          justify-content: flex-end;
          gap: 9px;
          padding: 15px 18px max(15px, env(safe-area-inset-bottom));
          flex-shrink: 0;
          border-top: 1px solid #d9e3ed;
          background: #fff;
        }

        .fileOpsPanel > footer button {
          border: 0;
          border-radius: 10px;
          padding: 10px 14px;
          font-weight: 900;
          cursor: pointer;
        }

        .fileOpsPanel > footer .ghost {
          border: 1px solid #cbd7e4;
          background: #fff;
          color: #294968;
        }

        .fileOpsPanel > footer .primary {
          background: #1268d6;
          color: #fff;
        }

        .fileOpsPanel > footer .green {
          background: #178b59;
        }

        .fileOpsPanel > footer .whatsapp {
          background: #1fa463;
        }

        .fileOpsPanel > footer .danger {
          background: #c63b3b;
        }

        .fileOpsPanel > footer .payment {
          background: #087443;
        }

        .deleteApprovalCheck {
          display: grid !important;
          grid-template-columns: 22px minmax(0, 1fr);
          align-items: start;
          gap: 10px !important;
          margin-top: 14px;
          padding: 13px;
          border: 1px solid #efc2c2;
          border-radius: 12px;
          background: #fff7f7;
          cursor: pointer;
        }

        .deleteApprovalCheck input {
          width: 19px;
          height: 19px;
          margin: 1px 0 0;
          accent-color: #c63b3b;
        }

        .deleteApprovalCheck span {
          color: #7d3333 !important;
          font-size: 11px !important;
          line-height: 1.5;
        }

        @media (max-width: 850px) {
          .fileCommandBar {
            align-items: stretch;
            flex-direction: column;
          }

          .fileCommandActions {
            justify-content: flex-start;
          }

          .fileCommandActions button {
            flex: 1 1 calc(50% - 8px);
            min-height: 45px;
          }

          .fileSectionNav {
            top: 62px;
            margin-left: -2px;
            margin-right: -2px;
          }

          .paymentSummaryGrid {
            grid-template-columns: 1fr;
          }

          .fileOpsPanel {
            width: 100%;
          }
        }

        .fileCommandActions button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
        }
        .fileCommandActions button svg {
          flex: 0 0 auto;
        }
        @media print {
          .fileCommandBar,
          .fileSectionNav,
          .fileOpsOverlay {
            display: none !important;
          }
          body {
            background: #fff !important;
          }
        }
      `}</style>
    </>
  );
}

