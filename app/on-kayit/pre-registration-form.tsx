"use client";

import {mediaKeys,notice,type Choices} from "@/app/components/media";
import { createPortal } from "react-dom";
import { normalizeCourseType, publicPackageMatches } from "@/lib/registrations/course-type";
import {
  type ReactNode,
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type Branch = {
  id: string;
  name: string;
};

type Group = {
  id: string;
  branch_id: string;
  level_id: string | null;
  name: string;
  capacity: number;
  course_type: string;
  description: string | null;
  sort_order: number;
};

type Schedule = {
  id: string;
  group_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
};

type Package = {
  course_type?: string | null;
  id: string;
  name: string;
  lesson_count: number;
  price: number;
};

type Level = {
  id: string;
  name: string;
  sort_order: number;
};

type ExtraField = {
  id:string; section_key:string; label:string; field_type:string; placeholder?:string; help_text?:string;
  options?:{label:string}[]; is_system:boolean; is_visible:boolean; is_required:boolean;
  applies_to:string; sort_order:number;
};
type Options = {
  formFields?:ExtraField[];
  branches: Branch[];
  groups: Group[];
  schedules: Schedule[];
  packages: Package[];
  levels: Level[];
};

type RegistrationFor =
  | "child"
  | "adult";

const days = [
  "Pazar",
  "Pazartesi",
  "Salı",
  "Çarşamba",
  "Perşembe",
  "Cuma",
  "Cumartesi",
];

function weeklyOrder(a: Schedule, b: Schedule) {
  return (a.weekday + 6) % 7 - (b.weekday + 6) % 7 ||
    a.start_time.localeCompare(b.start_time);
}

function packageLabel(item: Package, team: boolean) {
  const count = item.lesson_count;
  const base = item.name.trim().replace(/\s*\b\d+\s+ders\s*$/i, "").trim();
  const label = team && /^çocuk$/i.test(base) ? "Takım / Altyapı (Çocuk)" : base;
  const amount = Number(item.price);
  return [label, count + " ders", amount > 0 ? amount.toLocaleString("tr-TR") + " TL" : ""]
    .filter(Boolean).join(" · ");
}


function SymbolIcon({d}:{d:string}) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>;
}

