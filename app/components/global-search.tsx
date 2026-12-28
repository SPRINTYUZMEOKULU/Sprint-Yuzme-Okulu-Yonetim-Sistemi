"use client";
import {createPortal} from "react-dom";
import {QuickStudent,ResultRow} from "./student-card";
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

export default function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  const [selected, setSelected] =
    useState<SearchResult | null>(null);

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
      setResults([]);
      setOpen(false);
      setSelected(null);

      return;
    }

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
        className="searchBox"
        style={{
          width: "100%",
          cursor: "text",
          position: "relative",
        }}
        onClick={() =>
          inputRef.current?.focus()
        }
      >
        <Icons.search width={20} height={20} />

        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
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

        {loading ? (
          <span
            style={{
              fontSize: "11px",
              color: "#64748b",
              whiteSpace: "nowrap",
            }}
          >
            Aranıyor...
          </span>
        ) : query ? (
          <button
            type="button"
            title="Aramayı Temizle"
            aria-label="Aramayı temizle"
            onClick={(event) => {
              event.stopPropagation();

              setQuery("");
              setResults([]);
              setSelected(null);
              setOpen(false);

              inputRef.current?.focus();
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
        ) : (
          <kbd>⌘ K</kbd>
        )}
      </div>

      {/* =====================================================
          SONUÇ PENCERESİ
      ===================================================== */}

      {open ? createPortal(
        <div ref={menu} className="scMenu">
          {selected ? (
            <PassiveStudentGuard status={selected.status} name={selected.name} explicitOnly>
              <QuickStudent key={selected.id} s={selected} status={durumMetni(selected.status)} back={closePreview}
                go={href=>{router.push(href);setOpen(false);setSelected(null)}}/>
            </PassiveStudentGuard>
          ) : (
            <>
              {/* SONUÇ BAŞLIĞI */}

              <div
                style={{
                  padding:
                    "12px 15px",

                  borderBottom:
                    "1px solid #edf1f6",

                  background:
                    "#fafcff",

                  display: "flex",

                  alignItems:
                    "center",

                  justifyContent:
                    "space-between",
                }}
              >
                <strong
                  style={{
                    fontSize:
                      "12px",

                    color:
                      "#475569",
                  }}
                >
                  ARAMA SONUÇLARI
                </strong>

                {!loading &&
                results.length >
                  0 ? (
                  <span
                    style={{
                      fontSize:
                        "11px",

                      color:
                        "#94a3b8",
                    }}
                  >
                    {results.length}{" "}
                    kayıt
                  </span>
                ) : null}
              </div>

              {/* SONUÇLAR */}

              <div
                style={{
                  maxHeight:
                    "410px",

                  overflowY:
                    "auto",
                }}
              >
                {loading ? (
                  <div
                    style={{
                      padding:
                        "24px 18px",

                      textAlign:
                        "center",

                      color:
                        "#64748b",

                      fontSize:
                        "13px",
                    }}
                  >
                    Öğrenciler
                    aranıyor...
                  </div>
                ) : results.length ===
                  0 ? (
                  <div
                    style={{
                      padding:
                        "25px 18px",

                      textAlign:
                        "center",
                    }}
                  >
                    <div
                      style={{
                        width:
                          "44px",

                        height:
                          "44px",

                        margin:
                          "0 auto 9px",

                        borderRadius:
                          "13px",

                        background:
                          "#f1f5f9",

                        display:
                          "flex",

                        alignItems:
                          "center",

                        justifyContent:
                          "center",

                        color:
                          "#64748b",
                      }}
                    >
                      <Icons.search width={20} height={20} />
                    </div>

                    <strong
                      style={{
                        display:
                          "block",

                        color:
                          "#334155",

                        fontSize:
                          "13px",
                      }}
                    >
                      Sonuç bulunamadı
                    </strong>

                    <small
                      style={{
                        display:
                          "block",

                        marginTop:
                          "5px",

                        color:
                          "#94a3b8",
                      }}
                    >
                      Ad, soyad,
                      veli veya
                      telefonla
                      tekrar
                      deneyebilirsiniz.
                    </small>
                  </div>
                ) : (
                  results.map(result=><PassiveStudentGuard key={result.id} name={result.name} status={result.status} explicitOnly>
                    <ResultRow s={result} status={durumMetni(result.status)} select={()=>selectResult(result)}/>
                  </PassiveStudentGuard>)
                )}
              </div>
            </>
          )}
        </div>, document.body
      ) : null}
    </div>
  );
}
