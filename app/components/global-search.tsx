"use client";
import {createPortal} from "react-dom";
import {QuickStudent} from "./student-card";
import {people,display} from "@/lib/students/card-contacts";
import UiIcon from "@/app/components/ui-icon";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import PassiveStudentGuard from "./passive-student-guard";
import { Icons } from "@/app/components/dashboard-icons";

type SearchResult = {
  id: string;
  name: string;
  type: "student" | "guardian" | "group";
  subtitle?: string;

  age?: number|null;
  studentNumber?: string | null;

  phone?: string | null;
  guardianPhone?: string | null;
  guardianName?: string | null;

  email?: string | null;
  guardianEmail?: string | null;

  swimmingLevel?: string | null;
  status?: string | null;

  groupName?: string | null;
  branchName?: string | null;

  href: string;
};

function durumMetni(status?: string | null) {
  if (!status) return "Durum belirtilmemiş";

  const map: Record<string, string> = {
    active: "Aktif Öğrenci",
    passive: "Pasif Öğrenci",
    pasif: "Pasif Öğrenci",
    aktif: "Aktif Öğrenci",
    pre_registration: "Ön Kayıt",
    registration_declined: "Kayıt Gerçekleşmedi",
    pending: "Bekliyor",
    cancelled: "İptal",
    completed: "Tamamlandı",
  };

  return map[status.toLowerCase()] || status;
}

type Filter = "all" | "active" | "passive";
function category(s:SearchResult){
  switch(s.status?.toLowerCase()){
    case "aktif": case "active": return "active";
    case "pasif": case "passive": return "passive";
    default: return "other";
  }
}

function SearchCard({s,select}:{s:SearchResult;select:()=>void}){
  const p=people(s)[0];
  const kind=category(s);
  const [state,setState]=useState<"idle"|"checking"|"allowed"|"blocked"|"error">("idle");
  async function verify(){
    if(!p)return;
    setState("checking");
    try{
      const response=await fetch("/api/student-quick-card?contacts=1&studentId="+encodeURIComponent(s.id),{cache:"no-store"});
      if(!response.ok)throw Error();
      const {contacts}=await response.json();
      if(!Array.isArray(contacts))throw Error();
      setState(people(s,contacts).find(c=>c.number===p.number)?.message?"allowed":"blocked");
    }catch{setState("error")}
  }
  return <article className={"sqCard "+kind}>
    <button type="button" className="sqInfo" onClick={select}>
      <span className="sqName">{s.name}<small>{kind==="active"?"✓ ":kind==="passive"?"Ⅱ ":""}{durumMetni(s.status)}</small></span>
      {s.branchName&&<span><Icons.branch/>{s.branchName}</span>}
      {s.studentNumber&&<span><Icons.note/>{s.studentNumber}</span>}
      {p&&<><span className="sqPerson"><Icons.child/>{[p.name,p.role].filter(Boolean).join(" · ")}</span><b>{display(p.number)}</b></>}
    </button>
    {p&&<div className="sqActions">
      {p.message&&state!=="blocked"&&<button type="button" data-student-action="" disabled={state==="checking"} aria-label={s.name+" WhatsApp"} onClick={state==="allowed"?()=>setState("idle"):verify}><Icons.message/></button>}
      <a data-student-action="" aria-label={display(p.number)+" ara"} href={"tel:+"+p.number}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q0 2-3 1Q5 18 3 6q0-3 1-3Z"/></svg>Ara
      </a>
    </div>}
    {p&&state!=="idle"&&<div role="status" className="sqConfirm">
      {state==="allowed"?<a data-whatsapp-student-id={s.id} href={"https://wa.me/"+p.number} target="_blank" rel="noopener noreferrer">WhatsApp’ta aç · {display(p.number)}</a>:
       state==="checking"?"Mesaj izni kontrol ediliyor…":state==="blocked"?"Mesaj izni kapalı.":"İzin doğrulanamadı. Tekrar deneyin."}
    </div>}
  </article>
}