export default function PreRegistrationForm({
  initialOptions,
  schoolLogo,
  preferredBranchName,
  preferredCourseType,
}: {
  initialOptions?: Options|null;
  schoolLogo: ReactNode;
  preferredBranchName?: string;
  preferredCourseType?: string;
}) {
  const [status, setStatus] =
    useState<
      "idle" |
      "sending" |
      "success" |
      "error"
    >("idle");

  const [message, setMessage] =
    useState("");

  const [options, setOptions] =
    useState<Options>(initialOptions ?? {
      branches: [],
      groups: [],
      schedules: [],
      packages: [],
      levels: [],
    });

  const [loading, setLoading] = useState(!initialOptions);
  const initialBranch=initialOptions?.branches.find(b=>b.name===preferredBranchName && options.groups.some(g=>g.branch_id===b.id));
  const initialCourse=preferredCourseType && initialOptions?.groups.some(g=>g.course_type===preferredCourseType && (!initialBranch||g.branch_id===initialBranch.id)) ? preferredCourseType : "";

  const [
    otherApplicant,
    setRegistrationFor,
  ] =
    useState<RegistrationFor>(
      "child"
    );

  const [courseType, setCourseType] = useState(initialCourse);

  const [birthDate, setBirthDate] = useState("");
  const kind = normalizeCourseType(courseType);
  const today = new Date();
  const adultCutoff = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
  const minor = birthDate && new Date(birthDate + "T00:00:00") > adultCutoff;
  const registrationFor = kind === "child" || minor ? "child" : kind === "adult" ? "adult" : otherApplicant;
  const [issue, setIssue] = useState<{ control: HTMLElement; host: HTMLElement; text: string } | null>(null);

  useEffect(() => {
    if (!issue) return;
    issue.control.setAttribute("aria-invalid", "true");
    issue.control.setAttribute("aria-describedby", "pre-field-warning");
    issue.host.scrollIntoView({ block: "center" });
    issue.control.focus({ preventScroll: true });
    return () => {
      issue.control.removeAttribute("aria-invalid");
      issue.control.removeAttribute("aria-describedby");
    };
  }, [issue]);

  const [identityVersion,resetIdentity]=useState(0);
  const [media,setMedia]=useState<Choices>({});
  const [stage,setStage]=useState(1);
  const [review,setReview]=useState<string[]>([]);
  const titles=["Program","Katılımcı","Beyanlar","Son kontrol"];
  const [receipt,setReceipt]=useState({ref:"",method:""});
  const born=new Date(birthDate+"T00:00:00");
  const age=today.getFullYear()-born.getFullYear()-Number(new Date(today.getFullYear(),born.getMonth(),born.getDate())>today);
  // Store only navigation metadata. Participant and consent details stay in React.
  const flow = useRef("");
  useEffect(() => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
    flow.current = id;
    history.replaceState({ ...history.state, sprintFlow: id, sprintStage: 1 }, "");
    return () => { flow.current = ""; };
  }, []);

  useEffect(() => {
    function onHistory(event: PopStateEvent) {
      const entry = event.state;
      if (entry?.sprintFlow !== flow.current || status === "success") return;
      const target = entry.sprintStage;
      if (!Number.isInteger(target) || target < 1 || target > 4) return;
      if (status === "sending") return;
      const form = document.getElementById("preSteps")?.closest("form");
      if (target === stage && issue) return;
      if (form) void navigate(form, target, true);
    }
    window.addEventListener("popstate", onHistory);
    return () => window.removeEventListener("popstate", onHistory);
  });

  function go(n:number, fromHistory=false){
    if (!fromHistory && flow.current && history.state?.sprintFlow === flow.current) {
      const current = history.state.sprintStage;
      if (n < current) {
        history.go(n - current);
        return;
      }
      for (let k = current + 1; k <= n; k++) {
        history.pushState({ sprintFlow: flow.current, sprintStage: k }, "");
      }
    }
    setIssue(null);
    setStatus("idle");
    setMessage("");
    setStage(n);
    requestAnimationFrame(()=>document.getElementById("preSteps")?.focus());
  }
  function warn(control: HTMLElement, text: string) {
    const step=control.closest<HTMLElement>("[data-stage]");
    if(step) {
      const n = Number(step.dataset.stage);
      if (history.state?.sprintFlow === flow.current && history.state.sprintStage > n) {
        history.go(n - history.state.sprintStage);
      }
      setStage(n);
    }
    const host = control.closest<HTMLElement>("label") || control;
    setIssue({ control, host, text });
    setStatus("idle");
    setMessage("");
  }

  const [branchId, setBranchId] = useState(initialBranch?.id || "");

  const preferredBranchId = options.branches.find(
    (branch) => branch.name === preferredBranchName &&
      options.groups.some((group) => group.branch_id === branch.id)
  )?.id ?? "";

  const [groupId, setGroupId] =
    useState("");

  const [selectedDays, setSelectedDays] = useState<number[]>([]);

  useEffect(() => {
    if(initialOptions)return;
    fetch(
      "/api/public-registration-options",
      {
        cache: "no-store",
      }
    )
      .then((response) =>
        response.json()
      )
      .then((data) => {
        if (data.error) {
          throw new Error(
            data.error
          );
        }

        const loadedOptions: Options = data;
        setOptions(loadedOptions);
        const preferredBranch = loadedOptions.branches.find(
          (branch) => branch.name === preferredBranchName &&
            loadedOptions.groups.some((group) => group.branch_id === branch.id)
        );
        if (preferredBranch) setBranchId(preferredBranch.id);
        const courseIsAvailable = loadedOptions.groups.some((group) =>
          group.course_type === preferredCourseType &&
          (!preferredBranch || group.branch_id === preferredBranch.id)
        );
        if (preferredCourseType && courseIsAvailable) {
          setCourseType(preferredCourseType);
        }
      })
      .catch(() => {
        setMessage(
          "Grup ve saat seçenekleri yüklenemedi. Lütfen daha sonra tekrar deneyin."
        );
      })
      .finally(() =>
        setLoading(false)
      );
  }, [initialOptions, preferredBranchName, preferredCourseType]);

  const courseTypes =
    useMemo(
      () =>
        Array.from(
          new Set(
            options.groups.map(
              (group) =>
                group.course_type
            )
          )
        ),
      [options.groups]
    );

  const availableBranches =
    useMemo(
      () =>
        options.branches.filter(
          (branch) =>
            options.groups.some(
              (group) =>
                group.branch_id ===
                  branch.id &&
                (!courseType ||
                  group.course_type ===
                    courseType)
            )
        ),
      [
        options,
        courseType,
      ]
    );

  const availableGroups =
    useMemo(
      () =>
        options.groups.filter(
          (group) =>
            (!courseType ||
              group.course_type ===
                courseType) &&
            (!branchId ||
              group.branch_id ===
                branchId)
        ),
      [
        options,
        courseType,
        branchId,
      ]
    );

  const selectedGroup =
    options.groups.find(
      (group) =>
        group.id === groupId
    );

  const [reviewPackageId, setReviewPackageId] = useState("");
  const packageCourse = selectedGroup?.course_type || courseType;
  const availablePackages = options.packages.filter(item => publicPackageMatches(item, packageCourse));

  const reviewPackage = availablePackages.find(item => item.id === reviewPackageId);
  const selectedSchedules =
    options.schedules.filter(
      (schedule) =>
        schedule.group_id ===
        groupId
    ).sort(weeklyOrder);

  useEffect(() => {
    setSelectedDays(Array.from(new Set(options.schedules.filter((s) => s.group_id === groupId).map((s) => s.weekday))));
  }, [groupId, options.schedules]);

  const chosenSchedules = selectedSchedules.filter((s) => selectedDays.includes(s.weekday));

  const selectedLevel =
    selectedGroup?.level_id
      ? options.levels.find(
          (level) =>
            level.id ===
            selectedGroup.level_id
        )
      : null;

  function groupLabel(
    group: Group
  ) {
    const schedules =
      options.schedules.filter(
        (schedule) =>
          schedule.group_id ===
          group.id
      ).sort(weeklyOrder);

    const dayText =
      Array.from(
        new Set(
          schedules.map(
            (schedule) =>
              days[
                schedule.weekday
              ]
          )
        )
      ).join(" – ");

    const time =
      schedules[0]
        ? `${schedules[0].start_time.slice(
            0,
            5
          )}–${schedules[0].end_time.slice(
            0,
            5
          )}`
        : "Saat tanımlanmadı";

    return `${group.name} · ${dayText} · ${time}`;
  }

  const extra = (options.formFields || []).filter(f => !f.is_system && f.is_visible &&
    (f.applies_to==="all" || f.applies_to===registrationFor)).sort((a,b)=>a.sort_order-b.sort_order);
  const stepFor = (f:ExtraField) => f.section_key==="course" ? 1 :
    ["participant","communication"].includes(f.section_key) ? 2 : 3;
  function extraSection(step:number){
    const fields=extra.filter(f=>stepFor(f)===step);
    if(!fields.length)return null;
    return <section className="formSection">{fields.map(f=>{
      const name="custom_"+f.id, type=f.field_type;
      const props={name,required:f.is_required,placeholder:f.placeholder||undefined};
      const choices=Array.isArray(f.options)?f.options:[];
      const title=f.label+(f.is_required && type!=="info"?" *":"");
      return <div key={name} style={{overflowWrap:"anywhere"}}>
        {type==="info"? <strong>{title}</strong> :
          type==="multiselect"||type==="radio"? <fieldset style={{minWidth:0,border:0,padding:0}}>
            <legend>{title}</legend>{choices.map((o,i)=><label key={i} style={{display:"flex",alignItems:"center",gap:8}}>
              <input style={{width:20,height:20}} type={type==="radio"?"radio":"checkbox"} name={name} value={o.label} required={type==="radio"&&f.is_required}/>{o.label}
            </label>)}</fieldset> :
          <label className="fullWidth">{title}
          {type==="textarea"?<textarea {...props} maxLength={4000}/>:
          type==="select"?<select {...props}><option value="">{f.placeholder||"Seçiniz"}</option>{choices.map((o,i)=><option key={i} value={o.label}>{o.label}</option>)}</select>:
          <input {...props} type={type==="phone"?"tel":type} style={type==="checkbox"?{width:22,height:22}:undefined} maxLength={4000}/>}
          </label>}
        {f.help_text && <small>{f.help_text}</small>}
      </div>
    })}</section>
  }

  async function handleSubmit(
    event:
      FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    return navigate(event.currentTarget,stage+1);
  }
  async function navigate(formElement:HTMLFormElement,target:number,fromHistory=false){
    if(status==="sending")return;
    if(target<=stage){go(target,fromHistory);return;}
    if(loading || !options.groups.length) return;
    const answers=new FormData(formElement);
    const customResponses=extra.filter(f=>f.field_type!=="info").map(f=>{
      const name="custom_"+f.id;
      return {field_id:f.id,value:f.field_type==="checkbox"?answers.has(name):
        f.field_type==="multiselect"?answers.getAll(name):String(answers.get(name)??"").trim()};
    });
    for(const f of extra){
      if(stepFor(f)>=target || !f.is_required || f.field_type==="info") continue;
      const value=customResponses.find(r=>r.field_id===f.id)?.value;
      if(!value || (Array.isArray(value)&&!value.length)){
        const control=formElement.querySelector<HTMLInputElement>('[name="custom_'+f.id+'"]');
        if(control){warn(control,f.label+" alanını doldurun.");return;}
      }
    }
    const invalid = Array.from(formElement.querySelectorAll<HTMLInputElement>("input:invalid, select:invalid, textarea:invalid")).find(el=>Number(el.closest<HTMLElement>("[data-stage]")?.dataset.stage||0)<target);
    if (invalid) {
      const message = invalid.validity.valueMissing
        ? (invalid.type === "checkbox" ? "Devam etmek için bu alanı onaylayın." : "Bu bilgiyi girmeniz veya seçmeniz gerekiyor.")
        : (invalid.name === "phone" ? "Telefon numaranızı 05XXXXXXXXX veya +905XXXXXXXXX biçiminde girin." : invalid.validationMessage);
      warn(invalid, message);
      return;
    }
    setIssue(null);
    if (selectedSchedules.length && selectedDays.length < Math.min(2, new Set(selectedSchedules.map((s) => s.weekday)).size)) {
      warn(formElement.querySelector<HTMLInputElement>(".scheduleChoice input")!, "Lütfen en az iki ders günü seçin.");
      return;
    }
    if(target<=4){
      if(target===4){
        const info=new FormData(formElement);
        const contact=formElement.querySelector<HTMLInputElement>('input[name="contactRequest"]:checked');
        setReview([String(info.get("firstName"))+" "+String(info.get("lastName")),birthDate.split("-").reverse().join("."),String(info.get("guardianName")||""),String(info.get("phone")||"").replace(/\D/g,"").replace(/^(.{2}).*(.{2})$/, "$1•• ••• •• $2"),contact?.closest("label")?.textContent?.trim()||"",String(info.get("swimmingLevel")||"")]);
      }
      go(target,fromHistory);return;
    }
    setStatus("sending");
    setMessage("");

    const payload =
      Object.fromEntries(
        Array.from(answers.entries()).filter(([key])=>!key.startsWith("custom_"))
      );

    try {
      if (typeof payload.phone === "string") {
        payload.phone = payload.phone.replace(/[\s().-]/g, "");
      }
      const response =
        await fetch(
          "/api/pre-registrations",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({ ...payload, customResponses, displayedPrice: reviewPackage?.price }),
          }
        );

      const result =
        await response.json();

      if (!response.ok && typeof result.field === "string") {
        const control = result.field === "preferredDays"
          ? formElement.querySelector<HTMLElement>(".scheduleChoice input")
          : Array.from(formElement.elements).find(el => el.getAttribute("name") === result.field);
        if (control instanceof HTMLElement) {
          warn(control, result.error);
          return;
        }
      }
      if (!response.ok) {
        throw new Error(
          result.error ||
            "Kayıt oluşturulamadı."
        );
      }
      setReceipt({ref:result.studentNumber || (result.studentId ? "SPR-"+new Date(result.acceptedAt || Date.now()).toLocaleDateString("tr-TR",{year:"numeric",timeZone:"Europe/Istanbul"})+"-"+String(result.studentId).replace(/-/g,"").slice(0,10).toUpperCase() : ""), method:String(payload.contactRequest)});
      setMedia({});setStage(1);setReview([]);setSelectedDays([]);
      setStatus("success");

      setMessage(
        "Ön kaydınız başarıyla alınmıştır. Kayıt ekibimiz en kısa sürede sizinle iletişime geçecektir."
      );

      formElement.reset();
      setReviewPackageId("");

      setRegistrationFor(
        "child"
      );

      setBirthDate("");
      setCourseType("");
      setBranchId(preferredBranchId);
      setGroupId(""); setReviewPackageId("");
    } catch (error) {
      setStatus("error");

      setMessage(
        error instanceof Error
          ? error.message
          : "Bir hata oluştu."
      );
    }
  }

  if (status === "success") {
    return createPortal(
      <div className="sprintWelcome" role="dialog" aria-modal="true" aria-labelledby="sprintWelcomeTitle">
        <style>{`
          .sprintWelcome{position:fixed;inset:0;overflow:auto;overscroll-behavior:contain;z-index:100000;background:linear-gradient(150deg,#e0efff,#f6f9fe 55%,#d9f3f4);color:#102951;display:flex;padding:24px 14px;box-sizing:border-box}
          .sprintWelcome article{margin:auto;width:min(100%,520px);background:white;border-radius:26px;overflow:hidden;box-shadow:0 18px 55px #0c326320;text-align:center}
          .sprintWelcome article{font-family:system-ui,sans-serif;padding-bottom:22px}
          .sprintWelcome .pool{background:linear-gradient(white,transparent 20%),url(/sprint-indoor.svg) center/cover;aspect-ratio:896/390;position:relative}
          .sprintWelcome .mark{display:block;margin:-26px auto 9px;position:relative;border:5px solid white;border-radius:50%;box-shadow:0 5px 12px #00695740;background:linear-gradient(150deg,#00cbb6,#007259);width:68px;height:68px;box-sizing:border-box}
          .sprintWelcome .accepted{font-size:15px;letter-spacing:2px;font-weight:800;color:#00795f}
          @keyframes sprintAccepted{0%,100%{opacity:1}50%{opacity:.35}}
          @media(prefers-reduced-motion:no-preference){.sprintWelcome .accepted,.sprintWelcome .mark{animation:sprintAccepted 1.65s ease-in-out 3}}
          .sprintWelcome h1{font:800 clamp(22px,7vw,34px)/1.15 system-ui;color:#092350;margin:10px 0;letter-spacing:-.6px}
          .sprintWelcome p{font:400 16px/1.45 system-ui;color:#374963;margin:10px 0 18px}
          .sprintWelcome .next{background:#eaf8ff;border-radius:18px;padding:16px;text-align:left;margin-bottom:18px}
          .sprintWelcome .step{display:flex;gap:12px;align-items:center;margin-top:14px;font-size:15px;line-height:1.4;color:#263d57}
          .sprintWelcome .step svg{width:24px;flex:none;background:#cef1ff;padding:9px;border-radius:50%;box-sizing:content-box}
          .sprintWelcome button{background:white;color:#082451;min-height:48px;border:2px solid #103460;border-radius:13px;font:700 16px system-ui;width:100%;cursor:pointer}
        `}</style>
        <article>
          <header className="swimHead">{schoolLogo}<a href="/login">SprintOS</a></header>
          <div className="pool" aria-hidden="true">
            <svg viewBox="0 0 520 36" preserveAspectRatio="none" style={{position:"absolute",bottom:-1,left:0,width:"100%",height:36}}>
              <path d="M0 7 Q120 54 265 15 T520 12 V36 H0Z" fill="#5bd8df"/>
              <path d="M0 14 Q120 56 270 22 T520 19 V36 H0Z" fill="white"/>
            </svg>
          </div>
          <svg aria-hidden="true" className="mark" viewBox="0 0 48 48"><path d="M12 24l8 8 16-17" fill="none" stroke="white" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          <div style={{paddingInline:16}}>
            <h1 id="sprintWelcomeTitle" tabIndex={-1} ref={el=>{if(el) el.focus({preventScroll:true})}}>Ön kaydınız alındı!</h1>
            {receipt.ref && <div className="swimRef">Başvuru no <b>{receipt.ref}</b></div>}
            <p>Ekibimiz kontenjanı kontrol edecek. {receipt.method==="call_me"?"Aranma talebiniz kaydedildi.":receipt.method==="whatsapp_info"?"WhatsApp’tan bilgi talebiniz kaydedildi.":"İletişim tercihiniz kaydedildi."}</p>

            <div className="next">
              <strong style={{fontSize:21}}>Sırada ne var?</strong>
              <div className="step"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="#096abe" strokeWidth="2"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6M17 2v6M3 10h18M8 15l3 3 5-5"/></svg>Grup ve ders saatinizi birlikte teyit edeceğiz.</div>
              <div className="step"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="#096abe" strokeWidth="2"><path d="M3 6q0-3 3-3h12q3 0 3 3v9q0 3-3 3H9l-6 4zM7 9h10M7 13h7"/></svg>Ders tarihleri ve kesin kayıt adımları hakkında sizi bilgilendireceğiz.</div>
            </div>
            <div className="swimPanel"><b>SprintOS</b><br/>Kesin kayıttan sonra derslerinizi buradan takip edebilirsiniz.</div>
            <a className="swimCta" href="/login">SprintOS’a git →</a>
            <a href="https://sprintyuzmekursu.com/">Ana sayfaya dön</a>
            <button type="button" onClick={()=>window.location.reload()}>＋ Yeni ön kayıt oluştur</button>

          </div>
        </article>
      </div>, document.body
    );
  }

  return (
    <form
      className="registrationForm"
      noValidate
      onChangeCapture={e => {
        if(e.target instanceof HTMLInputElement && ["firstName","lastName","guardianName","birthDate","phone","applicantChoice"].includes(e.target.name)){
          resetIdentity(n=>n+1);setMedia({});
        } if (issue) setIssue(null); }}
      onSubmit={handleSubmit}
    >
      <div id="preSteps" tabIndex={-1} aria-label="Ön kayıt adımları">
        <div aria-live="polite"><strong>{titles[stage-1]}</strong><span>Adım {stage} / 4</span></div>
        <ol>{titles.map((t,i)=><li key={t} aria-current={stage===i+1?"step":undefined} className={i<stage?"reached":""}><button type="button" aria-current={stage===i+1?"step":undefined} disabled={status==="sending"} onClick={e=>{if(e.currentTarget.form)void navigate(e.currentTarget.form,i+1)}}>{t}</button></li>)}</ol>
      </div>
      <h1 className="swimTitle">{["Ön Kayıt Formu","Katılımcı bilgileri","Beyanlar","Son kontrol"][stage-1]}</h1>
      <input
        className="hiddenField"
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
      />

<div data-stage="1" hidden={stage!==1}>
      <section className="formSection">

        {loading ? (
          <div className="optionsLoading">
            Grup seçenekleri yükleniyor…
          </div>
        ) : !options.groups.length ? (
          <p className="formMessage error" role="alert">
            {message || "Şu anda başvuruya açık grup bulunmuyor."}
          </p>
        ) : (
          <div className="formGrid">
            <label>
              Kurs türü

              <select
                name="courseType"
                required
                value={courseType}
                onChange={(event) => {
                  setCourseType(
                    event.target.value
                  );

                  const nextCourseType = event.target.value;
                  if (!options.groups.some(
                    (group) => group.branch_id === branchId && group.course_type === nextCourseType
                  )) {
                    setBranchId("");
                  }
                  setGroupId(""); setReviewPackageId("");
                }}
              >
                <option
                  value=""
                  disabled
                >
                  Seçiniz
                </option>

                {courseTypes.map(
                  (type) => (
                    <option
                      key={type}
                      value={type}
                    >
                      {type}
                    </option>
                  )
                )}
              </select>
            </label>

            <fieldset className="swimPools">
              <legend>Havuz seçin</legend>
              <small>{preferredBranchId ? "Önerilen havuzu değiştirebilirsiniz." : "Ders almak istediğiniz havuzu seçin."}</small>
              {options.branches.filter(b=>options.groups.some(g=>g.branch_id===b.id)).sort((a,b)=>Number(b.id===preferredBranchId)-Number(a.id===preferredBranchId)).map(branch=>{
                const changeCourse=!availableBranches.some(b=>b.id===branch.id);
                return <div className="swimPool" key={branch.id}>
                  <label>
                    <span><b>{branch.name}</b>{branch.id===preferredBranchId && <em>Önerilen</em>}
                      {changeCourse && <small>Bu havuz için yeniden kurs seçin.</small>}
                    </span>
                    <input required type="radio" name="branchId" value={branch.id} checked={branchId===branch.id} onChange={()=>{
                      if(changeCourse) setCourseType("");
                      setBranchId(branch.id);setGroupId("");setReviewPackageId("");
                    }}/>
                  </label>
                </div>
              })}
            </fieldset>

            <label className="wideGroupSelect">
              Grup ve saat

              <select
                name="groupId"
                required
                disabled={!courseType || !branchId}
                value={groupId}
                onChange={(event) =>
                  setGroupId(
                    event.target.value
                  )
                }
              >
                <option
                  value=""
                  disabled
                >
                  Grup seçin
                </option>

                {availableGroups.map(
                  (group) => (
                    <option
                      value={
                        group.id
                      }
                      key={
                        group.id
                      }
                    >
                      {groupLabel(
                        group
                      )}
                    </option>
                  )
                )}
              </select>
            </label>

          </div>
        )}

        {selectedGroup ? (
          <div className="selectedGroupCard">
            <div>
              <span>
                SEÇİLEN GRUP
              </span>

              <strong>
                {selectedGroup.name}
              </strong>

              <small>
                {
                  options.branches.find(
                    (branch) =>
                      branch.id ===
                      selectedGroup.branch_id
                  )?.name
                }{" "}
                ·{" "}
                {
                  selectedGroup.course_type
                }
              </small>
            </div>

            <div className="scheduleChoiceHeading">
              <div><b>Ders günleri</b></div>
              <span>{selectedDays.length} gün seçildi</span>
            </div>
            <div className="selectedSchedule">
              {selectedSchedules.map((schedule) => (
                <label key={schedule.id} className={`scheduleChoice${selectedDays.includes(schedule.weekday) ? " isSelected" : ""}`}>
                  <input type="checkbox" checked={selectedDays.includes(schedule.weekday)}
                    onChange={(event) => setSelectedDays((current) => event.target.checked
                      ? [...current, schedule.weekday] : current.filter((day) => day !== schedule.weekday))} />
                  <span className="scheduleChoiceCopy"><b>{days[schedule.weekday]}</b>
                    <time>{schedule.start_time.slice(0, 5)}–{schedule.end_time.slice(0, 5)}</time>
                  </span>
                </label>
              ))}
            </div>

            <div className="selectedMeta">
              <span>
                Kontenjan:{" "}
                <b>
                  {
                    selectedGroup.capacity
                  }{" "}
                  kişi
                </b>
              </span>

              <span>
                Seviye:{" "}
                <b>
                  {selectedLevel?.name ||
                    "Tüm seviyeler"}
                </b>
              </span>
            </div>

            {selectedGroup.description ? (
              <p>
                {
                  selectedGroup.description
                }
              </p>
            ) : null}

            <input
              type="hidden"
              name="branchName"
              value={
                options.branches.find(
                  (branch) =>
                    branch.id ===
                    selectedGroup.branch_id
                )?.name || ""
              }
            />

            <input
              type="hidden"
              name="preferredDays"
              value={chosenSchedules
                .map(
                  (schedule) =>
                    days[
                      schedule.weekday
                    ]
                )
                .join(" - ")}
            />

            <input
              type="hidden"
              name="preferredTime"
              value={chosenSchedules.map((s) => `${days[s.weekday]} ${s.start_time.slice(0, 5)}–${s.end_time.slice(0, 5)}`).join(" / ")}
            />
          </div>
        ) : null}
        {selectedGroup && <>
          <div className="formGrid">            <label>
              Yüzme seviyesi

              <select
                name="swimmingLevel"
                defaultValue=""
              >
                <option value="">
                  Seçiniz
                </option>

                {options.levels.map(
                  (level) => (
                    <option
                      key={
                        level.id
                      }
                    >
                      {level.name}
                    </option>
                  )
                )}

                <option>
                  Bilmiyorum
                </option>
              </select>
            </label></div>
          <fieldset className="swimPacks">
            <legend>Paket seçin</legend>
            {!availablePackages.length && <label>Paket tercihi<select name="packageId" required><option value="">Uygun paket bulunamadı</option></select></label>}
            {availablePackages.map(item=>{
              const price=Number(item.price),count=Number(item.lesson_count);
              return <label key={item.id}>
                <input type="radio" name="packageId" required checked={reviewPackageId===item.id} value={item.id} onChange={()=>setReviewPackageId(item.id)}/>
                <b>{count} ders</b>
                {(kind==="team" || availablePackages.filter(p=>p.lesson_count===item.lesson_count).length>1) && <small>{packageLabel(item,kind==="team").split(" · ")[0]}</small>}
                {price>0 && <><strong>{price.toLocaleString("tr-TR")} TL</strong>
                {count>0 && <small>{(price/count).toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2})} TL / ders</small>}</>}
              </label>
            })}
          </fieldset>
          {(kind==="child"||kind==="adult") && <div className="swimGift"><SymbolIcon d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C-3 8 7-5 12 8C27 8 17-5 12 8"/>SPRİNT bonesi hediye</div>}
        </>}
        {!loading &&
        !options.groups.length ? (
          <div className="noGroupWarning">
            Şu anda ön kayda açık grup
            bulunmuyor. Kayıt ekibimizle
            iletişime geçebilirsiniz.
          </div>
        ) : null}
      </section>

