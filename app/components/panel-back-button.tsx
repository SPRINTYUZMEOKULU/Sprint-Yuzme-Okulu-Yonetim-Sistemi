"use client";

import { usePathname, useRouter } from "next/navigation";
import UiIcon from "./ui-icon";

import {backWithinPanel,usePanelOrigin} from "./panel-origin";

export function panelParent(pathname: string): string {
  const [module, detail] = pathname.split("/").filter(Boolean);
  if (module === "kayit-tamamlama") return "/on-kayitlar";
  if (module === "odeme-bilgileri") return "/fatura-merkezi/guvenli";
  if (module === "fatura-merkezi") {
    return detail && detail !== "guvenli" ? "/fatura-merkezi/guvenli" : "/";
  }
  return detail ? "/" + module : "/";
}

export default function PanelBackButton({className}: {className: string}) {
  const pathname = usePathname();
  const router = useRouter();
  usePanelOrigin();
  function goBack() {
    backWithinPanel(router,()=>{
      // The student list saves its own tab-local state before opening a file.
      // Safari does not expose the Navigation API; use that exact list URL.
      if (/^\/ogrenciler\/[^/]+$/.test(pathname)) {
        try {
          const prefix = "sprint:student-center:return:";
          for (let i=0;i<sessionStorage.length;i++) {
            const key = sessionStorage.key(i);
            if (!key?.startsWith(prefix)) continue;
            const path = key.slice(prefix.length);
            if (path === "/ogrenciler" || path.startsWith("/ogrenciler?")) {
              const raw = sessionStorage.getItem(key);
              const saved = raw ? JSON.parse(raw) : null;
              if (saved?.studentId === pathname.split("/")[2] && Date.now()-Number(saved.savedAt)<30*60_000) {
                router.replace(path); return;
              }
            }
          }
        } catch { /* keep the ordinary module fallback */ }
      }
      router.replace(panelParent(pathname));
    });
  }
  return <button type="button" className={className} onClick={goBack} aria-label="Geri dön" title="Geri dön">
    <UiIcon name="arrowLeft" size={22}/>
  </button>;
}