const searchStyle=`
.searchBox.sqBox{border:1px solid #adc7ed!important;background:white!important;box-shadow:0 3px 9px #18478518;gap:5px!important;padding:4px 5px 4px 10px!important}
.sqBox>svg{display:none}
.searchBox.sqBox .sqSubmit,.scMenu .sqActions a{display:flex!important;align-items:center;justify-content:center;border:0;color:white!important;background:linear-gradient(140deg,#1275f7,#063cbc)!important;border-radius:11px;box-shadow:0 3px 6px #0046b525;cursor:pointer}
.searchBox.sqBox .sqSubmit{width:42px;height:36px;flex:none;padding:0}
.sqBox .sqSubmit svg{position:static!important;color:white!important;transform:none!important}
.sqBox input{padding:0!important;font-size:16px!important}
.sqBox input::placeholder{font-size:13px}
.scMenu.sqPanel{background:white;display:flex;flex-direction:column;overflow:hidden}
.sqTabs,.sqHead,.sqActions{display:flex;align-items:center;gap:6px}
.sqTabs{padding:8px;flex:none}
.sqTabs button,.sqCard{--tone:#1358c5;--pale:#eef5ff}
.sqTabs .active,.sqCard.active{--tone:#087a40;--pale:#e8faf0}
.sqTabs .passive,.sqCard.passive{--tone:#be233b;--pale:#fff0f2}
.sqTabs button[type]{flex:1;font-size:13px;color:var(--tone);background:var(--pale);border-radius:15px;min-height:40px;gap:4px}
.sqTabs button[aria-pressed=true]{background:var(--tone);color:white;box-shadow:0 3px 8px #16407224}
.sqHead{justify-content:space-between;background:linear-gradient(#f6faff,#e7effd);padding:10px 14px;font-size:13px;flex:none}
.sqHead strong,.sqInfo span{display:flex;align-items:center;gap:5px}
.sqList{overflow:auto;overscroll-behavior:contain;padding:9px;max-height:52dvh}
.sqCard{display:grid;grid-template-columns:1fr auto;align-items:center;gap:5px;background:linear-gradient(110deg,var(--pale),white 160%);border:1px solid #192c4910;border-left:4px solid var(--tone);border-radius:14px;padding:10px;box-shadow:0 2px 4px #162e530c}
.sqCard+.sqCard{margin-top:9px}
.sqCard button.sqInfo{display:grid;justify-content:stretch;text-align:left;gap:3px;padding:0;color:#102c50;font-size:12px;font-weight:550}
.sqInfo .sqName{font-size:16px;flex-wrap:wrap;font-weight:800}
.sqName small{background:var(--tone);color:white;border-radius:12px;padding:3px 7px;font-size:11px;font-weight:700}
.sqInfo span svg{width:14px;height:14px}
.sqInfo b,.sqPerson{color:#104d9a}
.sqInfo b{font-size:14px;margin-left:19px}
.sqActions button[type]{background:#078442;color:white;width:44px;border-radius:12px}
.sqActions a[href]{padding:5px 10px;font-size:13px}
.sqConfirm{grid-column:1/-1;text-align:center;font-size:12px}
@media(max-width:405px){.sqActions{flex-direction:column}.sqActions a[href]{width:50px;flex-direction:column;gap:0;font-size:11px}.sqTabs svg{display:none}}
`;