{extraSection(1)}
</div>
<div data-stage="2" hidden={stage!==2}>
      <button type="button" className="swimEdit" aria-label="Programı düzenle" onClick={()=>go(1)}>{courseType} · {reviewPackage?.lesson_count} ders <span>✎</span></button>
      <section className="formSection">
        <h3>{registrationFor==="child"?"Çocuk bilgileri":"Kursiyer bilgileri"}</h3>

        <input type="hidden" name="registrationFor" value={registrationFor} />
        {courseType && kind !== "child" && kind !== "adult" && !minor && <div className="registrationType">
          <label
            className={
              registrationFor ===
              "child"
                ? "selected"
                : ""
            }
          >
            <input
              type="radio"
              name="applicantChoice"
              value="child"
              checked={
                registrationFor ===
                "child"
              }
              onChange={() =>
                setRegistrationFor(
                  "child"
                )
              }
            />

            <strong>
              Çocuğum için
            </strong>

            <span>
              Çocuk grubu veya 14–17 yaş için yetişkin grubu seçebilirsiniz.
            </span>
          </label>

          <label
            className={
              registrationFor ===
              "adult"
                ? "selected"
                : ""
            }
          >
            <input
              type="radio"
              name="applicantChoice"
              value="adult"
              checked={
                registrationFor ===
                "adult"
              }
              onChange={() =>
                setRegistrationFor(
                  "adult"
                )
              }
            />

            <strong>
              Kendim için
            </strong>

            <span>
              Yetişkin grubunda kendi adınıza başvuru.
            </span>
          </label>
        </div>}

        <div className="formGrid">
          <label>
            {registrationFor === "child" ? "Çocuğun adı" : "Adınız"}

            <input
              name="firstName"
              required
              maxLength={60}
              placeholder="Adı"
            />
          </label>

          <label>
            {registrationFor === "child" ? "Çocuğun soyadı" : "Soyadınız"}

            <input
              name="lastName"
              required
              maxLength={60}
              placeholder="Soyadı"
            />
          </label>

          <label>
            {registrationFor === "child" ? "Çocuğun doğum tarihi" : "Doğum tarihiniz"}

            <input
              name="birthDate"
              type="date"
              value={birthDate}
              onChange={event => setBirthDate(event.target.value)}
            />
            {birthDate && age>=0 && <em className="swimAge">{age} yaş</em>}
          </label>

          {registrationFor ===
            "child" && (
          <><h3>Veli bilgileri</h3><label>
              Veli adı soyadı

              <input
                name="guardianName"
                required
                maxLength={120}
                placeholder="Veli adı soyadı"
              />
          </label></>
          )}

          <label>
            {registrationFor === "child" ? "Veli telefonu" : "Telefonunuz"}

            <input
              name="phone"
              type="tel"
              required
              inputMode="tel"
              autoComplete="tel"
              placeholder="05xx xxx xx xx"
              maxLength={20}
              pattern="(?:\+90|0)?[ ]*5(?:[ ]*\d){9}"
              title="Telefon numarasını 05XXXXXXXXX veya +905XXXXXXXXX formatında giriniz."
            />
          </label>
        </div>
      </section>

      <section className="formSection">
        <h3>Nasıl iletişime geçelim?</h3>

        <div className="requestOptions">
          <label>
            <input
              type="radio"
              name="contactRequest"
              value="call_me"
              required
            />
            <SymbolIcon d="M4 3h5l2 5-3 2q2 4 6 6l2-3 5 2v5Q5 23 4 3Z"/>Beni arayın
          </label>

          <label>
            <input
              type="radio"
              name="contactRequest"
              value="whatsapp_info"
            />
            <SymbolIcon d="M4 16a9 9 0 1 1 4 4l-6 2zM8 8q2 6 8 8"/>WhatsApp’tan bilgi almak istiyorum

          </label>

          <label>
            <input
              type="radio"
              name="contactRequest"
              value="ready_to_start"
            />
            <SymbolIcon d="M3 5h18v16H3zM3 10h18M7 3v4m10-4v4"/>Kayıt sonrası doğrudan başlayacağım

          </label>

          <label>
            <input
              type="radio"
              name="contactRequest"
              value="need_information"
            />
            <SymbolIcon d="M12 3a9 9 0 1 0 .1 0M12 11v5m0-9v1"/>Karar vermeden önce bilgi almak istiyorum

          </label>
        </div>

      </section>
      <a className="swimGift" href="https://sprintyuzmekursu.com/gizlilik-politikasi/" target="_blank" rel="noreferrer"><SymbolIcon d="M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>Kişisel verilerin korunması</a>
{extraSection(2)}
</div>
<div data-stage="3" hidden={stage!==3}>
      <section className="formSection">
        <div className="formSectionTitle">
          

          <div>
            <strong>
              Ek bilgiler
            </strong>

            <span>
              Özel durum ve
              beklentilerinizi
              paylaşabilirsiniz
            </span>
          </div>
        </div>

        <label className="fullWidth">
          Açıklama / özel durum

          <textarea
            name="note"
            rows={4}
            maxLength={1000}
            placeholder="Su korkusu veya kayıtla ilgili eklemek istediğiniz not..."
          />
        </label>
      </section>

      <section className="formSection">
        <div className="formSectionTitle">
          

          <div>
            <strong>
              Sağlık beyanı
            </strong>

            <span>
              Yüzme eğitimine katılım açısından
              bilinmesi gereken bir durum varsa
              bizimle paylaşın
            </span>
          </div>
        </div>

        <label className="consent">
          <input
            type="checkbox"
            name="healthDeclaration"
            value="true"
            required
          />

          <span>
            Öğrenci / katılımcının yüzme eğitimine
            katılmasına engel teşkil eden, antrenörün
            bilmesi gereken veya güvenliği etkileyebilecek
            bir sağlık durumu varsa aşağıdaki alanda
            eksiksiz olarak belirteceğimi; aksi durumda
            yüzme eğitimine katılım açısından bilinen bir
            engel bulunmadığını beyan ediyorum.
          </span>
        </label>

        <label className="fullWidth">
          Sağlıkla ilgili açıklama
          <textarea
            name="healthNote"
            rows={3}
            maxLength={1000}
            placeholder="Varsa alerji, kronik rahatsızlık, özel gereksinim veya antrenörün bilmesi gereken durumu yazınız. Yoksa boş bırakabilirsiniz."
          />
        </label>
      </section>

      <section className="formSection">
        <div className="formSectionTitle">
          

          <div>
            <strong>
              Okul kuralları
            </strong>

            <span>
              Başvurunuzu tamamlamadan
              önce bilgilendirmeleri
              inceleyin
            </span>
          </div>
        </div>

        <details className="rulesDetails">
          <summary>
            Sprint Yüzme Okulu
            Kurallarını Görüntüle
          </summary>

          <div className="rulesContent">
            <p>
              <strong>1. Telafi dersi:</strong>{" "}
              Hastalık, tatil, izin, şehir dışı veya
              benzeri bireysel nedenlerle kaçırılan
              dersler için telafi dersi uygulanmaz.
              Telafi yalnızca tesis / havuz kaynaklı
              olarak dersin yapılamadığı durumlarda
              tanımlanır.
            </p>

            <p>
              <strong>2. Kayıt dondurma ve ders ekleme:</strong>{" "}
              Her kursiyer yönetici onayıyla bir kez, en fazla bir takvim ayı kayıt dondurabilir.
              Onaylı dondurma süresindeki ders hakları korunur.
              Bireysel devamsızlık nedeniyle ders aktarımı veya pakete ek ders tanımlaması yapılmaz.
            </p>

            <p>
              <strong>3. Ücret ve indirim:</strong>{" "}
              Başlanan veya planlanan kurs paketlerinde
              bireysel devamsızlıklara bağlı ücret
              indirimi, ders başına ücret düşümü veya
              geriye dönük indirim uygulanmaz.
            </p>

            <p>
              <strong>4. Grup ve saat düzeni:</strong>{" "}
              Eğitim kalitesi, seviye dengesi, tesis
              programı ve operasyon ihtiyacına göre
              grup, saat, kulvar veya antrenör planlaması
              Sprint Yüzme Okulu tarafından
              güncellenebilir.
            </p>

            <p>
              <strong>5. Sağlık ve güvenlik:</strong>{" "}
              Öğrenci / katılımcının antrenör tarafından
              bilinmesi gereken sağlık, alerji, özel
              gereksinim veya güvenliği etkileyebilecek
              durumları kayıt öncesinde bildirmek
              kursiyer / veli sorumluluğundadır.
            </p>

            <p>
              <strong>6. Ön kayıt:</strong>{" "}
              Bu formun gönderilmesi kesin kayıt,
              kesin kontenjan veya ödeme onayı anlamına
              gelmez. Kesin kayıt, kayıt ekibinin
              teyidiyle tamamlanır.
            </p>
          </div>
        </details>

        <label className="consent">
          <input
            type="checkbox"
            name="rulesAccepted"
            value="true"
            required
          />

          <span>
            Sprint Yüzme Okulu
            kurallarını okudum,
            anladım ve kabul ediyorum.
          </span>
        </label>
      </section>
      <section className="formSection">
        <h3>İletişim ve izinler</h3>
        <label className="consent">
          <input
            type="checkbox"
            name="whatsappPermission"
            value="true"
            required
          />

          <span>
            Kayıt süreci, ders programı ve kurs
            bilgilendirmelerinin bu formda belirttiğim
            telefon numarasına WhatsApp üzerinden
            gönderilmesini kabul ediyorum.
          </span>
        </label>
        <label className="consent" key={identityVersion}>
          <input type="checkbox" name="mediaAuthority" value="yes" checked={media.capture==="yes"} onChange={e=>{
            const next:Choices={};
            if(e.currentTarget.checked) for(const k of mediaKeys) next[k]="yes";
            setMedia(next);
          }}/>
          <span><b>Fotoğraf ve video izni · İsteğe bağlı</b><br/>Katılımcı veya yasal temsilcisi olarak fotoğraf ve video çekimine, SPRİNT’in web sitesinde, Instagram, Facebook, Google ve ücretli reklamlarda tanıtım amaçlı paylaşımına izin veriyorum.</span>
        </label>
        {media.capture==="yes"&&mediaKeys.map(k=><input key={k} type="hidden" name={"media_"+k} value="yes"/>)}
        <details className="rulesDetails"><summary>İzin ayrıntıları</summary><p>{notice}</p></details>
      </section>

