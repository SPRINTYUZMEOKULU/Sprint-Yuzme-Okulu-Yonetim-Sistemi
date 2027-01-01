"use client";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Icons } from "@/app/components/dashboard-icons";
import {rememberOrigin} from "./panel-origin";
import {usePathname} from "next/navigation";
import { formatDatesInText } from "@/lib/dates/display";

import { unlockNotificationAudio, playEventNotificationSound } from "@/lib/notifications/sound";

import { useCallback, useEffect, useId, useRef, useState } from "react";

type LiveNotification = {
  id: string;
  dedupeKey?: string;
  title: string;
  body: string;
  severity: string;
  priority: string;
  eventKey: string | null;
  targetPath: string;
  createdAt: string;
  authorName?: string;
  authorRole?: string;
};

const SEEN_KEY = "sprintos-live-notification-seen";

function readSeen() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    return new Set<string>(Array.isArray(parsed) ? parsed.slice(-300) : []);
  } catch {
    return new Set<string>();
  }
}

function saveSeen(seen: Set<string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seen).slice(-300)));
  } catch {}
}

function logicalKey(item: LiveNotification) {
  if (item.dedupeKey) return item.dedupeKey;
  if (item.eventKey === "legacy_transfer_completed" || item.title === "Aktarılan öğrenci kaydı tamamlandı") {
    return `legacy-transfer:${item.targetPath || item.body}`;
  }
  return item.id;
}

function isSharedTask(item: LiveNotification) {
  return item.eventKey === "payment_due" || item.eventKey === "renewal_decision_required";
}

function isLoginSupport(item: LiveNotification) {
  return item.eventKey?.startsWith("login_support_") === true;
}

function homePriority(item: LiveNotification) {
  if (item.severity === "critical" || item.priority === "urgent" || item.eventKey === "lesson_cancelled" || item.eventKey === "session_cancelled") return 0;
  if (item.eventKey === "new_pre_registration") return 1;
  if (item.severity === "error" || item.priority === "high") return 2;
  return 3;
}

async function displayedNotifications():Promise<Notification[]> {
  try {
    if(!("serviceWorker" in navigator) || typeof Notification==="undefined" || Notification.permission!=="granted")return [];
    const registration=await navigator.serviceWorker.getRegistration();
    if(!registration?.getNotifications)return [];
    return (await registration.getNotifications()).filter(n=>
      typeof n.data?.notificationId==="string" && n.tag==="sprintos-"+n.data.notificationId &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(n.data.notificationId)
    ).slice(0,40);
  } catch {return [];}
}

function closeConfirmed(displayed: Notification[], closed: Set<string>) {
  for (const notice of displayed) {
    if (!closed.has(notice.data.notificationId)) continue;
    try { notice.close(); } catch { /* OS may have already dismissed it. */ }
  }
}