export default function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  const [selected, setSelected] =
    useState<SearchResult | null>(null);

  const [filter,setFilter]=useState<Filter>("all");
  const [failed,setFailed]=useState(false);
  const visible=results.filter(s=>filter==="all"||category(s)===filter);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!open)return;
    function place(){
      const anchor=wrapperRef.current?.getBoundingClientRect();
      const box=menu.current;
      if(!anchor||!box)return;
      const width=Math.min(Math.max(anchor.width,420),window.innerWidth-20);
      const top=Math.max(8,Math.min(anchor.bottom+6,window.innerHeight-220));
      const left=window.innerWidth<640?10:Math.max(10,Math.min(anchor.left,window.innerWidth-width-10));
      Object.assign(box.style,{top:top+"px",left:left+"px",width:width+"px",maxHeight:"calc(100dvh - "+(top+12)+"px)"});
    }
    place();
    window.addEventListener("resize",place);
    window.addEventListener("scroll",place,true);
    return ()=>{window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true)};
  },[open]);
  useEffect(()=>{if(menu.current)menu.current.scrollTop=0},[selected]);
  const router = useRouter();

  const wrapperRef =
    useRef<HTMLDivElement>(null);

  /*
   * =========================================================
   * DIŞARI TIKLAYINCA KAPAT
   * =========================================================
   */
  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (
        wrapperRef.current && !menu.current?.contains(event.target as Node) &&
        !wrapperRef.current.contains(
          event.target as Node
        )
      ) {
        setOpen(false);
        setSelected(null);
      }
    }

    document.addEventListener(
      "mousedown",
      handleOutside
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        handleOutside
      );
    };
  }, []);

  /*
   * =========================================================
   * ARAMA
   * =========================================================
   */
  useEffect(() => {
    const trimmed = query.trim();

    if (trimmed.length < 2) {
      setLoading(false);
      setResults([]);
      setOpen(false);
      setSelected(null);

      return;
    }

    setFailed(false);
    const ctrl=new AbortController();
    setResults([]);
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        setLoading(true);

        const response = await fetch(
          `/api/global-search?q=${encodeURIComponent(
            trimmed
          )}`,
          {
            cache: "no-store", signal:ctrl.signal,
          }
        );

        if(ctrl.signal.aborted)return;
        if (!response.ok) {
          setFailed(true);
          setResults([]);

          return;
        }

        const data =
          await response.json();
        if(ctrl.signal.aborted)return;

        setResults(
          Array.isArray(data.results)
            ? data.results
            : []
        );


      } catch (error) {
        if(ctrl.signal.aborted)return;
        setFailed(true);
        console.error(
          "Arama yapılamadı:",
          error
        );

        setResults([]);

      } finally {
        if(!ctrl.signal.aborted)setLoading(false);
      }
    }, 135);

    return () => {ctrl.abort();clearTimeout(timer)};
  }, [query]);

  /*
   * =========================================================
   * SONUCA TIKLANDIĞINDA
   * SAYFA DEĞİŞTİRME.
   * HIZLI ÖN İZLEME AÇ.
   * =========================================================
   */
  function selectResult(
    result: SearchResult
  ) {
    inputRef.current?.blur();
    setSelected(result);
    setOpen(true);
  }

  function closePreview() {
    setSelected(null);
  }

  /*
   * =========================================================
   * KLAVYE KISAYOLU
   * CMD + K / CTRL + K
   * =========================================================
   */
  const inputRef =
    useRef<HTMLInputElement>(null);

  useEffect(() => {
    function keyboardShortcut(
      event: KeyboardEvent
    ) {
      if (
        (event.metaKey ||
          event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();

        inputRef.current?.focus();

        if (
          query.trim().length >= 2
        ) {
          setOpen(true);
        }
      }

      if (
        event.key === "Escape"
      ) {
        setOpen(false);
        setSelected(null);
      }
    }

    window.addEventListener(
      "keydown",
      keyboardShortcut
    );

    return () =>
      window.removeEventListener(
        "keydown",
        keyboardShortcut
      );
  }, [query]);

  return (
    <div
      ref={wrapperRef}
      style={{
        position: "relative",
        width: "100%",
        maxWidth: "560px",
      }}
    >
      {/* =====================================================
          ARAMA KUTUSU
      ===================================================== */}

      <div
        className="searchBox sqBox"
        style={{
          width: "100%",
          cursor: "text",
          position: "relative",
        }}
        onClick={() =>
          inputRef.current?.focus()
        }
      >
        <style>{searchStyle}</style>

        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setFilter("all");
            setOpen(event.target.value.trim().length>=2);
            setQuery(
              event.target.value
            );

            setSelected(null);
          }}
          onFocus={() => {
            if (
              query.trim().length >= 2
            ) {
              setOpen(true);
            }
          }}
          placeholder="Öğrenci veya veli ara"
          aria-label="Öğrenci, veli, telefon veya öğrenci numarası ara"
          title="Ad, telefon veya öğrenci numarasıyla arayın"
          autoComplete="off"
          style={{
            flex: 1,
            width: "100%",
            border: 0,
            outline: "none",
            background:
              "transparent",
            color: "#17233b",
            fontSize: "14px",
            minWidth: 0,
          }}
        />

        {query ? (
          <button
            type="button"
            title="Aramayı Temizle"
            aria-label="Aramayı temizle"
            onClick={(event) => {
              event.stopPropagation();

              inputRef.current?.focus();
              setQuery("");
              setResults([]);
              setSelected(null);
              setOpen(false);

            }}
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "8px",
              border: "1px solid #e2e8f0",
              background: "#ffffff",
              color: "#64748b",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent:
                "center",
              fontSize: "16px",
            }}
          >
            <UiIcon name="close" size={18}/>
          </button>
        ) : null}
        <button type="button" className="sqSubmit" aria-label="Öğrenci ara" onClick={e=>{
          e.stopPropagation();
          if(query.trim().length<2)inputRef.current?.focus();
          else {inputRef.current?.blur();setSelected(null);setOpen(true)}
        }}><Icons.search width={21} height={21}/></button>
      </div>

      {/* =====================================================
          SONUÇ PENCERESİ
      ===================================================== */}

      {open ? createPortal(
        <div ref={menu} className={selected?"scMenu":"scMenu sqPanel"}>
          {selected ? (
            <PassiveStudentGuard status={selected.status} name={selected.name} explicitOnly>
              <QuickStudent key={selected.id} s={selected} status={durumMetni(selected.status)} back={closePreview}
                go={href=>{router.push(href);setOpen(false);setSelected(null)}}/>
            </PassiveStudentGuard>
          ) : (
            <>
              <div className="sqTabs" role="group" aria-label="Öğrenci durumunu filtrele">
                {(["all","active","passive"] as const).map(key=>
                  <button type="button" key={key} className={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>
                    {key==="all"?<><Icons.users/>Tümü</>:key==="active"?"✓ Aktif":"Ⅱ Pasif"}
                    {!loading&&!failed&&" ("+results.filter(s=>key==="all"||category(s)===key).length+")"}
                  </button>)}
              </div>
              <div className="sqHead"><strong><Icons.note/>Arama Sonuçları</strong>
                <span aria-live="polite">{!loading&&!failed&&visible.length+" kayıt"}</span>
              </div>
              <div className="sqList" key={query+filter}>
                {loading?"Öğrenciler aranıyor…":failed?"Arama yapılamadı. Lütfen tekrar deneyin.":!visible.length?
                  (results.length?"Bu durumda öğrenci bulunamadı.":"Sonuç bulunamadı"):
                  visible.map(result=><PassiveStudentGuard key={result.id} name={result.name} status={result.status} explicitOnly>
                    <SearchCard s={result} select={()=>selectResult(result)}/>
                  </PassiveStudentGuard>)}
              </div>
            </>
          )}
        </div>, document.body
      ) : null}
    </div>
  );
}