{extraSection(3)}
</div>
<div data-stage="4" hidden={stage!==4}>
      {stage===4 && selectedGroup && <>
        <img className="swimHero" src="/sprint-indoor.svg" alt=""/>
        <section className="formSection swimReview">
          <button type="button" disabled={status==="sending"} aria-label="Programı düzenle" onClick={()=>go(1)}>✎ Düzenle</button>
          <h3>Başvuru özeti</h3>
          <p>{courseType} · {selectedGroup.name}</p>
          <p>{options.branches.find(b=>b.id===branchId)?.name}</p>
          {review[5] && <p>Yüzme seviyesi · {review[5]}</p>}
          {chosenSchedules.map(s=><p key={s.id}>{days[s.weekday]} · {s.start_time.slice(0,5)}–{s.end_time.slice(0,5)}</p>)}
          {!chosenSchedules.length && <p>Gün ve saat seçimini kontrol edin.</p>}
          <h3>{reviewPackage && packageLabel(reviewPackage,kind==="team")}</h3>
          <small>Başlangıç ve bitiş tarihleri kesin kayıtta belirlenir.</small>
        </section>
        <section className="formSection swimReview">
          <button type="button" disabled={status==="sending"} aria-label="Bilgileri düzenle" onClick={()=>go(2)}>✎ Düzenle</button>
          <h3>Katılımcı bilgileri</h3>
          {review.slice(0,5).map((v,i)=>v?<p key={i}>{["Katılımcı","Doğum tarihi","Veli","Telefon","İletişim"][i]} · <b>{v}</b></p>:null)}
        </section>
        <section className="formSection swimReview">
          <button type="button" disabled={status==="sending"} aria-label="Beyanları düzenle" onClick={()=>go(3)}>✎ Düzenle</button>
          <b>✓ Zorunlu beyanlar tamamlandı</b>
          <p>Sağlık beyanı, kurs kuralları ve WhatsApp onayı işaretlendi.</p>
          <p>Fotoğraf ve video izni · {media.capture==="yes"?"İzin verildi":"İzin verilmedi"}</p>
          <small>Başvurunuzu inceleyip sizi bilgilendireceğiz.</small>
        </section>
      </>}

      </div>
      <div className="submitRow preNav">
        {stage>1 && <button type="button" disabled={status==="sending"} onClick={()=>go(stage-1)} aria-label="Geri">←</button>}
        <button
          className="submitButton"
          disabled={
            status === "sending" ||
            loading ||
            !options.groups.length
          }
          type="submit"
        >
          {status === "sending"
            ? "Başvurunuz gönderiliyor..."
            : stage===4?"Başvuruyu gönder":stage===3?"Başvuruyu kontrol et":"Devam et"}
        </button>
      </div>

      {issue && createPortal(<span id="pre-field-warning" role="alert" className="preFieldWarning">* {issue.text}</span>, issue.host)}
      {status === "error" && message && (
        <p className="formMessage error" role="alert">
          {message}
        </p>
      )}
    </form>
  );
}