export default function LiveNotificationCenter() {
  const pathname=usePathname();
  const portalRoute=pathname.startsWith("/veli-")||["/login","/on-kayit","/portal-rehberi"].includes(pathname);
  const [current, setCurrent] = useState<LiveNotification | null>(null);
  const [homeHost, setHomeHost] = useState<HTMLElement | null>(null);
  const [homeNotifications, setHomeNotifications] = useState<LiveNotification[] | null>(null);
  const [navigating, setNavigating] = useState(false);
  const titleId = useId();
  const currentRef = useRef<LiveNotification | null>(null);
  const seenRef = useRef<Set<string>>(new Set());
  const checkingRef = useRef(false);
  const nextPoll=useRef(0);
  const refreshPending=useRef(false);
  const idlePoll=useRef(false);
  const failureCount=useRef(0);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  useEffect(() => {
    setHomeHost(pathname === "/" ? document.getElementById("sprint-home-notifications") : null);
  }, [pathname]);

  const rememberHandled = useCallback((key: string) => {
    seenRef.current.add(key);
    saveSeen(seenRef.current);
  }, []);

  const markRead = useCallback(async (id: string) => {
    try {
      await fetch("/api/notifications/live", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
    } catch {}
  }, []);

  const check = useCallback(async (periodic=false) => {
    if(document.visibilityState!=="visible")return;
    if(checkingRef.current){
      if(!periodic)refreshPending.current=true;
      return;
    }

    if(periodic && (!document.hasFocus() || Date.now()<nextPoll.current))return;
    checkingRef.current = true;
    let loaded=false;
    try {
      const displayed = await Promise.race([
        displayedNotifications(),
        new Promise<Notification[]>(resolve => window.setTimeout(() => resolve([]), 500)),
      ]);
      const headers:Record<string,string>={};
      if(periodic)headers["X-Sprint-Poll"]="1";
      if(displayed.length)headers["X-Sprint-Displayed"]=displayed.map(n=>n.data.notificationId).join(",");
      const response = await fetch("/api/notifications/live", {
        signal: AbortSignal.timeout(10000),
        headers,
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok || !Array.isArray(data.notifications)) return;

      loaded=true;
      const closed=new Set<string>(Array.isArray(data.closedIds)?data.closedIds:[]);
      closeConfirmed(displayed, closed);
      idlePoll.current=data.notifications.length===0 && displayed.length===0;
      if(refreshPending.current || document.visibilityState!=="visible")return;
      const notifications: LiveNotification[] = data.notifications.filter((item: LiveNotification) => !closed.has(item.id));
      const unique = new Map<string, LiveNotification>();
      for (const item of notifications) {
        const key = logicalKey(item);
        if (!unique.has(key)) unique.set(key, item);
      }
      setHomeNotifications([...unique.values()].sort((a, b) => homePriority(a) - homePriority(b)));
      const active = currentRef.current;
      let next = notifications.find((item) => !seenRef.current.has(logicalKey(item)));
      if (active && notifications.some((item) => item.id === active.id)) {
        if (isLoginSupport(active)) return;
        next = notifications.find((item) => isLoginSupport(item) && !seenRef.current.has(logicalKey(item)));
      } else if (active) {
        currentRef.current = null;
        setCurrent(null);
      }
      if (!next) return;

      const isAttendanceWarning = next.eventKey === "attendance_missing";
      if (isAttendanceWarning) rememberHandled(logicalKey(next));
      currentRef.current = next;
      setCurrent(next);
      void playEventNotificationSound(next);


    } catch {
    } finally {
      failureCount.current=loaded?0:Math.min(3,failureCount.current+1);
      nextPoll.current=Date.now()+(loaded?(idlePoll.current?29000:10000):12000*2**failureCount.current);
      checkingRef.current = false;
      if(refreshPending.current){
        refreshPending.current=false;
        window.dispatchEvent(new Event("sprintos-notification-recheck"));
      }
    }
  }, [rememberHandled]);

  useEffect(() => {
    if(portalRoute)return;
    const unlock=()=>void unlockNotificationAudio();
    document.addEventListener("pointerdown",unlock);
    document.addEventListener("keydown",unlock);
    seenRef.current = readSeen();
    void check(true);
    const timer = window.setInterval(() => void check(true), 12000);
    let focusTimer:number|undefined;
    const onVisibility = () => {
      if(document.visibilityState!=="visible")return;
      window.clearTimeout(focusTimer);
      focusTimer=window.setTimeout(()=>{nextPoll.current=0;void check(true)},120);
    };
    const onFocus = onVisibility;
    const onCompleted=()=>void check();
    const onPush = (event: MessageEvent) => {
      if (event.data?.type === "sprintos-notification-refresh") void check();
    };
    navigator.serviceWorker?.addEventListener("message", onPush);
    window.addEventListener("sprintos-notification-recheck",onCompleted);
    window.addEventListener("sprintos-note-completed",onCompleted);
    window.addEventListener("sprintos-attendance-saved",onCompleted);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("pointerdown",unlock);
      document.removeEventListener("keydown",unlock);
      window.clearInterval(timer);
      window.clearTimeout(focusTimer);
      window.removeEventListener("sprintos-notification-recheck",onCompleted);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      navigator.serviceWorker?.removeEventListener("message", onPush);
      window.removeEventListener("sprintos-note-completed",onCompleted);
      window.removeEventListener("sprintos-attendance-saved",onCompleted);
    };
  }, [check,portalRoute]);

  const toastRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const box=toastRef.current;
    if(!current||!box)return;
    if(pathname.startsWith("/odemeler")){box.dataset.inline="true";return;}
    let frame=0;
    const place=()=>{
      frame=0;
      if(box.contains(document.activeElement))return;
      const bounds=box.getBoundingClientRect();
      const controls=Array.from(document.querySelectorAll<HTMLElement>('button,a[href],input,textarea,select,summary,[role="button"],[contenteditable="true"]'))
        .filter(el=>!box.contains(el)).map(el=>el.getBoundingClientRect())
        .filter(r=>r.width&&r.height&&r.right>bounds.left&&r.left<bounds.right&&r.bottom>0&&r.top<innerHeight);
      const inset=parseFloat(getComputedStyle(box).getPropertyValue("scrollMarginBottom"))||16;
      const bottom=innerHeight-bounds.height-Math.max(16,inset);
      let y=bottom;
      for(const r of controls.sort((a,b)=>b.top-a.top)){
        if(r.bottom<=y-6)continue;
        if(r.top<y+bounds.height+6)y=r.top-bounds.height-8;
        if(y<8)break;
      }
      const free=y<8||document.querySelector('dialog[open],[aria-modal="true"]')?undefined:y;
      // A dense form or modal has no safe overlay area. Keep the notice in document flow.
      box.dataset.inline=String(free===undefined);
      box.style.setProperty("--notice-top",(free??0)+"px");
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(place)};
    const observer=new ResizeObserver(schedule);
    observer.observe(box);
    // Do not observe body height: switching to inline flow changes it.
    const changes=new MutationObserver(schedule);
    changes.observe(document.body,{subtree:true,childList:true});
    window.addEventListener("resize",schedule);
    document.addEventListener("scroll",schedule,true);
    document.addEventListener("focusin",schedule);
    place();
    return ()=>{
      observer.disconnect();
      changes.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize",schedule);
      document.removeEventListener("scroll",schedule,true);
      document.removeEventListener("focusin",schedule);
    };
  },[current,pathname]);

  const currentNotice=homeNotifications?.[0];
  const transient=currentNotice&&/^Devamsızlık kaydedildi/i.test(currentNotice.title)&&homePriority(currentNotice)!==0?currentNotice.id:null;
  const [hiddenNotice,hideNotice]=useState("");
  useEffect(()=>{
   if(!transient||pathname!=="/")return;
   const key="sprintos-absence:"+transient;
   try{if(sessionStorage.getItem(key)){hideNotice(transient);return}}catch{}
   const timer=setTimeout(()=>{hideNotice(transient);try{sessionStorage.setItem(key,"1")}catch{}},5000);
   return()=>clearTimeout(timer)
  },[transient,pathname]);
  if (pathname === "/" && homeHost) {
    const [primary] = homeNotifications ?? [];
    const badgeHost = document.getElementById("sprint-home-notification-badge");
    const count = homeNotifications?.length ?? 0;
    const isRegistration = primary?.eventKey === "new_pre_registration";

    return (
      <>
        {badgeHost && count > 0 && createPortal(
          <span className="sprintHomeBellCount" aria-label={`${count} bildirim`}>{count}</span>,
          badgeHost,
        )}
        {primary && primary.id!==hiddenNotice && createPortal(
          <section className="sprintHomeNotices" aria-label="Öne çıkan bildirim">
            <Link className="sprintHomeNoticeRow" href={primary.targetPath || "/bildirimler"}
              onClick={() => {
                rememberHandled(logicalKey(primary));
                if (!isSharedTask(primary)) void markRead(primary.id).then(() => check());
              }}>
              <span className="sprintHomeNoticeIcon" aria-hidden="true">{isRegistration ? <Icons.note /> : <Icons.bell />}</span>
              <span><strong>{formatDatesInText(primary.title)}</strong><small>{formatDatesInText(primary.body)}</small></span>
              <span className="sprintHomeNoticeAction">{isRegistration ? "Kaydı aç" : "Aç"} <Icons.arrow /></span>
            </Link>
          </section>,
          homeHost,
        )}
      </>
    );
  }

  if (portalRoute || pathname === "/" || pathname === "/bildirimler" || !current) return null;

  const tone = ["success", "warning", "error", "critical"].includes(current.severity) ? current.severity : "info";
  const body = formatDatesInText(current.body);

  const close = () => {
    rememberHandled(logicalKey(current));
    currentRef.current = null;
    setCurrent(null);
    if (!isSharedTask(current)) void markRead(current.id);
  };

  const go = async () => {
    if (navigating) return;
    setNavigating(true);
    rememberHandled(logicalKey(current));
    if (!isSharedTask(current)) void markRead(current.id);
    rememberOrigin(current.targetPath || "/bildirimler");
    window.location.assign(current.targetPath || "/bildirimler");
  };

  return (
    <div
      ref={toastRef}
      data-inline="true"
      className={`liveNotificationToast ${tone} ${pathname.includes("yoklama") || pathname.startsWith("/ogrenciler") ? "" : "compactNotice"}`}
      role="region"
      aria-live="polite"
      aria-labelledby={titleId}
    >
      <span className="notificationIcon" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4M12 2V1"/></svg>
      </span>
      <div className="notificationCopy">
        <strong id={titleId}>{formatDatesInText(current.title)}</strong>
        <p title={body}>{current.authorName ? `${current.authorName} · ` : ""}{body}</p>
      </div>
      <button type="button" className="open" disabled={navigating} onClick={go}>
        {navigating ? "Açılıyor…" : "İşlemi aç →"}
      </button>
      <button type="button" className="close" aria-label="Bildirimi kapat" disabled={navigating} onClick={close}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
      <style jsx>{`
        .liveNotificationToast {
          --accent: #2563eb;
          --tint: #eff6ff;
          position: fixed;
          right: 16px;
          top: var(--notice-top, auto);
          scroll-margin-bottom: calc(16px + env(safe-area-inset-bottom,0px));
          z-index: 99999;
          width: min(500px, calc(100vw - 24px));
          box-sizing: border-box;
          display: grid;
          grid-template-columns: auto minmax(0, 1fr) auto auto;
          gap: 8px;
          align-items: center;
          padding: 9px;
          border: 1px solid #dce4ef;
          border-radius: 16px;
          background: #fff;
          color: #18314e;
          box-shadow: 0 8px 24px rgba(15, 35, 65, .14);
        }
        .liveNotificationToast[data-inline="true"] {
          position: static;
          width: min(500px,calc(100% - 24px));
          margin: 12px 12px calc(90px + env(safe-area-inset-bottom,0px)) auto;
        }
        .success { --accent: #087f5b; --tint: #ecfdf5; }
        .warning { --accent: #a56508; --tint: #fff7e8; }
        .error, .critical { --accent: #c73d45; --tint: #fff1f2; }
        .notificationIcon {
          display: grid;
          place-items: center;
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: var(--tint);
          color: var(--accent);
        }
        strong, p { display: block; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        strong { font-size: 14px; }
        p { margin-top: 3px; color: #52647a; font-size: 12px; }
        button { min-height: 44px; border: 0; border-radius: 10px; cursor: pointer; }
        button:focus-visible { outline: 3px solid #93b8fa; outline-offset: 2px; }
        .open { padding: 0 10px; background: #2563eb; color: white; font-size: 12px; font-weight: 700; white-space: nowrap; }
        .close { display: grid; place-items: center; width: 44px; padding: 0; background: transparent; color: #52647a; }
        @media (max-width: 640px) { .liveNotificationToast { left: 12px; right: 12px; width: auto; } }
        .compactNotice .notificationCopy { min-width: 0; max-height: 24dvh; overflow: auto; }
        .compactNotice strong, .compactNotice p { overflow: visible; white-space: normal; overflow-wrap: anywhere; line-height: 1.35; }
        @media (max-width: 640px) {
          .liveNotificationToast.compactNotice { grid-template-columns: 36px minmax(0,1fr) 44px; gap: 4px 8px; }
          .compactNotice .open { grid-column: 1 / -1; color: #085d70; background: #edf9fa; font-size: 13px; }
          .compactNotice .close { grid-column: 3; grid-row: 1; align-self: start; }
          .compactNotice p { font-size: 13px; }
        }
      `}</style>
    </div>
  );
}
